import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, parseLocalDate, resolveRange, startOfDay, startOfFinancialYear, zonedParts } from '../../src/utils/tz.js';

const IST = 'Asia/Kolkata';

test('start of day follows the shop time zone, not the server', () => {
  // 23:30 UTC on 1 Jan is already 05:00 on 2 Jan in India.
  const instant = new Date('2026-01-01T23:30:00Z');
  assert.equal(startOfDay(instant, IST).toISOString(), '2026-01-01T18:30:00.000Z');
  assert.equal(startOfDay(instant, 'UTC').toISOString(), '2026-01-01T00:00:00.000Z');
});

test('addDays moves whole local days', () => {
  const instant = new Date('2026-03-10T10:00:00Z');
  assert.equal(addDays(instant, 1, IST).toISOString(), '2026-03-10T18:30:00.000Z');
  assert.equal(addDays(instant, -1, IST).toISOString(), '2026-03-08T18:30:00.000Z');
});

test('Indian financial year begins on 1 April', () => {
  assert.equal(startOfFinancialYear(new Date('2026-02-15T00:00:00Z'), IST).toISOString(), '2025-03-31T18:30:00.000Z');
  assert.equal(startOfFinancialYear(new Date('2026-06-15T00:00:00Z'), IST).toISOString(), '2026-03-31T18:30:00.000Z');
});

test('resolveRange: today / yesterday / custom', () => {
  const now = new Date('2026-05-20T08:00:00Z');
  const today = resolveRange({ range: 'today' }, IST, now);
  assert.equal(today.to - today.from, 86400000);
  const yesterday = resolveRange({ range: 'yesterday' }, IST, now);
  assert.equal(yesterday.to.getTime(), today.from.getTime());
  const custom = resolveRange({ range: 'custom', from: '2026-05-01', to: '2026-05-03' }, IST, now);
  assert.equal(custom.to - custom.from, 3 * 86400000);
  assert.throws(() => resolveRange({ range: 'custom', from: '2026-05-05', to: '2026-05-01' }, IST, now), /End date/);
  assert.throws(() => resolveRange({ range: 'custom' }, IST, now), /valid start/);
});

test('previous period has the same length', () => {
  const r = resolveRange({ range: 'last7' }, IST, new Date('2026-05-20T08:00:00Z'));
  assert.equal(r.to - r.from, r.prevTo - r.prevFrom);
  assert.equal(r.prevTo.getTime(), r.from.getTime());
});

test('parseLocalDate and zonedParts agree', () => {
  const d = parseLocalDate('2026-08-15', IST);
  assert.deepEqual(zonedParts(d, IST).day, 15);
  assert.equal(parseLocalDate('nope', IST), null);
});
