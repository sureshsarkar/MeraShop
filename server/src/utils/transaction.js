import mongoose from 'mongoose';
import { env } from '../config/env.js';

/**
 * Run `fn(session)` inside a MongoDB transaction so related collections change together or not at all.
 * Retries automatically on transient errors, so `fn` must only touch the database through `session`.
 *
 * With ALLOW_STANDALONE_MONGO=true (development only) `fn` runs with session = null and is NOT atomic.
 */
export async function withTransaction(fn) {
  if (env.allowStandaloneMongo) return fn(null);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    return result;
  } finally {
    await session.endSession();
  }
}
