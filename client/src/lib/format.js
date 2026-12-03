import { UNIT_LABELS } from './constants.js';

let timeZone = 'Asia/Kolkata';
export const setFormatTimeZone = (tz) => { if (tz) timeZone = tz; };

/** Money: integer paise -> "₹1,25,000" / "₹445.50" (Indian digit grouping). */
export function inr(paise, { sign = false } = {}) {
  const value = (Number(paise) || 0) / 100;
  const whole = Number.isInteger(value);
  const text = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(Math.abs(value));
  if (value < 0) return `-${text}`;
  return sign && value > 0 ? `+${text}` : text;
}

/** Compact money for chart axes and tight cards: ₹1.2L, ₹45K. */
export function inrCompact(paise) {
  const v = (Number(paise) || 0) / 100;
  if (v >= 10000000) return `₹${(v / 10000000).toFixed(1)}Cr`;
  if (v >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
  if (v >= 1000) return `₹${(v / 1000).toFixed(1)}K`;
  return `₹${Math.round(v)}`;
}

export const num = (n, digits = 3) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(Number(n) || 0);
export const qtyText = (qty, unit) => `${num(qty)} ${UNIT_LABELS[unit] || unit || ''}`.trim();

export const toPaise = (rupees) => {
  const n = Number(String(rupees ?? '').replace(/[₹,\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100 + (n < 0 ? -1e-7 : 1e-7)) : 0;
};
export const toRupees = (paise) => (Number(paise) || 0) / 100;

const dateOptions = { day: '2-digit', month: 'short', year: 'numeric' };
export const dateText = (value) => (value ? new Date(value).toLocaleDateString('en-IN', { ...dateOptions, timeZone }) : '—');
export const timeText = (value) => (value ? new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone }) : '');
export const dateTimeText = (value) => (value ? `${dateText(value)}, ${timeText(value)}` : '—');

/** "YYYY-MM-DD" for a date input, in the shop's time zone. */
export function isoDate(value = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
  return parts;
}

export const relativeDays = (value) => {
  if (!value) return '';
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86400000);
  if (days <= 0) return 'today';
  return days === 1 ? '1 day ago' : `${days} days ago`;
};

export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || 'M';
export const percent = (n) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${n}%`);
export const titleCase = (text = '') => text.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
