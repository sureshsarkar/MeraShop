import { Counter, Setting, AuditLog } from '../models/index.js';

/** Next running number for a shop, e.g. ORD-000042. Atomic, and part of the caller's transaction when `session` is given. */
export async function nextNumber(shopId, key, prefix, { session, pad = 6 } = {}) {
  const counter = await Counter.findOneAndUpdate(
    { shop: shopId, key },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true, session },
  );
  return `${prefix}-${String(counter.seq).padStart(pad, '0')}`;
}

/** Shop settings, created with defaults on first use. */
export async function getSettings(shopId, session) {
  let setting = await Setting.findOne({ shop: shopId }).session(session ?? null);
  if (!setting) {
    try {
      [setting] = await Setting.create([{ shop: shopId }], { session });
    } catch (error) {
      if (error.code !== 11000) throw error;
      setting = await Setting.findOne({ shop: shopId }).session(session ?? null);
    }
  }
  return setting;
}

/** Append to the audit trail. Never throws: auditing must not break the business operation. */
export async function audit(actor, action, entity, entityId, summary, meta) {
  try {
    await AuditLog.create({
      shop: actor.shop,
      user: actor.id,
      userName: actor.name,
      action,
      entity,
      entityId: entityId ? String(entityId) : undefined,
      summary,
      meta,
      ip: actor.ip,
    });
  } catch (error) {
    console.error('[audit] failed to write audit log:', error.message);
  }
}

/** Build the "actor" used by services and audit from an Express request. */
export const actorOf = (req) => ({ id: req.user._id, name: req.user.name, shop: req.user.shop, role: req.user.role, ip: req.ip });
