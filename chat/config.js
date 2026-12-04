(function (root) {
  'use strict';
  var override = root.CHAT_REAL_API_BASE;
  root.CHAT_CONFIG = {
    mode: 'mock',
    handoff: 'real',
    search: 'real',
    apiBase: typeof override === 'string' && override ? override : 'https://agency-booking.alameen-eg.xyz'
  };
})(window);
