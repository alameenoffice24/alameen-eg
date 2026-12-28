const test = require('node:test');
const assert = require('node:assert/strict');
const Logic = require('../chat/logic.js');
test('plain trip data stays with the form, anything more goes to the one brain', () => {
  for (const t of ['تذكرة القاهرة جدة بكرة لفردين', 'من القاهرة للرياض 5 يناير', 'محتاج تذكرة من القاهرة لدبي ذهاب وعودة', 'القاهرة جدة 5/1 فرد واحد سياحي']) assert.equal(Logic.needsAssistant(t), false, t);
  for (const t of ['تذكرة القاهرة جدة بكرة ومعايا 3 شنط', 'عايز تذكرة لأمي لجدة يوم 10 يناير ومش بتقدر تمشي', 'أرخص رحلة لجدة بكرة', 'عايز أطلع أبويا وأمي عمرة', 'قلقان على والدتي مسافرة لوحدها']) assert.equal(Logic.needsAssistant(t), true, t);
});
