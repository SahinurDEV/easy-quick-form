import mongoose from 'mongoose';
import { env } from './env';

// Cache the connection promise on globalThis so repeated calls (and test
// suites that import the app more than once) reuse a single connection.
const globalForMongoose = globalThis as unknown as {
  mongooseConn?: Promise<typeof mongoose>;
};

export const connectDB = (): Promise<typeof mongoose> => {
  if (!globalForMongoose.mongooseConn) {
    globalForMongoose.mongooseConn = mongoose
      .connect(env.DATABASE, { serverSelectionTimeoutMS: 10000 })
      .catch(err => {
        // Allow the next request to retry instead of caching the failure.
        globalForMongoose.mongooseConn = undefined;
        throw err;
      });
  }
  return globalForMongoose.mongooseConn;
};
