const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../chat/logic.js');

test('keyword lines become buttons that send the keyword', () => {
  const r = L.botReply('تم استلام بيانات البحث ✈️\n\nالمسار: القاهرة ← جدة\n\nللتأكيد وبدء البحث اكتب: تم\nلإعادة إدخال البيانات اكتب: تعديل\nلتحديد عدد الركاب اكتب: ركاب\nللقائمة الرئيسية اكتب: 00\nللموظف اكتب: #');
  assert.deepEqual(r.rows.map(x => [x.num, x.label]), [['تم', 'تأكيد وبدء البحث'], ['تعديل', 'إعادة إدخال البيانات'], ['ركاب', 'تحديد عدد الركاب'], ['00', 'القائمة الرئيسية'], ['#', 'التواصل مع فريقنا']]);
  assert.ok(!r.lines.join('\n').includes('اكتب'));
  assert.ok(r.lines.join('\n').includes('القاهرة ← جدة'));
});

test('one-line menu is split into buttons', () => {
  const r = L.botReply('✈️ حجز طيران اختار نوع الرحلة: 1- ذهاب فقط 2- ذهاب وعودة 3- مدن متعددة 00- القائمة الرئيسية 99- إنهاء #- موظف');
  assert.deepEqual(r.lines, ['✈️ حجز طيران اختار نوع الرحلة:']);
  assert.deepEqual(r.rows.map(x => x.num), ['1', '2', '3', '00', '#']);
  assert.equal(r.rows[4].label, 'التواصل مع فريقنا');
});

test('"choose a number / press #" hint becomes one buttons hint, # button kept', () => {
  const r = L.botReply('⚠️ الاختيار غير واضح.\n\nاختار رقم من القائمة الظاهرة، أو اضغط # للتواصل مع موظف.\n\n1- 🇦🇪 الإمارات\n\n2- 🇧🇭 البحرين\n0- رجوع\n#- التواصل مع موظف');
  assert.deepEqual(r.lines, ['⚠️ الاختيار غير واضح.', '', 'اختار من الأزرار اللي تحت 👇']);
  assert.deepEqual(r.rows.map(x => x.num), ['1', '2', '0', '#']);
});

test('typed-city prompt keeps its instruction; "type #" line removed; # and 00 buttons present', () => {
  const r = L.botReply('⚠️ مش قادر أحدد المطار أو المدينة.\nاكتب اسم مدينة معروف أو كود IATA، مثال: القاهرة أو CAI.\nأو اكتب # لموظف.\n\n🛬 إلى أين؟\n\n00- القائمة الرئيسية\n99- إنهاء\n#- موظف');
  const text = r.lines.join('\n');
  assert.ok(text.includes('اكتب اسم مدينة'));
  assert.ok(!text.includes('أو اكتب #'));
  assert.ok(!text.includes('الأزرار'));
  assert.deepEqual(r.rows.map(x => x.num), ['00', '#']);
});

test('hint mentioning # / 00 adds the missing buttons', () => {
  const r = L.botReply('من فضلك اختر رقم من القائمة، أو اكتب 00 للرجوع للقائمة الرئيسية.');
  assert.deepEqual(r.rows.map(x => x.num), ['00']);
  assert.deepEqual(r.lines, ['اختار من الأزرار اللي تحت 👇']);
});

test('no موظف shown on the site; plain text untouched', () => {
  assert.deepEqual(L.botReply('ولو محتاج توضيح، ابعت التفاصيل المتاحة وموظف من المكتب يساعدك.').lines, ['ولو محتاج توضيح، ابعت التفاصيل المتاحة وحد من فريقنا يساعدك.']);
  assert.deepEqual(L.botReply('السعر 1500 جنيه للفرد'), { lines: ['السعر 1500 جنيه للفرد'], rows: [] });
});

test('results tail: flight-code hints dropped when cards are shown', () => {
  const r = L.botReply('تقدر تشوف أكتر:\n11) حسب شركة الطيران\nلو حابب نحجزلك رحلة من دول، ابعت رقم الرحلة مثل W1 أو X2.\n‏ابعت كود الرحلة اللي اخترتها — مثلاً: X1 أو W6\n00- القائمة الرئيسية', { allowParen: true, dropCodeHint: true });
  assert.deepEqual(r.lines, ['تقدر تشوف أكتر:']);
  assert.deepEqual(r.rows.map(x => x.num), ['11', '00']);
});

test('only the real main menu counts as main menu (sub-menus are shown with their buttons)', () => {
  const fs = require('node:fs'), path = require('node:path');
  assert.equal(L.looksLikeMainMenu('أهلاً بيك في مكتب الأمين ✈️\n\nاختار رقم الخدمة 👇\n\n1- ✈️ حجز / تعديل طيران\n2- 📋 تأشيرات\n00- القائمة الرئيسية\n99- إنهاء\n#- موظف'), true);
  assert.equal(L.looksLikeMainMenu('أهلاً بيك في مكتب الأمين ✈️ اختار رقم الخدمة 👇 1- ✈️ حجز / تعديل طيران 2- 📋 تأشيرات'), true);
  assert.equal(L.looksLikeMainMenu('📋🌍 خدمات التأشيرات\n\nاختار رقم الخدمة المطلوبة:\n1- 🇦🇪 الإمارات\n2- 🇧🇭 البحرين\n00- القائمة الرئيسية\n99- إنهاء\n#- موظف'), false);
  assert.equal(L.looksLikeMainMenu('🛬 إلى أين؟\nمثال: جدة أو JED\n\n00- القائمة الرئيسية\n99- إنهاء\n#- موظف'), false);
  assert.equal(L.looksLikeMainMenu('🕋 برامج العمرة\n\n1- برنامج اقتصادي\n00- القائمة الرئيسية\n99- إنهاء\n#- موظف'), false);
});
