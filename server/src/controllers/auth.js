import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { Category, Setting, Shop, User } from '../models/index.js';
import { DEFAULT_CATEGORIES, ROLE_PERMISSIONS } from '../constants/index.js';
import { signToken } from '../middleware/auth.js';
import { asyncHandler, badRequest, conflict, created, forbidden, ok, unauthorized } from '../utils/http.js';
import { withTransaction } from '../utils/transaction.js';
import { sendMail } from '../utils/mailer.js';
import { actorOf, audit, getSettings } from '../services/basics.js';

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
// A fixed hash so a login for an unknown email takes as long as a real one (no account enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

export const userPayload = (user) => ({
  _id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role, shop: user.shop,
  permissions: ROLE_PERMISSIONS[user.role] || [], lastLoginAt: user.lastLoginAt,
});

export const register = asyncHandler(async (req, res) => {
  if (!env.allowRegistration) throw forbidden('New sign-ups are switched off on this server.');
  const { name, email, password, shopName, phone } = req.body;
  if (await User.exists({ email })) throw conflict('An account with this email already exists. Try signing in.');
  const passwordHash = await bcrypt.hash(password, 12);

  const { user, shop } = await withTransaction(async (session) => {
    const [shopDoc] = await Shop.create([{ name: shopName, phone }], { session });
    const [userDoc] = await User.create([{ shop: shopDoc._id, name, email, phone, passwordHash, role: 'owner', lastLoginAt: new Date() }], { session });
    shopDoc.owner = userDoc._id;
    await shopDoc.save({ session });
    await Setting.create([{ shop: shopDoc._id }], { session });
    await Category.create(DEFAULT_CATEGORIES.map((n) => ({ shop: shopDoc._id, name: n })), { session, ordered: true });
    return { user: userDoc, shop: shopDoc };
  });
  audit({ shop: shop._id, id: user._id, name: user.name, ip: req.ip }, 'auth.register', 'user', user._id, 'Shop created');
  created(res, { token: signToken(user), user: userPayload(user), shop, settings: await getSettings(shop._id) });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  const valid = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
  if (!user || !valid) throw unauthorized('Email or password is incorrect.');
  if (!user.active) throw forbidden('This account has been switched off. Please contact the shop owner.');
  user.lastLoginAt = new Date();
  await user.save();
  audit({ shop: user.shop, id: user._id, name: user.name, ip: req.ip }, 'auth.login', 'user', user._id, 'Signed in');
  const [shop, settings] = await Promise.all([Shop.findById(user.shop), getSettings(user.shop)]);
  ok(res, { token: signToken(user), user: userPayload(user), shop, settings });
});

export const logout = asyncHandler(async (req, res) => {
  audit(actorOf(req), 'auth.logout', 'user', req.user._id, 'Signed out');
  ok(res, { message: 'Signed out.' });
});

export const me = asyncHandler(async (req, res) => {
  const [shop, settings] = await Promise.all([Shop.findById(req.user.shop), getSettings(req.user.shop)]);
  ok(res, { user: userPayload(req.user), shop, settings });
});

export const updateProfile = asyncHandler(async (req, res) => {
  req.user.name = req.body.name;
  req.user.phone = req.body.phone;
  await req.user.save();
  ok(res, userPayload(req.user));
});

export const changePassword = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await bcrypt.compare(req.body.currentPassword, user.passwordHash))) throw badRequest('Your current password is not correct.');
  user.passwordHash = await bcrypt.hash(req.body.newPassword, 12);
  user.tokenVersion += 1; // signs out every other device
  await user.save();
  audit(actorOf(req), 'auth.password_change', 'user', user._id, 'Password changed');
  ok(res, { token: signToken(user), message: 'Password changed.' });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const generic = { message: 'If an account exists for that email, a reset link has been sent.' };
  const user = await User.findOne({ email: req.body.email, active: true });
  if (!user) return ok(res, generic);

  const token = crypto.randomBytes(32).toString('hex');
  user.passwordResetTokenHash = sha256(token);
  user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
  await user.save();

  const link = `${env.clientUrl.replace(/\/$/, '')}/reset-password?token=${token}`;
  const sent = await sendMail({
    to: user.email,
    subject: 'Reset your MeraShop password',
    text: `Hello ${user.name},\n\nUse this link to choose a new password (valid for 1 hour):\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
  });
  // Without SMTP in development the link is printed to the server console and returned so the flow can be tried end to end.
  return ok(res, !sent && !env.isProduction ? { ...generic, devResetLink: link } : generic);
});

export const resetPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({ passwordResetTokenHash: sha256(req.body.token), passwordResetExpires: { $gt: new Date() } })
    .select('+passwordResetTokenHash +passwordResetExpires');
  if (!user) throw badRequest('This reset link is invalid or has expired. Please request a new one.');
  user.passwordHash = await bcrypt.hash(req.body.password, 12);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpires = undefined;
  user.tokenVersion += 1;
  await user.save();
  audit({ shop: user.shop, id: user._id, name: user.name, ip: req.ip }, 'auth.password_reset', 'user', user._id, 'Password reset');
  ok(res, { message: 'Password updated. You can sign in now.' });
});
