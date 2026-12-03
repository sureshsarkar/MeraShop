import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User, Shop } from '../models/index.js';
import { ROLE_PERMISSIONS } from '../constants/index.js';
import { asyncHandler, forbidden, unauthorized } from '../utils/http.js';

export const signToken = (user) =>
  jwt.sign({ sub: String(user._id), tv: user.tokenVersion }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

const tzCache = new Map();
/** Shop time zone, cached briefly because nearly every request needs it. */
export async function getShopTimezone(shopId) {
  const key = String(shopId);
  const hit = tzCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const shop = await Shop.findById(shopId).select('timezone');
  const value = shop?.timezone || 'Asia/Kolkata';
  tzCache.set(key, { value, expires: Date.now() + 60_000 });
  return value;
}

/** Verifies the Bearer token, loads the user and rejects disabled accounts or tokens issued before a password change. */
export const authenticate = asyncHandler(async (req, _res, next) => {
  const token = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) throw unauthorized();
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw unauthorized('Your session has expired. Please sign in again.');
  }
  const user = await User.findById(payload.sub);
  if (!user || !user.active || user.tokenVersion !== payload.tv) throw unauthorized('Your session is no longer valid. Please sign in again.');
  req.user = user;
  req.permissions = ROLE_PERMISSIONS[user.role] || [];
  req.timezone = await getShopTimezone(user.shop);
  next();
});

/** Allow the request when the user's role grants ANY of the listed permissions. */
export const requirePermission = (...needed) => (req, _res, next) => {
  if (needed.some((p) => req.permissions.includes(p))) return next();
  return next(forbidden('Your role does not allow this action.'));
};
