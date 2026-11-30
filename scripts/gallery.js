'use strict';

/**
 * gallery.js — 여러 화면을 한 번에 캡처 (개발 점검용)
 *   node scripts/gallery.js
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { createServer } = require('./serve');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'screenshots');
const PORT = 9566;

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
const findChrome = () => {
  for (const c of CHROME_CANDIDATES) if (fs.existsSync(c)) return c;
  throw new Error('Chrome 없음');
};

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
  const userDir = fs.mkdtempSync('/tmp/fl-gal-');
  const child = spawn(findChrome(), [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--hide-scrollbars', '--mute-audio', '--no-first-run', '--disable-extensions',
    '--font-render-hinting=none', `--user-data-dir=${userDir}`, `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { env: { ...process.env, LD_LIBRARY_PATH: LIB_PATH }, stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr.on('data', () => {});
  let cdp;
  const errors = [];
  try {
    for (let i = 0; i < 80; i += 1) {
      try { await httpJson(`http://127.0.0.1:${PORT}/json/version`); break; } catch (e) { await sleep(300); }
    }
    const target = await httpJson(`http://127.0.0.1:${PORT}/json/new?about:blank`, 'PUT');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    cdp = new CDP(ws);
    cdp.on((m) => {
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map((a) => a.value || a.description || '').join(' '));
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || ''));
    });
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1200, deviceScaleFactor: 1, mobile: false });

    const ev = async (js) => (await cdp.send('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true })).result.value;

    const pages = [
      ['detail-love', '/?post=p1'],
      ['detail-tarot', '/?post=p22'],
      ['detail-saju', '/?post=p12'],
      ['board-love', '/?board=love'],
      ['board-saju', '/?board=saju'],
      ['write', '/?view=write'],
      ['board-card', '/?board=love&vm=card'],
      ['all', '/?board=all&sort=latest'],
    ];

    // 로그인 먼저 (익명 글쓰기 화면 확인용)
    await cdp.send('Page.navigate', { url: `${base}/?board=best` });
    await sleep(1600);
    await ev(`(async () => {
      document.querySelector('#userChip').click();
      await new Promise(r => setTimeout(r, 300));
      const i = document.querySelector('#loginNick');
      i.value = '검증테스터';
      i.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-action="submit-login"]').click();
      return true;
    })()`);
    await sleep(700);

    for (const [name, p] of pages) {
      await cdp.send('Page.navigate', { url: `${base}${p}` });
      await sleep(1700);
      const data = (await cdp.send('Page.captureScreenshot', { format: 'png' })).data;
      fs.writeFileSync(path.join(SHOTS, `g-${name}.png`), Buffer.from(data, 'base64'));
      const info = await ev(`({ h: document.body.scrollHeight, ow: document.documentElement.scrollWidth - innerWidth })`);
      console.log(name, JSON.stringify(info));
    }

    // 카드 고르기 모달
    await cdp.send('Page.navigate', { url: `${base}/?view=write` });
    await sleep(1400);
    await ev(`document.querySelector('[data-action="open-card-picker"]').click()`);
    await sleep(500);
    const modal = (await cdp.send('Page.captureScreenshot', { format: 'png' })).data;
    fs.writeFileSync(path.join(SHOTS, 'g-card-picker.png'), Buffer.from(modal, 'base64'));

    // 다크 모드 상세
    await cdp.send('Page.navigate', { url: `${base}/?post=p3` });
    await sleep(1200);
    await ev(`document.querySelector('#themeToggle').click()`);
    await sleep(700);
    const dark = (await cdp.send('Page.captureScreenshot', { format: 'png' })).data;
    fs.writeFileSync(path.join(SHOTS, 'g-dark-detail.png'), Buffer.from(dark, 'base64'));

    console.log('ERRORS:', errors.length ? errors.slice(0, 6) : 'none');
  } catch (err) {
    console.error('GALLERY FAIL', err);
  } finally {
    try { if (cdp) await cdp.send('Browser.close'); } catch (e) { /* noop */ }
    child.kill('SIGKILL');
    server.close();
  }
})();
