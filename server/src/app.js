import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler, sanitizeInput } from './middleware/common.js';
import router from './routes/index.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', Number(process.env.TRUST_PROXY) || 0);
  app.disable('x-powered-by');

  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // product images are loaded by the web app on another origin in development
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
      },
    },
  }));
  app.use(cors({ origin: env.clientUrl.split(',').map((s) => s.trim()), maxAge: 600 }));
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(sanitizeInput);

  app.use('/uploads', express.static(env.uploadDir, { maxAge: '7d', index: false, dotfiles: 'deny', setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff') }));

  app.get('/api/health', (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({ success: connected, data: { status: connected ? 'ok' : 'database_disconnected', uptime: Math.round(process.uptime()) } });
  });
  app.use('/api', router);
  app.use('/api', notFoundHandler);

  // Optional single-server deployment: Express also serves the built React app.
  if (env.serveClient && fs.existsSync(env.clientDist)) {
    app.use(express.static(env.clientDist, { index: false, maxAge: '1h' }));
    app.get('*', (req, res, next) => (req.path.startsWith('/uploads') ? next() : res.sendFile(path.join(env.clientDist, 'index.html'))));
  }

  app.use(errorHandler);
  return app;
}
