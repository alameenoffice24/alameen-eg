(function () {
  'use strict';

  var STEP_LIST = ['greeting', 'tripType', 'from', 'to', 'date', 'dateBack', 'multiLeg', 'pax', 'cabin', 'summary', 'search', 'results'];
  var app = document.querySelector('.app');
  var log = document.querySelector('.log');
  var avatar = document.querySelector('.avatar');
  var dockChips = document.querySelector('.dock-chips');
  var quickAccess = document.querySelector('.quick-access');
  var composer = document.querySelector('.composer');
  var dock = document.querySelector('.dock');
  var headerName = document.querySelector('.name');
  var headerStatus = document.querySelector('.status-text');
  var handoffButton = document.querySelector('.handoff-btn');
  var newChatButton = document.querySelector('.new-chat-btn');
  var transport = Transport.create();
  var state = freshState();
  var currentStep = 'greeting';
  var returnToSummary = false;
  var searchPending = false;
  var typingCount = 0;
  var moodTimer = 0;
  var nudgeTimer = 0;
  var summaryCard = null;
  var userScrolledAt = 0;
  var userScrollSequence = 0;
  var dateAlignToken = 0;
  var calendarSequence = 0;
  var activeCalendarClose = null;
  var resultsScrollLocked = false;
  var lockedResultsTop = 0;
  var restoringResultsScroll = false;
  var lastBotAt = 0;
  var nudgeShown = false;
  var searchToken = 0;
  var statusTimer = 0;
  var slowShown = false;
  var SLOW_PROMPT_MS = 60000;                 // «keep waiting or talk to staff» only after the usual search time has passed
  var query = new URLSearchParams(location.search);
  var nudgeMs = Math.max(0, Number(query.get('nudge')) || 45000);
  var summarySeed = sessionSeed();
  var staffMode = 'bot';
  var staffAgent = '';
  var staffStatusLine = null;
  var staffConversationTimer = 0;
  var staffHandoffTimer = 0;
  var staffSeen = Object.create(null);
  var staffLocalEchoes = Object.create(null);
  var activeHandoffId = '';
  var staffLastActivityAt = 0;
  var assistantResume = null;
  var resumeToken = 0;
  var conversationEpoch = 0;
  var HANDOFF_SESSION_KEY = 'chatlab_active_handoff';
  var HANDOFF_ACTIVITY_PREFIX = 'chatlab_handoff_activity:';

  function sessionSeed() {
    var key = 'chatlab_summary_seed', value = '';
    try { value = sessionStorage.getItem(key) || ''; } catch (ignore) {}
    if (!value) { value = Date.now().toString(36) + Math.random().toString(36).slice(2); try { sessionStorage.setItem(key, value); } catch (ignore2) {} }
    return value;
  }

  app.dataset.mode = transport.mode;
  document.querySelector('.demo-badge').hidden = transport.mode === 'live';
  updateStaffUi('bot', '');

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

  function lockResultsScroll() {
    userScrolledAt = Date.now();
    userScrollSequence += 1;
    if (currentStep !== 'results') return;
    resultsScrollLocked = true;
    lockedResultsTop = log.scrollTop;
    app.classList.add('results-browsing');
  }
  ['wheel', 'touchstart', 'touchmove', 'pointerdown'].forEach(function (ev) { log.addEventListener(ev, lockResultsScroll, { passive: true }); });
  log.addEventListener('keydown', function (event) {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].indexOf(event.key) >= 0) lockResultsScroll();
  });
  log.addEventListener('scroll', function (event) {
    if (currentStep === 'results' && event.isTrusted && !restoringResultsScroll) {
      resultsScrollLocked = true; lockedResultsTop = log.scrollTop; userScrolledAt = Date.now(); app.classList.add('results-browsing');
    }
  }, { passive: true });

  function preserveResultsScroll() {
    if (!resultsScrollLocked || currentStep !== 'results') return;
    restoringResultsScroll = true;
    log.scrollTop = lockedResultsTop;
    requestAnimationFrame(function () { log.scrollTop = lockedResultsTop; restoringResultsScroll = false; });
  }
  var resultsResizeObserver = window.ResizeObserver ? new ResizeObserver(function () { preserveResultsScroll(); }) : null;
  if (resultsResizeObserver) resultsResizeObserver.observe(log);
  log.addEventListener('load', preserveResultsScroll, true);

  // Show the newest thing properly: if the newest block is taller than the viewport, show its TOP (so it is read from the start),
  // otherwise the bottom. Re-run once after the entrance animation settles unless the customer scrolled by hand meanwhile.
  function placeLog() {
    if (resultsScrollLocked && currentStep === 'results') return;
    var last = log.lastElementChild;
    while (last && (last.classList.contains('typing') && !last.previousElementSibling)) last = last.previousElementSibling;
    if (last && last.offsetHeight > log.clientHeight - 24) log.scrollTop = Math.max(0, last.offsetTop - log.offsetTop - 8);
    else log.scrollTop = log.scrollHeight;
  }
  function scrollLog() {
    if (resultsScrollLocked && currentStep === 'results') return;
    requestAnimationFrame(placeLog);
    var t0 = Date.now();
    setTimeout(function () { if (userScrolledAt < t0) placeLog(); }, 480);
  }

  function clearDateAlignment() {
    dateAlignToken += 1;
    Array.prototype.forEach.call(log.querySelectorAll('.date-scroll-tail'), function (tail) { tail.remove(); });
  }

  // A date grid sits near the end of the thread, so the browser normally cannot scroll it all
  // the way to the log's top. Add only the missing scroll range while the picker is open, then
  // repeat after the entrance animation. A real user gesture cancels the delayed placement.
  function alignOpenedDates(grid, wrap) {
    clearDateAlignment();
    var token = dateAlignToken;
    var gesture = userScrollSequence;
    var tail = node('div', 'date-scroll-tail');
    tail.setAttribute('aria-hidden', 'true');
    wrap.insertAdjacentElement('afterend', tail);
    function align() {
      if (token !== dateAlignToken || gesture !== userScrollSequence || !grid.isConnected || grid.hidden) return;
      requestAnimationFrame(function () {
        if (token !== dateAlignToken || gesture !== userScrollSequence || !grid.isConnected || grid.hidden) return;
        var top = grid.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop - 8;
        var missing = Math.ceil(top + log.clientHeight - log.scrollHeight);
        if (missing > 0) tail.style.height = (tail.offsetHeight + missing) + 'px';
        log.scrollTop = Math.max(0, top);
      });
    }
    align();
    setTimeout(align, 700);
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
    return msg;
  }

  function addStaff(text, label) {
    if (typeof notifyHidden === 'function') notifyHidden();
    var msg = node('div', 'msg staff');
    var bubble = node('div', 'bubble');
    bubble.appendChild(node('span', 'staff-label', label || 'فريق مكتب الأمين'));
    bubble.appendChild(node('span', 'txt', text));
    msg.appendChild(bubble); log.appendChild(msg); scrollLog();
    return msg;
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
  function clearAnswers() { clearDateAlignment(); Array.prototype.forEach.call(log.querySelectorAll('[data-answer-key]'), function (el) { el.removeAttribute('data-answer-key'); }); Array.prototype.forEach.call(log.querySelectorAll('[data-choice-key],[data-step]'), function (el) { el.removeAttribute('data-choice-key'); el.removeAttribute('data-step'); }); }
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
    typing.setAttribute('aria-label', 'نور بتكتب');
    typing.appendChild(node('span', 'typing-label', 'نور بتكتب…'));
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
    if (option.value === 'handoff' && staffMode !== 'bot') button.hidden = true;
    return button;
  }

  var ARABIC_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var ARABIC_WEEKDAYS = ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];

  function calendarTrigger(label, options) {
    var trigger = makeButton('🗓️ تاريخ معين', 'calendar-trigger', function () { openArabicCalendar(trigger, options); });
    trigger.setAttribute('aria-label', label);
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    return trigger;
  }

  function openArabicCalendar(trigger, options) {
    if (activeCalendarClose) activeCalendarClose(false);
    calendarSequence += 1;
    var dialogId = 'arabic-calendar-' + calendarSequence;
    var titleId = dialogId + '-title';
    var overlay = node('div', 'calendar-overlay');
    var sheet = node('div', 'arabic-calendar');
    var top = node('div', 'calendar-top');
    var closeButton = makeButton('✕', 'calendar-close', function () { close(true); });
    var title = node('h2', 'calendar-title', options.title || 'اختيار التاريخ');
    var nav = node('div', 'calendar-nav');
    var previous = makeButton('‹', 'calendar-arrow calendar-prev', function () { moveMonth(-1, true); });
    var monthLabel = node('div', 'calendar-month');
    var next = makeButton('›', 'calendar-arrow calendar-next', function () { moveMonth(1, true); });
    var weekdays = node('div', 'calendar-weekdays');
    var days = node('div', 'calendar-days');
    var help = node('p', 'calendar-help', 'اختار اليوم المناسب');
    var currentMonth = Logic.clampCalendarMonth(options.value || options.min, options.min, options.max);
    var todayISO = Logic.cairoToday(Date.now());
    var landmarks = options.landmarks || [];

    overlay.id = dialogId;
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', titleId);
    sheet.setAttribute('dir', 'rtl');
    title.id = titleId;
    closeButton.setAttribute('aria-label', 'إغلاق التقويم');
    previous.setAttribute('aria-label', 'الشهر السابق');
    next.setAttribute('aria-label', 'الشهر التالي');
    monthLabel.setAttribute('aria-live', 'polite');
    weekdays.setAttribute('role', 'row');
    days.setAttribute('role', 'grid');
    days.setAttribute('aria-label', options.title || 'التقويم العربي');
    ARABIC_WEEKDAYS.forEach(function (name) { var day = node('span', '', name); day.setAttribute('role', 'columnheader'); weekdays.appendChild(day); });
    top.appendChild(title); top.appendChild(closeButton);
    nav.appendChild(previous); nav.appendChild(monthLabel); nav.appendChild(next);
    sheet.appendChild(top); sheet.appendChild(nav); sheet.appendChild(weekdays); sheet.appendChild(days); sheet.appendChild(help);
    overlay.appendChild(sheet); app.appendChild(overlay);
    trigger.setAttribute('aria-expanded', 'true'); trigger.setAttribute('aria-controls', dialogId);
    app.classList.add('calendar-open');

    function close(restoreFocus) {
      if (!overlay.isConnected) return;
      overlay.remove(); app.classList.remove('calendar-open');
      trigger.setAttribute('aria-expanded', 'false'); trigger.removeAttribute('aria-controls');
      if (activeCalendarClose === close) activeCalendarClose = null;
      if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
    }
    activeCalendarClose = close;

    function render(focusISO) {
      var model = Logic.calendarMonthGrid(currentMonth, options.min, options.max);
      currentMonth = model.monthISO;
      monthLabel.textContent = ARABIC_MONTHS[model.month - 1] + ' ' + model.year;
      days.textContent = '';
      model.cells.forEach(function (cell) {
        if (!cell) { var blank = node('span', 'calendar-blank'); blank.setAttribute('aria-hidden', 'true'); days.appendChild(blank); return; }
        var button = makeButton(String(cell.day), 'calendar-day', function () {
          var value = cell.iso;
          close(false);
          options.onSelect(value);
        });
        var mark = landmarks.find(function (item) { return item.iso === cell.iso; });
        button.dataset.iso = cell.iso;
        button.setAttribute('role', 'gridcell');
        button.setAttribute('aria-label', Logic.dayLabel(cell.iso) + (mark ? ' — ' + mark.label : ''));
        button.disabled = cell.disabled;
        if (cell.iso === todayISO) { button.classList.add('today'); button.setAttribute('aria-current', 'date'); }
        if (cell.iso === options.value) { button.classList.add('selected'); button.setAttribute('aria-selected', 'true'); }
        if (mark) { button.classList.add('landmark'); button.appendChild(node('span', 'calendar-badge', mark.short)); }
        days.appendChild(button);
      });
      var prevMonth = Logic.addMonthsClamped(currentMonth, -1), nextMonth = Logic.addMonthsClamped(currentMonth, 1);
      previous.disabled = Logic.clampCalendarMonth(prevMonth, options.min, options.max) === currentMonth;
      next.disabled = Logic.clampCalendarMonth(nextMonth, options.min, options.max) === currentMonth;
      if (focusISO) {
        var target = days.querySelector('[data-iso="' + focusISO + '"]:not(:disabled)') || days.querySelector('.calendar-day:not(:disabled)');
        if (target) requestAnimationFrame(function () { target.focus({ preventScroll: true }); });
      }
    }
    function moveMonth(amount, focusDay) {
      var wanted = Logic.addMonthsClamped(currentMonth, amount);
      var moved = Logic.clampCalendarMonth(wanted, options.min, options.max);
      if (moved === currentMonth) return;
      currentMonth = moved; render(focusDay ? moved : null);
    }
    days.addEventListener('keydown', function (event) {
      var button = event.target.closest('.calendar-day'); if (!button) return;
      var delta = event.key === 'ArrowLeft' ? 1 : event.key === 'ArrowRight' ? -1 : event.key === 'ArrowDown' ? 7 : event.key === 'ArrowUp' ? -7 : 0;
      if (!delta && event.key !== 'PageUp' && event.key !== 'PageDown') return;
      event.preventDefault();
      if (event.key === 'PageUp' || event.key === 'PageDown') { moveMonth(event.key === 'PageUp' ? -1 : 1, true); return; }
      var wanted = Logic.addDaysISO(button.dataset.iso, delta);
      if (wanted < options.min || wanted > options.max) return;
      var wantedMonth = wanted.slice(0, 7) + '-01';
      if (wantedMonth !== currentMonth) { currentMonth = wantedMonth; render(wanted); }
      else { var target = days.querySelector('[data-iso="' + wanted + '"]'); if (target && !target.disabled) target.focus(); }
    });
    overlay.addEventListener('click', function (event) { if (event.target === overlay) close(true); });
    overlay.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { event.preventDefault(); close(true); return; }
      if (event.key !== 'Tab') return;
      var focusable = Array.prototype.slice.call(sheet.querySelectorAll('button:not(:disabled)'));
      if (!focusable.length) return;
      var first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    render();
    requestAnimationFrame(function () { closeButton.focus({ preventScroll: true }); });
    resetSilence();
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

  /* Small CSS/SVG drawing per trip type. Planes point and fly the Arabic reading way (right to left). */
  function tripArt(type) {
    var ns = 'http://www.w3.org/2000/svg';
    function el(tag, attrs, parent) { var e = document.createElementNS(ns, tag); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); parent.appendChild(e); return e; }
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 88 58'); svg.setAttribute('class', 'trip-art trip-art-' + type); svg.setAttribute('aria-hidden', 'true');
    function plane(cls, turn) {
      var move = el('g', { 'class': 'tp ' + cls }, svg);
      el('path', { d: 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z', transform: 'rotate(' + turn + ') scale(.74) translate(-11.5 -12)' }, move);
    }
    function dot(x, y) { el('circle', { 'class': 'td', cx: x, cy: y, r: 3.2 }, svg); }
    if (type === 'oneway') {
      el('path', { 'class': 'tl', d: 'M78 29H10' }, svg); dot(78, 29); dot(10, 29); plane('tp-one', -90);
    } else if (type === 'roundtrip') {
      el('path', { 'class': 'tl', d: 'M78 29C61 7 27 7 10 29' }, svg); el('path', { 'class': 'tl', d: 'M10 29C27 51 61 51 78 29' }, svg); dot(78, 29); dot(10, 29);
      plane('tp-go', -90); plane('tp-back', 90);
    } else {
      /* Two exact one-way lines: the top flight ends at the left-side walking transfer. */
      el('path', { 'class': 'tl multi-flight-line multi-flight-first', d: 'M78 18H10' }, svg);
      el('path', { 'class': 'tl ground-line', d: 'M10 18C5 25 5 35 10 42' }, svg);
      el('path', { 'class': 'tl multi-flight-line multi-flight-second', d: 'M10 42H78' }, svg);
      dot(78, 18); dot(10, 18); dot(10, 42); dot(78, 42);
      plane('tp-multi-first', -90);
      var walker = el('g', { 'class': 'trip-walker' }, svg);
      el('circle', { 'class': 'walker-head', cx: 0, cy: -5, r: 2.2 }, walker);
      el('path', { 'class': 'walker-body', d: 'M0-2v7' }, walker);
      el('path', { 'class': 'walker-arm walker-arm-a', d: 'M0 0l-3 3' }, walker);
      el('path', { 'class': 'walker-arm walker-arm-b', d: 'M0 0l3 2' }, walker);
      el('path', { 'class': 'walker-leg walker-leg-a', d: 'M0 5l-3 5' }, walker);
      el('path', { 'class': 'walker-leg walker-leg-b', d: 'M0 5l3 5' }, walker);
      plane('tp-multi-second', 90);
    }
    return svg;
  }

  /* Service icons: Microsoft Fluent 3D emoji (MIT), self-hosted. Motion: anime.js (MIT). */
  var SERVICE_ICONS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'staff'];
  function serviceArt(key) {
    var art = node('span', 'service-icon service-icon-' + key), img = node('img');
    art.dataset.serviceIcon = key;
    art.setAttribute('aria-hidden', 'true');
    img.src = 'icons/svc-' + (SERVICE_ICONS.indexOf(String(key)) >= 0 ? key : '9') + '.webp?v=20261207-4';
    img.alt = ''; img.width = 64; img.height = 64; img.decoding = 'async';
    art.appendChild(img);
    return art;
  }

  function motionOk() { return typeof window.anime === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function animateServiceGrid(group) {
    if (!motionOk()) return;
    var cards = Array.prototype.slice.call(group.children);
    var icons = group.querySelectorAll('.service-icon');
    anime({ targets: cards, opacity: [0, 1], translateY: [22, 0], scale: [0.86, 1], delay: anime.stagger(55), duration: 620, easing: 'spring(1, 80, 12, 0)',
      complete: function () { cards.forEach(function (card) { card.style.opacity = ''; card.style.transform = ''; }); } });
    anime({ targets: icons, scale: [0.2, 1], rotate: [-25, 0], delay: anime.stagger(55, { start: 140 }), duration: 900, easing: 'easeOutElastic(1, .55)' });
    // A hidden tab pauses animation frames: never leave a card invisible.
    setTimeout(function () { cards.forEach(function (card) { card.style.opacity = ''; }); }, 2500);
    cards.forEach(function (card) {
      var icon = card.querySelector('.service-icon');
      function wiggle() {
        anime.remove(icon);
        anime({ targets: icon, rotate: [{ value: -14 }, { value: 11 }, { value: -6 }, { value: 0 }], scale: [{ value: 1.18 }, { value: 1 }], duration: 620, easing: 'easeInOutSine' });
      }
      card.addEventListener('pointerenter', function (event) { if (event.pointerType === 'mouse') wiggle(); });
      card.addEventListener('pointerdown', wiggle);
    });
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
      completeStep('tripType', state.from && state.to ? nextMissing() : 'from'); // never re-ask what the sentence already said (live 12-23)
    }, { key: 'tripType', label: 'نوع الرحلة', value: state.tripType }));
    Array.prototype.forEach.call(group.querySelectorAll('.chip'), function (card) {
      var label = node('span', 'trip-label', card.textContent);
      card.textContent = '';
      card.appendChild(tripArt(card.dataset.value));
      card.appendChild(label);
    });
    var note = node('div', 'trip-note');
    note.appendChild(node('small', 'trip-subtitle', 'وجهات متعددة: ذهاب من مطار ورجوع من مطار تاني'));
    note.appendChild(node('small', 'trip-example', 'مثلًا: تسافر القاهرة ← جدة، وترجع من المدينة المنورة ← القاهرة'));
    group.appendChild(note);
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
    var popular = Logic.suggestAirports({ role: kind, query: '', chosen: { from: leg.from, to: leg.to }, legIndex: legIndex || 0, legs: state.legs, recent: recentAirports() }).slice(0, 9);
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
    // Owner 2026-12-08: the step being answered owns the screen — search on top, every city visible.
    box.appendChild(input);
    box.appendChild(list);
    wrap.appendChild(box);
    wrap.appendChild(quick);
    dock.insertBefore(wrap, quickAccess);

    var lookupSeq = 0, lookupTimer = 0, lookupEmpty = false;   // lookupEmpty: the finished search found no airport for this text
    function drawSuggestions(items, note) {
      list.replaceChildren();
      items.slice(0, 8).forEach(function (airport) {
        var li = node('li');
        li.setAttribute('role', 'option');
        var button = makeButton('', '', function () {
          if (airport.remote) AirportSearch.remember(airport);
          pickAirport(kind, airport.code, legIndex);
        });
        var name = node('span', 'sg-name', airport.ar);
        if (airport.country) name.appendChild(node('small', 'sg-country', airport.country));
        button.appendChild(name);
        button.appendChild(node('bdi', 'sg-code', airport.code));
        li.appendChild(button);
        list.appendChild(li);
      });
      if (note) list.appendChild(node('li', 'suggest-note', note));
    }
    function renderSuggestions() {
      var query = input.value.trim(), seq = ++lookupSeq;
      clearTimeout(lookupTimer); lookupEmpty = false;
      list.replaceChildren();
      wrap.classList.toggle('typing', !!query);
      if (!query) return;
      var local = Logic.suggestAirports({ role: kind, query: query, chosen: { from: leg.from, to: leg.to }, legIndex: legIndex || 0, legs: state.legs, recent: recentAirports() });
      var waiting = query.length >= 2;
      drawSuggestions(local, waiting && !local.length ? 'بدوّر على المطار…' : (local.length ? '' : 'اكتب حرفين على الأقل'));
      if (!waiting) return;
      lookupTimer = setTimeout(function () {
        AirportSearch.find(query).then(function (found) {
          if (seq !== lookupSeq || !list.isConnected) return;
          var have = local.map(function (airport) { return airport.code; });
          var opposite = kind === 'from' ? leg.to : leg.from;
          var more = found.filter(function (airport) { return have.indexOf(airport.code) < 0 && airport.code !== opposite; })
            .map(function (airport) { return { code: airport.code, ar: airport.ar, country: airport.country, remote: true }; });
          var all = local.concat(more); lookupEmpty = !all.length;
          drawSuggestions(all, all.length ? '' : 'مالقيناش مطار بالاسم ده، جرّب اسم المدينة أو كود المطار');
        }).catch(function () {
          if (seq !== lookupSeq || !list.isConnected || local.length) return;
          drawSuggestions(local, 'البحث عن المطارات مش متاح دلوقتي، جرّب تاني بعد لحظة');
        });
      }, 180);
    }
    input.addEventListener('input', renderSuggestions);
    input.addEventListener('focus', function () { wrap.classList.add('keyboard-open'); updateVisualViewport(); });
    input.addEventListener('keydown', function (event) {
      var buttons = Array.prototype.slice.call(list.querySelectorAll('button'));
      if (event.key === 'ArrowDown' && buttons.length) { event.preventDefault(); buttons[0].focus(); }
      if (event.key === 'Enter' && buttons.length) { event.preventDefault(); buttons[0].click(); }
      // Owner 2026-12-19: a question typed here, or text that matched no airport, goes to the assistant (customer is stuck).
      else if (event.key === 'Enter' && input.value.trim() && (lookupEmpty || /[؟?]\s*$/.test(input.value))) {
        event.preventDefault(); var asked = input.value.trim(); input.value = ''; handleFreeText(asked, { forceAssistant: true });
      }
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
    var maxISO = Logic.addDaysISO(Logic.cairoToday(Date.now()), 330);
    var wrap = panel('تاريخ الرحلة ' + (index + 1)); wrap.classList.add('multi-date');
    var grid = node('div', 'date-grid');
    Logic.daysFrom(minISO, 7, minISO).forEach(function (iso) {
      if (iso > maxISO) return;
      grid.appendChild(makeChip({ label: Logic.dayLabel(iso), emoji: '🗓️' }, function () { accept(iso); }));
    });
    var error = node('div', 'date-error'); error.setAttribute('role', 'alert'); error.hidden = true;
    var customDate = calendarTrigger('اختيار تاريخ معين للرحلة ' + (index + 1), {
      title: 'تاريخ الرحلة ' + (index + 1), min: minISO, max: maxISO, value: leg.date,
      landmarks: Logic.dateLandmarks(minISO), onSelect: accept
    });
    function accept(value) {
      if (!value || value < minISO || value > maxISO) { error.textContent = 'خلي تاريخ الرحلة دي في المدة المتاحة وبعد الرحلة اللي قبلها.'; error.hidden = false; return; }
      error.hidden = true; leg.date = value;
      answer(legKey(leg, 'date'), 'الرحلة ' + (index + 1) + '، التاريخ: ' + Logic.prettyDate(value));
      if (index === 0) state.date = value;
      for (var j = index + 1; j < state.legs.length; j += 1) if (state.legs[j].date && state.legs[j].date < value) { state.legs[j].date = null; dropAnswer(legKey(state.legs[j], 'date')); }
      wrap.remove(); Events.track('step_done', { step: 'multi_date' });
      if (index < state.legs.length - 1 && !state.legs[index + 1].from) showMultiAirport(index + 1, 'from', true); else showMultiLegManager();
    }
    wrap.appendChild(grid); wrap.appendChild(customDate); wrap.appendChild(error); log.appendChild(wrap); scrollLog();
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
    wrap.appendChild(node('p', 'multi-hint', state.legs.length < 6 ? 'لو عندك رحلة كمان دوس «زوّد رحلة». لو دي كل رحلاتك دوس «دي كل رحلاتي».' : 'لو دي كل رحلاتك دوس «دي كل رحلاتي».'));
    var actions = node('div', 'actions');
    if (state.legs.length < 6) actions.appendChild(makeButton('+ زوّد رحلة', 'add-leg', function () {
      answer('multi-add', 'زوّد رحلة'); state.legs.push(ensureLeg({ from: null, to: null, date: null })); wrap.remove();
      showMultiAirport(state.legs.length - 1, 'from', true);
    }));
    actions.appendChild(makeButton('✓ دي كل رحلاتي', 'btn-primary', function () {
      var last = state.legs[state.legs.length - 1]; state.from = state.legs[0].from; state.to = last.to; state.date = state.legs[0].date;
      answer('multi-continue', 'دي كل رحلاتي'); wrap.remove(); completeStep('multiLeg', 'pax');
    }));
    wrap.appendChild(actions); log.appendChild(wrap); scrollLog();
  }

  function showDate(kind, withPrompt, hintKey) {
    if (withPrompt) addBot(COPY.say(kind));
    clearDateAlignment();
    var isBack = kind === 'dateBack';
    dropPanel(kind);
    var wrap = panel(isBack ? 'تاريخ الرجوع' : 'تاريخ السفر'); wrap.dataset.step = kind;
    var todayISO = Logic.cairoToday(Date.now());
    var minISO = isBack ? state.date : todayISO;          // never offer a past date / a return before departure
    var landmarkBase = isBack ? state.date : todayISO;
    var landmarks = Logic.dateLandmarks(landmarkBase);
    var box = node('div', 'date-box');
    var options = isBack ? [
      { label: 'بعد 3 أيام', key: 'r3', emoji: '📅' }, { label: 'بعد أسبوع', key: 'r7', emoji: '📅' },
      { label: 'بعد أسبوعين', key: 'r14', emoji: '📅' }, { label: 'بعد شهر', key: 'r1m', emoji: '📅' },
      { label: 'بعد شهرين', key: 'r2m', emoji: '📅' }, { label: 'بعد 3 شهور', key: 'r3m', emoji: '📅' }
    ] : [
      { label: 'الأيام الجاية', key: 'soon', emoji: '📅' }, { label: 'الأسبوع الجاي', key: 'week', emoji: '📅' },
      { label: 'بعد أسبوعين', key: 'twoweeks', emoji: '📅' }, { label: 'بعد شهر', key: 'month1', emoji: '📅' },
      { label: 'بعد شهرين', key: 'month2', emoji: '📅' }, { label: 'بعد 3 شهور', key: 'month3', emoji: '📅' }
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
        var mark = landmarks.find(function (item) { return item.iso === iso; });
        b.textContent = '';
        b.appendChild(node('span', 'day-name', Logic.dayLabel(iso)));
        if (mark) { b.appendChild(node('span', 'date-badge', mark.short)); b.classList.add('landmark'); b.setAttribute('aria-label', Logic.dayLabel(iso) + ' — ' + mark.label); }
        b.classList.add('day'); b.setAttribute('data-iso', iso); b.setAttribute('aria-label', Logic.dayLabel(iso)); b.setAttribute('aria-pressed', state[kind] === iso ? 'true' : 'false');
        if (mark) b.setAttribute('aria-label', Logic.dayLabel(iso) + ' — ' + mark.label);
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
      appendDays(7); alignOpenedDates(grid, wrap); resetSilence();
    }
    options.forEach(function (option) { var pb = makeChip(option, function () { openPeriod(option, pb); }); pb.setAttribute('aria-pressed', 'false'); periods.appendChild(pb); });
    var cal = calendarTrigger(isBack ? 'اختيار تاريخ معين للرجوع' : 'اختيار تاريخ معين للسفر', {
      title: isBack ? 'اختار تاريخ الرجوع' : 'اختار تاريخ السفر',
      min: minISO, max: limitISO, value: state[kind] || '', landmarks: landmarks, onSelect: accept
    });
    box.appendChild(periods); box.appendChild(grid); box.appendChild(cal);
    wrap.appendChild(box); log.appendChild(wrap);
    function accept(value) {
      if (!value || value < minISO) return;
      clearDateAlignment();
      state[kind] = value;
      answer(kind, (isBack ? 'تاريخ الرجوع: ' : 'تاريخ السفر: ') + Logic.prettyDate(value));
      if (kind === 'date' && state.dateBack && state.dateBack < value) { state.dateBack = null; dropAnswer('dateBack'); }
      Events.track('step_done', { step: kind + '_picked' });
      completeStep(kind, kind === 'date' && state.tripType === 'roundtrip' ? 'dateBack' : 'pax');
    }
    if (hintKey) { var idx = options.map(function (o) { return o.key; }).indexOf(hintKey); if (idx >= 0) openPeriod(options[idx], periods.querySelectorAll('.chip')[idx]); }
    if (!hintKey) scrollLog();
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
    var group = chips([
      { label: 'سياحية', value: 'economy', emoji: '✈️' },
      { label: 'رجال أعمال', value: 'business', emoji: '✨' }
    ], function (option) { state.cabin = option.value; answer('cabin', 'الدرجة: ' + option.label); completeStep('cabin', 'summary'); }, { key: 'cabin', label: 'درجة السفر', value: state.cabin });
    group.classList.add('cabin-options');
    Array.prototype.forEach.call(group.querySelectorAll('.chip'), function (button, index) {
      var label = button.textContent; button.textContent = '';
      var art = node('span', 'cabin-art ' + (index ? 'business' : 'tourist'));
      art.innerHTML = '<svg viewBox="0 0 96 52" aria-hidden="true"><path class="ca-window" d="M4 5h88v42H4z"/><path class="ca-sky" d="M8 9h80v22H8z"/><circle class="ca-sun" cx="75" cy="17" r="5"/><path class="ca-seat" d="M25 17c5 0 8 3 8 8v7h21v12H21V25c0-5 1-8 4-8z"/><path class="ca-wing" d="M57 20l27 6-2 5-28-2z"/><path class="ca-spark" d="M69 7v7M65.5 10.5h7"/></svg>';
      button.appendChild(art); button.appendChild(node('strong', 'cabin-name', label));
      button.appendChild(node('small', 'cabin-note', index ? 'مساحة وراحة إضافية' : 'اختيار مريح ومرن'));
    });
    log.appendChild(group);
    scrollLog();
  }

  function searchButton(handler) {
    var button = makeButton('', 'btn-primary start-search', handler);
    var art = node('span', 'search-art');
    art.innerHTML = '<svg viewBox="0 0 58 32" aria-hidden="true"><path class="sa-orbit" d="M4 25C17 3 40 3 54 24"/><path class="sa-plane" d="M35 4l5 3-6 7 13 7-3 3-16-4-7 7-3-2 4-8-9-6 2-3 12 3z"/><circle class="sa-dot" cx="6" cy="25" r="2.5"/></svg>';
    button.appendChild(art); button.appendChild(node('span', '', 'ابدأ البحث'));
    return button;
  }

  function showSummary() {
    currentStep = 'summary';
    var hadCard = !!(summaryCard && summaryCard.parentNode);
    if (hadCard) summaryCard.remove();            // exactly ONE live summary card, always the newest, at the bottom
    addBot({ text: Logic.summaryOneLiner(summarySeed), emoji: '' });
    var wrap = node('div', 'panel summary');
    summaryCard = wrap;
    wrap.appendChild(node('div', 'panel-title', 'ملخص طلب الرحلة'));
    function editFact(text, step, label, className, legIndex) {
      var edit = makeButton(text, 'summary-edit ' + (className || ''), function () {
        Events.track('summary_edit', { step: step });
        returnToSummary = true;
        if (step === 'multiLeg' && legIndex != null) showMultiAirport(legIndex, 'from', true); else showStep(step);
      });
      var pencil = node('small', 'summary-pencil', '✎');
      pencil.setAttribute('aria-hidden', 'true'); edit.appendChild(pencil);
      edit.setAttribute('aria-label', 'غيّر ' + label + ': ' + text);
      edit.title = 'تعديل';
      return edit;
    }
    var routes = node('div', 'summary-routes');
    if (state.tripType === 'multicity') {
      state.legs.forEach(function (leg, index) {
        routes.appendChild(editFact(Logic.airportName(leg.from) + ' ✈ ' + Logic.airportName(leg.to) + ' · ' + Logic.dayLabel(leg.date), 'multiLeg', 'الرحلة ' + (index + 1), 'summary-leg', index));
      });
    } else {
      var route = node('div', 'mini-route');
      route.appendChild(editFact(Logic.airportName(state.from), 'from', 'من', 'route-city'));
      route.appendChild(node('span', 'route-plane', '✈'));
      route.appendChild(editFact(Logic.airportName(state.to), 'to', 'إلى', 'route-city'));
      routes.appendChild(route);
      var dates = node('div', 'summary-dates');
      dates.appendChild(editFact('ذهاب: ' + Logic.dayLabel(state.date), 'date', 'تاريخ السفر'));
      if (state.tripType === 'roundtrip') dates.appendChild(editFact('عودة: ' + Logic.dayLabel(state.dateBack), 'dateBack', 'تاريخ الرجوع'));
      routes.appendChild(dates);
    }
    wrap.appendChild(routes);
    var facts = node('div', 'summary-facts');
    Logic.summaryRows(state).filter(function (row) { return ['tripType', 'pax', 'cabin'].indexOf(row.step) >= 0; }).forEach(function (row) {
      facts.appendChild(editFact(row.value, row.step, row.label));
    });
    wrap.appendChild(facts);
    var start = searchButton(function () {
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
    return { from: from, to: to, when: when, pax: Logic.paxPhrase(state), cabin: state.cabin === 'business' ? 'رجال أعمال' : 'سياحية' };
  }

  function beginSearch(startButton) {
    searchPending = true;
    slowShown = false;
    currentStep = 'search';
    avatar.dataset.mood = 'think';
    Events.track('search_start', { service: 'flight' });
    // Owner spec 2026-12-21: no separate chat bubble, no repeated initial acknowledgment —
    // the single waiting panel below carries the start message and the trip facts.
    var request = Logic.buildRequest(state);
    var token = ++searchToken;
    withTyping(transport.startSearch(request)).then(function (started) {
      if (token !== searchToken) return;
      var startedAt = Date.now();
      var status = makeSearchStatus();
      log.appendChild(status.wrap);
      scrollLog();
      clearInterval(statusTimer);
      statusTimer = setInterval(function () { tickStatus(status, Date.now() - startedAt); }, 2000);
      poll(started.id, status, token);
    }).catch(function (error) {
      if (token !== searchToken) return;
      searchPending = false;
      startButton.disabled = false;
      showSearchError(error && error.code);
    });
  }

  function makeSearchStatus() {
    var wrap = node('div', 'search-status');
    wrap.dataset.tripType = state.tripType;
    var route = node('div', 'route route-' + state.tripType);
    route.appendChild(tripArt(state.tripType));
    var names = node('div', 'route-names');
    var routeLegs = state.tripType === 'multicity' ? state.legs : [
      { from: state.from, to: state.to, label: state.tripType === 'roundtrip' ? 'ذهاب' : '' },
      { from: state.to, to: state.from, label: 'عودة' }
    ].filter(function (leg, index) { return index === 0 || state.tripType === 'roundtrip'; });
    routeLegs.forEach(function (leg, index) {
      var row = node('div', 'route-name');
      row.appendChild(node('span', 'route-kind', leg.label || (state.tripType === 'multicity' ? 'الرحلة ' + (index + 1) : '')));
      row.appendChild(node('strong', '', Logic.airportName(leg.from)));
      row.appendChild(node('span', 'route-direction', '←'));
      row.appendChild(node('strong', '', Logic.airportName(leg.to)));
      names.appendChild(row);
    });
    route.appendChild(names); wrap.appendChild(route);
    // Trip facts (date/passengers/cabin) shown once here, never duplicated elsewhere during waiting.
    var vars = searchVars();
    wrap.appendChild(node('div', 'search-facts', [vars.when, vars.pax, vars.cabin].filter(Boolean).join(' · ')));
    // Indeterminate horizontal loading track — never a fabricated percentage or stage.
    var track = node('div', 'search-track'); track.setAttribute('aria-hidden', 'true');
    track.appendChild(node('div', 'search-track-fill'));
    track.appendChild(node('div', 'search-track-plane', '✈'));
    wrap.appendChild(track);
    var line = node('div', 'status-line', COPY.raw.searchStatusStart);
    line.setAttribute('aria-live', 'polite');
    wrap.appendChild(line);
    return { wrap: wrap, line: line, track: track, shownIdx: 0, continuing: false };
  }

  // Each line in COPY.raw.searchStatusLines is shown exactly once, the first time real elapsed
  // time crosses its threshold — never a repeating carousel, never replayed after a background tab.
  function tickStatus(status, elapsedMs) {
    var lines = COPY.raw.searchStatusLines;
    var idx = status.shownIdx;
    while (idx < lines.length && elapsedMs >= lines[idx].at) idx += 1;
    if (idx !== status.shownIdx && status.line && !status.continuing) {
      status.shownIdx = idx;
      var text = lines[idx - 1].t;
      status.line.classList.remove('swap'); void status.line.offsetWidth; status.line.classList.add('swap');
      status.line.textContent = text;
    }
  }

  function poll(id, status, token) {
    if (!searchPending || token !== searchToken) return;
    transport.pollSearch(id).then(function (result) {
      if (!searchPending || token !== searchToken) return;
      tickStatus(status, result.elapsedMs);
      if (result.state === 'pending') {
        if (result.elapsedMs >= SLOW_PROMPT_MS && !slowShown) showSlowActions(status);
        setTimeout(function () { poll(id, status, token); }, 1000);
      } else if (result.state === 'done') {
        finishSearch(status, result.results || [], result.partial);
        if (transport.searchMode === 'real' && !(result.results || []).length) {
          var none = chips([{ label: 'كلّم فريقنا', emoji: '👤', value: 'handoff' }], function () { openHandoff(); });
          log.appendChild(none); scrollLog();
        }
      }
      else failSearch(status);
    }).catch(function () { failSearch(status); });
  }

  function showSlowActions(status) {
    slowShown = true;
    Events.track('search_slow', { seconds: SLOW_PROMPT_MS / 1000 });
    status.line.classList.remove('swap'); void status.line.offsetWidth; status.line.classList.add('swap');
    status.line.textContent = COPY.raw.searchStillGoing;
    var actions = node('div', 'actions');
    actions.appendChild(makeButton(COPY.raw.waitMore, 'btn-primary', function () {
      actions.remove(); resetSilence(); status.continuing = true;
      status.line.classList.remove('swap'); void status.line.offsetWidth; status.line.classList.add('swap');
      status.line.textContent = COPY.raw.searchContinuing;
    }));
    actions.appendChild(makeButton('💬 تواصل مع فريقنا', 'btn-primary', openHandoff));
    status.wrap.appendChild(actions);
    scrollLog();
  }

  function finishSearch(status, results, partial) {
    searchPending = false;
    clearInterval(statusTimer);
    avatar.dataset.mood = 'idle';
    status.wrap.remove();
    currentStep = 'results';
    Events.track('search_done', { count: results.length });
    var partialNote = { text: 'ملحوظة: مش كل المصادر ردّت، فممكن يكون فيه رحلات تانية. فريقنا يقدر يتأكدلك.', emoji: 'ℹ️' };
    if (!results.length) { addBot(COPY.say('resultsEmpty')); if (partial) addBot(partialNote); return; }
    if (partial) addBot(partialNote);
    var routeLabel = state.tripType === 'multicity' ? state.legs.map(function (l) { return Logic.airportName(l.from) + ' ← ' + Logic.airportName(l.to); }).join(' · ') : Logic.airportName(state.from) + ' ← ' + Logic.airportName(state.to);
    var best = Logic.firstPage(results);
    addBot(COPY.say('results', { count: Logic.countPhrase(best), from: routeLabel, direct: Logic.allDirect(results) ? '، وكلهم مباشر' : '' }));
    showResults(results);
  }

  function failSearch(status) {
    searchPending = false;
    clearInterval(statusTimer);
    avatar.dataset.mood = 'sorry';
    if (status && status.wrap) status.wrap.remove();
    showSearchError();
  }

  function showSearchError(code) {
    if (code === 'unsupported' || code === 'busy') {          // honest degrade: say what happened, offer a person
      avatar.dataset.mood = 'sorry';
      Events.track('search_error', { stage: code });
      addBot({ text: code === 'busy' ? 'البحث عليه ضغط دلوقتي. استنى شوية وجرّب تاني، أو خلّي فريقنا يجيبلك الأسعار.' : 'الطلب ده مش بيتبحث آليًا من هنا. فريقنا يقدر يجيبلك الأسعار.', emoji: '🙏' });
      var options = [{ label: 'كلّم فريقنا', emoji: '👤', value: 'handoff' }];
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
      { label: 'كلّم فريقنا', emoji: '👤', value: 'handoff' }
    ], function (option) { if (option.value === 'retry') beginSearch(group.querySelector('.chip')); else openHandoff(); });
    log.appendChild(group);
    scrollLog();
  }

  var activeResults = null;
  function retireResults() {
    if (activeResults) { if (resultsResizeObserver) resultsResizeObserver.unobserve(activeResults.el); activeResults.retire(); activeResults = null; }
    app.classList.remove('results-mode', 'results-browsing'); resultsScrollLocked = false; lockedResultsTop = 0;
  }
  function markSelectedCard(card) {
    if (!card) return;
    card.classList.add('selected');
    var btn = card.querySelector('.pick');
    if (btn) btn.textContent = '✓ الرحلة المختارة';
  }
  function pickFlight(flight, card) {
    var label = flight.airline + ' · ' + flight.flightNo;
    var buttons = document.querySelectorAll('.flight-card .pick');
    if (staffMode !== 'bot') {
      Events.track('pick', { id: flight.id });
      Array.prototype.forEach.call(buttons, function (b) { b.disabled = true; });
      markSelectedCard(card);
      sendToStaff('اخترت الرحلة: ' + label + ' · ' + flight.priceText);
      return;
    }
    if (handoffActive) return;
    Events.track('pick', { id: flight.id });
    Array.prototype.forEach.call(buttons, function (b) { b.disabled = true; });
    if (card) { card.classList.add('sparkle'); setTimeout(function () { card.classList.remove('sparkle'); }, 1200); }
    markSelectedCard(card);
    addMe('اخترت: ' + label + ' ✓');
    showChosenFlight(flight);
    currentStep = 'handoff';
    // straight to a live human: no «booking confirmed» wording anywhere
    runHandoff(Logic.buildHandoffPayload(state, flight, newRequestId()), COPY.say('pickHandoff'));
  }
  function showChosenFlight(flight) {
    var card = node('div', 'chosen-flight');
    card.appendChild(node('b', '', 'الرحلة اللي اخترتها'));
    card.appendChild(node('div', '', flight.airline + ' · ' + flight.flightNo));
    var legs = flight.legs && flight.legs.length ? flight.legs : [{ route: flight.from + ' ← ' + flight.to, depart: flight.dep, arrive: flight.arr }];
    legs.forEach(function (leg) {
      var line = node('div', '');
      [leg.date, leg.route, [leg.depart, leg.arrive].filter(Boolean).join(' – ')].filter(Boolean).forEach(function (part, index) {
        if (index) line.appendChild(document.createTextNode(' · '));
        var piece = node('bdi', '', part); if (part === leg.route) piece.dir = 'rtl';   // «from ← to» reads right to left, as on the cards
        line.appendChild(piece);
      });
      card.appendChild(line);
    });
    card.appendChild(node('div', 'chosen-price', flight.priceText));
    log.appendChild(card);
  }
  function scrollToBlock(el, toEnd, topGap) {
    if (resultsScrollLocked && currentStep === 'results') return;
    userScrolledAt = Date.now();                       // a deliberate jump: the delayed auto-placement must not override it
    requestAnimationFrame(function () {
      var gap = topGap == null ? 8 : topGap;
      var top = el.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop - gap;
      if (toEnd && el.offsetHeight < log.clientHeight) top = top + el.offsetHeight + 16 - log.clientHeight;
      log.scrollTop = Math.max(0, top);
    });
  }
  function showResults(results) {
    retireResults();
    currentStep = 'results';
    activeResults = ResultsView.create({
      state: JSON.parse(JSON.stringify(state)), results: results, pick: pickFlight, scrollTo: scrollToBlock,
      preserveScroll: function (change) {
        var top = log.scrollTop; change();
        if (resultsScrollLocked) { lockedResultsTop = top; preserveResultsScroll(); }
      },
      menu: function () { retireResults(); state = freshState(); clearAnswers(); showGreeting(false); },
      staff: openHandoff, mood: happy
    });
    log.appendChild(activeResults.el);
    if (staffMode === 'bot') app.classList.add('results-mode');
    if (resultsResizeObserver) resultsResizeObserver.observe(activeResults.el);
    scrollToBlock(activeResults.initial || activeResults.el.querySelector('.results') || activeResults.el, false, 1); // compact controls + four complete cards are visible immediately
  }

  /* «كل الخدمات»: leaves whatever step is open (picker, running search, results) and always shows something. */
  function openMenu() {
    if (staffMode !== 'bot') {                      // the conversation belongs to the staff member: say so instead of ignoring the tap
      var old = log.querySelector('.menu-staff-note'); if (old) old.remove();
      addBot(COPY.raw.menuWithStaff).classList.add('menu-staff-note');
      return;
    }
    searchPending = false; searchToken += 1; clearInterval(statusTimer);
    Array.prototype.forEach.call(log.querySelectorAll('.search-status'), function (el) { el.remove(); });
    clearAirportPicker(); retireResults(); dropLineOptions(); returnToSummary = false; state = freshState(); clearAnswers();
    var last = log.lastElementChild;               // tapped again with the list already last: replace it, do not stack copies
    if (last && last.classList.contains('service-grid')) { if (last.previousElementSibling && last.previousElementSibling.classList.contains('menu-prompt')) last.previousElementSibling.remove(); last.remove(); }
    showGreeting(false);
    var grid = log.lastElementChild, prompt = grid.previousElementSibling;
    prompt.classList.add('menu-prompt'); grid.classList.add('menu-open');
    scrollToBlock(prompt);
  }

  function serviceTap(service, label) {
    clearAssistantResume();
    resetSilence();
    Events.track('service_tap', { service: service });
    if (service === 'menu') { openMenu(); return; }
    if (service === 'handoff') { addMe(label + ' ✓'); openHandoff(); return; }
    if (service !== 'flight') { selectService(menuNumber(service), label); return; }
    retireResults(); clearAnswers(); dropLineOptions(); state = freshState(); state.service = service; answer('service', label);
    var chosen = state;
    withTyping(transport.send({ kind: 'service', value: service })).then(function () { if (state === chosen) showStep('tripType'); }).catch(function () { addBot(COPY.say('errorFriendly')); });
  }

  /* ---- every other service = the office's existing assistant (same numbers, same wording), shown in the new style ---- */
  var SERVICE_EMOJI = { '1': '✈️', '2': '🛂', '4': '🚄', '10': '🕋' };
  var menuRows = Logic.parseMenu('1- ✈️ حجز / تعديل طيران\n2- 📋 تأشيرات\n3- 🇸🇦 زيارة عائلية للسعودية\n4- 🚄 قطار الحرمين\n5- 🔲 باركود تأشيرات السعودية\n6- 🔒 موافقات / خطابات ضمان\n7- 📁 تأشير / تساهيل سابقًا / إنجاز\n8- ℹ️ استفسار عام\n9- ⭕ طلب خارج القائمة\n10- 🕋 برامج العمرة');
  var botSeen = Object.create(null), botEchoes = Object.create(null), botBaseline = null, botQueue = Promise.resolve(), botTimer = 0, botPollUntil = 0;
  function menuNumber(service) {
    return Logic.serviceNumber(service);
  }
  function serviceValue(row) {
    return Logic.serviceValue(row.num);
  }
  function dropLineOptions() { Array.prototype.forEach.call(log.querySelectorAll('.line-options'), function (el) { el.remove(); }); }
  function appendAssistantBubble(lines) {
    if (!lines.length) return;
    var msg = node('div', 'msg bot'), bubble = node('div', 'bubble');
    lines.forEach(function (raw) {
      var line = node('div', 'chat-line'), m = /^\s*(\d{1,3}|#)\s*-\s*(.*)$/.exec(raw);
      if (m) { line.appendChild(node('bdi', '', m[1] + '-')); line.appendChild(document.createTextNode(' ' + m[2])); } else line.textContent = raw;
      bubble.appendChild(line);
    });
    msg.appendChild(bubble); log.appendChild(msg);
  }
  function clearAssistantResume() {
    resumeToken += 1;
    assistantResume = null;
    Array.prototype.forEach.call(log.querySelectorAll('.assistant-return'), function (el) { el.remove(); });
  }
  function showAssistantText(text) {
    text = Logic.stripWhatsAppBold(text);
    if (Logic.looksLikeMainMenu(text)) { state = freshState(); clearAnswers(); showGreeting(false); return; }
    var resultFilters = log.querySelectorAll('.line-options.result-filters')[0];
    dropLineOptions();
    Array.prototype.forEach.call(log.querySelectorAll('.assistant-return'), function (el) { el.remove(); });
    var parsed = Logic.parseResultsText(text);
    var reply;
    if (parsed) {
      appendAssistantBubble(parsed.intro.map(Logic.siteWording));
      var cards = node('div', 'results assistant-results');
      parsed.flights.forEach(function (flight) { cards.appendChild(ResultsView.card(flight, function (chosen) { botSay(chosen.flightNo, chosen.flightNo); }, null)); });
      log.appendChild(cards);
      reply = Logic.botReply(parsed.tail.join('\n'), { allowParen: true, dropCodeHint: true });
    } else reply = Logic.botReply(text);
    appendAssistantBubble(reply.lines);
    lastBotAt = Date.now(); happy();
    var rows = reply.rows;
    // Live 12-28: our recommendation comes right after the cards and took their filter buttons away.
    if (!rows.length && !parsed && resultFilters) log.appendChild(resultFilters);
    if (rows.length) {
      var box = node('div', 'line-options' + (parsed ? ' result-filters' : ''));
      rows.forEach(function (row) {
        var label = row.keyword ? row.label : row.num + '- ' + row.label;
        var chip = makeChip({ label: label, emoji: '👌', value: row.num }, function () { box.remove(); botSay(row.num, label); });
        if (row.keyword && row.num === 'تم') chip.classList.add('chip-primary');
        box.appendChild(chip);
      });
      log.appendChild(box);
    }
    if (staffMode !== 'bot') { scrollLog(); notifyHidden(); return; }
    if (!assistantResume && rows.some(function (r) { return r.num === '00'; })) { scrollLog(); notifyHidden(); return; }
    var resume = node('div', 'chips assistant-return');
    var saved = assistantResume, token = ++resumeToken;
    var resumeOption = saved ? { label: '↩️ كمّل من مكانك', emoji: '↩️', value: 'resume' } : { label: '☰ القايمة', emoji: '☰', value: 'menu' };
    resume.appendChild(makeChip(resumeOption, function () {
      if (staffMode !== 'bot' || token !== resumeToken) return;
      dropLineOptions();
      clearAssistantResume();
      if (!saved) { showGreeting(false); return; }
      state = JSON.parse(JSON.stringify(saved.state));
      showStep(saved.step === 'results' || saved.step === 'search' ? 'summary' : saved.step);
    }));
    log.appendChild(resume);
    scrollLog(); notifyHidden();
  }
  function readConversation() {
    return transport.getConversation().then(function (c) { return Array.isArray(c) ? { messages: c, staffMode: null } : c; });
  }
  /* «شافها» for the office: every office message whose bubble really came on the screen, while the chat was open and the page in front. */
  var drawnItems = [], watcher = null;
  function noteSeen() {
    if (!shownToVisitor || document.hidden) return;
    drawnItems.forEach(function (d) { if (d.onScreen && d.el.isConnected) d.seen = true; });
  }
  function rememberDrawn(item) {
    if (!item || !item.id || item.direction === 'inbound' || !window.IntersectionObserver) return;
    var bubbles = log.querySelectorAll('.msg.bot, .msg.staff'), el = bubbles[bubbles.length - 1];
    if (!el) return;
    if (!watcher) {
      watcher = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          var part = e.intersectionRect.height, on = e.isIntersecting && part > 0 && part >= Math.min(40, e.boundingClientRect.height / 2);
          drawnItems.forEach(function (d) { if (d.el === e.target) d.onScreen = on; });
        });
        noteSeen();
      }, { threshold: [0, 0.05, 0.1, 0.25, 0.5, 0.75, 1] });
      document.addEventListener('visibilitychange', noteSeen);
    }
    drawnItems.push({ id: String(item.id), el: el, onScreen: false, seen: false, told: false });
    if (drawnItems.length > 60) watcher.unobserve(drawnItems.shift().el);
    watcher.observe(el);
  }
  transport.seenIds = function () { return drawnItems.filter(function (d) { return d.seen && !d.told; }).slice(0, 10).map(function (d) { return d.id; }); };
  transport.seenTold = function (ids) { drawnItems.forEach(function (d) { if (ids.indexOf(d.id) >= 0) d.told = true; }); };
  function markSeen(items) { (items || []).forEach(function (item) { var key = conversationKey(item); botSeen[key] = true; staffSeen[key] = true; }); }
  function ensureBaseline() {
    if (!botBaseline) botBaseline = readConversation().then(function (c) { markSeen(c.messages); return (c.messages || []).length; }).catch(function () { botBaseline = null; return 1; });   // unknown = returning, the safe direction
    return botBaseline;
  }
  function enterStaffFromAssistant(conversation) {
    clearAssistantResume();
    if (staffMode !== 'bot') return;
    clearTimeout(botTimer); handoffActive = true; dropLineOptions(); leaveResultsForStaff();
    markSeen(conversation && conversation.messages);
    updateStaffUi('queued'); ensureStaffStatus('طلبك وصل — مستنيين حد من فريقنا ينضم، وتقدر تكتب هنا', 'waiting');
    startWaiting();
    refreshStaffConversation(true);
  }
  function takeNewReplies() {
    return readConversation().then(function (c) {
      var fresh = (c.messages || []).filter(function (item) { var key = conversationKey(item); if (botSeen[key]) return false; botSeen[key] = true; return item.text && item.direction !== 'inbound' && String(item.sender_type || '').toLowerCase() !== 'customer'; });
      fresh.forEach(function (item) {
        if (botEchoes[item.text]) { botEchoes[item.text] -= 1; staffSeen[conversationKey(item)] = true; rememberDrawn(item); return; }
        staffSeen[conversationKey(item)] = true;
        if (/^(staff|admin)$/.test(String(item.sender_type || '').toLowerCase())) { stopWaiting(); addStaff(String(item.text), 'فريق مكتب الأمين'); notifyHidden(); }
        else showAssistantText(String(item.text));
        rememberDrawn(item);
      });
      if (c.staffMode === true) enterStaffFromAssistant(c);
      return fresh;
    });
  }
  function watchReplies() {
    clearTimeout(botTimer); botPollUntil = Date.now() + 10 * 60000;
    (function tick(delay) {
      botTimer = setTimeout(function () {
        if (staffMode !== 'bot' || currentStep !== 'bot' || Date.now() > botPollUntil) return;
        takeNewReplies().catch(function () {}).then(function () { tick(Math.min(15000, delay + 1500)); });
      }, delay);
    })(3000);
  }
  function deliver(value) {
    return transport.botSend(value).then(function (data) {
      if (data && data.reply) { botEchoes[data.reply] = (botEchoes[data.reply] || 0) + 1; }
      return data || {};
    });
  }
  function assistantFailed(value) {
    addBot({ text: 'تعذّر إرسال الرسالة دلوقتي. جرّب تاني أو كلّم فريقنا', emoji: '🙏' });
    var group = chips([{ label: COPY.raw.retryLabel, emoji: '🔄', value: 'retry' }, { label: 'كلّم فريقنا', emoji: '👤', value: 'handoff' }], function (o) { group.remove(); if (o.value === 'retry') botSay(value, null); else openHandoff(); });
    log.appendChild(group); scrollLog();
  }
  function enterAssistant() { if (currentStep !== 'bot') { clearAssistantResume(); assistantResume = currentStep === 'greeting' ? null : { step: currentStep, state: JSON.parse(JSON.stringify(state)) }; retireResults(); clearAnswers(); searchPending = false; searchToken += 1; clearInterval(statusTimer); clearAirportPicker(); Array.prototype.forEach.call(log.querySelectorAll('.search-status'), function (el) { el.remove(); }); } state.service = 'bot'; currentStep = 'bot'; }
  function sendAssistant(value) {
    return withTyping(deliver(value)).then(function (data) {
      if (data.reply) showAssistantText(String(data.reply));
      if (data.staff_mode === true) enterStaffFromAssistant(null);
      else if (state.service === 'bot') watchReplies();
    });
  }
  function botSay(value, shown) {
    if (staffMode !== 'bot') { sendToStaff(shown || value); return; }
    if (shown) addMe(shown);
    enterAssistant();
    botQueue = botQueue.then(function () { return ensureBaseline().then(function () { return sendAssistant(value); }); }).catch(function () { assistantFailed(value); });
  }
  /* Choosing a service: a returning visitor is first returned to the main menu and we WAIT for the assistant to confirm it. */
  function confirmMenu(deadline) {
    return readConversation().then(function (c) {
      var ok = (c.messages || []).some(function (item) { return !botSeen[conversationKey(item)] && item.direction !== 'inbound' && Logic.looksLikeMainMenu(item.text); });
      if (ok) { markSeen(c.messages); return true; }
      if (Date.now() > deadline) return false;
      return new Promise(function (r) { setTimeout(r, 1000); }).then(function () { return confirmMenu(deadline); });
    });
  }
  function selectService(number, label) {
    if (staffMode !== 'bot') { sendToStaff('حابب أسأل عن: ' + label); return; }
    addMe(label + ' ✓'); dropLineOptions(); enterAssistant(); clearAssistantResume();
    botQueue = botQueue.then(function () {
      return ensureBaseline().then(function (count) {
        if (!count) { botBaseline = Promise.resolve(1); return sendAssistant(number); }
        return withTyping(transport.botSend('00').then(function (data) {
          if (data && data.staff_mode === true) return 'staff';
          if (data && Logic.looksLikeMainMenu(data.reply)) return readConversation().then(function (c) { markSeen(c.messages); return true; });
          return confirmMenu(Date.now() + 14000);
        })).then(function (state_) {
          if (state_ === 'staff') { enterStaffFromAssistant(null); return; }
          if (!state_) { addBot({ text: 'تعذّر الرجوع للقائمة الرئيسية الآن. اكتب 00 ثم اختر الخدمة، أو حاول مرة أخرى.', emoji: '🙏' }); return; }
          return sendAssistant(number);
        });
      });
    }).catch(function () { assistantFailed(number); });
  }

  function openHandoff() {
    clearAssistantResume();
    if (staffMode !== 'bot' || handoffActive) return;
    resetSilence();
    Events.track('handoff_open', { service: state.service || 'none' });
    runHandoff(Logic.buildHandoffPayload(state, null, newRequestId()), { text: 'هوصّل طلبك لفريقنا يكمل معاك هنا.', emoji: '👤' });
  }

  var handoffActive = false;
  function newRequestId() { return 'req-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }

  function storeHandoff() {
    var value = JSON.stringify({ id: activeHandoffId, mode: staffMode, agent: staffAgent, lastActivityAt: staffLastActivityAt || Date.now(), waitSince: waitSince, phoneSaved: waitPhoneSaved });
    try { sessionStorage.setItem(HANDOFF_SESSION_KEY, value); } catch (ignore) {}
    try { if (transport.visitorId) localStorage.setItem(HANDOFF_ACTIVITY_PREFIX + transport.visitorId, value); } catch (ignore2) {}
  }
  function readStoredHandoff() {
    var raw = '';
    try { raw = sessionStorage.getItem(HANDOFF_SESSION_KEY) || ''; } catch (ignore) {}
    try { if (!raw && transport.visitorId) raw = localStorage.getItem(HANDOFF_ACTIVITY_PREFIX + transport.visitorId) || ''; } catch (ignore2) {}
    try { return JSON.parse(raw || 'null'); } catch (ignore3) { return null; }
  }
  function clearStoredHandoff() {
    try { sessionStorage.removeItem(HANDOFF_SESSION_KEY); } catch (ignore) {}
    try { if (transport.visitorId) localStorage.removeItem(HANDOFF_ACTIVITY_PREFIX + transport.visitorId); } catch (ignore2) {}
  }
  /* ---- waiting for staff: leave a number, WhatsApp, or cancel. Gone as soon as a staff member writes. ---- */
  var CALLBACK_AFTER_MS = (transport.mode === 'mock' && Number(new URLSearchParams(location.search).get('callbackAfter'))) || 3 * 60000;
  var waitPanel = null, waitTimer = 0, waitSince = 0, waitPhoneSaved = false;
  function leaveResultsForStaff() {
    if (currentStep === 'results') currentStep = 'handoff';
    retireResults();
  }
  function stopWaiting() {
    clearTimeout(waitTimer); waitSince = 0; waitPhoneSaved = false;
    if (waitPanel) { waitPanel.remove(); waitPanel = null; }
  }
  function waitingOverdue() {
    if (!waitPanel || waitPhoneSaved) return;
    waitPanel.querySelector('.wait-text').textContent = 'لسه مفيش رد من الفريق. سيب رقم موبايلك ونكلمك';
    waitPanel.querySelector('.wait-text').hidden = false;
    openPhoneForm(false);
  }
  function openPhoneForm(focus) {
    var form = waitPanel.querySelector('.wait-form');
    form.hidden = false; waitPanel.querySelector('.wait-note').hidden = false; waitPanel.querySelector('.wait-phone').hidden = true;
    if (focus) form.querySelector('input').focus();
  }
  function showPhoneSaved() {
    var text = waitPanel.querySelector('.wait-text');
    text.textContent = '✓ سجّلنا رقمك، وحد من الفريق هيكلمك'; text.hidden = false;
    ['.wait-form', '.wait-note', '.wait-phone', '.wait-error'].forEach(function (sel) { waitPanel.querySelector(sel).hidden = true; });
  }
  function startWaiting(since, phoneSaved) {
    stopWaiting();
    waitSince = since || Date.now(); waitPhoneSaved = !!phoneSaved;
    waitPanel = node('div', 'wait-panel');
    var text = node('div', 'wait-text'); text.setAttribute('role', 'status'); text.hidden = true;
    var form = document.createElement('form'); form.className = 'wait-form'; form.hidden = true; form.noValidate = true;
    var input = document.createElement('input'); input.type = 'tel'; input.name = 'phone'; input.autocomplete = 'tel'; input.maxLength = 24; input.placeholder = 'رقم الموبايل'; input.setAttribute('aria-label', 'رقم الموبايل');
    var send = node('button', 'wait-btn primary', 'ابعت الرقم'); send.type = 'submit';
    form.appendChild(input); form.appendChild(send);
    var error = node('div', 'wait-error'); error.hidden = true;
    var note = node('div', 'wait-note', 'الرقم بيوصل لفريق المكتب بس عشان يكلمك'); note.hidden = true;
    var actions = node('div', 'wait-actions');
    actions.appendChild(makeButton('📞 سيب رقمك', 'wait-btn wait-phone', function () { openPhoneForm(true); }));
    var whatsapp = node('a', 'wait-btn wait-whatsapp', '💬 واتساب المكتب'); whatsapp.href = 'https://wa.me/201030008802'; whatsapp.target = '_blank'; whatsapp.rel = 'noopener noreferrer';
    actions.appendChild(whatsapp);
    actions.appendChild(makeButton('إلغاء والرجوع للقايمة', 'wait-btn wait-cancel', function () {
      if (!window.confirm('تلغي انتظار فريقنا وترجع للقايمة؟')) return;
      Events.track('handoff_cancel', {});
      transport.cancelHandoff().catch(function () {});      // sent with the current visitor id, before it is rotated
      resetClientConversation(true);
    }));
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var phone = Logic.normalizePhone(input.value);
      error.hidden = true;
      if (!phone) { error.textContent = 'اكتب رقم موبايل صحيح، مثلاً 01012345678'; error.hidden = false; return; }
      var panel = waitPanel; send.disabled = true;
      transport.leaveCallback(phone).then(function () {
        if (panel !== waitPanel) return;
        waitPhoneSaved = true; showPhoneSaved(); storeHandoff();
      }).catch(function () {
        send.disabled = false; error.textContent = 'الرقم ماوصلش. جرّب تاني أو كلّمنا واتساب'; error.hidden = false;
      });
    });
    [text, form, error, note, actions].forEach(function (el) { waitPanel.appendChild(el); });
    composer.parentNode.insertBefore(waitPanel, composer);
    if (waitPhoneSaved) showPhoneSaved();
    else waitTimer = setTimeout(waitingOverdue, Math.max(0, waitSince + CALLBACK_AFTER_MS - Date.now()));
  }
  function syncStaffControls(mode) {
    var botMode = mode === 'bot';
    quickAccess.hidden = !botMode;
    newChatButton.hidden = false;
    handoffButton.hidden = !botMode;
    Array.prototype.forEach.call(document.querySelectorAll('.chip[data-value="handoff"]'), function (button) { button.hidden = mode !== 'bot'; });
  }
  function updateStaffUi(mode, agent) {
    if (mode !== 'bot') clearAssistantResume();
    staffMode = mode; staffAgent = mode === 'bot' ? '' : (agent || staffAgent);
    app.dataset.staffMode = mode;
    if (mode === 'bot') { headerName.textContent = 'نور'; headerStatus.textContent = 'جاهزين نساعدك'; avatar.dataset.mood = 'idle'; }
    else { headerName.textContent = 'فريق مكتب الأمين'; headerStatus.textContent = mode === 'joined' ? ((staffAgent || 'فريقنا') + ' معاك') : 'جاري توصيلك بفريقنا'; avatar.dataset.mood = mode === 'joined' ? 'happy' : 'think'; }
    syncStaffControls(mode);
    if (mode === 'bot') stopWaiting();
    composer.querySelector('input').placeholder = mode === 'bot' ? 'اكتب طلبك هنا' : 'اكتب رسالتك هنا';
  }
  function ensureStaffStatus(text, kind) {
    if (!staffStatusLine || !staffStatusLine.parentNode) {
      staffStatusLine = node('div', 'staff-status-line'); staffStatusLine.setAttribute('role', 'status'); log.appendChild(staffStatusLine);
    }
    staffStatusLine.className = 'staff-status-line ' + (kind || 'waiting'); staffStatusLine.textContent = text; scrollLog();
  }
  function endStaffMode(message) {
    clearTimeout(staffConversationTimer); clearTimeout(staffHandoffTimer);
    activeHandoffId = ''; handoffActive = false; staffLastActivityAt = 0; clearStoredHandoff(); updateStaffUi('bot', '');
    if (staffStatusLine) { staffStatusLine.remove(); staffStatusLine = null; }
    if (message) addBot({ text: message, emoji: '👋' });
  }
  function resetClientConversation(showGreetingNow) {
    clearAssistantResume();
    conversationEpoch += 1;
    clearTimeout(staffConversationTimer); clearTimeout(staffHandoffTimer); clearTimeout(botTimer); clearTimeout(nudgeTimer);
    clearInterval(statusTimer);
    if (activeCalendarClose) activeCalendarClose(false);
    searchPending = false; searchToken += 1; nudgeShown = false; returnToSummary = false;
    clearAirportPicker(); retireResults();
    activeHandoffId = ''; handoffActive = false; staffLastActivityAt = 0; staffAgent = '';
    staffSeen = Object.create(null); staffLocalEchoes = Object.create(null); drawnItems = [];
    botSeen = Object.create(null); botEchoes = Object.create(null); botBaseline = null; botQueue = Promise.resolve();
    state = freshState(); currentStep = 'greeting'; summaryCard = null;
    log.textContent = ''; staffStatusLine = null;
    clearStoredHandoff();
    try { sessionStorage.removeItem('chatlab_summary_seed'); } catch (ignore) {}
    summarySeed = sessionSeed();
    if (typeof transport.startNewConversation === 'function') transport.startNewConversation();
    updateStaffUi('bot', '');
    if (showGreetingNow) { showGreeting(true); resetSilence(); }
  }
  // The assistant path already showed this reply; polling must not show it a second time (Codex review 12-13).
  function botTextShown(text) {
    var want = String(text || '').replace(/\s+/g, ' ').trim();
    return Array.prototype.some.call(log.querySelectorAll('.msg.bot > .bubble'), function (b) { return String(b.innerText || '').replace(/\s+/g, ' ').trim() === want; });
  }
  function conversationKey(item) { return String(item.id || item.channel_message_id || [item.direction, item.sender_type, item.created_at, item.text].join('|')); }
  function renderStaffConversation(items) {
    var changed = false;
    (items || []).forEach(function (item) {
      var key = conversationKey(item); if (staffSeen[key] || !item.text) return; staffSeen[key] = true;
      changed = true;
      staffLastActivityAt = Math.max(staffLastActivityAt, Date.parse(item.created_at || item.createdAt || '') || Date.now());
      var sender = String(item.sender_type || '').toLowerCase();
      if (item.direction === 'inbound' || sender === 'customer' || sender === 'user') {
        var pending = staffLocalEchoes[item.text] || 0;
        if (pending) { staffLocalEchoes[item.text] = pending - 1; return; }
        addMe(String(item.text));
      } else if (sender === 'system' && item.source === 'staff_handoff') { if (!botTextShown(String(item.text))) addBot({ text: String(item.text) }); rememberDrawn(item);
      } else if (sender === 'staff' || sender === 'admin') { stopWaiting(); addStaff(String(item.text), staffAgent || 'فريق مكتب الأمين'); rememberDrawn(item); }
    });
    if (changed && staffMode !== 'bot') storeHandoff();
  }
  function refreshStaffConversation(reschedule) {
    if (staffMode === 'bot' || typeof transport.getConversation !== 'function') return Promise.resolve();
    var epoch = conversationEpoch;
    return transport.getConversation().then(function (conversation) {
      if (epoch !== conversationEpoch || staffMode === 'bot') return;
      var data = Array.isArray(conversation) ? { messages: conversation, staffMode: null } : conversation;
      if (data.staffMode === true && staffMode === 'bot') {
        handoffActive = true;
        var joined = (data.messages || []).some(function (item) { return ['staff', 'admin'].indexOf(String(item.sender_type || '').toLowerCase()) >= 0; });
        updateStaffUi(joined ? 'joined' : 'queued', joined ? 'فريقنا' : '');
        ensureStaffStatus(joined ? 'فريق مكتب الأمين معاك في المحادثة' : 'طلبك وصل — مستنيين حد من فريقنا ينضم، وتقدر تكتب هنا', joined ? 'joined' : 'waiting');
      }
      renderStaffConversation(data.messages || []);
      if (data.staffMode === false) resetClientConversation(true);
    }).catch(function () {}).then(function () {
      if (reschedule && staffMode !== 'bot') staffConversationTimer = setTimeout(function () { refreshStaffConversation(true); }, document.hidden ? 8000 : 3000);
    });
  }
  function sendToStaff(text, existingBubble) {
    var bubble = existingBubble || addMe(text); bubble.classList.add('staff-customer'); bubble.classList.remove('send-failed');
    var retry = bubble.querySelector('.retry-send'); if (retry) retry.remove();
    staffLocalEchoes[text] = (staffLocalEchoes[text] || 0) + 1;
    staffLastActivityAt = Date.now(); storeHandoff();
    return transport.sendStaffMessage(text).then(function (data) {
      if (data && data.staff_mode === false) {
        resetClientConversation(true);
        return;
      }
      return refreshStaffConversation(false).then(function () { return true; });
    }).catch(function () {
      staffLocalEchoes[text] = Math.max(0, (staffLocalEchoes[text] || 1) - 1); bubble.classList.add('send-failed');
      var button = makeButton('إعادة المحاولة', 'retry-send', function () { button.disabled = true; sendToStaff(text, bubble); });
      bubble.querySelector('.bubble').appendChild(button); scrollLog();
      return false;
    });
  }
  function monitorHandoff(id) {
    clearTimeout(staffHandoffTimer);
    if (!id || staffMode === 'bot') return;
    transport.pollHandoff(id).then(function (result) {
      if (id !== activeHandoffId || staffMode === 'bot') return;
      if (result.state === 'failed') { endStaffMode('ماقدرناش نوصلّك بفريقنا دلوقتي. تقدر تجرّب تاني.'); return; }
      if (result.state === 'ended') { resetClientConversation(true); return; }
      if (result.state === 'joined') {
        var name = result.agent && result.agent.displayName || 'فريقنا';
        if (staffMode !== 'joined') { Events.track('handoff_joined', { sec: Math.floor((result.elapsedMs || 0) / 1000) }); staffLastActivityAt = Date.now(); }
        updateStaffUi('joined', name); ensureStaffStatus(name + ' انضم للمحادثة', 'joined'); storeHandoff();
      } else { updateStaffUi('queued'); ensureStaffStatus('طلبك وصل — مستنيين حد من فريقنا ينضم، وتقدر تكتب هنا', 'waiting'); storeHandoff(); if (result.notice === 'missed') waitingOverdue(); }
      refreshStaffConversation(false);
      staffHandoffTimer = setTimeout(function () { monitorHandoff(id); }, result.state === 'joined' ? 5000 : 1500);
    }).catch(function () { staffHandoffTimer = setTimeout(function () { monitorHandoff(id); }, 4000); });
  }
  function restoreHandoff() {
    if (typeof transport.getConversation !== 'function') return Promise.resolve(false);
    var saved = readStoredHandoff();
    return transport.getConversation().then(function (conversation) {
      var data = Array.isArray(conversation) ? { messages: conversation, staffMode: null } : conversation;
      var decision = ChatSession.restoreDecision({ now: Date.now(), staffMode: data.staffMode, messages: data.messages, saved: saved, lastActivityAt: data.lastActivityAt });
      if (!decision.restore) {
        var wasStaffThread = (data.messages || []).some(function (item) { return ['staff', 'admin'].indexOf(String(item.sender_type || '').toLowerCase()) >= 0; });
        if (saved || data.staffMode === true || (data.staffMode === false && wasStaffThread)) resetClientConversation(false);
        else clearStoredHandoff();
        return false;
      }
      staffLastActivityAt = decision.lastActivityAt;
      handoffActive = true;
      activeHandoffId = saved && saved.id ? String(saved.id) : '';
      var joined = (saved && saved.mode === 'joined') || (data.messages || []).some(function (item) { return ['staff', 'admin'].indexOf(String(item.sender_type || '').toLowerCase()) >= 0; });
      updateStaffUi(joined ? 'joined' : 'queued', joined ? 'فريقنا' : '');
      ensureStaffStatus(joined ? 'فريق مكتب الأمين معاك في المحادثة' : 'طلبك وصل — مستنيين حد من فريقنا ينضم، وتقدر تكتب هنا', joined ? 'joined' : 'waiting');
      var replied = (data.messages || []).some(function (item) { return ['staff', 'admin'].indexOf(String(item.sender_type || '').toLowerCase()) >= 0; });
      if (!replied) startWaiting(saved && saved.waitSince, saved && saved.phoneSaved);
      renderStaffConversation(data.messages || []);
      staffConversationTimer = setTimeout(function () { refreshStaffConversation(true); }, 3000);
      if (activeHandoffId) monitorHandoff(activeHandoffId);
      return true;
    }).catch(function () { if (saved) resetClientConversation(false); return false; });
  }

  // One thread: the handoff itself is only a compact status line.  All customer
  // and staff messages continue in the main log and through the bottom composer.
  function runHandoff(payload, said) {
    if (handoffActive) return;
    payload = Object.assign({}, payload, { transcript: window.ChatVisibleTranscript(log) });
    handoffActive = true; staffLastActivityAt = Date.now(); searchPending = false; clearTimeout(nudgeTimer); nudgeShown = true;
    leaveResultsForStaff();
    Events.track('handoff_open', { service: state.service || 'none' }); if (said) addBot(said);
    updateStaffUi('queued'); ensureStaffStatus('جاري إرسال طلبك لفريقنا…', 'waiting');
    clearTimeout(botTimer); dropLineOptions();
    var seenBefore = readConversation().then(function (c) { markSeen(c.messages); }).catch(function () {});
    withTyping(seenBefore.then(function () { return transport.requestHandoff(payload); })).then(function (result) {
      activeHandoffId = result.id; ensureStaffStatus('طلبك وصل — مستنيين حد من فريقنا ينضم، وتقدر تكتب هنا', 'waiting'); startWaiting(); storeHandoff();
      refreshStaffConversation(true); monitorHandoff(activeHandoffId);
    }).catch(function () {
      handoffActive = false; updateStaffUi('bot'); ensureStaffStatus('تعذّر توصيل الطلب. اضغط للمحاولة مرة ثانية.', 'failed');
      var retry = makeButton('جرّب تاني', 'retry-inline', function () { staffStatusLine.remove(); staffStatusLine = null; runHandoff(payload, null); }); staffStatusLine.appendChild(retry);
    });
  }

  function handleFreeText(text, options) {
    resetSilence();
    addMe(text);
    var typed = Logic.commandText(text);
    if (activeResults && currentStep === 'results') { var run = activeResults.command(text); if (run) { run(); return; } }
    if (activeResults && currentStep === 'results' && Logic.asksBest(text)) { var best = activeResults.best(); if (best) { addBot({ text: best.text }); return; } }
    if (typed === '#') { openHandoff(); return; }
    if (typed === '00') { clearAssistantResume(); if (currentStep === 'bot') deliver('00').catch(function () {}); retireResults(); dropLineOptions(); state = freshState(); clearAnswers(); showGreeting(false); return; }
    if ((options && options.forceAssistant) || /[?؟]/.test(text)) { dropLineOptions(); botSay(text, null); return; }
    if (currentStep === 'bot') { dropLineOptions(); botSay(text, null); return; }
    if (currentStep === 'greeting' && /^\d{1,2}$/.test(typed)) {
      var row = menuRows.find(function (r) { return r.num === typed; });
      if (row && typed === '1') { state = freshState(); state.service = 'flight'; showStep('tripType'); return; }
      if (row) { enterAssistant(); botQueue = botQueue.then(function () { return ensureBaseline().then(function () { return sendAssistant(typed); }); }).catch(function () { assistantFailed(typed); }); return; }
    }
    if (currentStep === 'greeting' && Logic.needsAssistant(text)) { dropLineOptions(); botSay(text, null); return; }
    var parsed = Logic.parseFreeText(text, new Date(), currentStep);
    var recognized = parsed.recognized.length > 0;
    var route = Logic.typedTextRoute({ recognized: recognized, tiny: Logic.isTinyText(text), step: currentStep, staff: false });   // staff-mode text never reaches here (composer routes it to sendToStaff)
    Events.track('free_text', { result: recognized ? 'parsed' : 'unparsed', count: 1 });
    if (currentStep === 'summary' && summaryCard && summaryCard.parentNode) {
      var edit = Logic.editIntent(text);
      if (edit) { Events.track('free_text', { result: 'edit_intent', count: 1 }); returnToSummary = true; showStep(edit); return; }
      if (route === 'tiny') { summaryNoMatch(text); return; }
    }
    if (route === 'assistant') {
      var hint = Logic.stepTypedHint(currentStep, text);
      var airportBox = hint === 'airport' ? Array.prototype.find.call(dock.querySelectorAll('.search-box input'), function (el) { return el.offsetParent; }) : null;
      if (airportBox) { airportBox.value = text; airportBox.dispatchEvent(new Event('input')); airportBox.focus(); return; }   // show the matching airports
      if (hint === 'date') { addBot({ text: 'اختار اليوم من النتيجة اللي قدامك', emoji: '📅' }); showStep(currentStep, false); return; }
      botSay(text, null); return;
    }
    if (route === 'tiny') {
      addBot(COPY.say('tiny'));
      showStep(currentStep === 'greeting' ? 'tripType' : currentStep, false);
      return;
    }
    parsed.recognized.forEach(function (field) {
      if (field !== 'service') state[field] = parsed[field];
    });
    if (parsed.service) state.service = parsed.service;
    if (currentStep === 'summary' && state.service === 'flight') { returnToSummary = false; showSummary(); return; }
    if (parsed.service && parsed.service !== 'flight' && parsed.service !== 'handoff') { enterAssistant(); botSay(text, null); return; }
    addBot(COPY.say('understood'));
    if (parsed.service === 'handoff') { openHandoff(); return; }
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
      { label: 'كلّم فريقنا', value: 'staff', emoji: '👤' }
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
      if (staffMode !== 'bot') return;
      if (searchPending || typingCount) { nudgeTimer = setTimeout(check, 1000); return; }
      // a customer reading the summary / waiting for results is not "silent": never nudge there, and never stack on a fresh bot message
      if (['summary', 'search', 'results', 'bot'].indexOf(currentStep) >= 0) return;
      var lastEl = log.lastElementChild;
      if (lastEl && lastEl.classList.contains('msg') && lastEl.classList.contains('bot') && Date.now() - lastBotAt < 8000) { nudgeTimer = setTimeout(check, 4000); return; }
      nudgeShown = true;
      Events.track('nudge_shown', { step: currentStep });
      addBot(COPY.say('nudge', { step: STEP_WORDS[currentStep] || 'اللي كنا فيه' }));
      currentNudgeChoices();
    }, nudgeMs);
  }

  function appendServiceChips(target) {
    var options = menuRows.filter(function (row) { return row.num !== '#'; }).map(function (row) { return { label: row.num + '- ' + row.label, value: serviceValue(row), emoji: SERVICE_EMOJI[row.num] || '👌', serviceNumber: row.num, serviceLabel: row.label }; });
    options.push({ label: '#- 👤 التواصل مع فريقنا', value: 'handoff', emoji: '👤', serviceNumber: '#', serviceLabel: 'التواصل مع فريقنا' });
    var group = chips(options, function (option) { serviceTap(option.value, option.label.replace(/^[#\d]+-\s*/, '')); });
    group.classList.add('service-grid');
    Array.prototype.forEach.call(group.children, function (card, index) {
      var option = options[index], key = option.serviceNumber === '#' ? 'staff' : option.serviceNumber;
      var copy = node('span', 'service-copy'), label = option.serviceLabel.replace(/^[^A-Za-z0-9\u0600-\u06ff]+/, '');
      card.textContent = '';
      card.classList.add('service-card', 'service-card-' + key);
      card.dataset.serviceNumber = option.serviceNumber;
      card.setAttribute('aria-label', option.label);
      copy.appendChild(node('bdi', 'service-number', option.serviceNumber));
      copy.appendChild(node('span', 'service-label', label));
      card.appendChild(serviceArt(key));
      card.appendChild(copy);
    });
    target.appendChild(group);
    animateServiceGrid(group);
  }

  function showGreeting(first) {
    clearAssistantResume();
    currentStep = 'greeting';
    if (first !== false) addBot(COPY.say('greet'));
    addBot(COPY.say('greetAsk'));
    appendServiceChips(log);
    scrollLog();
  }

  function buildDock() {
    [
      { label: '✈️ طيران', value: 'flight', emoji: '✈️' }, { label: '🕋 عمرة', value: 'umrah', emoji: '🕋' },
      { label: '🛂 تأشيرات', value: 'visa', emoji: '🛂' }, { label: '☰ كل الخدمات', value: 'menu', emoji: '✨' }, { label: '👤 كلّم فريقنا', value: 'handoff', emoji: '👤' }
    ].forEach(function (option) { dockChips.appendChild(makeChip(option, function () { serviceTap(option.value, option.label); })); });
  }

  app.addEventListener('click', function (event) {
    var chip = event.target.closest('button.chip, button.rx-option[data-emoji]:not([data-emoji=""])');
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
    if (staffMode !== 'bot') sendToStaff(text);
    else handleFreeText(text);
  });
  // 2026-12-22 microphone: the recording becomes text on the server; the text then follows the typed-text path unchanged.
  if (window.ChatVoice) window.ChatVoice.init({
    composer: composer, apiBase: (window.CHAT_CONFIG && window.CHAT_CONFIG.apiBase) || '', visitorId: function () { return transport.visitorId; },
    busy: function () { return false; },
    onNotice: function (text) { addBot({ text: text, emoji: '🎤' }); },
    onText: function (text, confirm) {
      var go = function (t) { if (staffMode !== 'bot') sendToStaff(t); else handleFreeText(t); };
      if (!confirm || staffMode !== 'bot') { go(text); return; }
      addMe(text);
      addBot({ text: confirm.text, emoji: '🎤' });
      var fixed = confirm.options && confirm.options[0] ? text.split(confirm.token).join(confirm.options[0]) : text;
      var g = chips([{ label: 'أيوه، ' + (confirm.options[0] || ''), value: 'y' }, { label: 'مدينة تانية', value: 'n' }], function (o) {
        if (o.value === 'y') go(fixed); else { addBot({ text: 'تمام، اكتبلي اسم المدينة أو المطار اللي تقصده 🙏', emoji: '✍️' }); composer.querySelector('input').focus(); }
      });
      log.appendChild(g); scrollLog();
    }
  });
  handoffButton.addEventListener('click', openHandoff);
  newChatButton.addEventListener('click', function () {
    if (!window.confirm('تبدأ محادثة جديدة؟ المحادثة الحالية هتفضل محفوظة لفريق المكتب.')) return;
    resetClientConversation(true);
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && staffMode !== 'bot') { refreshStaffConversation(false); if (activeHandoffId) monitorHandoff(activeHandoffId); }
  });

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

  /* ---- inside the main site: close/back belongs to the page; service links arrive as messages ---- */
  var embedded = query.get('embed') === '1' && window.parent !== window;
  var shownToVisitor = true, lastExternal = { key: '', at: 0 };
  function tellSite(type) { if (embedded) window.parent.postMessage({ type: type }, location.origin); }
  function notifyHidden() { if (!shownToVisitor) tellSite('alameen-chat-unread'); }
  if (embedded) { document.body.classList.add('embedded'); app.classList.add('embedded'); }
  var closeButton = document.querySelector('.close-btn');
  if (closeButton) closeButton.addEventListener('click', function () { if (embedded) tellSite('alameen-chat-close'); else location.href = '../'; });
  function openFromSite(token, match) {
    token = String(token || '');
    if (!token || token === '00') return;
    if (Date.now() - lastExternal.at < 1500 && lastExternal.key === token + match) return;
    lastExternal = { key: token + match, at: Date.now() };
    if (token === '#') { if (staffMode === 'bot') { addMe('👤 التواصل مع فريقنا ✓'); openHandoff(); } return; }
    // The explicit legacy number is authoritative; labels can overlap between rows.
    var row = menuRows.find(function (r) { return r.num === token; });
    var number = row ? row.num : token, label = row ? row.label : (match || token);
    if (number === '1') { if (!(state.service === 'flight' && currentStep !== 'greeting')) serviceTap('flight', '✈️ طيران'); return; }
    selectService(number, label);
  }

  buildDock();
  syncStaffControls(staffMode);
  Events.track('open', { mode: transport.mode });
  var ready = new Promise(function (resolve) {
    var done = false; function finish() { if (!done) { done = true; resolve(); } }
    transport.botMenu().then(function (text) { var rows = Logic.parseMenu(text); if (rows.length) menuRows = rows; }).catch(function () {}).then(finish);
    setTimeout(finish, 2500);
  }).then(restoreHandoff).then(function (restored) {
    if (!restored) showGreeting(true);
    resetSilence();
  });
  window.addEventListener('message', function (event) {
    if (!embedded || event.source !== window.parent || event.origin !== location.origin || !event.data) return;
    if (event.data.type === 'alameen-chat-visibility') { shownToVisitor = event.data.visible === true; noteSeen(); }
    if (event.data.type === 'alameen-chat-open') ready.then(function () { openFromSite(event.data.token, String(event.data.match || '')); });
  });
  tellSite('alameen-chat-ready');
})();
