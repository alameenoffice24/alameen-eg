(function () {
  'use strict';

  var STEP_LIST = ['greeting', 'tripType', 'from', 'to', 'date', 'dateBack', 'multiLeg', 'pax', 'cabin', 'summary', 'search', 'results'];
  var app = document.querySelector('.app');
  var log = document.querySelector('.log');
  ['wheel', 'touchmove', 'keydown'].forEach(function (ev) { log.addEventListener(ev, function () { userScrolledAt = Date.now(); }, { passive: true }); });
  var avatar = document.querySelector('.avatar');
  var dockChips = document.querySelector('.dock-chips');
  var composer = document.querySelector('.composer');
  var dock = document.querySelector('.dock');
  var transport = Transport.create();
  var realHandoff = transport.handoffMode === 'real';
  var state = freshState();
  var currentStep = 'greeting';
  var returnToSummary = false;
  var searchPending = false;
  var typingCount = 0;
  var moodTimer = 0;
  var nudgeTimer = 0;
  var summaryCard = null;
  var userScrolledAt = 0;
  var lastBotAt = 0;
  var nudgeShown = false;
  var searchToken = 0;
  var elapsedTimer = 0;
  var slowShown = false;
  var query = new URLSearchParams(location.search);
  var nudgeMs = Math.max(0, Number(query.get('nudge')) || 45000);
  var summarySeed = sessionSeed();

  function sessionSeed() {
    var key = 'chatlab_summary_seed', value = '';
    try { value = sessionStorage.getItem(key) || ''; } catch (ignore) {}
    if (!value) { value = Date.now().toString(36) + Math.random().toString(36).slice(2); try { sessionStorage.setItem(key, value); } catch (ignore2) {} }
    return value;
  }

  app.dataset.mode = transport.mode;
  document.querySelector('.demo-badge').hidden = transport.mode === 'live';

  var Events = (function () {
    var key = 'chatlab_events';
    var counts = {};
    try { counts = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (ignore) { counts = {}; }
    function track(name, props) {
      var safe = {};
      Object.keys(props || {}).forEach(function (keyName) {
        var value = props[keyName];
        if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') safe[keyName] = value;
      });
      counts[name] = (Number(counts[name]) || 0) + 1;
      try { localStorage.setItem(key, JSON.stringify(counts)); } catch (ignore) {}
      return { name: name, props: safe };
    }
    function snapshot() { return Object.assign({}, counts); }
    window.__chatEvents = snapshot;
    return { track: track };
  })();
  window.Events = Events;

  function freshState() {
    return { service: null, tripType: null, from: null, to: null, date: null, dateBack: null, legs: [], adults: 1, children: 0, infants: 0, cabin: null };
  }

  function node(tag, className, text) {
    var item = document.createElement(tag);
    if (className) item.className = className;
    if (text != null) item.textContent = text;
    return item;
  }

  // Show the newest thing properly: if the newest block is taller than the viewport, show its TOP (so it is read from the start),
  // otherwise the bottom. Re-run once after the entrance animation settles unless the customer scrolled by hand meanwhile.
  function placeLog() {
    var last = log.lastElementChild;
    while (last && (last.classList.contains('typing') && !last.previousElementSibling)) last = last.previousElementSibling;
    if (last && last.offsetHeight > log.clientHeight - 24) log.scrollTop = Math.max(0, last.offsetTop - log.offsetTop - 8);
    else log.scrollTop = log.scrollHeight;
  }
  function scrollLog() {
    requestAnimationFrame(placeLog);
    var t0 = Date.now();
    setTimeout(function () { if (userScrolledAt < t0) placeLog(); }, 480);
  }

  function happy() {
    clearTimeout(moodTimer);
    avatar.dataset.mood = 'happy';
    moodTimer = setTimeout(function () { if (!searchPending) avatar.dataset.mood = 'idle'; }, 700);
  }

  function addBot(said) {
    var msg = node('div', 'msg bot');
    var bubble = node('div', 'bubble');
    bubble.appendChild(node('span', 'txt', said.text || ''));
    var em = node('span', 'em', said.emoji || '');
    em.setAttribute('aria-hidden', 'true');
    bubble.appendChild(em);
    msg.appendChild(bubble);
    log.appendChild(msg);
    lastBotAt = Date.now();
    happy();
    scrollLog();
    return msg;
  }

  function addMe(text) {
    var msg = node('div', 'msg me');
    msg.appendChild(node('div', 'bubble', text));
    log.appendChild(msg);
    scrollLog();
  }

  // Answers are a visual conversation aid only.  They deliberately never enter
  // requests, handoff payloads, or analytics.
  function answer(key, label) {
    if (!key) { addMe(label); return; }
    var old = log.querySelector('.msg.me[data-answer-key="' + key + '"]');
    if (old) old.remove();
    var msg = node('div', 'msg me');
    msg.dataset.answerKey = key;
    msg.appendChild(node('div', 'bubble', label + ' ✓'));
    log.appendChild(msg); scrollLog();
  }
  function dropAnswer(key) { Array.prototype.forEach.call(log.querySelectorAll('.msg.me[data-answer-key="' + key + '"]'), function (el) { el.remove(); }); }
  function dropAnswers(prefix) { Array.prototype.forEach.call(log.querySelectorAll('.msg.me[data-answer-key]'), function (el) { if (el.dataset.answerKey.indexOf(prefix) === 0) el.remove(); }); }
  function clearAnswers() { Array.prototype.forEach.call(log.querySelectorAll('[data-answer-key]'), function (el) { el.removeAttribute('data-answer-key'); }); Array.prototype.forEach.call(log.querySelectorAll('[data-choice-key],[data-step]'), function (el) { el.removeAttribute('data-choice-key'); el.removeAttribute('data-step'); }); }
  function dropPanel(step) { Array.prototype.forEach.call(log.querySelectorAll('.panel[data-step="' + step + '"]'), function (el) { el.remove(); }); }
  function airportLabel(code) { return Logic.airportName(code); }
  function paxLabel() { return 'المسافرون: ' + Logic.paxPhrase(state); }
  function ensureLeg(leg) { if (!leg.id) leg.id = 'leg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); return leg; }
  function legKey(leg, field) { return 'leg-' + ensureLeg(leg).id + '-' + field; }
  function renumberLegAnswers() {            // renumber in place: the conversation order must not jump
    state.legs.forEach(function (leg, index) {
      ['from', 'to', 'date'].forEach(function (field) {
        var bubble = log.querySelector('.msg.me[data-answer-key="' + legKey(leg, field) + '"] .bubble');
        if (bubble) bubble.textContent = bubble.textContent.replace(/^الرحلة \d+/, 'الرحلة ' + (index + 1));
      });
    });
  }

  function addTyping() {
    typingCount += 1;
    if (document.querySelector('.typing')) return;
    var typing = node('div', 'typing');
    typing.setAttribute('aria-label', 'بيكتب');
    typing.appendChild(node('span'));
    typing.appendChild(node('span'));
    typing.appendChild(node('span'));
    log.appendChild(typing);
    scrollLog();
  }

  function removeTyping() {
    typingCount = Math.max(0, typingCount - 1);
    if (!typingCount) {
      var typing = document.querySelector('.typing');
      if (typing) typing.remove();
    }
  }

  function withTyping(promise) {
    addTyping();
    return promise.then(function (value) { removeTyping(); return value; }, function (error) { removeTyping(); throw error; });
  }

  function makeButton(label, className, handler) {
    var button = node('button', className, label);
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
  }

  function makeChip(option, handler) {
    var button = makeButton(option.label, 'chip', handler);
    button.dataset.emoji = option.emoji || '';
    if (option.value != null) button.dataset.value = option.value;
    return button;
  }

  function chips(options, choose, selection) {
    var group = node('div', 'chips');
    if (selection && selection.label) { group.setAttribute('role', 'group'); group.setAttribute('aria-label', selection.label); }
    if (selection && selection.key) {            // only the newest group of a step stays on screen
      group.dataset.choiceKey = selection.key;
      Array.prototype.forEach.call(log.querySelectorAll('.chips[data-choice-key="' + selection.key + '"]'), function (old) { (old.closest('.trip-options') || old).remove(); });
    }
    function mark(chosen) {
      Array.prototype.forEach.call(group.querySelectorAll('.chip'), function (chip) { chip.classList.toggle('selected', chip === chosen); chip.setAttribute('aria-pressed', chip === chosen ? 'true' : 'false'); });
    }
    options.forEach(function (option) {
      var button = makeChip(option, function () {
        if (group.classList.contains('used')) return;
        group.classList.add('used'); group.classList.remove('reopen');
        Array.prototype.forEach.call(group.querySelectorAll('.chip'), function (chip) { chip.setAttribute('aria-disabled', 'true'); });
        mark(button);
        choose(option, button);
      });
      button.setAttribute('aria-pressed', 'false');
      if (selection && selection.value === option.value) { button.classList.add('selected'); button.setAttribute('aria-pressed', 'true'); group.classList.add('reopen'); }
      group.appendChild(button);
    });
    return group;
  }

  function panel(title) {
    var wrap = node('div', 'panel');
    wrap.appendChild(node('div', 'panel-title', title));
    return wrap;
  }

  function completeStep(step, next) {
    Events.track('step_done', { step: step });
    resetSilence();
    if (returnToSummary) {
      returnToSummary = false;
      showStep('summary');
    } else showStep(next || nextMissing());
  }

  function nextMissing() {
    if (state.service !== 'flight') return 'greeting';
    if (!state.tripType) return 'tripType';
    if (state.tripType === 'multicity') {
      if (!state.legs || state.legs.length < 2 || state.legs.some(function (leg) { return !leg.from || !leg.to || !leg.date; })) return 'multiLeg';
      if (!Logic.validatePax(state).valid) return 'pax';
      if (!state.cabin) return 'cabin';
      return 'summary';
    }
    if (!state.from) return 'from';
    if (!state.to || state.to === state.from) return 'to';
    if (!state.date) return 'date';
    if (state.tripType === 'roundtrip' && !state.dateBack) return 'dateBack';
    if (!Logic.validatePax(state).valid) return 'pax';
    if (!state.cabin) return 'cabin';
    return 'summary';
  }

  function showStep(step, prompt) {
    if (STEP_LIST.indexOf(step) < 0) return;
    currentStep = step;
    resetSilence();
    if (step !== 'from' && step !== 'to' && step !== 'multiLeg') clearAirportPicker();
    if (step === 'tripType') showTripType(prompt !== false);
    else if (step === 'from' || step === 'to') showAirport(step, prompt !== false);
    else if (step === 'date' || step === 'dateBack') showDate(step, prompt !== false);
    else if (step === 'multiLeg') showMultiLegManager();
    else if (step === 'pax') showPax(prompt !== false);
    else if (step === 'cabin') showCabin(prompt !== false);
    else if (step === 'summary') showSummary();
  }

  function showTripType(withPrompt) {
    if (withPrompt) addBot(COPY.say('tripType'));
    var group = node('div', 'trip-options');
    group.appendChild(chips([
      { label: 'ذهاب بس', value: 'oneway', emoji: '✈️' },
      { label: 'ذهاب وعودة', value: 'roundtrip', emoji: '↩️' },
      { label: 'وجهات متعددة', value: 'multicity', emoji: '🗺️' }
    ], function (option) {
      var previousType = state.tripType;
      if (previousType && previousType !== option.value) {
        if (option.value === 'multicity') ['from', 'to', 'date', 'dateBack'].forEach(dropAnswer);
        if (previousType === 'multicity') { dropAnswers('leg-'); dropAnswer('multi-add'); dropAnswer('multi-continue'); }
      }
      state.tripType = option.value;
      answer('tripType', option.label);
      if (option.value === 'oneway') { state.dateBack = null; dropAnswer('dateBack'); }
      if (option.value === 'multicity') {
        state.legs = [ensureLeg({ from: null, to: null, date: null }), ensureLeg({ from: null, to: null, date: null })];
        Events.track('step_done', { step: 'tripType' }); resetSilence(); showMultiAirport(0, 'from', true); return;
      }
      state.legs = [];
      completeStep('tripType', 'from');
    }, { key: 'tripType', label: 'نوع الرحلة', value: state.tripType }));
    var multi = group.querySelector('[data-value="multicity"]');
    if (multi) { multi.appendChild(node('small', 'trip-subtitle', 'ذهاب من مطار ورجوع من مطار تاني')); multi.appendChild(node('small', 'trip-example', 'مثلًا: تسافر القاهرة ← جدة، وترجع من المدينة المنورة ← القاهرة')); }
    log.appendChild(group);
    scrollLog();
  }

  function clearAirportPicker() { var old = dock.querySelector('.airport-picker'); if (old) old.remove(); }
  function recentAirports() { try { var v = JSON.parse(localStorage.getItem('chatlab_recent_airports') || '[]'); return Array.isArray(v) ? v.slice(-5) : []; } catch (ignore) { return []; } }
  function rememberAirport(code) { var list = recentAirports().filter(function (v) { return v !== code; }); list.push(code); try { localStorage.setItem('chatlab_recent_airports', JSON.stringify(list.slice(-5))); } catch (ignore) {} }

  function showAirport(kind, withPrompt, legIndex) {
    clearAirportPicker();
    if (withPrompt) addBot(COPY.say(kind));
    var wrap = panel(kind === 'from' ? 'اختار مطار المغادرة' : 'اختار مطار الوصول'); wrap.classList.add('airport-picker');
    var leg = legIndex == null ? state : state.legs[legIndex];
    var popular = Logic.suggestAirports({ role: kind, query: '', chosen: { from: leg.from, to: leg.to }, legIndex: legIndex || 0, legs: state.legs, recent: recentAirports() }).slice(0, 8);
    var quick = chips(popular.map(function (airport) {
      return { label: airport.ar, value: airport.code, emoji: kind === 'from' ? '🛫' : '🛬' };
    }), function (option) { pickAirport(kind, option.value, legIndex); }, { label: kind === 'from' ? 'مطار المغادرة' : 'مطار الوصول', value: leg[kind] });

    var box = node('div', 'search-box');
    var input = node('input', 'field');
    input.type = 'search';
    input.placeholder = 'اكتب اسم مدينة أو كود مطار';
    input.setAttribute('aria-label', kind === 'from' ? 'ابحث عن مطار المغادرة' : 'ابحث عن مطار الوصول');
    input.setAttribute('aria-autocomplete', 'list');
    var list = node('ul', 'suggest');
    list.setAttribute('role', 'listbox');
    box.appendChild(list);
    box.appendChild(input);
    wrap.appendChild(quick);
    wrap.appendChild(box);
    dock.insertBefore(wrap, dockChips);

    function renderSuggestions() {
      list.replaceChildren();
      wrap.classList.toggle('typing', !!input.value.trim());
      var results = Logic.suggestAirports({ role: kind, query: input.value, chosen: { from: leg.from, to: leg.to }, legIndex: legIndex || 0, legs: state.legs, recent: recentAirports() });
      if (!input.value.trim()) return;
      results.slice(0, 8).forEach(function (airport) {
        var li = node('li');
        li.setAttribute('role', 'option');
        var button = makeButton(airport.ar + ' — ' + airport.code, '', function () { pickAirport(kind, airport.code, legIndex); });
        li.appendChild(button);
        list.appendChild(li);
      });
    }
    input.addEventListener('input', renderSuggestions);
    input.addEventListener('focus', function () { wrap.classList.add('keyboard-open'); updateVisualViewport(); });
    input.addEventListener('keydown', function (event) {
      var buttons = Array.prototype.slice.call(list.querySelectorAll('button'));
      if (event.key === 'ArrowDown' && buttons.length) { event.preventDefault(); buttons[0].focus(); }
      if (event.key === 'Enter' && buttons.length) { event.preventDefault(); buttons[0].click(); }
    });
    list.addEventListener('keydown', function (event) {
      var buttons = Array.prototype.slice.call(list.querySelectorAll('button'));
      var index = buttons.indexOf(document.activeElement);
      if (event.key === 'ArrowDown' && index < buttons.length - 1) { event.preventDefault(); buttons[index + 1].focus(); }
      if (event.key === 'ArrowUp') { event.preventDefault(); if (index > 0) buttons[index - 1].focus(); else input.focus(); }
    });
    scrollLog();
  }

  function pickAirport(kind, code, legIndex) {
    rememberAirport(code); clearAirportPicker();
    if (legIndex != null) {
      var leg = state.legs[legIndex]; if (!leg || (kind === 'to' && code === leg.from)) return;
      ensureLeg(leg); leg[kind] = code;
      if (kind === 'from' && leg.to === code) { leg.to = null; dropAnswer(legKey(leg, 'to')); }
      answer(legKey(leg, kind), 'الرحلة ' + (legIndex + 1) + '، مطار ' + (kind === 'from' ? 'المغادرة' : 'الوصول') + ': ' + airportLabel(code));
      if (legIndex === 0) { state.from = leg.from; state.to = leg.to; }
      if (kind === 'from') showMultiAirport(legIndex, 'to', true); else showMultiDate(legIndex, true);
      return;
    }
    if (kind === 'to' && code === state.from) return;
    state[kind] = code;
    answer(kind, 'مطار ' + (kind === 'from' ? 'المغادرة' : 'الوصول') + ': ' + airportLabel(code));
    if (kind === 'from' && state.to === code) { state.to = null; dropAnswer('to'); }
    completeStep(kind, kind === 'from' ? 'to' : 'date');
  }

  function showMultiAirport(index, kind, withPrompt) { currentStep = 'multiLeg'; showAirport(kind, withPrompt, index); }

  function showMultiDate(index, withPrompt) {
    currentStep = 'multiLeg'; clearAirportPicker();
    if (withPrompt) addBot({ text: 'اختار تاريخ الرحلة ' + (index + 1), emoji: '📅' });
    var leg = state.legs[index], previous = index ? state.legs[index - 1].date : null;
    var minISO = previous || Logic.cairoToday(Date.now());
    var wrap = panel('تاريخ الرحلة ' + (index + 1)); wrap.classList.add('multi-date');
    var grid = node('div', 'date-grid');
    Logic.daysFrom(minISO, 7, minISO).forEach(function (iso) {
      grid.appendChild(makeChip({ label: Logic.dayLabel(iso), emoji: '🗓️' }, function () { accept(iso); }));
    });
    var input = node('input', 'field'); input.type = 'date'; input.min = minISO; input.value = leg.date || '';
    input.setAttribute('aria-label', 'تاريخ الرحلة ' + (index + 1));
    var error = node('div', 'date-error'); error.setAttribute('role', 'alert'); error.hidden = true;
    input.addEventListener('change', function () { accept(input.value); });
    function accept(value) {
      if (!value || value < minISO) { error.textContent = 'خلي تاريخ الرحلة دي نفس يوم الرحلة اللي قبلها أو بعده.'; error.hidden = false; input.setAttribute('aria-invalid', 'true'); return; }
      error.hidden = true; input.removeAttribute('aria-invalid'); leg.date = value;
      answer(legKey(leg, 'date'), 'الرحلة ' + (index + 1) + '، التاريخ: ' + Logic.prettyDate(value));
      if (index === 0) state.date = value;
      for (var j = index + 1; j < state.legs.length; j += 1) if (state.legs[j].date && state.legs[j].date < value) { state.legs[j].date = null; dropAnswer(legKey(state.legs[j], 'date')); }
      wrap.remove(); Events.track('step_done', { step: 'multi_date' });
      if (index < state.legs.length - 1 && !state.legs[index + 1].from) showMultiAirport(index + 1, 'from', true); else showMultiLegManager();
    }
    wrap.appendChild(grid); wrap.appendChild(input); wrap.appendChild(error); log.appendChild(wrap); scrollLog();
  }

  function showMultiLegManager() {
    currentStep = 'multiLeg'; clearAirportPicker();
    var incomplete = state.legs.findIndex(function (leg) { return !leg.from || !leg.to || !leg.date; });
    if (incomplete >= 0) {
      var leg = state.legs[incomplete];
      if (!leg.from) showMultiAirport(incomplete, 'from', true);
      else if (!leg.to) showMultiAirport(incomplete, 'to', true);
      else showMultiDate(incomplete, true);
      return;
    }
    var wrap = panel('رحلاتك المتعددة'); wrap.classList.add('multi-manager');
    state.legs.forEach(function (leg, index) {
      var row = node('div', 'multi-leg-row');
      row.appendChild(node('div', 'multi-route', Logic.airportName(leg.from) + ' ✈️ ' + Logic.airportName(leg.to)));
      row.appendChild(node('div', 'multi-when', Logic.prettyDate(leg.date)));
      row.appendChild(makeButton('غيّر', 'edit', function () { wrap.remove(); showMultiAirport(index, 'from', true); }));
      if (index >= 2) row.appendChild(makeButton('احذف الرحلة', 'remove-leg', function () { ['from', 'to', 'date'].forEach(function (field) { dropAnswer(legKey(leg, field)); }); state.legs.splice(index, 1); renumberLegAnswers(); wrap.remove(); showMultiLegManager(); }));
      wrap.appendChild(row);
    });
    var actions = node('div', 'actions');
    if (state.legs.length < 6) actions.appendChild(makeButton('+ زوّد رحلة', 'add-leg', function () {
      answer('multi-add', 'زوّد رحلة'); state.legs.push(ensureLeg({ from: null, to: null, date: null })); wrap.remove();
      showMultiAirport(state.legs.length - 1, 'from', true);
    }));
    actions.appendChild(makeButton('كمّل لعدد المسافرين', 'btn-primary', function () {
      var last = state.legs[state.legs.length - 1]; state.from = state.legs[0].from; state.to = last.to; state.date = state.legs[0].date;
      answer('multi-continue', 'كمّل لعدد المسافرين'); wrap.remove(); completeStep('multiLeg', 'pax');
    }));
    wrap.appendChild(actions); log.appendChild(wrap); scrollLog();
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function dateAtNoon(iso) {
    var parts = iso.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2], 12);
  }

  function showDate(kind, withPrompt, hintKey) {
    if (withPrompt) addBot(COPY.say(kind));
    var isBack = kind === 'dateBack';
    dropPanel(kind);
    var wrap = panel(isBack ? 'تاريخ الرجوع' : 'تاريخ السفر'); wrap.dataset.step = kind;
    var todayISO = Logic.cairoToday(Date.now());
    var minISO = isBack ? state.date : todayISO;          // never offer a past date / a return before departure
    var box = node('div', 'date-box');
    var options = isBack ? [
      { label: 'بعد 3 أيام', key: 'r3', emoji: '📅' }, { label: 'بعد أسبوع', key: 'r7', emoji: '📅' },
      { label: 'بعد أسبوعين', key: 'r14', emoji: '📅' }, { label: 'بعد شهر', key: 'r30', emoji: '📅' }
    ] : [
      { label: 'الأيام الجاية', key: 'soon', emoji: '📅' }, { label: 'الأسبوع الجاي', key: 'week', emoji: '📅' },
      { label: 'بعد أسبوعين', key: 'twoweeks', emoji: '📅' }, { label: 'الشهر الجاي', key: 'nextmonth', emoji: '📅' }
    ];
    var periods = node('div', 'chips period-chips');
    periods.setAttribute('role', 'group'); periods.setAttribute('aria-label', isBack ? 'فترة الرجوع' : 'فترة السفر');
    var grid = node('div', 'date-grid'); grid.hidden = true;
    grid.setAttribute('role', 'group');
    var shown = 0, startISO = null, limitISO = Logic.addDaysISO(todayISO, 330);
    function appendDays(n) {
      var days = Logic.daysFrom(Logic.addDaysISO(startISO, shown), n, minISO);
      var prevMore = grid.querySelector('.more'); if (prevMore) prevMore.remove();
      days.forEach(function (iso) {
        if (iso > limitISO) return;
        var b = makeChip({ label: Logic.dayLabel(iso), emoji: '🗓️' }, function () {
          Array.prototype.forEach.call(grid.querySelectorAll('.chip'), function (c) { c.classList.remove('selected'); c.setAttribute('aria-pressed', 'false'); });
          b.classList.add('selected'); b.setAttribute('aria-pressed', 'true'); accept(iso);
        });
        b.classList.add('day'); b.setAttribute('data-iso', iso); b.setAttribute('aria-label', Logic.dayLabel(iso)); b.setAttribute('aria-pressed', state[kind] === iso ? 'true' : 'false');
        if (state[kind] === iso) b.classList.add('selected');
        grid.appendChild(b);
      });
      shown += n;
      if (Logic.addDaysISO(startISO, shown) <= limitISO) {
        var more = makeChip({ label: 'شوف أيام أكتر', emoji: '➕' }, function () { Events.track('step_done', { step: 'date_more' }); appendDays(7); var d = grid.querySelectorAll('.day'); try { d[Math.max(0, d.length - 7)].focus({ preventScroll: true }); } catch (e) {} });
        more.classList.add('more'); grid.appendChild(more);
      }
    }
    function openPeriod(option, button) {
      Array.prototype.forEach.call(periods.querySelectorAll('.chip'), function (c) { c.classList.remove('selected'); c.setAttribute('aria-pressed', 'false'); });
      button.classList.add('selected'); button.setAttribute('aria-pressed', 'true');
      var s = Logic.periodStart(option.key, todayISO, state.date);
      startISO = s < minISO ? minISO : s; shown = 0;
      grid.textContent = ''; grid.hidden = false;
      grid.setAttribute('aria-label', 'تواريخ ' + option.label);
      appendDays(7); scrollLog(); resetSilence();
    }
    options.forEach(function (option) { var pb = makeChip(option, function () { openPeriod(option, pb); }); pb.setAttribute('aria-pressed', 'false'); periods.appendChild(pb); });
    var cal = node('details', 'calendar');
    var sum = node('summary', '', '🗓️ تقويم كامل'); cal.appendChild(sum);
    var input = node('input', 'field');
    input.type = 'date'; input.min = minISO; input.value = state[kind] || '';
    input.setAttribute('aria-label', isBack ? 'اختيار تاريخ الرجوع من التقويم' : 'اختيار تاريخ السفر من التقويم');
    cal.appendChild(input);
    box.appendChild(periods); box.appendChild(grid); box.appendChild(cal);
    wrap.appendChild(box); log.appendChild(wrap);
    input.addEventListener('change', function () { accept(input.value); });
    function accept(value) {
      if (!value || value < minISO) return;
      state[kind] = value;
      answer(kind, (isBack ? 'تاريخ الرجوع: ' : 'تاريخ السفر: ') + Logic.prettyDate(value));
      if (kind === 'date' && state.dateBack && state.dateBack < value) { state.dateBack = null; dropAnswer('dateBack'); }
      Events.track('step_done', { step: kind + '_picked' });
      completeStep(kind, kind === 'date' && state.tripType === 'roundtrip' ? 'dateBack' : 'pax');
    }
    if (hintKey) { var idx = options.map(function (o) { return o.key; }).indexOf(hintKey); if (idx >= 0) openPeriod(options[idx], periods.querySelectorAll('.chip')[idx]); }
    scrollLog();
  }

  function showPax(withPrompt) {
    if (withPrompt) addBot(COPY.say('pax'));
    dropPanel('pax');
    var wrap = panel('عدد المسافرين'); wrap.dataset.step = 'pax';
    var stepper = node('div', 'stepper');
    [['adults', 'بالغ'], ['children', 'طفل'], ['infants', 'رضيع']].forEach(function (item) {
      var row = node('div', 'row');
      row.appendChild(node('span', 'label', item[1]));
      var minus = makeButton('−', 'btn-minus', function () { update(item[0], -1); });
      minus.setAttribute('aria-label', 'تقليل عدد ' + item[1]);
      var count = node('span', 'count', String(state[item[0]]));
      count.dataset.field = item[0];
      var plus = makeButton('+', 'btn-plus', function () { update(item[0], 1); });
      plus.setAttribute('aria-label', 'زيادة عدد ' + item[1]);
      row.appendChild(minus); row.appendChild(count); row.appendChild(plus);
      stepper.appendChild(row);
    });
    wrap.appendChild(stepper);
    wrap.appendChild(makeButton('تمام', 'btn-primary', function () { answer('pax', paxLabel()); completeStep('pax', 'cabin'); }));
    log.appendChild(wrap);
    function update(field, delta) {
      var next = Logic.stepPax(state, field, delta);
      state.adults = next.adults; state.children = next.children; state.infants = next.infants;
      Array.prototype.forEach.call(stepper.querySelectorAll('.count'), function (count) { count.textContent = String(state[count.dataset.field]); });
      resetSilence();
    }
    scrollLog();
  }

  function showCabin(withPrompt) {
    if (withPrompt) addBot(COPY.say('cabin'));
    log.appendChild(chips([
      { label: 'اقتصادي', value: 'economy', emoji: '💺' },
      { label: 'رجال أعمال', value: 'business', emoji: '💼' }
    ], function (option) { state.cabin = option.value; answer('cabin', 'الدرجة: ' + option.label); completeStep('cabin', 'summary'); }, { key: 'cabin', label: 'درجة السفر', value: state.cabin }));
    scrollLog();
  }

  function showSummary() {
    currentStep = 'summary';
    var hadCard = !!(summaryCard && summaryCard.parentNode);
    if (hadCard) summaryCard.remove();            // exactly ONE live summary card, always the newest, at the bottom
    addBot({ text: Logic.summaryOneLiner(summarySeed), emoji: '' });
    var wrap = node('div', 'panel summary');
    summaryCard = wrap;
    wrap.appendChild(node('div', 'panel-title', 'ملخص طلب الرحلة'));
    var routes = node('div', 'summary-routes');
    var routeLegs = state.tripType === 'multicity' ? state.legs : [{ from: state.from, to: state.to, date: state.date }];
    routeLegs.forEach(function (leg) {
      var mini = node('div', 'mini-route');
      mini.appendChild(node('strong', 'route-city', Logic.airportName(leg.from)));
      mini.appendChild(node('span', 'route-plane', '✈️'));
      mini.appendChild(node('strong', 'route-city', Logic.airportName(leg.to)));
      mini.appendChild(node('span', 'route-date', Logic.prettyDate(leg.date)));
      routes.appendChild(mini);
    });
    if (state.tripType === 'roundtrip' && state.dateBack) routes.appendChild(node('div', 'return-date', 'الرجوع · ' + Logic.prettyDate(state.dateBack)));
    wrap.appendChild(routes);
    Logic.summaryRows(state).forEach(function (row) {
      var line = node('div', 'sum-row');
      line.appendChild(node('span', 'k', row.label));
      line.appendChild(node('span', 'v', row.value));
      line.appendChild(makeButton('غيّر', 'edit', function () {
        Events.track('summary_edit', { step: row.step });
        returnToSummary = true;
        if (row.step === 'multiLeg' && row.legIndex != null) showMultiAirport(row.legIndex, 'from', true); else showStep(row.step);
      }));
      wrap.appendChild(line);
    });
    var start = makeButton('ابدأ البحث', 'btn-primary', function () {
      if (searchPending) return;
      start.disabled = true;
      beginSearch(start);
    });
    wrap.appendChild(start);
    log.appendChild(wrap);
    scrollLog();
  }

  var STEP_WORDS = { tripType: 'نوع الرحلة', from: 'مطار السفر', to: 'الوجهة', date: 'تاريخ السفر', dateBack: 'تاريخ الرجوع', pax: 'عدد المسافرين', cabin: 'الدرجة', greeting: 'اختيار الخدمة' };
  function searchVars() {
    var when = state.date ? 'يوم ' + Logic.dayLabel(state.date) : '';
    if (state.tripType === 'roundtrip' && state.dateBack) when += ' ورجوع يوم ' + Logic.dayLabel(state.dateBack);
    var from = Logic.airportName(state.from), to = Logic.airportName(state.to);
    if (state.tripType === 'multicity') { from = state.legs.map(function (l) { return Logic.airportName(l.from) + ' ← ' + Logic.airportName(l.to); }).join(' · '); to = ''; }
    return { from: from, to: to, when: when, pax: Logic.paxPhrase(state), cabin: state.cabin === 'business' ? 'رجال أعمال' : 'اقتصادي' };
  }

  function beginSearch(startButton) {
    searchPending = true;
    slowShown = false;
    currentStep = 'search';
    avatar.dataset.mood = 'think';
    Events.track('search_start', { service: 'flight' });
    addBot(COPY.say('searching', searchVars()));
    var request = Logic.buildRequest(state);
    var token = ++searchToken;
    withTyping(transport.startSearch(request)).then(function (started) {
      if (token !== searchToken) return;
      var startedAt = Date.now();
      var status = makeSearchStatus();
      log.appendChild(status.wrap);
      scrollLog();
      clearInterval(elapsedTimer);
      elapsedTimer = setInterval(function () { updateElapsed(status, Date.now() - startedAt); }, 250);
      poll(started.id, status, token);
    }).catch(function (error) {
      searchPending = false;
      startButton.disabled = false;
      showSearchError(error && error.code);
    });
  }

  function makeSearchStatus() {
    var wrap = node('div', 'search-status');
    var route = node('div', 'route');
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 320 56');
    svg.setAttribute('aria-hidden', 'true');
    var line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('d', 'M302 38 C230 4 90 4 18 38');
    line.setAttribute('id', 'route-path'); line.setAttribute('class', 'route-line');
    var plane = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    plane.setAttribute('class', 'plane');
    var glyph = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    glyph.setAttribute('font-size', '24'); glyph.setAttribute('text-anchor', 'middle'); glyph.setAttribute('transform', 'translate(0,8) scale(-1,1)');
    glyph.textContent = '\u2708';
    plane.appendChild(glyph);
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) {
      plane.setAttribute('transform', 'translate(160,12)');
    } else {
      var anim = document.createElementNS('http://www.w3.org/2000/svg', 'animateMotion');
      anim.setAttribute('dur', '3.2s'); anim.setAttribute('repeatCount', 'indefinite'); anim.setAttribute('rotate', '0');
      anim.setAttribute('calcMode', 'spline'); anim.setAttribute('keyTimes', '0;1'); anim.setAttribute('keySplines', '.45 0 .55 1');
      var mp = document.createElementNS('http://www.w3.org/2000/svg', 'mpath');
      mp.setAttributeNS('http://www.w3.org/1999/xlink', 'href', '#route-path');
      anim.appendChild(mp); plane.appendChild(anim);
    }
    ['302','18'].forEach(function (cx) { var c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('cx', cx); c.setAttribute('cy', '38'); c.setAttribute('r', '4.5'); c.setAttribute('class', 'route-dot'); svg.appendChild(c); });
    svg.appendChild(line); svg.appendChild(plane); route.appendChild(svg); wrap.appendChild(route);
    var line = node('div', 'status-line', COPY.fmt(COPY.raw.searchLines[0], searchVars()));
    line.setAttribute('aria-live', 'off');
    wrap.appendChild(line);
    var elapsed = node('div', 'elapsed', '٠ ثانية');
    wrap.appendChild(elapsed);
    return { wrap: wrap, elapsed: elapsed, line: line, lineIdx: 0 };
  }

  function updateElapsed(status, elapsedMs) {
    if (status.line) {
      var idx = Math.floor(elapsedMs / 4500) % COPY.raw.searchLines.length;
      if (status.lineIdx !== idx) {
        status.lineIdx = idx;
        status.line.classList.remove('swap'); void status.line.offsetWidth; status.line.classList.add('swap');
        status.line.textContent = COPY.fmt(COPY.raw.searchLines[idx], searchVars());
      }
    }
    status.elapsed.textContent = Math.floor(elapsedMs / 1000).toLocaleString('ar-EG') + ' ثانية';
  }

  function poll(id, status, token) {
    if (!searchPending || token !== searchToken) return;
    transport.pollSearch(id).then(function (result) {
      if (!searchPending || token !== searchToken) return;
      updateElapsed(status, result.elapsedMs);
      if (result.state === 'pending') {
        if (result.elapsedMs > 9000 && !slowShown) showSlowActions(status);
        setTimeout(function () { poll(id, status, token); }, 1000);
      } else if (result.state === 'done') {
        finishSearch(status, result.results || []);
        if (result.partial) addBot({ text: 'ملحوظة: مش كل المصادر ردّت، فممكن يكون فيه رحلات تانية. الموظف يقدر يتأكدلك.', emoji: 'ℹ️' });
        if (transport.searchMode === 'real' && !(result.results || []).length) {
          var none = chips([{ label: 'كلّم موظف', emoji: '👤', value: 'handoff' }], function () { openHandoff(); });
          log.appendChild(none); scrollLog();
        }
      }
      else failSearch(status);
    }).catch(function () { failSearch(status); });
  }

  function showSlowActions(status) {
    slowShown = true;
    Events.track('search_slow', { seconds: 9 });
    status.wrap.appendChild(node('div', 'status-line', COPY.raw.searchStillGoing));
    var actions = node('div', 'actions');
    actions.appendChild(makeButton(COPY.raw.waitMore, 'btn-primary', function () { actions.remove(); resetSilence(); }));
    actions.appendChild(makeButton('👤 كلّم موظف', 'btn-primary', openHandoff));
    status.wrap.appendChild(actions);
    scrollLog();
  }

  function finishSearch(status, results) {
    searchPending = false;
    clearInterval(elapsedTimer);
    avatar.dataset.mood = 'idle';
    status.wrap.remove();
    currentStep = 'results';
    Events.track('search_done', { count: results.length });
    if (!results.length) { addBot(COPY.say('resultsEmpty')); return; }
    var routeLabel = state.tripType === 'multicity' ? state.legs.map(function (l) { return Logic.airportName(l.from) + ' ← ' + Logic.airportName(l.to); }).join(' · ') : Logic.airportName(state.from) + ' ← ' + Logic.airportName(state.to);
    addBot(COPY.say('results', { count: Logic.countPhrase(results.length), from: routeLabel, to: '', direct: Logic.allDirect(results) ? '، وكلهم مباشر' : '' }));
    showResults(results);
  }

  function failSearch(status) {
    searchPending = false;
    clearInterval(elapsedTimer);
    avatar.dataset.mood = 'sorry';
    if (status && status.wrap) status.wrap.remove();
    showSearchError();
  }

  function showSearchError(code) {
    if (code === 'unsupported' || code === 'busy') {          // honest degrade: say what happened, offer a person
      avatar.dataset.mood = 'sorry';
      Events.track('search_error', { stage: code });
      addBot({ text: code === 'busy' ? 'البحث عليه ضغط دلوقتي. استنى شوية وجرّب تاني، أو خلّي موظف يجيبلك الأسعار.' : 'الطلب ده مش بيتبحث آليًا من هنا. موظف يقدر يجيبلك الأسعار.', emoji: '🙏' });
      var options = [{ label: 'كلّم موظف', emoji: '👤', value: 'handoff' }];
      if (code === 'busy') options.unshift({ label: COPY.raw.retryLabel, emoji: '🔄', value: 'retry' });
      var limited = chips(options, function (option) { answer('search-recovery', option.label); if (option.value === 'retry') beginSearch(limited.querySelector('.chip')); else openHandoff(); });
      log.appendChild(limited); scrollLog(); return;
    }
    avatar.dataset.mood = 'sorry';
    Events.track('search_error', { stage: 'search' });
    var msg = addBot(COPY.say('errorFriendly'));
    msg.classList.add('error-note');
    var group = chips([
      { label: COPY.raw.retryLabel, emoji: '🔄', value: 'retry' },
      { label: 'كلّم موظف', emoji: '👤', value: 'handoff' }
    ], function (option) { if (option.value === 'retry') beginSearch(group.querySelector('.chip')); else openHandoff(); });
    log.appendChild(group);
    scrollLog();
  }

  function showResults(results) {
    var wrap = node('div', 'results');
    results.forEach(function (flight) {
      var card = node('article', 'flight-card');
      var head = node('div', 'fc-head');
      var shownRoute = state.tripType === 'multicity' ? state.legs.map(function (l) { return Logic.airportName(l.from) + ' ← ' + Logic.airportName(l.to); }).join(' · ') : Logic.airportName(flight.from) + ' — ' + Logic.airportName(flight.to);
      head.appendChild(node('span', 'route-text', shownRoute));
      head.appendChild(node('span', 'code', flight.airline + ' · ' + flight.flightNo));
      card.appendChild(head);
      if (flight.real) {
        head.querySelector('.code').textContent = flight.airline + ' · كود ' + flight.flightNo;
        flight.legs.forEach(function (leg) {
          card.appendChild(node('div', 'fc-leg', [leg.label, leg.date, leg.route].filter(Boolean).join(' · ')));
          card.appendChild(node('div', 'fc-times', [(leg.depart || '') + ' — ' + (leg.arrive || '') + (leg.nextDay ? ' ' + leg.nextDay : ''), leg.stops, leg.baggageText].filter(Boolean).join(' · ')));
        });
        if (flight.baggageText) card.appendChild(node('div', 'fc-bags', flight.baggageText));
        card.appendChild(node('div', 'fc-price', flight.priceText));
        if (flight.fareOptionsText) card.appendChild(node('div', 'fc-bags', flight.fareOptionsText));
        flight.warnings.forEach(function (w) { card.appendChild(node('div', 'fc-note', w)); });
      } else {
        card.appendChild(node('div', 'fc-times', flight.dep + ' — ' + flight.arr + ' · ' + flight.stops));
        card.appendChild(node('div', 'fc-price', flight.priceText));
        card.appendChild(node('div', 'fc-note', flight.note));
      }
      card.appendChild(makeButton('اختار الرحلة دي', 'btn-primary pick', function () {
        if (handoffActive) return;
        Events.track('pick', { id: flight.id });
        Array.prototype.forEach.call(document.querySelectorAll('.flight-card .pick'), function (b) { b.disabled = true; });
        card.classList.add('sparkle');
        setTimeout(function () { card.classList.remove('sparkle'); }, 1200);
        addMe('اخترت: ' + flight.airline + ' · ' + flight.flightNo + ' ✓');
        currentStep = 'handoff';
        // straight to a live human: no «booking confirmed» wording anywhere
        runHandoff(Logic.buildHandoffPayload(state, flight, newRequestId()), COPY.say('pickHandoff'));
      }));
      wrap.appendChild(card);
    });
    log.appendChild(wrap);
    scrollLog();
  }

  function serviceTap(service, label) {
    resetSilence();
    Events.track('service_tap', { service: service });
    if (service === 'handoff') { addMe(label + ' ✓'); openHandoff(); return; }
    clearAnswers(); state = freshState(); state.service = service; answer('service', label);
    withTyping(transport.send({ kind: 'service', value: service })).then(function () {
      if (service === 'flight') showStep('tripType');
      else showStub(service);
    }).catch(function () { addBot(COPY.say('errorFriendly')); });
  }

  function showStub(service) {
    addBot(COPY.say(service));
    var group = chips([
      { label: 'كلّم موظف متخصص', value: 'handoff', emoji: '👤' },
      { label: 'رجوع للخدمات', value: 'back', emoji: '↩️' }
    ], function (option) { answer('stub-choice', option.label); if (option.value === 'handoff') openHandoff(); else showGreeting(false); }, { label: 'اختيار الخدمة' });
    log.appendChild(group);
    scrollLog();
  }

  function handoffSummary() {
    var parts = ['الخدمة: ' + ({ flight: 'طيران', umrah: 'عمرة', visa: 'تأشيرات', haramain: 'قطار الحرمين' }[state.service] || 'طلب مساعدة')];
    if (state.tripType === 'multicity') state.legs.forEach(function (leg, i) { parts.push('الرحلة ' + (i + 1) + ': ' + Logic.airportName(leg.from) + ' — ' + Logic.airportName(leg.to) + ' · ' + Logic.prettyDate(leg.date)); });
    else if (state.from || state.to) parts.push('المسار: ' + Logic.airportName(state.from) + ' — ' + Logic.airportName(state.to));
    if (state.date) parts.push('السفر: ' + Logic.prettyDate(state.date) + (state.dateBack ? '، الرجوع: ' + Logic.prettyDate(state.dateBack) : ''));
    if (state.adults != null) parts.push('المسافرون: ' + (state.adults + state.children + state.infants));
    return parts;
  }

  function openHandoff() {
    resetSilence();
    Events.track('handoff_open', { service: state.service || 'none' });
    addBot(COPY.say('handoffAsk'));
    var wrap = panel('البيانات اللي هتتبعت');
    handoffSummary().forEach(function (line) { wrap.appendChild(node('div', 'sum-row', line)); });
    wrap.appendChild(node('div', 'demo-note', 'اللي هيتبعت للموظف هو ملخص طلبك بس.'));
    var actions = node('div', 'actions');
    actions.appendChild(makeButton('تأكيد', 'btn-primary', function () { confirmHandoff(wrap); }));
    actions.appendChild(makeButton('رجوع', 'btn-primary', function () { wrap.remove(); }));
    wrap.appendChild(actions);
    log.appendChild(wrap);
    scrollLog();
  }

  var handoffActive = false;
  function newRequestId() { return 'req-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }

  function confirmHandoff(wrap) {
    wrap.remove();
    runHandoff(Logic.buildHandoffPayload(state, null, newRequestId()), null);
  }

  // Live-human handoff with a REAL status loop: request -> poll(queued|joined|failed). Mock in the lab (flagged), real states by contract.
  function runHandoff(payload, said) {
    if (handoffActive) return;
    handoffActive = true; searchPending = false;
    clearTimeout(nudgeTimer); nudgeShown = true;
    Events.track('handoff_open', { service: state.service || 'none' });
    if (said) addBot(said);
    var box = node('div', 'handoff-status');
    box.setAttribute('role', 'status');
    var anim = node('div', 'hs-anim');
    anim.setAttribute('aria-hidden', 'true');
    ['hs-a', 'hs-line', 'hs-b'].forEach(function (c) { anim.appendChild(node('i', c)); });
    anim.appendChild(node('i', 'hs-pulse'));
    box.appendChild(anim);
    var line = node('div', 'status-line', COPY.raw.handoffQueuedLines[0]);
    var elapsed = node('div', 'elapsed', '٠ ثانية');
    var actions = node('div', 'actions');
    box.appendChild(line); box.appendChild(elapsed); box.appendChild(actions);
    if (transport.mode !== 'live' && !realHandoff) box.appendChild(node('div', 'demo-note', COPY.raw.handoffDemo));
    log.appendChild(box); scrollLog();
    avatar.dataset.mood = 'think';
    var timeoutMs = Math.max(1000, Number(query.get('handoffTimeout')) || 15000);
    var done = false, timedOut = false, lineIdx = 0, startedAt = 0, pollTimer = 0;
    function stop() { done = true; clearTimeout(pollTimer); handoffActive = false; box.classList.add('ended'); }
    function fail() {
      stop(); avatar.dataset.mood = 'sorry'; Events.track('handoff_done', { ok: 0 });
      anim.hidden = true; elapsed.hidden = true;
      var note = node('div', 'error-note', COPY.say('handoffFailed').text);
      note.appendChild(makeButton('جرّب تاني', 'btn-primary', function () { box.remove(); runHandoff(payload, null); }));
      box.appendChild(note); scrollLog();
    }
    function nobody() {
      timedOut = true; Events.track('handoff_timeout', { ms: timeoutMs });
      addBot(COPY.say('handoffNobody'));
      var g = node('div', 'chips');
      g.appendChild(makeChip({ label: 'كمّل استنى', emoji: '⏳' }, function () { answer('handoff-timeout', 'كمّل استنى'); g.remove(); timedOut = false; startedAt = Date.now() - 0; waitMs = Date.now(); }));
      if (!realHandoff) g.appendChild(makeChip({ label: 'سيب رقمك (اختياري)', emoji: '📞' }, function () { answer('handoff-timeout', 'سيب رقمك (اختياري)'); g.remove(); offerCallback(); }));
      g.appendChild(makeChip({ label: 'مش دلوقتي', emoji: '🙂' }, function () { answer('handoff-timeout', 'مش دلوقتي'); g.remove(); addBot(COPY.say('callbackSkip')); }));
      log.appendChild(g); scrollLog();
    }
    var waitMs = Date.now();
    function offerCallback() {
      Events.track('callback_offered', { ok: 1 });
      var p = panel(COPY.raw.callbackPrompt);
      var input = node('input', 'field'); input.type = 'tel'; input.inputMode = 'tel'; input.autocomplete = 'off'; input.setAttribute('aria-label', COPY.raw.callbackPrompt); input.placeholder = '01xxxxxxxxx';
      var row = node('div', 'actions');
      var send = makeButton('ابعت الرقم', 'btn-primary', function () {
        var v = input.value.replace(/\s+/g, '');
        if (!/^\+?[0-9٠-٩]{7,15}$/.test(v)) { input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
        send.disabled = true;
        transport.leaveCallback(box.dataset.hid, v).then(function () {
          p.remove(); addBot(COPY.say('callbackSaved')); Events.track('callback_left', { ok: 1 });   // the number itself is never tracked
          if (transport.mode !== 'live' && !realHandoff) log.appendChild(node('div', 'demo-note', COPY.raw.callbackDemo)); scrollLog();
        }).catch(function () { send.disabled = false; p.appendChild(node('div', 'error-note', 'مقدرتش أسجّل الرقم. جرّب تاني أو كمّل استنى.')); });
      });
      row.appendChild(send);
      row.appendChild(makeButton('لأ شكراً', 'edit', function () { p.remove(); addBot(COPY.say('callbackSkip')); }));
      p.appendChild(input); p.appendChild(row); if (transport.mode !== 'live' && !realHandoff) p.appendChild(node('div', 'demo-note', COPY.raw.callbackDemo));
      log.appendChild(p); scrollLog(); try { input.focus({ preventScroll: true }); } catch (e) {}
    }
    function mountStaffThread() {
      if (!realHandoff || typeof transport.getConversation !== 'function') return;
      var thread = node('section', 'staff-thread');
      thread.setAttribute('aria-label', 'المحادثة مع الموظف');
      var messages = node('div', 'staff-messages');
      var form = node('form', 'staff-compose');
      var input = node('input', 'field'); input.type = 'text'; input.autocomplete = 'off'; input.setAttribute('aria-label', 'اكتب للموظف'); input.placeholder = 'اكتب للموظف هنا';
      var send = makeButton('إرسال', 'btn-primary', function () {}); send.type = 'submit';
      form.appendChild(input); form.appendChild(send); thread.appendChild(messages); thread.appendChild(form); box.appendChild(thread);
      var seen = Object.create(null), lastActivity = Date.now(), timer = 0, stopped = false;
      function refresh() {
        if (stopped || Date.now() - lastActivity >= 30 * 60 * 1000) { stopped = true; clearTimeout(timer); return; }
        transport.getConversation().then(function (items) {
          items.forEach(function (item) {
            var key = [item.direction, item.text, item.created_at].join('|');
            if (seen[key]) return; seen[key] = true;
            var row = node('div', 'staff-message ' + (item.direction === 'inbound' ? 'mine' : 'theirs'), String(item.text || ''));
            messages.appendChild(row); lastActivity = Date.now();
          });
          scrollLog();
        }).catch(function () {}).then(function () { if (!stopped) timer = setTimeout(refresh, 3000); });
      }
      form.addEventListener('submit', function (event) {
        event.preventDefault(); var text = input.value.trim(); if (!text || send.disabled) return;
        send.disabled = true;
        transport.sendStaffMessage(text).then(function () { input.value = ''; lastActivity = Date.now(); return transport.getConversation(); })
          .then(function (items) {
            items.forEach(function (item) {
              var key = [item.direction, item.text, item.created_at].join('|');
              if (seen[key]) return; seen[key] = true;
              messages.appendChild(node('div', 'staff-message ' + (item.direction === 'inbound' ? 'mine' : 'theirs'), String(item.text || '')));
            }); scrollLog();
          }).catch(function () { thread.appendChild(node('div', 'error-note', 'الرسالة موصلتش. جرّب تاني.')); })
          .then(function () { send.disabled = false; });
      });
      refresh();
    }
    function tick(id) {
      if (done) return;
      transport.pollHandoff(id).then(function (r) {
        if (done) return;
        var secs = Math.floor(r.elapsedMs / 1000);
        elapsed.textContent = secs.toLocaleString('ar-EG') + ' ثانية';
        var idx = Math.floor(r.elapsedMs / 4500) % COPY.raw.handoffQueuedLines.length;
        if (idx !== lineIdx) { lineIdx = idx; line.classList.remove('swap'); void line.offsetWidth; line.classList.add('swap'); line.textContent = COPY.raw.handoffQueuedLines[idx]; }
        if (r.state === 'joined') {
          stop(); box.classList.add('joined'); avatar.dataset.mood = 'happy'; Events.track('handoff_joined', { sec: secs });
          line.textContent = ((r.agent && r.agent.displayName) || 'حد من الفريق') + ' انضم للمحادثة'; elapsed.hidden = true;
          addBot(COPY.say('handoffJoined')); box.classList.add('sparkle'); setTimeout(function () { box.classList.remove('sparkle'); }, 1400);
          mountStaffThread();
          return;
        }
        if (r.state === 'failed') { fail(); return; }
        if (r.notice === 'missed' && !timedOut) nobody();
        if (!timedOut && Date.now() - waitMs > timeoutMs) nobody();
        pollTimer = setTimeout(function () { tick(id); }, 1000);
      }).catch(fail);
    }
    withTyping(transport.requestHandoff(payload)).then(function (r) { box.dataset.hid = r.id; startedAt = Date.now(); waitMs = Date.now(); tick(r.id); }).catch(fail);
  }

  function handleFreeText(text) {
    resetSilence();
    addMe(text);
    var parsed = Logic.parseFreeText(text, new Date());
    var recognized = parsed.recognized.length > 0;
    Events.track('free_text', { result: recognized ? 'parsed' : 'unparsed', count: 1 });
    if (currentStep === 'summary' && summaryCard && summaryCard.parentNode) {
      var edit = Logic.editIntent(text);
      if (edit) { Events.track('free_text', { result: 'edit_intent', count: 1 }); returnToSummary = true; showStep(edit); return; }
      if (!recognized) { summaryNoMatch(text); return; }
    }
    if (!recognized) {
      addBot(COPY.say(Logic.isTinyText(text) ? 'tiny' : 'didntGet'));
      showStep(currentStep === 'greeting' ? 'tripType' : currentStep, false);
      return;
    }
    parsed.recognized.forEach(function (field) {
      if (field !== 'service') state[field] = parsed[field];
    });
    if (parsed.service) state.service = parsed.service;
    if (currentStep === 'summary' && state.service === 'flight') { returnToSummary = false; showSummary(); return; }
    addBot(COPY.say('understood'));
    if (parsed.service === 'handoff') { openHandoff(); return; }
    if (parsed.service && parsed.service !== 'flight') { showStub(parsed.service); return; }
    if (!state.service && parsed.recognized.some(function (field) { return field !== 'service'; })) state.service = 'flight';
    if (state.service === 'flight') showStep(nextMissing());
    else showGreeting(false);
  }

  function summaryNoMatch(text) {
    addBot(COPY.say(Logic.isTinyText(text) ? 'tinySummary' : 'summaryNoMatch'));
    var g = chips([
      { label: 'ابدأ البحث', value: 'go', emoji: '🔎' },
      { label: 'غيّر التاريخ', value: 'date', emoji: '📅' },
      { label: 'غيّر الوجهة', value: 'to', emoji: '🛬' },
      { label: 'كلّم موظف', value: 'staff', emoji: '👤' }
    ], function (o) {
      g.classList.remove('used'); g.querySelectorAll('.chip').forEach(function (c) { c.removeAttribute('aria-disabled'); });
      if (o.value === 'go') { var b = summaryCard && summaryCard.querySelector('.btn-primary'); if (b && !b.disabled) b.click(); }
      else if (o.value === 'staff') openHandoff();
      else { returnToSummary = true; showStep(o.value); }
    });
    log.appendChild(g);
    scrollLog();
  }

  function currentNudgeChoices() {
    if (currentStep === 'greeting') { appendServiceChips(log); return; }
    if (['tripType', 'from', 'to', 'date', 'dateBack', 'pax', 'cabin'].indexOf(currentStep) >= 0) showStep(currentStep, false);
  }

  function resetSilence() {
    clearTimeout(nudgeTimer);
    if (nudgeShown) return;
    nudgeTimer = setTimeout(function check() {
      if (searchPending || typingCount) { nudgeTimer = setTimeout(check, 1000); return; }
      // a customer reading the summary / waiting for results is not "silent": never nudge there, and never stack on a fresh bot message
      if (['summary', 'search', 'results'].indexOf(currentStep) >= 0) return;
      var lastEl = log.lastElementChild;
      if (lastEl && lastEl.classList.contains('msg') && lastEl.classList.contains('bot') && Date.now() - lastBotAt < 8000) { nudgeTimer = setTimeout(check, 4000); return; }
      nudgeShown = true;
      Events.track('nudge_shown', { step: currentStep });
      addBot(COPY.say('nudge', { step: STEP_WORDS[currentStep] || 'اللي كنا فيه' }));
      currentNudgeChoices();
    }, nudgeMs);
  }

  function appendServiceChips(target) {
    target.appendChild(chips([
      { label: '✈️ طيران', value: 'flight', emoji: '✈️' },
      { label: '🕋 عمرة', value: 'umrah', emoji: '🕋' },
      { label: '🛂 تأشيرات', value: 'visa', emoji: '🛂' },
      { label: '🚄 قطار الحرمين', value: 'haramain', emoji: '🚄' },
      { label: '👤 كلّم موظف', value: 'handoff', emoji: '👤' }
    ], function (option) { serviceTap(option.value, option.label); }));
  }

  function showGreeting(first) {
    currentStep = 'greeting';
    if (first !== false) addBot(COPY.say('greet'));
    addBot(COPY.say('greetAsk'));
    appendServiceChips(log);
    scrollLog();
  }

  function buildDock() {
    [
      { label: '✈️ طيران', value: 'flight', emoji: '✈️' }, { label: '🕋 عمرة', value: 'umrah', emoji: '🕋' },
      { label: '🛂 تأشيرات', value: 'visa', emoji: '🛂' }, { label: '👤 كلّم موظف', value: 'handoff', emoji: '👤' }
    ].forEach(function (option) { dockChips.appendChild(makeChip(option, function () { serviceTap(option.value, option.label); })); });
  }

  app.addEventListener('click', function (event) {
    var chip = event.target.closest('button.chip');
    if (!chip) return;
    var rect = chip.getBoundingClientRect();
    var appRect = app.getBoundingClientRect();
    var react = node('span', 'react', chip.dataset.emoji || '');
    react.setAttribute('aria-hidden', 'true');
    react.style.left = (rect.left - appRect.left + rect.width / 2) + 'px';
    react.style.top = (rect.top - appRect.top + rect.height / 2) + 'px';
    app.appendChild(react);
    setTimeout(function () { react.remove(); }, 900);
  });

  composer.addEventListener('submit', function (event) {
    event.preventDefault();
    var input = composer.querySelector('input');
    var text = input.value.trim();
    if (!text) return;
    input.value = '';
    handleFreeText(text);
  });
  document.querySelector('.handoff-btn').addEventListener('click', openHandoff);

  function updateVisualViewport() {
    var viewport = window.visualViewport;
    var height = viewport ? viewport.height : window.innerHeight;
    document.documentElement.style.setProperty('--vvh', Math.round(height) + 'px');
  }
  updateVisualViewport();
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateVisualViewport);
    window.visualViewport.addEventListener('scroll', updateVisualViewport);
  }
  window.addEventListener('resize', updateVisualViewport);

  buildDock();
  Events.track('open', { mode: transport.mode });
  showGreeting(true);
  resetSilence();
})();
