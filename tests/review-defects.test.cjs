const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Logic = require('../chat/logic.js');
const source = fs.readFileSync(require.resolve('../chat/app.js'), 'utf8');
// Execute the actual handlers with DOM/transport boundaries replaced by small fakes.
function handler(name) {
  const start = source.indexOf('  function ' + name + '(');
  assert.ok(start >= 0, name);
  const firstLine = source.slice(start, source.indexOf('\n', start));
  if (firstLine.endsWith(' }')) return firstLine;
  return source.slice(start, source.indexOf('\n  }', start) + 4);
}
function harness() {
  const chips = [], messages = [], sent = [], steps = [];
  const element = () => ({ dataset: {}, classList: { add() {} }, appendChild() {}, querySelector: () => ({}), remove() { this.removed = true; } });
  const ctx = { Logic, Date, Promise, JSON, Array, Object, String, clearTimeout() {}, clearInterval() {},
    botQueue: new Promise(() => {}),
    assistantResume: { step: 'date', state: { service: 'flight', date: 'old' } }, resumeToken: 0,
    state: { service: 'flight', date: 'old' }, currentStep: 'date', staffMode: 'bot', staffAgent: '',
    activeResults: null, summaryCard: null, handoffActive: false, conversationEpoch: 0,
    staffConversationTimer: 0, staffHandoffTimer: 0, botTimer: 0, nudgeTimer: 0, elapsedTimer: 0,
    activeCalendarClose: null, searchToken: 0, transport: { send: () => new Promise(() => {}) },
    withTyping: promise => promise, sessionStorage: { removeItem() {} },
    app: element(), headerName: element(), headerStatus: element(), avatar: element(), composer: element(),
    COPY: { say: () => ({}) }, Events: { track() {} },
    log: { querySelectorAll: () => chips.filter(c => !c.removed), appendChild() {} },
    node: element, makeChip: (option, click) => { const c = { ...element(), click }; chips.push(c); return c; },
    addMe: t => messages.push(t), botSay: t => sent.push(t), showStep: s => steps.push(s),
    menuNumber: Logic.serviceNumber,
    freshState: () => ({}), deliver: () => Promise.resolve(), newRequestId: () => 'test',
    readConversation: () => Promise.resolve({}), sessionSeed: () => 'test',
  };
  for (const n of ['resetSilence','dropLineOptions','retireResults','clearAnswers','addBot','appendServiceChips',
    'scrollLog','notifyHidden','appendAssistantBubble','happy','syncStaffControls','stopWaiting',
    'answer','clearAirportPicker','clearStoredHandoff','runHandoff','leaveResultsForStaff','markSeen',
    'ensureStaffStatus','startWaiting','refreshStaffConversation','selectService']) ctx[n] = () => {};
  vm.createContext(ctx);
  for (const n of ['clearAssistantResume','showGreeting','handleFreeText','showAssistantText','serviceTap',
    'openHandoff','enterStaffFromAssistant','updateStaffUi','resetClientConversation','selectService','enterAssistant']) vm.runInContext(handler(n), ctx);
  return { ctx, chips, messages, sent, steps };
}

test('round-trip and multicity retain every leg and its wording', () => {
  for (const count of [2, 3]) {
    const legs = Array.from({ length: count }, (_, i) => ({ date: i ? `العودة ${i}` : 'الذهاب غداً', route: `مدينة ${i} ← مدينة ${i+1}`, stops: `توقف ${i}`, depart: `0${i}:00`, arrive: `1${i}:00` }));
    const text = '📌 شركة — (X1)\n' + legs.map(l => `📅 ${l.date}\n📍 ${l.route}\n🧭 ${l.stops}\n⏰ ${l.depart} ← ${l.arrive}`).join('\n');
    const flight = Logic.parseResultsText(text).flights[0];
    assert.deepEqual(flight.legs, legs);
    assert.equal(flight.dep, legs[0].depart);
  }
  assert.equal(Logic.parseResultsText('📌 شركة — (X1)\n📍 أ ← ب\n📍 ب ← ج').flights[0].legs.length, 2);
});

test('recognized questions bypass booking parsing for both question marks', () => {
  for (const mark of ['؟', '?']) {
    const h = harness(), text = 'السعر بيفرق لو سافرت الاسبوع الجاي' + mark;
    h.ctx.Logic = { ...Logic, parseFreeText() { assert.fail('question reached parser'); } };
    h.ctx.handleFreeText(text);
    assert.equal(h.ctx.state.date, 'old');
    assert.deepEqual(h.sent, [text]); assert.deepEqual(h.messages, [text]);
  }
});

test('empty airport lookup forces assistant once without reapplying hints', () => {
  const h = harness(); h.ctx.currentStep = 'from';
  h.ctx.Logic = { ...Logic, parseFreeText() { assert.fail('forced fallback reached parser'); } };
  h.ctx.handleFreeText('مدينة غير موجودة', { forceAssistant: true });
  assert.deepEqual(h.sent, ['مدينة غير موجودة']); assert.equal(h.messages.length, 1);
  const start = source.indexOf("event.preventDefault(); var asked");
  vm.runInContext(source.slice(start, source.indexOf('\n', start)), Object.assign(h.ctx, {
    event: { preventDefault() {} }, input: { value: 'مطار مجهول' },
    handleFreeText(text, options) { assert.equal(text, 'مطار مجهول'); assert.equal(options.forceAssistant, true); }
  }));
});

test('reset, greeting, new service and successful resume invalidate detached chips', () => {
  for (const action of [c => c.handleFreeText('00'), c => c.showGreeting(false), c => c.serviceTap('visa','تأشيرات'), c => c.serviceTap('flight','طيران'), c => c.resetClientConversation(false)]) {
    const h = harness(); h.ctx.showAssistantText('إجابة'); const old = h.chips.at(-1), token = h.ctx.resumeToken;
    action(h.ctx);
    assert.equal(h.ctx.assistantResume, null); assert.ok(old.removed); assert.ok(h.ctx.resumeToken > token);
    const state = h.ctx.state; old.click(); assert.equal(h.ctx.state, state); assert.deepEqual(h.steps, []);
  }
  const h = harness(); h.ctx.showAssistantText('إجابة'); const chip = h.chips.at(-1);
  chip.click(); chip.click(); assert.deepEqual(h.steps, ['date']); assert.equal(h.ctx.assistantResume, null);
  h.ctx.assistantResume = { step: 'pax', state: {} }; h.ctx.showAssistantText('إجابة جديدة');
  chip.click(); assert.deepEqual(h.steps, ['date']);
});

test('all staff-entry paths clear resume; staff-owned clicks and replies cannot restore it', () => {
  for (const action of [c => c.openHandoff(), c => c.enterStaffFromAssistant(null), c => c.updateStaffUi('queued'), c => c.updateStaffUi('joined')]) {
    const h = harness(); h.ctx.showAssistantText('إجابة'); const chip = h.chips.at(-1);
    action(h.ctx); assert.equal(h.ctx.assistantResume, null); assert.ok(chip.removed);
    chip.click(); assert.deepEqual(h.steps, []);
  }
  for (const mode of ['queued', 'joined']) {
    const h = harness(); h.ctx.showAssistantText('إجابة'); h.ctx.staffMode = mode;
    h.chips.at(-1).click(); assert.deepEqual(h.steps, []);
    h.ctx.showAssistantText('رد متأخر'); assert.ok(h.chips.every(c => c.removed));
  }
});

test('interrupted search and results resume at the summary renderer', () => {
  for (const step of ['search', 'results', 'date']) {
    const h = harness(); h.ctx.assistantResume.step = step; h.ctx.showAssistantText('إجابة');
    h.chips.at(-1).click(); assert.deepEqual(h.steps, [step === 'date' ? 'date' : 'summary']);
    assert.equal(h.ctx.state.date, 'old');
  }
});

test('results commands, # and 00 retain priority over forced assistant routing', () => {
  for (const command of ['#','00','11']) {
    const h = harness(); let handled = false;
    if (command === '11') { h.ctx.currentStep = 'results'; h.ctx.activeResults = { command: () => () => { handled = true; } }; }
    h.ctx.handleFreeText(command, { forceAssistant: true }); assert.deepEqual(h.sent, []);
    if (command === '11') assert.ok(handled);
  }
});
