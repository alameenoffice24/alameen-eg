/* Live airport lookup (airport-resolver behind the public chat API). Names of airports the visitor
   has seen are kept locally so a restored conversation still shows names, not bare codes. */
(function (root) {
  'use strict';
  var KEY = 'chat_airports_seen', cache = new Map();
  function seen() { try { var v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (ignore) { return []; } }
  seen().forEach(function (item) { root.Logic.addAirport(item); });
  root.AirportSearch = {
    remember: function (item) {
      root.Logic.addAirport(item);
      var list = seen().filter(function (v) { return v.code !== item.code; });
      list.push({ code: item.code, ar: item.ar });
      try { localStorage.setItem(KEY, JSON.stringify(list.slice(-30))); } catch (ignore) {}
    },
    find: function (query) {
      if (cache.has(query)) return Promise.resolve(cache.get(query));
      var abort = new AbortController(), timer = setTimeout(function () { abort.abort(); }, 6000);
      return fetch(root.CHAT_CONFIG.apiBase + '/api/public/website-chat/airports?q=' + encodeURIComponent(query), { signal: abort.signal })
        .then(function (res) { if (!res.ok) throw new Error('airports ' + res.status); return res.json(); })
        .then(function (data) { if (!data.ok) throw new Error('airports'); cache.set(query, data.airports); return data.airports; })
        .finally(function () { clearTimeout(timer); });
    }
  };
})(window);
