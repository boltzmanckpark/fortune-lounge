/** app.js — 포춘 라운지 라우터 · 이벤트 · 상호작용 */

import { createStore, REACTIONS } from './store.js';
import { feedView, detailView, editorView, myPageView } from './views.js';
import {
  renderTopbar, renderTicker, renderLeftRail, renderRightRail, renderTabbar, renderDrawer,
} from './components.js';
import { todayEnergy, dailyCard, dateKey, tarotById } from './fortune.js';
import {
  $, $$, parseQuery, buildQuery, toast, scrollTop, escapeHtml, num, copyText, debounce,
} from './util.js';

const BOARD_IDS = ['best', 'all', 'love', 'saju', 'tarot', 'bamboo', 'luck'];
const SORT_IDS = ['latest', 'hug', 'comments', 'views'];
const PAGE_SIZE = 15;

const store = createStore();

const state = {
  store,
  route: {
    view: 'feed', board: 'best', sort: 'latest', q: '', page: 1, postId: '',
    tag: '', cat: '', element: '', tab: 'posts', viewMode: 'list',
  },
  post: null,
  feed: null,
  replyTo: null,
  commentSort: 'best',
  editor: null,
  theme: 'light',
  lastViewedPostId: '',
  pendingAction: null,
  energy: todayEnergy(),
  card: null,
  cardFlipped: false,
};

/* ---------------------------------------------------------------- 부트 */

async function boot() {
  await store.init();
  state.theme = readTheme();
  document.documentElement.dataset.theme = state.theme;
  state.energy = todayEnergy();
  syncCard();
  bindGlobal();
  syncFromUrl();
  render();
}

/** 오늘 뽑은 카드는 하루 동안 고정 — 로그인해도 카드가 바뀌지 않는다. */
function syncCard() {
  const saved = store.todayCard();
  state.cardFlipped = !!saved;
  state.card = (saved && tarotById(saved)) || dailyCard(new Date(), store.user ? store.user.id : 'guest');
}

function readTheme() {
  try {
    const saved = localStorage.getItem('fortune.theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch (e) { /* noop */ }
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function setTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('fortune.theme', theme); } catch (e) { /* noop */ }
}

/* ---------------------------------------------------------------- 라우팅 */

function syncFromUrl() {
  const qs = parseQuery();
  const board = BOARD_IDS.includes(qs.board) ? qs.board : 'best';
  const view = qs.post ? 'detail' : qs.view === 'write' ? 'write' : qs.view === 'me' ? 'me' : 'feed';
  let vm = qs.vm;
  if (!vm) {
    try { vm = localStorage.getItem('fortune.vm') || 'list'; } catch (e) { vm = 'list'; }
  }
  state.route = {
    view,
    postId: qs.post || '',
    board,
    sort: SORT_IDS.includes(qs.sort) ? qs.sort : (board === 'best' ? 'hug' : 'latest'),
    q: qs.q || '',
    page: Math.max(1, parseInt(qs.page, 10) || 1),
    tag: qs.tag || '',
    cat: qs.cat || '',
    element: qs.element || '',
    tab: qs.tab || 'posts',
    viewMode: vm === 'card' ? 'card' : 'list',
  };
  state.replyTo = null;
  if (state.commentSort !== 'latest') state.commentSort = 'best';

  if (view === 'feed') {
    state.post = null;
    state.feed = store.listPosts({
      board: state.route.board,
      sort: state.route.sort,
      q: state.route.q,
      page: state.route.page,
      pageSize: PAGE_SIZE,
      cat: state.route.cat,
      element: state.route.element,
      tag: state.route.tag,
    });
  } else if (view === 'detail') {
    const countView = state.lastViewedPostId !== state.route.postId;
    state.post = store.getPost(state.route.postId, { countView });
    state.lastViewedPostId = state.route.postId;
    if (state.post) state.route.board = state.post.board;
  } else if (view === 'write') {
    if (!state.editor) initEditor();
    state.post = null;
  } else {
    state.post = null;
  }
}

function navigate(params, { replace = false, scroll = true } = {}) {
  const url = buildQuery(params);
  if (replace) history.replaceState({}, '', url);
  else history.pushState({}, '', url);
  syncCard();
  syncFromUrl();
  render();
  if (scroll) scrollTop();
  applyHash();
}

function applyHash() {
  if (location.hash) {
    const el = document.querySelector(location.hash);
    if (el) setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
  }
}

function currentFeedParams(extra = {}) {
  return {
    board: state.route.board,
    sort: state.route.sort,
    q: state.route.q,
    page: state.route.page,
    cat: state.route.cat,
    element: state.route.element,
    tag: state.route.tag,
    vm: state.route.viewMode === 'card' ? 'card' : undefined,
    ...extra,
  };
}

/* ---------------------------------------------------------------- 렌더 */

function render() {
  const main = $('#main');
  const view = state.route.view;
  if (view === 'feed') main.innerHTML = feedView(state);
  else if (view === 'detail') main.innerHTML = detailView(state);
  else if (view === 'write') main.innerHTML = editorView(state);
  else main.innerHTML = myPageView(state);

  renderTopbar(state);
  renderTicker(state);
  renderLeftRail(state);
  renderRightRail(state);
  renderTabbar(state);
  renderDrawer(state);
  renderMobileWidgets();
  syncThemeSwitch();
  updateSearchUi();

  if (state.route.view === 'me' && state.route.tab === 'notifications' && store.unreadCount()) {
    store.markAllRead();
    renderTopbar(state);
    renderTabbar(state);
  }
  if (state.route.view === 'write') {
    requestAnimationFrame(() => {
      const t = $('#tagInput');
      if (t && state.focusTag) { t.focus(); state.focusTag = false; }
    });
  }
}

function renderMobileWidgets() {
  const el = $('#mobileWidgets');
  const rail = $('#rightRail');
  if (!el || !rail) return;
  el.innerHTML = `<div class="mw-head">오늘의 라운지</div>${rail.innerHTML}`;
}

function syncThemeSwitch() {
  $$('.prefs .switch[data-action="toggle-theme"]').forEach((sw) => {
    sw.setAttribute('aria-checked', String(state.theme === 'dark'));
  });
  const anon = $('.anon-box .switch');
  if (anon && state.editor) anon.setAttribute('aria-checked', String(!!state.editor.anonymous));
}

function updateSearchUi() {
  const input = $('#searchInput');
  if (input) {
    if (document.activeElement !== input) input.value = state.route.q || '';
    const clear = $('.search-clear');
    if (clear) clear.hidden = !(state.route.q || '').length;
  }
}

/* ---------------------------------------------------------------- 모달 */

let escHandler = null;

function openModal({ title, icon = '', body = '', foot = '', onMount = null, wide = false }) {
  const root = $('#modalRoot');
  root.innerHTML = `
    <div class="modal-scrim" data-modal-scrim>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle" style="${wide ? 'max-width:640px' : ''}">
        <div class="modal-head">
          <h2 id="modalTitle">${icon ? `<span aria-hidden="true">${icon}</span> ` : ''}${escapeHtml(title)}</h2>
          <button class="modal-x" data-action="close-modal" aria-label="닫기">✕</button>
        </div>
        <div class="modal-body">${body}</div>
        ${foot ? `<div class="modal-foot">${foot}</div>` : ''}
      </div>
    </div>`;
  const scrim = root.querySelector('[data-modal-scrim]');
  scrim.addEventListener('click', (e) => { if (e.target === scrim) closeModal(); });
  escHandler = (e) => { if (e.key === 'Escape') closeModal(); };
  document.addEventListener('keydown', escHandler);
  if (onMount) onMount(root);
  const focusable = root.querySelector('input, textarea, button.btn-primary');
  if (focusable) setTimeout(() => focusable.focus(), 40);
}

function closeModal() {
  $('#modalRoot').innerHTML = '';
  if (escHandler) { document.removeEventListener('keydown', escHandler); escHandler = null; }
}

function loginModal(message = '') {
  openModal({
    title: '간편 닉네임 로그인',
    icon: '🌙',
    body: `
      <p class="modal-note">${message || '비밀번호 없이 닉네임만 정하면 고민·답변·공감·투표에 바로 참여할 수 있어요. 닉네임은 이 기기에만 저장됩니다.'}</p>
      <form data-form="login-modal">
        <input class="input" name="nick" id="loginNick" maxlength="16" placeholder="닉네임 (2~16자)" aria-label="닉네임" />
        <div class="point-rules modal-rules"><span>고민 100P</span><span>답변 20P</span><span>공감 2P</span><span>투표 5P</span><span>채택 30P</span></div>
      </form>`,
    foot: '<button class="btn" data-action="close-modal">취소</button><button class="btn btn-primary" data-action="submit-login">시작하기</button>',
  });
}

function reportModal(targetType, targetId) {
  const reasons = targetType === 'post'
    ? ['스팸·광고', '비방·욕설', '허위 정보', '개인정보 노출', '저작권 침해', '기타']
    : ['비방·욕설', '스팸·광고', '개인정보 노출', '도배', '기타'];
  openModal({
    title: '신고하기',
    icon: '🚨',
    body: `
      <p class="modal-note">신고 사유를 골라주세요. 운영 정책에 따라 검토됩니다.</p>
      <div class="radio-list" data-form="report">
        ${reasons.map((r, i) => `<label class="radio-opt"><input type="radio" name="reason" value="${escapeHtml(r)}" ${i === 0 ? 'checked' : ''}/> ${escapeHtml(r)}</label>`).join('')}
      </div>
      <textarea class="cm-input" name="detail" style="min-height:66px;margin-top:10px" maxlength="200" placeholder="추가 설명 (선택)"></textarea>`,
    foot: `<button class="btn" data-action="close-modal">취소</button><button class="btn btn-primary" data-action="submit-report" data-target-type="${targetType}" data-target="${targetId}">신고 접수</button>`,
  });
}

function shareModal(post) {
  const link = `${location.origin}${location.pathname}?post=${post.id}`;
  openModal({
    title: '이 고민 공유하기',
    icon: '🔗',
    body: `
      <p class="modal-note">주소는 <code>?post=${post.id}</code> 형식이에요. 링크를 열면 이 고민이 바로 열립니다.</p>
      <div style="display:flex;gap:6px">
        <input class="input" id="shareUrl" readonly value="${escapeHtml(link)}" aria-label="공유 링크" />
        <button class="btn btn-primary" data-action="copy-share">복사</button>
      </div>`,
    foot: '<button class="btn" data-action="close-modal">닫기</button>',
  });
  const input = $('#shareUrl');
  if (input) { input.focus(); input.select(); }
}

function confirmModal({ title, message, okLabel = '확인', onOk }) {
  openModal({
    title,
    icon: '⚠️',
    body: `<p style="font-size:13px;line-height:1.7">${message}</p>`,
    foot: `<button class="btn" data-action="close-modal">취소</button><button class="btn btn-primary" id="confirmOk">${escapeHtml(okLabel)}</button>`,
    onMount: (root) => {
      root.querySelector('#confirmOk').addEventListener('click', () => {
        closeModal();
        onOk();
      });
    },
  });
}

function cardPickerModal() {
  if (!state.editor) return;
  const deck = store.tarotDeck();
  openModal({
    title: '함께 놓을 카드 고르기',
    icon: '🃏',
    wide: true,
    body: `
      <p class="modal-note">오늘 뽑은 카드나 질문과 함께 놓은 카드를 최대 3장까지 붙일 수 있어요.</p>
      <div class="deck-grid" id="deckGrid">
        ${deck.map((c) => `
          <button type="button" class="deck-card ${state.editor.cards.includes(c.id) ? 'is-on' : ''}" data-action="pick-card" data-card="${c.id}">
            <span class="dc-no">${c.no === 0 ? '0' : c.no}</span>
            <span class="dc-ico">${c.icon}</span>
            <strong>${c.name}</strong>
            <small>${c.keys.join(' · ')}</small>
          </button>`).join('')}
      </div>`,
    foot: `<span class="deck-count">${state.editor.cards.length}/3장 선택</span><button class="btn btn-primary" data-action="close-modal">고르기 완료</button>`,
  });
}

/* ---------------------------------------------------------------- 로그인 가드 */

function requireUser(then) {
  if (store.user) { then(); return true; }
  state.pendingAction = then;
  loginModal();
  return false;
}

/* ---------------------------------------------------------------- 글쓰기 상태 */

function initEditor() {
  const board = state.route.board !== 'best' && state.route.board !== 'all' ? state.route.board : 'love';
  state.editor = {
    board,
    cat: store.categories(board)[0],
    title: '',
    body: '',
    tags: [],
    anonymous: board === 'bamboo',
    element: null,
    cards: [],
    poll: { on: false, q: '', options: ['', ''] },
  };
}

function captureEditor() {
  if (!state.editor || state.route.view !== 'write') return;
  const title = $('#fTitle');
  const body = $('#fBody');
  const cat = $('#fCat');
  const pollQ = $('#fPollQ');
  if (title) state.editor.title = title.value;
  if (body) state.editor.body = body.value;
  if (cat) state.editor.cat = cat.value;
  if (pollQ) state.editor.poll.q = pollQ.value;
  $$('[data-poll-opt]').forEach((inp) => {
    state.editor.poll.options[Number(inp.dataset.pollOpt)] = inp.value;
  });
}

/* ---------------------------------------------------------------- 전역 이벤트 */

function bindGlobal() {
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('input', onInput);
  document.addEventListener('keydown', onKeydown);
  document.addEventListener('change', onChange);
  window.addEventListener('popstate', () => { syncFromUrl(); render(); });

  const form = $('#searchForm');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      doSearch($('#searchInput').value);
    });
  }
}

function doSearch(term) {
  const q = term.trim();
  if (q) store.recordSearch(q);
  navigate({
    board: state.route.view === 'detail' && state.post ? state.post.board : state.route.board,
    q: q || undefined,
    sort: state.route.sort,
    vm: state.route.viewMode === 'card' ? 'card' : undefined,
  });
}

function onClick(e) {
  const link = e.target.closest('a[data-link]');
  if (link) {
    const url = new URL(link.href, location.href);
    if (url.origin === location.origin) {
      e.preventDefault();
      const params = {};
      url.searchParams.forEach((v, k) => { params[k] = v; });
      navigate(params, { scroll: !url.hash });
      if (url.hash) {
        history.replaceState({}, '', `${buildQuery(params)}${url.hash}`);
        setTimeout(() => {
          const target = document.querySelector(url.hash);
          if (target) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }, 90);
      }
      closeDrawer();
      return;
    }
  }
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  switch (action) {
    case 'open-drawer':
      $('#drawer').hidden = false;
      document.body.style.overflow = 'hidden';
      break;
    case 'close-drawer':
      closeDrawer();
      break;
    case 'toggle-theme': {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      setTheme(next);
      render();
      toast(next === 'dark' ? '미드나잇 플럼 모드로 바꿨어요' : '라이트 모드로 바꿨어요');
      break;
    }
    case 'write':
      requireUser(() => {
        if (!state.editor) initEditor();
        navigate({ view: 'write' });
      });
      break;
    case 'login':
    case 'user':
      if (store.user) navigate({ view: 'me' });
      else loginModal();
      break;
    case 'notifications':
      navigate({ view: 'me', tab: 'notifications' });
      break;
    case 'sort':
      navigate(currentFeedParams({ sort: el.dataset.sort, page: 1 }));
      break;
    case 'viewmode': {
      const mode = el.dataset.view;
      try { localStorage.setItem('fortune.vm', mode); } catch (err) { /* noop */ }
      state.route.viewMode = mode;
      navigate(currentFeedParams({ vm: mode === 'card' ? 'card' : undefined }));
      break;
    }
    case 'cat':
      navigate(currentFeedParams({ cat: el.dataset.cat || undefined, page: 1 }));
      break;
    case 'element':
      navigate(currentFeedParams({ element: el.dataset.element || undefined, page: 1 }));
      break;
    case 'page':
      if (el.disabled) break;
      navigate(currentFeedParams({ page: Number(el.dataset.page) }));
      break;
    case 'keyword':
      doSearch(el.dataset.keyword);
      break;
    case 'clear-search':
      navigate(currentFeedParams({ q: undefined, page: 1 }));
      break;
    case 'draw-card':
      drawCard();
      break;
    case 'family-soon':
      familySoon(el.dataset.app);
      break;
    case 'daily-vote':
      doDailyVote(Number(el.dataset.index));
      break;
    case 'react':
      doReact(el.dataset.kind);
      break;
    case 'vote-up':
      doVote(1);
      break;
    case 'bookmark':
      doBookmark(el.dataset.post || (state.post && state.post.id));
      break;
    case 'share':
      if (state.post) shareModal(state.post);
      break;
    case 'report':
      reportModal(el.dataset.targetType, el.dataset.target);
      break;
    case 'poll-vote':
      doPollVote(el.dataset.option);
      break;
    case 'adopt':
      doAdopt(el.dataset.comment);
      break;
    case 'cm-like':
      doCommentLike(el.dataset.comment);
      break;
    case 'cm-reply':
      state.replyTo = { commentId: el.dataset.comment, nick: el.dataset.nick };
      render();
      setTimeout(() => {
        const ta = $('#commentInput');
        if (ta) { ta.focus(); ta.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      }, 30);
      break;
    case 'cancel-reply':
      state.replyTo = null;
      render();
      break;
    case 'cm-sort':
      state.commentSort = el.dataset.sort;
      render();
      break;
    case 'close-modal':
      closeModal();
      break;
    case 'submit-login': {
      const input = $('#loginNick');
      doLogin(input ? input.value : '');
      break;
    }
    case 'copy-share':
      copyText($('#shareUrl').value).then((ok) => toast(ok ? '공유 링크를 복사했어요' : '복사하지 못했어요. 직접 선택해 주세요.', ok ? 'ok' : 'error'));
      break;
    case 'submit-report': {
      const checked = document.querySelector('input[name="reason"]:checked');
      const detailEl = document.querySelector('.modal [name="detail"]');
      store.report({
        targetType: el.dataset.targetType,
        targetId: el.dataset.target,
        reason: checked ? checked.value : '기타',
        detail: detailEl ? detailEl.value : '',
      });
      closeModal();
      toast('신고가 접수되었습니다. 검토 후 조치됩니다.', 'ok');
      break;
    }
    case 'me-tab':
      navigate({ view: 'me', tab: el.dataset.tab });
      break;
    case 'read-all':
      store.markAllRead();
      render();
      toast('알림을 모두 읽음 처리했어요');
      break;
    case 'logout':
      store.logout();
      state.editor = null;
      toast('로그아웃했어요');
      navigate({ board: 'best' });
      break;
    case 'reset':
      confirmModal({
        title: '데모 데이터 초기화',
        message: '내가 쓴 고민·답변·북마크·알림·복채와 기기 저장 데이터가 모두 사라지고 처음 상태로 돌아갑니다. 되돌릴 수 없습니다.',
        okLabel: '초기화',
        onOk: () => {
          store.resetAll();
          state.editor = null;
          state.lastViewedPostId = '';
          state.cardFlipped = false;
          toast('데모 데이터를 초기화했어요');
          navigate({ board: 'best' });
        },
      });
      break;
    case 'pick-board': {
      captureEditor();
      state.editor.board = el.dataset.board;
      state.editor.cat = store.categories(el.dataset.board)[0];
      if (el.dataset.board === 'bamboo') state.editor.anonymous = true;
      render();
      break;
    }
    case 'pick-element': {
      captureEditor();
      const id = el.dataset.element;
      state.editor.element = state.editor.element === id || !id ? null : id;
      render();
      break;
    }
    case 'toggle-anon':
      captureEditor();
      state.editor.anonymous = !state.editor.anonymous;
      render();
      toast(state.editor.anonymous ? '익명으로 남습니다. 번호만 표시돼요' : '닉네임으로 남습니다');
      break;
    case 'open-card-picker':
      captureEditor();
      cardPickerModal();
      break;
    case 'pick-card': {
      captureEditor();
      const id = el.dataset.card;
      const list = state.editor.cards;
      if (list.includes(id)) state.editor.cards = list.filter((x) => x !== id);
      else if (list.length < 3) state.editor.cards = list.concat(id);
      else { toast('카드는 최대 3장까지 붙일 수 있어요', 'error'); break; }
      closeModal();
      render();
      cardPickerModal();
      break;
    }
    case 'unpick-card':
      captureEditor();
      state.editor.cards = state.editor.cards.filter((x) => x !== el.dataset.card);
      render();
      break;
    case 'toggle-poll':
      captureEditor();
      state.editor.poll.on = !state.editor.poll.on;
      if (state.editor.poll.on && state.editor.poll.options.length < 2) state.editor.poll.options = ['', ''];
      render();
      break;
    case 'add-poll-opt':
      captureEditor();
      if (state.editor.poll.options.length < 4) state.editor.poll.options.push('');
      render();
      setTimeout(() => {
        const inputs = $$('[data-poll-opt]');
        if (inputs.length) inputs[inputs.length - 1].focus();
      }, 30);
      break;
    case 'del-poll-opt':
      captureEditor();
      if (state.editor.poll.options.length > 2) state.editor.poll.options.splice(Number(el.dataset.index), 1);
      render();
      break;
    case 'remove-tag':
      captureEditor();
      state.editor.tags = state.editor.tags.filter((t) => t !== el.dataset.tag);
      state.focusTag = true;
      render();
      break;
    default:
      break;
  }
}

function closeDrawer() {
  const d = $('#drawer');
  if (d) d.hidden = true;
  document.body.style.overflow = '';
}

function onSubmit(e) {
  const form = e.target;
  const type = form.dataset.form;
  if (!type) return;
  e.preventDefault();

  if (type === 'quick-login' || type === 'login-modal') {
    doLogin(form.querySelector('[name="nick"]').value);
    return;
  }
  if (type === 'editor') { publishPost(); return; }
  if (type === 'comment') { submitComment(form); return; }
  if (type === 'rename') {
    const v = form.querySelector('[name="nick"]').value;
    if (!v.trim()) { toast('닉네임을 입력해 주세요', 'error'); return; }
    store.updateNick(v);
    toast('닉네임을 바꿨어요', 'ok');
    render();
  }
}

function onInput(e) {
  if (e.target.id === 'searchInput') {
    const clear = $('.search-clear');
    if (clear) clear.hidden = !e.target.value.length;
    liveSearch(e.target.value);
    return;
  }
  if (e.target.id === 'tagInput') return;
  if (e.target.id === 'fPollQ') {
    if (state.editor) state.editor.poll.q = e.target.value;
    return;
  }
  if (e.target.matches('[data-poll-opt]') && state.editor) {
    state.editor.poll.options[Number(e.target.dataset.pollOpt)] = e.target.value;
  }
}

const liveSearch = debounce((value) => {
  const q = value.trim();
  if (q === (state.route.q || '')) return;
  if (!q && !state.route.q) return;
  if (q.length === 1) return;
  if (q) store.recordSearch(q);
  navigate({
    board: state.route.view === 'detail' && state.post ? state.post.board : state.route.board,
    q: q || undefined,
    sort: state.route.sort,
    vm: state.route.viewMode === 'card' ? 'card' : undefined,
  }, { replace: true });
}, 420);

function onKeydown(e) {
  if (e.key === 'Escape') {
    if (!$('#modalRoot').innerHTML) closeDrawer();
  }
  if (e.target.id === 'tagInput' && (e.key === 'Enter' || e.key === ',')) {
    e.preventDefault();
    addTag(e.target.value);
  }
  if (e.target.id === 'commentInput' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    const form = e.target.closest('form');
    if (form) form.requestSubmit();
  }
  if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
    e.preventDefault();
    const input = $('#searchInput');
    if (input) input.focus();
  }
}

function onChange(e) {
  if (e.target.id === 'fCat' && state.editor) state.editor.cat = e.target.value;
}

/* ---------------------------------------------------------------- 액션 구현 */

function doLogin(nick) {
  try {
    store.login(nick);
  } catch (err) {
    toast('닉네임을 2~16자로 입력해 주세요', 'error');
    return;
  }
  closeModal();
  const pending = state.pendingAction;
  state.pendingAction = null;
  toast(`${store.user.nick}님, 환영합니다. 오늘도 천천히 읽어드릴게요`, 'ok');
  render();
  if (pending) pending();
}

function familySoon(appId) {
  const map = {
    saju: { icon: '☯️', name: '러브톡 사주 아틀리에', desc: '만세력 원국과 연애운을 챗봇 톡이가 풀어주는 앱이에요.' },
    play: { icon: '🎪', name: '바이럴 놀이터', desc: '심리테스트 11종과 도전장 게임 7종이 있는 놀이터예요.' },
  };
  const app = map[appId] || { icon: '🌌', name: '포춘 패밀리', desc: '' };
  openModal({
    title: `${app.name} 준비 중`,
    icon: app.icon,
    body: `<p class="modal-note">${app.desc}</p>
      <p class="modal-note" style="margin-bottom:0">지금은 이 앱의 임시 배포 주소가 만료되었거나 비공개로 설정되어 있어 바로 열 수 없어요.
      포춘 라운지와 같은 세계관의 앱이고, 소스는 비공개 저장소에 그대로 보관되어 있습니다. 다시 배포되면 이 카드가 <strong>열기 ↗</strong>로 바뀝니다.</p>`,
    foot: '<button class="btn btn-primary" data-action="close-modal">알겠어요</button>',
  });
}

function drawCard() {
  const card = state.card || dailyCard(new Date(), store.user ? store.user.id : 'guest');
  if (!state.cardFlipped) {
    store.flipCard(card.id);
    state.cardFlipped = true;
    render();
    toast(`오늘의 카드는 ${card.icon} ${card.name} — ${card.line}`, 'ok');
    return;
  }
  renderRightRail(state);
  renderMobileWidgets();
  toast(`${card.icon} ${card.name} · ${card.keys.join(' · ')}`, 'ok');
}

function doDailyVote(index) {
  const cur = store.dailyPoll();
  if (cur.voted) { toast('오늘 투표는 이미 참여했어요. 자정에 새 투표가 열립니다'); return; }
  store.voteDailyPoll(index);
  renderRightRail(state);
  renderMobileWidgets();
  toast('투표 완료 · 오늘의 마음을 남겼어요 (+5P)', 'ok');
}

function doReact(kind) {
  if (!state.post) return;
  requireUser(() => {
    const res = store.react(state.post.id, kind);
    if (!res) return;
    const meta = REACTIONS.find((r) => r.id === kind);
    const countEl = $(`#react-${kind}`);
    if (countEl) countEl.textContent = num(res.count);
    $$(`[data-action="react"][data-kind="${kind}"]`).forEach((btn) => {
      btn.classList.toggle('is-on', res.mine.includes(kind));
      btn.setAttribute('aria-pressed', String(res.mine.includes(kind)));
    });
    state.post.reactions[kind] = res.count;
    state.post.reactionTotal = res.total;
    toast(res.on ? `${meta.emoji} ${meta.label}을 남겼어요 (+2P)` : `${meta.label}을 취소했어요`);
    renderRightRail(state);
  });
}

function doVote(dir) {
  if (!state.post) return;
  requireUser(() => {
    const res = store.votePost(state.post.id, dir);
    if (!res) return;
    state.post.likes = res.likes;
    state.post.myVote = res.myVote;
    const up = $('[data-action="vote-up"]');
    if (up) {
      up.classList.toggle('is-on', res.myVote === 1);
      up.setAttribute('aria-pressed', String(res.myVote === 1));
      const c = $('#likeCount');
      if (c) c.textContent = num(res.likes);
    }
    toast(res.myVote === 1 ? '👍 추천했어요 (+2P)' : '추천을 취소했어요');
  });
}

function doBookmark(postId) {
  if (!postId) return;
  requireUser(() => {
    const on = store.toggleBookmark(postId);
    if (state.route.view === 'detail' && state.post) {
      state.post.isBookmarked = on;
      const btn = $('#bookmarkBtn');
      if (btn) {
        btn.classList.toggle('is-bookmarked', on);
        btn.setAttribute('aria-pressed', String(on));
        btn.innerHTML = on ? '🔖 저장됨' : '🔖 저장';
      }
    }
    toast(on ? '🔖 북마크에 저장했어요 (+1P)' : '북마크를 해제했어요');
    if (state.route.view === 'me') render();
    renderLeftRail(state);
    renderRightRail(state);
  });
}

function doPollVote(optionId) {
  if (!state.post) return;
  if (state.post.poll.myVote) { toast('이미 참여한 투표예요'); return; }
  requireUser(() => {
    const res = store.votePoll(state.post.id, optionId);
    if (!res) return;
    state.post.poll.total = res.total;
    state.post.poll.myVote = true;
    state.post.poll.myPick = [optionId];
    state.post.poll.options = res.options;
    const pollEl = $('#poll');
    if (pollEl) pollEl.outerHTML = pollHtml();
    toast('투표 완료! 결과가 반영됐어요 (+5P)', 'ok');
  });
}

function pollHtml() {
  const p = state.post.poll;
  return `<section class="poll" id="poll" aria-label="고민 투표">
    <div class="poll-head"><span class="poll-kicker">📊 고민 투표</span><span class="poll-sub">${num(p.total)}명 참여 · 익명 1회</span></div>
    <h3>${escapeHtml(p.q)}</h3>
    <div class="poll-options">
      ${p.options.map((o) => `
        <button class="poll-opt ${o.picked ? 'is-picked' : ''}" data-action="poll-vote" data-option="${o.id}" aria-pressed="true">
          <span class="po-bar" style="width:${o.pct}%"></span>
          <span class="po-label"><span class="po-check">✓</span>${escapeHtml(o.text)}</span>
          <span class="po-pct">${o.pct}%</span><span class="po-count">${num(o.votes)}표</span>
        </button>`).join('')}
    </div>
    <div class="poll-foot"><span>투표 완료 · 결과가 반영됐어요</span></div>
  </section>`;
}

function doAdopt(commentId) {
  if (!state.post) return;
  const target = state.post.comments.map((c) => [c, ...c.replies]).flat().find((c) => c.id === commentId);
  confirmModal({
    title: '이 답변을 채택할까요?',
    message: `${target ? `<strong>${escapeHtml(target.authorLabel)}</strong>님의 답변을` : '이 답변을'} 질문자 채택으로 고정합니다. 채택은 글당 하나이며, 바꿀 수 있지만 새로 채택하면 이전 채택은 풀립니다.`,
    okLabel: '채택하기',
    onOk: () => {
      try {
        state.post = store.adoptAnswer(state.post.id, commentId);
      } catch (err) {
        toast(err.message === 'NOT_OWNER' ? '채택은 질문자만 할 수 있어요' : '채택하지 못했어요', 'error');
        return;
      }
      render();
      toast('✅ 답변을 채택했어요. 글 상단에 고정됩니다', 'ok');
      renderTopbar(state);
      renderTabbar(state);
    },
  });
}

function doCommentLike(commentId) {
  if (!state.post) return;
  requireUser(() => {
    const res = store.voteComment(commentId);
    if (!res) return;
    $$(`[data-action="cm-like"][data-comment="${commentId}"]`).forEach((btn) => {
      btn.classList.toggle('is-on', !!res.myVote);
      const span = btn.querySelector('span');
      if (span) span.textContent = res.likes;
    });
    state.post = store.getPost(state.post.id, { countView: false });
  });
}

function addTag(raw) {
  if (!state.editor) return;
  captureEditor();
  const parts = String(raw).split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean);
  parts.forEach((t) => {
    if (state.editor.tags.length < 6 && !state.editor.tags.includes(t.slice(0, 14))) {
      state.editor.tags.push(t.slice(0, 14));
    }
  });
  state.focusTag = true;
  render();
}

function publishPost() {
  captureEditor();
  const ed = state.editor;
  if (!ed.title.trim() || ed.title.trim().length < 2) {
    toast('제목을 2자 이상 적어주세요', 'error');
    $('#fTitle').focus();
    return;
  }
  if (!ed.body.trim() || ed.body.trim().length < 10) {
    toast('고민을 10자 이상 적어주세요', 'error');
    $('#fBody').focus();
    return;
  }
  const poll = ed.poll.on ? { q: ed.poll.q, options: ed.poll.options.filter((o) => o.trim()) } : null;
  if (poll && poll.options.length < 2) {
    toast('투표 항목을 2개 이상 적어주세요', 'error');
    return;
  }
  let post;
  try {
    post = store.createPost({
      board: ed.board,
      cat: ed.cat,
      title: ed.title,
      body: ed.body,
      tags: ed.tags,
      anonymous: !!ed.anonymous,
      element: ed.element,
      cards: ed.cards,
      poll,
    });
  } catch (err) {
    if (err.message === 'LOGIN_REQUIRED') loginModal();
    else toast('글을 등록하지 못했어요', 'error');
    return;
  }
  state.editor = null;
  toast(post.anonymous ? '고민을 익명으로 남겼어요 (+100P)' : '고민을 남겼어요 (+100P)', 'ok');
  navigate({ post: post.id });
  scheduleAnswer(post.id);
}

function submitComment(form) {
  if (!state.post) return;
  const body = form.querySelector('[name="body"]').value;
  if (!body.trim()) { toast('답변 내용을 적어주세요', 'error'); return; }
  requireUser(() => {
    try {
      store.addComment({
        postId: state.post.id,
        parentId: state.replyTo ? state.replyTo.commentId : null,
        body,
      });
    } catch (err) {
      toast('답변을 등록하지 못했어요', 'error');
      return;
    }
    state.replyTo = null;
    state.post = store.getPost(state.post.id, { countView: false });
    render();
    toast('답변을 남겼어요 (+20P)', 'ok');
    setTimeout(() => {
      const box = $('#comments');
      if (box) box.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 60);
  });
}

function scheduleAnswer(postId) {
  setTimeout(() => {
    const cm = store.simulateAnswer(postId);
    if (!cm) return;
    renderTopbar(state);
    renderTabbar(state);
    toast('💬 라운지에서 새 답변이 도착했어요. 알림을 확인해보세요');
    if (state.route.view === 'detail' && state.route.postId === postId) {
      state.post = store.getPost(postId, { countView: false });
      render();
    }
  }, 7000);
}

/* ---------------------------------------------------------------- 시작 */

boot().catch((err) => {
  console.error(err);
  const main = $('#main');
  if (main) {
    main.innerHTML = `<div class="empty"><span class="em-ico">⚠️</span><strong>앱을 불러오지 못했습니다</strong><p>${escapeHtml(err.message)}</p><button class="btn btn-primary" onclick="location.reload()">새로고침</button></div>`;
  }
});
