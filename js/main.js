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
  document.querySelectorAll('a[href^="#"]:not([data-chat-menu])').forEach(function (anchor) {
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

  // ---- Website chat: the main button and every service link open the chat at /chat/ in a panel over the page ----
  var chatLauncher = document.querySelector('.chat-launcher');
  var chatOverlay = null, chatFrame = null, chatReady = false, chatPending = null, chatOpen = false, chatReturnFocus = null;

  function chatPost(message) {
    if (chatReady && chatFrame && chatFrame.contentWindow) chatFrame.contentWindow.postMessage(message, window.location.origin);
  }

  function fitChat() {
    var vv = window.visualViewport;
    if (!chatOverlay) return;
    var phone = window.innerWidth < 600;                // follow the visible area so the keyboard never hides the input
    chatOverlay.style.height = phone && vv ? Math.round(vv.height) + 'px' : '';
    chatOverlay.style.top = phone && vv ? Math.round(vv.offsetTop) + 'px' : '';
  }

  function buildChat() {
    chatOverlay = document.createElement('div');
    chatOverlay.className = 'nour-overlay';
    chatOverlay.id = 'nour-chat';
    chatOverlay.setAttribute('role', 'dialog');
    chatOverlay.setAttribute('aria-label', 'محادثة مكتب الأمين');
    chatFrame = document.createElement('iframe');
    chatFrame.title = 'محادثة مكتب الأمين';
    chatFrame.src = 'chat/?embed=1&v=20261204-3';
    chatOverlay.appendChild(chatFrame);
    document.body.appendChild(chatOverlay);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', fitChat);
      window.visualViewport.addEventListener('scroll', fitChat);
    }
    window.addEventListener('resize', fitChat);
  }

  function showChat(open) {
    chatOpen = open;
    chatOverlay.classList.toggle('open', open);
    document.documentElement.classList.toggle('nour-lock', open);
    if (chatLauncher) chatLauncher.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open && chatLauncher) { chatLauncher.classList.remove('has-unread'); chatLauncher.removeAttribute('data-unread'); }
    chatPost({ type: 'alameen-chat-visibility', visible: open });
    if (!open && chatReturnFocus && chatReturnFocus.focus) chatReturnFocus.focus({ preventScroll: true });
  }

  function openChat(request) {
    if (!chatOverlay) buildChat();
    if (!chatOpen) {
      chatReturnFocus = document.activeElement;
      // one history entry, so the phone's Back button closes the chat instead of leaving the site
      if (!(window.history.state && window.history.state.nourChat)) window.history.pushState({ nourChat: true }, '');
      fitChat();
      window.requestAnimationFrame(function () { showChat(true); });
      chatOpen = true;
    }
    if (request) { if (chatReady) chatPost(request); else chatPending = request; }
  }

  function closeChat() {
    if (!chatOpen) return;
    if (window.history.state && window.history.state.nourChat) window.history.back();
    else showChat(false);
  }

  window.addEventListener('popstate', function (e) {
    if (!chatOverlay) return;
    if (e.state && e.state.nourChat) showChat(true);
    else if (chatOpen) showChat(false);
  });

  window.addEventListener('message', function (e) {
    if (!chatFrame || e.source !== chatFrame.contentWindow || e.origin !== window.location.origin || !e.data) return;
    if (e.data.type === 'alameen-chat-ready') {
      chatReady = true;
      chatPost({ type: 'alameen-chat-visibility', visible: chatOpen });
      if (chatPending) { chatPost(chatPending); chatPending = null; }
    } else if (e.data.type === 'alameen-chat-close') {
      closeChat();
    } else if (e.data.type === 'alameen-chat-unread' && !chatOpen && chatLauncher) {
      var n = Number(chatLauncher.getAttribute('data-unread') || 0) + 1;
      chatLauncher.setAttribute('data-unread', n > 9 ? '9' : String(n));
      chatLauncher.classList.add('has-unread');
    }
  });

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeChat(); });
  if (chatLauncher) chatLauncher.addEventListener('click', function () { openChat(null); });

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-chat-menu]') : null;
    if (!el) return;
    e.preventDefault();
    openChat({ type: 'alameen-chat-open', token: el.getAttribute('data-chat-menu'), match: el.getAttribute('data-chat-match') || '' });
  });

  window.AlameenChat = { open: function () { openChat(null); }, close: closeChat };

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
