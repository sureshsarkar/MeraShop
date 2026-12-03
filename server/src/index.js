import mongoose from 'mongoose';
import { assertEnv, env } from './config/env.js';
import { connectDb } from './config/db.js';
import './models/index.js';

assertEnv();
const { createApp } = await import('./app.js');

try {
  await connectDb();
} catch (error) {
  console.error(`\n[startup] ${error.message}\n`);
  process.exit(1);
}

const server = createApp().listen(env.port, () => console.log(`MeraShop API listening on http://localhost:${env.port} (${env.nodeEnv})`));

async function shutdown(signal) {
  console.log(`\n${signal} received, shutting down...`);
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => console.error('[unhandledRejection]', reason));
