import mongoose from 'mongoose';
import { env } from './env.js';

mongoose.set('strictQuery', true);

export async function connectDb() {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 8000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  const isReplicaSet = Boolean(hello.setName) || hello.msg === 'isdbgrid';
  if (!isReplicaSet && !env.allowStandaloneMongo) {
    throw new Error(
      'MongoDB is running standalone, but MeraShop needs a replica set for transactions (orders, purchases, returns). ' +
        'Start it with `docker compose up -d`, use MongoDB Atlas, or set ALLOW_STANDALONE_MONGO=true for throw-away development only.',
    );
  }
  if (!isReplicaSet) console.warn('[db] Standalone MongoDB: multi-document changes are NOT atomic. Development use only.');
  // Make sure every index exists before serving traffic (transactions cannot create indexes).
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  return mongoose.connection;
}
