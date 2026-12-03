import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { badRequest } from '../utils/http.js';

fs.mkdirSync(env.uploadDir, { recursive: true });

const IMAGE_TYPES = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };

// Magic numbers: the declared mime type is client-controlled, so check what the file really is.
const SIGNATURES = {
  '.png': (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  '.jpg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.webp': (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP',
};

const imageStorage = multer.diskStorage({
  destination: env.uploadDir,
  filename: (_req, file, cb) => cb(null, `${crypto.randomBytes(16).toString('hex')}${IMAGE_TYPES[file.mimetype]}`),
});

export const uploadImage = multer({
  storage: imageStorage,
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => (IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(badRequest('Upload a PNG, JPG or WebP image.'))),
}).single('image');

/** Run after uploadImage: rejects (and deletes) files whose bytes do not match an allowed image format. */
export function verifyImage(req, _res, next) {
  if (!req.file) return next(badRequest('Choose an image to upload.'));
  const ext = path.extname(req.file.filename);
  const head = Buffer.alloc(12);
  const fd = fs.openSync(req.file.path, 'r');
  fs.readSync(fd, head, 0, 12, 0);
  fs.closeSync(fd);
  if (!SIGNATURES[ext]?.(head)) {
    fs.unlink(req.file.path, () => {});
    return next(badRequest('That file is not a valid image.'));
  }
  req.file.publicUrl = `/uploads/${req.file.filename}`;
  return next();
}

/** In-memory upload for spreadsheets (product import) and audio (speech-to-text). */
export const uploadSheet = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => (/\.(xlsx|csv)$/i.test(file.originalname) ? cb(null, true) : cb(badRequest('Upload an .xlsx or .csv file.'))),
}).single('file');

export const uploadAudio = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } }).single('audio');

export const uploadBackup = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 1 } }).single('file');
