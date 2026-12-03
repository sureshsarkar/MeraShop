import { DEFAULT_TIMEZONE } from '../constants/index.js';

// Day boundaries must follow the shop's local time (India = Asia/Kolkata), never the server's.

function offsetMinutes(date, timeZone) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName')?.value;
  const match = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(part || '');
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3] || 0);
  return match[1] === '-' ? -minutes : minutes;
}

/** Calendar parts of `date` as seen in `timeZone`. */
export function zonedParts(date, timeZone = DEFAULT_TIMEZONE) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, Number(p.value)]),
  );
  return parts;
}

/** The instant at which the local calendar day (y, m, d) begins in `timeZone`. */
export function zonedMidnight(year, month, day, timeZone = DEFAULT_TIMEZONE) {
  const guess = new Date(Date.UTC(year, month - 1, day));
  return new Date(guess.getTime() - offsetMinutes(guess, timeZone) * 60000);
}

export function startOfDay(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const { year, month, day } = zonedParts(date, timeZone);
  return zonedMidnight(year, month, day, timeZone);
}

export function addDays(date, days, timeZone = DEFAULT_TIMEZONE) {
  const { year, month, day } = zonedParts(date, timeZone);
  return zonedMidnight(year, month, day + days, timeZone);
}

export function startOfMonth(date = new Date(), timeZone = DEFAULT_TIMEZONE, monthOffset = 0) {
  const { year, month } = zonedParts(date, timeZone);
  return zonedMidnight(year, month + monthOffset, 1, timeZone);
}

/** Indian financial year starts on 1 April. */
export function startOfFinancialYear(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const { year, month } = zonedParts(date, timeZone);
  return zonedMidnight(month >= 4 ? year : year - 1, 4, 1, timeZone);
}

export function startOfYear(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const { year } = zonedParts(date, timeZone);
  return zonedMidnight(year, 1, 1, timeZone);
}

/** Parse "YYYY-MM-DD" as a local day start in the shop time zone. */
export function parseLocalDate(text, timeZone = DEFAULT_TIMEZONE) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(text || ''));
  if (!match) return null;
  return zonedMidnight(Number(match[1]), Number(match[2]), Number(match[3]), timeZone);
}

/**
 * Resolve a report range preset to [from, to) plus the equally long previous period for growth comparison.
 */
export function resolveRange({ range = 'last7', from, to } = {}, timeZone = DEFAULT_TIMEZONE, now = new Date()) {
  const today = startOfDay(now, timeZone);
  const tomorrow = addDays(now, 1, timeZone);
  let start;
  let end;
  let label;
  switch (range) {
    case 'today': start = today; end = tomorrow; label = 'Today'; break;
    case 'yesterday': start = addDays(now, -1, timeZone); end = today; label = 'Yesterday'; break;
    case 'last30': start = addDays(now, -29, timeZone); end = tomorrow; label = 'Last 30 days'; break;
    case 'this_month': start = startOfMonth(now, timeZone); end = tomorrow; label = 'This month'; break;
    case 'last_month': start = startOfMonth(now, timeZone, -1); end = startOfMonth(now, timeZone); label = 'Last month'; break;
    case 'this_year': start = startOfYear(now, timeZone); end = tomorrow; label = 'This year'; break;
    case 'this_fy': start = startOfFinancialYear(now, timeZone); end = tomorrow; label = 'This financial year'; break;
    case 'custom': {
      start = parseLocalDate(from, timeZone);
      const last = parseLocalDate(to, timeZone);
      if (!start || !last) throw Object.assign(new Error('Choose a valid start and end date.'), { status: 400 });
      end = addDays(last, 1, timeZone);
      if (end <= start) throw Object.assign(new Error('End date must be on or after the start date.'), { status: 400 });
      label = 'Custom range';
      break;
    }
    case 'last7':
    default: start = addDays(now, -6, timeZone); end = tomorrow; label = 'Last 7 days'; break;
  }
  const span = end.getTime() - start.getTime();
  return { from: start, to: end, prevFrom: new Date(start.getTime() - span), prevTo: start, label, timeZone };
}
