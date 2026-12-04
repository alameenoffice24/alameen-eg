(function (root) {
  'use strict';
  var K = [], H0 = [], n = 2, found = 0;
  function frac(x) { return ((x - Math.floor(x)) * 4294967296) | 0; }
  while (found < 64) { var prime = true; for (var d = 2; d * d <= n; d += 1) if (n % d === 0) { prime = false; break; }
    if (prime) { if (found < 8) H0.push(frac(Math.pow(n, 1 / 2))); K.push(frac(Math.pow(n, 1 / 3))); found += 1; } n += 1; }
  function sha256(text) {                                   // ASCII input only (token and counter)
    var len = text.length, words = [], i;
    for (i = 0; i < len; i += 1) words[i >> 2] |= text.charCodeAt(i) << (24 - (i % 4) * 8);
    words[len >> 2] |= 0x80 << (24 - (len % 4) * 8);
    var total = (((len + 8) >> 6) + 1) * 16; words[total - 1] = len * 8;
    var h = H0.slice(), w = new Array(64);
    function r(x, s) { return (x >>> s) | (x << (32 - s)); }
    for (var o = 0; o < total; o += 16) {
      var a = h[0], b = h[1], c = h[2], e = h[4], dd = h[3], f = h[5], g = h[6], hh = h[7];
      for (i = 0; i < 64; i += 1) {
        w[i] = i < 16 ? (words[o + i] | 0) : (w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
        var t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        var t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (dd + t1) | 0; dd = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      [a, b, c, dd, e, f, g, hh].forEach(function (v, j) { h[j] = (h[j] + v) | 0; });
    }
    return h;
  }
  function zeroBits(h) { var count = 0; for (var i = 0; i < 8; i += 1) { if (h[i] === 0) { count += 32; continue; } return count + Math.clz32(h[i] >>> 0); } return count; }
  function solve(token, bits) {                             // in slices so the page stays responsive
    return new Promise(function (resolve, reject) {
      var i = 0;
      (function slice() {
        for (var end = i + 4000; i < end; i += 1) if (zeroBits(sha256(token + ':' + i)) >= bits) return resolve(token + ':' + i);
        if (i > 40000000) return reject(new Error('PROOF_FAILED'));
        root.setTimeout(slice, 0);
      })();
    });
  }
  var api = { sha256: sha256, solve: solve };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ChatProof = api;
})(typeof window !== 'undefined' ? window : globalThis);
