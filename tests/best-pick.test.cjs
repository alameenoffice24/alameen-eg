const test = require('node:test');
const assert = require('node:assert/strict');
const Logic = require('../chat/logic.js');
const leg = (direct, bag) => ({ route: 'CAI ← RUH', direct, stops: direct ? 0 : 1, baggage: bag });
const row = (flightNo, price, direct, bag) => ({ flightNo, airline: 'شركة', priceText: price + ' جنيه', direct, stops: direct ? 0 : 1, legs: [leg(direct, bag)] });

test('recognises the «which is best» question and nothing else', () => {
  for (const t of ['طب أنهي واحدة فيهم أحسن؟', 'ترشحلي إيه؟', 'انت لو مكاني تختار إيه؟']) assert.ok(Logic.asksBest(t), t);
  for (const t of ['طب لو السعر نزل هتعرف تبلغني؟', 'عايز مباشر', '61']) assert.ok(!Logic.asksBest(t), t);
});
test('prefers a checked bag and says what the cheaper one is missing', () => {
  const p = Logic.bestPick([row('X1', '26,000', false, null), row('W2', '29,000', true, { checkedPresent: true, checkedPieces: 1, checkedKg: 30 })]);
  assert.equal(p.flightNo, 'W2'); assert.match(p.text, /X1/); assert.match(p.text, /من غير شنطة/);
});
