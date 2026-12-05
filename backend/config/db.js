import mongoose from 'mongoose';

let cached = globalThis.__mongooseCache;
if (!cached) {
  cached = globalThis.__mongooseCache = { conn: null, promise: null };
}

function parseAndNormalizeMongoUri(rawUri) {
  const match = rawUri.match(/^(mongodb(?:\+srv)?:\/\/)([^/?]+)(.*)$/i);
  if (!match) return { uri: rawUri, user: '', host: '' };
  const [, scheme, authority, rest] = match;
  const lastAt = authority.lastIndexOf('@');
  if (lastAt === -1) return { uri: rawUri, user: '', host: authority };

  const creds = authority.slice(0, lastAt);
  const host = authority.slice(lastAt + 1);

  const firstColon = creds.indexOf(':');
  if (firstColon !== -1) {
    const user = creds.slice(0, firstColon).trim();
    let pass = creds.slice(firstColon + 1).trim();
    // Strip accidental <...> template brackets around password if left from Atlas copy-paste
    if (pass.startsWith('<') && pass.endsWith('>') && pass.length > 2) {
      pass = pass.slice(1, -1).trim();
    }
    let encodedPass;
    try {
      encodedPass = encodeURIComponent(decodeURIComponent(pass));
    } catch {
      encodedPass = encodeURIComponent(pass);
    }
    return { uri: `${scheme}${user}:${encodedPass}@${host}${rest}`, user, host };
  }
  return { uri: rawUri, user: creds, host };
}

export async function connectDB() {
  const rawUri = (process.env.MONGODB_URI || process.env.MONGO_URI || process.env.DATABASE_URL || '').trim();
  if (!rawUri) {
    throw new Error('MONGODB_URI is required. Add MONGODB_URI in Vercel Settings -> Environment Variables and redeploy.');
  }

  const { uri, user, host } = parseAndNormalizeMongoUri(rawUri);

  // Validate host part looks like a real hostname (not truncated like '2006')
  if (host && !host.includes('.') && !host.startsWith('127.0.0.1') && !host.startsWith('localhost')) {
    throw new Error(`Invalid MONGODB_URI host "${host}". Check that your Atlas cluster address (e.g. @cluster0.xxxxx.mongodb.net) is complete.`);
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
      if (/bad auth|Authentication failed/i.test(err.message)) {
        throw new Error(`Atlas authentication failed for DB user "${user}" on "${host}". Verify this exact username and reset its password in MongoDB Atlas -> Security -> Database Access.`);
      }
      throw err;
    });
  }
  cached.conn = await cached.promise;
  return cached.conn;
}
