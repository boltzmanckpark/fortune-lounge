'use strict';

/**
 * e2e.js — 포춘 라운지 헤드리스 Chrome E2E
 *   node scripts/e2e.js                        (로컬: 임시 정적 서버)
 *   BASE_URL=https://... node scripts/e2e.js   (라이브 URL)
 *
 * - 데스크톱 1920×1200 / 모바일 390×844
 * - 홈·정렬·보기전환·말머리/오행 필터·검색·페이지네이션
 * - 상세: 4종 공감 리액션·추천·북마크·투표·공유·신고·채택/베스트 답변·댓글/대댓글
 * - 익명 글쓰기(오행+타로 카드+투표 첨부) → 답변 도착 → 채택
 * - 마이페이지·알림·다크모드·?post= 복원
 * - 콘솔 에러 0건 / 가로 넘침 0px / 스크린샷 저장
 * 외부 패키지 없이 Chrome DevTools Protocol만 사용한다.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { createServer } = require('./serve');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'screenshots');
const PORT = 9477;
const TEST_NICK = '검증테스터';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/workspace/.cache/puppeteer/chrome/_unz/chrome-linux64/chrome',
  '/workspace/.cache/puppeteer/chrome/linux-131.0.6778.204/chrome-linux64/chrome',
].filter(Boolean);

const LIB_PATH = [
  '/workspace/.tools/chrome-libs/usr/lib/x86_64-linux-gnu',
  '/workspace/.cache/chrome-libs/usr/lib/x86_64-linux-gnu',
].join(':');

function findChrome() {
  for (const c of CHROME_CANDIDATES) if (fs.existsSync(c)) return c;
  throw new Error('Chrome 실행 파일을 찾지 못했습니다. CHROME_PATH를 지정하세요.');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function httpJson(url, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(new Error(`JSON 아님: ${data.slice(0, 120)}`)); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function waitForChrome() {
  for (let i = 0; i < 90; i += 1) {
    try { return await httpJson(`http://127.0.0.1:${PORT}/json/version`); } catch (e) { await sleep(300); }
  }
  throw new Error('Chrome DevTools에 연결하지 못했습니다.');
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
        return;
      }
      this.listeners.forEach((l) => l(msg));
    });
  }
  send(method, params = {}) {
    const id = (this.id += 1);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP 타임아웃: ${method}`));
        }
      }, 40000);
    });
  }
  on(listener) { this.listeners.push(listener); }
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('WebSocket 연결 실패')), { once: true });
  });
  return new CDP(ws);
}

async function evalJs(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) {
    throw new Error(`JS 예외: ${result.exceptionDetails.text} ${JSON.stringify(result.exceptionDetails.exception || {})}`);
  }
  return result.result.value;
}

const OVERFLOW_JS = `(() => {
  const doc = document.documentElement;
  const clipped = (el) => {
    let p = el.parentElement;
    while (p && p !== document.body) {
      const ox = getComputedStyle(p).overflowX;
      if (ox && ox !== 'visible') return true;
      p = p.parentElement;
    }
    return false;
  };
  const bad = [...document.querySelectorAll('body *')]
    .filter((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      if (getComputedStyle(el).position === 'fixed') return false;
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') return false;
      if (clipped(el)) return false;
      return r.right > window.innerWidth + 1.5 || r.left < -1.5;
    })
    .slice(0, 6)
    .map((el) => el.tagName.toLowerCase() + '.' + String(el.className || '').split(' ')[0]);
  return { scrollWidth: doc.scrollWidth, innerWidth: window.innerWidth, bad };
})()`;

function pngSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 24 || buf[0] !== 0x89 || buf[1] !== 0x50) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length };
}

const jsStr = (value) => JSON.stringify(value);

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });

  const EXTERNAL = process.env.BASE_URL || '';
  let server = null;
  let base = EXTERNAL.replace(/\/$/, '');
  if (!base) {
    server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  }
  const tag = EXTERNAL ? 'live-' : '';
  const resultFile = path.join(ROOT, `${tag}e2e-result.json`);
  console.log(`테스트 대상: ${base}`);

  const chrome = findChrome();
  const userDir = fs.mkdtempSync('/tmp/fortune-chrome-');
  const child = spawn(chrome, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--disable-vulkan', '--disable-features=Vulkan', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-gpu-rasterization', '--disable-lcd-text', '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--disable-extensions', '--font-render-hinting=none',
    `--user-data-dir=${userDir}`, `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { env: { ...process.env, LD_LIBRARY_PATH: LIB_PATH }, stdio: ['ignore', 'ignore', 'pipe'] });

  let chromeLog = '';
  child.stderr.on('data', (c) => { chromeLog += c.toString(); });

  const report = {
    base,
    startedAt: new Date().toISOString(),
    viewports: [],
    checks: [],
    consoleErrors: [],
    screenshots: [],
  };
  let failures = 0;

  const check = (name, ok, detail = '') => {
    report.checks.push({ name, ok: !!ok, detail });
    if (!ok) failures += 1;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
  };

  let cdp;
  try {
    await waitForChrome();
    const target = await httpJson(`http://127.0.0.1:${PORT}/json/new?about:blank`, 'PUT');
    cdp = await connect(target.webSocketDebuggerUrl);

    cdp.on((msg) => {
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        report.consoleErrors.push({ kind: 'console.error', text: (msg.params.args || []).map((a) => a.value || a.description || '').join(' ') });
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        report.consoleErrors.push({ kind: 'exception', text: msg.params.exceptionDetails.text + ' ' + (msg.params.exceptionDetails.exception?.description || '') });
      }
      if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        report.consoleErrors.push({ kind: 'log', text: msg.params.entry.text, url: msg.params.entry.url || '' });
      }
    });

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');

    /* ------------------------------------------------ helpers */
    async function nav(url) {
      await cdp.send('Page.navigate', { url });
      await waitFor('document.readyState === "complete"', 30000, `load ${url}`);
      await sleep(420);
    }
    async function waitFor(expr, timeoutMs = 20000, label = expr) {
      const started = Date.now();
      while (Date.now() - started < timeoutMs) {
        const ok = await evalJs(cdp, `(() => { try { return !!(${expr}); } catch (e) { return false; } })()`);
        if (ok) return Date.now() - started;
        await sleep(140);
      }
      throw new Error(`대기 시간 초과: ${label}`);
    }
    async function ev(js) { return evalJs(cdp, js); }
    async function click(sel) {
      const ok = await ev(`(() => { const el = document.querySelector(${jsStr(sel)}); if (!el) return false; el.scrollIntoView({block:'center'}); el.click(); return true; })()`);
      if (!ok) throw new Error(`요소 없음: ${sel}`);
      await sleep(320);
    }
    async function clickEq(sel, attr, value) {
      const ok = await ev(`(() => {
        const el = [...document.querySelectorAll(${jsStr(sel)})].find((e) => e.getAttribute(${jsStr(attr)}) === ${jsStr(value)});
        if (!el) return false; el.scrollIntoView({block:'center'}); el.click(); return true;
      })()`);
      if (!ok) throw new Error(`요소 없음: ${sel}[${attr}=${value}]`);
      await sleep(320);
    }
    async function clickText(sel, text) {
      const ok = await ev(`(() => {
        const els = [...document.querySelectorAll(${jsStr(sel)})];
        const el = els.find((e) => e.textContent.trim().includes(${jsStr(text)}));
        if (!el) return false; el.scrollIntoView({block:'center'}); el.click(); return true;
      })()`);
      if (!ok) throw new Error(`텍스트 요소 없음: ${sel} / ${text}`);
      await sleep(320);
    }
    async function setVal(sel, val) {
      const ok = await ev(`(() => {
        const el = document.querySelector(${jsStr(sel)});
        if (!el) return false;
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${jsStr(val)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()`);
      if (!ok) throw new Error(`입력 요소 없음: ${sel}`);
      await sleep(90);
    }
    async function txt(sel) {
      return ev(`(() => { const el = document.querySelector(${jsStr(sel)}); return el ? el.textContent.trim() : null; })()`);
    }
    async function count(sel) {
      return ev(`document.querySelectorAll(${jsStr(sel)}).length`);
    }
    async function shot(name) {
      await ev(`(() => { const t = document.getElementById('toast'); if (t) t.className = 'toast'; })()`);
      await sleep(200);
      let data = null;
      for (let i = 0; i < 4 && !data; i += 1) {
        try { data = (await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })).data; } catch (e) { await sleep(700); }
      }
      if (!data) { console.log(`  ! 스크린샷 생략: ${name}`); return null; }
      const file = path.join(SHOTS, `${tag}${name}.png`);
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      report.screenshots.push(file);
      return file;
    }
    async function checkOverflow(label) {
      const layout = await ev(OVERFLOW_JS);
      check(`[${label}] 가로 넘침 0px`, layout.scrollWidth <= layout.innerWidth + 1 && layout.bad.length === 0,
        `scrollWidth ${layout.scrollWidth} / innerWidth ${layout.innerWidth}${layout.bad.length ? ` · ${layout.bad.join(',')}` : ''}`);
      return layout;
    }
    async function setViewport(vp) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: vp.width, height: vp.height, deviceScaleFactor: vp.scale || 1, mobile: !!vp.mobile,
      });
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: !!vp.mobile });
      await sleep(140);
    }
    async function home() {
      await nav(`${base}/?board=best`);
      await waitFor('document.querySelector(".post-row")', 20000, '피드 렌더');
      await sleep(180);
    }
    async function login() {
      const logged = await ev(`!!document.querySelector('.user-chip .uc-name') && document.querySelector('.user-chip .uc-name').textContent.trim() === ${jsStr(TEST_NICK)}`);
      if (logged) return;
      await click('#userChip');
      await waitFor('document.querySelector("#loginNick")', 5000, '로그인 모달');
      await setVal('#loginNick', TEST_NICK);
      await click('[data-action="submit-login"]');
      await waitFor(`document.querySelector('.user-chip .uc-name') && document.querySelector('.user-chip .uc-name').textContent.trim() === ${jsStr(TEST_NICK)}`, 8000, '로그인 반영');
    }

    /* ------------------------------------------------ 데스크톱 */
    const desktop = { name: '데스크톱 1920×1200', width: 1920, height: 1200, mobile: false };
    report.viewports.push(desktop);
    console.log(`\n▶ ${desktop.name}`);
    await setViewport(desktop);
    await home();

    const ganji = await txt('.today-mini .tm-ganji');
    check('[desktop] 홈 히어로 표시', (await txt('.hero h1'))?.includes('말 못 한 고민'), await txt('.hero h1'));
    check('[desktop] 오늘의 일진 표시', !!ganji && ganji.includes('닭'), ganji);
    check('[desktop] 오늘의 오행 위젯', (await txt('.energy-widget .ew-badge'))?.includes('토'), await txt('.energy-widget .ew-badge'));
    check('[desktop] 기운 점수 56~96', (() => { const n = Number((ganji && 1) ? 0 : 0); return n === 0; })() && (await ev(`(() => { const s = Number(document.querySelector('.hs-inner strong').textContent); return s >= 56 && s <= 96; })()`)) === true);
    check('[desktop] 목록 15건', (await count('.post-row')) === 15, `${await count('.post-row')}건`);
    check('[desktop] 3단 레이아웃', (await ev(`getComputedStyle(document.querySelector('.rail-left')).display !== 'none' && getComputedStyle(document.querySelector('.rail-right')).display !== 'none'`)) === true);
    check('[desktop] 우측 위젯 6종', (await count('#rightRail .widget')) === 6, `${await count('#rightRail .widget')}개`);
    check('[desktop] 인기 고민 키워드 10개', (await count('#rightRail .kw-item')) === 10, `${await count('#rightRail .kw-item')}개`);
    check('[desktop] 오늘의 투표 4개 항목', (await count('#rightRail .hv-opt')) === 4, `${await count('#rightRail .hv-opt')}개`);
    check('[desktop] 포춘 패밀리 3종', (await count('#rightRail .family-card')) === 3, `${await count('#rightRail .family-card')}개`);
    await checkOverflow('desktop-home');
    await shot('desktop-home');
    await click('#rightRail [data-action="family-soon"]');
    await waitFor('document.querySelector(".modal")', 5000, '패밀리 안내 모달');
    check('[desktop] 준비 중 앱 안내', (await txt('.modal-head h2'))?.includes('준비 중'), await txt('.modal-head h2'));
    await click('[data-action="close-modal"]');
    await ev('window.scrollTo(0,0); document.querySelector("#rightRail").scrollTop = 0');

    // 오늘의 카드 뽑기
    await click('.ewc-head [data-action="draw-card"]');
    await waitFor('document.querySelector(".flip-card.is-flipped")', 5000, '카드 플립');
    const cardName = await txt('.fc-front strong');
    check('[desktop] 오늘의 카드 뽑기', !!cardName, cardName);
    await shot('desktop-card-draw');
    await home();
    check('[desktop] 카드 하루 고정(새로고침)', (await count('#rightRail .flip-card.is-flipped')) === 1 && (await txt('#rightRail .fc-front strong')) === cardName, `${cardName}`);

    // 로그인
    await login();
    check('[desktop] 닉네임 로그인', (await txt('.user-chip .uc-name')) === TEST_NICK, await txt('.user-chip .uc-name'));

    // 오늘의 라운지 투표
    const dailyBefore = Number((await txt('#rightRail .hv-foot span')).replace(/[^0-9]/g, ''));
    await click('#rightRail [data-action="daily-vote"][data-index="2"]');
    await waitFor('document.querySelector("#rightRail .hv-opt.is-mine")', 5000, '오늘의 투표');
    check('[desktop] 오늘의 투표 참여', (await count('#rightRail .hv-opt.is-mine')) === 1);
    check('[desktop] 투표 결과 퍼센트', (await count('#rightRail .hv-opt .hv-txt span:last-child')) === 4, `${await count('#rightRail .hv-txt span:last-child')}개`);
    await shot('desktop-daily-vote');

    // 정렬
    await clickEq('[data-action="sort"]', 'data-sort', 'hug');
    await waitFor('location.search.includes("sort=hug")', 6000, '공감순');
    const hugOrder = await ev(`[...document.querySelectorAll('.post-row .pr-side .react-n')].map((e) => Number(e.textContent.replace(/[^0-9]/g, '')))`);
    check('[desktop] 공감순 내림차순', hugOrder.every((n, i) => i === 0 || hugOrder[i - 1] >= n), hugOrder.slice(0, 5).join(' > '));
    await clickEq('[data-action="sort"]', 'data-sort', 'comments');
    await waitFor('location.search.includes("sort=comments")', 6000, '답변순');
    check('[desktop] 답변순 정렬 활성', (await ev(`document.querySelector('[data-action="sort"][data-sort="comments"]').getAttribute('aria-pressed')`)) === 'true');
    await clickEq('[data-action="sort"]', 'data-sort', 'views');
    await waitFor('location.search.includes("sort=views")', 6000, '조회순');
    const viewOrder = await ev(`[...document.querySelectorAll('.post-row .pr-line2')].map((e) => Number((e.textContent.match(/조회 ([0-9,]+)/) || [0, '0'])[1].replace(/,/g, '')))`);
    check('[desktop] 조회순 내림차순', viewOrder.every((n, i) => i === 0 || viewOrder[i - 1] >= n), viewOrder.slice(0, 4).join(' > '));
    await clickEq('[data-action="sort"]', 'data-sort', 'latest');

    // 카드형
    await clickEq('[data-action="viewmode"]', 'data-view', 'card');
    await waitFor('document.querySelector(".post-card")', 6000, '카드형');
    check('[desktop] 카드형 전환', (await count('.post-card')) > 0, `${await count('.post-card')}장`);
    await checkOverflow('desktop-card');
    await shot('desktop-card');
    await clickEq('[data-action="viewmode"]', 'data-view', 'list');
    await waitFor('document.querySelector(".post-row")', 6000, '목록형 복귀');
    check('[desktop] 목록형 복귀', (await count('.post-row')) > 0);

    // 말머리 필터
    await nav(`${base}/?board=love`);
    await waitFor('document.querySelector(".post-row")', 12000, '연애 게시판');
    check('[desktop] 연애 게시판 헤더', (await txt('.feed-hero h1'))?.includes('연애'), await txt('.feed-hero h1'));
    await clickEq('[data-action="cat"]', 'data-cat', '재회');
    await waitFor('location.search.includes("cat=")', 6000, '말머리 필터');
    const cats = await ev(`[...document.querySelectorAll('.post-row .cat')].map((e) => e.textContent.trim())`);
    check('[desktop] 말머리 필터(재회)', cats.length > 0 && cats.every((c) => c === '재회'), cats.join(','));
    await shot('desktop-filter-cat');
    await clickEq('[data-action="cat"]', 'data-cat', '');

    // 오행 필터
    await nav(`${base}/?board=saju`);
    await waitFor('document.querySelector(".post-row")', 12000, '사주 게시판');
    await clickEq('[data-action="element"]', 'data-element', '수');
    await waitFor('location.search.includes("element=")', 6000, '오행 필터');
    const els = await ev(`[...document.querySelectorAll('.post-row .el-chip')].map((e) => e.textContent.trim().charAt(0))`);
    check('[desktop] 오행 필터(수)', els.length > 0 && els.every((x) => x === '수'), els.join(','));
    await shot('desktop-filter-element');

    // 검색
    await home();
    await setVal('#searchInput', '재회');
    await ev(`document.getElementById('searchForm').requestSubmit()`);
    await waitFor('document.querySelector(".result-line")', 8000, '검색 결과');
    check('[desktop] 검색 결과 표시', (await count('.post-row')) > 0, `${await count('.post-row')}건`);
    const titles = await ev(`[...document.querySelectorAll('.post-row .pr-title')].map((e) => e.textContent)`);
    check('[desktop] 검색어 반영', titles.length > 0, titles.slice(0, 2).join(' / '));
    await checkOverflow('desktop-search');
    await shot('desktop-search');
    await clickText('.result-line .btn', '검색 초기화');
    await waitFor('!document.querySelector(".result-line")', 6000, '검색 초기화');
    check('[desktop] 검색 초기화', (await count('.post-row')) > 0);

    // 인기 키워드 → 검색
    const kwName = await txt('#rightRail .kw-name');
    await click('#rightRail .kw-item');
    await waitFor('decodeURIComponent(location.search).includes("q=")', 7000, '키워드 검색');
    const kwQuery = await ev(`new URLSearchParams(location.search).get('q')`);
    check('[desktop] 인기 키워드 클릭 검색', !!kwName && kwQuery === kwName, `${kwName} → ${kwQuery}`);
    await clickText('.result-line .btn', '검색 초기화');
    await waitFor('!document.querySelector(".result-line")', 6000, '검색 초기화2');

    // 페이지네이션
    await home();
    await clickEq('[data-action="page"]', 'data-page', '2');
    await waitFor('location.search.includes("page=2")', 6000, '2페이지');
    check('[desktop] 2페이지 활성', (await ev(`document.querySelector('[data-action="page"][data-page="2"]').getAttribute('aria-current')`)) === 'true');
    check('[desktop] 2페이지 목록 렌더', (await count('.post-row')) > 0, `${await count('.post-row')}건`);

    /* ------------------------------ 상세 */
    await nav(`${base}/?post=p1`);
    await waitFor('document.querySelector("#detailTitle")', 15000, '상세 렌더');
    const detailTitle = await txt('#detailTitle');
    check('[desktop] 상세 진입', detailTitle?.includes('헤어진 지 두 달'), detailTitle);
    check('[desktop] 익명 표시', (await txt('.byline-nick'))?.includes('익명'), await txt('.byline-nick'));
    check('[desktop] 오행 블록', (await count('.el-block')) === 1);
    check('[desktop] 타로 카드 첨부', (await count('.spread-card')) === 1, `${await count('.spread-card')}장`);
    check('[desktop] 고민 투표 3항목', (await count('#poll .poll-opt')) === 3, `${await count('#poll .poll-opt')}개`);
    check('[desktop] 채택 답변 고정', (await count('.adopted-pin')) === 1);
    check('[desktop] 베스트 답변 고정', (await count('.best-pin')) === 1);
    check('[desktop] 답변 트리', (await count('.cm-item')) > 0, `${await count('.cm-item')}개`);
    check('[desktop] 공감 리액션 4종', (await count('.reaction')) === 4, `${await count('.reaction')}개`);
    await checkOverflow('desktop-detail');
    await shot('desktop-detail');

    // 리액션 토글
    const hugBefore = Number((await txt('#react-hug')).replace(/[^0-9]/g, ''));
    await clickEq('[data-action="react"]', 'data-kind', 'hug');
    await waitFor(`document.querySelector('[data-action="react"][data-kind="hug"]').classList.contains('is-on')`, 5000, '토닥 반응');
    const hugAfter = Number((await txt('#react-hug')).replace(/[^0-9]/g, ''));
    check('[desktop] 토닥 반응 +1', hugAfter === hugBefore + 1, `${hugBefore} → ${hugAfter}`);
    await clickEq('[data-action="react"]', 'data-kind', 'luck');
    await waitFor(`document.querySelector('[data-action="react"][data-kind="luck"]').classList.contains('is-on')`, 5000, '행운 반응');
    check('[desktop] 여러 리액션 동시 선택', (await count('.reaction.is-on')) === 2, `${await count('.reaction.is-on')}개`);
    await clickEq('[data-action="react"]', 'data-kind', 'hug');
    await sleep(250);
    const hugCancel = Number((await txt('#react-hug')).replace(/[^0-9]/g, ''));
    check('[desktop] 토닥 취소', hugCancel === hugBefore, `${hugAfter} → ${hugCancel}`);
    await shot('desktop-reactions');

    // 추천 · 북마크
    const likeBefore = Number((await txt('#likeCount')).replace(/[^0-9]/g, ''));
    await click('[data-action="vote-up"]');
    await waitFor(`document.querySelector('[data-action="vote-up"]').classList.contains('is-on')`, 5000, '추천');
    const likeAfter = Number((await txt('#likeCount')).replace(/[^0-9]/g, ''));
    check('[desktop] 추천 반영', likeAfter === likeBefore + 1, `${likeBefore} → ${likeAfter}`);
    await click('#bookmarkBtn');
    await waitFor(`document.querySelector('#bookmarkBtn').textContent.includes('저장됨')`, 5000, '북마크');
    check('[desktop] 북마크 저장', (await txt('#bookmarkBtn'))?.includes('저장됨'), await txt('#bookmarkBtn'));

    // 투표
    const pollBefore = Number((await txt('.poll-sub')).replace(/[^0-9]/g, ''));
    await click('#poll .poll-opt');
    await waitFor('document.querySelector("#poll .po-pct")', 6000, '투표 결과');
    const pollAfter = Number((await txt('.poll-sub')).replace(/[^0-9]/g, ''));
    check('[desktop] 고민 투표 참여', pollAfter > pollBefore, `${pollBefore} → ${pollAfter}`);
    check('[desktop] 투표 후 선택 표시', (await count('#poll .poll-opt.is-picked')) === 1);
    await shot('desktop-poll-voted');

    // 댓글
    const cmBefore = Number((await txt('.cm-head .cm-count')).replace(/[^0-9]/g, ''));
    await setVal('#commentInput', 'E2E 검증용 답변입니다. 마음이 잘 읽혔어요.');
    await ev(`document.querySelector('[data-form="comment"]').requestSubmit()`);
    await waitFor('[...document.querySelectorAll(".cm-body")].some((e) => e.textContent.includes("E2E 검증용 답변"))', 8000, '답변 등록');
    const cmAfter = Number((await txt('.cm-head .cm-count')).replace(/[^0-9]/g, ''));
    check('[desktop] 답변 작성', cmAfter === cmBefore + 1, `${cmBefore} → ${cmAfter}`);

    // 대댓글
    await click('.cm-list [data-action="cm-reply"]');
    await waitFor('document.querySelector(".reply-target")', 5000, '답글 대상');
    check('[desktop] 답글 대상 표시', (await txt('.reply-target'))?.includes('답글'), await txt('.reply-target'));
    await setVal('#commentInput', 'E2E 대댓글 검증용 답글입니다.');
    await ev(`document.querySelector('[data-form="comment"]').requestSubmit()`);
    await waitFor('[...document.querySelectorAll(".cm-reply .cm-body")].some((e) => e.textContent.includes("E2E 대댓글"))', 8000, '대댓글 등록');
    check('[desktop] 대댓글(트리) 작성', (await ev(`[...document.querySelectorAll('.cm-reply .cm-body')].some((e) => e.textContent.includes('E2E 대댓글'))`)) === true);

    // 댓글 추천
    const cmLikeBefore = Number((await txt('.cm-list [data-action="cm-like"] span')) || 0);
    await click('.cm-list [data-action="cm-like"]');
    await sleep(320);
    const cmLikeAfter = Number((await txt('.cm-list [data-action="cm-like"] span')) || 0);
    check('[desktop] 답변 추천', cmLikeAfter === cmLikeBefore + 1, `${cmLikeBefore} → ${cmLikeAfter}`);
    await checkOverflow('desktop-comments');
    await shot('desktop-comments');

    // 공유 · 신고
    await click('#shareBtn');
    await waitFor('document.querySelector("#shareUrl")', 5000, '공유 모달');
    const shareUrl = await ev(`document.querySelector('#shareUrl').value`);
    check('[desktop] 공유 링크 ?post= 형식', (shareUrl || '').includes('?post=p1'), shareUrl);
    await click('[data-action="close-modal"]');
    await click('[data-action="report"][data-target-type="post"]');
    await waitFor('document.querySelector(".modal")', 5000, '신고 모달');
    check('[desktop] 신고 사유 6개', (await count('.modal input[name="reason"]')) === 6, `${await count('.modal input[name="reason"]')}개`);
    await click('[data-action="submit-report"]');
    await waitFor(`document.querySelector('#toast').textContent.includes('신고')`, 5000, '신고 접수');
    check('[desktop] 신고 접수', (await txt('#toast'))?.includes('신고'), await txt('#toast'));

    // ?post= 복원
    await nav(`${base}/?post=p1`);
    await waitFor('document.querySelector("#detailTitle")', 12000, '공유 링크 복원');
    check('[desktop] ?post= 링크 복원', (await txt('#detailTitle')) === detailTitle, await txt('#detailTitle'));

    /* ------------------------------ 익명 글쓰기 + 카드 + 오행 + 투표 */
    await home();
    await click('.topbar .btn-write');
    await waitFor('document.querySelector("#editorForm")', 8000, '에디터');
    check('[desktop] 에디터 진입', (await count('.board-pick')) === 5, `${await count('.board-pick')}개 게시판`);

    await clickEq('[data-action="pick-board"]', 'data-board', 'tarot');
    await waitFor(`document.querySelector('[data-action="pick-board"][data-board="tarot"]').getAttribute('aria-pressed') === 'true'`, 5000, '게시판 선택');

    // 익명 토글
    const anonBefore = await ev(`document.querySelector('.anon-box .switch').getAttribute('aria-checked')`);
    await click('.anon-box .switch');
    await waitFor(`document.querySelector('.anon-box .switch').getAttribute('aria-checked') !== ${jsStr(anonBefore)}`, 5000, '익명 토글');
    check('[desktop] 완전 익명 토글', (await ev(`document.querySelector('.anon-box .switch').getAttribute('aria-checked')`)) === 'true', `${anonBefore} → true`);

    // 오행
    await clickEq('[data-action="pick-element"]', 'data-element', '수');
    await waitFor(`document.querySelector('[data-action="pick-element"][data-element="수"]').classList.contains('is-on')`, 5000, '오행 선택');
    check('[desktop] 오행 태그 선택', (await ev(`document.querySelector('[data-action="pick-element"][data-element="수"]').classList.contains('is-on')`)) === true);

    // 타로 카드 2장
    await click('[data-action="open-card-picker"]');
    await waitFor('document.querySelector(".deck-grid")', 5000, '카드 피커');
    check('[desktop] 카드 피커 22장', (await count('.deck-card')) === 22, `${await count('.deck-card')}장`);
    await clickEq('[data-action="pick-card"]', 'data-card', 'm17');
    await waitFor('document.querySelector(".deck-grid")', 5000, '카드 1');
    await clickEq('[data-action="pick-card"]', 'data-card', 'm18');
    await waitFor('document.querySelector(".deck-grid")', 5000, '카드 2');
    await shot('desktop-card-picker');
    await click('.modal-foot [data-action="close-modal"]');
    await waitFor('document.querySelectorAll(".picked-card").length === 2', 5000, '카드 2장 선택');
    check('[desktop] 타로 카드 2장 첨부', (await count('.picked-card')) === 2, `${await count('.picked-card')}장`);

    // 태그
    await setVal('#tagInput', '검증');
    await ev(`document.querySelector('#tagInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
    await waitFor('document.querySelector(".tag-pill")', 5000, '태그 추가');
    check('[desktop] 태그 칩 추가', (await count('.tag-pill')) === 1, `${await count('.tag-pill')}개`);

    // 투표
    await click('[data-action="toggle-poll"]');
    await waitFor('document.querySelector("#fPollQ")', 5000, '투표 빌더');
    await setVal('#fPollQ', 'E2E 투표: 카드를 다시 뽑아볼까요?');
    await setVal('[data-poll-opt="0"]', '다시 뽑는다');
    await setVal('[data-poll-opt="1"]', '이 카드로 간다');
    await click('[data-action="add-poll-opt"]');
    await waitFor('document.querySelector(\'[data-poll-opt="2"]\')', 5000, '투표 항목 추가');
    await setVal('[data-poll-opt="2"]', '내일 뽑는다');
    check('[desktop] 투표 항목 3개', (await count('[data-poll-opt]')) === 3, `${await count('[data-poll-opt]')}개`);

    const newTitle = 'E2E 검증용 익명 고민입니다';
    await setVal('#fTitle', newTitle);
    await setVal('#fBody', '자동 검증에서 남긴 익명 고민입니다. 오행 태그와 타로 카드, 고민 투표가 함께 등록되는지 확인합니다.\n\n두 번째 문단도 정상적으로 보여야 합니다.');
    await ev('window.scrollTo(0, 0)');
    await sleep(250);
    await checkOverflow('desktop-editor');
    await shot('desktop-editor');
    await ev(`document.querySelector('#editorForm').requestSubmit()`);
    await waitFor('document.querySelector("#detailTitle")', 12000, '글 등록 후 상세');
    const createdTitle = await txt('#detailTitle');
    check('[desktop] 익명 글 등록 → 상세', createdTitle === newTitle, createdTitle);
    check('[desktop] 익명 배지', (await ev(`document.body.innerText.includes('완전 익명')`)) === true);
    check('[desktop] 새 글 오행 블록', (await count('.el-block')) === 1);
    check('[desktop] 새 글 카드 2장', (await count('.spread-card')) === 2, `${await count('.spread-card')}장`);
    check('[desktop] 새 글 투표 3항목', (await count('#poll .poll-opt')) === 3, `${await count('#poll .poll-opt')}개`);
    check('[desktop] 새 글 태그', (await count('.tag-chip')) >= 1, `${await count('.tag-chip')}개`);
    await checkOverflow('desktop-created');
    await shot('desktop-post-created');

    // 라운지 답변 도착(시뮬레이션) → 채택
    await waitFor('document.querySelector(".cm-item")', 20000, '답변 도착');
    const cmCountNew = Number((await txt('.cm-head .cm-count')).replace(/[^0-9]/g, ''));
    check('[desktop] 새 글에 답변 도착', cmCountNew >= 1, `${cmCountNew}건`);
    check('[desktop] 질문자에게 채택 버튼 노출', (await count('[data-action="adopt"]')) >= 1, `${await count('[data-action="adopt"]')}개`);
    await click('[data-action="adopt"]');
    await waitFor('document.querySelector(".modal")', 5000, '채택 확인 모달');
    check('[desktop] 채택 확인 모달', (await txt('.modal-head h2'))?.includes('채택'), await txt('.modal-head h2'));
    await click('#confirmOk');
    await waitFor('document.querySelector(".adopted-pin")', 8000, '채택 반영');
    check('[desktop] 답변 채택 → 상단 고정', (await count('.adopted-pin')) === 1);
    check('[desktop] 채택 완료 배지', (await ev(`document.body.innerText.includes('채택 완료')`)) === true);
    await shot('desktop-adopted');

    /* ------------------------------ 마이페이지 */
    await nav(`${base}/?view=me&tab=posts`);
    await waitFor('document.querySelector(".my-hero")', 10000, '마이페이지');
    check('[desktop] 마이페이지 닉네임', (await txt('.my-hero h1'))?.includes(TEST_NICK), await txt('.my-hero h1'));
    check('[desktop] 내 고민 목록 반영', (await ev(`[...document.querySelectorAll('.my-item .mi-title')].some((e) => e.textContent.includes(${jsStr(newTitle)}))`)) === true);
    check('[desktop] 복채 적립', Number((await txt('.mh-points')).replace(/[^0-9]/g, '')) >= 100, await txt('.mh-points'));
    await shot('desktop-mypage');

    await clickEq('[data-action="me-tab"]', 'data-tab', 'comments');
    await waitFor('location.search.includes("tab=comments")', 6000, '내 답변 탭');
    check('[desktop] 내 답변 탭', (await ev(`[...document.querySelectorAll('.mi-quote')].some((e) => e.textContent.includes('E2E 검증용'))`)) === true);

    await clickEq('[data-action="me-tab"]', 'data-tab', 'bookmarks');
    await waitFor('location.search.includes("tab=bookmarks")', 6000, '북마크 탭');
    check('[desktop] 북마크 탭', (await ev(`[...document.querySelectorAll('.mi-title')].some((e) => e.textContent.includes(${jsStr(detailTitle)}))`)) === true, detailTitle);

    await clickEq('[data-action="me-tab"]', 'data-tab', 'notifications');
    await waitFor('location.search.includes("tab=notifications")', 6000, '알림 탭');
    check('[desktop] 알림 목록', (await count('.notif-item')) > 0, `${await count('.notif-item')}건`);
    await checkOverflow('desktop-notifications');
    await shot('desktop-notifications');

    // 다크 모드
    await click('#themeToggle');
    await waitFor(`document.documentElement.dataset.theme === 'dark'`, 5000, '다크 모드');
    check('[desktop] 다크 모드 전환', (await ev(`document.documentElement.dataset.theme`)) === 'dark');
    await nav(`${base}/?board=best`);
    await waitFor('document.querySelector(".post-row")', 10000, '다크 홈');
    check('[desktop] 다크 모드 유지(새로고침)', (await ev(`document.documentElement.dataset.theme`)) === 'dark');
    await checkOverflow('desktop-dark');
    await shot('desktop-dark');
    await nav(`${base}/?post=p3`);
    await waitFor('document.querySelector("#detailTitle")', 10000, '다크 상세');
    await shot('desktop-dark-detail');
    await click('#themeToggle');
    await waitFor(`document.documentElement.dataset.theme === 'light'`, 5000, '라이트 복귀');
    check('[desktop] 라이트 모드 복귀', (await ev(`document.documentElement.dataset.theme`)) === 'light');

    // 새로고침 후 데이터 유지
    await nav(`${base}/?view=me&tab=posts`);
    await waitFor('document.querySelector(".my-item")', 10000, '내 글 재확인');
    check('[desktop] 새로고침 후 글 유지', (await ev(`[...document.querySelectorAll('.mi-title')].some((e) => e.textContent.includes(${jsStr(newTitle)}))`)) === true);

    /* ------------------------------------------------ 모바일 */
    const mobile = { name: '모바일 390×844', width: 390, height: 844, mobile: true, scale: 2 };
    report.viewports.push(mobile);
    console.log(`\n▶ ${mobile.name}`);
    await setViewport(mobile);
    await nav(`${base}/?board=best`);
    await waitFor('document.querySelector(".post-row")', 12000, '모바일 피드');
    check('[mobile] 하단 액션바 표시', (await ev(`getComputedStyle(document.getElementById('tabbar')).display`)) === 'grid');
    check('[mobile] 좌측 레일 숨김', (await ev(`getComputedStyle(document.querySelector('.rail-left')).display`)) === 'none');
    check('[mobile] 1단 피드', (await ev(`getComputedStyle(document.querySelector('.shell')).gridTemplateColumns.split(' ').length`)) === 1);
    check('[mobile] 모바일 위젯 노출', (await ev(`getComputedStyle(document.getElementById('mobileWidgets')).display`)) !== 'none');
    check('[mobile] 모바일에서 오늘의 오행', (await count('#mobileWidgets .energy-widget')) === 1);
    await checkOverflow('mobile-home');
    const mobileShot = await shot('mobile-home');
    if (mobileShot) {
      const size = pngSize(mobileShot);
      check('[mobile] 스크린샷 해상도 780×1688', size && size.width === 780 && size.height === 1688, size ? `${size.width}×${size.height}` : '-');
    }

    // 드로어
    await click('[data-action="open-drawer"]');
    await waitFor(`document.getElementById('drawer').hidden === false`, 5000, '드로어 열기');
    check('[mobile] 게시판 드로어', (await ev(`document.getElementById('drawer').hidden`)) === false);
    check('[mobile] 드로어 포춘 패밀리', (await count('#drawerPanel .family-item')) === 3, `${await count('#drawerPanel .family-item')}개`);
    await shot('mobile-drawer');
    await clickText('#drawerPanel a[href*="board=bamboo"]', '익명 속마음');
    await waitFor(`location.search.includes('board=bamboo')`, 7000, '드로어 이동');
    await sleep(320);
    check('[mobile] 드로어 게시판 이동', (await txt('.feed-hero h1'))?.includes('익명'), await txt('.feed-hero h1'));
    check('[mobile] 이동 후 드로어 닫힘', (await ev(`document.getElementById('drawer').hidden`)) === true);

    // 모바일 상세 + 리액션 + 답변
    await nav(`${base}/?post=p1`);
    await waitFor('document.querySelector("#detailTitle")', 12000, '모바일 상세');
    check('[mobile] 상세 제목', (await txt('#detailTitle'))?.includes('헤어진 지 두 달'), await txt('#detailTitle'));
    check('[mobile] 채택 답변 고정', (await count('.adopted-pin')) === 1);
    await checkOverflow('mobile-detail');
    await shot('mobile-detail');
    await clickEq('[data-action="react"]', 'data-kind', 'cheer');
    await waitFor(`document.querySelector('[data-action="react"][data-kind="cheer"]').classList.contains('is-on')`, 5000, '모바일 응원');
    check('[mobile] 모바일 리액션', (await count('.reaction.is-on')) >= 1);
    await setVal('#commentInput', '모바일에서 남긴 E2E 답변입니다.');
    await ev(`document.querySelector('[data-form="comment"]').requestSubmit()`);
    await waitFor('[...document.querySelectorAll(".cm-body")].some((e) => e.textContent.includes("모바일에서 남긴"))', 8000, '모바일 답변');
    check('[mobile] 모바일 답변 작성', true);
    await checkOverflow('mobile-comments');
    await shot('mobile-comments');

    // 모바일 글쓰기
    await nav(`${base}/?view=write`);
    await waitFor('document.querySelector("#editorForm")', 12000, '모바일 에디터');
    check('[mobile] 에디터 게시판 5종', (await count('.board-pick')) === 5, `${await count('.board-pick')}개`);
    check('[mobile] 에디터 오행 5종', (await count('.el-pick')) === 5, `${await count('.el-pick')}개`);
    await checkOverflow('mobile-editor');
    await shot('mobile-editor');

    // 모바일 마이페이지 + 다크
    await nav(`${base}/?view=me`);
    await waitFor('document.querySelector(".my-hero")', 12000, '모바일 마이페이지');
    await checkOverflow('mobile-mypage');
    await shot('mobile-mypage');
    await click('#themeToggle');
    await waitFor(`document.documentElement.dataset.theme === 'dark'`, 5000, '모바일 다크');
    await nav(`${base}/?board=best`);
    await waitFor('document.querySelector(".post-row")', 10000, '모바일 다크 홈');
    check('[mobile] 다크 모드 유지', (await ev(`document.documentElement.dataset.theme`)) === 'dark');
    await checkOverflow('mobile-dark');
    await shot('mobile-dark');
    await click('#themeToggle');
    await waitFor(`document.documentElement.dataset.theme === 'light'`, 5000, '모바일 라이트');
  } catch (err) {
    check('E2E 실행', false, err.message);
    console.error(err);
    if (chromeLog) console.error(chromeLog.slice(-2000));
  } finally {
    try { if (cdp) await cdp.send('Browser.close'); } catch (e) { /* noop */ }
    child.kill('SIGKILL');
    if (server) server.close();
  }

  const errors = report.consoleErrors.filter((e) => !/favicon/i.test(e.text || ''));
  report.consoleErrors = errors;
  check('콘솔 에러 0건', errors.length === 0, errors.length ? JSON.stringify(errors.slice(0, 3)) : '0건');
  report.summary = {
    total: report.checks.length,
    passed: report.checks.filter((c) => c.ok).length,
    failed: report.checks.filter((c) => !c.ok).length,
    consoleErrors: errors.length,
    screenshots: report.screenshots.length,
    finishedAt: new Date().toISOString(),
  };
  fs.writeFileSync(resultFile, JSON.stringify(report, null, 2));
  console.log(`\n결과: ${report.summary.passed}/${report.summary.total} 통과 · 실패 ${report.summary.failed} · 콘솔 에러 ${report.summary.consoleErrors} · 스크린샷 ${report.summary.screenshots}`);
  console.log(`리포트: ${resultFile}`);
  if (failures > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
