const test = require('node:test');
const assert = require('node:assert/strict');
const Logic = require('../chat/logic.js');
const now = new Date(2026, 11, 28);
const read = (t, step) => Logic.parseFreeText(t, now, step);

test('a number that is not people is never the passenger count', () => {
  for (const [text, want] of [
    ['تذكرة القاهرة جدة بكرة الصبح، فرد واحد ذهاب بس ومعايا 3 شنط', 1],
    ['تذكرة القاهرة جدة بكرة ومعايا 3 شنط', null], ['معايا تلات شنط', null], ['شنطتين 23 كيلو', null], ['شنطة 7 كيلو', null],
    ['من القاهرة لجدة 5 يناير', null], ['من القاهرة لجدة يوم 5', null], ['من القاهرة لجدة 5/1', null], ['من القاهرة لجدة الساعة 9', null],
    ['بعد 3 ايام', null], ['ابويا عنده 72 سنة', null], ['٣ شنط', null], ['القاهرة جدة بكرة 2', null], ['شنطة واحدة', null],
    ['من القاهرة للرياض 5 يناير فردين ومعاهم 4 شنط', 2], ['3 افراد ومعانا 5 شنط يوم 7 يناير', 3], ['احنا 4 ومعانا 2 شنط', 4]
  ]) assert.equal(read(text).adults, want, text);
});
test('the ways customers really give the count still work', () => {
  for (const [text, want] of [['فردين', 2], ['لفردين', 2], ['لفرد واحد', 1], ['3 مسافرين', 3], ['٣ أفراد', 3], ['خمسة افراد', 5], ['2 بالغ', 2], ['3 تذاكر لجدة', 3], ['شخصين', 2]])
    assert.equal(read(text).adults, want, text);
});
test('a bare number is a count only when the page asked for it', () => {
  for (const [text, want] of [['3', 3], ['٣', 3], ['اتنين', 2], ['واحد بس', 1], ['12', null]]) assert.equal(read(text, 'pax').adults, want, text);
  for (const step of ['date', 'cabin', undefined]) assert.equal(read('5', step).adults, null, String(step));
  assert.equal(read('3 شنط', 'pax').adults, null);
});
test('children and infants are not dropped or counted as adults', () => {
  const p = (t) => { const r = read(t); return [r.adults, r.children, r.infants]; };
  assert.deepEqual(p('2 كبار وطفل'), [2, 1, null]);
  assert.deepEqual(p('2 بالغ و 2 اطفال ورضيع'), [2, 2, 1]);
  assert.deepEqual(p('فردين وطفل 5 سنين'), [2, 1, null]);
  assert.deepEqual(p('4 افراد منهم طفلين'), [2, 2, null]);
});
