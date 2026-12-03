import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { AuditLog, Shop, User } from '../models/index.js';
import { ROLE_PERMISSIONS } from '../constants/index.js';
import { asyncHandler, badRequest, conflict, created, notFound, ok, pageMeta, parsePagination } from '../utils/http.js';
import { actorOf, audit, getSettings } from '../services/basics.js';
import { createBackup, restoreBackup } from '../services/backupService.js';
import { userPayload } from './auth.js';

// ---- shop profile --------------------------------------------------------------------------------------------------
export const getShop = asyncHandler(async (req, res) => ok(res, await Shop.findById(req.user.shop)));

export const updateShop = asyncHandler(async (req, res) => {
  const shop = await Shop.findByIdAndUpdate(req.user.shop, { $set: req.body }, { new: true, runValidators: true });
  audit(actorOf(req), 'shop.update', 'shop', shop._id, 'Shop profile updated');
  ok(res, shop);
});

export const uploadLogo = asyncHandler(async (req, res) => {
  const shop = await Shop.findByIdAndUpdate(req.user.shop, { logoUrl: req.file.publicUrl }, { new: true });
  audit(actorOf(req), 'shop.logo', 'shop', shop._id, 'Logo changed');
  ok(res, shop);
});

// ---- settings ------------------------------------------------------------------------------------------------------
export const getSettingsHandler = asyncHandler(async (req, res) => ok(res, await getSettings(req.user.shop)));

export const updateSettings = asyncHandler(async (req, res) => {
  const settings = await getSettings(req.user.shop);
  const set = {};
  for (const [section, values] of Object.entries(req.body)) {
    for (const [key, value] of Object.entries(values || {})) set[`${section}.${key}`] = value;
  }
  if (Object.keys(set).length) await settings.updateOne({ $set: set }, { runValidators: true });
  audit(actorOf(req), 'settings.update', 'settings', settings._id, `Changed: ${Object.keys(set).join(', ')}`);
  ok(res, await getSettings(req.user.shop));
});

// ---- staff ---------------------------------------------------------------------------------------------------------
export const listStaff = asyncHandler(async (req, res) => {
  const users = await User.find({ shop: req.user.shop }).sort({ role: 1, name: 1 });
  ok(res, users.map(userPayload).map((u, i) => ({ ...u, active: users[i].active, createdAt: users[i].createdAt })));
});

export const createStaff = asyncHandler(async (req, res) => {
  const { name, email, password, role, phone } = req.body;
  if (await User.exists({ email })) throw conflict('Someone already uses this email address.');
  const user = await User.create({ shop: req.user.shop, name, email, phone, role, passwordHash: await bcrypt.hash(password, 12) });
  audit(actorOf(req), 'staff.create', 'user', user._id, `${name} added as ${role}`);
  created(res, userPayload(user));
});

async function staffTarget(req) {
  const target = await User.findOne({ _id: req.params.id, shop: req.user.shop });
  if (!target) throw notFound('Staff member');
  if (target.role === 'owner') throw badRequest('The owner account cannot be changed here.');
  return target;
}

export const updateStaff = asyncHandler(async (req, res) => {
  const target = await staffTarget(req);
  Object.assign(target, req.body);
  if (req.body.active === false) target.tokenVersion += 1; // sign them out immediately
  await target.save();
  audit(actorOf(req), 'staff.update', 'user', target._id, `${target.name}: ${Object.keys(req.body).join(', ')}`);
  ok(res, { ...userPayload(target), active: target.active });
});

export const resetStaffPassword = asyncHandler(async (req, res) => {
  const target = await staffTarget(req);
  target.passwordHash = await bcrypt.hash(req.body.password, 12);
  target.tokenVersion += 1;
  await target.save();
  audit(actorOf(req), 'staff.password', 'user', target._id, `Password reset for ${target.name}`);
  ok(res, { message: 'Password updated.' });
});

export const rolesInfo = (_req, res) => ok(res, ROLE_PERMISSIONS);

// ---- audit log -----------------------------------------------------------------------------------------------------
export const listAudit = asyncHandler(async (req, res) => {
  const page = parsePagination(req.query, { defaultLimit: 30 });
  const filter = { shop: req.user.shop };
  if (req.query.action) filter.action = new RegExp(`^${req.query.action.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  if (req.query.user) filter.user = req.query.user;
  const [rows, total] = await Promise.all([AuditLog.find(filter).sort({ createdAt: -1 }).skip(page.skip).limit(page.limit), AuditLog.countDocuments(filter)]);
  ok(res, rows, pageMeta(page, total));
});

// ---- backup & restore ----------------------------------------------------------------------------------------------
export const downloadBackup = asyncHandler(async (req, res) => {
  const backup = await createBackup(req.user.shop);
  audit(actorOf(req), 'backup.download', 'shop', req.user.shop, 'Backup downloaded');
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="merashop-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.send(JSON.stringify(backup));
});

export const restoreHandler = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('Choose a backup file to restore.');
  if (req.body?.confirm !== 'RESTORE') throw badRequest('Type RESTORE to confirm. This replaces all current shop data.');
  let backup;
  try {
    backup = JSON.parse(req.file.buffer.toString('utf8'));
  } catch {
    throw badRequest('That backup file is not valid JSON.');
  }
  const counts = await restoreBackup(req.user.shop, backup);
  audit(actorOf(req), 'backup.restore', 'shop', req.user.shop, 'Data restored from backup', counts);
  ok(res, { restored: counts });
});

// ---- speech-to-text (optional alternative to the browser's Web Speech API) -------------------------------------------
export const voiceConfig = (_req, res) => ok(res, { serverSpeechAvailable: Boolean(env.stt.url && env.stt.key) });

export const transcribe = asyncHandler(async (req, res) => {
  if (!env.stt.url || !env.stt.key) throw badRequest('Server speech recognition is not configured. Set STT_API_URL and STT_API_KEY.');
  if (!req.file) throw badRequest('No audio received.');
  const form = new FormData();
  form.append('file', new Blob([req.file.buffer], { type: req.file.mimetype || 'audio/webm' }), req.file.originalname || 'speech.webm');
  form.append('model', env.stt.model);
  if (req.body?.language) form.append('language', String(req.body.language).slice(0, 2));
  const response = await fetch(env.stt.url, { method: 'POST', headers: { Authorization: `Bearer ${env.stt.key}` }, body: form });
  if (!response.ok) throw badRequest('The speech service could not understand that recording. Please try again or type the order.');
  const data = await response.json();
  ok(res, { text: String(data.text || '').trim() });
});
