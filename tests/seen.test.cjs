// «شافها»: the window names an office message only when it is really on the visitor's screen. Real page, made-up server.
// Needs playwright and Chrome (SEEN_PLAYWRIGHT = path of the module); skipped where they are missing.
const test = require('node:test'), assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path');
let pw = null; try { pw = require(process.env.SEEN_PLAYWRIGHT || 'playwright'); } catch (e) { /* skipped */ }
const ROOT = path.join(__dirname, '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.txt': 'text/plain' };

test('open and in front: named; closed, hidden or below the screen: not named', { skip: !pw && 'no playwright', timeout: 60000 }, async () => {
  const site = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); const p = f.endsWith('/') ? f + 'index.html' : f; if (!p.startsWith(ROOT) || !fs.existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); r.end(fs.readFileSync(p)); });
  await new Promise((ok) => site.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${site.address().port}`, b = await pw.chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 780 } })).newPage(), asked = [], errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const at = (n) => new Date(Date.now() - 60000 + n * 1000).toISOString();
    let messages = [{ id: 'c1', direction: 'inbound', sender_type: 'customer', text: 'سلام', created_at: at(0) }, { id: 's1', direction: 'outbound', sender_type: 'admin', text: 'أهلاً بحضرتك', created_at: at(1) }];
    await p.route((u) => u.origin !== base, (r) => {
      const u = new URL(r.request().url()); if (!u.pathname.includes('website-chat')) return r.abort();
      const head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (u.pathname.endsWith('/conversation')) { asked.push(u.searchParams.get('seen')); return r.fulfill({ headers: head, json: { ok: true, messages, staff_mode: true, updated_at: at(2) } }); }
      return r.fulfill({ headers: head, json: { ok: true } });
    });
    const next = async (want, ms = 9000) => { const from = asked.length, end = Date.now() + ms; while (Date.now() < end) { if (asked.slice(from).some((x) => String(x).split(',').includes(want))) return true; await p.waitForTimeout(100); } return false; };
    await p.goto(base + '/chat/'); await p.waitForFunction(() => document.body.innerText.includes('أهلاً بحضرتك'), null, { timeout: 15000 });
    assert.equal(asked[0], null, 'nothing is named before it is drawn');
    assert.ok(await next('s1'), 'the open chat names the message');
    // the page goes behind another one: a new message is drawn but not named
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); });
    messages = [...messages, { id: 's2', direction: 'outbound', sender_type: 'admin', text: 'السعر جاهز', created_at: at(3) }];
    await p.waitForFunction(() => document.body.innerText.includes('السعر جاهز'), null, { timeout: 20000 }); const from = asked.length; await p.waitForTimeout(9000);
    assert.ok(asked.length > from, 'it still asks'); assert.deepEqual([...new Set(asked.slice(from))], [null], 'a page behind names nothing');
    await p.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }); assert.ok(await next('s2', 12000), 'named when he comes back');
    // reading further up while a new one comes: the new one is under the screen
    await p.evaluate(() => { const l = document.querySelector('.msg').parentElement; window.L = l; l.style.maxHeight = '200px'; l.style.height = '200px'; l.style.flex = 'none'; l.style.overflowY = 'auto'; });
    messages = [...messages, ...Array.from({ length: 8 }, (_, i) => ({ id: 'l' + i, direction: 'outbound', sender_type: 'admin', text: 'سطر طويل رقم ' + i, created_at: at(4 + i) }))];
    await p.waitForFunction(() => document.body.innerText.includes('سطر طويل رقم 7')); await p.waitForTimeout(900);
    await p.evaluate(() => { window.L.scrollTop = 0; Object.defineProperty(window.L, 'scrollTop', { configurable: true, get: () => 0, set() {} }); window.L.scrollTo = window.L.scrollBy = () => {}; window.KEEP = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = () => {}; });
    messages = [...messages, { id: 'under', direction: 'outbound', sender_type: 'admin', text: 'تحت الشاشة', created_at: at(20) }]; await p.waitForFunction(() => document.body.innerText.includes('تحت الشاشة'), null, { timeout: 9000 }); await p.waitForTimeout(4000);
    assert.ok(!asked.join().includes('under'), 'under the screen is not seen');
    await p.evaluate(() => { delete window.L.scrollTop; delete window.L.scrollTo; delete window.L.scrollBy; Element.prototype.scrollIntoView = window.KEEP; window.L.scrollTop = window.L.scrollHeight; });
    assert.ok(await next('under'), 'named after scrolling to it'); await p.waitForTimeout(3500); assert.equal(asked.join().split('under').length, 2, 'named once');
    assert.deepEqual(errors, []);
    // inside the site, closed: drawn, not named
    const e = await (await b.newContext({ viewport: { width: 390, height: 780 } })).newPage(), inside = [];
    await e.route((u) => u.origin !== base, (r) => { const u = new URL(r.request().url()); if (!u.pathname.includes('website-chat')) return r.abort(); if (u.pathname.endsWith('/conversation')) inside.push(u.searchParams.get('seen')); return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { ok: true, messages, staff_mode: true, updated_at: at(2) } }); });
    await e.goto(base + '/robots.txt'); await e.evaluate(() => { document.body.innerHTML = '<iframe src="/chat/?embed=1" style="width:380px;height:700px"></iframe>'; window.addEventListener('message', (m) => { if (m.data && m.data.type === 'alameen-chat-ready') m.source.postMessage({ type: 'alameen-chat-visibility', visible: false }, location.origin); }); });
    for (let i = 0; i < 100 && inside.length < 3; i++) await e.waitForTimeout(100);
    assert.ok(inside.length > 1); assert.deepEqual([...new Set(inside)], [null], 'a closed chat names nothing');
    await e.evaluate(() => document.querySelector('iframe').contentWindow.postMessage({ type: 'alameen-chat-visibility', visible: true }, location.origin)); const n = inside.length; for (let i = 0; i < 80 && !inside.slice(n).some(Boolean); i++) await e.waitForTimeout(100);
    assert.ok(inside.slice(n).some(Boolean), 'named after it is opened');
  } finally { await b.close(); site.close(); }
});
