// 题目卡：渲染 + 判分（练习、详情、考试、考试复盘四处共用）
import { escapeHtml, normalizeFill, typeLabel, answerText, isSubjective } from './util.js';
import { icon } from './ui.js';

export function isChoice(type) {
  return type === 'single' || type === 'multiple' || type === 'judge';
}

/** 题目是否有标准答案（原卷缺答案的题 answer 为空数组） */
export function hasAnswer(q) {
  return !!(q && Array.isArray(q.answer) && q.answer.length > 0);
}

/** 选项列表：判断题返回 对 / 错 两项 */
export function optionsOf(q) {
  if (q.type === 'judge') {
    return [
      { label: '对', html: '对', text: '对' },
      { label: '错', html: '错', text: '错' },
    ];
  }
  return q.options || [];
}

/** 判分：short 返回 null（需自评） */
export function judgeAnswer(q, selected) {
  if (!hasAnswer(q)) return null; // 原卷未提供标准答案：只展示解析，不判对错
  const sel = selected || [];
  if (q.type === 'single' || q.type === 'judge') {
    return sel.length === 1 && sel[0] === q.answer[0];
  }
  if (q.type === 'multiple') {
    const a = Array.from(new Set(sel)).sort();
    const b = Array.from(new Set(q.answer || [])).sort();
    return a.length === b.length && a.every((v, i) => v === b[i]);
  }
  if (q.type === 'fill') {
    const norm = normalizeFill(sel[0] || '');
    if (!norm) return false;
    return (q.answer || []).some((ans) => normalizeFill(ans) === norm);
  }
  return null;
}

function optionClass(q, s, label, ctx) {
  const cls = ['opt'];
  const selected = s.selected || [];
  const isSel = selected.includes(label);
  const isAns = (q.answer || []).includes(label);
  const mode = ctx.mode || 'practice';

  if (!hasAnswer(q)) {
    // 原卷未提供标准答案：不做对错着色（查看态仍高亮正确项无从谈起）
    if (isSel) cls.push('selected');
    return cls.join(' ');
  }

  if (mode === 'review') {
    if (isAns) cls.push('correct');
    if (isSel && !isAns) cls.push('wrong');
    if (isSel) cls.push('selected');
    return cls.join(' ');
  }
  if (mode === 'exam') {
    if (isSel) cls.push('selected');
    return cls.join(' ');
  }
  if (s.submitted) {
    if (isAns) cls.push('correct');
    if (isSel && !isAns) cls.push('wrong');
    if (isSel) cls.push('selected');
  } else {
    if (isSel) cls.push('selected');
    if (s.revealed && isAns) cls.push('correct');
  }
  return cls.join(' ');
}

function answerBlockHtml(q) {
  const parts = [];
  if (!hasAnswer(q)) {
    return `<div class="ans-line ans-text muted">${escapeHtml(q.answerNote || '原卷未提供标准答案，请参考解析')}</div>`;
  }
  if (isChoice(q.type)) {
    for (const letter of q.answer || []) {
      const opt = optionsOf(q).find((o) => o.label === letter);
      parts.push(`<div class="ans-line"><span class="ans-key">${escapeHtml(letter)}</span><span>${opt ? opt.html : escapeHtml(letter)}</span></div>`);
    }
  } else {
    for (const text of q.answer || []) {
      parts.push(`<div class="ans-line ans-text">${escapeHtml(text)}</div>`);
    }
  }
  return parts.join('');
}

/**
 * 渲染题目卡
 * s: { selected: string[], submitted: boolean, correct: boolean|null, revealed: boolean, selfAssess: null|'yes'|'no' }
 * ctx: { mode: 'practice'|'exam'|'detail'|'review', note: string, showNote: boolean, flagged: boolean, headRight: string }
 */
export function renderCard(q, s, ctx = {}) {
  const mode = ctx.mode || 'practice';
  const state = {
    selected: s.selected || [],
    submitted: !!s.submitted,
    revealed: !!s.revealed,
    correct: s.correct,
    selfAssess: s.selfAssess || null,
  };
  const revealable = (mode === 'practice' || mode === 'detail');
  const showAns = state.submitted || state.revealed || mode === 'review';
  const interactive = (mode === 'practice' || mode === 'exam') && !(state.submitted && mode === 'practice' && !ctx.allowEditAfterSubmit);
  const typeBadge = `<span class="badge badge-${q.type}">${typeLabel(q.type)}</span>`;
  const chapter = q.chapter ? `<span class="q-chapter">${escapeHtml(q.chapter)}</span>` : '';

  let body = '';
  if (isChoice(q.type)) {
    const opts = optionsOf(q);
    const tag = interactive ? 'button' : 'div';
    body = `<div class="opts opts-${q.type}">${opts.map((o) => {
      const isSel = state.selected.includes(o.label);
      const isAns = (q.answer || []).includes(o.label);
      let cls = optionClass(q, state, o.label, ctx);
      if (ctx.hitLabels && ctx.hitLabels.includes(o.label)) cls += ' search-hit';
      const mark = (mode !== 'exam' && hasAnswer(q) && (state.submitted || state.revealed || mode === 'review'))
        ? (isAns ? `<span class="opt-mark ok">${icon('check')}</span>` : (isSel ? `<span class="opt-mark bad">${icon('x')}</span>` : ''))
        : '';
      const key = q.type === 'judge' ? (o.label === '对' ? icon('check') : icon('x')) : escapeHtml(o.label);
      const attr = tag === 'button' ? `type="button" class="opt ${cls}" data-opt="${escapeHtml(o.label)}"` : `class="opt ${cls} static"`;
      return `<${tag} ${attr}><span class="opt-key">${key}</span><span class="opt-html">${o.html}</span>${mark}</${tag}>`;
    }).join('')}</div>`;
  } else if (q.type === 'fill') {
    const val = escapeHtml(state.selected[0] || '');
    body = `<div class="fill-wrap"><input class="fill-input" type="text" data-input="fill" placeholder="在此填写答案" value="${val}" ${interactive ? '' : 'disabled'} autocomplete="off" autocapitalize="off" spellcheck="false"></div>`;
  } else {
    const val = escapeHtml(state.selected[0] || '');
    body = `<div class="fill-wrap"><textarea class="short-input" data-input="short" rows="4" placeholder="写出你的答案要点…" ${interactive ? '' : 'disabled'}>${val}</textarea></div>`;
  }

  let selfAssess = '';
  if (isSubjective(q.type) && state.submitted && !state.selfAssess && mode === 'practice') {
    selfAssess = `<div class="self-assess">
      <span>对照参考答案自评：</span>
      <button type="button" class="btn btn-mini btn-ok" data-self="yes">我答对了</button>
      <button type="button" class="btn btn-mini btn-bad" data-self="no">没答对</button>
    </div>`;
  }

  let ansBlock = '';
  if (showAns) {
    const peekNote = (mode === 'practice' && state.revealed && !state.submitted)
      ? `<div class="peek-note">仅查看答案：不计入作答，也不会进入错题本</div>` : '';
    const graded = state.correct !== null && state.correct !== undefined;
    const resBanner = (mode === 'practice' || mode === 'review') && state.submitted
      ? (graded
        ? `<div class="res-banner ${state.correct ? 'res-ok' : 'res-bad'}">${state.correct ? icon('check') + ' 回答正确' : icon('x') + ' 回答错误'}</div>`
        : (!hasAnswer(q) && !isSubjective(q.type) ? `<div class="res-banner res-neutral">${icon('info')} 原卷未提供标准答案，已展示解析</div>` : ''))
      : '';
    const analysis = q.analysisHtml && q.analysisHtml.trim()
      ? q.analysisHtml
      : '<span class="muted">本题未提供解析</span>';
    ansBlock = `<div class="ans-block">
      ${resBanner}
      <div class="ans-row"><div class="ans-label">${hasAnswer(q) && !isSubjective(q.type) ? '正确答案' : '参考答案'}</div><div class="ans-value">${answerBlockHtml(q)}</div></div>
      <div class="ans-row"><div class="ans-label">解析</div><div class="ans-analysis">${analysis}</div></div>
      ${peekNote}
    </div>`;
  }

  let noteBox = '';
  if (ctx.showNote && showAns) {
    noteBox = `<div class="note-box">
      <div class="note-head">${icon('edit')}<span>我的笔记</span><span class="note-status" data-note-status></span></div>
      <textarea class="note-input" data-note-input rows="2" placeholder="写下理解或易错点，失焦自动保存…">${escapeHtml(ctx.note || '')}</textarea>
    </div>`;
  }

  const hint = revealable && !showAns
    ? `<div class="tap-hint">${icon('spark')} 点题目查看答案与解析</div>`
    : (revealable && state.revealed && !state.submitted ? `<div class="tap-hint tap-hint-muted">再次点击题目可收起</div>` : '');

  return `<article class="qcard ${mode === 'exam' ? 'qcard-exam' : ''}" data-qid="${escapeHtml(q.id)}">
    <div class="q-head">
      <div class="q-head-left">${typeBadge}${chapter}</div>
      <div class="q-head-right">${ctx.headRight || ''}</div>
    </div>
    <div class="q-stem ${revealable ? 'revealable' : ''}" ${revealable ? 'data-action="toggle-answer" role="button" tabindex="0"' : ''}>
      <div class="stem-html">${q.stemHtml || `<p>${escapeHtml(q.stemText)}</p>`}</div>
      ${hint}
    </div>
    ${body}
    ${q.type === 'multiple' && mode === 'practice' && !state.submitted ? `<div class="q-tip">多选题：选好后点「提交答案」</div>` : ''}
    ${selfAssess}
    ${ansBlock}
    ${noteBox}
  </article>`;
}
