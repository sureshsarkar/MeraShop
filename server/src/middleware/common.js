import mongoose from 'mongoose';
import { ZodError } from 'zod';
import multer from 'multer';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http.js';

/** Validate and replace req.body / req.query / req.params with the parsed (and stripped) values. */
export const validate = (schemas) => (req, _res, next) => {
  try {
    for (const part of ['params', 'query', 'body']) {
      if (schemas[part]) req[part] = schemas[part].parse(req[part] ?? {});
    }
    next();
  } catch (error) {
    next(error);
  }
};

// Drop keys that could turn user input into a MongoDB operator ($where, $ne ...) or a nested path (a.b).
function strip(value) {
  if (Array.isArray(value)) return value.map(strip);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !k.startsWith('$') && !k.includes('.')).map(([k, v]) => [k, strip(v)]));
  }
  return value;
}
export function sanitizeInput(req, _res, next) {
  if (req.body) req.body = strip(req.body);
  if (req.query) req.query = strip(req.query);
  if (req.params) req.params = strip(req.params);
  next();
}

export function notFoundHandler(req, _res, next) {
  next(new HttpError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(error, req, res, _next) {
  const send = (status, message, errors) => res.status(status).json({ success: false, message, ...(errors ? { errors } : {}) });

  if (error instanceof ZodError) {
    const errors = error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return send(400, errors[0] ? `${errors[0].path ? `${errors[0].path}: ` : ''}${errors[0].message}` : 'Invalid input.', errors);
  }
  if (error instanceof HttpError) return send(error.status, error.message, error.details);
  if (error instanceof mongoose.Error.ValidationError) return send(400, Object.values(error.errors).map((e) => e.message).join(' '));
  if (error instanceof mongoose.Error.CastError) return send(400, 'That value is not valid.');
  if (error?.code === 11000) {
    const field = Object.keys(error.keyPattern || {}).find((k) => k !== 'shop') || 'value';
    return send(409, `That ${field.replace(/([A-Z])/g, ' $1').toLowerCase()} is already in use.`);
  }
  if (error instanceof multer.MulterError) return send(400, error.code === 'LIMIT_FILE_SIZE' ? 'That file is too large.' : error.message);
  if (error?.type === 'entity.too.large') return send(413, 'The request is too large.');
  if (error?.type === 'entity.parse.failed') return send(400, 'The request body is not valid JSON.');
  if (error?.status && error.status < 500) return send(error.status, error.message);

  console.error(`[error] ${req.method} ${req.originalUrl}`, error);
  return send(500, env.isProduction ? 'Something went wrong. Please try again.' : error.message);
}
