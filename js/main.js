// مكتب الأمين — Alameen Office | Main JavaScript
// Arabic-first, RTL. Lightweight vanilla JS, restrained motion.

document.addEventListener('DOMContentLoaded', function () {
  var prefersReducedMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- Mobile menu toggle (toggles the .nav container) ----
  var mobileMenuBtn = document.querySelector('.mobile-menu-btn');
  var nav = document.getElementById('nav') || document.querySelector('.nav');

  function setMenu(open) {
    if (!nav) return;
    nav.classList.toggle('active', open);
    if (mobileMenuBtn) {
      mobileMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      var icon = mobileMenuBtn.querySelector('i');
      if (icon) { icon.classList.toggle('fa-bars', !open); icon.classList.toggle('fa-times', open); }
    }
  }

  if (mobileMenuBtn && nav) {
    mobileMenuBtn.addEventListener('click', function () {
      setMenu(!nav.classList.contains('active'));
    });
    nav.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () { setMenu(false); });
    });
  }

  // ---- WhatsApp modal (multiple triggers) ----
  var whatsappTriggers = document.querySelectorAll('.js-whatsapp-trigger');
  var modalOverlay = document.querySelector('.modal-overlay');
  var modalClose = document.querySelector('.btn-close');
  var btnCopy = document.querySelector('.btn-copy');

  function openModal() { if (modalOverlay) modalOverlay.classList.add('active'); }
  function closeModal() { if (modalOverlay) modalOverlay.classList.remove('active'); }

  whatsappTriggers.forEach(function (btn) {
    btn.addEventListener('click', function () {
      window.open('https://wa.me/+201011212424', '_blank', 'noopener');
    });
  });

  if (modalOverlay) {
    if (modalClose) modalClose.addEventListener('click', closeModal);
    modalOverlay.addEventListener('click', function (e) { if (e.target === modalOverlay) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
  }

  if (btnCopy) {
    btnCopy.addEventListener('click', function () {
      var phoneNumber = '+201011212424';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(phoneNumber)
          .then(function () { showToast('تم نسخ رقم الهاتف!'); closeModal(); })
          .catch(function () { showToast('تعذّر النسخ، يرجى المحاولة يدويًا'); });
      } else {
        showToast('تعذّر النسخ، يرجى المحاولة يدويًا');
      }
    });
  }

  // ---- Contact form (no backend — inform the user) ----
  var contactForm = document.querySelector('.contact-form');
  if (contactForm) {
    contactForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var get = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
      var name = get('name'), email = get('email'), phone = get('phone'), message = get('message');
      if (!name || !email || !phone || !message) { showToast('يرجى ملء جميع الحقول المطلوبة'); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showToast('يرجى إدخال بريد إلكتروني صحيح'); return; }
      showToast('شكرًا لتواصلك معنا! سنردّ عليك قريبًا.');
      contactForm.reset();
    });
  }

  // ---- Smooth scroll for in-page anchors ----
  document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    anchor.addEventListener('click', function (e) {
      var href = this.getAttribute('href');
      if (href === '#' || href.length < 2) return;
      var target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      var header = document.querySelector('.header');
      var headerHeight = header ? header.offsetHeight : 0;
      var top = target.getBoundingClientRect().top + window.pageYOffset - headerHeight + 1;
      window.scrollTo({ top: top, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    });
  });

  // ---- Header shadow on scroll ----
  var header = document.querySelector('.header');
  if (header) {
    var onScroll = function () { header.classList.toggle('scrolled', window.pageYOffset > 24); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // ---- Toast ----
  function showToast(message) {
    var existing = document.querySelector('.toast');
    if (existing) existing.remove();
    var toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(function () { toast.classList.add('show'); }, 10);
    setTimeout(function () {
      toast.classList.remove('show');
      setTimeout(function () { toast.remove(); }, 300);
    }, 3000);
  }

  // ---- Scroll reveal (restrained; skipped under reduced motion) ----
  var revealEls = document.querySelectorAll('.reveal');
  if (prefersReducedMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach(function (el) { el.classList.add('is-visible'); });
  } else {
    var observer = new IntersectionObserver(function (entries, obs) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { entry.target.classList.add('is-visible'); obs.unobserve(entry.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(function (el) { observer.observe(el); });
  }

  // ---- Website chat widget ----
  var siteChat = document.querySelector('.site-chat');
  var chatLauncher = document.querySelector('.chat-launcher');
  var chatPanel = document.querySelector('.chat-panel');
  var chatClose = document.querySelector('.chat-close');
  var chatExpand = document.querySelector('.chat-expand');
  var expandedKey = 'alameen_website_chat_expanded';
  var chatForm = document.querySelector('.chat-form');
  var chatInput = document.getElementById('chat-message-input');
  var chatMessages = document.querySelector('.chat-messages');
  var chatApiBase = window.ALAMEEN_CHAT_API_BASE || 'https://agency-booking.alameen-eg.xyz';
  var visitorKey = 'alameen_website_chat_visitor_id';
  var greetingText = 'أهلاً بيك في مكتب الأمين ✈️\n\nاختار رقم الخدمة 👇\n\n1- ✈️ حجز / تعديل طيران\n2- 📋 تأشيرات\n3- 🇸🇦 زيارة عائلية للسعودية\n4- 🚄 قطار الحرمين\n5- 🔲 باركود تأشيرات السعودية\n6- 🔒 موافقات / خطابات ضمان\n7- 📁 تأشير / تساهيل سابقًا / إنجاز\n8- ℹ️ استفسار عام\n9- ⭕ طلب خارج القائمة\n\n──────────────\n99- ❌ إنهاء المحادثة\n#- 👤 التواصل مع موظف\n\nأو اكتب استفسارك مباشرةً وهنساعدك. ✍️';
  var chatSeenMessages = {};
  var knownServerMessages = {};
  var historyLoaded = false;
  var pollTimer = null;
  var originalTitle = document.title;
  var unreadCount = 0;
  var windowHasFocus = document.hasFocus();
  var notificationPermissionAsked = false;
  var soundToggle = null;
  var newMessagesButton = null;
  var soundEnabled = false;
  var audioContext = null;
  var chatInteracted = false;
  // Dynamic welcome menu fetched from the controller (same source as the AMEEN bot menu);
  // greetingText above is the offline fallback if the fetch fails.
  var welcomeMenuText = null;

  function makeVisitorId() {
    var rand = '';
    if (window.crypto && window.crypto.getRandomValues) {
      var bytes = new Uint8Array(12);
      window.crypto.getRandomValues(bytes);
      rand = Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    } else {
      rand = String(Date.now()) + String(Math.random()).slice(2);
    }
    return 'web_' + rand.slice(0, 24);
  }

  function getVisitorId() {
    try {
      var existing = localStorage.getItem(visitorKey);
      if (/^[A-Za-z0-9_-]{8,80}$/.test(existing || '')) return existing;
      var next = makeVisitorId();
      localStorage.setItem(visitorKey, next);
      return next;
    } catch (_) {
      return makeVisitorId();
    }
  }

  // Reads the stored id WITHOUT creating one — used to tell a genuinely new
  // visitor from a returning one before we decide to auto-send.
  function getStoredVisitorId() {
    try {
      var existing = localStorage.getItem(visitorKey);
      return /^[A-Za-z0-9_-]{8,80}$/.test(existing || '') ? existing : null;
    } catch (_) { return null; }
  }

  function messageKey(item, fallbackPrefix) {
    if (item && item.id) return String(item.id);
    if (item && item.channel_message_id) return String(item.channel_message_id);
    return String(fallbackPrefix || 'msg') + ':' + String(item && item.created_at || '') + ':' + String(item && item.text || '');
  }

  function isIncomingChatMessage(item) {
    if (!item) return false;
    var sender = String(item.sender_type || '').toLowerCase();
    var direction = String(item.direction || '').toLowerCase();
    return direction !== 'inbound' && sender !== 'customer' && sender !== 'user';
  }

  function messagePreview(text) {
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  }

  function pageIsBackground() {
    return document.hidden || !windowHasFocus;
  }

  function shouldBadgeIncomingMessage() {
    return pageIsBackground() || !(siteChat && siteChat.classList.contains('open'));
  }

  function updateUnreadUi() {
    if (chatLauncher) {
      if (unreadCount > 0) {
        chatLauncher.setAttribute('data-unread', unreadCount > 9 ? '9+' : String(unreadCount));
        chatLauncher.classList.add('has-unread');
      } else {
        chatLauncher.removeAttribute('data-unread');
        chatLauncher.classList.remove('has-unread');
      }
    }
    document.title = unreadCount > 0 && pageIsBackground()
      ? '(' + unreadCount + ') رسالة جديدة - مكتب الأمين'
      : originalTitle;
  }

  function resetUnreadCount() {
    unreadCount = 0;
    updateUnreadUi();
  }

  function ensureNotificationPermission() {
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'default' || notificationPermissionAsked || !chatInteracted) return;
    notificationPermissionAsked = true;
    try { Notification.requestPermission(); } catch (_) {}
  }

  function showBrowserNotification(text) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      var notification = new Notification('رسالة جديدة من مكتب الأمين', {
        body: messagePreview(text),
        tag: 'alameen-website-chat',
        silent: true
      });
      notification.onclick = function () {
        window.focus();
        openChat();
        notification.close();
      };
    } catch (_) {}
  }

  function playSoftNotificationSound() {
    if (!soundEnabled || !chatInteracted) return;
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      audioContext = audioContext || new AudioCtx();
      if (audioContext.state === 'suspended') audioContext.resume();
      var osc = audioContext.createOscillator();
      var gain = audioContext.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, audioContext.currentTime);
      osc.frequency.exponentialRampToValueAtTime(440, audioContext.currentTime + 0.16);
      gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.045, audioContext.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(audioContext.destination);
      osc.start();
      osc.stop(audioContext.currentTime + 0.24);
    } catch (_) {}
  }

  function notifyIncomingBatch(messages) {
    if (!messages.length || !shouldBadgeIncomingMessage()) return;
    unreadCount += messages.length;
    updateUnreadUi();
    if (pageIsBackground()) {
      showBrowserNotification(messages[messages.length - 1].text);
      playSoftNotificationSound();
    }
  }

  function trackIncomingMessages(messages, options) {
    if (!Array.isArray(messages)) return [];
    var notify = options && options.notify;
    var incoming = [];
    messages.forEach(function (item, index) {
      var key = messageKey(item, 'server:' + index);
      if (!key) return;
      var alreadyKnown = Boolean(knownServerMessages[key]);
      knownServerMessages[key] = true;
      if (notify && historyLoaded && !alreadyKnown && isIncomingChatMessage(item)) {
        incoming.push(item);
      }
    });
    notifyIncomingBatch(incoming);
    return incoming;
  }

  // Notifications/sound are automatic now — no visible toggle row. Sound is enabled
  // after the user opens the chat (a user gesture that satisfies browser autoplay
  // policy) and only plays while the tab is in the background; it fails silently if
  // the browser blocks audio. Any previously injected settings row is removed.
  function buildNotificationSettings() {
    if (chatPanel) {
      var stale = chatPanel.querySelector('.chat-settings');
      if (stale) stale.remove();
    }
    soundToggle = null;
  }

  function enableAutoSound() {
    soundEnabled = true;
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audioContext = audioContext || new AudioCtx();
        if (audioContext.state === 'suspended') audioContext.resume();
      }
    } catch (_) {}
  }

  function isChatNearBottom(threshold) {
    if (!chatMessages) return true;
    var limit = typeof threshold === 'number' ? threshold : 90;
    return chatMessages.scrollHeight - chatMessages.scrollTop - chatMessages.clientHeight <= limit;
  }

  function ensureNewMessagesButton() {
    if (newMessagesButton || !chatPanel) return newMessagesButton;
    newMessagesButton = document.createElement('button');
    newMessagesButton.type = 'button';
    newMessagesButton.className = 'chat-new-messages';
    newMessagesButton.textContent = 'رسائل جديدة';
    newMessagesButton.hidden = true;
    newMessagesButton.addEventListener('click', function () {
      hideNewMessagesButton();
      scrollChatToBottom();
    });
    chatPanel.appendChild(newMessagesButton);
    return newMessagesButton;
  }

  function showNewMessagesButton() {
    var btn = ensureNewMessagesButton();
    if (btn) btn.hidden = false;
  }

  function hideNewMessagesButton() {
    if (newMessagesButton) newMessagesButton.hidden = true;
  }

  function flightResultGroupKey(item) {
    if (!item || String(item.direction || '').toLowerCase() === 'inbound') return '';
    var source = String(item.source || '').toLowerCase();
    var id = String(item.channel_message_id || item.id || '');
    if (source.indexOf('flight_results') === -1 && id.indexOf('flight_results') === -1) return '';
    var match = id.match(/^(flight_results[^:]*:[^:]+):\d+$/);
    return match ? match[1] : '';
  }

  function groupedConversationMessages(messages) {
    var grouped = [];
    var byKey = {};
    (messages || []).forEach(function (item, index) {
      var text = item && item.text ? String(item.text) : '';
      if (!text) return;
      var groupKey = flightResultGroupKey(item);
      if (groupKey) {
        var existing = byKey[groupKey];
        if (existing) {
          existing.text += '\n\n' + text;
          existing._message_keys.push(messageKey(item, 'history:' + index));
          existing._is_result_group = true;
          return;
        }
        var copy = Object.assign({}, item, {
          text: text,
          channel_message_id: groupKey,
          _message_keys: [messageKey(item, 'history:' + index)],
          _is_result_group: true
        });
        byKey[groupKey] = copy;
        grouped.push(copy);
        return;
      }
      grouped.push(item);
    });
    return grouped;
  }

  function addChatMessage(text, type, key, extraClass) {
    if (!chatMessages) return null;
    var normalizedKey = key ? String(key) : '';
    if (normalizedKey && chatSeenMessages[normalizedKey]) return null;
    if (normalizedKey) chatSeenMessages[normalizedKey] = true;
    var msg = document.createElement('div');
    msg.className = 'chat-message ' + (type || 'bot');
    if (extraClass) msg.className += ' ' + extraClass;
    renderBidiSafeText(msg, text);
    if (normalizedKey) msg.setAttribute('data-message-id', normalizedKey);
    chatMessages.appendChild(msg);
    return msg;
  }


  // ── Bidi-safe rendering for bot text ──────────────────────────────────────
  // The bot sends plain text like "1- الإمارات العربية المتحدة (AE)". Dropping
  // that into a single RTL text node lets the Unicode bidi algorithm reorder
  // the leading number and the Latin ISO code to the wrong side, rendering as
  // "الإمارات العربية المتحدة AE -1". Each line is therefore split into
  // isolated runs: the leading token (1-, 10-, 99-, #-) and any Latin/■
  // parenthesised code get their own <bdi>, which is an isolation boundary the
  // bidi algorithm will not reorder across.
  //
  // Generic on purpose — it keys off the "<token>- " shape and Latin runs, so
  // it works for any menu, any country list, any length. No hardcoded values.
  var LEADING_TOKEN_RE = /^\s*(\d{1,3}|#)\s*-\s*/;
  var LATIN_PAREN_RE = /\(([A-Za-z0-9][A-Za-z0-9 .\/-]*)\)/g;

  function appendIsolated(parent, value, dir) {
    var b = document.createElement('bdi');
    if (dir) b.setAttribute('dir', dir);
    b.textContent = value;
    parent.appendChild(b);
    return b;
  }

  // Splits the remainder on parenthesised Latin codes so each stays LTR.
  function appendBodyWithCodes(line, text) {
    var last = 0, m;
    LATIN_PAREN_RE.lastIndex = 0;
    while ((m = LATIN_PAREN_RE.exec(text)) !== null) {
      if (m.index > last) line.appendChild(document.createTextNode(text.slice(last, m.index)));
      var wrap = document.createElement('span');
      wrap.className = 'chat-code';
      wrap.appendChild(document.createTextNode('('));
      appendIsolated(wrap, m[1], 'ltr');
      wrap.appendChild(document.createTextNode(')'));
      line.appendChild(wrap);
      last = m.index + m[0].length;
    }
    if (last < text.length) line.appendChild(document.createTextNode(text.slice(last)));
  }

  function renderBidiSafeText(container, text) {
    var lines = String(text == null ? '' : text).split('\n');
    lines.forEach(function (raw) {
      var line = document.createElement('div');
      line.className = 'chat-line';
      if (!raw.trim()) {
        line.className += ' chat-line-blank';
        container.appendChild(line);
        return;
      }
      var m = raw.match(LEADING_TOKEN_RE);
      if (m) {
        line.className += ' chat-line-item';
        // Token kept as one isolated unit so "10" can never split or flip.
        var tok = appendIsolated(line, m[1] + '-', 'ltr');
        tok.className = 'chat-token';
        line.appendChild(document.createTextNode(' '));
        appendBodyWithCodes(line, raw.slice(m[0].length));
      } else {
        appendBodyWithCodes(line, raw);
      }
      container.appendChild(line);
    });
  }

  function renderConversationMessages(messages, options) {
    if (!chatMessages || !Array.isArray(messages)) return;
    var wasNearBottom = isChatNearBottom();
    var previousScrollTop = chatMessages.scrollTop;
    var incoming = trackIncomingMessages(messages, { notify: options && options.notify });
    var shouldScroll = (options && options.forceScroll) || !historyLoaded || wasNearBottom;
    chatMessages.textContent = '';
    chatSeenMessages = {};
    var displayMessages = groupedConversationMessages(messages);
    if (!displayMessages.length) {
      addChatMessage(welcomeMenuText || greetingText, 'bot', 'local:greeting');
      if (!welcomeMenuText) loadWelcomeMenu();
      scrollChatToBottom();
      return;
    }
    displayMessages.forEach(function (item, index) {
      var text = item && item.text ? String(item.text) : '';
      if (!text) return;
      var type = item.direction === 'inbound' || item.sender_type === 'customer' ? 'user' : 'bot';
      if (item.sender_type === 'system' || item.sender_type === 'status') type = 'status';
      addChatMessage(text, type, messageKey(item, 'history:' + index), item._is_result_group ? 'result-group' : '');
    });
    if (shouldScroll) {
      scrollChatToBottom();
      hideNewMessagesButton();
    } else {
      chatMessages.scrollTop = previousScrollTop;
      if (incoming.length) showNewMessagesButton();
    }
  }

  var welcomeMenuLoading = false;
  function loadWelcomeMenu() {
    if (welcomeMenuText || welcomeMenuLoading) return Promise.resolve();
    welcomeMenuLoading = true;
    return fetch(chatApiBase.replace(/\/$/, '') + '/api/public/website-chat/menu', {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    }).then(function (res) {
      return res.json().catch(function () { return {}; });
    }).then(function (data) {
      if (data && data.ok && data.menu) {
        welcomeMenuText = String(data.menu);
        // If no real conversation has loaded yet, refresh so the greeting shows the live menu.
        if (!historyLoaded) renderConversationMessages([]);
      }
    }).catch(function () { /* keep static fallback */ }).finally(function () {
      welcomeMenuLoading = false;
    });
  }

  function loadConversationHistory(options) {
    if (!chatMessages) return Promise.resolve();
    var silent = options && options.silent;
    if (!silent && !historyLoaded) {
      renderConversationMessages([]);
      addChatMessage('جاري تحميل المحادثة...', 'status', 'local:loading-history');
    }
    return fetch(chatApiBase.replace(/\/$/, '') + '/api/public/website-chat/conversation?visitor_id=' + encodeURIComponent(getVisitorId()), {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok || data.ok === false) throw new Error(data.error || 'LOAD_FAILED');
        renderConversationMessages(data.messages || [], { notify: silent, forceScroll: options && options.forceScroll });
        historyLoaded = true;
      });
    }).catch(function () {
      if (!historyLoaded && !silent) renderConversationMessages([]);
    });
  }

  function stopChatPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  }

  function startChatPolling() {
    stopChatPolling();
    pollTimer = setInterval(function () {
      loadConversationHistory({ silent: true });
    }, 8000);
  }

  function scrollChatToBottom() {
    if (chatMessages) chatMessages.scrollTop = chatMessages.scrollHeight;
    hideNewMessagesButton();
  }

  function setChatExpanded(expanded, persist) {
    if (!siteChat || !chatExpand) return;
    siteChat.classList.toggle('expanded', expanded);
    chatExpand.setAttribute('aria-pressed', expanded ? 'true' : 'false');
    chatExpand.setAttribute('aria-label', expanded ? 'تصغير نافذة المحادثة' : 'تكبير نافذة المحادثة');
    chatExpand.setAttribute('title', expanded ? 'تصغير' : 'تكبير');
    var icon = chatExpand.querySelector('i');
    if (icon) { icon.classList.toggle('fa-expand', !expanded); icon.classList.toggle('fa-compress', expanded); }
    if (persist) { try { localStorage.setItem(expandedKey, expanded ? '1' : '0'); } catch (_) {} }
    // Size changed — keep the latest message in view.
    setTimeout(scrollChatToBottom, 60);
  }

  function getStoredExpanded() {
    try { return localStorage.getItem(expandedKey) === '1'; } catch (_) { return false; }
  }

  // Focus without letting the browser scroll the element into view — opening
  // the chat must never move the page behind it (Task 3).
  function focusNoScroll(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); }
    catch (_) {
      var x = window.scrollX, y = window.scrollY;
      el.focus(); window.scrollTo(x, y);
    }
  }

  // Persistent system notice, outside the periodically re-rendered history.
  var chatNotice = document.querySelector('.chat-notice');
  var chatNoticeText = document.querySelector('.chat-notice-text');
  var chatNoticeClose = document.querySelector('.chat-notice-close');

  function showChatNotice(text) {
    if (!chatNotice || !chatNoticeText) return;
    chatNoticeText.textContent = text;
    chatNotice.hidden = false;
    setTimeout(scrollChatToBottom, 30);
  }
  function clearChatNotice() {
    if (chatNotice) chatNotice.hidden = true;
  }
  if (chatNoticeClose) chatNoticeClose.addEventListener('click', clearChatNotice);

  function openChat() {
    if (!siteChat || !chatPanel || !chatLauncher) return;
    chatInteracted = true;
    buildNotificationSettings();
    enableAutoSound();
    resetUnreadCount();
    ensureNotificationPermission();
    siteChat.classList.add('open');
    setChatExpanded(getStoredExpanded(), false);
    chatPanel.setAttribute('aria-hidden', 'false');
    chatLauncher.setAttribute('aria-expanded', 'true');
    loadWelcomeMenu();
    loadConversationHistory({ silent: historyLoaded, forceScroll: true }).finally(startChatPolling);
    setTimeout(function () { if (chatInput) focusNoScroll(chatInput); }, 60);
  }

  function closeChat() {
    if (!siteChat || !chatPanel || !chatLauncher) return;
    siteChat.classList.remove('open');
    chatPanel.setAttribute('aria-hidden', 'true');
    chatLauncher.setAttribute('aria-expanded', 'false');
    focusNoScroll(chatLauncher);
  }

  function autosizeChatInput() {
    if (!chatInput) return;
    chatInput.style.height = 'auto';
    chatInput.style.height = Math.min(chatInput.scrollHeight, 120) + 'px';
  }

  buildNotificationSettings();
  if (chatLauncher) chatLauncher.addEventListener('click', openChat);
  if (chatClose) chatClose.addEventListener('click', closeChat);
  if (chatExpand) chatExpand.addEventListener('click', function () {
    setChatExpanded(!siteChat.classList.contains('expanded'), true);
    focusNoScroll(chatExpand);
  });
  if (chatInput) {
    chatInput.addEventListener('input', autosizeChatInput);
    chatInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (chatForm) chatForm.requestSubmit();
      }
    });
  }
  if (chatMessages) {
    chatMessages.addEventListener('scroll', function () {
      if (isChatNearBottom()) hideNewMessagesButton();
    }, { passive: true });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && siteChat && siteChat.classList.contains('open')) closeChat();
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && siteChat && siteChat.classList.contains('open')) resetUnreadCount();
    if (!pollTimer && historyLoaded) startChatPolling();
  });
  window.addEventListener('focus', function () {
    windowHasFocus = true;
    if (siteChat && siteChat.classList.contains('open')) resetUnreadCount();
  });
  window.addEventListener('blur', function () {
    windowHasFocus = false;
  });

  // Single send path for BOTH the visible form and programmatic sends
  // (quick-links). Keeping one implementation avoids divergent behaviour —
  // local echo, status bubble, visitor_id persistence and history refresh.
  function sendChatMessage(text, opts) {
    opts = opts || {};
    text = String(text == null ? '' : text).trim();
    if (!text) return Promise.resolve(null);
    if (text.length > 1000) { showToast('الرسالة طويلة جدًا'); return Promise.resolve(null); }

    chatInteracted = true;
    clearChatNotice();

    if (!opts.silentEcho) {
      addChatMessage(text, 'user', 'local:user:' + Date.now());
      scrollChatToBottom();
    }
    var status = addChatMessage('جاري إرسال رسالتك...', 'status', 'local:status:' + Date.now());
    scrollChatToBottom();

    var btn = chatForm ? chatForm.querySelector('button') : null;
    if (btn) btn.disabled = true;

    return fetch(chatApiBase.replace(/\/$/, '') + '/api/public/website-chat/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visitor_id: getVisitorId(),
        message: text,
        page_url: window.location.href
      })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok || data.ok === false) throw new Error(data.error || 'SEND_FAILED');
        return data;
      });
    }).then(function (data) {
      if (status) status.remove();
      addChatMessage(data.reply || 'استلمنا رسالتك، وسيتم تحويلها للمتابعة من أحد أفراد الفريق في أقرب وقت.', 'bot', 'reply:' + (data.conversation_id || '') + ':' + Date.now());
      scrollChatToBottom();
      if (data.visitor_id) {
        try { localStorage.setItem(visitorKey, data.visitor_id); } catch (_) {}
      }
      loadConversationHistory({ silent: true, forceScroll: true });
      return data;
    }).catch(function (err) {
      if (status) status.remove();
      addChatMessage('تعذّر إرسال الرسالة الآن. يمكنك استخدام ماسنجر أو رقم خدمة العملاء لحين عودة الخدمة.', 'bot', 'local:error:' + Date.now());
      scrollChatToBottom();
      throw err;
    }).finally(function () {
      if (btn) btn.disabled = false;
      if (chatInput && !opts.keepFocus) focusNoScroll(chatInput);
    });
  }

  if (chatForm) {
    chatForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = chatInput ? chatInput.value.trim() : '';
      if (!text) return;
      chatInput.value = '';
      autosizeChatInput();
      sendChatMessage(text).catch(function () {});
    });
  }

  // Programmatic API for the rest of the site (quick-links).
  window.AlameenChat = {
    open: openChat,
    close: closeChat,
    send: sendChatMessage,
    hasHistory: hasExistingHistory
  };

  // ── Quick-links → chat (data-chat-menu) ──────────────────────────────────
  // Any element carrying data-chat-menu="N" opens the widget and sends N.
  //
  // Menu numbers are DATA, not constants: they are built at runtime from
  // office-services `menu_number` (see websiteChat.js buildWelcomeMenu and the
  // n8n [IDLE] Main Menu node). A number hardcoded here would silently point at
  // the wrong flow if someone renumbers a service in Service Builder — so we
  // resolve against the live menu by label and treat the attribute as fallback.
  var menuIndexPromise = null;

  function loadMenuIndex() {
    if (menuIndexPromise) return menuIndexPromise;
    menuIndexPromise = fetch(chatApiBase.replace(/\/$/, '') + '/api/public/website-chat/menu', {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    }).then(function (res) {
      return res.json();
    }).then(function (data) {
      var rows = [];
      if (data && data.ok && data.menu) {
        String(data.menu).split('\n').forEach(function (line) {
          var m = line.match(/^\s*(\d{1,3})\s*-\s*(.+?)\s*$/);
          if (m) rows.push({ num: m[1], label: m[2] });
        });
      }
      return rows;
    }).catch(function () { return []; });
    return menuIndexPromise;
  }

  // `match` is a stable fragment of the service label (e.g. "قطار الحرمين").
  function resolveMenuNumber(fallback, match) {
    if (!match) return Promise.resolve(fallback);
    return loadMenuIndex().then(function (rows) {
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].label.indexOf(match) !== -1) return rows[i].num;
      }
      return fallback;   // service renamed/removed, or menu unreachable
    });
  }

  // Owner decision (2026-08-02): consistent switching between website services
  // outweighs preserving an unfinished flow. A visitor who already has history
  // (or already picked a service) is RESET first with the real reset command,
  // then given the newly selected service — see the click handler below.
  //
  // RESET_TOKEN is the brain's canonical "back to main menu" command. Verified
  // in the live published AMEEN-V1 workflow, node [SPINE] Pre-Process:
  //   const isMenu = ['00', 'جديد', 'ابدأ', ...]
  // It is handled BEFORE any channel branching, so it applies to website chat
  // exactly as it does to Telegram/Messenger.
  var RESET_TOKEN = '00';

  // The brain's staff-handoff command. Verified in the live AMEEN-V1 workflow,
  // node [SPINE] Pre-Process: `const isHandoff = ['#', 'موظف', ...]`.
  var HANDOFF_TOKEN = '#';

  // True when this trigger already IS the reset command, so we never send 00
  // twice. Compared against the RESOLVED value, not the raw attribute, so a
  // trigger that resolves to the reset command through the live menu is also
  // covered. Deliberately generic — no per-menu-number special cases.
  function isResetToken(value) {
    return String(value == null ? '' : value).trim() === RESET_TOKEN;
  }

  // Owner decision (2026-08-02): the handoff is exempt from the reset. Sending
  // 00 before # would clear current_state/module/module_step, so the employee
  // would receive the visitor with their booking context already wiped — the
  // opposite of what a handoff needs. Same shape as isResetToken: a single
  // token-level predicate, no per-service-number branching.
  function isHandoffToken(value) {
    return String(value == null ? '' : value).trim() === HANDOFF_TOKEN;
  }

  function hasExistingHistory() {
    var vid = getStoredVisitorId();
    if (!vid) return Promise.resolve(false);
    return fetch(chatApiBase.replace(/\/$/, '') + '/api/public/website-chat/conversation?visitor_id=' + encodeURIComponent(vid), {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    }).then(function (res) {
      return res.json();
    }).then(function (data) {
      return Boolean(data && Array.isArray(data.messages) && data.messages.length > 0);
    }).catch(function () {
      return true;   // unknown → assume returning, the safe direction
    });
  }

  // ── Reset acknowledgement (Task 2) ────────────────────────────────────────
  // POST /website-chat/message blocks server-side in waitForReply() for up to
  // WEBSITE_CHAT_REPLY_WAIT_MS (currently 9000ms) and returns the bot's real
  // reply — so a resolved promise USUALLY means the brain processed the turn.
  // But on timeout the controller substitutes a generic fallback reply, and the
  // caller cannot tell the difference. That is the actual race behind the
  // reported bug: 00 "succeeded", the brain was still mid-flow, and the service
  // number landed as an answer to the previous question.
  //
  // So we do not trust submission — we verify the CONTENT. If the reply to 00
  // is the main menu we proceed immediately; otherwise we poll the conversation
  // for a newer bot message that is the main menu, bounded and cancellable.
  var MENU_ACK_TIMEOUT_MS = 14000;
  var MENU_ACK_POLL_MS = 1000;

  // Signature of the real menu. Uses the server's own header text, plus the
  // control rows, so it tracks Service Builder changes instead of hardcoding
  // service labels.
  function looksLikeMainMenu(text) {
    var t = String(text == null ? '' : text);
    if (!t) return false;
    if (t.indexOf('اختار رقم الخدمة') !== -1) return true;
    return t.indexOf('99-') !== -1 && t.indexOf('#-') !== -1;
  }

  // Snapshot of the conversation taken BEFORE 00 is sent. Acknowledgement is
  // only accepted for a bot message that is provably absent from this snapshot,
  // so an old main menu already sitting in history can never satisfy it.
  function captureBaseline() {
    var vid = getStoredVisitorId();
    if (!vid) return Promise.resolve({ ids: {}, count: 0, lastAt: 0 });
    return fetch(chatApiBase.replace(/\/$/, '') + '/api/public/website-chat/conversation?visitor_id=' + encodeURIComponent(vid), {
      method: 'GET', headers: { 'Accept': 'application/json' }
    }).then(function (r) { return r.json(); }).then(function (data) {
      var msgs = (data && Array.isArray(data.messages)) ? data.messages : [];
      var ids = {}, lastAt = 0;
      msgs.forEach(function (m) {
        if (m && m.id) ids[String(m.id)] = true;
        var t = Date.parse(m && m.created_at) || 0;
        if (t > lastAt) lastAt = t;
      });
      return { ids: ids, count: msgs.length, lastAt: lastAt, startedAt: Date.now() };
    }).catch(function () { return { ids: {}, count: 0, lastAt: 0, startedAt: Date.now() }; });
  }

  function isBotMessage(m) {
    if (!m) return false;
    if (m.direction === 'outbound') return true;
    return Boolean(m.sender_type) && m.sender_type !== 'customer';
  }

  // Strictly newer than the baseline: an id we had not seen, or a timestamp
  // after the last one we had. Text matching alone is never sufficient.
  function isNewerThanBaseline(m, base) {
    if (!m) return false;
    if (m.id && base.ids[String(m.id)]) return false;      // already existed
    if (m.id && !base.ids[String(m.id)]) return true;      // genuinely new id
    var t = Date.parse(m.created_at) || 0;
    return t > base.lastAt;
  }

  // Polls until a NEW bot message that is the main menu appears.
  function confirmMainMenu(base, token) {
    var deadline = Date.now() + MENU_ACK_TIMEOUT_MS;
    var vid = getStoredVisitorId();
    if (!vid) return Promise.resolve(false);

    return new Promise(function (resolve) {
      (function poll() {
        if (token.cancelled) return resolve(false);
        if (Date.now() > deadline) return resolve(false);
        fetch(chatApiBase.replace(/\/$/, '') + '/api/public/website-chat/conversation?visitor_id=' + encodeURIComponent(vid), {
          method: 'GET', headers: { 'Accept': 'application/json' }
        }).then(function (r) { return r.json(); }).then(function (data) {
          var msgs = (data && Array.isArray(data.messages)) ? data.messages : [];
          for (var i = msgs.length - 1; i >= 0; i--) {
            var m = msgs[i];
            if (isBotMessage(m) && isNewerThanBaseline(m, base) && looksLikeMainMenu(m.text)) {
              return resolve(true);
            }
          }
          setTimeout(poll, MENU_ACK_POLL_MS);
        }).catch(function () { setTimeout(poll, MENU_ACK_POLL_MS); });
      })();
    });
  }

  // One switch transaction at a time; a new one cancels any stale polling.
  var activeSwitch = null;

  var quickLinkBusy = false;

  // The in-flight flag alone is not enough. A reset+select is two chained
  // requests, so the busy window closes the moment the pair completes — a
  // double-click (or an impatient second tap on mobile) landing just after that
  // fires a SECOND full 00+number sequence. Observed in browser testing as
  // ["00","6","00","6"]. This short trailing cooldown swallows that second
  // activation. It delays no message: the first sequence is already sent, and a
  // deliberate later click is unaffected.
  var QUICK_LINK_COOLDOWN_MS = 800;
  var quickLinkCooldownTimer = null;

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-chat-menu]') : null;
    if (!el) return;

    e.preventDefault();

    // preventDefault stops the hash navigation, but a clicked <a> still takes
    // focus and the browser may scroll it into view. Opening the chat must not
    // move the page at all (Task 3), so pin the scroll position across the
    // frames in which focus/layout settle.
    var pinX = window.scrollX, pinY = window.scrollY;
    var pinUntil = Date.now() + 400;
    (function pin() {
      if (window.scrollX !== pinX || window.scrollY !== pinY) window.scrollTo(pinX, pinY);
      if (Date.now() < pinUntil) window.requestAnimationFrame(pin);
    })();

    if (quickLinkBusy) return;          // debounce: one send in flight at a time
    quickLinkBusy = true;
    el.classList.add('is-sending');
    el.setAttribute('aria-busy', 'true');

    function release() {
      el.classList.remove('is-sending');
      el.removeAttribute('aria-busy');
      // Stay "busy" for the cooldown so a double-click cannot start a second
      // 00+number sequence. Cleared on a timer, never left stuck.
      if (quickLinkCooldownTimer) clearTimeout(quickLinkCooldownTimer);
      quickLinkCooldownTimer = setTimeout(function () {
        quickLinkCooldownTimer = null;
        quickLinkBusy = false;
      }, QUICK_LINK_COOLDOWN_MS);
    }

    openChat();

    var token = el.getAttribute('data-chat-menu');
    var match = el.getAttribute('data-chat-match');

    // Resolve the target value and the visitor's history state in parallel;
    // neither depends on the other, and both must be known before we send.
    // '#' (staff handoff) is not a numbered row; send it verbatim.
    var resolveValue = isHandoffToken(token)
      ? Promise.resolve(HANDOFF_TOKEN)
      : resolveMenuNumber(token, match);

    Promise.all([resolveValue, hasExistingHistory()]).then(function (out) {
      var value = out[0];
      var returning = out[1];

      // Fresh visitor asking for the main menu: the greeting already IS the
      // live server menu, so sending 00 would only duplicate it.
      if (isResetToken(value) && !returning) return;

      // Send exactly one message when:
      //   - the visitor is fresh (a new conversation never gets 00), or
      //   - the trigger already IS the reset command (never send 00 twice), or
      //   - the trigger is the staff handoff (keeps its context).
      if (!returning || isResetToken(value) || isHandoffToken(value)) {
        return sendChatMessage(value, { keepFocus: true });
      }

      // Returning visitor switching service: reset, WAIT FOR THE BRAIN TO
      // CONFIRM it is back on the main menu, only then send the number.
      if (activeSwitch) activeSwitch.cancelled = true;
      var token = activeSwitch = { cancelled: false };

      // Baseline BEFORE the reset, so an existing menu cannot be mistaken for
      // acknowledgement of this reset.
      return captureBaseline()
        .then(function (base) {
          return sendChatMessage(RESET_TOKEN, { keepFocus: true })
            .then(function () { return confirmMainMenu(base, token); });
        })
        .then(function (confirmed) {
          if (token.cancelled) return;
          if (!confirmed) {
            // Never fire the number into an unknown state.
            showChatNotice('تعذّر الرجوع للقائمة الرئيسية الآن. اكتب 00 ثم اختر الخدمة، أو حاول مرة أخرى.');
            return;
          }
          return sendChatMessage(value, { keepFocus: true });
        });
    }).then(release, release);
  });

  // ── Passport image attach (MC-4ZG) ────────────────────────────────────────
  // Sends an inline passport photo through the SAME website-chat endpoint as text.
  // The backend carries it as a data: URL → n8n brain → canonical /channel-passport-intake
  // (channel=website). Only processed as a passport when the visitor is mid-booking
  // (awaiting passports); otherwise the brain treats it as a normal message.
  var chatFileInput = document.getElementById('chat-file-input');
  var chatAttachBtn = document.getElementById('chat-attach-btn');
  if (chatAttachBtn && chatFileInput) {
    chatAttachBtn.addEventListener('click', function () { chatFileInput.click(); });
    chatFileInput.addEventListener('change', function () {
      var file = chatFileInput.files && chatFileInput.files[0];
      chatFileInput.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type || '')) { showToast('من فضلك أرفق صورة جواز السفر'); return; }
      if (file.size > 6 * 1024 * 1024) { showToast('حجم الصورة كبير (الحد 6 ميجابايت)'); return; }
      chatInteracted = true;
      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = String(reader.result || '');
        var b64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
        if (!b64) { showToast('تعذّر قراءة الصورة'); return; }
        addChatMessage('📎 تم إرفاق صورة جواز السفر', 'user', 'local:file:' + Date.now());
        scrollChatToBottom();
        var status = addChatMessage('جاري إرسال صورة الجواز ومعالجتها...', 'status', 'local:status:' + Date.now());
        scrollChatToBottom();
        if (chatAttachBtn) chatAttachBtn.disabled = true;
        fetch(chatApiBase.replace(/\/$/, '') + '/api/public/website-chat/message', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            visitor_id: getVisitorId(),
            message: '',
            image_base64: b64,
            image_mime: file.type || 'image/jpeg',
            page_url: window.location.href
          })
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            if (!res.ok || data.ok === false) throw new Error(data.error || 'SEND_FAILED');
            return data;
          });
        }).then(function (data) {
          if (status) status.remove();
          addChatMessage(data.reply || 'تم استلام صورة الجواز وجاري مراجعتها. هنأكد عليك بعد المراجعة.', 'bot', 'reply:' + (data.conversation_id || '') + ':' + Date.now());
          scrollChatToBottom();
          if (data.visitor_id) { try { localStorage.setItem(visitorKey, data.visitor_id); } catch (_) {} }
          loadConversationHistory({ silent: true, forceScroll: true });
        }).catch(function () {
          if (status) status.remove();
          addChatMessage('تعذّر إرسال صورة الجواز الآن. حاول مرة أخرى أو استخدم واتساب/تليجرام.', 'bot', 'local:error:' + Date.now());
          scrollChatToBottom();
        }).finally(function () {
          if (chatAttachBtn) chatAttachBtn.disabled = false;
        });
      };
      reader.readAsDataURL(file);
    });
  }
});

/* ---- Hero video (cross-faded loop) ----
   The supplied clip does not loop seamlessly — its first and last frames
   differ noticeably — so instead of a hard cut we run two stacked layers and
   dissolve the next pass in over the tail of the current one.

   Driven by `timeupdate` rather than requestAnimationFrame: rAF is throttled
   to a near-stop in background tabs (and in headless), which would strand a
   layer on its final frame. `ended` is kept as a guaranteed safety net. */
(function () {
  var a = document.querySelector('.hero-video-a');
  var b = document.querySelector('.hero-video-b');
  if (!a) return;

  var FADE = 0.7;                       // seconds; must match --hero-fade in CSS
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduce || !b) {
    if (reduce) { a.removeAttribute('autoplay'); a.pause(); }
    return;
  }

  var layers = [a, b];
  var idx = 0;                          // index of the layer currently on screen
  var swapping = false;
  var started = false;

  function play(v) {
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }

  function swap() {
    if (swapping) return;
    swapping = true;

    var cur = layers[idx];
    var nxt = layers[1 - idx];

    try { nxt.currentTime = 0; } catch (e) {}
    play(nxt);
    nxt.classList.add('is-visible');
    cur.classList.remove('is-visible');

    window.setTimeout(function () {
      cur.pause();
      try { cur.currentTime = 0; } catch (e) {}
      idx = 1 - idx;
      swapping = false;
    }, FADE * 1000);
  }

  function onTimeUpdate(e) {
    var cur = e.target;
    if (swapping || cur !== layers[idx] || !cur.duration) return;
    if (cur.currentTime >= cur.duration - FADE) swap();
  }

  // Safety net: if a layer ever reaches the end without the fade firing,
  // swap immediately rather than freezing on the last frame.
  function onEnded(e) {
    if (e.target !== layers[idx]) return;
    swap();
  }

  layers.forEach(function (v) {
    v.addEventListener('timeupdate', onTimeUpdate);
    v.addEventListener('ended', onEnded);
  });

  function start() {
    if (started) return;
    started = true;

    // JS owns the loop from here; drop the no-JS hard-cut fallback.
    a.removeAttribute('loop');
    a.loop = false;

    // Same URL as A, so this is served from cache rather than re-downloaded.
    if (!b.src) { b.src = a.currentSrc || a.querySelector('source').src; }
    b.load();

    a.classList.add('is-visible');
    play(a);
  }

  a.addEventListener('canplaythrough', start);
  if (a.readyState >= 4) start();

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      a.pause(); b.pause();
    } else if (started) {
      play(layers[idx]);
    }
  });
})();
