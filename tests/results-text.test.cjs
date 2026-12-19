const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Logic = require('../chat/logic.js');

const messages = JSON.parse(fs.readFileSync(path.join(__dirname, '../../fixture-v3-results.json'), 'utf8'));

test('split result messages parse as 4 + 1 flights with exact price and baggage wording', () => {
  const first = Logic.parseResultsText(messages[0]);
  const second = Logic.parseResultsText(messages[1]);
  assert.equal(first.flights.length, 4);
  assert.equal(second.flights.length, 1);
  assert.equal(first.flights[0].priceText, '5,395 جنيه');
  assert.equal(first.flights[0].baggageText, '🎒7 فقط');
  assert.equal(first.flights[3].baggageText, '🧳 الشحن يُؤكد أثناء الحجز + 🎒7 = 7,417ج');
  assert.equal(second.flights[0].baggageText, '🧳20 + 🎒7 = 7,736ج');
  assert.equal(second.flights[0].priceText, '7,736ج');
  assert.deepEqual(second.flights[0].warnings, ['⚠️ يتم تأكيد الأمتعة والأسعار قبل إتمام الحجز.']);
  assert.equal(first.flights[0].airlineCode, 'SM');
  assert.equal(second.flights[0].airlineCode, 'XY');
  assert.match(first.intro[0], /^🔍 القاهرة ← جدة$/);
  assert.equal(second.tail.at(-1), '# - فريق حجز الطيران');
});

test('non-results text returns null', () => {
  assert.equal(Logic.parseResultsText('رسالة عادية من المساعد'), null);
});

test('WhatsApp bold pairs are stripped and lone asterisks stay', () => {
  assert.equal(Logic.stripWhatsAppBold('قبل *نص عريض* وبعد * وحيدة'), 'قبل نص عريض وبعد * وحيدة');
});

test('result menu includes refine, home and staff choices', () => {
  assert.deepEqual(Logic.parseMenu(messages[1], true).map(row => row.num), ['11', '12', '13', '14', '00', '#']);
});

test('a numbered list «1) …» in an ordinary bot reply never becomes menu buttons', () => {
  assert.deepEqual(Logic.parseMenu('المطلوب:\n1) صورة الباسبور\n2) صورة شخصية'), []);
  assert.deepEqual(Logic.parseMenu('1 - حجز طيران\n2 - تأشيرات').map(row => row.num), ['1', '2']);
});

test('a flight with no 💰 line shows the total already written in its baggage line', () => {
  const all = messages.map(m => Logic.parseResultsText(m)).filter(Boolean).flatMap(p => p.flights);
  const w6 = all.find(f => f.flightNo === 'W6'), w8 = all.find(f => f.flightNo === 'W8');
  assert.equal(w6.priceText, '7,417ج'); assert.equal(w8.priceText, '7,736ج');
  assert.equal(all.find(f => f.flightNo === 'X1').priceText, '5,395 جنيه');
});
