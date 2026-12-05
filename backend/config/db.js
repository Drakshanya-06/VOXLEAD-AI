import mongoose from 'mongoose';

let cached = globalThis.__mongooseCache;
if (!cached) {
  cached = globalThis.__mongooseCache = { conn: null, promise: null };
}

export async function connectDB() {
  const uri = (process.env.MONGODB_URI || process.env.MONGO_URI || process.env.DATABASE_URL || '').trim();
  if (!uri) {
    throw new Error('MONGODB_URI is required. Add MONGODB_URI in Vercel Settings -> Environment Variables and redeploy.');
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
