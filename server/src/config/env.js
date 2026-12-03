import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const bool = (value, fallback = false) => (value === undefined ? fallback : ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase()));

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 5000,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/merashop?replicaSet=rs0',
  // Dev-only escape hatch for a plain (non replica-set) mongod. Orders and purchases then run WITHOUT transactions.
  allowStandaloneMongo: bool(process.env.ALLOW_STANDALONE_MONGO),
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  allowRegistration: bool(process.env.ALLOW_REGISTRATION, true),
  uploadDir: path.resolve(root, process.env.UPLOAD_DIR || 'uploads'),
  serveClient: bool(process.env.SERVE_CLIENT),
  clientDist: path.resolve(root, '..', 'client', 'dist'),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'MeraShop <no-reply@merashop.local>',
  },
  stt: {
    url: process.env.STT_API_URL || '',
    key: process.env.STT_API_KEY || '',
    model: process.env.STT_MODEL || 'whisper-1',
  },
};

const weakSecrets = ['', 'replace_with_a_long_random_secret_before_deployment', 'secret', 'changeme'];

export function assertEnv() {
  if (weakSecrets.includes(env.jwtSecret) || env.jwtSecret.length < 24) {
    if (env.isProduction) throw new Error('JWT_SECRET must be set to a random string of at least 24 characters.');
    // Development convenience only: a per-process secret means sessions reset on restart.
    env.jwtSecret = `dev-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    console.warn('[config] JWT_SECRET is missing or weak; using a temporary development secret. Set a strong JWT_SECRET in server/.env.');
  }
}
