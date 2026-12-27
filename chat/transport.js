(function (root) {
  'use strict';

  function params() { return new URLSearchParams(root.location ? root.location.search : ''); }
  function wait(ms) { return new Promise(function (resolve) { root.setTimeout(resolve, ms); }); }
  var MOCK_SERVER_KEY = 'chatlab_mock_server';

  function readMockServer() {
    try { return JSON.parse(root.sessionStorage.getItem(MOCK_SERVER_KEY) || 'null') || {}; } catch (ignore) { return {}; }
  }

  function MockTransport() {
    var query = params();
    var saved = readMockServer();
    this.mode = 'mock';
    this.scenario = query.get('scenario') || 'ok';
    var supplied = Number(query.get('delay'));
    this.duration = Number.isFinite(supplied) && supplied >= 0 ? supplied : (this.scenario === 'slow' ? 14000 : 6000);
    this.searches = Object.create(null);
    this.visitorId = visitorId();
    this.messages = Array.isArray(saved.messages) ? saved.messages : [];
    this.staffMode = saved.staffMode === true;
    this.handoffs = saved.handoffs || Object.create(null);
  }

  MockTransport.prototype.persistServer = function () {
    try { root.sessionStorage.setItem(MOCK_SERVER_KEY, JSON.stringify({ messages: this.messages, staffMode: this.staffMode, handoffs: this.handoffs || {} })); } catch (ignore) {}
  };

  MockTransport.prototype.send = function (message) {
    return wait(400 + Math.floor(Math.random() * 401)).then(function () {
      return { reply: '', handoff: message.kind === 'handoff' };
    });
  };

  MockTransport.prototype.startSearch = function (request) {
    var self = this;
    return wait(400 + Math.floor(Math.random() * 401)).then(function () {
      var id = 'mock-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      self.searches[id] = { started: Date.now(), request: request };
      return { id: id };
    });
  };

  MockTransport.prototype.pollSearch = function (id) {
    var search = this.searches[id];
    if (!search) return Promise.resolve({ state: 'error', elapsedMs: 0 });
    var elapsed = Date.now() - search.started;
    if (elapsed < this.duration) return Promise.resolve({ state: 'pending', elapsedMs: elapsed });
    if (this.scenario === 'error') return Promise.resolve({ state: 'error', elapsedMs: elapsed });
    if (this.scenario === 'empty') return Promise.resolve({ state: 'done', elapsedMs: elapsed, results: [] });
    var req = search.request;
    var routes = req.tripType === 'multicity' ? req.legs : [
      { from: req.from, to: req.to, date: req.date, label: req.tripType === 'roundtrip' ? 'رحلة الذهاب' : null },
      { from: req.to, to: req.from, date: req.dateBack, label: 'رحلة العودة' }
    ].filter(function (leg) { return leg.date; });
    var base = [
      { id: 'f1', airline: 'مصر للطيران', flightNo: 'W12', dep: '08:10', arr: '10:20', stops: 'مباشر', priceText: '12,450 جنيه' },
      { id: 'f2', airline: 'السعودية', flightNo: 'W27', dep: '12:35', arr: '14:45', stops: 'مباشر', priceText: '11,900 جنيه' },
      { id: 'f3', airline: 'طيران ناس', flightNo: 'W31', dep: '18:20', arr: '22:10', stops: 'توقف واحد', priceText: '10,750 جنيه' },
      { id: 'f4', airline: 'طيران النيل', flightNo: 'W44', dep: '06:25', arr: '08:45', stops: 'مباشر', priceText: '13,120 جنيه' },
      { id: 'f5', airline: 'فلاي أديل', flightNo: 'W58', dep: '21:15', arr: '23:35', stops: 'مباشر', priceText: '10,980 جنيه' }
    ];
    return Promise.resolve({
      state: 'done', elapsedMs: elapsed,
      results: base.map(function (flight) {
        return Object.assign({}, flight, {
          from: routes[0].from, to: routes[routes.length - 1].to, note: '', real: true, searchId: id,
          legs: routes.map(function (route, index) { return { label: route.label || (req.tripType === 'multicity' ? 'الرحلة ' + (index + 1) : null), date: route.date, route: route.from + ' ← ' + route.to, depart: flight.dep, arrive: flight.arr, stops: flight.stops, baggageText: index ? 'الأمتعة حسب الرحلة' : null }; }),
          baggageText: 'حقيبة 23 كجم', fareOptionsText: 'السعر شامل الضرائب', warnings: []
        });
      }),
      partial: this.scenario === 'partial'
    });
  };

  /* ===== HANDOFF CONTRACT (single seam for the staff-side alerting work; see ../HANDOFF-CONTRACT.md) =====
     requestHandoff(payload) -> Promise<{id}>                       payload = Logic.buildHandoffPayload(...) ONLY (chosen flight + search summary)
     pollHandoff(id)         -> Promise<{state:'queued'|'joined'|'failed', elapsedMs, agent:{displayName}|null}>
     leaveCallback(phone)    -> Promise<{ok}>   optional, customer-initiated while waiting; the mock stores/sends NOTHING.
     cancelHandoff()         -> Promise<{ok}>   customer stops waiting; the office is told.
     MOCK scenarios: ?handoff=join (default, joins after ?joinAfter=ms, default 6000) | nobody (never joins) | fail (request fails). */
  MockTransport.prototype.requestHandoff = function (payload) {
    var self = this;
    var q = params();
    return wait(400 + Math.floor(Math.random() * 401)).then(function () {
      var mode = q.get('handoff') || (self.scenario === 'handoff-fail' ? 'fail' : 'join');
      if (mode === 'fail') throw new Error('HANDOFF_FAILED');
      var joinAfter = Number(q.get('joinAfter')); joinAfter = Number.isFinite(joinAfter) && joinAfter >= 0 ? joinAfter : 6000;
      var id = 'mock-h-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      self.handoffs = self.handoffs || Object.create(null);
      self.handoffs[id] = { started: Date.now(), mode: mode, joinAfter: joinAfter };
      self.staffMode = true;
      self.persistServer();
      return { id: id };
    });
  };
  MockTransport.prototype.pollHandoff = function (id) {
    var h = (this.handoffs || {})[id];
    if (!h) return Promise.reject(new Error('UNKNOWN_HANDOFF'));
    var elapsed = Date.now() - h.started;
    if (h.mode === 'join' && elapsed >= h.joinAfter) {
      if (!h.greeted) { h.greeted = true; this.messages.push({ id: 'mock-staff-' + Date.now(), direction: 'outbound', sender_type: 'staff', text: 'أهلًا بحضرتك، معاك فريق مكتب الأمين.', created_at: new Date().toISOString() }); }
      this.persistServer();
      return Promise.resolve({ state: 'joined', elapsedMs: elapsed, agent: { displayName: 'فريق مكتب الأمين' } });
    }
    return Promise.resolve({ state: 'queued', elapsedMs: elapsed, agent: null });
  };
  MockTransport.prototype.sendStaffMessage = function (message) {
    if (this.scenario === 'staff-send-fail') return Promise.reject(new Error('MOCK_SEND_FAILED'));
    this.messages.push({ id: 'mock-customer-' + Date.now(), direction: 'inbound', sender_type: 'customer', text: message, created_at: new Date().toISOString() });
    this.persistServer();
    return wait(120).then(function () { return { ok: true, staff_mode: true, reply: '' }; });
  };
  MockTransport.prototype.getConversation = function () {
    return Promise.resolve({ messages: this.messages.slice(), staffMode: this.staffMode, lastActivityAt: 0 });
  };
  MockTransport.prototype.botMenu = function () { return Promise.resolve(''); };
  MockTransport.prototype.botSend = function (message) { return wait(120).then(function () { return { ok: true, reply: 'استلمنا: ' + message }; }); };
  MockTransport.prototype.leaveCallback = function () {
    if (params().get('callback') === 'fail') return Promise.reject(new Error('MOCK_CALLBACK_FAILED'));
    return wait(300).then(function () { return { ok: true }; });
  };
  MockTransport.prototype.cancelHandoff = function () {
    this.staffMode = false; this.persistServer();
    return Promise.resolve({ ok: true });
  };
  // kept for the header «كلّم موظف» confirm panel
  MockTransport.prototype.handoff = MockTransport.prototype.requestHandoff;

  function randomVisitorId() {
    var bytes, value = '';
    try {
      bytes = new Uint8Array(12); root.crypto.getRandomValues(bytes);
      for (var i = 0; i < bytes.length; i += 1) value += bytes[i].toString(36).padStart(2, '0');
    } catch (ignore) { value = Date.now().toString(36) + Math.random().toString(36).slice(2); }
    return 'web_' + value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 70);
  }

  /* Same storage key as the previous site widget, so a returning visitor keeps the same conversation with the office. */
  function visitorId() {
    var key = 'alameen_website_chat_visitor_id', valid = /^[A-Za-z0-9_-]{8,80}$/, id = '';
    try { id = root.sessionStorage.getItem('website_chat_visitor_id') || ''; } catch (ignore) {}      // a conversation already open in this tab wins
    if (!valid.test(id)) { try { id = root.localStorage.getItem(key) || ''; } catch (ignore2) {} }
    if (!valid.test(id)) id = randomVisitorId();
    try { root.localStorage.setItem(key, id); } catch (ignore3) {}
    try { root.sessionStorage.setItem('website_chat_visitor_id', id); } catch (ignore4) {}
    return id;
  }

  function replaceVisitorId() {
    var id = randomVisitorId();
    try { root.localStorage.setItem('alameen_website_chat_visitor_id', id); } catch (ignore) {}
    try { root.sessionStorage.setItem('website_chat_visitor_id', id); } catch (ignore2) {}
    return id;
  }

  /* Rotate locally only. The old visitor id is deliberately never closed or
     mutated on the server, so another tab or a staff member can finish it. */
  MockTransport.prototype.startNewConversation = function () {
    var previous = this.visitorId;
    try {
      if (previous) root.sessionStorage.setItem(MOCK_SERVER_KEY + ':' + previous, JSON.stringify({ messages: this.messages, staffMode: this.staffMode, handoffs: this.handoffs || {} }));
      root.sessionStorage.removeItem(MOCK_SERVER_KEY);
    } catch (ignore) {}
    this.visitorId = replaceVisitorId();
    this.messages = [];
    this.staffMode = false;
    this.handoffs = Object.create(null);
    this.persistServer();
    return this.visitorId;
  };

  /* Real handoff only. Search remains inherited byte-for-byte from MockTransport. */
  function RealHandoffTransport() {
    MockTransport.call(this);
    this.mode = 'mock';
    this.handoffMode = 'real';
    this.base = String((root.CHAT_CONFIG && root.CHAT_CONFIG.apiBase) || '').replace(/\/$/, '');
    this.visitorId = visitorId();
    this.pollFailures = Object.create(null);
  }
  RealHandoffTransport.prototype = Object.create(MockTransport.prototype);
  RealHandoffTransport.prototype.constructor = RealHandoffTransport;
  RealHandoffTransport.prototype.startNewConversation = function () {
    this.visitorId = replaceVisitorId();
    this.pollFailures = Object.create(null);
    return this.visitorId;
  };
  RealHandoffTransport.prototype.proofHeaders = function (action) {
    var headers = { 'Content-Type': 'application/json' };
    return root.fetch(this.base + '/api/public/website-chat/challenge?action=' + action + '&visitor_id=' + encodeURIComponent(this.visitorId)).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (c) {
        if (!c || !c.required || !root.ChatProof) return headers;
        return root.ChatProof.solve(c.token, c.bits).then(function (proof) { headers['X-Chat-Proof'] = proof; return headers; });
      }, function () { return headers; });
  };
  function visibleTranscript(log) {
    return Array.prototype.slice.call(log.querySelectorAll('.msg.me > .bubble, .msg.bot > .bubble'))
      .filter(function (bubble) {
        if (!bubble.getClientRects().length || bubble.closest('[hidden], [aria-hidden="true"]')) return false;
        for (var el = bubble; el; el = el.parentElement) {
          var style = root.getComputedStyle(el);
          if (style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0') return false;
        }
        return true;
      })
      .slice(-40).map(function (bubble) {
        return { role: bubble.parentNode.classList.contains('me') ? 'customer' : 'bot', text: (bubble.innerText || '').trim().slice(0, 300) };
      }).filter(function (item) { return item.text; });
  }
  root.ChatVisibleTranscript = visibleTranscript;
  RealHandoffTransport.prototype.requestHandoff = function (payload) {
    var self = this;
    var body = Object.assign({}, payload, { visitor_id: this.visitorId, service: 'flight' });
    return this.proofHeaders('handoff').then(function (headers) {
      return root.fetch(self.base + '/api/public/website-chat/handoff', { method: 'POST', headers: headers, body: JSON.stringify(body) });
    }).then(function (response) {
      if (!response.ok) throw new Error('HTTP_' + response.status);
      return response.json();
    }).then(function (data) {
      if (!data || data.ok !== true || !/^[A-Za-z0-9_-]{8,80}$/.test(String(data.id || ''))) throw new Error('BAD_HANDOFF_RESPONSE');
      return { id: String(data.id) };
    });
  };
  RealHandoffTransport.prototype.pollHandoff = function (id) {
    var self = this;
    return root.fetch(this.base + '/api/public/website-chat/handoff/' + encodeURIComponent(id) + '?visitor_id=' + encodeURIComponent(this.visitorId))
      .then(function (response) { if (!response.ok) throw new Error('HTTP_' + response.status); return response.json(); })
      .then(function (data) {
        self.pollFailures[id] = 0;
        return {
          state: ['queued', 'joined', 'failed', 'ended'].indexOf(data.state) >= 0 ? data.state : 'failed',
          elapsedMs: Number(data.elapsed_ms) || 0,
          agent: data.agent && data.agent.display_name ? { displayName: String(data.agent.display_name) } : null,
          notice: data.notice || null
        };
      }).catch(function () {
        self.pollFailures[id] = (self.pollFailures[id] || 0) + 1;
        // Losing connectivity while a phone is backgrounded is not a server-side
        // handoff failure. Keep the takeover active and retry; only an explicit
        // backend `failed` state may end it.
        return { state: 'queued', elapsedMs: 0, agent: null, notice: null, offline: true };
      });
  };
  RealHandoffTransport.prototype.postWaiting = function (path, extra) {
    return root.fetch(this.base + '/api/public/website-chat/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify(Object.assign({ visitor_id: this.visitorId }, extra || {}))
    }).then(function (response) { if (!response.ok) throw new Error('HTTP_' + response.status); return response.json(); });
  };
  RealHandoffTransport.prototype.leaveCallback = function (phone) { return this.postWaiting('callback', { phone: phone }); };
  RealHandoffTransport.prototype.cancelHandoff = function () { return this.postWaiting('cancel-handoff'); };
  RealHandoffTransport.prototype.sendStaffMessage = function (message) {
    return root.fetch(this.base + '/api/public/website-chat/message', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: message, visitor_id: this.visitorId, page_url: root.location.href })
    }).then(function (response) { if (!response.ok) throw new Error('HTTP_' + response.status); return response.json(); });
  };
  /* All non-flight services keep running on the office's existing assistant, through the same public endpoint as before. */
  RealHandoffTransport.prototype.botSend = function (message) { return this.sendStaffMessage(message); };
  RealHandoffTransport.prototype.botMenu = function () {
    return root.fetch(this.base + '/api/public/website-chat/menu').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { return d && d.ok ? String(d.menu || '') : ''; });
  };
  RealHandoffTransport.prototype.getConversation = function () {
    var self = this, seen = typeof this.seenIds === 'function' ? this.seenIds() : [];      // office messages that came on the visitor's screen since the last call
    return root.fetch(this.base + '/api/public/website-chat/conversation?visitor_id=' + encodeURIComponent(this.visitorId) + (seen.length ? '&seen=' + encodeURIComponent(seen.join(',')) : ''))
      .then(function (response) { if (!response.ok) throw new Error('HTTP_' + response.status); if (seen.length) self.seenTold(seen); return response.json(); })
      .then(function (data) { return { messages: Array.isArray(data.messages) ? data.messages : [], staffMode: typeof data.staff_mode === 'boolean' ? data.staff_mode : null, lastActivityAt: data.last_activity_at || data.updated_at || 0 }; });
  };
  RealHandoffTransport.prototype.handoff = RealHandoffTransport.prototype.requestHandoff;

  /* Real search + real handoff. Prices and baggage wording are shown exactly as the backend returns them. */
  function searchFailure(code) { var e = new Error(code); e.code = code; return e; }
  function cut(value) { return String(value || ''); }          // system wording is never shortened
  function mapResult(r, request, searchId) {
    var legs = Array.isArray(r.legs) ? r.legs : [], first = legs[0] || {};
    var multi = request.tripType === 'multicity' && request.legs;
    return { id: r.code, searchId: searchId, airline: cut(r.airline), flightNo: r.code, from: multi ? request.legs[0].from : request.from,
      to: multi ? request.legs[request.legs.length - 1].to : request.to, dep: cut(first.depart), arr: cut(first.arrive), stops: cut(first.stops),
      priceText: cut(r.priceText), note: '', real: true, legs: legs, fareOptionsText: r.fareOptionsText || '', baggageText: r.baggageText || '', warnings: r.warnings || [],
      airlineCode: /^[A-Z0-9]{2,3}$/.test(r.airlineCode || '') ? r.airlineCode : '', best: r.best === true, rank: typeof r.rank === 'number' ? r.rank : undefined };
  }
  function RealSearchTransport() { RealHandoffTransport.call(this); this.mode = 'real'; this.searchMode = 'real'; this.searches = Object.create(null); }
  RealSearchTransport.prototype = Object.create(RealHandoffTransport.prototype);
  RealSearchTransport.prototype.constructor = RealSearchTransport;
  RealSearchTransport.prototype.send = function () { return Promise.resolve({ reply: '', handoff: false }); };
  RealSearchTransport.prototype.startSearch = function (request) {
    var self = this;
    var body = { visitor_id: this.visitorId, request_id: 'sr_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), tripType: request.tripType,
      adults: request.adults, children: request.children, infants: request.infants, cabin: request.cabin || 'economy' };
    if (request.tripType === 'multicity') body.legs = request.legs;
    else { body.from = request.from; body.to = request.to; body.date = request.date; if (request.tripType === 'roundtrip') body.dateBack = request.dateBack; }
    return this.proofHeaders('search').then(function (headers) {
      return root.fetch(self.base + '/api/public/website-chat/search', { method: 'POST', headers: headers, body: JSON.stringify(body) });
    }).then(function (response) {
      if (response.status === 422) throw searchFailure('unsupported');
      if (response.status === 429) throw searchFailure('busy');
      if (response.status === 404) throw searchFailure('unsupported');
      if (!response.ok) throw searchFailure('error');
      return response.json();
    }).then(function (data) {
      if (!data || !data.id) throw searchFailure('error');
      self.searches[data.id] = { started: Date.now(), request: request, last: 0, failures: 0 };
      return { id: data.id };
    });
  };
  RealSearchTransport.prototype.pollSearch = function (id) {
    var self = this, s = this.searches[id];
    if (!s) return Promise.resolve({ state: 'error', elapsedMs: 0 });
    var elapsed = Date.now() - s.started;
    if (elapsed > 280000) return Promise.resolve({ state: 'error', elapsedMs: elapsed });
    if (Date.now() - s.last < 2500) return Promise.resolve({ state: 'pending', elapsedMs: elapsed });
    s.last = Date.now();
    return root.fetch(this.base + '/api/public/website-chat/search/' + encodeURIComponent(id) + '?visitor_id=' + encodeURIComponent(this.visitorId))
      .then(function (response) { if (!response.ok) throw new Error('HTTP_' + response.status); return response.json(); })
      .then(function (data) {
        s.failures = 0;
        if (data.state === 'done') return { state: 'done', elapsedMs: elapsed, partial: !!data.partial, results: (data.results || []).map(function (r) { return mapResult(r, s.request, id); }) };
        return { state: data.state === 'pending' ? 'pending' : 'error', elapsedMs: elapsed };
      }).catch(function () { s.failures += 1; var waited = Date.now() - s.started; return { state: s.failures > 5 && waited > 60000 ? 'error' : 'pending', elapsedMs: waited }; });
  };

  function LiveTransport() {
    // DANGER: unknown origins get 403 from the origin allow-list. Every POST reaches the real n8n brain and staff.
    if (!root.CHAT_CONFIG || root.CHAT_CONFIG.mode !== 'live') throw new Error('LIVE_DISABLED');
    this.mode = 'live';
    this.base = String(root.CHAT_CONFIG.apiBase || '').replace(/\/$/, '');
    this.visitorId = (root.crypto && root.crypto.randomUUID) ? root.crypto.randomUUID() : 'web-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    this.searches = Object.create(null);
  }

  LiveTransport.prototype.startNewConversation = function () {
    this.visitorId = (root.crypto && root.crypto.randomUUID) ? root.crypto.randomUUID() : 'web-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    this.searches = Object.create(null);
    this.handoffs = Object.create(null);
    return this.visitorId;
  };

  LiveTransport.prototype.send = function (message) {
    var legacy = root.Logic.toLegacyInput(message.kind, message.value);
    return root.fetch(this.base + '/api/public/website-chat/message', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: legacy, visitor_id: this.visitorId, page_url: root.location.href })
    }).then(function (response) {
      if (!response.ok) throw new Error('HTTP_' + response.status);
      return response.json();
    });
  };

  LiveTransport.prototype.startSearch = function (request) {
    var id = 'live-' + Date.now();
    var self = this;
    return this.send({ kind: 'text', value: JSON.stringify(request) }).then(function () {
      self.searches[id] = { started: Date.now(), lastPoll: 0 };
      return { id: id };
    });
  };

  LiveTransport.prototype.pollSearch = function (id) {
    var search = this.searches[id];
    if (!search) return Promise.resolve({ state: 'error', elapsedMs: 0 });
    var elapsed = Date.now() - search.started;
    if (Date.now() - search.lastPoll < 8000) return Promise.resolve({ state: 'pending', elapsedMs: elapsed });
    search.lastPoll = Date.now();
    return root.fetch(this.base + '/api/public/website-chat/conversation?visitor_id=' + encodeURIComponent(this.visitorId))
      .then(function (response) { if (!response.ok) throw new Error('HTTP_' + response.status); return response.json(); })
      .then(function () { return { state: 'pending', elapsedMs: elapsed }; });
  };

  // LIVE: '#' is the old machine's staff-request input (verified in websiteChat.js isHandoffRequest). The old backend cannot report
  // «a team member joined», so pollHandoff stays 'queued' until a backend status endpoint exists (proposal in RELEASE-PLAN.md).
  LiveTransport.prototype.requestHandoff = function (payload) {
    var id = 'live-h-' + Date.now();
    this.handoffs = this.handoffs || Object.create(null); this.handoffs[id] = { started: Date.now() };
    return this.send({ kind: 'handoff', value: payload }).then(function () { return { id: id }; });
  };
  LiveTransport.prototype.pollHandoff = function (id) {
    var h = (this.handoffs || {})[id]; return Promise.resolve({ state: 'queued', elapsedMs: h ? Date.now() - h.started : 0, agent: null });
  };
  LiveTransport.prototype.leaveCallback = function () { return Promise.reject(new Error('NOT_SUPPORTED_BY_BACKEND')); };
  LiveTransport.prototype.handoff = LiveTransport.prototype.requestHandoff;

  var mode = root.CHAT_CONFIG && root.CHAT_CONFIG.mode === 'live' ? 'live' : 'mock';
  var realHandoff = root.CHAT_CONFIG && root.CHAT_CONFIG.handoff === 'real';
  var realSearch = realHandoff && root.CHAT_CONFIG.search === 'real';
  root.Transport = {
    mode: mode,
    handoffMode: realHandoff ? 'real' : 'mock',
    MockTransport: MockTransport,
    RealHandoffTransport: RealHandoffTransport,
    LiveTransport: LiveTransport,
    RealSearchTransport: RealSearchTransport,
    searchMode: realSearch ? 'real' : 'mock',
    create: function () { return mode === 'live' ? new LiveTransport() : (realSearch ? new RealSearchTransport() : (realHandoff ? new RealHandoffTransport() : new MockTransport())); }
  };
})(window);
