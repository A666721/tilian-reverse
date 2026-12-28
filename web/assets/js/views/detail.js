// 题目详情：点题目展开答案与解析；支持错题本操作与题目笔记（搜索、错题本、笔记列表进入）
import {
  state, bankById, getWrong, markWrong, removeWrong, setWrongMastered,
  noteForQuestion, saveQuestionNote,
} from '../store.js';
import { icon, pageHeader, emptyState, toast, confirmDialog } from '../ui.js';
import { renderCard } from '../card.js';
import { escapeHtml, debounce, fmtDateTime } from '../util.js';

export function mount(el, ctx) {
  const qid = ctx.params[0];
  const q = state.qById.get(qid);
  if (!q) {
    el.innerHTML = `${pageHeader({ title: '题目详情', back: 'history' })}
      ${emptyState({ iconName: 'info', title: '题目不存在或已被删除', action: `<a class="btn btn-primary" href="#/home">回到首页</a>` })}`;
    return;
  }

  const bank = bankById(q.bankId);
  const fromSearch = ctx.query.from === 'search';
  const searchPhrases = fromSearch && ctx.query.q ? String(ctx.query.q).trim().toLowerCase().split(/\s+/).filter(Boolean) : [];

  // 从搜索进入时：自动展开答案；只有题干没命中、靠选项命中时才高亮选项（避免整题全黄）
  let matchedLabels = [];
  if (fromSearch && searchPhrases.length) {
    const stemHasHit = searchPhrases.some((p) => q.stemText.toLowerCase().includes(p));
    if (!stemHasHit) {
      for (const o of (q.options || [])) {
        const t = (o.text || '').toLowerCase();
        if (searchPhrases.some((p) => t.includes(p))) matchedLabels.push(o.label);
      }
    }
  }

  const st = {
    revealed: fromSearch,
    submitted: false,
    selected: [],
    correct: null,
  };
  let noteDraft = noteForQuestion(q.id) ? noteForQuestion(q.id).content : '';

  const saveNoteDebounced = debounce(async (content) => {
    await saveQuestionNote(q.id, content);
    const status = el.querySelector('[data-note-status]');
    if (status) status.textContent = '已保存';
  }, 500);

  function render() {
    const w = getWrong(q.id);
    const actions = w
      ? `<button class="btn btn-ghost" type="button" data-act="remove-wrong">移出错题本</button>
         <button class="btn ${w.mastered ? 'btn-outline' : 'btn-primary'}" type="button" data-act="toggle-mastered">${w.mastered ? '取消已掌握' : '标记已掌握'}</button>`
      : `<button class="btn btn-primary" type="button" data-act="add-wrong">${icon('flag')}加入错题本</button>`;

    el.innerHTML = `
      ${pageHeader({
        title: '题目详情',
        back: 'history',
        subtitle: bank ? `${bank.name} · 第 ${q.seq} 题` : '',
      })}
      ${renderCard(q, { ...st, correct: null }, {
        mode: 'detail',
        showNote: true,
        note: noteDraft,
        hitLabels: matchedLabels,
        headRight: w ? `<span class="badge ${w.mastered ? 'badge-ok' : 'badge-bad'}">${w.mastered ? '已掌握' : `错 ${w.wrongCnt || 1} 次`}</span>` : '',
      })}
      ${w ? `<div class="q-tip" style="margin-top:10px">最近错误：${escapeHtml(fmtDateTime(w.lastWrongAt))}${w.rightStreak ? ` · 已连续答对 ${w.rightStreak} 次` : ''}</div>` : ''}
      <div class="home-note">${fromSearch ? '已为你展开答案与解析；再次点击题目可收起' : '点题目任意位置即可展开或收起答案与解析'}</div>
      <div class="bottom-bar">${actions}</div>`;
    document.body.classList.add('has-bottombar');
  }

  const onClick = async (e) => {
    // 点击题干：展开 / 收起答案与解析
    if (e.target.closest('.q-stem.revealable')) {
      st.revealed = !st.revealed;
      render();
      return;
    }
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.getAttribute('data-act');
    if (act === 'add-wrong') {
      if (getWrong(q.id)) return;
      await markWrong(q.id);
      toast('已加入错题本', 'ok');
      render();
    } else if (act === 'remove-wrong') {
      const ok = await confirmDialog({ title: '移出错题本', message: '移出后该题的错误记录会被删除；之后再次答错会重新收录。', okText: '移出' });
      if (!ok) return;
      await removeWrong(q.id);
      toast('已移出错题本', 'ok');
      render();
    } else if (act === 'toggle-mastered') {
      const w = getWrong(q.id);
      if (!w) return;
      await setWrongMastered(q.id, !w.mastered);
      toast(w.mastered ? '已取消掌握标记' : '已标记为掌握', 'ok');
      render();
    }
  };

  const onInput = (e) => {
    const ta = e.target.closest('[data-note-input]');
    if (!ta) return;
    noteDraft = ta.value;
    saveNoteDebounced(noteDraft);
  };
  const onChange = async (e) => {
    const ta = e.target.closest('[data-note-input]');
    if (!ta) return;
    noteDraft = ta.value;
    await saveQuestionNote(q.id, noteDraft);
    const status = el.querySelector('[data-note-status]');
    if (status) status.textContent = '已保存';
  };

  render();
  el.addEventListener('click', onClick);
  el.addEventListener('input', onInput);
  el.addEventListener('change', onChange);

  return () => {
    saveNoteDebounced.cancel();
    el.removeEventListener('click', onClick);
    el.removeEventListener('input', onInput);
    el.removeEventListener('change', onChange);
    document.body.classList.remove('has-bottombar');
  };
}
