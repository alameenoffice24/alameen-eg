const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Logic = require('../chat/logic.js');

test('greetAsk is one fixed line with its emoji inside the text', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../chat/copy.js'), 'utf8'), { window });
  assert.equal(window.COPY.raw.greetAsk.length, 1);
  assert.equal(window.COPY.raw.greetAsk[0].t, 'اختار الخدمة اللي محتاجها من القايمة 👇 ولو عندك سؤال أو مش لاقي اللي عايزه، اكتبلنا هنا وإحنا نساعدك');
  assert.equal(window.COPY.raw.greetAsk[0].e, '');
});

test('typed text routes by recognition, size, step and staff ownership', () => {
  assert.equal(Logic.typedTextRoute({ recognized: false, tiny: false, step: 'greeting', staff: false }), 'assistant');
  assert.equal(Logic.typedTextRoute({ recognized: false, tiny: false, step: 'from', staff: false }), 'assistant');
  assert.equal(Logic.typedTextRoute({ recognized: true, tiny: false, step: 'date', staff: false }), 'step');
  assert.equal(Logic.typedTextRoute({ recognized: false, tiny: true, step: 'summary', staff: false }), 'tiny');
  assert.equal(Logic.typedTextRoute({ recognized: false, tiny: false, step: 'summary', staff: true }), 'staff');
});

test('typed text at a picker step: short city text stays on the step, questions go to the assistant', () => {
  assert.equal(Logic.stepTypedHint('from', 'القاهرة'), 'airport');
  assert.equal(Logic.stepTypedHint('to', 'شرم الشيخ'), 'airport');
  assert.equal(Logic.stepTypedHint('from', 'هو انا محتاج فيزا للسعودية؟'), null);
  assert.equal(Logic.stepTypedHint('from', 'عايز اعرف الشنط المسموحة كام كيلو'), null);
  assert.equal(Logic.stepTypedHint('date', '10 يناير'), 'date');
  assert.equal(Logic.stepTypedHint('dateBack', '15/1'), 'date');
  assert.equal(Logic.stepTypedHint('date', 'السعر بيفرق لو سافرت الاسبوع الجاي؟'), null);
  assert.equal(Logic.stepTypedHint('pax', 'القاهرة'), null);
  assert.equal(Logic.stepTypedHint('greeting', 'جدة'), null);
});

test('«قطر» between two Haramain cities is the train, otherwise the country', () => {
  const service = (text) => Logic.parseFreeText(text, new Date(2026, 11, 24)).service;
  for (const t of ['عايز قطر من مكة للمدينة يوم 2 يناير لفردين ذهاب بس', 'القطر من جدة لمكة', 'قطار الحرمين']) assert.equal(service(t), 'haramain', t);
  for (const t of ['عايز اروح قطر من جدة', 'عايز اسافر قطر', 'طيران قطر من جدة للمدينة']) assert.notEqual(service(t), 'haramain', t);
  assert.equal(service('تأشيرة قطر'), 'visa');
});
