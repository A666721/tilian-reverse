// 搜索：中文二元切分（bigram）+ 倒排求交 + 短语校验 + 高亮
// 纯逻辑模块，不依赖 DOM，可在 Node 里直接单测
import { escapeHtml, escapeReg } from './util.js';

/** 中文按相邻两字切 bigram；英文/数字按整词小写；单字直接成词 */
export function tokenize(text) {
  const norm = String(text == null ? '' : text).toLowerCase().replace(/\s+/g, '');
  const out = [];
  const segs = norm.match(/[a-z0-9]+|[\u4e00-\u9fff]+/g) || [];
  for (const seg of segs) {
    if (seg.length === 1 || /^[a-z0-9]+$/.test(seg)) {
      out.push(seg);
      continue;
    }
    for (let i = 0; i < seg.length - 1; i++) out.push(seg.slice(i, i + 2));
  }
  return out;
}

/** 把查询拆成短语（空格分隔），最多 6 段 */
export function parseQuery(raw) {
  return String(raw == null ? '' : raw)
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6);
}

/**
 * 构建索引
 * docs: [{ id, stemText, options: [{label, text}] }]
 */
export function buildIndex(docs) {
  const postings = new Map(); // token -> Set<id>
  const byId = new Map();
  for (const d of docs) {
    const stemLower = String(d.stemText || '').toLowerCase();
    const opts = (d.options || []).map((o) => ({
      label: o.label,
      text: o.text,
      lower: String(o.text || '').toLowerCase(),
    }));
    const doc = {
      id: d.id,
      stemText: d.stemText || '',
      stemLower,
      options: opts,
      bankId: d.bankId,
      type: d.type,
    };
    byId.set(d.id, doc);
    const seen = new Set();
    const addField = (field) => {
      for (const tk of tokenize(field)) {
        if (seen.has(tk)) continue;
        seen.add(tk);
        let set = postings.get(tk);
        if (!set) {
          set = new Set();
          postings.set(tk, set);
        }
        set.add(d.id);
      }
    };
    addField(stemLower);
    for (const o of opts) addField(o.lower);
  }
  return { postings, byId, size: byId.size };
}

/**
 * 搜索：题干与选项都参与匹配；短语必须原样出现（过滤 bigram 误命中）
 * 返回 [{ id, inStem, stemHits, options: [label], score }]
 */
export function search(index, raw, options = {}) {
  const limit = options.limit || 80;
  const filter = options.filter || null;
  const phrases = parseQuery(raw);
  if (!phrases.length || !index) return [];

  const tokens = [];
  for (const p of phrases) for (const tk of tokenize(p)) tokens.push(tk);
  const uniq = Array.from(new Set(tokens)).sort((a, b) => {
    const sa = index.postings.get(a);
    const sb = index.postings.get(b);
    return (sa ? sa.size : 0) - (sb ? sb.size : 0);
  });
  if (!uniq.length) return [];

  const first = index.postings.get(uniq[0]);
  if (!first) return [];
  let candidates = Array.from(first);
  for (let i = 1; i < uniq.length; i++) {
    const set = index.postings.get(uniq[i]);
    if (!set) return [];
    candidates = candidates.filter((id) => set.has(id));
    if (!candidates.length) return [];
  }

  const hits = [];
  for (const id of candidates) {
    const doc = index.byId.get(id);
    if (!doc) continue;
    if (filter && !filter(doc)) continue;
    let stemHits = 0;
    const optLabels = new Set();
    for (const p of phrases) {
      if (doc.stemLower.includes(p)) stemHits++;
      for (const o of doc.options) {
        if (o.lower.includes(p)) optLabels.add(o.label);
      }
    }
    if (stemHits === 0 && optLabels.size === 0) continue;
    hits.push({
      id,
      inStem: stemHits > 0,
      stemHits,
      options: Array.from(optLabels),
      score: stemHits * 3 + Math.min(optLabels.size, 3),
    });
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}

/** 把命中的词包成 <mark>，其余部分转义 */
export function highlight(text, phrases) {
  const src = String(text == null ? '' : text);
  const list = (phrases || []).filter(Boolean).map((p) => String(p));
  if (!list.length) return escapeHtml(src);
  const uniq = Array.from(new Set(list.map((p) => p.toLowerCase())))
    .sort((a, b) => b.length - a.length)
    .map(escapeReg);
  let re;
  try {
    re = new RegExp('(' + uniq.join('|') + ')', 'gi');
  } catch (err) {
    return escapeHtml(src);
  }
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(src)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    if (m.index > last) out += escapeHtml(src.slice(last, m.index));
    out += '<mark>' + escapeHtml(m[0]) + '</mark>';
    last = m.index + m[0].length;
  }
  if (last < src.length) out += escapeHtml(src.slice(last));
  return out;
}
