(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ChatSession = api;
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var MAX_STAFF_AGE_MS = 2 * 60 * 60 * 1000;

  function timestamp(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    var parsed = Date.parse(String(value || ''));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function latestActivity(messages) {
    return (messages || []).reduce(function (latest, message) {
      return Math.max(latest, timestamp(message && (message.created_at || message.createdAt || message.updated_at || message.timestamp)));
    }, 0);
  }

  /* Pure restore policy. `now` is required so expiry tests never depend on the wall clock. */
  function restoreDecision(options) {
    options = options || {};
    var now = Number(options.now);
    var maxAgeMs = Number(options.maxAgeMs) || MAX_STAFF_AGE_MS;
    var savedAt = timestamp(options.saved && options.saved.lastActivityAt);
    var lastActivityAt = Math.max(savedAt, timestamp(options.lastActivityAt), latestActivity(options.messages));

    if (options.staffMode !== true) {
      return { restore: false, reason: options.staffMode === false ? 'staff-ended' : 'staff-inactive', lastActivityAt: lastActivityAt };
    }
    if (!lastActivityAt || !Number.isFinite(now) || now - lastActivityAt > maxAgeMs) {
      return { restore: false, reason: 'stale', lastActivityAt: lastActivityAt };
    }
    return { restore: true, reason: 'active', lastActivityAt: lastActivityAt };
  }

  return { MAX_STAFF_AGE_MS: MAX_STAFF_AGE_MS, latestActivity: latestActivity, restoreDecision: restoreDecision };
});
