(function (root, factory) {
  var airports = root && root.AIRPORTS;
  if (typeof module === 'object' && module.exports) {
    airports = require('./airports.js');
    module.exports = factory(airports);
  } else {
    root.Logic = factory(airports || []);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (AIRPORTS) {
  'use strict';

  function normalizeAr(value) {
    return String(value == null ? '' : value)
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .replace(/\u0640/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
      .replace(/\s+/g, ' ')
      .trim();
  }

  function localDate(now, days) {
    var d = new Date(now == null ? Date.now() : now);
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    d.setDate(d.getDate() + days);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function relativeDate(label, now) {
    var text = normalizeAr(label);
    var days = null;
    if (/^(النهارده|اليوم)$/.test(text)) days = 0;
    else if (/^(بكره|غدا)$/.test(text)) days = 1;
    else if (/^(الاسبوع الجاي|بعد اسبوع)$/.test(text)) days = 7;
    else if (text === 'بعد اسبوعين') days = 14;
    else if (/^(الشهر الجاي|بعد شهر)$/.test(text)) days = 30;
    return days == null ? null : localDate(now, days);
  }


  /* ---- real-date helpers (customer taps an actual date). "today" is Africa/Cairo, never the browser zone. ---- */
  function cairoToday(now) {
    var parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(now == null ? Date.now() : now));
    var o = {}; parts.forEach(function (p) { o[p.type] = p.value; });
    return o.year + '-' + o.month + '-' + o.day;
  }
  function addDaysISO(iso, n) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n));
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  // Calendar-month offsets keep the same day when possible and clamp at month end.
  // Examples: Jan 31 + 1 month => Feb 28/29; Mar 31 + 1 month => Apr 30.
  function addMonthsClamped(iso, months) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return null;
    var wanted = (+m[1] * 12) + (+m[2] - 1) + Number(months || 0);
    var year = Math.floor(wanted / 12), month = ((wanted % 12) + 12) % 12;
    var last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    var day = Math.min(+m[3], last);
    return year + '-' + String(month + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  }
  function daysInMonth(year, month) {
    return new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  }
  // Saturday is column zero in the Arabic calendar (Sunday=1 ... Friday=6).
  function saturdayWeekIndex(year, month, day) {
    return (new Date(Date.UTC(Number(year), Number(month) - 1, Number(day || 1))).getUTCDay() + 1) % 7;
  }
  function monthStart(iso) {
    var m = /^(\d{4})-(\d{2})/.exec(iso || '');
    return m ? m[1] + '-' + m[2] + '-01' : null;
  }
  function clampCalendarMonth(iso, minISO, maxISO) {
    var wanted = monthStart(iso), min = monthStart(minISO), max = monthStart(maxISO);
    if (!wanted) wanted = min || max;
    if (!wanted) return null;
    if (min && wanted < min) wanted = min;
    if (max && wanted > max) wanted = max;
    return wanted;
  }
  // Returns complete Saturday-first weeks. Null cells are visual blanks; date
  // cells outside the selectable range remain present and are marked disabled.
  function calendarMonthGrid(iso, minISO, maxISO) {
    var monthISO = clampCalendarMonth(iso, minISO, maxISO);
    if (!monthISO) return { monthISO: null, year: null, month: null, days: 0, leading: 0, cells: [] };
    var m = /^(\d{4})-(\d{2})/.exec(monthISO), year = +m[1], month = +m[2];
    var count = daysInMonth(year, month), leading = saturdayWeekIndex(year, month, 1), cells = [];
    for (var blank = 0; blank < leading; blank += 1) cells.push(null);
    for (var day = 1; day <= count; day += 1) {
      var dateISO = year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      cells.push({ iso: dateISO, day: day, disabled: !!((minISO && dateISO < minISO) || (maxISO && dateISO > maxISO)) });
    }
    while (cells.length % 7) cells.push(null);
    return { monthISO: monthISO, year: year, month: month, days: count, leading: leading, cells: cells };
  }
  function dayLabel(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); if (!m) return '';
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
    try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(d).replace('،', ''); } catch (e) { return iso; }
  }
  // Period keys -> the exact marked day. Month keys are calendar months, not 30-day approximations.
  // Departure keys are relative to Cairo today; return keys are relative to the chosen departure.
  function periodStart(key, todayISO, baseISO) {
    var start = null;
    if (key === 'soon') start = addDaysISO(todayISO, 1);
    else if (key === 'week') start = addDaysISO(todayISO, 7);
    else if (key === 'twoweeks') start = addDaysISO(todayISO, 14);
    else if (key === 'month1' || key === 'nextmonth') start = addMonthsClamped(todayISO, 1);
    else if (key === 'month2') start = addMonthsClamped(todayISO, 2);
    else if (key === 'month3') start = addMonthsClamped(todayISO, 3);
    else if (/^r(\d+)m$/.test(key) && baseISO) start = addMonthsClamped(baseISO, +key.match(/^r(\d+)m$/)[1]);
    else if (/^r\d+$/.test(key) && baseISO) start = addDaysISO(baseISO, +key.slice(1));
    return start;
  }
  function dateLandmarks(baseISO) {
    return [
      { iso: addDaysISO(baseISO, 7), short: 'بعد أسبوع', label: 'بعد أسبوع بالظبط' },
      { iso: addDaysISO(baseISO, 14), short: 'بعد أسبوعين', label: 'بعد أسبوعين بالظبط' },
      { iso: addMonthsClamped(baseISO, 1), short: 'بعد شهر', label: 'بعد شهر بالظبط' },
      { iso: addMonthsClamped(baseISO, 2), short: 'بعد شهرين', label: 'بعد شهرين بالظبط' },
      { iso: addMonthsClamped(baseISO, 3), short: 'بعد 3 شهور', label: 'بعد 3 شهور بالظبط' }
    ];
  }
  function daysFrom(startISO, count, minISO) {
    var out = [], d = startISO;
    if (!startISO) return out;
    if (minISO && d < minISO) d = minISO;
    for (var i = 0; i < count; i += 1) out.push(addDaysISO(d, i));
    return out;
  }
  // The ONE place that turns the internal ISO date into what the backend flow gets. UNVERIFIED which text format the
  // live n8n flow accepts: default 'iso'; release must confirm (see RELEASE-PLAN.md) and set CHAT_CONFIG.dateFormat.
  function formatDateForBackend(iso, fmt) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); if (!m) return '';
    if (fmt === 'dmy') return m[3] + '/' + m[2] + '/' + m[1];
    return iso;
  }

  var aliasRows = [];
  AIRPORTS.forEach(function (airport) {
    [airport.code, airport.ar].concat(airport.aliases || []).forEach(function (alias) {
      aliasRows.push({ code: airport.code, alias: normalizeAr(alias) });
    });
  });
  aliasRows.sort(function (a, b) { return b.alias.length - a.alias.length; });

  function airportHits(text) {
    var hits = [];
    aliasRows.forEach(function (row) {
      var pos = text.indexOf(row.alias);
      if (pos < 0 || hits.some(function (hit) { return hit.code === row.code; })) return;
      hits.push({ code: row.code, pos: pos, length: row.alias.length });
    });
    return hits.sort(function (a, b) { return a.pos - b.pos || b.length - a.length; });
  }

  /* Live 12-28: «فرد واحد ومعايا 3 شنط» became 3 passengers. Only words that name people give a count; a bare number
     is a count only when the page has just asked for it (step «pax»). Bags, kilos, dates, hours and ages never are. */
  var COUNT_WORDS = { 'واحد': 1, 'اتنين': 2, 'اثنين': 2, 'تلات': 3, 'تلاته': 3, 'ثلاث': 3, 'ثلاثه': 3, 'اربع': 4, 'اربعه': 4, 'خمس': 5, 'خمسه': 5, 'ست': 6, 'سته': 6, 'سبع': 7, 'سبعه': 7, 'تمن': 8, 'تمان': 8, 'تمانيه': 8, 'ثمانيه': 8, 'تسع': 9, 'تسعه': 9 };
  var COUNT_NUM = '(\\d{1,2}|' + Object.keys(COUNT_WORDS).sort(function (a, b) { return b.length - a.length; }).join('|') + ')';
  var COUNT_START = '(?:^|[\\s،,.])(?:و|ل)?', COUNT_END = '(?![\\u0621-\\u064A0-9])';
  var COUNT_THINGS = '(?:شنط|حقيب|حقائب|حقايب|قطع|كيلو|كجم|يوم|ايام|ليل|ليالي|اسبوع|اسابيع|شهر|شهور|سن|عام|ساع|يناير|فبراير|مارس|ابريل|مايو|يونيو|يوليو|اغسطس|سبتمبر|اكتوبر|نوفمبر|ديسمبر)';
  function countValue(word) { var n = COUNT_WORDS[word] || Number(word); return n >= 1 && n <= 9 ? n : null; }
  function countOf(text, units) { var m = new RegExp(COUNT_START + COUNT_NUM + '\\s*(?:' + units + ')' + COUNT_END).exec(text); return m ? countValue(m[1]) : null; }
  function saysWord(text, words) { return new RegExp(COUNT_START + '(?:' + words + ')' + COUNT_END).test(text); }
  function parsePax(raw, asked) {
    var text = String(raw || ''), out = { adults: null, children: null, infants: null };
    if (asked) {
      var bare = new RegExp('^\\s*' + COUNT_NUM + '(?:\\s*بس)?\\s*$').exec(text);
      if (bare) { out.adults = countValue(bare[1]); return out; }
    }
    // «طفل 5 سنين» / «طفل 10 شهور»: the number is the age, the child is one.
    out.children = countOf(text, 'اطفال|طفل');
    if (out.children == null) out.children = saysWord(text, 'طفلين') ? 2 : saysWord(text, 'طفل') ? 1 : null;
    out.infants = countOf(text, 'رضع|رضيع');
    if (out.infants == null) out.infants = saysWord(text, 'رضيعين') ? 2 : saysWord(text, 'رضيع') ? 1 : null;
    out.adults = countOf(text, 'بالغين|بالغ|كبار');
    if (out.adults == null) {
      var total = countOf(text, 'اشخاص|افراد|انفار|مسافرين|مسافر|فرد|شخص|نفر|تذاكر|تذكره');
      if (total == null) {
        var m = new RegExp('(?:^|\\s)و?(?:احنا|عددنا|هنكون|المسافرين|مسافرين|العدد)\\s*' + COUNT_NUM + COUNT_END + '(?!\\s*' + COUNT_THINGS + ')').exec(text);
        total = m ? countValue(m[1]) : saysWord(text, 'فردين|شخصين|نفرين|بالغين') ? 2 : saysWord(text, 'فرد|شخص|بالغ') ? 1 : null;
      }
      // «4 افراد منهم طفل»: the total includes the children it names.
      if (total != null && /منهم|فيهم/.test(text)) total = Math.max(1, total - (out.children || 0) - (out.infants || 0));
      out.adults = total;
    }
    return out;
  }

  /* Live 12-23: «10 فبراير والعودة 17 فبراير لفردين» was dropped and the customer re-asked from the start. */
  var MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'ابريل', 'مايو', 'يونيو', 'يوليو', 'اغسطس', 'سبتمبر', 'اكتوبر', 'نوفمبر', 'ديسمبر'];
  function explicitDates(text, now) {
    var t = text.replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); });
    var re = new RegExp('(^|\\s)(\\d{1,2})\\s*(' + MONTHS_AR.join('|') + ')(?=\\s|$|[،,.])', 'g'), out = [], m;
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    while ((m = re.exec(t))) {
      var day = Number(m[2]), month = MONTHS_AR.indexOf(m[3]), year = today.getFullYear();
      if (new Date(year, month, day) < today) year += 1;
      var d = new Date(year, month, day);
      if (d.getMonth() === month) out.push(year + '-' + ('0' + (month + 1)).slice(-2) + '-' + ('0' + day).slice(-2));
    }
    return out;
  }

  /* «أنهي واحدة أحسن؟» over the cards on screen: live 12-23 the assistant could not see them and asked the customer to send them. */
  function asksBest(value) { return /(انهي|انهو|ايه|مين)[^؟?]{0,20}(احسن|افضل|انسب)|^(طب |طيب )?(ترشح|ارشح|رشح)|لو مكاني/.test(normalizeAr(value)); }
  function bestPick(list) {
    var cheap = function (rows) { return rows.filter(function (r) { return priceValue(r) > 0; }).sort(function (a, b) { return priceValue(a) - priceValue(b); })[0] || null; };
    var cheapest = cheap(list || []); if (!cheapest) return null;
    var f = emptyFilters(); f.baggage = 'has';
    var bagged = applyFlightFilters(list, f).list, direct = bagged.filter(resultIsDirect);
    var anyBag = cheap(bagged), dir = cheap(direct);
    var pick = dir && priceValue(dir) <= priceValue(anyBag) * 1.1 ? dir : anyBag || cheapest;
    var name = function (r) { return String(r.airline || '').replace(/\s*\([A-Za-z][^()]*\)\s*$/, '').trim() + ' (' + r.flightNo + ')'; };
    var why = !anyBag ? 'أرخص اختيار ظاهر، ومفيش فيهم شنطة شحن مؤكدة' : pick === dir ? 'مباشرة ومعاها شنطة شحن' : 'أرخص اختيار معاه شنطة شحن';
    var text = 'إحنا نرشّح ' + name(pick) + ' بـ ' + pick.priceText + ' — ' + why + '.';
    if (cheapest !== pick && priceValue(cheapest) < priceValue(pick)) text += ' أرخص سعر في القايمة ' + cheapest.priceText + ' ' + name(cheapest) + (bagged.indexOf(cheapest) < 0 ? '، بس من غير شنطة شحن مؤكدة.' : '، بس فيها ترانزيت.');
    return { flightNo: pick.flightNo, text: text };
  }

  /* «قطر» is also a country: it means the train only between two Haramain cities (live 12-24: opened the flight steps). */
  function asksTrain(text) {
    if (!/(^|\s)(ال)?قطر(?=\s|$)/.test(text) || /طيران|طياره|مطار|الدوحه/.test(text)) return false;
    return [/مكه/, /مدينه/, /جده/, /رابغ|عبد ?الله/].filter(function (city) { return city.test(text); }).length >= 2;
  }

  /* Owner 12-28: one brain for every channel. The form only reads plain trip data; a sentence that also carries bags,
     family, a worry or a request is answered by the assistant. */
  var MORE_THAN_TRIP = /شنط|حقيب|حقائب|كيلو|وزن|قلق|خايف|مريض|تعبان|حامل|كرسي|لوحد|في السن|(?:^|\s)(?:و|ل|ب)?(?:ابويا|ابوي|والدي|والدتي|امي|جدي|جدتي|اهلي|مراتي|جوزي|ابني|بنتي|اولادي|اخويا|اختي)(?=\s|$|[،,.!])|ارخص|مباشر|ترانزيت|فندق|تاشير|فيز|عمره|ممكن|ينفع|محتاج (?!تذكر|تذاكر|طيران|رحل|احجز|حجز)/;
  function needsAssistant(value) { return MORE_THAN_TRIP.test(normalizeAr(value)); }

  function parseFreeText(value, now, step) {
    var text = normalizeAr(value);
    var out = { service: null, from: null, to: null, tripType: null, date: null, adults: null, children: null, infants: null, cabin: null, recognized: [] };
    function set(key, val) { if (val != null) { out[key] = val; if (out.recognized.indexOf(key) < 0) out.recognized.push(key); } }

    if (/خدمه عملاء|\u0645\u0648\u0638\u0641|كلمني|كلم/.test(text)) set('service', 'handoff');
    else if (/عمره/.test(text)) set('service', 'umrah');
    else if (/تاشيره|فيزا/.test(text)) set('service', 'visa');
    else if (/قطار|حرمين/.test(text) || asksTrain(text)) set('service', 'haramain');
    else if (/طيران|تذكره|رحله/.test(text)) set('service', 'flight');

    if (/ذهاب وعوده|رايح جاي/.test(text)) set('tripType', 'roundtrip');
    else if (/ذهاب بس|اتجاه واحد/.test(text)) set('tripType', 'oneway');

    var hits = airportHits(text.replace(/(^|\s)لل(?=\S)/g, '$1الي ال')); // «للرياض» = «الى الرياض»
    if (hits.length >= 2) { set('from', hits[0].code); set('to', hits[1].code); }
    else if (hits.length === 1) {
      var before = text.slice(Math.max(0, hits[0].pos - 5), hits[0].pos);
      if (/من\s*$/.test(before)) set('from', hits[0].code);
      else if (/(الي|الى|ل)\s*$/.test(before)) set('to', hits[0].code);
    }

    var dateLabels = ['بعد اسبوعين', 'الاسبوع الجاي', 'الشهر الجاي', 'النهارده', 'بكره', 'بعد اسبوع', 'بعد شهر'];
    for (var i = 0; i < dateLabels.length; i += 1) {
      if (text.indexOf(dateLabels[i]) >= 0) { set('date', relativeDate(dateLabels[i], now)); break; }
    }

    var after = /بعد\s+(يومين|تلات|تلاته|اربع|اربعه|خمس|خمسه|\d{1,2})(?:\s+(?:ايام|يوم))?(?=\s|$)/.exec(text);
    if (after && (after[1] === 'يومين' || /ايام|يوم/.test(after[0]))) {
      var n = { 'يومين': 2, 'تلات': 3, 'تلاته': 3, 'اربع': 4, 'اربعه': 4, 'خمس': 5, 'خمسه': 5 }[after[1]] || Number(after[1]);
      var base = now || new Date(), when = new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);
      set('date', when.getFullYear() + '-' + ('0' + (when.getMonth() + 1)).slice(-2) + '-' + ('0' + when.getDate()).slice(-2));
    }
    var days = explicitDates(text, now || new Date());
    if (days.length) {
      set('date', days[0]);
      if (days.length === 2 && days[1] >= days[0] && out.tripType !== 'oneway') { set('dateBack', days[1]); set('tripType', 'roundtrip'); }
    }

    var pax = parsePax(text, step === 'pax');
    set('adults', pax.adults); set('children', pax.children); set('infants', pax.infants);
    if (/رجال اعمال|بيزنس/.test(text)) set('cabin', 'business');
    else if (/اقتصادي|سياحيه/.test(text)) set('cabin', 'economy');
    return out;
  }

  /* Typed text at a step that has its own picker: a short city-like answer belongs in the airport search box, a
     date-like answer belongs on the calendar. Questions (? / ؟) and longer text go to the assistant. */
  var MONTH_OR_DAY = /(يناير|فبراير|مارس|ا?أ?بريل|مايو|يونيو|يوليو|ا?أ?غسطس|سبتمبر|ا?أ?كتوبر|نوفمبر|ديسمبر|السبت|الا?أ?حد|الا?إ?ثنين|التلات|الثلاثاء|الا?أ?ربع|الخميس|الجمعة)/;
  function stepTypedHint(step, text) {
    var t = String(text || '').trim();
    if (!t || /[؟?]/.test(t)) return null;
    if ((step === 'from' || step === 'to' || step === 'multiLeg') && t.split(/\s+/).length <= 3) return 'airport';
    if ((step === 'date' || step === 'dateBack') && /[0-9٠-٩]/.test(t) && (MONTH_OR_DAY.test(t) || /[0-9٠-٩]\s*[\/\-.]\s*[0-9٠-٩]/.test(t))) return 'date';
    return null;
  }
  function typedTextRoute(options) {
    options = options || {};
    if (options.staff === true || (options.staff && options.staff !== 'bot')) return 'staff';
    if (options.recognized) return 'step';
    if (options.tiny) return 'tiny';
    return 'assistant';
  }

  function numberOr(value, fallback) {
    var n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
  }

  function prettyDate(iso) {
    if (!iso) return '—';
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); if (!m) return iso;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }).format(d).replace('،', ''); } catch (e) { return iso; }
  }

  var DEFAULT_FROM = ['CAI', 'HBE', 'SSH', 'HRG', 'LXR', 'JED', 'MED', 'RUH', 'DMM', 'DXB', 'AUH', 'KWI', 'DOH'];
  var DEFAULT_TO = ['JED', 'MED', 'RUH', 'DMM', 'DXB', 'AUH', 'KWI', 'DOH', 'IST', 'AMM', 'MCT', 'BAH'];
  function airportByCode(code) { return AIRPORTS.find(function (a) { return a.code === code; }); }
  function uniqueCodes(codes) {
    var seen = Object.create(null);
    return codes.filter(function (code) { if (!airportByCode(code) || seen[code]) return false; seen[code] = true; return true; });
  }
  function sameCityCodes(code) {
    var selected = airportByCode(code); if (!selected) return [];
    if (selected.city) return AIRPORTS.filter(function (a) { return a.city === selected.city; }).map(function (a) { return a.code; });
    return [code];
  }
  /* Smart airport order. Query ranking is independent from the default shortlist, so every airport remains searchable. */
  function suggestAirports(options) {
    options = options || {};
    var role = options.role === 'to' ? 'to' : 'from';
    var chosen = options.chosen || {}, legs = options.legs || [], index = Number(options.legIndex) || 0;
    var opposite = role === 'from' ? chosen.to : chosen.from;
    var group;
    if (index >= 1 && role === 'from' && legs[index - 1] && legs[index - 1].to) group = sameCityCodes(legs[index - 1].to);
    else if (index >= 1 && role === 'to' && legs[0] && legs[0].from) group = sameCityCodes(legs[0].from);
    else if (role === 'to' && chosen.from && sameCityCodes('CAI').indexOf(chosen.from) < 0) group = ['CAI', 'SPX', 'HBE'];
    else group = role === 'from' ? DEFAULT_FROM.slice() : DEFAULT_TO.slice();
    var recent = uniqueCodes((options.recent || []).slice(-5).reverse());
    var promoted = recent.filter(function (code) { return group.indexOf(code) >= 0; });
    var ordered = uniqueCodes(promoted.concat(group, role === 'from' ? DEFAULT_FROM : DEFAULT_TO, AIRPORTS.map(function (a) { return a.code; })))
      .filter(function (code) { return code !== opposite; });
    var query = normalizeAr(options.query || '').toLowerCase();
    if (!query) return ordered.map(airportByCode);
    function rank(a) {
      var code = a.code.toLowerCase(), name = normalizeAr(a.ar).toLowerCase();
      var aliases = (a.aliases || []).map(function (v) { return normalizeAr(v).toLowerCase(); });
      if (code === query) return 0;
      if (code.indexOf(query) === 0) return 1;
      if (name.indexOf(query) === 0 || aliases.some(function (v) { return v.indexOf(query) === 0; })) return 2;
      if (name.indexOf(query) >= 0 || aliases.some(function (v) { return v.indexOf(query) >= 0; })) return 3;
      return 99;
    }
    return ordered.map(airportByCode).filter(function (a) { return rank(a) < 99; })
      .sort(function (a, b) { return rank(a) - rank(b) || ordered.indexOf(a.code) - ordered.indexOf(b.code); });
  }

  var SUMMARY_LINES = [
    'تمام يا فندم، رحلتك كده 👇', 'حلو، دي رحلتك زي ما فهمتها 👇',
    'جميل، بصّة أخيرة على رحلتك 👇', 'تمام، راجع تفاصيل رحلتك كده 👇',
    'كده الصورة كاملة، دي تفاصيل رحلتك 👇', 'قبل ما نبدأ، رحلتك بالشكل ده 👇'
  ];
  function summaryOneLiner(seed) {
    var text = String(seed == null ? '' : seed), hash = 0;
    for (var i = 0; i < text.length; i += 1) hash = ((hash * 31) + text.charCodeAt(i)) >>> 0;
    return SUMMARY_LINES[hash % SUMMARY_LINES.length];
  }

  // 1-2 letter / symbol-only messages ("ام", "؟", "ok") get a light nudge instead of an "I did not understand" error.
  function isTinyText(text) {
    var t = normalizeAr(String(text || '')).replace(/[\s.,!?؟،:;\-_*#]+/g, '');
    return t.length <= 2;
  }
  // Edit intents at the summary step: "غيّر التاريخ", "عدل الوجهة", "الركاب". Returns the step to jump to, or null.
  function editIntent(text) {
    var t = normalizeAr(String(text || ''));
    if (!/(غير|عدل|بدل|تعديل|تغيير)/.test(t)) return null;
    if (/(تاريخ|ميعاد|موعد|السفر|الذهاب)/.test(t) && !/(رجوع|عوده|العوده)/.test(t)) return 'date';
    if (/(رجوع|عوده)/.test(t)) return 'dateBack';
    if (/(وجهه|الوجهه|مطار الوصول|الى|رايح)/.test(t)) return 'to';
    if (/(مطار|من|مغادره|طالع)/.test(t)) return 'from';
    if (/(ركاب|مسافر|عدد|شخص|اشخاص)/.test(t)) return 'pax';
    if (/(درجه|الدرجه|اقتصادي|سياحيه|بيزنس)/.test(t)) return 'cabin';
    return null;
  }

  function countPhrase(n) {
    if (n === 1) return 'اختيار واحد'; if (n === 2) return 'اختيارين';
    return n + (n <= 10 ? ' اختيارات' : ' اختيار');
  }
  function paxPhrase(s) {
    var n = (s.adults || 0) + (s.children || 0) + (s.infants || 0);
    return n === 1 ? 'مسافر واحد' : (n === 2 ? 'مسافرين' : n + (n <= 10 ? ' مسافرين' : ' مسافر'));
  }
  // True only if EVERY returned option says it is direct (data-driven, never assumed).
  function allDirect(results) {
    return !!(results && results.length) && results.every(function (r) { return /^(مباشر|direct|0)$/i.test(String(r.stops == null ? '' : r.stops).trim()); });
  }

  // Result-view helpers deliberately keep the backend strings untouched.  The
  // numeric value is used for ordering only; the UI always renders priceText.
  function priceValue(result) {
    var text = normalizeAr(result && result.priceText).replace(/[,،\s]/g, '');
    var matches = text.match(/\d+(?:\.\d+)?/g);
    if (!matches || !matches.length) return Infinity;
    return Number(matches[0]);
  }
  /* "9:25 صباحًا" / "5:40 العصر" are the system's own labels; the Arabic period decides AM/PM. */
  function clockMinutes(text) {
    var t = normalizeAr(text);
    var m = /(\d{1,2}):(\d{2})\s*(\S+)?/.exec(t);
    if (!m) return Infinity;
    var h = Number(m[1]), word = m[3] || '';
    if (/ظهر|عصر|مغرب|عشاء|ليل|مساء/.test(word)) h = h % 12 + 12;
    else if (/صباح|فجر/.test(word)) h = h % 12;
    return h * 60 + Number(m[2]);
  }
  function firstLeg(result) { return result && Array.isArray(result.legs) && result.legs.length ? result.legs[0] : result || {}; }
  function legMinutes(leg) {
    var at = /T(\d{2}):(\d{2})/.exec(String(leg && leg.departAt || ''));
    return at ? Number(at[1]) * 60 + Number(at[2]) : clockMinutes(leg && (leg.depart || leg.dep) || '');
  }
  function timeValue(result) { return legMinutes(firstLeg(result)); }
  function departKey(result) {
    var leg = firstLeg(result), day = String(leg.departAt || leg.date || '').slice(0, 10), mins = timeValue(result);
    return day + ' ' + (mins === Infinity ? '9999' : String(10000 + mins));
  }
  /* "أبكر وصولًا" — reads the same first-leg arrival clock already shown on the card, never a
     second resolution of arrival time. */
  function arriveMinutes(result) { return clockMinutes(firstLeg(result) && firstLeg(result).arrive || ''); }
  function arriveKey(result) {
    var leg = firstLeg(result), day = String(leg.departAt || leg.date || '').slice(0, 10), mins = arriveMinutes(result);
    return day + ' ' + (mins === Infinity ? '9999' : String(10000 + mins));
  }
  /* Total journey duration — ONLY when every leg carries a real durationMin; a result missing any
     leg's duration sorts/filters last rather than guessing a number (never invent unavailable data). */
  function totalDurationMin(result) {
    var legs = result && Array.isArray(result.legs) && result.legs.length ? result.legs : [result || {}];
    var sum = 0;
    for (var i = 0; i < legs.length; i += 1) {
      var d = legs[i] && legs[i].durationMin;
      if (typeof d !== 'number' || !(d > 0)) return Infinity;
      sum += d;
    }
    return sum;
  }
  function hasFilterableDuration(results) { return (results || []).some(function (r) { return totalDurationMin(r) !== Infinity; }); }
  function resultIsDirect(result) {
    var legs = result && Array.isArray(result.legs) && result.legs.length ? result.legs : [result || {}];
    return legs.every(function (leg) { return typeof leg.isDirect === 'boolean' ? leg.isDirect : /^(مباشر|direct|0)$/i.test(String(leg.stops == null ? '' : leg.stops).trim()); });
  }
  /* Structured stop count (2026-12-20 owner spec) — distinguishes "one transit" from "two or
     more" ONLY where the backend gives a real per-leg stopCount; otherwise this stays null and
     the caller falls back to the plain direct/non-direct split rather than inventing a count. */
  function resultStopCount(result) {
    var legs = result && Array.isArray(result.legs) && result.legs.length ? result.legs : [result || {}];
    var total = 0;
    for (var i = 0; i < legs.length; i += 1) {
      var n = legs[i] && legs[i].stopCount;
      if (typeof n !== 'number' || !(n >= 0)) return null;
      total += n;
    }
    return total;
  }
  function hasExactStopCounts(results) { return (results || []).every(function (r) { return resultStopCount(r) !== null; }); }
  function resultAirlines(results) {
    var seen = Object.create(null), out = [];
    (results || []).forEach(function (result) {
      var airline = String(result && result.airline || '').trim();
      if (airline && !seen[airline]) { seen[airline] = true; out.push(airline); }
    });
    return out;
  }
  function filterSortResults(results, view) {
    view = view || {};
    var airlines = Array.isArray(view.airlines) ? view.airlines : [];
    var indexed = (results || []).map(function (result, index) { return { result: result, index: index }; });
    indexed = indexed.filter(function (row) {
      if (view.stops === 'direct' && !resultIsDirect(row.result)) return false;
      if (view.stops === 'stops' && resultIsDirect(row.result)) return false;
      return !airlines.length || airlines.indexOf(String(row.result.airline || '')) >= 0;
    });
    if (view.sort === 'price') indexed.sort(function (a, b) { return priceValue(a.result) - priceValue(b.result) || a.index - b.index; });
    else if (view.sort === 'depart') indexed.sort(function (a, b) { return timeValue(a.result) - timeValue(b.result) || a.index - b.index; });
    return indexed.map(function (row) { return row.result; });
  }
  /* ---- The owner's ORIGINAL refine options after the results (bot menu 11-14, 21-29, 31-39, 41-49, 51+).
     Ported from the orchestrator's filterEngine/searchFormatter: same wording, time buckets and closest-match rule. */
  var BUCKET_ORDER = ['b31', 'b32', 'b33', 'b34', 'b35', 'b36', 'b37', 'b38', 'b39'];
  var SUMMER_STARTS = [0, 60, 240, 360, 720, 960, 1140, 1260, 1380];
  var WINTER_STARTS = [0, 60, 180, 300, 660, 900, 1080, 1200, 1320];
  var SUMMER_LABELS = ['ليلاً (12:00 ← 01:00)', 'صباحاً (01:00 ← 04:00)', 'فجراً (04:00 ← 06:00)', 'صباحاً (06:00 ← 12:00)', 'ظهراً (12:00 ← 04:00)', 'عصراً (04:00 ← 07:00)', 'المغرب (07:00 ← 09:00)', 'العشاء (09:00 ← 11:00)', 'ليلاً (11:00 ← 12:00)'];
  var WINTER_LABELS = ['ليلاً (12:00 ← 01:00)', 'صباحاً (01:00 ← 03:00)', 'فجراً (03:00 ← 05:00)', 'صباحاً (05:00 ← 11:00)', 'ظهراً (11:00 ← 03:00)', 'عصراً (03:00 ← 06:00)', 'المغرب (06:00 ← 08:00)', 'العشاء (08:00 ← 10:00)', 'ليلاً (10:00 ← 12:00)'];
  var BUCKET_SHORT = ['الليل (بعد منتصف الليل)', 'الصبح الباكر', 'الفجر', 'الصبح', 'الظهر', 'العصر', 'المغرب', 'العشاء', 'الليل'];
  function isSummer(month) { return !month || (month >= 5 && month <= 10); }
  function bucketLabel(key, month) { return (isSummer(month) ? SUMMER_LABELS : WINTER_LABELS)[BUCKET_ORDER.indexOf(key)] || key; }
  function bucketOf(mins, month) {
    var starts = isSummer(month) ? SUMMER_STARTS : WINTER_STARTS;
    for (var i = starts.length - 1; i >= 0; i -= 1) if (mins >= starts[i]) return BUCKET_ORDER[i];
    return 'b31';
  }
  function legMonth(leg) { var m = /^\d{4}-(\d{2})/.exec(String(leg && (leg.departAt || leg.date) || '')); return m ? Number(m[1]) : null; }
  function legBucket(result, index) {
    var leg = result && result.legs && result.legs[index]; if (!leg) return null;
    var mins = legMinutes(leg); return mins === Infinity ? null : bucketOf(mins, legMonth(leg));
  }
  /* Price-range options (2026-12-20 owner spec) — generated fresh from the actual priceValue()
     spread of the CURRENT result set (the same final, already-marked-up priceText every card
     shows), never a hardcoded bracket list. Two rounded thresholds at roughly the 1/3 and 2/3
     points of the spread, each kept only when it actually narrows the set (not all, not none). */
  function roundPrice(v) {
    var step = v < 2000 ? 50 : v < 10000 ? 250 : 500;
    return Math.ceil(v / step) * step;
  }
  function priceRangeOptions(results) {
    var values = (results || []).map(priceValue).filter(function (v) { return v !== Infinity; }).sort(function (a, b) { return a - b; });
    if (values.length < 2 || values[0] === values[values.length - 1]) return [];
    var min = values[0], max = values[values.length - 1];
    var candidates = [min + (max - min) / 3, min + (max - min) * 2 / 3];
    var seen = Object.create(null), out = [];
    candidates.forEach(function (v) {
      var r = roundPrice(v);
      if (seen[r]) return;
      var count = values.filter(function (x) { return x <= r; }).length;
      if (count > 0 && count < values.length) { seen[r] = true; out.push({ maxPrice: r, count: count }); }
    });
    return out;
  }
  function hasFilterablePrice(results) { return priceRangeOptions(results).length > 0; }
  /* Verified airport filters (2026-12-20 owner spec) — ONLY the backend's structured, resolver-
     verified codes (leg.airports), never a city-name guess. Shown only when the current result
     set actually has 2+ distinct values for that role+direction (a "meaningful difference"); a
     single shared airport across every result offers nothing to filter by. */
  function airportsForDirection(result, direction) {
    return legsForBaggageDirection(result, direction).map(function (l) { return l && l.airports; }).filter(Boolean);
  }
  function airportRoleOptions(results, direction, role) {
    var counts = Object.create(null), order = [], names = Object.create(null);
    (results || []).forEach(function (r) {
      var codes = Object.create(null);
      airportsForDirection(r, direction).forEach(function (a) {
        if (role === 'transit') (a.transit || []).forEach(function (t) { if (t && t.code) codes[t.code] = t.name; });
        else if (a[role] && a[role].code) codes[a[role].code] = a[role].name;
      });
      Object.keys(codes).forEach(function (code) {
        if (!(code in counts)) { counts[code] = 0; order.push(code); names[code] = codes[code]; }
        counts[code] += 1;
      });
    });
    if (order.length < 2) return [];
    return order.sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); })
      .map(function (code) { return { code: code, name: names[code], count: counts[code] }; });
  }
  var AIRPORT_ROLES = ['from', 'to', 'transit'];
  function hasFilterableAirports(results, direction) {
    return AIRPORT_ROLES.some(function (role) { return airportRoleOptions(results, direction, role).length > 0; });
  }
  function matchesAirportFilter(result, direction, role, code) {
    if (!code) return true;
    return airportsForDirection(result, direction).some(function (a) {
      if (role === 'transit') return (a.transit || []).some(function (t) { return t && t.code === code; });
      return a[role] && a[role].code === code;
    });
  }
  function airlineKey(result) { return String(result && (result.airlineCode || result.airline) || ''); }
  function airlineList(results) {
    var seen = Object.create(null), out = [];
    byRank(results).forEach(function (r) {
      var key = airlineKey(r); if (!key) return;
      if (!seen[key]) { seen[key] = { key: key, code: r.airlineCode || '', name: r.airline || key, count: 0 }; out.push(seen[key]); }
      seen[key].count += 1;
    });
    return out;
  }
  function byRank(results) {
    return (results || []).map(function (r, i) { return { r: r, k: typeof r.rank === 'number' ? r.rank : i, i: i }; })
      .sort(function (a, b) { return a.k - b.k || a.i - b.i; }).map(function (x) { return x.r; });
  }
  function emptyFilters() {
    return { airlines: [], stops: null, outbound: null, ret: null, legs: {}, baggage: null, baggageDirection: 'all', maxPrice: null, maxDurationMin: null,
      airportDirection: 'all', airportFrom: null, airportTo: null, airportTransit: null };
  }
  function filtersActive(f) {
    return !!(f && (f.airlines.length || f.stops || f.outbound || f.ret || Object.keys(f.legs).length || f.baggage || f.maxPrice || f.maxDurationMin
      || f.airportFrom || f.airportTo || f.airportTransit));
  }
  /* f.stops: 'direct' | 'transit' (legacy "any transit", kept when exact counts are unavailable) |
     'transit1' | 'transit2plus' (only offered when every result carries a real structured
     stopCount). */
  function matchesStopsFilter(result, value) {
    if (value === 'direct') return resultIsDirect(result);
    if (value === 'transit') return !resultIsDirect(result);
    var n = resultStopCount(result);
    if (n === null) return false;
    if (value === 'transit1') return n === 1;
    if (value === 'transit2plus') return n >= 2;
    return true;
  }

  /* 2026-12-20 (owner spec) — baggage is now the STRUCTURED field the backend sanitizes from the
     canonical @alameen/baggage allowance (flight.legs[i].baggage = {checkedPresent,checkedKg,
     checkedPieces,cabinKg}), never regex-parsed from display text. `checkedKg` is the PER-PIECE
     weight — 2 pieces of 23 kg is {checkedPieces:2, checkedKg:23}, never summed to 46. There is no
     "unknown" option and no minimum-weight filter: a leg whose allowance is unresolved
     (checkedPresent === null) simply never matches 'has'/'cabin'/an exact id, and the result stays
     visible only when no restrictive baggage filter is active. */
  function baggageOptionId(pieces, kg) { return 'checked:' + pieces + 'x' + kg; }
  var BAGGAGE_EXACT_RE = /^checked:(\d+)x(\d+(?:\.\d+)?)$/;

  function legsForBaggageDirection(result, direction) {
    var legs = (result && Array.isArray(result.legs) && result.legs.length) ? result.legs : [result || {}];
    if (!direction || direction === 'all') return legs;
    var m = /^leg(\d+)$/.exec(direction);
    if (!m) return legs;
    var leg = legs[Number(m[1])];
    return leg ? [leg] : [];
  }
  function matchesBaggageOption(id, leg) {
    var b = leg && leg.baggage;
    if (!b) return false;
    if (id === 'has') return b.checkedPresent === true;
    if (id === 'cabin') return b.checkedPresent === false;
    var m = BAGGAGE_EXACT_RE.exec(id);
    if (!m) return false;
    return b.checkedPresent === true && b.checkedPieces === Number(m[1]) && b.checkedKg === Number(m[2]);
  }
  /* The direction tabs to offer — empty (hidden) unless at least one result has 2+ legs. Labels
     reuse the backend's own Arabic leg labels (الذهاب/العودة/رحلة N) so the website never
     re-derives direction wording of its own. */
  function baggageDirectionOptions(results) {
    var maxLegs = 0;
    (results || []).forEach(function (r) { var n = (r.legs || []).length; if (n > maxLegs) maxLegs = n; });
    if (maxLegs <= 1) return [];
    var out = [{ id: 'all', label: 'كل الرحلة' }];
    for (var i = 0; i < maxLegs; i += 1) {
      var label = null;
      (results || []).some(function (r) { if (r.legs && r.legs[i] && r.legs[i].label) { label = r.legs[i].label; return true; } return false; });
      out.push({ id: 'leg' + i, label: label || ('رحلة ' + (i + 1)) });
    }
    return out;
  }
  /* Exact allowances actually present (for the chosen direction) across the CURRENT result set —
     generated fresh every render, never a hardcoded list. Counted once per result even when
     direction==='all' spans several legs that happen to match the same id. */
  // Owner report 2026-12-21: an option must only be offered if picking it will actually keep at
  // least one result — so a result counts toward an id here ONLY when every leg in the chosen
  // direction shares that SAME id, exactly the condition applyFlightFilters enforces below. A
  // result with mixed legs (e.g. outbound 23kg, return cabin-only) contributes to no exact id
  // under 'all', since no single weight choice would satisfy "every relevant leg".
  function baggageExactOptions(results, direction) {
    var counts = Object.create(null), order = [];
    (results || []).forEach(function (r) {
      var legs = legsForBaggageDirection(r, direction);
      if (!legs.length) return;
      var id = null, agree = true;
      legs.forEach(function (leg) {
        var b = leg && leg.baggage;
        if (!b || b.checkedPresent !== true || b.checkedKg == null || b.checkedPieces == null) { agree = false; return; }
        var legId = baggageOptionId(b.checkedPieces, b.checkedKg);
        if (id === null) id = legId; else if (id !== legId) agree = false;
      });
      if (!agree || id === null) return;
      if (!(id in counts)) { counts[id] = 0; order.push(id); }
      counts[id] += 1;
    });
    return order.sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); }).map(function (id) {
      var m = BAGGAGE_EXACT_RE.exec(id), pieces = Number(m[1]), kg = Number(m[2]);
      return { id: id, label: pieces > 1 ? (pieces + ' × ' + kg + ' كجم') : (kg + ' كجم'), count: counts[id] };
    });
  }
  function closestMatch(list, wanted, legIndex) {
    var scored = list.map(function (r) { var b = legBucket(r, legIndex); return { r: r, b: b || 'b39', d: b ? Math.abs(BUCKET_ORDER.indexOf(b) - BUCKET_ORDER.indexOf(wanted)) : 99 }; });
    if (!scored.length) return { list: [], note: null };
    var min = Math.min.apply(null, scored.map(function (s) { return s.d; }));
    var near = scored.filter(function (s) { return s.d === min; });
    var month = legMonth(near[0].r.legs && near[0].r.legs[legIndex]);
    return { list: near.map(function (s) { return s.r; }), note: '⚠️ ما لقيناش رحلات في وقت ' + BUCKET_SHORT[BUCKET_ORDER.indexOf(wanted)] + '.\nأقرب وقت متاح: ' + bucketLabel(near[0].b, month) };
  }
  function applyFlightFilters(results, f) {
    var list = byRank(results);
    if (f.airlines.length) list = list.filter(function (r) { return f.airlines.indexOf(airlineKey(r)) >= 0; });
    if (f.stops) list = list.filter(function (r) { return matchesStopsFilter(r, f.stops); });
    if (f.maxPrice) list = list.filter(function (r) { return priceValue(r) <= f.maxPrice; });
    if (f.maxDurationMin) list = list.filter(function (r) { return totalDurationMin(r) <= f.maxDurationMin; });
    if (f.airportFrom) list = list.filter(function (r) { return matchesAirportFilter(r, f.airportDirection, 'from', f.airportFrom); });
    if (f.airportTo) list = list.filter(function (r) { return matchesAirportFilter(r, f.airportDirection, 'to', f.airportTo); });
    if (f.airportTransit) list = list.filter(function (r) { return matchesAirportFilter(r, f.airportDirection, 'transit', f.airportTransit); });
    if (f.baggage) list = list.filter(function (r) {
      // Every relevant leg/segment must satisfy the filter — never the max across legs:
      // outbound 23 kg + return cabin-only must NOT match "checked included" for the whole trip.
      var legs = legsForBaggageDirection(r, f.baggageDirection);
      if (!legs.length) return false;
      for (var i = 0; i < legs.length; i += 1) if (!matchesBaggageOption(f.baggage, legs[i])) return false;
      return true;
    });
    var times = [];
    if (f.outbound) times.push([0, f.outbound]);
    if (f.ret) times.push([1, f.ret]);
    Object.keys(f.legs).forEach(function (i) { times.push([Number(i), f.legs[i]]); });
    for (var t = 0; t < times.length; t += 1) {
      var index = times[t][0], wanted = times[t][1];
      var matched = list.filter(function (r) { return legBucket(r, index) === wanted; });
      if (matched.length) list = matched; else return closestMatch(list, wanted, index);
    }
    return { list: list, note: null };
  }
  /* Untouched view = the system's own order (its best options first). Any filter or sort works on ALL results. */
  function viewResults(results, view) {
    var f = view.filters, plain = !filtersActive(f) && view.sort === 'recommended';
    if (plain) return { list: (results || []).slice(), note: null };
    var out = applyFlightFilters(results, f);
    var list = out.list.map(function (r, i) { return { r: r, i: i }; });
    if (view.sort === 'price') list.sort(function (a, b) { return priceValue(a.r) - priceValue(b.r) || a.i - b.i; });
    else if (view.sort === 'depart') list.sort(function (a, b) { return departKey(a.r) < departKey(b.r) ? -1 : departKey(a.r) > departKey(b.r) ? 1 : a.i - b.i; });
    else if (view.sort === 'arrive') list.sort(function (a, b) { return arriveKey(a.r) < arriveKey(b.r) ? -1 : arriveKey(a.r) > arriveKey(b.r) ? 1 : a.i - b.i; });
    else if (view.sort === 'duration') list.sort(function (a, b) { return totalDurationMin(a.r) - totalDurationMin(b.r) || a.i - b.i; });
    return { list: list.map(function (x) { return x.r; }), note: out.note };
  }
  function firstPage(results) { var best = (results || []).filter(function (r) { return r.best; }).length; return best || Math.min(5, (results || []).length); }
  function hasMixedStops(results) { var d = (results || []).filter(resultIsDirect).length; return d > 0 && d < results.length; }
  function flightCount(n) { return n === 1 ? 'رحلة واحدة' : n === 2 ? 'رحلتين' : n <= 10 ? n + ' رحلات' : n + ' رحلة'; }
  function resultsHeading(state, results) {
    var arrow = state.tripType === 'roundtrip' ? ' ↔ ' : ' ← ', lines = [], title;
    if (state.tripType === 'multicity') {
      title = '🔍 رحلة متعددة المدن';
      (state.legs || []).forEach(function (l, i) { lines.push('📅 الرحلة ' + (i + 1) + ': ' + l.date); lines.push('📍 ' + airportName(l.from) + ' ← ' + airportName(l.to)); });
    } else {
      title = '🔍 ' + airportName(state.from) + arrow + airportName(state.to);
      if (state.tripType === 'roundtrip') { lines.push('📅 الذهاب: ' + state.date); lines.push('📅 العودة: ' + state.dateBack); }
      else if (state.date) lines.push('📅 يوم ' + state.date);
    }
    var pax = [(state.adults || 1) + ' بالغ'];
    if (state.children > 0) pax.push(state.children + ' أطفال');
    if (state.infants > 0) pax.push(state.infants + ' رضع');
    lines.push(pax.join('، '));
    var total = (results || []).length;
    var count = total <= firstPage(results) ? 'دي كل النتايج المتاحة — ' + flightCount(total) + '.' : 'عرضنا لك أفضل الاختيارات المتاحة حاليًا.';
    return { title: title, lines: lines, count: count };
  }
  // Same "will this option actually leave a result" guard as baggageExactOptions, for the two
  // broad options ('has' = some checked bag included, 'cabin' = cabin-only) — owner report
  // 2026-12-21: never offer a choice that is guaranteed to filter down to zero.
  function baggageBroadOptionCount(results, direction, id) {
    var n = 0;
    (results || []).forEach(function (r) {
      var legs = legsForBaggageDirection(r, direction);
      if (legs.length && legs.every(function (leg) { return matchesBaggageOption(id, leg); })) n += 1;
    });
    return n;
  }
  /* Whether baggage filtering is worth offering at all for this result set — at least one leg
     somewhere has a resolved (non-unknown) checked allowance. */
  function hasFilterableBaggage(results) {
    return (results || []).some(function (r) {
      return ((Array.isArray(r.legs) && r.legs.length) ? r.legs : [r]).some(function (l) { return l && l.baggage && l.baggage.checkedPresent !== null; });
    });
  }
  function baggageFilterLabel(id) {
    if (id === 'has') return 'تشمل حقيبة شحن';
    if (id === 'cabin') return 'كابينة فقط';
    var m = BAGGAGE_EXACT_RE.exec(id || '');
    if (!m) return null;
    var pieces = Number(m[1]), kg = Number(m[2]);
    return pieces > 1 ? (pieces + ' × ' + kg + ' كجم') : (kg + ' كجم');
  }
  function stopsFilterLabel(value) {
    if (value === 'direct') return '🟢 مباشر بس';
    if (value === 'transit1') return '🔵 ترانزيت واحد';
    if (value === 'transit2plus') return '🔵 ترانزيت مرتين أو أكتر';
    return '🔵 ترانزيت بس';
  }
  function filteredHeading(f, results, month) {
    var names = airlineList(results).filter(function (a) { return f.airlines.indexOf(a.key) >= 0; }).map(function (a) { return a.name; });
    var times = f.outbound || f.ret || Object.keys(f.legs).length;
    var extra = f.maxPrice || f.maxDurationMin || f.airportFrom || f.airportTo || f.airportTransit;
    if (f.airlines.length === 1 && !f.stops && !times && !extra) return '🔍 رحلات ' + names[0] + ' من نفس البحث';
    if (!f.airlines.length && !times && f.stops && !extra) return stopsFilterLabel(f.stops).replace(/^🟢 |^🔵 /, '🔍 ') + ' من نفس البحث';
    if (!f.airlines.length && !times && !f.stops && !extra && f.baggage) return '🔍 رحلات بأمتعة: ' + baggageFilterLabel(f.baggage);
    var parts = [];
    if (names.length) parts.push('✈️ ' + names.join('، '));
    if (f.stops) parts.push(stopsFilterLabel(f.stops));
    if (f.outbound) parts.push('🕘 ذهاب: ' + bucketLabel(f.outbound, month));
    if (f.ret) parts.push('🕘 عودة: ' + bucketLabel(f.ret, month));
    Object.keys(f.legs).forEach(function (i) { parts.push('🕘 رحلة ' + (Number(i) + 1) + ': ' + bucketLabel(f.legs[i], month)); });
    if (f.baggage) parts.push('🧳 ' + baggageFilterLabel(f.baggage));
    if (f.maxPrice) parts.push('💰 حد أقصى ' + f.maxPrice);
    if (f.maxDurationMin) parts.push('⏱️ حد أقصى ' + duration(f.maxDurationMin));
    if (f.airportFrom) parts.push('📍 مغادرة: ' + f.airportFrom);
    if (f.airportTo) parts.push('🛬 وصول: ' + f.airportTo);
    if (f.airportTransit) parts.push('🔁 ترانزيت: ' + f.airportTransit);
    return '🔍 نتايج مفلترة' + (parts.length ? ' — ' + parts.join(' | ') : '');
  }
  function duration(mins) { if (!(mins > 0)) return ''; var h = Math.floor(mins / 60), m = mins % 60; return (h ? h + 'س' : '') + (h && m ? ' ' : '') + (m ? m + 'د' : ''); }
  function commandText(value) { return normalizeAr(String(value || '').replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })).replace(/\s+/g, ''); }
  /* WhatsApp bold is presentation, not copy. Only complete pairs are removed. */
  function stripWhatsAppBold(text) {
    return String(text == null ? '' : text).replace(/\*([^*\r\n]+)\*/g, '$1');
  }
  function resultAirlineCode(name) {
    var names = [['flynas', 'XY'], ['flyadeal', 'F3'], ['Saudia', 'SV'], ['EgyptAir', 'MS'], ['Nile Air', 'NP'], ['Nesma', 'NE'], ['Air Cairo', 'SM'], ['Emirates', 'EK'], ['Qatar', 'QR'], ['flydubai', 'FZ'], ['Air Arabia', 'G9'], ['العربية للطيران', 'G9'], ['Jazeera', 'J9'], ['Kuwait Airways', 'KU'], ['Gulf Air', 'GF'], ['Oman Air', 'WY'], ['Royal Jordanian', 'RJ'], ['Middle East', 'ME'], ['Turkish', 'TK'], ['Pegasus', 'PC'], ['Etihad', 'EY'], ['Riyadh Air', 'RX']];
    var hit = names.find(function (item) { return String(name || '').indexOf(item[0]) >= 0; });
    return hit ? hit[1] : '';
  }
  /* Parse the assistant's WhatsApp flight blocks without changing its wording. */
  function parseResultsText(text) {
    var lines = stripWhatsAppBold(text).replace(/\u200f/g, '').split(/\r?\n/);
    var header = /^📌\s*(.+?)\s+—\s+\(([^)]+)\)\s*$/;
    var starts = [];
    lines.forEach(function (line, index) { if (header.test(line)) starts.push(index); });
    if (!starts.length) return null;
    var flights = starts.map(function (start, flightIndex) {
      var match = header.exec(lines[start]), limit = flightIndex + 1 < starts.length ? starts[flightIndex + 1] : lines.length;
      var body = lines.slice(start + 1, limit), separator = body.findIndex(function (line) { return /^─{3,}\s*$/.test(line); });
      if (separator >= 0) body = body.slice(0, separator);
      while (body.length && !body[body.length - 1].trim()) body.pop();
      var flight = { id: match[2], airline: match[1], flightNo: match[2], airlineCode: resultAirlineCode(match[1]), priceText: '', baggageText: '', fareOptionsText: '', warnings: [], legs: [] };
      var leg = { date: '', route: '', stops: '', depart: '', arrive: '' }, baggage = [];
      body.forEach(function (line) {
        if (!line.trim()) return;
        var value = line.slice(2).trim();
        if ((line.indexOf('📅') === 0 && leg.date) || (line.indexOf('📍') === 0 && leg.route)) {
          flight.legs.push(leg);
          leg = { date: '', route: '', stops: '', depart: '', arrive: '' };
        }
        if (line.indexOf('📅') === 0) leg.date = value;
        else if (line.indexOf('📍') === 0) leg.route = value;
        else if (line.indexOf('🧭') === 0) leg.stops = value;
        else if (line.indexOf('⏰') === 0) {
          var times = value.split(/\s+←\s+/); leg.depart = times.shift() || ''; leg.arrive = times.join(' ← ');
        } else if (line.indexOf('🧳') === 0 || line.indexOf('🎒') === 0) baggage.push(line);
        else if (line.indexOf('💰') === 0) flight.priceText = value;
        else flight.warnings.push(line);
      });
      flight.baggageText = baggage.join('\n');
      // No 💰 line (e.g. flyadeal/flynas): the total is already written at the end of the baggage line («… = 7,417ج»).
      if (!flight.priceText) { var total = /=\s*([\d.,]+\s*ج\S*)\s*$/.exec(baggage.join(' ')); if (total) flight.priceText = total[1]; }
      flight.legs.push(leg);
      leg = flight.legs[0];
      var route = leg.route.split(/\s+←\s+/); flight.from = route[0] || ''; flight.to = route.slice(1).join(' ← '); flight.dep = leg.depart; flight.arr = leg.arrive; flight.stops = leg.stops;
      return flight;
    });
    var lastStart = starts[starts.length - 1], lastSeparator = -1;
    for (var i = lastStart + 1; i < lines.length; i += 1) if (/^─{3,}\s*$/.test(lines[i])) { lastSeparator = i; break; }
    var tail = lastSeparator >= 0 ? lines.slice(lastSeparator + 1) : [];
    while (tail.length && !tail[0].trim()) tail.shift();
    while (tail.length && !tail[tail.length - 1].trim()) tail.pop();
    var intro = lines.slice(0, starts[0]);
    while (intro.length && !intro[intro.length - 1].trim()) intro.pop();
    return { intro: intro, flights: flights, tail: tail };
  }
  /* "اختار رقم الخدمة" rows of the live menu: [{num, label}] */
  /* «N)» lines count only in a flight-results tail (allowParen); everywhere else a menu row is «N - label». */
  function parseMenu(text, allowParen) {
    var rows = [], row = allowParen ? /^\s*(\d{1,3}|#)\s*(?:-|\))\s*(.+?)\s*$/ : /^\s*(\d{1,3}|#)\s*-\s*(.+?)\s*$/;
    String(text || '').replace(/\u200f/g, '').split('\n').forEach(function (line) { var m = row.exec(line); if (m && m[1] !== '99') rows.push({ num: m[1], label: stripWhatsAppBold(m[2]) }); });
    return rows;
  }
  // Lines shown as buttons are removed from the bubble (owner 12-19: no text that repeats the buttons).
  function withoutMenuLines(lines, allowParen, dropCodeHint) {
    var row = allowParen ? /^\s*(\d{1,3}|#)\s*(?:-|\))\s*(.+?)\s*$/ : /^\s*(\d{1,3}|#)\s*-\s*(.+?)\s*$/;
    return (lines || []).filter(function (line) {
      var clean = String(line || '').replace(/\u200f/g, '');
      var m = row.exec(clean); if (m && m[1] !== '99') return false;
      if (dropCodeHint && /ابعت كود الرحلة/.test(clean)) return false;
      return true;
    }).join('\n').trim().split('\n').filter(function (line, i, all) { return all.length > 1 || line.trim(); });
  }
  // Owner 12-19: on the website every "type X" instruction from the bot becomes a button. Display only: the value sent is what the bot expects.
  var STAFF_LABEL = 'التواصل مع فريقنا';
  var BUTTONS_HINT = 'اختار من الأزرار اللي تحت 👇';
  function siteWording(text) {
    return String(text || '').replace(/موظف من المكتب/g, 'حد من فريقنا').replace(/ل(?:ل)?موظف/g, 'لفريقنا').replace(/مع موظف/g, 'مع فريقنا').replace(/موظف/g, 'فريقنا');
  }
  function splitInlineMenu(line) {
    var re = /(?:^|\s)(\d{1,3}|#)-\s/g, starts = [], m;
    while ((m = re.exec(line))) starts.push(m.index + (/\s/.test(line.charAt(m.index)) ? 1 : 0));
    if (starts.length < 2) return [line];
    var out = [], head = line.slice(0, starts[0]).trim();
    if (head) out.push(head);
    starts.forEach(function (start, i) { out.push(line.slice(start, i + 1 < starts.length ? starts[i + 1] : line.length).trim()); });
    return out;
  }
  function keywordAction(purpose, key) {
    if (key === '#') return STAFF_LABEL;
    if (key === 'تم') return 'تأكيد وبدء البحث';
    var p = String(purpose || '').trim().replace(/[:：]\s*$/, '');
    if (/^لل/.test(p)) p = 'ال' + p.slice(2); else if (/^ل/.test(p)) p = p.slice(1);
    return p || key;
  }
  function botReply(text, opts) {
    opts = opts || {};
    var allowParen = !!opts.allowParen, dropCodeHint = !!opts.dropCodeHint;
    var row = allowParen ? /^\s*(\d{1,3}|#)\s*(?:-|\))\s*(.+?)\s*$/ : /^\s*(\d{1,3}|#)\s*-\s*(.+?)\s*$/;
    var lines = [];
    String(text || '').replace(/\u200f/g, '').split('\n').forEach(function (line) { splitInlineMenu(line).forEach(function (l) { lines.push(l); }); });
    var rows = [], keep = [], wantStaff = false, wantMenu = false, hinted = false;
    lines.forEach(function (raw) {
      var line = stripWhatsAppBold(raw), t = line.trim(), m;
      if ((m = row.exec(t))) { if (m[1] !== '99') rows.push({ num: m[1], label: m[1] === '#' ? STAFF_LABEL : stripWhatsAppBold(m[2]) }); return; }
      if ((m = /^(.*?)\s*اكتب\s*:\s*(\S+)\s*$/.exec(t))) { rows.push({ num: m[2], label: keywordAction(m[1], m[2]), keyword: true }); return; }
      if (dropCodeHint && /(ابعت كود الرحلة|ابعت رقم الرحلة)/.test(t)) return;
      var hint = /(اكتب|اضغط)\s*(#|00)/.test(t) || /اختار رقم من \d+ إلى \d+/.test(t) || /(اختر|اختار) رقم من القائمة/.test(t);
      if (hint) {
        if (/#/.test(t)) wantStaff = true;
        if (/00/.test(t)) wantMenu = true;
        if (/(اختار|اختر) رقم/.test(t) && !hinted) { keep.push(BUTTONS_HINT); hinted = true; }
        return;
      }
      keep.push(siteWording(line));
    });
    var has = function (num) { return rows.some(function (r) { return r.num === num; }); };
    {
      if (wantMenu && !has('00')) rows.push({ num: '00', label: 'القائمة الرئيسية' });
      if (wantStaff && !has('#')) rows.push({ num: '#', label: STAFF_LABEL });
    }
    keep = keep.join('\n').trim().split('\n').filter(function (line, i, all) { return all.length > 1 || line.trim(); });
    if (keep.length === 1 && !keep[0].trim()) keep = [];
    // Avoid "اختار من الأزرار" with no buttons.
    if (!rows.length) keep = keep.filter(function (l) { return l !== BUTTONS_HINT; });
    return { lines: keep, rows: rows };
  }
  // Only the real main menu (owner 12-19: sub-menus ending «99- إنهاء / #-» were being swallowed and replaced by the greeting -> customer looped).
  function looksLikeMainMenu(text) { var t = stripWhatsAppBold(String(text || '')); return t.indexOf('اختار رقم الخدمة 👇') >= 0 || /1-\s*✈️\s*حجز \/ تعديل طيران/.test(t); }

  // The ONLY data a staff member receives on handoff: the chosen flight (if any) + the search summary. No names, phones, ID documents.
  // Same rule as the server: 8–15 digits, an Egyptian mobile must be complete. '' = not usable.
  function normalizePhone(value) {
    var latin = String(value || '').replace(/[٠-٩۰-۹]/g, function (d) { return String(d.charCodeAt(0) & 0xf); });
    var compact = latin.replace(/[\s\-().\u200e\u200f]/g, '');
    if (!/^\+?\d{8,15}$/.test(compact)) return '';
    if (/^(\d)\1+$/.test(compact.replace(/\D/g, ''))) return '';
    if (/^01/.test(compact) && !/^01[0125]\d{8}$/.test(compact)) return '';
    return compact;
  }

  function buildHandoffPayload(state, flight, requestId) {
    // A real result is only pointed at: the server writes the airline and price from its own copy.
    var f = flight && flight.real ? { search_id: flight.searchId, result_code: flight.flightNo } : flight ? { id: flight.id, airline: flight.airline, flightNo: flight.flightNo, from: flight.from, to: flight.to, dep: flight.dep, arr: flight.arr, stops: flight.stops, priceText: flight.priceText } : null;
    var multiLegs = state && state.tripType === 'multicity' && Array.isArray(state.legs) ? state.legs : [];
    var pax = validatePax(state || {});
    var hasSummary = !!(state && pax.valid && ['economy', 'business'].indexOf(state.cabin) >= 0 && (
      (state.tripType === 'multicity' && multiLegs.length >= 2 && multiLegs.length <= 6 && multiLegs.every(function (leg, i) { return leg && leg.from && leg.to && leg.date && (!i || leg.date >= multiLegs[i - 1].date); })) ||
      (['oneway', 'roundtrip'].indexOf(state.tripType) >= 0 && state.from && state.to && state.date && (state.tripType !== 'roundtrip' || state.dateBack))
    ));
    var summary = null;
    if (hasSummary) {
      summary = { tripType: state.tripType, from: state.from, to: state.to, date: state.date, dateBack: state.tripType === 'roundtrip' ? (state.dateBack || null) : null,
        passengers: { adults: state.adults || 0, children: state.children || 0, infants: state.infants || 0 }, cabin: state.cabin || null };
      if (state.tripType === 'multicity') {
        summary.legs = (state.legs || []).slice(0, 6).map(function (leg) { return { from: leg.from, to: leg.to, date: leg.date }; });
        if (summary.legs.length) { summary.from = summary.legs[0].from; summary.to = summary.legs[summary.legs.length - 1].to; summary.date = summary.legs[0].date; }
      }
    }
    return {
      request_id: requestId, source: 'website-chat', service: state.service || null,
      chosen_flight: f,
      summary: summary
    };
  }

  function validatePax(pax) {
    var adults = numberOr(pax && pax.adults, 0);
    var children = numberOr(pax && pax.children, 0);
    var infants = numberOr(pax && pax.infants, 0);
    var errors = [];
    if (adults < 1 || adults > 9) errors.push('adults');
    if (children < 0 || children > 8) errors.push('children');
    if (infants < 0 || infants > adults) errors.push('infants');
    if (adults + children > 9) errors.push('total');
    return { valid: errors.length === 0, errors: errors };
  }

  function stepPax(pax, field, delta) {
    var next = {
      adults: numberOr(pax && pax.adults, 1),
      children: numberOr(pax && pax.children, 0),
      infants: numberOr(pax && pax.infants, 0)
    };
    if (['adults', 'children', 'infants'].indexOf(field) < 0) return next;
    next[field] += delta < 0 ? -1 : 1;
    next.adults = Math.max(1, Math.min(9, next.adults));
    next.children = Math.max(0, Math.min(8, next.children));
    if (next.adults + next.children > 9) {
      if (field === 'adults') next.adults = 9 - next.children;
      else next.children = 9 - next.adults;
    }
    next.infants = Math.max(0, Math.min(next.adults, next.infants));
    return next;
  }

  // Airports returned by the resolver join the list so names and summaries work like built-in ones.
  function addAirport(item) {
    if (!item || !/^[A-Z]{3}$/.test(item.code || '') || !item.ar || airportByCode(item.code)) return;
    AIRPORTS.push({ code: item.code, ar: String(item.ar), aliases: [], popular: '' });
  }

  function airportName(code) {
    var airport = AIRPORTS.find(function (item) { return item.code === code; });
    return airport ? airport.ar : (code || '—');
  }

  function buildRequest(state) {
    var request = {
      service: state.service || 'flight', from: state.from || null, to: state.to || null,
      tripType: state.tripType || null, date: state.date || null,
      dateBack: state.tripType === 'roundtrip' ? (state.dateBack || null) : null,
      adults: numberOr(state.adults, 1), children: numberOr(state.children, 0), infants: numberOr(state.infants, 0),
      cabin: state.cabin || null
    };
    if (state.tripType === 'multicity') request.legs = (state.legs || []).map(function (leg) { return { from: leg.from, to: leg.to, date: leg.date }; });
    return request;
  }

  function summaryRows(state) {
    if (state.tripType === 'multicity') {
      var multi = [{ key: 'tripType', label: 'نوع الرحلة', value: 'وجهات متعددة', step: 'tripType' }];
      (state.legs || []).forEach(function (leg, i) {
        multi.push({ key: 'leg' + i, label: 'الرحلة ' + (i + 1), value: airportName(leg.from) + ' ← ' + airportName(leg.to) + ' · ' + prettyDate(leg.date), step: 'multiLeg', legIndex: i });
      });
      multi.push({ key: 'pax', label: '👨‍👩‍👧 المسافرون', value: paxPhrase(state), step: 'pax' });
      multi.push({ key: 'cabin', label: '💺 الدرجة', value: state.cabin === 'business' ? 'رجال أعمال' : 'سياحية', step: 'cabin' });
      return multi;
    }
    var rows = [
      { key: 'tripType', label: 'نوع الرحلة', value: state.tripType === 'roundtrip' ? 'ذهاب وعودة' : 'ذهاب بس', step: 'tripType' },
      { key: 'from', label: 'من', value: airportName(state.from), step: 'from' },
      { key: 'to', label: 'إلى', value: airportName(state.to), step: 'to' },
      { key: 'date', label: 'السفر', value: prettyDate(state.date), step: 'date' }
    ];
    if (state.tripType === 'roundtrip') rows.push({ key: 'dateBack', label: 'الرجوع', value: prettyDate(state.dateBack), step: 'dateBack' });
    rows.push({ key: 'pax', label: '👨‍👩‍👧 المسافرون', value: paxPhrase(state), step: 'pax' });
    rows.push({ key: 'cabin', label: '💺 الدرجة', value: state.cabin === 'business' ? 'رجال أعمال' : 'سياحية', step: 'cabin' });
    return rows;
  }

  function toLegacyInput(kind, payload) {
    if (kind === 'text') return String(payload == null ? '' : payload);
    if (kind === 'handoff') return '#';
    var map = { flight: '1', visa: '2', haramain: '4', handoff: '#' };
    return map[payload] || null;
    // Only the welcome-menu mapping above is verified. Later legacy flight prompts are NOT verified.
  }

  // A menu row's number is its stable identity. Labels are display copy and may
  // legitimately overlap (for example services 2 and 5 both mention visas).
  var SERVICE_VALUE_BY_NUMBER = { '1': 'flight', '2': 'visa', '4': 'haramain', '10': 'umrah', '#': 'handoff' };
  var SERVICE_NUMBER_BY_VALUE = { flight: '1', visa: '2', haramain: '4', umrah: '10', handoff: '#' };
  function serviceValue(number) {
    number = String(number == null ? '' : number);
    return SERVICE_VALUE_BY_NUMBER[number] || (/^\d+$/.test(number) ? 'svc-' + number : number);
  }
  function serviceNumber(value) {
    value = String(value == null ? '' : value);
    if (/^svc-\d+$/.test(value)) return value.slice(4);
    return SERVICE_NUMBER_BY_VALUE[value] || value;
  }

  return {
    normalizeAr: normalizeAr, relativeDate: relativeDate, needsAssistant: needsAssistant, parseFreeText: parseFreeText, typedTextRoute: typedTextRoute, stepTypedHint: stepTypedHint,
    validatePax: validatePax, stepPax: stepPax, buildRequest: buildRequest,
    summaryRows: summaryRows, buildHandoffPayload: buildHandoffPayload, countPhrase: countPhrase, paxPhrase: paxPhrase, allDirect: allDirect,
    priceValue: priceValue, timeValue: timeValue, resultIsDirect: resultIsDirect, resultAirlines: resultAirlines, filterSortResults: filterSortResults,
    clockMinutes: clockMinutes, BUCKET_ORDER: BUCKET_ORDER, bucketLabel: bucketLabel, bucketOf: bucketOf, legBucket: legBucket, legMonth: legMonth,
    airlineKey: airlineKey, airlineList: airlineList, emptyFilters: emptyFilters, filtersActive: filtersActive, applyFlightFilters: applyFlightFilters,
    baggageDirectionOptions: baggageDirectionOptions, baggageExactOptions: baggageExactOptions, baggageBroadOptionCount: baggageBroadOptionCount, baggageFilterLabel: baggageFilterLabel, hasFilterableBaggage: hasFilterableBaggage,
    resultStopCount: resultStopCount, hasExactStopCounts: hasExactStopCounts, matchesStopsFilter: matchesStopsFilter, stopsFilterLabel: stopsFilterLabel,
    priceRangeOptions: priceRangeOptions, hasFilterablePrice: hasFilterablePrice,
    airportRoleOptions: airportRoleOptions, hasFilterableAirports: hasFilterableAirports, matchesAirportFilter: matchesAirportFilter,
    totalDurationMin: totalDurationMin, hasFilterableDuration: hasFilterableDuration, arriveMinutes: arriveMinutes, arriveKey: arriveKey, duration: duration,
    viewResults: viewResults, asksBest: asksBest, bestPick: bestPick, firstPage: firstPage, hasMixedStops: hasMixedStops, resultsHeading: resultsHeading, filteredHeading: filteredHeading,
    flightCount: flightCount, commandText: commandText, stripWhatsAppBold: stripWhatsAppBold, parseResultsText: parseResultsText, parseMenu: parseMenu, withoutMenuLines: withoutMenuLines, botReply: botReply, siteWording: siteWording, looksLikeMainMenu: looksLikeMainMenu,
    isTinyText: isTinyText, editIntent: editIntent, cairoToday: cairoToday, addDaysISO: addDaysISO, addMonthsClamped: addMonthsClamped,
    daysInMonth: daysInMonth, saturdayWeekIndex: saturdayWeekIndex, clampCalendarMonth: clampCalendarMonth, calendarMonthGrid: calendarMonthGrid,
    dateLandmarks: dateLandmarks, dayLabel: dayLabel, periodStart: periodStart, daysFrom: daysFrom, formatDateForBackend: formatDateForBackend, prettyDate: prettyDate, toLegacyInput: toLegacyInput, airportName: airportName, addAirport: addAirport, suggestAirports: suggestAirports, summaryOneLiner: summaryOneLiner,
    serviceValue: serviceValue, serviceNumber: serviceNumber, normalizePhone: normalizePhone
  };
});
