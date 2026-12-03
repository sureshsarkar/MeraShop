import { Notification } from '../models/index.js';
import { asyncHandler, notFound, ok, pageMeta, parsePagination } from '../utils/http.js';
import { buildDashboard, buildReport, REPORTS } from '../services/reportService.js';
import { refreshPeriodicNotifications } from '../services/notificationService.js';
import { reportWorkbook, sendWorkbook } from '../services/spreadsheetService.js';

export const dashboard = asyncHandler(async (req, res) => {
  refreshPeriodicNotifications(req.user.shop); // fire and forget; throttled
  ok(res, await buildDashboard(req.user.shop, req.timezone));
});

export const report = asyncHandler(async (req, res) => {
  const data = await buildReport(req.user.shop, req.params.type, req.query, req.timezone);
  if (!data) throw notFound('Report');
  ok(res, data);
});

export const exportReport = asyncHandler(async (req, res) => {
  const data = await buildReport(req.user.shop, req.params.type, req.query, req.timezone);
  if (!data) throw notFound('Report');
  await sendWorkbook(res, reportWorkbook(data), `merashop-${req.params.type}`, req.query.format === 'csv' ? 'csv' : 'xlsx');
});

export const reportTypes = (_req, res) => ok(res, Object.keys(REPORTS));

// ---- notifications -------------------------------------------------------------------------------------------------
export const listNotifications = asyncHandler(async (req, res) => {
  await refreshPeriodicNotifications(req.user.shop);
  const page = parsePagination(req.query, { defaultLimit: 30 });
  const filter = { shop: req.user.shop };
  if (req.query.unread) filter.isRead = false;
  if (req.query.type) filter.type = req.query.type;
  const [rows, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(page.skip).limit(page.limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ shop: req.user.shop, isRead: false }),
  ]);
  ok(res, rows, { ...pageMeta(page, total), unread });
});

export const unreadCount = asyncHandler(async (req, res) => ok(res, { unread: await Notification.countDocuments({ shop: req.user.shop, isRead: false }) }));

export const markRead = asyncHandler(async (req, res) => {
  const n = await Notification.findOneAndUpdate({ _id: req.params.id, shop: req.user.shop }, { isRead: true, readAt: new Date() }, { new: true });
  if (!n) throw notFound('Notification');
  ok(res, n);
});

export const markAllRead = asyncHandler(async (req, res) => {
  const result = await Notification.updateMany({ shop: req.user.shop, isRead: false }, { isRead: true, readAt: new Date() });
  ok(res, { updated: result.modifiedCount });
});

export const clearRead = asyncHandler(async (req, res) => {
  const result = await Notification.deleteMany({ shop: req.user.shop, isRead: true });
  ok(res, { deleted: result.deletedCount });
});
