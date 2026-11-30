/** views.js — 피드 · 상세 · 글쓰기 · 마이페이지 · 오늘의 기운 */

import {
  escapeHtml, num, relTime, avatar, elementClass, buildQuery, fullTime, weekdayKo,
} from './util.js';
import {
  postRow, postCard, pager, pollBlock, commentsBlock, boardHref, reactionBar,
  spreadBlock, elementBlock, elementChip,
} from './components.js';

const SORTS = [
  ['latest', '최신순'],
  ['hug', '공감순'],
  ['comments', '답변순'],
  ['views', '조회순'],
];

/* ---------------------------------------------------------------- 피드 */

export function feedView(state) {
  const { board, sort, q, cat, element, viewMode } = state.route;
  const store = state.store;
  const b = store.board(board);
  const res = state.feed;
  const isHome = board === 'best' && !q && !cat && !element;
  const cats = store.categories(board);

  const head = isHome
    ? homeHero(state)
    : `
      <div class="feed-hero">
        <div class="fh-emoji" aria-hidden="true">${q ? '🔎' : b.emoji}</div>
        <div class="fh-text">
          <h1>${q ? `“${escapeHtml(q)}” 검색` : escapeHtml(b.name)} ${board === 'best' ? '<span class="badge badge-hot">LIVE</span>' : ''}</h1>
          <p>${q ? '모든 게시판에서 제목·본문·닉네임·태그·카드 이름을 함께 찾았습니다.' : escapeHtml(b.desc)}</p>
        </div>
        <div class="fh-meta"><strong>${num(res.total)}</strong>${q ? '검색 결과' : '전체 글'}</div>
      </div>`;

  return `
    <div class="feed-head">
      ${head}

      <div class="feed-tools">
        <div class="seg" role="group" aria-label="정렬">
          ${SORTS.map(([k, label]) => `<button data-action="sort" data-sort="${k}" aria-pressed="${sort === k}">${label}</button>`).join('')}
        </div>
        <div class="seg" role="group" aria-label="보기 방식">
          <button data-action="viewmode" data-view="list" aria-pressed="${viewMode !== 'card'}" title="목록형">☰ 목록</button>
          <button data-action="viewmode" data-view="card" aria-pressed="${viewMode === 'card'}" title="카드형">▦ 카드</button>
        </div>
        <span class="tool-spacer"></span>
        <button class="btn btn-soft btn-sm" data-action="write">✦ 고민 올리기</button>
      </div>

      <div class="cat-row" role="group" aria-label="말머리">
        ${board === 'best' ? '<span class="cat-label">토닥·행운·응원·소름 + 답변·조회로 자동 정렬</span>' : `<button class="cat-chip ${!cat ? 'is-on' : ''}" data-action="cat" data-cat="">전체</button>
        ${cats.map((c) => `<button class="cat-chip ${cat === c ? 'is-on' : ''}" data-action="cat" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}`}
        ${board === 'saju' ? `
          <span class="cat-sep"></span>
          <span class="cat-label">오행</span>
          ${store.elements().map((e) => `<button class="cat-chip el ${elementClass(e.id)} ${element === e.id ? 'is-on' : ''}" data-action="element" data-element="${element === e.id ? '' : e.id}">${e.id}<i>${e.han}</i></button>`).join('')}` : ''}
      </div>

      ${q ? `<div class="result-line">🔎 <strong>“${escapeHtml(q)}”</strong> 검색 결과 <strong>${num(res.total)}</strong>건
        <button class="btn btn-ghost btn-sm" data-action="clear-search">검색 초기화 ✕</button></div>` : ''}
    </div>

    <div class="feed-body">
      ${res.items.length === 0 ? renderEmpty(q) : viewMode === 'card'
        ? `<div class="post-cards">${res.items.map(postCard).join('')}</div>`
        : `<div class="post-list">${res.items.map((p) => postRow(p, state)).join('')}</div>`}
      ${pager(res.page, res.pages)}
    </div>

    <div class="mobile-widgets" id="mobileWidgets"></div>`;
}

function homeHero(state) {
  const t = state.energy;
  const s = state.store.stats();
  return `
    <section class="hero">
      <div class="hero-sky" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
      <div class="hero-main">
        <span class="hero-kicker">FORTUNE LOUNGE · ${t.date.getMonth() + 1}월 ${t.date.getDate()}일 ${weekdayKo(t.date)}요일</span>
        <h1>사주와 타로, 그리고 <em>말 못 한 고민</em>이 머무는 곳</h1>
        <p class="hero-sub">오늘은 <b>${t.ganji.ko}</b>일 · <b>${t.element.id}(${t.element.han})</b>의 기운이 도는 날. ${escapeHtml(t.elementLine)}.</p>
        <div class="hero-chips">
          <span class="hero-chip">${t.sunSign.icon} ${t.sunSign.name}</span>
          <span class="hero-chip">🍀 행운 ${t.lucky.number}</span>
          <span class="hero-chip">🎨 ${t.lucky.color}</span>
          <span class="hero-chip">🕯 ${t.lucky.hour}</span>
        </div>
        <div class="hero-cta">
          <button class="btn btn-primary" data-action="write">✦ 고민 꺼내놓기</button>
          <button class="btn btn-glass" data-action="draw-card">🎴 오늘의 카드 뽑기</button>
        </div>
      </div>
      <div class="hero-side">
        <div class="hs-ring" style="--pct:${t.score}">
          <div class="hs-inner"><strong>${t.score}</strong><span>오늘의 기운</span></div>
        </div>
        <div class="hs-el ${elementClass(t.element.id)}">
          <span class="hs-el-badge">${t.element.id}<small>${t.element.han}</small></span>
          <div><strong>${t.element.nature}의 기운</strong><span>${escapeHtml(t.gauge)}</span></div>
        </div>
        <div class="hs-stats">
          <span><b>${num(s.online)}</b> 접속</span>
          <span><b>${num(s.today)}</b> 오늘의 고민</span>
        </div>
      </div>
    </section>`;
}

function renderEmpty(q) {
  return `
    <div class="empty">
      <span class="em-ico">🕯️</span>
      <strong>${q ? '검색 결과가 없습니다' : '아직 글이 없습니다'}</strong>
      <p>${q ? '다른 말로 검색하거나, 첫 고민을 남겨보세요.' : '이 방의 첫 고민을 남겨보세요.'}</p>
      <button class="btn btn-primary" data-action="write">✦ 고민 올리기</button>
    </div>`;
}

/* ---------------------------------------------------------------- 상세 */

export function detailView(state) {
  const p = state.post;
  if (!p) {
    return `<div class="empty"><span class="em-ico">🌫️</span><strong>글을 찾을 수 없습니다</strong><p>삭제되었거나 잘못된 주소입니다.</p>
      <a class="btn btn-primary" href="${buildQuery({ board: 'best' })}" data-link>베스트로 돌아가기</a></div>`;
  }
  const b = state.store.board(p.board);
  const paras = p.body.split(/\n{2,}/).map((t) => `<p>${escapeHtml(t).replace(/\n/g, '<br/>')}</p>`).join('');
  const mine = p.isMine;

  return `
    <div class="detail-wrap">
      <div class="crumbs">
        <a href="${boardHref('best')}" data-link>라운지</a><span class="cb-sep">/</span>
        <a href="${boardHref(p.board)}" data-link>${b.name}</a><span class="cb-sep">/</span>
        <span>${escapeHtml(p.cat)}</span>
        <span class="crumbs-time">${fullTime(p.createdAt)}</span>
      </div>

      <article class="article">
        <header class="article-head">
          <div class="article-chips">
            <span class="cat">${escapeHtml(p.cat)}</span>
            <span class="chip soft">${b.emoji} ${b.name}</span>
            ${p.anonymous ? '<span class="badge badge-anon">🌙 완전 익명</span>' : ''}
            ${p.bestRank ? `<span class="badge badge-best">🔥 공감 베스트 ${p.bestRank}위</span>` : ''}
            ${p.isNew ? '<span class="badge badge-new">NEW</span>' : ''}
            ${p.adoptedId ? '<span class="badge badge-adopt">✅ 채택 완료</span>' : ''}
            ${p.poll ? '<span class="chip soft">📊 고민 투표</span>' : ''}
          </div>
          <h1 id="detailTitle">${escapeHtml(p.title)}</h1>
          <div class="article-byline">
            ${avatar(p.authorLabel, '', p.anonymous)}
            <span class="byline-nick">${escapeHtml(p.authorLabel)} ${mine ? '<span class="cm-writer">나</span>' : ''}</span>
            ${p.anonymous ? '<span class="anon-note">닉네임 대신 익명 번호로 남았습니다</span>' : ''}
            <span>${relTime(p.createdAt)}</span>
            <div class="byline-stats">
              <span>조회 <strong>${num(p.views)}</strong></span>
              <span>공감 <strong>${num(p.reactionTotal)}</strong></span>
              <span>답변 <strong>${num(p.commentCount)}</strong></span>
            </div>
          </div>
        </header>

        <div class="article-body">${paras}</div>

        ${elementBlock(p)}
        ${spreadBlock(p)}
        ${p.poll ? pollBlock(p) : ''}

        <div class="article-tags">
          ${p.tags.map((t) => `<a class="tag-chip" href="${buildQuery({ board: p.board, q: t })}" data-link>${escapeHtml(t)}</a>`).join('')}
        </div>

        ${reactionBar(p, state)}
      </article>

      ${commentsBlock(p, state)}

      <nav class="rail-card next-nav" aria-label="이전 다음 글">
        ${p.prevNext.prev ? `<a class="nav-item" href="${buildQuery({ post: p.prevNext.prev.id })}" data-link>
          <span class="nn-label">이전 고민</span><span class="nav-name">${escapeHtml(p.prevNext.prev.title)}</span></a>` : ''}
        ${p.prevNext.next ? `<a class="nav-item" href="${buildQuery({ post: p.prevNext.next.id })}" data-link>
          <span class="nn-label">다음 고민</span><span class="nav-name">${escapeHtml(p.prevNext.next.title)}</span></a>` : ''}
        <div class="nn-foot">
          <a class="btn btn-sm" href="${boardHref(p.board)}" data-link>목록으로</a>
          <button class="btn btn-sm btn-soft" data-action="write">✦ 새 고민</button>
          ${mine ? '<span class="nn-mine">내가 쓴 글 · 채택은 답변의 ✅ 버튼으로</span>' : ''}
        </div>
      </nav>
    </div>`;
}

/* ---------------------------------------------------------------- 글쓰기 */

export function editorView(state) {
  const { store } = state;
  const ed = state.editor;
  const boards = store.boards().filter((b) => b.id !== 'best');
  const cats = store.categories(ed.board);
  const tags = ed.tags || [];
  const poll = ed.poll || { on: false, q: '', options: ['', ''] };
  const cards = (ed.cards || []).map((id) => store.tarotDeck().find((c) => c.id === id)).filter(Boolean);

  return `
    <form class="editor" id="editorForm" data-form="editor" novalidate>
      <div class="ed-head">
        <div>
          <h1>✦ 고민 꺼내놓기</h1>
          <p>사주 오행이나 뽑은 타로 카드를 붙이면 답변이 더 구체적으로 와요. 등록하면 복채 100P.</p>
        </div>
        <a class="btn btn-ghost btn-sm ed-cancel" href="${buildQuery({ board: ed.board || 'love' })}" data-link>취소</a>
      </div>

      <div class="ed-body">
        <div class="field">
          <label>어느 방에 놓을까요 <span class="req">*</span></label>
          <div class="board-picks" role="group" aria-label="게시판 선택">
            ${boards.map((b) => `<button type="button" class="board-pick" data-action="pick-board" data-board="${b.id}" aria-pressed="${ed.board === b.id}">${b.emoji} ${b.name}</button>`).join('')}
          </div>
        </div>

        <div class="row-2">
          <div class="field">
            <label for="fCat">말머리</label>
            <select class="select" id="fCat" name="cat">
              ${cats.map((c) => `<option value="${c}" ${ed.cat === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="fTitle">제목 <span class="req">*</span> <span class="hint">2~60자</span></label>
            <input class="input" id="fTitle" name="title" maxlength="60" placeholder="한 줄로 고민을 적어보세요" value="${escapeHtml(ed.title || '')}" />
          </div>
        </div>

        <div class="anon-box ${ed.anonymous ? 'is-on' : ''}">
          <div class="ab-txt">
            <strong>🌙 완전 익명으로 쓰기</strong>
            <p>닉네임 대신 ‘익명 07’ 같은 번호로 남습니다. 글쓴이에게만 채택 버튼이 보여요.</p>
          </div>
          <button type="button" class="switch" role="switch" aria-checked="${!!ed.anonymous}" data-action="toggle-anon" aria-label="완전 익명"></button>
        </div>

        <div class="field">
          <label for="fBody">고민 <span class="req">*</span> <span class="hint">10자 이상</span></label>
          <textarea class="textarea" id="fBody" name="body" maxlength="2000" placeholder="상황과 지금 마음을 적어주세요.&#10;&#10;정답을 정해두지 않아도 괜찮아요. 여기서는 천천히 읽어줄 사람이 기다리고 있습니다.">${escapeHtml(ed.body || '')}</textarea>
        </div>

        <div class="field">
          <label>사주 오행 태그 <span class="hint">선택 · 하나만</span></label>
          <div class="el-picks" role="group" aria-label="오행 선택">
            ${store.elements().map((e) => `
              <button type="button" class="el-pick ${elementClass(e.id)} ${ed.element === e.id ? 'is-on' : ''}" data-action="pick-element" data-element="${e.id}" aria-pressed="${ed.element === e.id}">
                <b>${e.id}</b><i>${e.han}</i><span>${e.nature}</span>
              </button>`).join('')}
            ${ed.element ? '<button type="button" class="btn btn-ghost btn-sm" data-action="pick-element" data-element="">해제</button>' : ''}
          </div>
        </div>

        <div class="field">
          <label>타로 카드 첨부 <span class="hint">선택 · 최대 3장</span></label>
          <div class="card-pick-row">
            ${cards.map((c) => `<span class="picked-card">${c.icon} ${c.name} <button type="button" data-action="unpick-card" data-card="${c.id}" aria-label="${c.name} 삭제">✕</button></span>`).join('')}
            ${cards.length < 3 ? '<button type="button" class="btn btn-sm btn-soft" data-action="open-card-picker">🃏 카드 고르기</button>' : '<span class="hint">3장까지 골랐어요</span>'}
          </div>
        </div>

        <div class="field">
          <label for="tagInput">태그 <span class="hint">Enter 또는 쉼표 · 최대 6개</span></label>
          <div class="tag-input-wrap" id="tagWrap">
            ${tags.map((t) => `<span class="tag-pill">${escapeHtml(t)}<button type="button" data-action="remove-tag" data-tag="${escapeHtml(t)}" aria-label="${escapeHtml(t)} 삭제">✕</button></span>`).join('')}
            <input id="tagInput" placeholder="${tags.length ? '태그 추가' : '예: 재회, 연락'}" maxlength="14" aria-label="태그 입력" />
          </div>
        </div>

        <div class="poll-builder" id="pollBuilder">
          <div class="pb-head">
            <strong>📊 고민 투표 붙이기</strong>
            <span class="hint">선택 · 2~4개 항목</span>
            <span class="pb-toggle">
              <button type="button" class="btn btn-sm ${poll.on ? '' : 'btn-soft'}" data-action="toggle-poll">${poll.on ? '투표 삭제' : '+ 투표 만들기'}</button>
            </span>
          </div>
          ${poll.on ? `
            <div class="field" style="margin-bottom:8px">
              <input class="input" id="fPollQ" name="pollQ" maxlength="80" placeholder="투표 질문 (예: 연락 먼저 할까요?)" value="${escapeHtml(poll.q || '')}" aria-label="투표 질문" />
            </div>
            <div id="pollOptions">
              ${poll.options.map((o, i) => `
                <div class="pb-opt-row">
                  <span class="pb-opt-no">${i + 1}</span>
                  <input class="input" data-poll-opt="${i}" maxlength="40" placeholder="항목 ${i + 1}" value="${escapeHtml(o)}" aria-label="투표 항목 ${i + 1}" />
                  <button type="button" class="pb-del" data-action="del-poll-opt" data-index="${i}" aria-label="항목 삭제">✕</button>
                </div>`).join('')}
            </div>
            ${poll.options.length < 4 ? '<button type="button" class="btn btn-ghost btn-sm" data-action="add-poll-opt">+ 항목 추가</button>' : ''}
          ` : ''}
        </div>
      </div>

      <div class="ed-foot">
        <span class="hint">${ed.anonymous ? '🌙 익명으로 등록됩니다' : '닉네임으로 등록됩니다'} · 언제든 마이페이지에서 확인</span>
        <span class="spacer"></span>
        <a class="btn btn-ghost" href="${buildQuery({ board: ed.board || 'love' })}" data-link>취소</a>
        <button class="btn btn-primary" type="submit" id="publishBtn">등록하기 · +100P</button>
      </div>
    </form>`;
}

/* ---------------------------------------------------------------- 마이페이지 */

export function myPageView(state) {
  const { store } = state;
  const user = store.user;
  const tab = state.route.tab || 'posts';
  const lv = store.levelInfo();

  if (!user) {
    return `
      <div class="feed-head">
        <div class="feed-hero">
          <div class="fh-emoji">🌙</div>
          <div class="fh-text"><h1>마이페이지</h1><p>닉네임만 정하면 내 고민·답변·북마크·알림을 한곳에서 볼 수 있어요.</p></div>
        </div>
      </div>
      <div class="panel" style="margin-top:0">
        <div class="prefs">
          <div class="pref-row" style="border:0;padding:0">
            <div class="pr-txt"><strong>간편 닉네임 로그인</strong><p>비밀번호 없이 이 기기에만 저장됩니다. 언제든 바꿀 수 있어요.</p></div>
          </div>
          <form class="login-row" data-form="quick-login" style="max-width:420px">
            <input class="input" name="nick" placeholder="닉네임 (2~16자)" maxlength="16" aria-label="닉네임" />
            <button class="btn btn-primary" type="submit">시작하기</button>
          </form>
          <div class="point-rules"><span>고민 100P</span><span>답변 20P</span><span>공감 2P</span><span>투표 5P</span></div>
        </div>
      </div>`;
  }

  const myPosts = store.myPosts();
  const myComments = store.myComments();
  const bookmarks = store.bookmarkedPosts();
  const notifs = store.notifications();
  const unread = store.unreadCount();
  const adoptedCount = myComments.filter((c) => c.adoptedHere).length;

  const tabs = [
    ['posts', '내 고민', myPosts.length],
    ['comments', '내 답변', myComments.length],
    ['bookmarks', '북마크', bookmarks.length],
    ['notifications', '알림', notifs.length],
    ['settings', '설정', ''],
  ];

  let body = '';
  if (tab === 'posts') {
    body = myPosts.length ? `<div class="my-list">${myPosts.map((p) => `
      <div class="my-item">
        <div class="mi-main">
          <a class="mi-title" href="${buildQuery({ post: p.id })}" data-link>${escapeHtml(p.title)}</a>
          <div class="mi-sub">
            ${p.anonymous ? '<span class="badge badge-anon">🌙 익명</span>' : ''}
            <span class="cat">${escapeHtml(p.cat)}</span>
            <span>${store.board(p.board).name}</span><span>·</span><span>${relTime(p.createdAt)}</span>
            ${p.adoptedId ? '<span class="badge badge-adopt">✅ 채택 완료</span>' : ''}
          </div>
        </div>
        <div class="mi-side">🫂 ${num(p.reactionTotal)}<br/>💬 ${p.commentCount}</div>
      </div>`).join('')}</div>` : emptyPanel('🌙', '아직 남긴 고민이 없습니다', '첫 고민을 남기고 복채 100P를 받아보세요.', true);
  } else if (tab === 'comments') {
    body = myComments.length ? `<div class="my-list">${myComments.map((c) => `
      <div class="my-item">
        <div class="mi-main">
          <a class="mi-title" href="${buildQuery({ post: c.postId })}#cm-${c.id}" data-link>${escapeHtml(c.postTitle)}</a>
          <div class="mi-quote">${escapeHtml(c.body)}</div>
          <div class="mi-sub">
            ${c.adoptedHere ? '<span class="badge badge-adopt">✅ 채택됨</span>' : ''}
            <span>${relTime(c.createdAt)}</span><span>·</span><span>👍 ${c.likes}</span>
          </div>
        </div>
        <div class="mi-side"><a class="link" href="${buildQuery({ post: c.postId })}#cm-${c.id}" data-link>보기 →</a></div>
      </div>`).join('')}</div>` : emptyPanel('🕯️', '아직 남긴 답변이 없습니다', '누군가의 고민에 첫 촛불을 밝혀보세요.');
  } else if (tab === 'bookmarks') {
    body = bookmarks.length ? `<div class="my-list">${bookmarks.map((p) => `
      <div class="my-item">
        <div class="mi-main">
          <a class="mi-title" href="${buildQuery({ post: p.id })}" data-link>${escapeHtml(p.title)}</a>
          <div class="mi-sub"><span>${escapeHtml(p.authorLabel)}</span><span>·</span><span>${relTime(p.createdAt)}</span><span>·</span><span>🫂 ${num(p.reactionTotal)}</span></div>
        </div>
        <div class="mi-side"><button class="btn btn-ghost btn-sm" data-action="bookmark" data-post="${p.id}">해제</button></div>
      </div>`).join('')}</div>` : emptyPanel('🔖', '저장한 고민이 없습니다', '글 상세에서 🔖 저장을 눌러 모아두세요.');
  } else if (tab === 'notifications') {
    body = `<div class="notif-sum">
        <span>총 ${notifs.length}건 · 안 읽음 <strong>${unread}</strong></span>
        <button class="btn btn-sm" data-action="read-all">모두 읽음</button>
      </div>` + (notifs.length ? `<div class="my-list">${notifs.map((n) => `
      <div class="my-item notif-item ${n.read ? '' : 'unread'}">
        <span class="notif-icon">${n.icon || '🔔'}</span>
        <div class="mi-main">
          ${n.postId
            ? `<a class="mi-title" href="${buildQuery({ post: n.postId })}" data-link>${escapeHtml(n.title)}</a>`
            : `<span class="mi-title">${escapeHtml(n.title)}</span>`}
          ${n.body ? `<div class="mi-quote">${escapeHtml(n.body)}</div>` : ''}
          <div class="mi-sub"><span>${relTime(n.createdAt)}</span>${n.postId ? '<span>·</span><span>글 보기</span>' : ''}</div>
        </div>
      </div>`).join('')}</div>` : emptyPanel('🔔', '알림이 없습니다', '내 글에 답변이 달리면 알려드릴게요.'));
  } else {
    body = `
      <div class="prefs">
        <div class="pref-row">
          <div class="pr-txt"><strong>다크 모드</strong><p>미드나잇 플럼 테마로 바꿉니다. 밤에 눈이 편해요.</p></div>
          <button class="switch" role="switch" aria-checked="${state.theme === 'dark'}" data-action="toggle-theme" aria-label="다크 모드"></button>
        </div>
        <div class="pref-row">
          <div class="pr-txt"><strong>닉네임 변경</strong><p>현재 닉네임: ${escapeHtml(user.nick)}</p></div>
          <form data-form="rename" class="inline-form">
            <input class="input" name="nick" placeholder="새 닉네임" maxlength="16" aria-label="새 닉네임" />
            <button class="btn btn-sm" type="submit">변경</button>
          </form>
        </div>
        <div class="pref-row">
          <div class="pr-txt"><strong>내 복채</strong><p>${num(user.points)}P · 익명 번호는 글마다 새로 붙어요.</p></div>
          <span class="pref-badge">Lv.${lv.lv} ${lv.name}</span>
        </div>
        <div class="pref-row">
          <div class="pr-txt"><strong>내 데이터</strong><p>이 기기의 localStorage에만 저장됩니다. 서버로 보내지 않아요.</p></div>
          <button class="btn btn-sm" data-action="logout">로그아웃</button>
        </div>
        <div class="pref-row">
          <div class="pr-txt"><strong>데모 데이터 초기화</strong><p>내가 쓴 고민·답변·북마크·복채가 사라지고 처음 상태로 돌아갑니다.</p></div>
          <button class="btn btn-sm btn-danger" data-action="reset">초기화</button>
        </div>
      </div>`;
  }

  return `
    <div class="my-hero">
      ${avatar(user.nick)}
      <div>
        <h1>${escapeHtml(user.nick)} <span class="mh-lv-tag">Lv.${lv.lv} ${lv.name}</span></h1>
        <div class="mh-sub">${fullTime(user.joinedAt)} 가입 · ${num(store.stats().members)}번째 라운지 손님</div>
        <div class="mh-sub">${myPosts.length}개의 고민 · ${myComments.length}개의 답변 (채택 ${adoptedCount})</div>
      </div>
      <div class="mh-right">
        <div class="mh-points">${num(user.points)}<small>P 복채</small></div>
        <div class="mh-bar"><i style="width:${lv.pct}%"></i></div>
        <div class="mh-next">${lv.next ? `다음 레벨까지 ${num(lv.remain)}P` : '최고 레벨'}</div>
      </div>
    </div>

    <div class="my-stats">
      <div class="my-stat"><strong>${myPosts.length}</strong><span>내 고민</span></div>
      <div class="my-stat"><strong>${myComments.length}</strong><span>내 답변</span></div>
      <div class="my-stat"><strong>${adoptedCount}</strong><span>채택된 답변</span></div>
      <div class="my-stat"><strong class="accent">${bookmarks.length}</strong><span>북마크</span></div>
      <div class="my-stat"><strong class="accent">${unread}</strong><span>안 읽은 알림</span></div>
    </div>

    <div class="panel">
      <div class="panel-tabs" role="tablist">
        ${tabs.map(([k, label, n]) => `<button role="tab" aria-selected="${tab === k}" data-action="me-tab" data-tab="${k}">${label}${n !== '' ? `<span class="tab-n">${n}</span>` : ''}</button>`).join('')}
      </div>
      ${body}
    </div>`;
}

function emptyPanel(icon, title, desc, write = false) {
  return `<div class="empty"><span class="em-ico">${icon}</span><strong>${title}</strong><p>${desc}</p>
    ${write ? '<button class="btn btn-primary" data-action="write">✦ 고민 올리기</button>' : ''}</div>`;
}
