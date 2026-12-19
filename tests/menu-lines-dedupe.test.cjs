const assert = require('assert');
const L = require('../chat/logic.js');
const tail = ['تقدر تشوف أكتر من اختيار من نفس النتايج:', '11) حسب شركة الطيران', '12) حسب التوقيت', 'ابعت كود الرحلة اللي اخترتها — مثلا: X1 أو W6', '00- القائمة الرئيسية', '#- فريق حجز الطيران'];
assert.deepStrictEqual(L.withoutMenuLines(tail, true, true), ['تقدر تشوف أكتر من اختيار من نفس النتايج:']);
assert.deepStrictEqual(L.withoutMenuLines(['اختار:', '1- عمرة', '2- فيزا', ''], false, false), ['اختار:']);
assert.deepStrictEqual(L.withoutMenuLines(['1- عمرة'], false, false), []);
assert.deepStrictEqual(L.withoutMenuLines(['السعر 1500 جنيه'], false, false), ['السعر 1500 جنيه']);
console.log('menu-lines-dedupe OK');
