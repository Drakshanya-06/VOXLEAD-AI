import mongoose from 'mongoose';

let cached = globalThis.__mongooseCache;
if (!cached) {
  cached = globalThis.__mongooseCache = { conn: null, promise: null };
}

function normalizeMongoUri(rawUri) {
  const match = rawUri.match(/^(mongodb(?:\+srv)?:\/\/)([^/?]+)(.*)$/i);
  if (!match) return rawUri;
  const [, scheme, authority, rest] = match;
  const lastAt = authority.lastIndexOf('@');
  if (lastAt === -1) return rawUri;

  const creds = authority.slice(0, lastAt);
  const host = authority.slice(lastAt + 1);

  // If password contains unencoded special chars (like '@' in 'Name@2006'), encode it cleanly
  const firstColon = creds.indexOf(':');
  if (firstColon !== -1 && creds.includes('@')) {
    const user = creds.slice(0, firstColon);
    const pass = creds.slice(firstColon + 1);
    let encodedPass;
    try {
      encodedPass = encodeURIComponent(decodeURIComponent(pass));
    } catch {
      encodedPass = encodeURIComponent(pass);
    }
    return `${scheme}${user}:${encodedPass}@${host}${rest}`;
  }
  return rawUri;
}

export async function connectDB() {
  const rawUri = (process.env.MONGODB_URI || process.env.MONGO_URI || process.env.DATABASE_URL || '').trim();
  if (!rawUri) {
    throw new Error('MONGODB_URI is required. Add MONGODB_URI in Vercel Settings -> Environment Variables and redeploy.');
  }

  const uri = normalizeMongoUri(rawUri);

  // Validate host part looks like a real hostname (not truncated like '2006')
  const hostMatch = uri.match(/^mongodb(?:\+srv)?:\/\/(?:[^@/?]+@)?([^/?]+)/i);
  const hostPart = hostMatch ? hostMatch[1] : '';
  if (hostPart && !hostPart.includes('.') && !hostPart.startsWith('127.0.0.1') && !hostPart.startsWith('localhost')) {
    throw new Error(`Invalid MONGODB_URI host "${hostPart}". Check that your Atlas cluster address (e.g. @cluster0.xxxxx.mongodb.net) is complete and any "@" in your password is encoded as "%40".`);
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }
  if (!cached.promise) {
    cached.promise = mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 }).then(m => {
      console.log('MongoDB connected');
      return m;
    }).catch(err => {
      cached.promise = null;
      console.error('MongoDB connection failed:', err.message);
      throw err;
    });
  }
  cached.conn = await cached.promise;
  return cached.conn;
}
