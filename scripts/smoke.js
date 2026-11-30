'use strict';

/**
 * smoke.js — 개발 중 빠른 시각 점검 (헤드리스 Chrome + CDP, 외부 패키지 0)
 *   node scripts/smoke.js [urlPath]
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { createServer } = require('./serve');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'screenshots');
const PORT = 9555;

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/workspace/.cache/puppeteer/chrome/_unz/chrome-linux64/chrome',
  '/workspace/.cache/puppeteer/chrome/linux-131.0.6778.204/chrome-linux64/chrome',
].filter(Boolean);
const LIB_PATH = [
  '/workspace/.tools/chrome-libs/usr/lib/x86_64-linux-gnu',
  '/workspace/.cache/chrome-libs/usr/lib/x86_64-linux-gnu',
].join(':');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  for (const c of CHROME_CANDIDATES) if (fs.existsSync(c)) return c;
  throw new Error('Chrome을 찾지 못했습니다.');
}

function httpJson(url, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method }, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; });
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(new Error(d.slice(0, 100))); } });
    });
    req.on('error', reject);
    req.end();
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.listeners = [];
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
        return;
      }
      this.listeners.forEach((l) => l(m));
    });
  }
  send(method, params = {}) {
    const id = (this.id += 1);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`timeout ${method}`)); } }, 30000);
    });
  }
  on(l) { this.listeners.push(l); }
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const chrome = findChrome();
  const userDir = fs.mkdtempSync('/tmp/fl-smoke-');
  const child = spawn(chrome, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--hide-scrollbars', '--mute-audio', '--no-first-run', '--disable-extensions',
    '--font-render-hinting=none', `--user-data-dir=${userDir}`, `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { env: { ...process.env, LD_LIBRARY_PATH: LIB_PATH }, stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr.on('data', () => {});

  let cdp;
  const errors = [];
  const logs = [];
  try {
    for (let i = 0; i < 80; i += 1) {
      try { await httpJson(`http://127.0.0.1:${PORT}/json/version`); break; } catch (e) { await sleep(300); }
    }
    const target = await httpJson(`http://127.0.0.1:${PORT}/json/new?about:blank`, 'PUT');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    cdp = new CDP(ws);
    cdp.on((m) => {
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        errors.push((m.params.args || []).map((a) => a.value || a.description || '').join(' '));
      }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || ''));
      if (m.method === 'Log.entryAdded') logs.push(`${m.params.entry.level}: ${m.params.entry.text}`);
    });
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1200, deviceScaleFactor: 1, mobile: false });
    const target1 = process.argv[2] || '/?board=best';
    const EXT = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') : base;
    await cdp.send('Page.navigate', { url: `${EXT}${target1}` });
    await sleep(2200);

    const info = await cdp.send('Runtime.evaluate', {
      expression: `(() => ({
        title: document.title,
        rows: document.querySelectorAll('.post-row').length,
        cards: document.querySelectorAll('.post-card').length,
        widgets: document.querySelectorAll('#rightRail .widget').length,
        hero: !!document.querySelector('.hero'),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        scrollY: window.scrollY,
        hero: !!document.querySelector('.hero'),
        railScroll: Math.round(document.querySelector('#rightRail').scrollTop),
        firstMain: document.querySelector('#main').firstElementChild ? document.querySelector('#main').firstElementChild.className : null,
        body: document.body.innerText.slice(0, 400),
        rowsSample: [...document.querySelectorAll('.post-row')].slice(0,8).map((r) => ({ badges: [...r.querySelectorAll('.badge')].map((b) => b.textContent), rank: r.querySelector('.pr-rank').textContent, side: r.querySelector('.pr-side').innerText })),
        boxes: (() => {
          const rail = document.querySelector('#rightRail');
          const out = {};
          for (const sel of ['.energy-widget', '.ew-top', '.ew-sign', '.ew-lucky', '.ew-lucky > div', '.ew-card', '.flip-card']) {
            const el = rail.querySelector(sel);
            if (!el) { out[sel] = null; continue; }
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            out[sel] = { top: Math.round(r.top), h: Math.round(r.height), sh: el.scrollHeight, of: cs.overflow, disp: cs.display, pos: cs.position };
          }
          return out;
        })(),
        rail: [...document.querySelectorAll('#rightRail > *')].map((w) => ({ cls: w.className, h: Math.round(w.getBoundingClientRect().height), top: Math.round(w.getBoundingClientRect().top) })),
        ewLucky: (() => { const e = document.querySelector('.ew-lucky'); if (!e) return null; const r = e.getBoundingClientRect(); return { h: Math.round(r.height), scrollH: e.scrollHeight }; })(),
        railFlex: getComputedStyle(document.querySelector('.energy-widget')).flex
      }))()`,
      returnByValue: true,
    });
    console.log(JSON.stringify(info.result.value, null, 2));

    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, 'smoke-desktop-v2.png'), Buffer.from(shot.data, 'base64'));

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp.send('Page.navigate', { url: `${EXT}${target1}` });
    await sleep(1800);
    const mob = await cdp.send('Runtime.evaluate', {
      expression: `(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth,
        scrollY: window.scrollY,
        hero: !!document.querySelector('.hero'),
        railScroll: Math.round(document.querySelector('#rightRail').scrollTop),
        firstMain: document.querySelector('#main').firstElementChild ? document.querySelector('#main').firstElementChild.className : null, h: document.body.scrollHeight }))()`,
      returnByValue: true,
    });
    console.log('mobile overflow/height', JSON.stringify(mob.result.value));
    const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, 'smoke-mobile-v2.png'), Buffer.from(shot2.data, 'base64'));

    console.log('\nCONSOLE ERRORS:', errors.length ? errors.slice(0, 8) : 'none');
    console.log('LOG:', logs.slice(0, 10));
  } catch (err) {
    console.error('SMOKE FAIL', err);
  } finally {
    try { if (cdp) await cdp.send('Browser.close'); } catch (e) { /* noop */ }
    child.kill('SIGKILL');
    server.close();
  }
})();
