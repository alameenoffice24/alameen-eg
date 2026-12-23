/* Flight results: compact cards in the original information order (airline + code, date, route, stops, times, baggage, price)
   followed by the original refine menu. Every system string is shown exactly as returned; nothing is recomputed. */
(function (root) {
  'use strict';
  var PAGE = 5, AIRLINES_PER_PAGE = 8;
  var BUCKET_EMOJI = ['🌙', '🌌', '🌅', '🌤️', '☀️', '🌇', '🌆', '🌃', '🌙'];
  var FOOT_EMOJI = { '0': '↩️', '8': '⬅️', '9': '✕', '00': '🏠', '#': '👤' };

  function node(tag, className, text) { var el = document.createElement(tag); if (className) el.className = className; if (text != null) el.textContent = text; return el; }
  /* Same text, but a date keeps its year-month-day order inside an Arabic line. */
  function dated(tag, className, text) {
    var el = node(tag, className);
    String(text).split(/(\d{4}-\d{2}-\d{2})/).forEach(function (part, i) { if (!part) return; if (i % 2) { var d = node('bdi', '', part); d.dir = 'ltr'; el.appendChild(d); } else el.appendChild(document.createTextNode(part)); });
    return el;
  }
  function button(className, handler) { var b = node('button', className); b.type = 'button'; b.addEventListener('click', handler); return b; }

  function place(parent, value, side) {
    var box = node('div', 'fl-end ' + side), time = node('div', 'fl-time');
    var t = /^(\d{1,2}:\d{2})\s+(.+)$/.exec(value.time || '');
    if (t) { time.appendChild(node('bdi', 'fl-clock', t[1])); time.appendChild(document.createTextNode(' ')); time.appendChild(node('small', '', t[2])); }
    else time.appendChild(node('bdi', 'fl-clock', value.time || ''));
    box.appendChild(time);
    if (value.code) box.appendChild(node('bdi', 'fl-airport', value.code));
    if (value.extra) box.appendChild(node('div', 'fl-nextday', value.extra));
    parent.appendChild(box);
  }

  function duration(mins) { if (!(mins > 0)) return ''; var h = Math.floor(mins / 60), m = mins % 60; return (h ? h + 'س' : '') + (h && m ? ' ' : '') + (m ? m + 'د' : ''); }

  function routeEnds(leg) {
    var ends = String(leg.route || '').split('←').map(function (s) { return s.trim(); });
    return ends.length === 2 ? ends : ['', ''];
  }

  function codeFromPlace(value) {
    var match = /(?:^|\s)([A-Z]{3})(?:\s|$)/.exec(String(value || ''));
    return match ? match[1] : '';
  }

  function legCodes(state, index, leg) {
    var route = null;
    if (state && state.tripType === 'multicity' && state.legs) route = state.legs[index];
    else if (state && state.tripType === 'roundtrip' && index === 1) route = { from: state.to, to: state.from };
    else if (state) route = { from: state.from, to: state.to };
    var ends = routeEnds(leg);
    return { from: route && route.from || codeFromPlace(ends[0]), to: route && route.to || codeFromPlace(ends[1]) };
  }

  function legBlock(leg, index, total, state) {
    var wrap = node('div', 'fl-leg');
    wrap.dataset.legIndex = String(index);
    var fallback = total > 1 ? (state && state.tripType === 'roundtrip' ? (index ? 'العودة' : 'الذهاب') : 'الرحلة ' + (index + 1)) : '';
    var tag = [leg.label || fallback, root.Logic.dayLabel(leg.date) || leg.date].filter(Boolean).join(' · ');
    if (tag) wrap.appendChild(dated('div', 'fl-date', tag));
    var ends = String(leg.route || '').split('←').map(function (s) { return s.trim(); });
    if (ends.length !== 2) { if (leg.route) wrap.appendChild(node('div', 'fl-route-line', '📍 ' + leg.route)); ends = ['', '']; }
    var codes = legCodes(state, index, leg);
    var row = node('div', 'fl-row');                      // RTL: departure on the right, arrival on the left
    place(row, { time: leg.depart, code: codes.from }, 'from');
    var mid = node('div', 'fl-mid');
    var direct = typeof leg.isDirect === 'boolean' ? leg.isDirect : String(leg.stops || '').trim() === 'مباشر';
    if (leg.durationMin) mid.appendChild(node('span', 'fl-duration', duration(leg.durationMin)));
    var line = node('span', 'fl-line' + (direct ? '' : ' stop')); line.setAttribute('aria-hidden', 'true'); mid.appendChild(line);
    mid.appendChild(node('span', 'fl-stops' + (direct ? '' : ' stop'), direct ? 'مباشر' : 'ترانزيت'));
    row.appendChild(mid);
    place(row, { time: leg.arrive, code: codes.to, extra: leg.nextDay }, 'to');
    wrap.appendChild(row);
    var stops = String(leg.stops || '').trim();
    if (stops && stops !== 'مباشر' && stops !== 'ترانزيت') wrap.appendChild(node('div', 'fl-transit', leg.stops));
    return wrap;
  }

  function routeDetail(leg, index, state) {
    var ends = routeEnds(leg), codes = legCodes(state, index, leg);
    var label = leg.label || 'الرحلة ' + (index + 1);
    var text = label + ': ' + (codes.from || ends[0]) + ' ← ' + (codes.to || ends[1]);
    if (leg.stops) text += ' · ' + leg.stops;
    return node('div', 'fc-route-detail', text);
  }

  // Only for a backend that does not send the airline code yet: read the English name the system already shows.
  var NAME_CODES = [['flynas', 'XY'], ['flyadeal', 'F3'], ['Saudia', 'SV'], ['EgyptAir', 'MS'], ['Nile Air', 'NP'], ['Nesma', 'NE'], ['Air Cairo', 'SM'], ['Emirates', 'EK'], ['Qatar', 'QR'], ['flydubai', 'FZ'], ['Air Arabia', 'G9'], ['العربية للطيران', 'G9'], ['Jazeera', 'J9'], ['Kuwait Airways', 'KU'], ['Gulf Air', 'GF'], ['Oman Air', 'WY'], ['Royal Jordanian', 'RJ'], ['Middle East', 'ME'], ['Turkish', 'TK'], ['Pegasus', 'PC'], ['Etihad', 'EY'], ['Riyadh Air', 'RX']];
  function logoCode(code, name) {
    if (code) return code;
    var hit = NAME_CODES.find(function (n) { return String(name || '').indexOf(n[0]) >= 0; });
    return hit ? hit[1] : '';
  }
  function logo(code, name) {
    var box = node('span', 'al-logo'); box.setAttribute('aria-hidden', 'true');
    var c = logoCode(code, name);
    function fallback() { box.textContent = '✈️'; box.classList.add('none'); }
    if (c && (' ' + (root.AIRLINE_LOGOS || '') + ' ').indexOf(' ' + c + ' ') >= 0) {
      var img = node('img'); img.alt = ''; img.width = 34; img.height = 34; img.decoding = 'async'; img.loading = 'lazy';
      img.addEventListener('error', fallback); img.src = 'airline-logos/' + c + '.png?v=20261208t'; box.appendChild(img);
    } else fallback();
    return box;
  }

  function card(flight, pick, state) {
    var el = node('article', 'flight-card'); el.dataset.code = flight.flightNo;
    var head = node('div', 'fc-head');
    head.appendChild(logo(flight.airlineCode, flight.airline));
    var name = String(flight.airline || '');
    if (/[\u0600-\u06ff]/.test(name)) name = name.replace(/\s*\([A-Za-z][^()]*\)\s*$/, '').trim();
    var airline = node('strong', 'fc-airline'), airlineName = node('bdi', '', name);
    if (!/[\u0600-\u06ff]/.test(name)) airlineName.dir = 'ltr';
    airline.appendChild(airlineName); head.appendChild(airline);
    if (flight.flightNo) { var code = node('bdi', 'fc-code', flight.flightNo); code.dir = 'ltr'; el.appendChild(code); }
    if (flight.priceText) { var price = node('div', 'fc-price'); price.appendChild(node('span', 'fc-money', '💰')); price.appendChild(node('bdi', '', flight.priceText)); head.appendChild(price); }
    el.appendChild(head);
    var legs = flight.legs || [];
    el.dataset.legCount = String(legs.length);
    legs.forEach(function (leg, index) { el.appendChild(legBlock(leg, index, legs.length, state)); });
    var baggage = flight.baggageText || legs[0] && legs[0].baggageText;
    if (baggage) el.appendChild(node('div', 'fc-bags fc-card-bags', baggage));
    var hasDetails = legs.length || flight.fareOptionsText || (flight.warnings || []).length;
    if (hasDetails) {
      var details = node('details', 'fc-details');
      details.appendChild(node('summary', 'fc-meta', 'تفاصيل الرحلة'));
      legs.forEach(function (leg, index) { details.appendChild(routeDetail(leg, index, state)); });
      if (flight.fareOptionsText) details.appendChild(node('div', 'fc-bags fc-fares', flight.fareOptionsText));
      (flight.warnings || []).forEach(function (w) { details.appendChild(node('div', 'fc-note', w)); });
      el.appendChild(details);
    }
    var foot = node('div', 'fc-foot');
    var choose = button('btn-primary pick', function () { pick(flight, el); }); choose.textContent = 'اختار الرحلة'; foot.appendChild(choose);
    el.appendChild(foot);
    return el;
  }

  /* opts: {state, results (client flight objects), pick(flight, card), menu(), staff(), scrollTo(el)} */
  function create(opts) {
    var Logic = root.Logic, results = opts.results, state = opts.state;
    var month = Logic.legMonth(results[0] && results[0].legs && results[0].legs[0]);
    var trip = state.tripType;
    // Owner 2026-12-20: filters live in a bar BELOW the result cards, with an intro line right above
    // it, so a customer scrolling past the cards notices there are filters waiting there.
    var view = { filters: Logic.emptyFilters(), sort: 'recommended', shown: Logic.firstPage(results), panel: 'closed', airlinePage: 0, leg: 0, combined: false, back: null };
    var section = node('section', 'result-experience');
    var head = node('div', 'rx-head'), note = node('div', 'rx-note'), quick = node('div', 'rx-quickbar'), list = node('div', 'results'), more = button('rx-more', function () { view.shown += PAGE; renderList(); });
    var count = node('div', 'result-count'), menu = node('div', 'rx-menu rx-drawer'), anchor = node('div', 'rx-anchor'), foot = node('div', 'rx-foot rx-bottom');
    var filterLabel = node('div', 'rx-filter-label', '🔍 تقدر تفلتر النتايج حسب احتياجك:'), filterAnchor = node('div', 'rx-anchor');
    menu.hidden = true;
    [head, anchor, count, note, list, more, filterLabel, filterAnchor, quick, menu, foot].forEach(function (el) { section.appendChild(el); });
    count.setAttribute('role', 'status');

    function dirty() { return Logic.filtersActive(view.filters) || view.sort !== 'recommended'; }
    function renderHead() {
      head.textContent = '';
      var h = Logic.resultsHeading(state, results);
      head.appendChild(node('strong', 'rx-title', Logic.filtersActive(view.filters) ? Logic.filteredHeading(view.filters, results, month) : h.title));
      h.lines.forEach(function (l) { head.appendChild(dated('div', 'rx-line', l)); });
      if (!dirty()) head.appendChild(node('div', 'rx-line rx-count', h.count));
    }
    function renderList() {
      var out = Logic.viewResults(results, view);
      list.textContent = '';
      out.list.slice(0, view.shown).forEach(function (f) { list.appendChild(card(f, opts.pick, state)); });
      note.textContent = out.note || ''; note.hidden = !out.note;
      var seen = Math.min(view.shown, out.list.length), left = out.list.length - seen;
      var tags = activeTags().map(function (t) { return t.text; });
      count.textContent = out.list.length ? Logic.flightCount(out.list.length) + (tags.length ? ' · ' + tags.join(' · ') : '') + (left > 0 ? ' — ظاهر ' + seen : '') : 'ما لقيناش رحلات بالفلتر ده.';
      more.hidden = left <= 0; more.textContent = '➕ عرض ' + Math.min(PAGE, left) + ' كمان (باقي ' + left + ')';
    }
    function timingActive() { var f = view.filters; return !!(f.outbound || f.ret || Object.keys(f.legs).length); }
    function timingPanel() { return trip === 'roundtrip' ? 'timing' : trip === 'multicity' ? 'legs' : 'out'; }
    function activeTags() {
      var f = view.filters, tags = [];
      if (f.airlines.length) tags.push({ text: Logic.airlineList(results).filter(function (a) { return f.airlines.indexOf(a.key) >= 0; }).map(function (a) { return a.name; }).join(' + ') });
      if (f.stops) tags.push({ text: Logic.stopsFilterLabel(f.stops).replace(/^🟢 |^🔵 /, '') });
      if (f.baggage) tags.push({ text: '🧳 ' + Logic.baggageFilterLabel(f.baggage) });
      if (f.outbound) tags.push({ text: (trip === 'roundtrip' ? 'الذهاب ' : '') + Logic.bucketLabel(f.outbound, month) });
      if (f.ret) tags.push({ text: 'العودة ' + Logic.bucketLabel(f.ret, month) });
      Object.keys(f.legs).forEach(function (i) { tags.push({ text: 'الرحلة ' + (Number(i) + 1) + ' ' + Logic.bucketLabel(f.legs[i], month) }); });
      if (f.maxPrice) tags.push({ text: 'أقل من ' + f.maxPrice });
      if (f.airportFrom || f.airportTo || f.airportTransit) tags.push({ text: [f.airportFrom, f.airportTo, f.airportTransit].filter(Boolean).join('/') });
      if (view.sort === 'price') tags.push({ text: 'الأرخص الأول' });
      if (view.sort === 'depart') tags.push({ text: 'الأبكر إقلاعًا' });
      if (view.sort === 'arrive') tags.push({ text: 'الأبكر وصولًا' });
      if (view.sort === 'duration') tags.push({ text: 'الأقصر مدة' });
      return tags;
    }
    function renderQuickbar() {
      quick.textContent = '';
      var f = view.filters, chipsDef = [];
      if (Logic.airlineList(results).length > 1) chipsDef.push({ k: 'airline', label: '✈️ الشركة', on: f.airlines.length > 0,
        tap: function () { view.airlinePage = 0; toggle('airline'); }, clear: function () { f.airlines = []; } });
      chipsDef.push({ k: 'timing', label: '🕒 التوقيت', on: timingActive(),
        tap: function () { view.combined = false; toggle(timingPanel()); }, clear: function () { f.outbound = null; f.ret = null; f.legs = {}; } });
      if (Logic.hasMixedStops(results)) chipsDef.push({ k: 'stops', label: '🟢 مباشر/ترانزيت', on: !!f.stops,
        tap: function () { toggle('stops'); }, clear: function () { f.stops = null; } });
      if (Logic.hasFilterableBaggage(results)) chipsDef.push({ k: 'bag', label: '🧳 الأمتعة', on: !!f.baggage,
        tap: function () { toggle('bag'); }, clear: function () { f.baggage = null; f.baggageDirection = 'all'; } });
      if (Logic.hasFilterablePrice(results)) chipsDef.push({ k: 'maxprice', label: '💰 حد السعر', on: !!f.maxPrice,
        tap: function () { toggle('maxprice'); }, clear: function () { f.maxPrice = null; } });
      if (Logic.hasFilterableAirports(results, f.airportDirection)) chipsDef.push({ k: 'airport', label: '📍 المطار', on: !!(f.airportFrom || f.airportTo || f.airportTransit),
        tap: function () { toggle('airport'); }, clear: function () { f.airportFrom = null; f.airportTo = null; f.airportTransit = null; f.airportDirection = 'all'; } });
      chipsDef.push({ k: 'price', label: '💰 الأرخص', on: view.sort === 'price', tap: function () { view.sort = 'price'; changed(); }, clear: function () { view.sort = 'recommended'; } });
      chipsDef.push({ k: 'depart', label: '⏰ الأبكر إقلاعًا', on: view.sort === 'depart', tap: function () { view.sort = 'depart'; changed(); }, clear: function () { view.sort = 'recommended'; } });
      chipsDef.push({ k: 'arrive', label: '🛬 الأبكر وصولًا', on: view.sort === 'arrive', tap: function () { view.sort = 'arrive'; changed(); }, clear: function () { view.sort = 'recommended'; } });
      if (Logic.hasFilterableDuration(results)) chipsDef.push({ k: 'duration', label: '⏱️ الأقصر مدة', on: view.sort === 'duration', tap: function () { view.sort = 'duration'; changed(); }, clear: function () { view.sort = 'recommended'; } });
      chipsDef.forEach(function (c) {
        var open = view.panel !== 'closed' && ((c.k === 'airline' && view.panel === 'airline') || (c.k === 'timing' && ['timing', 'legs', 'leg', 'out', 'ret'].indexOf(view.panel) >= 0) || (c.k === 'bag' && view.panel === 'bag') || (c.k === 'stops' && view.panel === 'stops') || (c.k === 'maxprice' && view.panel === 'maxprice') || (c.k === 'airport' && view.panel === 'airport'));
        var b = button('rx-fchip' + (c.on ? ' on' : '') + (open ? ' open' : ''), function () { if (c.on) { c.clear(); view.back = null; changed(); } else c.tap(); });
        b.dataset.filter = c.k; b.setAttribute('aria-pressed', c.on ? 'true' : 'false');
        b.appendChild(node('span', '', c.label));
        if (c.on) { var x = node('span', 'rx-x', '✕'); x.setAttribute('aria-label', 'شيل الفلتر'); b.appendChild(x); }
        quick.appendChild(b);
      });
      if (activeTags().length >= 2) { var all = button('rx-fchip rx-clear', resetAll); all.textContent = '↩️ مسح الكل'; quick.insertBefore(all, quick.firstChild); }
    }
    function renderFoot() {
      foot.textContent = '';
      [['00', 'القائمة الرئيسية', opts.menu], ['#', 'التواصل مع فريقنا', opts.staff, 'staff']].forEach(function (i) { foot.appendChild(option(i[0], i[1], i[2], i[3], { emoji: FOOT_EMOJI[i[0]] })); });
    }
    function render() { renderHead(); renderList(); renderQuickbar(); renderMenu(); renderFoot(); }
    function changed() {
      view.shown = dirty() ? PAGE : Logic.firstPage(results); view.panel = 'closed';
      if (opts.preserveScroll) opts.preserveScroll(render); else render();
      if (opts.mood) opts.mood();
      opts.scrollTo(anchor, false, 0);                 // after a filter is picked, show the refreshed results from the top
    }
    function resetAll() { view.filters = Logic.emptyFilters(); view.sort = 'recommended'; view.back = null; changed(); }
    function open(panelName) { view.panel = panelName; renderMenu(); renderQuickbar(); opts.scrollTo(filterAnchor, false, 0); }
    function close() { view.panel = 'closed'; renderMenu(); renderQuickbar(); }
    function toggle(panelName) { if (view.panel === panelName) close(); else open(panelName); }

    function option(num, label, handler, className, extra) {
      var b = button('rx-option' + (className ? ' ' + className : ''), handler);
      b.dataset.num = num;
      extra = extra || {};
      b.dataset.emoji = extra.emoji || '';
      if (extra.airline) b.appendChild(logo(extra.airline.code, extra.airline.name));
      else if (extra.emoji) { var em = node('span', 'rx-emoji', extra.emoji); em.setAttribute('aria-hidden', 'true'); b.appendChild(em); }
      b.appendChild(node('span', 'rx-label', label));
      if (extra.count != null) b.appendChild(node('span', 'rx-n', String(extra.count)));
      b.appendChild(node('bdi', 'rx-num', num));
      return b;
    }
    function buildOptions() {
      var title = '', items = [], f = view.filters, p = view.panel === 'closed' ? 'menu' : view.panel;
      if (p === 'menu') {
        title = 'تقدر تشوف أكتر من اختيار من نفس النتائج:';
        if (Logic.airlineList(results).length > 1) items.push(['11', 'حسب شركة الطيران', function () { view.airlinePage = 0; open('airline'); }, f.airlines.length ? 'on' : '', { emoji: '✈️' }]);
        items.push(['12', 'حسب التوقيت', function () { view.combined = false; open(trip === 'roundtrip' ? 'timing' : trip === 'multicity' ? 'legs' : 'out'); }, f.outbound || f.ret || Object.keys(f.legs).length ? 'on' : '', { emoji: '🕒' }]);
        if (Logic.hasMixedStops(results)) items.push(['13', 'مباشر / ترانزيت', function () { open('stops'); }, f.stops ? 'on' : '', { emoji: '🟢' }]);
        if (Logic.hasFilterableBaggage(results)) items.push(['15', 'حسب الأمتعة', function () { open('bag'); }, f.baggage ? 'on' : '', { emoji: '🧳' }]);
        if (Logic.hasFilterablePrice(results)) items.push(['16', 'حسب السعر', function () { open('maxprice'); }, f.maxPrice ? 'on' : '', { emoji: '💰' }]);
        if (Logic.hasFilterableAirports(results, f.airportDirection)) items.push(['17', 'حسب المطار', function () { open('airport'); }, f.airportFrom || f.airportTo || f.airportTransit ? 'on' : '', { emoji: '📍' }]);
      } else if (p === 'maxprice') {
        title = '💰 اختار حد أقصى للسعر:';
        items.push(['60', 'كل الأسعار', function () { f.maxPrice = null; view.back = null; changed(); }, f.maxPrice ? '' : 'on', { emoji: '💰' }]);
        Logic.priceRangeOptions(results).forEach(function (o, i) {
          items.push([String(61 + i), 'أقل من ' + o.maxPrice, function () { f.maxPrice = o.maxPrice; view.back = null; changed(); }, f.maxPrice === o.maxPrice ? 'on' : '', { emoji: '💰', count: o.count }]);
        });
      } else if (p === 'airport') {
        title = '📍 اختار المطار:';
        var airportDirs = Logic.baggageDirectionOptions(results);
        if (airportDirs.length) {
          airportDirs.forEach(function (d, i) {
            items.push([String(65 + i), d.label, function () { f.airportDirection = d.id; open('airport'); }, f.airportDirection === d.id ? 'on' : '', { emoji: '🧭' }]);
          });
        }
        items.push(['80', 'كل المطارات', function () { f.airportFrom = null; f.airportTo = null; f.airportTransit = null; view.back = null; changed(); }, (f.airportFrom || f.airportTo || f.airportTransit) ? '' : 'on', { emoji: '📍' }]);
        Logic.airportRoleOptions(results, f.airportDirection, 'from').forEach(function (o, i) {
          items.push([String(81 + i), '📍 مغادرة: ' + o.name, function () { f.airportFrom = o.code; view.back = null; changed(); }, f.airportFrom === o.code ? 'on' : '', { count: o.count }]);
        });
        Logic.airportRoleOptions(results, f.airportDirection, 'to').forEach(function (o, i) {
          items.push([String(86 + i), '🛬 وصول: ' + o.name, function () { f.airportTo = o.code; view.back = null; changed(); }, f.airportTo === o.code ? 'on' : '', { count: o.count }]);
        });
        Logic.airportRoleOptions(results, f.airportDirection, 'transit').forEach(function (o, i) {
          items.push([String(91 + i), '🔁 ترانزيت: ' + o.name, function () { f.airportTransit = o.code; view.back = null; changed(); }, f.airportTransit === o.code ? 'on' : '', { count: o.count }]);
        });
      } else if (p === 'stops') {
        title = '🟢 اختار نوع الرحلة:';
        items.push(['60', 'كل الرحلات', function () { f.stops = null; view.back = null; changed(); }, f.stops ? '' : 'on', { emoji: '🔵' }]);
        items.push(['61', 'مباشر فقط', function () { f.stops = 'direct'; view.back = null; changed(); }, f.stops === 'direct' ? 'on' : '', { emoji: '🟢' }]);
        if (Logic.hasExactStopCounts(results)) {
          items.push(['62', 'ترانزيت واحد', function () { f.stops = 'transit1'; view.back = null; changed(); }, f.stops === 'transit1' ? 'on' : '', { emoji: '🔁' }]);
          items.push(['63', 'ترانزيت مرتين أو أكتر', function () { f.stops = 'transit2plus'; view.back = null; changed(); }, f.stops === 'transit2plus' ? 'on' : '', { emoji: '🔁' }]);
        } else {
          items.push(['62', 'ترانزيت فقط', function () { f.stops = 'transit'; view.back = null; changed(); }, f.stops === 'transit' ? 'on' : '', { emoji: '🔁' }]);
        }
      } else if (p === 'bag') {
        title = '🧳 اختار نوع الأمتعة:';
        var dirOpts = Logic.baggageDirectionOptions(results);
        if (dirOpts.length) {
          dirOpts.forEach(function (d, i) {
            items.push([String(65 + i), d.label, function () { f.baggageDirection = d.id; open('bag'); }, f.baggageDirection === d.id ? 'on' : '', { emoji: '🧭' }]);
          });
        }
        items.push(['60', 'كل الأمتعة', function () { f.baggage = null; view.back = null; changed(); }, f.baggage ? '' : 'on', { emoji: '🧳' }]);
        var hasCount = Logic.baggageBroadOptionCount(results, f.baggageDirection, 'has');
        if (hasCount > 0) items.push(['61', 'تشمل حقيبة شحن — أي وزن', function () { f.baggage = 'has'; view.back = null; changed(); }, f.baggage === 'has' ? 'on' : '', { emoji: '🧳', count: hasCount }]);
        var cabinCount = Logic.baggageBroadOptionCount(results, f.baggageDirection, 'cabin');
        if (cabinCount > 0) items.push(['62', 'كابينة فقط', function () { f.baggage = 'cabin'; view.back = null; changed(); }, f.baggage === 'cabin' ? 'on' : '', { emoji: '🎒', count: cabinCount }]);
        Logic.baggageExactOptions(results, f.baggageDirection).forEach(function (o, i) {
          items.push([String(70 + i), o.label, function () { f.baggage = o.id; view.back = null; changed(); }, f.baggage === o.id ? 'on' : '', { emoji: '🧳', count: o.count }]);
        });
      } else if (p === 'airline') {
        title = '✈️ اختار شركة الطيران';
        var airlines = Logic.airlineList(results), size = airlines.length > 9 ? AIRLINES_PER_PAGE : 9, start = view.airlinePage * size;
        airlines.slice(start, start + size).forEach(function (a, i) {
          items.push([String(21 + i), a.name + (a.code ? ' (' + a.code + ')' : ''), function () {
            if (f.airlines.indexOf(a.key) < 0) f.airlines.push(a.key);
            view.back = 'airline'; changed();
          }, f.airlines.indexOf(a.key) >= 0 ? 'on' : '', { airline: a, count: a.count }]);
        });
        if (airlines.length > size) items.push(['29', 'المزيد من شركات الطيران', function () { view.airlinePage = start + size < airlines.length ? view.airlinePage + 1 : 0; renderMenu(); }, '', { emoji: '➕' }]);
      } else if (p === 'timing') {
        title = '🕒 اختار نوع التوقيت:';
        items.push(['1', 'توقيت الذهاب', function () { view.combined = false; open('out'); }, '', { emoji: '🛫' }]);
        items.push(['2', 'توقيت العودة', function () { view.combined = false; open('ret'); }, '', { emoji: '🛬' }]);
        items.push(['3', 'توقيت الذهاب والعودة معاً', function () { view.combined = true; open('out'); }, '', { emoji: '↔️' }]);
      } else if (p === 'legs') {
        title = '🗓️ اختار الرحلة اللي عايز تفلترها';
        (state.legs || []).forEach(function (leg, i) { items.push([String(51 + i), 'الرحلة ' + (i + 1) + ': ' + Logic.airportName(leg.from) + ' ← ' + Logic.airportName(leg.to), function () { view.leg = i; open('leg'); }, '', { emoji: '🛫' }]); });
      } else {
        var base = p === 'ret' ? 41 : 31, index = p === 'ret' ? 1 : p === 'leg' ? view.leg : 0;
        title = p === 'ret' ? '🕘 وقت مغادرة العودة' : p === 'leg' ? '🕘 وقت مغادرة الرحلة ' + (view.leg + 1) : '🕘 وقت مغادرة الذهاب';
        Logic.BUCKET_ORDER.forEach(function (key, i) {
          var n = results.filter(function (r) { return Logic.legBucket(r, index) === key; }).length;
          items.push([String(base + i), Logic.bucketLabel(key, month), function () {
            if (p === 'ret') f.ret = key; else if (p === 'leg') f.legs[view.leg] = key; else f.outbound = key;
            if (p === 'out' && view.combined) { view.combined = false; open('ret'); return; }
            view.back = p === 'leg' ? 'legs' : p; changed();
          }, n ? '' : 'none', { emoji: BUCKET_EMOJI[i], count: n }]);
        });
      }
      return { title: title, items: items };
    }
    function footerItems() {
      var items = [];
      if (view.panel !== 'closed' && view.panel !== 'menu') {
        var prev = view.panel === 'leg' ? 'legs' : (view.panel === 'out' || view.panel === 'ret') && trip === 'roundtrip' ? 'timing' : null;
        if (prev) items.push(['8', 'رجوع', function () { open(prev); }]);
        items.push(['9', 'اقفل', close]);
        items.push(['0', 'الرجوع لأول نتائج البحث', resetAll]);
      } else if (dirty()) {
        items.push(['0', 'الرجوع لأول نتائج البحث', resetAll]);
        if (view.back) items.push(['8', view.back === 'airline' ? 'رجوع لقايمة شركات الطيران' : 'رجوع لقايمة التوقيتات', function () { open(view.back === 'airline' ? 'airline' : trip === 'roundtrip' ? 'timing' : view.back === 'legs' ? 'legs' : 'out'); }]);
      }
      if (view.panel === 'closed') { items.push(['00', 'القائمة الرئيسية', opts.menu]); items.push(['#', 'التواصل مع فريقنا', opts.staff, 'staff']); }
      items.forEach(function (i) { i[4] = { emoji: FOOT_EMOJI[i[0]] }; });
      return items;
    }
    function renderMenu() {
      menu.textContent = '';
      menu.hidden = view.panel === 'closed' || view.panel === 'menu';
      if (menu.hidden) return;
      var built = buildOptions();
      menu.dataset.panel = view.panel;
      menu.appendChild(node('strong', 'rx-menu-title', built.title));
      var grid = node('div', 'rx-grid' + (view.panel === 'menu' ? ' two' : ''));
      built.items.forEach(function (i, n) { var b = option(i[0], i[1], i[2], i[3], i[4]); b.style.animationDelay = Math.min(n * 45, 360) + 'ms'; grid.appendChild(b); });
      menu.appendChild(grid);
      var mfoot = node('div', 'rx-foot');
      footerItems().forEach(function (i) { mfoot.appendChild(option(i[0], i[1], i[2], i[3], i[4])); });
      menu.appendChild(mfoot);
    }
    /* Typing the original numbers or a flight code in the bottom box works like the bot. Returns the action, or null. */
    function command(text) {
      var t = Logic.commandText(text);
      var flight = results.find(function (r) { return String(r.flightNo).toLowerCase() === t.toLowerCase(); });
      if (flight) return function () { opts.pick(flight, list.querySelector('[data-code="' + String(flight.flightNo).replace(/[^A-Za-z0-9_-]/g, '') + '"]')); };
      var all = buildOptions().items.concat(footerItems());
      var hit = all.find(function (i) { return i[0] === t; });
      return hit ? hit[2] : null;
    }
    render();
    // Owner report 2026-12-21: scroll to the TOP of results when the search finishes, not to the
    // filter quickbar — that bar now sits below the cards (moved there 2026-12-20) and `initial`
    // was never updated to match, so the page opened scrolled past the first cards.
    function best() { return Logic.bestPick(Logic.viewResults(results, view).list); }
    return { el: section, initial: anchor, command: command, best: best, retire: function () { menu.hidden = true; quick.hidden = true; foot.hidden = true; } };
  }

  root.ResultsView = { create: create, card: card, logoCode: logoCode };
})(window);
