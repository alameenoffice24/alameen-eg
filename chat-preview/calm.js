/* Preview 2026-12-08 (owner): calmer chat. Strips emoji from buttons, titles and labels
   (bot message bubbles keep theirs). Presentation only — no logic changes. */
(function () {
  'use strict';
  var EMOJI = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1F3FB}-\u{1F3FF}])(?:️|‍(?:\p{Extended_Pictographic})️?)*️?/gu;
  var SKIP = '.bubble, .msg, textarea, input, script, style, .fl-clock';
  function clean(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var n, list = [];
    while ((n = walker.nextNode())) list.push(n);
    list.forEach(function (t) {
      var el = t.parentElement;
      if (!el || el.closest(SKIP)) return;
      var v = t.nodeValue, out = v.replace(EMOJI, '').replace(/\s{2,}/g, ' ');
      if (out !== v) t.nodeValue = /^\s*$/.test(out) ? '' : out.replace(/^\s+(?=\S)/, v.match(/^\s*/)[0] ? '' : '');
    });
  }
  function start() {
    var app = document.querySelector('.app'); if (!app) return;
    clean(app);
    new MutationObserver(function (records) {
      records.forEach(function (r) {
        if (r.type === 'characterData') { if (r.target.parentElement) clean(r.target.parentElement); return; }
        r.addedNodes.forEach(function (node) { if (node.nodeType === 1) clean(node); else if (node.nodeType === 3 && node.parentElement) clean(node.parentElement); });
      });
    }).observe(app, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
