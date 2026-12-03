import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
const PREFIX = 'merashop_test_';

/**
 * Integration tests run against a REAL MongoDB replica set, in a throw-away database named merashop_test_<random>.
 * The server URI comes from MONGODB_URI_TEST, or else from server/.env with the database name swapped.
 * Only a database whose name starts with "merashop_test_" is ever created or dropped.
 */
export function testDatabaseUri() {
  let base = process.env.MONGODB_URI_TEST;
  if (!base) {
    const file = path.resolve(here, '..', '..', '.env');
    if (fs.existsSync(file)) base = dotenv.parse(fs.readFileSync(file)).MONGODB_URI;
  }
  if (!base) return null;
  const url = new URL(base);
  url.pathname = `/${PREFIX}${crypto.randomBytes(4).toString('hex')}`;
  return url.toString();
}

export function dbNameOf(uri) {
  return new URL(uri).pathname.slice(1);
}

export const assertTestDb = (name) => {
  if (!name.startsWith(PREFIX)) throw new Error(`Refusing to touch database "${name}": integration tests only use ${PREFIX}*`);
};

/** Boot the real Express app on a random port, connected to the test database. */
export async function startServer(uri) {
  process.env.MONGODB_URI = uri;
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
  process.env.ALLOW_REGISTRATION = 'true';
  assertTestDb(dbNameOf(uri));

  const { connectDb } = await import('../../src/config/db.js');
  const { createApp } = await import('../../src/app.js');
  const mongoose = (await import('mongoose')).default;
  await connectDb();
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;

  const call = (token) => async (method, url, body) => {
    const res = await fetch(`${base}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const type = res.headers.get('content-type') || '';
    const json = type.includes('json') ? await res.json() : null;
    return { status: res.status, body: json, data: json?.data, raw: res };
  };

  return {
    base,
    mongoose,
    as: call,
    anonymous: call(null),
    async stop() {
      const name = mongoose.connection.db.databaseName;
      assertTestDb(name);
      // Atlas users often lack the dropDatabase privilege, so empty the throw-away database collection by collection.
      const collections = await mongoose.connection.db.listCollections().toArray();
      for (const c of collections) await mongoose.connection.db.collection(c.name).drop().catch(() => {});
      await mongoose.disconnect();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
