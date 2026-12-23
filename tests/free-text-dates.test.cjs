const test = require('node:test');
const assert = require('node:assert/strict');
const Logic = require('../chat/logic.js');
const now = new Date(2026, 11, 23);

test('both dates, passengers and round trip are kept from one sentence', () => {
  const p = Logic.parseFreeText('عايز تذكرة من القاهرة للرياض يوم 10 فبراير والعودة يوم 17 فبراير لفردين', now);
  assert.equal(p.date, '2027-02-10'); assert.equal(p.dateBack, '2027-02-17'); assert.equal(p.tripType, 'roundtrip');
  assert.equal(p.adults, 2); assert.equal(p.from, 'CAI'); assert.equal(p.to, 'RUH');
});
test('one date stays one date, past day of this year rolls over, impossible day ignored', () => {
  const one = Logic.parseFreeText('رحلة من القاهرة لجدة يوم ٢٥ يناير', now);
  assert.equal(one.date, '2027-01-25'); assert.equal(one.dateBack, undefined); assert.equal(one.tripType, null);
  assert.equal(Logic.parseFreeText('يوم 1 ديسمبر', now).date, '2027-12-01');
  assert.equal(Logic.parseFreeText('يوم 31 فبراير', now).date, null);
});

test('relative «بعد تلات ايام» is a date', () => {
  assert.equal(Logic.parseFreeText('من القصيم للقاهرة بعد تلات أيام', now).date, '2026-12-26');
  assert.equal(Logic.parseFreeText('بعد يومين', now).date, '2026-12-25');
  assert.equal(Logic.parseFreeText('بعد 3 ساعات', now).date, null);
});
