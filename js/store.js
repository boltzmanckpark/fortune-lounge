/**
 * store.js — 포춘 라운지 데이터 계층
 *
 * ┌──────────────────────────────────────────────────────────────┐
 * │  UI  →  LoungeStore (규칙·랭킹·복채)  →  DB 어댑터            │
 * └──────────────────────────────────────────────────────────────┘
 *
 * DB 어댑터가 구현해야 하는 것은 네 가지뿐이다.
 *   read(key) / write(key, v) / remove(key) / keys()
 *
 * · LocalDB    : localStorage (기본)
 * · MemoryDB   : localStorage를 못 쓰는 환경 폴백
 * · SupabaseDB : 같은 인터페이스로 교체하는 골격 (UI는 그대로)
 *
 * 상태는 5개 컬렉션: posts / comments / user / activity / system
 */

import { BOARDS, CATEGORIES, SEED_POSTS, SEED_NOTIFS, KEYWORD_SEED, DAILY_POLL } from './seed.js';
import { ELEMENTS, TAROT, dateKey, hash } from './fortune.js';

const NS = 'fortune-lounge.v1';
const COLLECTIONS = ['posts', 'comments', 'user', 'activity', 'system'];

export const REACTIONS = [
  { id: 'hug', label: '토닥', emoji: '🫂', points: 2 },
  { id: 'luck', label: '행운', emoji: '🍀', points: 2 },
  { id: 'cheer', label: '응원', emoji: '💘', points: 2 },
  { id: 'chill', label: '소름', emoji: '👀', points: 2 },
];

/* ---------------------------------------------------------------- DB 어댑터 */

export class LocalDB {
  constructor(namespace = NS) {
    this.ns = namespace;
    this.memory = null;
    try {
      const probe = `${namespace}.__probe`;
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
    } catch (e) {
      this.memory = new Map();
    }
  }
  key(name) { return `${this.ns}.${name}`; }
  read(name) {
    if (this.memory) return this.memory.has(name) ? JSON.parse(this.memory.get(name)) : null;
    const raw = localStorage.getItem(this.key(name));
    if (raw == null) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  write(name, value) {
    const raw = JSON.stringify(value);
    if (this.memory) { this.memory.set(name, raw); return; }
    try { localStorage.setItem(this.key(name), raw); } catch (e) { /* 용량 초과 무시 */ }
  }
  remove(name) {
    if (this.memory) { this.memory.delete(name); return; }
    localStorage.removeItem(this.key(name));
  }
  keys() { return COLLECTIONS.slice(); }
}

/**
 * 실제 DB(Supabase 등)로 교체할 때의 골격.
 *   const db = new SupabaseDB(client); await db.init();
 *   const store = createStore(db);  // read/write/remove만 같으면 나머지는 그대로
 */
export class SupabaseDB {
  constructor(client = null) { this.client = client; this.cache = new Map(); }
  async init() {
    if (!this.client) throw new Error('Supabase 클라이언트가 없습니다.');
    for (const name of COLLECTIONS) {
      const { data } = await this.client.from('lounge_collections').select('value').eq('id', name).maybeSingle();
      if (data) this.cache.set(name, data.value);
    }
  }
  read(name) { return this.cache.has(name) ? structuredClone(this.cache.get(name)) : null; }
  write(name, value) {
    this.cache.set(name, structuredClone(value));
    if (!this.client) return;
    this.client.from('lounge_collections').upsert({ id: name, value }).then(() => {}, () => {});
  }
  remove(name) {
    this.cache.delete(name);
    if (!this.client) return;
    this.client.from('lounge_collections').delete().eq('id', name).then(() => {}, () => {});
  }
  keys() { return COLLECTIONS.slice(); }
}

export class MemoryDB {
  constructor() { this.map = new Map(); }
  read(name) { return this.map.has(name) ? structuredClone(this.map.get(name)) : null; }
  write(name, value) { this.map.set(name, structuredClone(value)); }
  remove(name) { this.map.delete(name); }
  keys() { return COLLECTIONS.slice(); }
}

/* ---------------------------------------------------------------- 유틸 */

const HOUR = 3600000;
const DAY = 86400000;

const LEVELS = [
  { lv: 1, name: '새벽별', need: 0 },
  { lv: 2, name: '달빛', need: 300 },
  { lv: 3, name: '수정구', need: 700 },
  { lv: 4, name: '타로마스터', need: 1200 },
  { lv: 5, name: '포춘마스터', need: 2000 },
  { lv: 6, name: '라운지 전설', need: 3200 },
];

const ANON_ADJ = ['달빛', '새벽', '별빛', '안개', '노을', '이슬', '바람', '고요'];

function uid(prefix) {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
function pad2(n) { return String(n).padStart(2, '0'); }
function minutesAgo(now, h) { return new Date(now - h * HOUR).toISOString(); }

function emptyActivity() {
  return {
    votes: { posts: {}, comments: {} },
    polls: {},
    daily: {},
    reactions: {},
    bookmarks: [],
    notifications: [],
    reports: [],
    searches: {},
    card: null,
    anonMap: {},
  };
}

/* ---------------------------------------------------------------- Store */

export class LoungeStore {
  constructor(db) {
    this.db = db;
    this.posts = [];
    this.comments = [];
    this.user = null;
    this.activity = emptyActivity();
    this.system = { version: 1, postSeq: 1000, commentSeq: 5000, anonSeq: 60, seededAt: null, dailyPoll: null };
    this._best = null;
  }

  init() {
    if (this.db.init) return Promise.resolve(this.db.init()).then(() => this._hydrate());
    this._hydrate();
    return Promise.resolve(this);
  }

  _hydrate() {
    const now = Date.now();
    const posts = this.db.read('posts');
    if (!Array.isArray(posts) || !posts.length) { this._seed(now); return this; }
    this.posts = posts;
    this.comments = this.db.read('comments') || [];
    this.user = this.db.read('user') || null;
    this.activity = Object.assign(emptyActivity(), this.db.read('activity') || {});
    this.system = Object.assign({ version: 1, postSeq: 1000, commentSeq: 5000, anonSeq: 60 }, this.db.read('system') || {});
    this._best = null;
    return this;
  }

  _seed(now) {
    const posts = [];
    const comments = [];
    let cSeq = 5000;

    SEED_POSTS.forEach((s, idx) => {
      const id = `p${idx + 1}`;
      const anonymous = !!s.anon;
      const anonNo = anonymous ? ((idx * 7) % 89) + 11 : 0;
      const post = {
        id,
        board: s.b,
        cat: s.cat,
        title: s.t,
        body: s.body,
        tags: s.tags || [],
        author: anonymous ? '' : (s.a || '지나가는별'),
        anonymous,
        anonNo,
        element: s.el || null,
        cards: (s.cards || []).slice(0, 3),
        createdAt: minutesAgo(now, s.h || 1),
        views: s.v || 0,
        likes: s.l || 0,
        dislikes: 0,
        reactions: {
          hug: s.re ? s.re[0] : 0,
          luck: s.re ? s.re[1] : 0,
          cheer: s.re ? s.re[2] : 0,
          chill: s.re ? s.re[3] : 0,
        },
        adoptedId: null,
        owner: null,
        poll: s.poll ? {
          q: s.poll.q,
          options: s.poll.opts.map((text, i) => ({ id: `o${i + 1}`, text, votes: s.poll.votes[i] || 0 })),
        } : null,
      };
      posts.push(post);

      (s.cm || []).forEach((cm, ci) => {
        const cid = `c${cSeq++}`;
        const cmAnonNo = anonymous ? (cm.writer || ci === s.adopt ? anonNo : ((hash(id + cm.a + ci) % 89) + 11)) : 0;
        comments.push({
          id: cid,
          postId: id,
          parentId: null,
          author: anonymous ? '' : cm.a,
          anonymous,
          anonNo: cmAnonNo,
          body: cm.t,
          createdAt: minutesAgo(now, cm.h),
          likes: cm.l || 0,
          owner: null,
          adopted: s.adopt === ci,
        });
        if (s.adopt === ci) post.adoptedId = cid;
        (cm.r || []).forEach((rp) => {
          comments.push({
            id: `c${cSeq++}`,
            postId: id,
            parentId: cid,
            author: anonymous ? '' : rp.a,
            anonymous,
            anonNo: anonymous ? ((hash(id + rp.a + ci) % 89) + 11) : 0,
            body: rp.t,
            createdAt: minutesAgo(now, rp.h),
            likes: rp.l || 0,
            owner: null,
          });
        });
      });
    });

    this.posts = posts;
    this.comments = comments;
    this.user = null;
    this.activity = emptyActivity();
    this.activity.notifications = SEED_NOTIFS.map((n, i) => ({
      id: `n${i + 1}`,
      kind: n.kind,
      icon: n.icon,
      title: n.title,
      body: n.body,
      postId: posts[n.postRef] ? posts[n.postRef].id : null,
      createdAt: minutesAgo(now, n.h),
      read: !!n.read,
    }));
    this.system = {
      version: 1,
      postSeq: 1000,
      commentSeq: cSeq,
      anonSeq: 60,
      seededAt: new Date(now).toISOString(),
      dailyPoll: null,
    };
    this._persistAll();
  }

  _persistAll() {
    this.db.write('posts', this.posts);
    this.db.write('comments', this.comments);
    this.db.write('user', this.user);
    this.db.write('activity', this.activity);
    this.db.write('system', this.system);
  }

  _savePosts() { this.db.write('posts', this.posts); this._best = null; }
  _saveComments() { this.db.write('comments', this.comments); this._best = null; }
  _saveActivity() { this.db.write('activity', this.activity); }
  _saveUser() { this.db.write('user', this.user); }
  _saveSystem() { this.db.write('system', this.system); }

  resetAll() {
    this.db.keys().forEach((k) => this.db.remove(k));
    this._best = null;
    this._seed(Date.now());
    return this;
  }

  /* -------------------------------------------------- 정적 정보 */
  boards() {
    return BOARDS.map((b) => {
      const n = b.id === 'best'
        ? this._bestIds(24).length
        : this.posts.filter((p) => p.board === b.id).length;
      return { ...b, count: n };
    });
  }
  board(id) { return BOARDS.find((b) => b.id === id) || BOARDS[0]; }
  categories(board) { return CATEGORIES[board] || CATEGORIES.love; }
  elements() { return ELEMENTS; }
  tarotDeck() { return TAROT; }
  levelInfo(points = this.user ? this.user.points : 0) {
    let cur = LEVELS[0];
    let next = null;
    LEVELS.forEach((l) => { if (points >= l.need) { cur = l; next = LEVELS[l.lv] || null; } });
    const base = cur.need;
    const goal = next ? next.need : base + 1;
    const pct = next ? Math.min(100, Math.round(((points - base) / (goal - base)) * 100)) : 100;
    return { ...cur, next, pct, remain: next ? Math.max(0, next.need - points) : 0 };
  }

  /* -------------------------------------------------- 표시 이름 */
  anonLabel(no) { return `익명 ${pad2(no || 1)}`; }
  displayAuthor(entity) {
    if (!entity) return '?';
    if (entity.anonymous) return this.anonLabel(entity.anonNo);
    return entity.author || '지나가는별';
  }
  /** 댓글이 원글 작성자의 것인지 (익명 글은 익명 번호로, 실명 글은 소유자로 판별) */
  isWriter(comment, post) {
    if (!comment || !post) return false;
    if (comment.owner && post.owner) return comment.owner === post.owner;
    if (post.anonymous) return !!comment.anonNo && comment.anonNo === post.anonNo;
    return !comment.anonymous && comment.author === post.author;
  }

  /* -------------------------------------------------- 랭킹 */
  commentCount(postId) { return this.comments.filter((c) => c.postId === postId).length; }
  reactionTotal(post) {
    const r = post.reactions || {};
    return (r.hug || 0) + (r.luck || 0) + (r.cheer || 0) + (r.chill || 0);
  }
  score(post) {
    const ageH = Math.max(0, (Date.now() - new Date(post.createdAt).getTime()) / HOUR);
    const raw = post.likes * 3 + this.commentCount(post.id) * 6 + this.reactionTotal(post) * 2 + post.views * 0.05;
    const decay = 1 / (1 + ageH / 60);
    return raw * (0.55 + 0.45 * decay);
  }
  _bestIds(limit = 24) {
    if (this._best && this._best.length >= limit) return this._best.slice(0, limit);
    const ranked = this.posts
      .filter((p) => (Date.now() - new Date(p.createdAt).getTime()) < 7 * DAY)
      .map((p) => ({ id: p.id, s: this.score(p) }))
      .sort((a, b) => b.s - a.s);
    this._best = ranked.map((r) => r.id);
    return this._best.slice(0, limit);
  }
  bestRank(postId) { const i = this._bestIds(12).indexOf(postId); return i >= 0 ? i + 1 : 0; }

  /* -------------------------------------------------- 목록 */
  listPosts({ board = 'best', sort = 'latest', q = '', page = 1, pageSize = 15, cat = '', tag = '', element = '', card = '' } = {}) {
    const needle = q.trim().toLowerCase();
    let pool = this.posts.slice();
    if (board === 'best' && !needle) {
      const ids = new Set(this._bestIds(24));
      pool = pool.filter((p) => ids.has(p.id));
    } else if (board && board !== 'all' && board !== 'best') {
      pool = pool.filter((p) => p.board === board);
    }
    if (cat) pool = pool.filter((p) => p.cat === cat);
    if (tag) pool = pool.filter((p) => p.tags.includes(tag));
    if (element) pool = pool.filter((p) => p.element === element);
    if (card) pool = pool.filter((p) => p.cards.includes(card));
    if (needle) {
      const tokens = needle.split(/\s+/).filter(Boolean);
      pool = pool.filter((p) => {
        const cardNames = p.cards.map((id) => {
          const c = TAROT.find((t) => t.id === id);
          return c ? `${c.name} ${c.keys.join(' ')}` : '';
        }).join(' ');
        const hay = `${p.title} ${p.body} ${this.displayAuthor(p)} ${p.tags.join(' ')} ${p.cat} ${p.element || ''} ${cardNames}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      });
    }
    const cmp = {
      latest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
      hug: (a, b) => this.reactionTotal(b) - this.reactionTotal(a) || b.likes - a.likes,
      likes: (a, b) => b.likes - a.likes || new Date(b.createdAt) - new Date(a.createdAt),
      comments: (a, b) => this.commentCount(b.id) - this.commentCount(a.id) || b.likes - a.likes,
      views: (a, b) => b.views - a.views || new Date(b.createdAt) - new Date(a.createdAt),
    }[sort] || ((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    pool.sort(cmp);

    const total = pool.length;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(Math.max(1, page), pages);
    const items = pool.slice((safePage - 1) * pageSize, safePage * pageSize);
    return {
      items: items.map((p, i) => this._decorate(p, (safePage - 1) * pageSize + i + 1)),
      total, page: safePage, pages, board, sort, q, cat, tag, element, card,
    };
  }

  _decorate(post, rank) {
    const cc = this.commentCount(post.id);
    const myReactions = this.activity.reactions[post.id] || [];
    return {
      ...post,
      authorLabel: this.displayAuthor(post),
      commentCount: cc,
      rank: rank || 0,
      bestRank: this.bestRank(post.id),
      isNew: Date.now() - new Date(post.createdAt).getTime() < 6 * HOUR,
      pollTotal: post.poll ? post.poll.options.reduce((s, o) => s + o.votes, 0) : 0,
      reactionTotal: this.reactionTotal(post),
      myReactions,
      myVote: this.activity.votes.posts[post.id] || 0,
      isBookmarked: this.activity.bookmarks.includes(post.id),
      excerpt: post.body.replace(/\s+/g, ' ').slice(0, 150),
      cardInfo: post.cards.map((id) => TAROT.find((c) => c.id === id)).filter(Boolean),
      elementInfo: ELEMENTS.find((e) => e.id === post.element) || null,
    };
  }

  /* -------------------------------------------------- 상세 */
  getPost(id, { countView = true } = {}) {
    const post = this.posts.find((p) => p.id === id);
    if (!post) return null;
    if (countView) { post.views += 1; this._savePosts(); }
    const decorated = this._decorate(post, 0);
    const all = this.comments.filter((c) => c.postId === id);
    const tops = all.filter((c) => !c.parentId)
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    const decorateComment = (c) => ({
      ...c,
      authorLabel: this.displayAuthor(c),
      likeCount: c.likes,
      myVote: this.activity.votes.comments[c.id] || 0,
      isWriter: this.isWriter(c, post),
      isMine: !!c.owner && !!this.user && c.owner === this.user.id,
    });
    const tree = tops.map((c) => ({
      ...decorateComment(c),
      replies: all
        .filter((r) => r.parentId === c.id)
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
        .map(decorateComment),
    }));
    const eligible = tree.filter((c) => !c.adopted && c.likes >= 8).sort((a, b) => b.likes - a.likes);
    const best = eligible[0] || null;
    const adopted = all.find((c) => c.id === post.adoptedId) || null;
    const myPollPick = this.activity.polls[id] || [];
    const total = post.poll ? post.poll.options.reduce((s, o) => s + o.votes, 0) : 0;
    return {
      ...decorated,
      comments: tree,
      adoptedComment: adopted ? decorateComment(adopted) : null,
      bestCommentId: best ? best.id : null,
      bestComment: best,
      poll: post.poll ? {
        ...post.poll,
        total,
        myPick: myPollPick,
        myVote: myPollPick.length > 0,
        options: post.poll.options.map((o) => ({
          ...o,
          pct: Math.round((o.votes / Math.max(1, total)) * 100),
          picked: myPollPick.includes(o.id),
        })),
      } : null,
      isMine: !!post.owner && !!this.user && post.owner === this.user.id,
      canAdopt: !!post.owner && !!this.user && post.owner === this.user.id,
      prevNext: this._neighbors(post),
    };
  }

  _neighbors(post) {
    const same = this.posts
      .filter((p) => p.board === post.board)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const i = same.findIndex((p) => p.id === post.id);
    return {
      prev: same[i - 1] ? { id: same[i - 1].id, title: same[i - 1].title } : null,
      next: same[i + 1] ? { id: same[i + 1].id, title: same[i + 1].title } : null,
    };
  }

  /* -------------------------------------------------- 글쓰기 */
  createPost({ board, cat, title, body, tags = [], anonymous = false, element = null, cards = [], poll = null }) {
    if (!this.user) throw new Error('LOGIN_REQUIRED');
    const id = `p${this.system.postSeq++}`;
    this._saveSystem();
    const post = {
      id,
      board,
      cat: cat || this.categories(board)[0],
      title: title.trim(),
      body: body.trim(),
      tags: tags.slice(0, 6),
      author: anonymous ? '' : this.user.nick,
      anonymous: !!anonymous,
      anonNo: anonymous ? this.system.anonSeq++ : 0,
      element: element || null,
      cards: (cards || []).slice(0, 3),
      createdAt: new Date().toISOString(),
      views: 1,
      likes: 0,
      dislikes: 0,
      reactions: { hug: 0, luck: 0, cheer: 0, chill: 0 },
      adoptedId: null,
      owner: this.user.id,
      poll: poll && poll.options.filter((o) => o.trim()).length >= 2 ? {
        q: (poll.q || '고민 투표').trim(),
        options: poll.options.filter((o) => o.trim()).map((text, i) => ({ id: `o${i + 1}`, text: text.trim(), votes: 0 })),
      } : null,
    };
    this.posts.unshift(post);
    this._savePosts();
    this.addPoints(100, '고민 올리기');
    this.pushNotification({
      kind: 'system', icon: '✏️', title: '고민이 등록되었습니다',
      body: `“${post.title}” · 복채 100P 적립`,
    });
    return this.getPost(id, { countView: false });
  }

  addComment({ postId, parentId = null, body, anonymous = null }) {
    if (!this.user) throw new Error('LOGIN_REQUIRED');
    const post = this.posts.find((p) => p.id === postId);
    if (!post) throw new Error('POST_NOT_FOUND');
    if (!body.trim()) throw new Error('EMPTY');
    const isAnon = anonymous === null ? post.anonymous : !!anonymous;
    let anonNo = 0;
    if (isAnon) {
      // 질문자 본인은 원글의 익명 번호를 그대로 쓴다. 다른 사람은 글마다 새 번호.
      if (post.anonymous && post.owner === this.user.id) anonNo = post.anonNo;
      else anonNo = this._anonNoFor(postId);
    }
    const comment = {
      id: `c${this.system.commentSeq++}`,
      postId,
      parentId,
      author: isAnon ? '' : this.user.nick,
      anonymous: isAnon,
      anonNo,
      body: body.trim(),
      createdAt: new Date().toISOString(),
      likes: 0,
      owner: this.user.id,
      adopted: false,
    };
    this.comments.push(comment);
    this._saveComments();
    this._saveSystem();
    this.addPoints(20, '답변');
    return comment;
  }

  _anonNoFor(postId) {
    const map = this.activity.anonMap || (this.activity.anonMap = {});
    if (!map[postId]) {
      map[postId] = this.system.anonSeq++;
      this._saveSystem();
      this._saveActivity();
    }
    return map[postId];
  }

  /* -------------------------------------------------- 반응 */
  react(postId, kind) {
    const post = this.posts.find((p) => p.id === postId);
    if (!post || !REACTIONS.some((r) => r.id === kind)) return null;
    const mine = this.activity.reactions[postId] || [];
    const on = !mine.includes(kind);
    post.reactions = post.reactions || { hug: 0, luck: 0, cheer: 0, chill: 0 };
    post.reactions[kind] = Math.max(0, (post.reactions[kind] || 0) + (on ? 1 : -1));
    this.activity.reactions[postId] = on ? mine.concat(kind) : mine.filter((k) => k !== kind);
    this._savePosts();
    this._saveActivity();
    if (on) this.addPoints(1, '공감');
    return {
      kind, on,
      count: post.reactions[kind],
      total: this.reactionTotal(post),
      mine: this.activity.reactions[postId],
    };
  }

  votePost(postId, dir) {
    const post = this.posts.find((p) => p.id === postId);
    if (!post) return null;
    const prev = this.activity.votes.posts[postId] || 0;
    if (prev === dir) {
      this.activity.votes.posts[postId] = 0;
      if (dir === 1) post.likes -= 1; else post.dislikes -= 1;
    } else {
      if (prev === 1) post.likes -= 1;
      if (prev === -1) post.dislikes -= 1;
      if (dir === 1) post.likes += 1; else post.dislikes += 1;
      this.activity.votes.posts[postId] = dir;
      if (dir === 1) this.addPoints(2, '추천');
    }
    this._savePosts();
    this._saveActivity();
    return { likes: post.likes, dislikes: post.dislikes, myVote: this.activity.votes.posts[postId] || 0 };
  }

  voteComment(commentId) {
    const cm = this.comments.find((c) => c.id === commentId);
    if (!cm) return null;
    const on = (this.activity.votes.comments[commentId] || 0) === 1;
    this.activity.votes.comments[commentId] = on ? 0 : 1;
    cm.likes += on ? -1 : 1;
    this._saveComments();
    this._saveActivity();
    return { likes: cm.likes, myVote: on ? 0 : 1 };
  }

  votePoll(postId, optionId) {
    const post = this.posts.find((p) => p.id === postId);
    if (!post || !post.poll) return null;
    const picked = this.activity.polls[postId] || [];
    if (picked.includes(optionId)) return null;
    const opt = post.poll.options.find((o) => o.id === optionId);
    if (!opt) return null;
    opt.votes += 1;
    this.activity.polls[postId] = picked.concat(optionId);
    this._savePosts();
    this._saveActivity();
    this.addPoints(5, '투표');
    const total = post.poll.options.reduce((s, o) => s + o.votes, 0);
    return {
      total,
      options: post.poll.options.map((o) => ({
        ...o,
        pct: Math.round((o.votes / Math.max(1, total)) * 100),
        picked: optionId === o.id,
      })),
    };
  }

  /** 오늘의 라운지 투표 — 날짜가 바뀌면 새로 시작한다. */
  dailyPoll(today = dateKey()) {
    if (!this.system.dailyPoll || this.system.dailyPoll.key !== today) {
      this.system.dailyPoll = { key: today, opts: DAILY_POLL.opts.slice(), votes: DAILY_POLL.votes.slice(), mine: null };
      this._saveSystem();
    }
    const d = this.system.dailyPoll;
    const total = d.votes.reduce((s, n) => s + n, 0);
    return {
      key: d.key,
      q: DAILY_POLL.q,
      options: d.opts.map((text, i) => ({
        i, text, votes: d.votes[i], pct: Math.round((d.votes[i] / Math.max(1, total)) * 100),
      })),
      total,
      mine: d.mine,
      voted: d.mine !== null,
    };
  }

  voteDailyPoll(index) {
    const today = dateKey();
    const d = this.dailyPoll(today);
    if (d.voted) return this.dailyPoll(today);
    const sys = this.system.dailyPoll;
    if (!sys.votes[index] && sys.votes[index] !== 0) return this.dailyPoll(today);
    sys.votes[index] += 1;
    sys.mine = index;
    this._saveSystem();
    if (this.user) this.addPoints(5, '오늘의 투표');
    return this.dailyPoll(today);
  }

  /** 질문자가 답변 하나를 채택한다. 채택은 글당 1개, 작성자만 가능. */
  adoptAnswer(postId, commentId) {
    if (!this.user) throw new Error('LOGIN_REQUIRED');
    const post = this.posts.find((p) => p.id === postId);
    if (!post) throw new Error('POST_NOT_FOUND');
    if (post.owner !== this.user.id) throw new Error('NOT_OWNER');
    const cm = this.comments.find((c) => c.id === commentId && c.postId === postId);
    if (!cm) throw new Error('COMMENT_NOT_FOUND');
    this.comments.filter((c) => c.postId === postId).forEach((c) => { c.adopted = c.id === commentId; });
    post.adoptedId = commentId;
    this._saveComments();
    this._savePosts();
    this.addPoints(30, '답변 채택');
    this.pushNotification({
      kind: 'adopt', icon: '✅', title: '답변을 채택했습니다',
      body: '채택한 답변이 글 상단에 고정됩니다. +30P',
      postId,
    });
    return this.getPost(postId, { countView: false });
  }

  toggleBookmark(postId) {
    const i = this.activity.bookmarks.indexOf(postId);
    if (i >= 0) this.activity.bookmarks.splice(i, 1);
    else { this.activity.bookmarks.push(postId); this.addPoints(1, '북마크'); }
    this._saveActivity();
    return i < 0;
  }

  report({ targetType, targetId, reason, detail = '' }) {
    this.activity.reports.unshift({
      id: uid('r'), targetType, targetId, reason, detail,
      createdAt: new Date().toISOString(),
    });
    this._saveActivity();
    return true;
  }

  /* -------------------------------------------------- 사용자 */
  login(nick) {
    const clean = nick.trim();
    if (!clean) throw new Error('EMPTY_NICK');
    this.user = {
      id: uid('u'),
      nick: clean.slice(0, 16),
      points: 0,
      joinedAt: new Date().toISOString(),
      anonNo: null,
    };
    this._saveUser();
    this.pushNotification({
      kind: 'system', icon: '🌙', title: `${this.user.nick}님, 라운지에 오신 걸 환영합니다`,
      body: '고민 100P · 답변 20P · 공감 2P · 투표 5P가 복채로 쌓입니다.',
    });
    return this.user;
  }
  logout() { this.user = null; this._saveUser(); }
  updateNick(nick) {
    if (!this.user) return;
    const clean = nick.trim().slice(0, 16);
    if (!clean) return;
    this.posts.forEach((p) => { if (p.owner === this.user.id && !p.anonymous) p.author = clean; });
    this.comments.forEach((c) => { if (c.owner === this.user.id && !c.anonymous) c.author = clean; });
    this.user.nick = clean;
    this._saveUser(); this._savePosts(); this._saveComments();
  }
  addPoints(n, reason = '') {
    if (!this.user) return;
    const before = this.levelInfo(this.user.points);
    this.user.points += n;
    this.user.lastPoint = { n, reason, at: new Date().toISOString() };
    const after = this.levelInfo(this.user.points);
    if (after.lv > before.lv) {
      this.pushNotification({
        kind: 'level', icon: '🏅',
        title: `레벨 ${after.lv} “${after.name}” 달성!`,
        body: `누적 복채 ${this.user.points}P · 다음 레벨까지 ${after.remain}P`,
      });
    }
    this._saveUser();
  }

  /* -------------------------------------------------- 활동 */
  myPosts() {
    if (!this.user) return [];
    return this.posts.filter((p) => p.owner === this.user.id)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((p) => this._decorate(p, 0));
  }
  myComments() {
    if (!this.user) return [];
    return this.comments.filter((c) => c.owner === this.user.id)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((c) => {
        const p = this.posts.find((x) => x.id === c.postId);
        return {
          ...c,
          postTitle: p ? p.title : '(삭제된 글)',
          postBoard: p ? p.board : null,
          adoptedHere: p ? p.adoptedId === c.id : false,
          authorLabel: this.displayAuthor(c),
        };
      });
  }
  bookmarkedPosts() {
    return this.activity.bookmarks
      .map((id) => this.posts.find((p) => p.id === id))
      .filter(Boolean)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((p) => this._decorate(p, 0));
  }

  /* -------------------------------------------------- 알림 */
  notifications() {
    return this.activity.notifications.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }
  unreadCount() { return this.activity.notifications.filter((n) => !n.read).length; }
  markAllRead() {
    this.activity.notifications.forEach((n) => { n.read = true; });
    this._saveActivity();
  }
  pushNotification({ kind = 'system', icon = '🔔', title, body = '', postId = null }) {
    this.activity.notifications.unshift({
      id: uid('n'), kind, icon, title, body, postId,
      createdAt: new Date().toISOString(), read: false,
    });
    this._saveActivity();
    return this.activity.notifications[0];
  }

  /**
   * 데모용 '답변 도착' 시뮬레이션.
   * 실제 서비스라면 서버 푸시가 될 자리. 내가 쓴 글에만, 글당 한 번,
   * 라운지의 다른 사람이 답변을 남기고 알림 센터에 쌓인다.
   */
  simulateAnswer(postId) {
    const post = this.posts.find((p) => p.id === postId);
    if (!post || !post.owner || post.simulated) return null;
    const pool = [
      ['달빛산책', '이 글 읽으면서 제 일처럼 마음이 쓰였어요. 결론을 서두르지 않아도 된다고 생각해요.'],
      ['별을세는밤', '저도 비슷한 시기를 지나왔어요. 시간이 지나면 지금의 마음이 왜 그랬는지 알게 되더라고요.'],
      ['새벽두시반', '한 가지만 여쭤도 될까요? 그 상황에서 가장 먼저 드는 감정이 무엇인지요. 그게 답의 실마리일 거예요.'],
      ['라일락', '제 경험으로는 말보다 기록이 먼저였어요. 오늘 느낀 걸 한 줄만 남겨보세요.'],
    ];
    const [nick, body] = pool[hash(postId + Date.now()) % pool.length];
    const cm = {
      id: `c${this.system.commentSeq++}`,
      postId,
      parentId: null,
      author: post.anonymous ? '' : nick,
      anonymous: post.anonymous,
      anonNo: post.anonymous ? ((hash(postId + nick) % 89) + 11) : 0,
      body,
      createdAt: new Date().toISOString(),
      likes: 3,
      owner: null,
      adopted: false,
    };
    this.comments.push(cm);
    post.simulated = true;
    this._saveComments(); this._savePosts(); this._saveSystem();
    this.pushNotification({
      kind: 'comment', icon: '💬',
      title: `“${post.title}”에 새 답변이 달렸습니다`,
      body: `${post.anonymous ? this.anonLabel(cm.anonNo) : nick} · ${body}`,
      postId,
    });
    return cm;
  }

  /* -------------------------------------------------- 검색어 */
  trendingKeywords() {
    const seed = KEYWORD_SEED.map(([k, trend, base], i) => ({
      k, trend, count: base + (this.activity.searches[k] || 0) * 60, base, rank: i + 1,
    }));
    Object.entries(this.activity.searches).forEach(([k, n]) => {
      if (!seed.some((s) => s.k === k)) seed.push({ k, trend: 'new', count: 200 + n * 60, base: 0, rank: 99 });
    });
    return seed.sort((a, b) => b.count - a.count).slice(0, 10).map((s, i) => ({ ...s, rank: i + 1 }));
  }
  recordSearch(term) {
    const t = term.trim();
    if (t.length < 2) return;
    this.activity.searches[t] = (this.activity.searches[t] || 0) + 1;
    this._saveActivity();
  }

  /* -------------------------------------------------- 카드 기록 */
  todayCard() { return this.activity.card && this.activity.card.key === dateKey() ? this.activity.card.cardId : null; }
  flipCard(cardId) {
    this.activity.card = { key: dateKey(), cardId };
    this._saveActivity();
  }

  /* -------------------------------------------------- 통계 */
  stats() {
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const reactions = this.posts.reduce((s, p) => s + this.reactionTotal(p), 0);
    return {
      posts: this.posts.length,
      comments: this.comments.length,
      reactions,
      members: 9240 + (this.user ? 1 : 0),
      today: this.posts.filter((p) => new Date(p.createdAt) >= todayStart).length + 38,
      online: 1180 + (hash(String(new Date().getHours())) % 260),
    };
  }
}

export function createStore(db = new LocalDB()) {
  return new LoungeStore(db);
}
