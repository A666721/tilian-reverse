// 通用小工具：转义、归一化、哈希、时间与题型文案
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeReg(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 压缩空白，去掉零宽字符
export function normText(value) {
  return String(value == null ? '' : value)
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// FNV-1a 32 位哈希，用于同包去重（不是安全哈希）
export function hashStr(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0') + '-' + s.length.toString(36);
}

export function debounce(fn, ms = 200) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  wrapped.cancel = () => clearTimeout(timer);
  return wrapped;
}

export function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function fmtDateTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function fmtDay(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function timeAgo(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  const day = Math.floor(hour / 24);
  if (day < 30) return `${day} 天前`;
  return fmtDay(ts);
}

export function fmtDuration(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${pad2(m)}:${pad2(s % 60)}`;
}

export function fmtMs(ms) {
  const s = Math.max(0, Math.round((ms || 0) / 1000));
  if (s < 60) return `${s} 秒`;
  return `${Math.floor(s / 60)} 分 ${s % 60} 秒`;
}

export function truncate(text, max = 80) {
  const t = String(text || '');
  return t.length > max ? t.slice(0, max) + '…' : t;
}

// 截取命中词周围的片段
export function snippet(text, phrases = [], radius = 34, max = 110) {
  const src = String(text || '');
  if (!src) return '';
  const lower = src.toLowerCase();
  let pos = -1;
  for (const p of phrases) {
    if (!p) continue;
    const i = lower.indexOf(p.toLowerCase());
    if (i >= 0 && (pos < 0 || i < pos)) pos = i;
  }
  if (pos < 0 || src.length <= max) return truncate(src, max);
  const start = Math.max(0, pos - radius);
  const end = Math.min(src.length, start + max);
  return (start > 0 ? '…' : '') + src.slice(start, end) + (end < src.length ? '…' : '');
}

export const TYPE_LABEL = {
  single: '单选',
  multiple: '多选',
  judge: '判断',
  fill: '填空',
  short: '简答',
  term: '名词解释',
};

export const TYPE_ORDER = ['single', 'multiple', 'judge', 'fill', 'short', 'term'];

/** 主观题（自评）：简答、名词解释 */
export function isSubjective(type) {
  return type === 'short' || type === 'term';
}

export function typeLabel(type) {
  return TYPE_LABEL[type] || '题目';
}

// 题目标题（题干纯文本的首段）
export function questionTitle(q, max = 42) {
  return truncate(q.stemText || '', max);
}

// 选项答案的展示文本，如 "B. 异戊烷"
export function answerText(q) {
  const ans = q.answer || [];
  if (!ans.length) return '未提供';
  if (q.type === 'single' || q.type === 'multiple') {
    return ans.map((letter) => {
      const opt = (q.options || []).find((o) => o.label === letter);
      return opt ? `${letter}. ${opt.text}` : letter;
    }).join('；');
  }
  return ans.join(' / ');
}

export function normalizeFill(text) {
  return String(text == null ? '' : text)
    .toLowerCase()
    .replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)) // 全角转半角
    .replace(/\s+/g, '')
    .replace(/[，。、；：！？,.;:!?"'“”‘’（）()【】\[\]《》<>]/g, '');
}
