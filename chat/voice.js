/* Chat microphone (2026-12-22). Explicit customer action only: nothing is recorded until the customer taps the mic AND
   the browser permission is granted. States: idle -> recording (timer, cancel, stop) -> recorded (cancel, send) -> sending.
   The audio goes to the office server only when "إرسال" is tapped, is turned into text there and is discarded; the text
   then goes through the chat exactly like typed text. Unsupported browser -> the mic button simply stays hidden. */
(function (root) {
  'use strict';
  var MAX_SECONDS = 60;
  function supported() {
    return !!(root.navigator && root.navigator.mediaDevices && root.navigator.mediaDevices.getUserMedia && root.MediaRecorder);
  }
  function pickMime() {
    var list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    for (var i = 0; i < list.length; i += 1) { try { if (root.MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) { /* next */ } }
    return '';
  }
  function el(tag, cls, text) { var n = root.document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function fmt(s) { return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

  /* opts: composer, apiBase, visitorId(), onText(text, confirm), onNotice(text), busy() */
  function init(opts) {
    if (!supported() || !opts || !opts.composer) return null;
    var composer = opts.composer, input = composer.querySelector('input');
    var mic = el('button', 'mic'); mic.type = 'button'; mic.setAttribute('aria-label', 'سجّل رسالة صوتية'); mic.title = 'سجّل رسالة صوتية';
    mic.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V22h2v-3.08A7 7 0 0 0 19 12h-2z"/></svg>';
    composer.insertBefore(mic, composer.querySelector('.send'));
    var bar = el('div', 'rec-bar'); bar.hidden = true; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'تسجيل رسالة صوتية');
    var dot = el('span', 'rec-dot'); dot.setAttribute('aria-hidden', 'true');
    var timer = el('span', 'rec-time', '0:00'); var live = el('span', 'rec-live', 'بسجّل…'); live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
    var cancel = el('button', 'rec-btn rec-cancel', 'إلغاء'); cancel.type = 'button';
    var stop = el('button', 'rec-btn rec-stop', 'إيقاف'); stop.type = 'button';
    var send = el('button', 'rec-btn rec-send', 'إرسال'); send.type = 'button';
    [dot, timer, live, cancel, stop, send].forEach(function (n) { bar.appendChild(n); });
    composer.parentNode.insertBefore(bar, composer);

    var rec = null, stream = null, chunks = [], tick = null, secs = 0, blob = null, state = 'idle', mime = '';
    function setState(next) {
      state = next; bar.hidden = next === 'idle'; composer.hidden = next !== 'idle';
      stop.hidden = next !== 'recording'; send.hidden = next !== 'recorded'; dot.hidden = next !== 'recording';
      live.textContent = next === 'recording' ? 'بسجّل…' : next === 'recorded' ? 'التسجيل جاهز' : next === 'sending' ? 'بحوّل الصوت لكلام…' : '';
      cancel.disabled = next === 'sending'; send.disabled = next === 'sending';
    }
    function release() {
      clearInterval(tick); tick = null;
      if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }   // the microphone is released at once
      rec = null;
    }
    function reset() { release(); chunks = []; blob = null; secs = 0; timer.textContent = '0:00'; setState('idle'); }
    function finishRecording() {
      if (!rec || rec.state === 'inactive') return;
      try { rec.stop(); } catch (e) { reset(); }
    }
    mic.addEventListener('click', function () {
      if (state !== 'idle' || (opts.busy && opts.busy())) return;
      root.navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
        stream = s; mime = pickMime(); chunks = []; blob = null; secs = 0;
        try { rec = mime ? new root.MediaRecorder(s, { mimeType: mime }) : new root.MediaRecorder(s); } catch (e) { release(); opts.onNotice('المتصفح مش بيدعم التسجيل. اكتب طلبك كتابة 🙏'); return; }
        rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
        rec.onstop = function () {
          var wasCancelled = state === 'idle';
          release();
          if (wasCancelled) return;
          blob = new root.Blob(chunks, { type: (rec && rec.mimeType) || mime || 'audio/webm' }); chunks = [];
          if (!blob.size) { reset(); opts.onNotice('التسجيل طلع فاضي. جرّب تاني أو اكتب طلبك 🙏'); return; }
          setState('recorded');
        };
        rec.start(); setState('recording'); timer.textContent = '0:00';
        tick = root.setInterval(function () { secs += 1; timer.textContent = fmt(secs); if (secs >= MAX_SECONDS) finishRecording(); }, 1000);
      }).catch(function () {
        opts.onNotice('مقدرتش أوصل للميكروفون (الإذن مش متاح). تقدر تكتب طلبك كتابة 🙏');
      });
    });
    stop.addEventListener('click', finishRecording);
    cancel.addEventListener('click', function () { var r = rec; state = 'idle'; if (r && r.state !== 'inactive') { try { r.stop(); } catch (e) { /* ignore */ } } reset(); });
    send.addEventListener('click', function () {
      if (state !== 'recorded' || !blob) return;
      var body = blob; setState('sending');
      var url = opts.apiBase + '/api/public/website-chat/voice?visitor_id=' + encodeURIComponent(opts.visitorId());
      root.fetch(url, { method: 'POST', headers: { 'Content-Type': body.type || 'audio/webm' }, body: body }).then(function (r) {
        if (r.status === 429) throw new Error('rate'); if (!r.ok) throw new Error('http'); return r.json();
      }).then(function (d) {
        reset();
        if (!d || !d.ok || !d.text) { opts.onNotice('معلش، التسجيل مش واضح عندي كفاية. ممكن تبعته تاني أو تكتبلي طلبك؟'); return; }
        opts.onText(d.text, d.confirm || null);
      }).catch(function (e) {
        reset(); opts.onNotice(e && e.message === 'rate' ? 'استنى شوية وابعت التسجيل تاني 🙏' : 'مقدرتش أوصّل التسجيل. اكتب طلبك كتابة أو جرّب تاني 🙏');
      });
    });
    return { reset: reset };
  }
  root.ChatVoice = { init: init, supported: supported };
})(window);
