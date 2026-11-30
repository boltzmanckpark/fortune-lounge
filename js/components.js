/** components.js — 화면 조각(상단·레일·목록·위젯·댓글) 렌더러 */

import {
  escapeHtml, num, relTime, avatar, elementClass, buildQuery, fullTime, weekdayKo,
} from './util.js';
import { REACTIONS } from './store.js';

const BOARD_ORDER = ['best', 'love', 'saju', 'tarot', 'bamboo', 'luck'];

const FAMILY = [
  {
    id: 'tarot', name: '아르카나 아틀리에', sub: '78장 타로 리딩', icon: '🃏',
    url: 'https://arcana-atelier-tarot.vercel.app', live: true, badge: '바로가기',
  },
  {
    id: 'saju', name: '러브톡 사주 아틀리에', sub: '만세력 · 연애운 챗봇 톡이', icon: '☯️',
    url: 'https://saju-atelier.vercel.app', live: false, badge: '재배포 대기',
  },
  {
    id: 'play', name: '바이럴 놀이터', sub: '심리테스트 · 도전장 18종', icon: '🎪',
    url: 'https://playground-boltzman1.vercel.app', live: false, badge: '비공개',
  },
];

export function boardHref(board, extra = {}) {
  return buildQuery({ board, ...extra });
}

/* ---------------------------------------------------------------- 상단 */

export function renderTopNav(state) {
  const boards = state.store.boards();
  return BOARD_ORDER.map((id) => {
    const b = boards.find((x) => x.id === id);
    const current = state.route.view === 'detail'
      ? state.post && state.post.board === id
      : state.route.board === id && state.route.view === 'feed';
    return `<a href="${boardHref(id)}" data-link ${current ? 'aria-current="page"' : ''}>
      <span class="tn-dot"></span>${b ? b.name.split('·')[0] : id}
    </a>`;
  }).join('');
}

export function renderTopbar(state) {
  const { store } = state;
  const unread = store.unreadCount();
  const nav = document.getElementById('topNav');
  if (nav) nav.innerHTML = renderTopNav(state);

  const badge = document.getElementById('notifBadge');
  if (badge) {
    badge.hidden = unread === 0;
    badge.textContent = unread > 99 ? '99+' : String(unread);
  }

  const chip = document.getElementById('userChip');
  if (chip) {
    if (store.user) {
      chip.className = 'user-chip';
      chip.innerHTML = `${avatar(store.user.nick)}<span class="uc-name">${escapeHtml(store.user.nick)}</span>`;
      chip.setAttribute('aria-label', `${store.user.nick} 내 정보`);
    } else {
      chip.className = 'user-chip is-guest';
      chip.innerHTML = `<span class="avatar a7">?</span><span class="uc-name">로그인</span>`;
      chip.setAttribute('aria-label', '닉네임 로그인');
    }
  }

  const icon = document.getElementById('themeIcon');
  if (icon) icon.textContent = state.theme === 'dark' ? '☀️' : '🌙';
  document.documentElement.dataset.theme = state.theme;

  const input = document.getElementById('searchInput');
  if (input && document.activeElement !== input) input.value = state.route.q || '';
  const clear = document.querySelector('.search-clear');
  if (clear) clear.hidden = !(state.route.q || '').length;
}

export function renderTicker(state) {
  const el = document.getElementById('ticker');
  if (!el) return;
  const s = state.store.stats();
  const t = state.energy || null;
  const top = state.store.trendingKeywords()[0];
  el.innerHTML = `
    <span class="tk-live">LIVE</span>
    <span>지금 <strong>${num(s.online)}</strong>명 마음 나누는 중</span>
    <span class="tk-sep">·</span>
    <span>오늘의 일진 <strong>${t ? t.ganji.ko : '-'}</strong>일</span>
    <span class="tk-sep">·</span>
    <span>오늘 새 고민 <strong>${num(s.today)}</strong></span>
    <span class="tk-sep">·</span>
    <span>1위 고민 <strong>#${escapeHtml(top ? top.k : '재회 연락')}</strong></span>
    <span class="tk-sep">·</span>
    <span>업데이트 ${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</span>`;
}

/* ---------------------------------------------------------------- 좌측 */

export function renderLeftRail(state) {
  const el = document.getElementById('leftRail');
  if (!el) return;
  const { store } = state;
  const boards = store.boards();
  const user = store.user;
  const unread = store.unreadCount();
  const lv = store.levelInfo();
  const myPosts = store.myPosts().length;
  const myComments = store.myComments().length;
  const bookmarks = store.bookmarkedPosts().length;
  const today = state.energy;

  el.innerHTML = `
    <div class="rail-card today-mini">
      <div class="tm-head">
        <span class="tm-date">${today.date.getMonth() + 1}월 ${today.date.getDate()}일 ${weekdayKo(today.date)}요일</span>
        <span class="tm-ganji">${today.ganji.han} <em>${today.ganji.animal}</em></span>
      </div>
      <div class="tm-el ${elementClass(today.element.id)}">
        <span class="tm-el-badge">${today.element.id}<small>${today.element.han}</small></span>
        <div><strong>오늘의 ${today.element.nature} 기운</strong><span>${escapeHtml(today.elementLine)}</span></div>
      </div>
      <div class="tm-gauge">
        <span>오늘의 기운</span>
        <div class="gauge"><i style="width:${today.score}%"></i></div>
        <strong>${today.score}</strong>
      </div>
    </div>

    <div class="rail-card">
      <div class="rail-title">라운지 <span>${num(store.stats().posts)} 고민</span></div>
      <nav class="nav-list" aria-label="게시판">
        ${boards.map((b) => `
          <a class="nav-item" href="${boardHref(b.id)}" data-link
            ${state.route.view === 'feed' && state.route.board === b.id ? 'aria-current="page"' : ''}>
            <span class="nav-emoji" aria-hidden="true">${b.emoji}</span>
            <span class="nav-name">${b.id === 'best' ? '공감 베스트' : b.name}</span>
            <span class="nav-count">${num(b.count)}</span>
          </a>`).join('')}
      </nav>
      <div class="rail-stats">
        <div class="rail-stat"><strong>${num(store.stats().comments)}</strong><span>답변</span></div>
        <div class="rail-stat"><strong>${num(store.stats().reactions)}</strong><span>공감</span></div>
      </div>
    </div>

    <div class="rail-card">
      <div class="rail-title">내 활동 <span>${user ? 'MY' : 'GUEST'}</span></div>
      <nav class="nav-list">
        <a class="nav-item" href="${buildQuery({ view: 'me', tab: 'posts' })}" data-link>
          <span class="nav-emoji">🌙</span><span class="nav-name">내 고민</span><span class="nav-count">${myPosts}</span>
        </a>
        <a class="nav-item" href="${buildQuery({ view: 'me', tab: 'comments' })}" data-link>
          <span class="nav-emoji">💬</span><span class="nav-name">내 답변</span><span class="nav-count">${myComments}</span>
        </a>
        <a class="nav-item" href="${buildQuery({ view: 'me', tab: 'bookmarks' })}" data-link>
          <span class="nav-emoji">🔖</span><span class="nav-name">북마크</span><span class="nav-count">${bookmarks}</span>
        </a>
        <a class="nav-item" href="${buildQuery({ view: 'me', tab: 'notifications' })}" data-link>
          <span class="nav-emoji">🔔</span><span class="nav-name">알림</span>
          <span class="nav-count">${unread > 0 ? unread : 0}</span>
        </a>
      </nav>
    </div>

    ${user ? `
      <div class="rail-card mini-user">
        <div class="mu-top">
          ${avatar(user.nick)}
          <div>
            <div class="mu-name">${escapeHtml(user.nick)}</div>
            <div class="mu-sub">Lv.${lv.lv} ${lv.name} · 복채 ${num(user.points)}P</div>
          </div>
        </div>
        <div class="mu-bar"><i style="width:${lv.pct}%"></i></div>
        <div class="mu-foot"><span>${lv.next ? `다음 레벨까지 ${num(lv.remain)}P` : '최고 레벨'}</span><span>${lv.pct}%</span></div>
      </div>` : `
      <div class="rail-card mini-user">
        <div class="mu-top">
          <span class="avatar a7">?</span>
          <div>
            <div class="mu-name">닉네임으로 시작하기</div>
            <div class="mu-sub">고민 · 답변 · 공감 참여</div>
          </div>
        </div>
        <button class="btn btn-primary btn-block" style="margin-top:11px" data-action="login">간편 로그인</button>
      </div>`}

    <div class="rail-promo">
      <h4>🕯️ 오늘의 한마디</h4>
      <p>${escapeHtml(today.tip)}</p>
      <button class="btn" data-action="write">고민 꺼내놓기</button>
    </div>`;
}

export function renderDrawer(state) {
  const panel = document.getElementById('drawerPanel');
  if (!panel) return;
  const { store } = state;
  const boards = store.boards();
  panel.innerHTML = `
    <div class="drawer-brand">
      <span class="brand-mark">✦</span>
      <span>포춘 라운지 <small>FORTUNE LOUNGE</small></span>
      <button class="icon-btn" style="margin-left:auto" data-action="close-drawer" aria-label="닫기">✕</button>
    </div>
    <div class="drawer-sec">게시판</div>
    <nav class="nav-list">
      ${boards.map((b) => `
        <a class="nav-item" href="${boardHref(b.id)}" data-link
          ${state.route.view === 'feed' && state.route.board === b.id ? 'aria-current="page"' : ''}>
          <span class="nav-emoji">${b.emoji}</span>
          <span class="nav-name">${b.name}</span>
          <span class="nav-count">${num(b.count)}</span>
        </a>`).join('')}
    </nav>
    <div class="drawer-sec">내 활동</div>
    <nav class="nav-list">
      <a class="nav-item" href="${buildQuery({ view: 'me', tab: 'posts' })}" data-link><span class="nav-emoji">🌙</span><span class="nav-name">내 고민</span></a>
      <a class="nav-item" href="${buildQuery({ view: 'me', tab: 'comments' })}" data-link><span class="nav-emoji">💬</span><span class="nav-name">내 답변</span></a>
      <a class="nav-item" href="${buildQuery({ view: 'me', tab: 'bookmarks' })}" data-link><span class="nav-emoji">🔖</span><span class="nav-name">북마크</span></a>
      <a class="nav-item" href="${buildQuery({ view: 'me', tab: 'notifications' })}" data-link><span class="nav-emoji">🔔</span><span class="nav-name">알림</span>${store.unreadCount() ? `<span class="nav-count">${store.unreadCount()}</span>` : ''}</a>
    </nav>
    <div class="drawer-sec">포춘 패밀리</div>
    <div class="family-list">
      ${FAMILY.map((f) => (f.live
        ? `<a class="family-item" href="${f.url}" target="_blank" rel="noopener">
            <span class="fi-ico">${f.icon}</span>
            <span class="fi-txt"><strong>${f.name}</strong><small>${f.sub}</small></span>
            <span class="fi-badge live">${f.badge}</span>
          </a>`
        : `<button class="family-item" data-action="family-soon" data-app="${f.id}">
            <span class="fi-ico">${f.icon}</span>
            <span class="fi-txt"><strong>${f.name}</strong><small>${f.sub}</small></span>
            <span class="fi-badge">${f.badge}</span>
          </button>`)).join('')}
    </div>
    <div style="padding:12px 9px">
      <button class="btn btn-primary btn-block" data-action="write">고민 꺼내놓기</button>
    </div>`;
}

export function renderTabbar(state) {
  const el = document.getElementById('tabbar');
  if (!el) return;
  const active = state.route.view === 'feed' ? state.route.board : '';
  el.innerHTML = `
    <a href="${buildQuery({ board: 'best' })}" data-link ${active === 'best' ? 'aria-current="page"' : ''}>
      <span class="tb-ico">🔥</span>베스트
    </a>
    <a href="${buildQuery({ board: 'love' })}" data-link ${active === 'love' ? 'aria-current="page"' : ''}>
      <span class="tb-ico">💘</span>연애
    </a>
    <button class="tb-write" data-action="write" aria-label="고민 올리기">
      <span class="tb-ico">✦</span><span>고민</span>
    </button>
    <a href="${buildQuery({ board: 'bamboo' })}" data-link ${active === 'bamboo' ? 'aria-current="page"' : ''}>
      <span class="tb-ico">🌙</span>대나무숲
    </a>
    <a href="${buildQuery({ view: 'me' })}" data-link>
      <span class="tb-ico">${state.store.user ? '🙂' : '👤'}</span>내 정보
      ${state.store.unreadCount() ? `<span class="tb-badge">${state.store.unreadCount()}</span>` : ''}
    </a>`;
}

/* ---------------------------------------------------------------- 우측 */

function energyWidget(state) {
  const t = state.energy;
  const card = state.card;
  return `
    <div class="widget energy-widget">
      <div class="w-head">
        <h3>🌙 오늘의 오행</h3>
        <span class="w-sub">${t.ganji.han}일 · ${t.element.id}${t.element.han}</span>
      </div>
      <div class="w-body">
        <div class="ew-top ${elementClass(t.element.id)}">
          <div class="ew-badge">${t.element.id}<small>${t.element.han}</small></div>
          <div class="ew-txt">
            <strong>${escapeHtml(t.elementLine)}</strong>
            <span>${escapeHtml(t.element.desc)}</span>
          </div>
        </div>
        <div class="ew-gauge">
          <div class="gauge big"><i style="width:${t.score}%"></i></div>
          <div class="ew-score"><strong>${t.score}</strong><span>${escapeHtml(t.gauge)}</span></div>
        </div>
        <div class="ew-sign">
          <span class="sign-ico">${t.sunSign.icon}</span>
          <div>
            <strong>${t.sunSign.name}</strong>
            <p>${escapeHtml(t.sunSign.line)}</p>
          </div>
        </div>
        <div class="ew-lucky">
          <div><span>행운의 색</span><strong>${escapeHtml(t.lucky.color)}</strong></div>
          <div><span>행운의 숫자</span><strong>${t.lucky.number}</strong></div>
          <div><span>좋은 시간</span><strong>${escapeHtml(t.lucky.hour)}</strong></div>
        </div>
        <div class="ew-card">
          <div class="ewc-head">
            <span>🎴 오늘의 카드</span>
            <button class="btn btn-ghost btn-sm" data-action="draw-card">${state.cardFlipped ? '다시 보기' : '한 장 뽑기'}</button>
          </div>
          <button class="flip-card ${state.cardFlipped ? 'is-flipped' : ''}" data-action="draw-card" aria-label="오늘의 카드 뽑기">
            <span class="fc-inner">
              <span class="fc-face fc-back"><span class="fc-star">✦</span><em>FORTUNE</em></span>
              <span class="fc-face fc-front">
                <span class="fc-ico">${card.icon}</span>
                <strong>${card.name}</strong>
                <span class="fc-keys">${card.keys.join(' · ')}</span>
                <span class="fc-line">${escapeHtml(card.line)}</span>
              </span>
            </span>
          </button>
          <p class="ew-note">재미로 보는 오늘의 값이에요. 같은 날 다시 열어도 같은 카드가 나옵니다.</p>
        </div>
      </div>
    </div>`;
}

export function renderRightRail(state) {
  const el = document.getElementById('rightRail');
  if (!el) return;
  const { store } = state;
  const kws = store.trendingKeywords();
  const best = store.listPosts({ board: 'best', sort: 'hug', page: 1, pageSize: 5 }).items;
  const daily = store.dailyPoll();
  const user = store.user;
  const lv = store.levelInfo();

  const keywordHtml = kws.map((k, i) => `
    <button class="kw-item ${i < 3 ? 'top' : ''}" data-action="keyword" data-keyword="${escapeHtml(k.k)}">
      <span class="kw-rank">${k.rank}</span>
      <span class="kw-name">${escapeHtml(k.k)}</span>
      <span class="kw-delta ${k.trend}">${k.trend === 'up' ? '▲' : k.trend === 'down' ? '▼' : k.trend === 'new' ? 'NEW' : '–'}</span>
    </button>`).join('');

  const bestHtml = best.map((p, i) => `
    <a class="bw-item" href="${buildQuery({ post: p.id })}" data-link>
      <span class="bw-rank">${i + 1}</span>
      <span class="bw-main">
        <span class="bw-title">${escapeHtml(p.title)}</span>
        <span class="bw-meta"><span class="bw-like">🫂 ${num(p.reactionTotal)}</span><span>·</span><span>💬 ${p.commentCount}</span></span>
      </span>
    </a>`).join('');

  const dailyHtml = `
    <h4>${escapeHtml(daily.q)}</h4>
    ${daily.options.map((o) => `
      <button class="hv-opt ${daily.mine === o.i ? 'is-mine' : ''}" data-action="daily-vote" data-index="${o.i}" ${daily.voted ? 'disabled' : ''}>
        <span class="hv-bar" style="width:${daily.voted ? o.pct : 0}%"></span>
        <span class="hv-txt"><span>${escapeHtml(o.text)}</span><span>${daily.voted ? `${o.pct}%` : ''}</span></span>
      </button>`).join('')}
    <div class="hv-foot">
      <span>${num(daily.total)}명 참여${daily.voted ? ' · 참여 완료' : ' · 1회 참여'}</span>
      <span class="hv-note">${daily.voted ? '자정에 새 투표' : '익명 투표'}</span>
    </div>`;

  el.innerHTML = `
    ${energyWidget(state)}

    <div class="widget">
      <div class="w-head"><h3>🔍 실시간 고민 키워드</h3><span class="w-sub">${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 기준</span></div>
      <div class="w-body"><div class="kw-list">${keywordHtml}</div></div>
      <div class="w-foot"><span>지금 가장 많이 적힌 마음</span><a href="${buildQuery({ board: 'all', sort: 'latest' })}" data-link>전체보기</a></div>
    </div>

    <div class="widget">
      <div class="w-head"><h3>🫂 오늘 가장 많이 토닥인 글</h3><span class="w-sub">공감순</span></div>
      <div class="w-body"><div class="best-widget">${bestHtml || '<p style="padding:8px;color:var(--muted);font-size:12px">집계 중입니다.</p>'}</div></div>
      <div class="w-foot"><span>토닥·행운·응원·소름 합산</span><a href="${boardHref('best')}" data-link>더보기</a></div>
    </div>

    <div class="widget">
      <div class="w-head"><h3>🗳 오늘의 라운지 투표</h3><span class="w-sub">매일 자정 갱신</span></div>
      <div class="hotvote">${dailyHtml}</div>
    </div>

    <div class="widget">
      ${user ? `
        <div class="my-card">
          <div class="mc-top">${avatar(user.nick)}<div><div class="mc-name">${escapeHtml(user.nick)}</div><div class="mc-lv">Lv.${lv.lv} ${lv.name} · 복채 ${num(user.points)}P</div></div></div>
          <div class="mc-bar"><i style="width:${lv.pct}%"></i></div>
          <div class="mc-meta"><span>${lv.next ? `다음 레벨까지 ${num(lv.remain)}P` : '최고 레벨'}</span><span>${lv.pct}%</span></div>
          <div class="mc-grid">
            <a href="${buildQuery({ view: 'me', tab: 'posts' })}" data-link><strong>${store.myPosts().length}</strong>내 고민</a>
            <a href="${buildQuery({ view: 'me', tab: 'comments' })}" data-link><strong>${store.myComments().length}</strong>내 답변</a>
            <a href="${buildQuery({ view: 'me', tab: 'bookmarks' })}" data-link><strong>${store.bookmarkedPosts().length}</strong>북마크</a>
          </div>
        </div>` : `
        <div class="login-card">
          <h3>🌙 닉네임으로 시작하기</h3>
          <p>비밀번호 없이 닉네임만 정하면 고민·답변·공감에 바로 참여할 수 있어요. 이 기기에만 저장됩니다.</p>
          <form class="login-row" data-form="quick-login">
            <input class="input" name="nick" placeholder="닉네임 (2~16자)" maxlength="16" aria-label="닉네임" />
            <button class="btn btn-primary" type="submit">시작</button>
          </form>
          <div class="point-rules"><span>고민 100P</span><span>답변 20P</span><span>공감 2P</span><span>투표 5P</span></div>
        </div>`}
    </div>

    <div class="widget family-widget">
      <div class="w-head"><h3>🌌 포춘 패밀리</h3><span class="w-sub">같은 세계관</span></div>
      <div class="w-body">
        <div class="family-cards">
          ${FAMILY.map((f) => (f.live
            ? `<a class="family-card" href="${f.url}" target="_blank" rel="noopener">
                <span class="fc-ico">${f.icon}</span>
                <span class="fc-body"><strong>${f.name}</strong><small>${f.sub}</small></span>
                <span class="fc-state is-live">열기 ↗</span>
              </a>`
            : `<button class="family-card" data-action="family-soon" data-app="${f.id}">
                <span class="fc-ico">${f.icon}</span>
                <span class="fc-body"><strong>${f.name}</strong><small>${f.sub}</small></span>
                <span class="fc-state">준비 중</span>
              </button>`)).join('')}
        </div>
        <p class="family-note">포춘 라운지 · 아르카나 아틀리에 · 러브톡 · 바이럴 놀이터는 한 세계관의 운세 놀이터예요. ‘준비 중’인 앱은 임시 주소가 만료되어 곧 다시 열립니다.</p>
      </div>
    </div>`;
}

/* ---------------------------------------------------------------- 게시글 */

export function elementChip(post, small = false) {
  if (!post.element) return '';
  const e = post.elementInfo;
  return `<span class="el-chip ${elementClass(post.element)} ${small ? 'sm' : ''}" title="${e ? escapeHtml(e.desc) : ''}">
    <b>${post.element}</b>${e ? `<i>${e.han}</i>` : ''}</span>`;
}

export function cardChips(post, small = true) {
  if (!post.cardInfo || !post.cardInfo.length) return '';
  return `<span class="card-chips ${small ? 'sm' : ''}">${post.cardInfo.map((c) => `
    <span class="card-chip" title="${escapeHtml(c.line)}">${c.icon} ${c.name}</span>`).join('')}</span>`;
}

export function reactionSummary(post) {
  const r = post.reactions || {};
  return REACTIONS.filter((x) => (r[x.id] || 0) > 0)
    .map((x) => `<span title="${x.label}">${x.emoji}${r[x.id] > 99 ? '99+' : r[x.id]}</span>`)
    .join('');
}

export function postRow(p, state) {
  const topBest = p.bestRank > 0 && p.bestRank <= 5;
  const bestBadge = topBest ? '<span class="badge badge-best">🔥 BEST</span>' : '';
  const newBadge = p.isNew && !topBest ? '<span class="badge badge-new">NEW</span>' : '';
  const adoptBadge = p.adoptedId && state.route.board !== 'best' ? '<span class="badge badge-adopt">✅ 채택</span>' : '';
  const pollIcon = p.poll ? '<span class="ico-mini" title="고민 투표">📊</span>' : '';
  const rankCls = p.rank <= 3 ? 'top' : '';
  return `
    <article class="post-row ${p.bestRank ? 'is-hot' : ''}" data-post-row="${p.id}">
      <div class="pr-rank ${rankCls}">${p.rank <= 3 && state.route.board === 'best' ? '<span class="pr-fire">✦</span>' : p.rank}</div>
      <div class="pr-main">
        <div class="pr-line1">
          ${bestBadge}${newBadge}
          <span class="cat">${escapeHtml(p.cat)}</span>
          ${p.adoptedId ? '<span class="adopt-mark" title="채택된 답변이 있는 고민">✅</span>' : ''}
          <a class="pr-title" href="${buildQuery({ post: p.id })}" data-link>${escapeHtml(p.title)}</a>
          ${p.commentCount ? `<span class="cmt-badge">[${p.commentCount}]</span>` : ''}
          ${pollIcon}
        </div>
        <div class="pr-line2">
          <span class="pr-author">${p.anonymous ? '<span class="anon-mark" title="익명">🌙</span> ' : ''}${escapeHtml(p.authorLabel)}</span>
          <span class="pr-dot">·</span>
          <time datetime="${p.createdAt}">${relTime(p.createdAt)}</time>
          <span class="pr-dot">·</span>
          <span>조회 ${num(p.views)}</span>
          ${p.element ? `<span class="pr-dot">·</span>${elementChip(p, true)}` : ''}
          ${p.cardInfo.length ? `<span class="pr-cards">${p.cardInfo.map((c) => `<span title="${escapeHtml(c.name)}">${c.icon}</span>`).join('')}</span>` : ''}
          <span class="pr-dot">·</span>
          <span class="pr-tags">${p.tags.slice(0, 2).map((t) => `<span class="pr-tag">${escapeHtml(t)}</span>`).join(' ')}</span>
        </div>
      </div>
      <div class="pr-side">
        <span class="react-n">🫂 ${num(p.reactionTotal)}</span>
        <span class="cmt-n">💬 ${p.commentCount}</span>
      </div>
    </article>`;
}

export function postCard(p) {
  return `
    <article class="post-card">
      <div class="pc-top">
        ${p.bestRank > 0 && p.bestRank <= 5 ? '<span class="badge badge-best">🔥 BEST</span>' : ''}
        ${p.isNew && !p.bestRank ? '<span class="badge badge-new">NEW</span>' : ''}
        <span class="cat">${escapeHtml(p.cat)}</span>
        ${p.element ? elementChip(p, true) : ''}
      </div>
      <a class="pc-title" href="${buildQuery({ post: p.id })}" data-link>${escapeHtml(p.title)}</a>
      <p class="pc-body">${escapeHtml(p.excerpt)}</p>
      ${p.cardInfo.length ? `<div class="pc-cards">${p.cardInfo.map((c) => `<span class="card-chip">${c.icon} ${c.name}</span>`).join('')}</div>` : ''}
      <div class="pc-foot">
        ${avatar(p.authorLabel, 'sm', p.anonymous)}
        <span class="pc-nick">${escapeHtml(p.authorLabel)}</span>
        <span>·</span>
        <time datetime="${p.createdAt}">${relTime(p.createdAt)}</time>
        <span class="pc-stats"><span class="pc-like">🫂 ${num(p.reactionTotal)}</span><span>💬 ${p.commentCount}</span><span>👁 ${num(p.views)}</span></span>
      </div>
    </article>`;
}

export function pager(page, pages) {
  if (pages <= 1) return '';
  const mk = (p, label, cls = '') => `<button class="${cls}" data-action="page" data-page="${p}" ${p === page ? 'aria-current="true"' : ''}>${label}</button>`;
  const nums = [];
  const push = (p) => nums.push(mk(p, String(p)));
  const windowSize = 5;
  let start = Math.max(1, page - Math.floor(windowSize / 2));
  let end = Math.min(pages, start + windowSize - 1);
  start = Math.max(1, end - windowSize + 1);
  if (start > 1) { push(1); if (start > 2) nums.push('<span class="pg-gap">···</span>'); }
  for (let p = start; p <= end; p += 1) push(p);
  if (end < pages) { if (end < pages - 1) nums.push('<span class="pg-gap">···</span>'); push(pages); }
  return `
    <nav class="pager" aria-label="페이지">
      <button class="pg-nav" data-action="page" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>← 이전</button>
      ${nums.join('')}
      <button class="pg-nav" data-action="page" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>다음 →</button>
    </nav>`;
}

/* ---------------------------------------------------------------- 투표 */

export function pollBlock(post) {
  const p = post.poll;
  if (!p) return '';
  return `
    <section class="poll" id="poll" aria-label="고민 투표">
      <div class="poll-head">
        <span class="poll-kicker">📊 고민 투표</span>
        <span class="poll-sub">${num(p.total)}명 참여 · 익명 1회</span>
      </div>
      <h3>${escapeHtml(p.q)}</h3>
      <div class="poll-options">
        ${p.options.map((o) => `
          <button class="poll-opt ${o.picked ? 'is-picked' : ''}" data-action="poll-vote" data-option="${o.id}" aria-pressed="${p.myVote}">
            <span class="po-bar" style="width:${p.myVote ? o.pct : 0}%"></span>
            <span class="po-label"><span class="po-check">✓</span>${escapeHtml(o.text)}</span>
            ${p.myVote ? `<span class="po-pct">${o.pct}%</span><span class="po-count">${num(o.votes)}표</span>` : ''}
          </button>`).join('')}
      </div>
      <div class="poll-foot">
        <span>${p.myVote ? '투표 완료 · 결과가 반영됐어요' : '항목을 고르면 바로 결과가 보여요'}</span>
      </div>
    </section>`;
}

/* ---------------------------------------------------------------- 상세 조각 */

export function spreadBlock(post) {
  if (!post.cardInfo.length) return '';
  return `
    <div class="spread" aria-label="첨부한 타로 카드">
      <div class="spread-head"><span>🃏 함께 놓은 카드</span><small>${post.cardInfo.length}장</small></div>
      <div class="spread-cards">
        ${post.cardInfo.map((c) => `
          <div class="spread-card">
            <div class="sc-face">
              <span class="sc-no">${c.no === 0 ? '0' : toRoman(c.no)}</span>
              <span class="sc-ico">${c.icon}</span>
              <strong>${c.name}</strong>
            </div>
            <div class="sc-keys">${c.keys.join(' · ')}</div>
            <div class="sc-line">${escapeHtml(c.line)}</div>
          </div>`).join('')}
      </div>
    </div>`;
}

function toRoman(n) {
  return ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'][n] || String(n);
}

export function elementBlock(post) {
  if (!post.elementInfo) return '';
  const e = post.elementInfo;
  return `
    <div class="el-block ${elementClass(post.element)}">
      <span class="elb-badge">${e.id}<small>${e.han}</small></span>
      <div>
        <strong>${e.nature}의 기운으로 쓴 고민</strong>
        <span>${escapeHtml(e.desc)}</span>
      </div>
    </div>`;
}

export function reactionBar(post, state) {
  const mine = post.myReactions || [];
  const liked = post.myVote === 1;
  return `
    <div class="reaction-bar" aria-label="공감 리액션">
      ${REACTIONS.map((r) => `
        <button class="reaction ${mine.includes(r.id) ? 'is-on' : ''}" data-action="react" data-kind="${r.id}"
          aria-pressed="${mine.includes(r.id)}" title="${r.label}">
          <span class="re-emoji">${r.emoji}</span><span class="re-label">${r.label}</span>
          <strong class="re-count" id="react-${r.id}">${num((post.reactions || {})[r.id] || 0)}</strong>
        </button>`).join('')}
      <span class="spacer"></span>
      <button class="react-btn ${liked ? 'is-on' : ''}" data-action="vote-up" aria-pressed="${liked}">
        👍 추천 <strong id="likeCount">${num(post.likes)}</strong>
      </button>
      <button class="react-btn ${post.isBookmarked ? 'is-bookmarked' : ''}" id="bookmarkBtn" data-action="bookmark" aria-pressed="${post.isBookmarked}">
        ${post.isBookmarked ? '🔖 저장됨' : '🔖 저장'}
      </button>
      <button class="react-btn" data-action="share" id="shareBtn">🔗 공유</button>
      <button class="react-btn" data-action="report" data-target-type="post" data-target="${post.id}">🚨 신고</button>
    </div>`;
}

/* ---------------------------------------------------------------- 댓글 */

function commentItem(c, state, isReply = false) {
  const canAdopt = state.post && state.post.canAdopt && !c.adopted;
  return `
    <div class="${isReply ? 'cm-reply' : 'cm-item'} ${c.adopted ? 'is-adopted' : ''}" id="cm-${c.id}">
      <div class="cm-top">
        ${avatar(c.authorLabel, 'sm', c.anonymous)}
        <span class="cm-nick">${escapeHtml(c.authorLabel)}</span>
        ${c.isWriter ? '<span class="cm-writer">질문자</span>' : ''}
        ${c.isMine && !c.isWriter ? '<span class="cm-writer">나</span>' : ''}
        ${c.adopted ? '<span class="cm-adopted">✅ 채택된 답변</span>' : ''}
        <span class="cm-time">${relTime(c.createdAt)}</span>
      </div>
      <div class="cm-body">${escapeHtml(c.body)}</div>
      <div class="cm-actions">
        <button class="cm-act ${c.myVote ? 'is-on' : ''}" data-action="cm-like" data-comment="${c.id}">👍 <span>${c.likeCount}</span></button>
        ${isReply ? '' : `<button class="cm-act" data-action="cm-reply" data-comment="${c.id}" data-nick="${escapeHtml(c.authorLabel)}">↩ 답글</button>`}
        ${canAdopt ? `<button class="cm-act adopt" data-action="adopt" data-comment="${c.id}">✅ 채택</button>` : ''}
        <button class="cm-act report" data-action="report" data-target-type="comment" data-target="${c.id}">🚨 신고</button>
      </div>
      ${!isReply && c.replies.length ? `<div class="cm-replies">${c.replies.map((r) => commentItem(r, state, true)).join('')}</div>` : ''}
    </div>`;
}

export function commentsBlock(post, state) {
  const user = state.store.user;
  const replyTo = state.replyTo;
  const adopted = post.adoptedComment;
  const best = post.bestComment;
  const total = post.commentCount;
  const list = post.comments.filter((c) => !adopted || c.id !== adopted.id);
  return `
    <section class="comments" id="comments" aria-label="답변">
      <div class="cm-head">
        <h2>답변 <span class="cm-count">${total}</span></h2>
        <span class="cm-head-note">${post.canAdopt ? '마음에 닿은 답변을 채택하면 상단에 고정됩니다' : '서로의 답변이 서로의 밤을 버티게 합니다'}</span>
      </div>

      ${adopted ? `
        <div class="pinned adopted-pin">
          <div class="pin-flag">✅ 질문자가 채택한 답변</div>
          <div class="bc-top">${avatar(adopted.authorLabel, 'sm', adopted.anonymous)}<span class="cm-nick">${escapeHtml(adopted.authorLabel)}</span>${adopted.isWriter ? '<span class="cm-writer">질문자</span>' : ''}<span class="cm-time">${relTime(adopted.createdAt)}</span></div>
          <div class="bc-body">${escapeHtml(adopted.body)}</div>
          <div class="cm-actions" style="margin-top:7px">
            <button class="cm-act ${adopted.myVote ? 'is-on' : ''}" data-action="cm-like" data-comment="${adopted.id}">👍 <span>${adopted.likeCount}</span></button>
            <button class="cm-act" data-action="cm-reply" data-comment="${adopted.id}" data-nick="${escapeHtml(adopted.authorLabel)}">↩ 답글</button>
          </div>
        </div>` : ''}

      ${best && state.commentSort !== 'latest' ? `
        <div class="pinned best-pin">
          <div class="pin-flag">🏆 베스트 답변</div>
          <div class="bc-top">${avatar(best.authorLabel, 'sm', best.anonymous)}<span class="cm-nick">${escapeHtml(best.authorLabel)}</span>${best.isWriter ? '<span class="cm-writer">질문자</span>' : ''}<span class="cm-time">${relTime(best.createdAt)}</span></div>
          <div class="bc-body">${escapeHtml(best.body)}</div>
          <div class="cm-actions" style="margin-top:7px">
            <button class="cm-act ${best.myVote ? 'is-on' : ''}" data-action="cm-like" data-comment="${best.id}">👍 <span>${best.likeCount}</span></button>
            <button class="cm-act" data-action="cm-reply" data-comment="${best.id}" data-nick="${escapeHtml(best.authorLabel)}">↩ 답글</button>
          </div>
        </div>` : ''}

      <div class="cm-list">
        ${(() => {
          const pool = best && state.commentSort !== 'latest' ? list.filter((c) => c.id !== best.id) : list;
          if (!pool.length) {
            if (post.comments.length) {
              return '<p class="cm-pinned-note">모든 답변이 위에 고정되어 있습니다.</p>';
            }
            return `<div class="empty" style="padding:30px 10px"><span class="em-ico">🕯️</span><strong>아직 답변이 없습니다</strong><p>이 고민에 첫 촛불을 밝혀주세요.</p></div>`;
          }
          return pool.map((c) => commentItem(c, state)).join('');
        })()}
      </div>

      <form class="cm-form" data-form="comment">
        <div class="cm-form-top">
          ${user ? avatar(user.nick, 'sm') : '<span class="avatar a7 sm">?</span>'}
          <span>${user ? escapeHtml(user.nick) : '게스트'}</span>
          <span class="cm-hint-inline">· 답변 20P · ${post.anonymous ? '익명으로 남아요' : '닉네임으로 남아요'}</span>
        </div>
        ${replyTo ? `<div class="reply-target">↩ <strong>${escapeHtml(replyTo.nick)}</strong>님에게 답글 작성 중 <button type="button" data-action="cancel-reply" aria-label="답글 취소">✕</button></div>` : ''}
        <textarea class="cm-input" name="body" id="commentInput" placeholder="${replyTo ? `${replyTo.nick}님에게 남길 말` : '판단보다 다독임이 먼저인 답변을 남겨주세요. (최대 500자)'}" maxlength="500" aria-label="답변 내용"></textarea>
        <div class="cm-form-foot">
          <span class="cm-hint">서로의 사정을 함부로 단정하지 않기로 해요.</span>
          <button class="btn btn-primary" type="submit" id="commentSubmit">답변 남기기</button>
        </div>
      </form>
    </section>`;
}
