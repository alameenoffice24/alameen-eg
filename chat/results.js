/* Flight results: compact cards in the original information order (airline + code, date, route, stops, times, baggage, price)
   followed by the original refine menu. Every system string is shown exactly as returned; nothing is recomputed. */
(function (root) {
  'use strict';
  var PAGE = 5, AIRLINES_PER_PAGE = 8;
  var BUCKET_EMOJI = ['🌙', '🌌', '🌅', '🌤️', '☀️', '🌇', '🌆', '🌃', '🌙'];
  var FOOT_EMOJI = { '0': '↩️', '8': '⬅️', '9': '⚙️', '00': '🏠', '#': '👤' };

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
    var tag = [leg.label || fallback, leg.date].filter(Boolean).join(' · ');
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
    var airline = node('strong', 'fc-airline'); airline.appendChild(node('bdi', '', flight.airline)); head.appendChild(airline);
    head.appendChild(node('bdi', 'code', flight.flightNo));
    var price = node('div', 'fc-price'); price.appendChild(node('span', 'fc-money', '💰')); price.appendChild(node('bdi', '', flight.priceText)); head.appendChild(price);
    el.appendChild(head);
    var legs = flight.legs || [];
    el.dataset.legCount = String(legs.length);
    legs.forEach(function (leg, index) { el.appendChild(legBlock(leg, index, legs.length, state)); });
    var hasDetails = legs.length || flight.baggageText || flight.fareOptionsText || (flight.warnings || []).length || (legs[0] && legs[0].baggageText);
    if (hasDetails) {
      var details = node('details', 'fc-details');
      var baggage = flight.baggageText || legs[0] && legs[0].baggageText;
      var summaryText = [flight.flightNo, baggage || 'الأمتعة والتفاصيل'].filter(Boolean).join(' · ');
      details.appendChild(node('summary', 'fc-meta', summaryText));
      legs.forEach(function (leg, index) { details.appendChild(routeDetail(leg, index, state)); });
      if (flight.baggageText) details.appendChild(node('div', 'fc-bags fc-card-bags', flight.baggageText));
      else if (legs[0] && legs[0].baggageText) details.appendChild(node('div', 'fc-bags fc-card-bags', legs[0].baggageText));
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
    var view = { filters: Logic.emptyFilters(), sort: 'recommended', shown: Logic.firstPage(results), panel: 'menu', airlinePage: 0, leg: 0, combined: false, back: null };
    var section = node('section', 'result-experience');
    var head = node('div', 'rx-head'), note = node('div', 'rx-note'), quick = node('div', 'rx-quickbar'), list = node('div', 'results'), more = button('rx-more', function () { view.shown += PAGE; renderList(); });
    var count = node('div', 'result-count'), menu = node('div', 'rx-menu');
    [head, note, count, quick, list, more, menu].forEach(function (el) { section.appendChild(el); });
    count.setAttribute('role', 'status');

    function dirty() { return Logic.filtersActive(view.filters) || view.sort !== 'recommended'; }
    function renderHead() {
      head.textContent = '';
      var h = Logic.resultsHeading(state, results);
      head.appendChild(node('strong', 'rx-title', Logic.filtersActive(view.filters) ? Logic.filteredHeading(view.filters, results, month) : h.title));
      h.lines.forEach(function (l) { head.appendChild(dated('div', 'rx-line', l)); });
      if (!dirty()) head.appendChild(node('div', 'rx-line rx-count', h.count));
      var tools = node('div', 'rx-tools');
      var jump = button('rx-jump', function () { menu.scrollIntoView({ block: 'end', behavior: 'smooth' }); }); jump.textContent = '⚙️ فلترة وترتيب'; tools.appendChild(jump);
      if (dirty()) { var reset = button('rx-jump', resetAll); reset.textContent = '↩️ أول نتائج البحث'; tools.appendChild(reset); }
      head.appendChild(tools);
    }
    function renderList() {
      var out = Logic.viewResults(results, view);
      list.textContent = '';
      out.list.slice(0, view.shown).forEach(function (f) { list.appendChild(card(f, opts.pick, state)); });
      note.textContent = out.note || ''; note.hidden = !out.note;
      var seen = Math.min(view.shown, out.list.length), left = out.list.length - seen;
      count.textContent = out.list.length ? 'ظاهر ' + seen + ' من ' + Logic.flightCount(out.list.length) : 'ما لقيناش رحلات بالفلتر ده.';
      more.hidden = left <= 0; more.textContent = '➕ عرض ' + Math.min(PAGE, left) + ' كمان (باقي ' + left + ')';
    }
    function renderQuickbar() {
      quick.textContent = '';
      var jump = button('rx-quick-filter', function () { menu.scrollIntoView({ block: 'end', behavior: 'smooth' }); });
      jump.textContent = '⚙️ فلترة'; quick.appendChild(jump);
      [['recommended', 'الأصلي'], ['price', 'الأقل سعرًا'], ['depart', 'الأبكر']].forEach(function (s) {
        var b = button('rx-sort' + (view.sort === s[0] ? ' on' : ''), function () { view.sort = s[0]; changed(); });
        b.textContent = s[1]; b.dataset.sort = s[0]; b.setAttribute('aria-pressed', view.sort === s[0] ? 'true' : 'false'); quick.appendChild(b);
      });
    }
    function render() { renderHead(); renderList(); renderQuickbar(); renderMenu(); }
    function changed() {
      view.shown = dirty() ? PAGE : Logic.firstPage(results); view.panel = 'menu';
      if (opts.preserveScroll) opts.preserveScroll(render); else render();
      head.classList.remove('pop'); void head.offsetWidth; head.classList.add('pop');
      if (opts.mood) opts.mood();
      opts.scrollTo(section);
    }
    function resetAll() { view.filters = Logic.emptyFilters(); view.sort = 'recommended'; view.back = null; changed(); }
    function open(panelName) { view.panel = panelName; renderMenu(); opts.scrollTo(menu, true); }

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
      var title = '', items = [], f = view.filters, p = view.panel;
      if (p === 'menu') {
        title = 'تقدر تشوف أكتر من اختيار من نفس النتائج:';
        if (Logic.airlineList(results).length > 1) items.push(['11', 'حسب شركة الطيران', function () { view.airlinePage = 0; open('airline'); }, f.airlines.length ? 'on' : '', { emoji: '✈️' }]);
        items.push(['12', 'حسب التوقيت', function () { view.combined = false; open(trip === 'roundtrip' ? 'timing' : trip === 'multicity' ? 'legs' : 'out'); }, f.outbound || f.ret || Object.keys(f.legs).length ? 'on' : '', { emoji: '🕒' }]);
        if (Logic.hasMixedStops(results)) {
          items.push(['13', 'مباشر فقط', function () { f.stops = 'direct'; view.back = null; changed(); }, f.stops === 'direct' ? 'on' : '', { emoji: '🟢' }]);
          items.push(['14', 'ترانزيت فقط', function () { f.stops = 'transit'; view.back = null; changed(); }, f.stops === 'transit' ? 'on' : '', { emoji: '🔁' }]);
        }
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
      if (view.panel !== 'menu') {
        items.push(['0', 'الرجوع لأول نتائج البحث', resetAll]);
        items.push(['8', 'رجوع للخطوة السابقة', function () { open(view.panel === 'leg' ? 'legs' : (view.panel === 'out' || view.panel === 'ret') && trip === 'roundtrip' ? 'timing' : 'menu'); }]);
        items.push(['9', 'رجوع لقايمة الفلاتر', function () { open('menu'); }]);
      } else if (dirty()) {
        items.push(['0', 'الرجوع لأول نتائج البحث', resetAll]);
        if (view.back) items.push(['8', view.back === 'airline' ? 'رجوع لقايمة شركات الطيران' : 'رجوع لقايمة التوقيتات', function () { open(view.back === 'airline' ? 'airline' : trip === 'roundtrip' ? 'timing' : view.back === 'legs' ? 'legs' : 'out'); }]);
      }
      items.push(['00', 'القائمة الرئيسية', opts.menu]);
      items.push(['#', 'موظف', opts.staff, 'staff']);
      items.forEach(function (i) { i[4] = { emoji: FOOT_EMOJI[i[0]] }; });
      return items;
    }
    function renderMenu() {
      menu.textContent = '';
      var built = buildOptions();
      menu.dataset.panel = view.panel;
      menu.appendChild(node('strong', 'rx-menu-title', built.title));
      var grid = node('div', 'rx-grid' + (view.panel === 'menu' ? ' two' : ''));
      built.items.forEach(function (i, n) { var b = option(i[0], i[1], i[2], i[3], i[4]); b.style.animationDelay = Math.min(n * 45, 360) + 'ms'; grid.appendChild(b); });
      menu.appendChild(grid);
      if (view.panel === 'menu') {
        var codes = Logic.viewResults(results, view).list.slice(0, 2).map(function (r) { return r.flightNo; });
        if (codes.length) menu.appendChild(node('div', 'rx-hint', 'ابعت كود الرحلة اللي اخترتها — مثلاً: ' + codes.join(' أو ')));
      }
      var foot = node('div', 'rx-foot');
      footerItems().forEach(function (i) { foot.appendChild(option(i[0], i[1], i[2], i[3], i[4])); });
      menu.appendChild(foot);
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
    return { el: section, initial: quick, command: command, retire: function () { menu.hidden = true; quick.hidden = true; head.querySelector('.rx-tools').hidden = true; } };
  }

  root.ResultsView = { create: create, card: card, logoCode: logoCode };
})(window);
