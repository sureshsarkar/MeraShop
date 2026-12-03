// Empties leftover throw-away integration-test databases (names starting with merashop_test_). Never touches any other database.
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();
const base = process.env.MONGODB_URI_TEST || process.env.MONGODB_URI;
if (!base) throw new Error('Set MONGODB_URI in server/.env');

await mongoose.connect(base, { serverSelectionTimeoutMS: 20000 });
const { databases } = await mongoose.connection.db.admin().listDatabases();
for (const { name } of databases.filter((d) => d.name.startsWith('merashop_test_'))) {
  const db = mongoose.connection.client.db(name);
  for (const c of await db.listCollections().toArray()) await db.collection(c.name).drop().catch(() => {});
  console.log(`emptied ${name}`);
}
await mongoose.disconnect();
