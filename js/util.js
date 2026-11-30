/** util.js — 공용 헬퍼 */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function num(n) {
  const v = Number(n) || 0;
  if (v >= 100000) return `${(v / 10000).toFixed(0)}만`;
  if (v >= 10000) return `${(v / 10000).toFixed(1)}만`;
  return v.toLocaleString('ko-KR');
}

export function relTime(iso) {
  const t = new Date(iso).getTime();
  if (!t) return '';
  const diff = Date.now() - t;
  if (diff < 0) return '방금';
  const m = Math.floor(diff / 60000);
  if (m < 1) return '방금 전';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  const d = Math.floor(h / 24);
  if (d === 1) return '어제';
  if (d < 7) return `${d}일 전`;
  const dt = new Date(iso);
  return `${dt.getMonth() + 1}월 ${dt.getDate()}일`;
}

export function fullTime(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function hashStr(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function avatarClass(name = '') {
  return `a${(hashStr(name) % 7) + 1}`;
}

export function initial(name = '') {
  const s = String(name).trim();
  if (!s) return '?';
  return s.slice(0, 1);
}

export function avatar(name, size = '', anonymous = false) {
  if (anonymous) {
    return `<span class="avatar anon ${size}" aria-hidden="true">🌙</span>`;
  }
  return `<span class="avatar ${size} ${avatarClass(name)}" aria-hidden="true">${escapeHtml(initial(name))}</span>`;
}

export function elementClass(id = '') {
  return { 목: 'el-wood', 화: 'el-fire', 토: 'el-earth', 금: 'el-metal', 수: 'el-water' }[id] || '';
}

export function debounce(fn, wait = 260) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function parseQuery(search = location.search) {
  const out = {};
  new URLSearchParams(search).forEach((v, k) => { out[k] = v; });
  return out;
}

export function buildQuery(params, base = location.pathname) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== false) sp.set(k, v);
  });
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

export function toast(message, kind = '') {
  const node = document.getElementById('toast');
  if (!node) return;
  node.textContent = message;
  node.className = `toast is-on ${kind ? `is-${kind}` : ''}`;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    node.classList.remove('is-on');
    node.className = 'toast';
  }, 2800);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (err) {
      return false;
    }
  }
}

export function scrollTop() {
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

export function clamp(n, min, max) { return Math.min(Math.max(n, min), max); }

/** 오늘의 간지·음력 없이 요일만 필요할 때 */
export function weekdayKo(d = new Date()) {
  return ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
}
