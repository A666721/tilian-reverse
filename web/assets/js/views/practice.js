// 练习：顺序练习 / 题型练习 / 错题重做（同一套题目卡 + 断点续答）
import {
  state, questionsOfBank, bankById, getWrong, markWrong, markWrongCorrect,
  recordAttempt, noteForQuestion, saveQuestionNote, loadPractice, savePractice, clearPractice,
} from '../store.js';
import { icon, toast, emptyState } from '../ui.js';
import { renderCard, judgeAnswer, hasAnswer } from '../card.js';
import { escapeHtml, typeLabel, TYPE_ORDER, fmtMs, shuffle, debounce, truncate, isSubjective } from '../util.js';

function signature(s) {
  return [s.bankId || '', s.mode, (s.types || []).join(','), s.chapter || ''].join('|');
}

function buildQueue({ mode, bankId, types, chapter, count }) {
  if (mode === 'wrong') {
    const list = [];
    for (const w of state.wrong.values()) {
      if (w.mastered) continue;
      if (state.qById.has(w.questionId)) list.push(w);
    }
    list.sort((a, b) => (b.lastWrongAt || 0) - (a.lastWrongAt || 0));
    return { ids: list.map((w) => w.questionId), title: '错题重做' };
  }
  const bank = bankById(bankId);
  if (!bank) return { ids: [], title: '', error: '题库不存在或已被删除' };
  let pool = questionsOfBank(bankId);
  if (chapter) pool = pool.filter((q) => q.chapter === chapter);
  if (mode === 'type') {
    const allowed = new Set((types && types.length) ? types : TYPE_ORDER);
    pool = pool.filter((q) => allowed.has(q.type));
    const n = Number(count) > 0 ? Number(count) : pool.length;
    if (n < pool.length) pool = shuffle(pool).slice(0, n);
    return { ids: pool.map((q) => q.id), title: `${bank.name} · 题型练习` };
  }
  return { ids: pool.map((q) => q.id), title: `${bank.name} · 顺序练习` };
}

export function mount(el, ctx) {
  const q = ctx.query;
  let session = null;
  let finishHandler = null;

  /* ---------- 决定进入哪个状态 ---------- */
  let saved = loadPractice();
  if (q.fresh === '1') {
    clearPractice();
    saved = null;
  }
  const wantResume = q.resume === '1' || q.result === '1';

  if (saved && (wantResume || !saved.done)) {
    session = saved;
  } else {
    const mode = ['seq', 'type', 'wrong'].includes(q.mode) ? q.mode : 'seq';
    const bankId = q.bank || '';
    const types = q.types ? q.types.split(',').filter(Boolean) : [];
    const built = buildQueue({ mode, bankId, types, chapter: q.chapter || '', count: q.count || '' });
    if (built.error) {
      el.innerHTML = `<div class="focus-head"><div class="focus-row"><button class="icon-btn" data-back="#/banks">${icon('back')}</button><div class="focus-title">练习</div></div></div>
        ${emptyState({ iconName: 'info', title: built.error, action: `<a class="btn btn-primary" href="#/banks">回到题库</a>` })}`;
      return;
    }
    if (!built.ids.length) {
      const isWrong = mode === 'wrong';
      el.innerHTML = `<div class="focus-head"><div class="focus-row"><button class="icon-btn" data-back="${isWrong ? '#/wrong' : '#/banks'}">${icon('back')}</button><div class="focus-title">${isWrong ? '错题重做' : '练习'}</div></div></div>
        ${emptyState({
          iconName: isWrong ? 'check' : 'bank',
          title: isWrong ? '没有待重做的错题' : '没有符合条件的题目',
          desc: isWrong ? '答错的题会自动进入错题本，已掌握的题默认不参与重做。' : '换一个题型或章节范围再试试。',
          action: `<a class="btn btn-primary" href="${isWrong ? '#/wrong' : '#/banks'}">${isWrong ? '查看错题本' : '回到题库'}</a>`,
        })}`;
      return;
    }
    session = {
      mode,
      bankId: mode === 'wrong' ? '' : bankId,
      types,
      chapter: q.chapter || '',
      count: q.count || '',
      title: built.title,
      queue: built.ids,
      idx: 0,
      answers: {},
      done: false,
      startedAt: Date.now(),
    };
    clearPractice();
    savePractice(session);
    getAns(session, session.queue[0]).shownAt = Date.now();
  }

  /* ---------- 会话辅助 ---------- */
  function getAns(s, qid) {
    if (!s.answers[qid]) {
      s.answers[qid] = { selected: [], submitted: false, correct: null, revealed: false, selfAssess: null, skipped: false };
    }
    return s.answers[qid];
  }
  function persist() {
    savePractice(session);
  }
  function currentQ() {
    return state.qById.get(session.queue[session.idx]);
  }
  function exitTarget() {
    if (session.mode === 'wrong') return '#/wrong';
    return session.bankId ? `#/bank/${session.bankId}` : '#/home';
  }

  /* ---------- 统计 ---------- */
  function stats() {
    let answered = 0, correct = 0, wrong = 0, graded = 0;
    for (const qid of session.queue) {
      const a = session.answers[qid];
      if (!a || !a.submitted) continue;
      answered++;
      if (a.correct === true) { correct++; graded++; }
      else if (a.correct === false) { wrong++; graded++; }
    }
    return { answered, correct, wrong, graded, total: session.queue.length, accuracy: graded ? Math.round((correct / graded) * 100) : 0 };
  }

  /* ---------- 渲染：做题 ---------- */
  function renderRunner() {
    if (finishHandler) { finishHandler(); finishHandler = null; }
    if (session.idx >= session.queue.length) {
      finishSession();
      return;
    }
    const qid = session.queue[session.idx];
    const question = state.qById.get(qid);
    if (!question) {
      // 题目被删（题库删除）：跳过
      session.idx += 1;
      persist();
      renderRunner();
      return;
    }
    const ans = getAns(session, qid);
    const total = session.queue.length;
    const pct = Math.round(((session.idx) / total) * 100);
    const note = noteForQuestion(qid);
    const selected = ans.selected || [];
    const canSubmit = q =>
      q.type === 'fill' || isSubjective(q.type) ? !!((ans.selected || [])[0] || '').trim() : selected.length > 0;

    const bottom = ans.submitted
      ? `<button class="btn btn-ghost" type="button" data-act="prev" ${session.idx === 0 ? 'disabled' : ''}>${icon('back')}上一题</button>
         <button class="btn btn-primary" type="button" data-act="next">${session.idx + 1 >= total ? '完成练习' : '下一题'}</button>`
      : `<button class="btn btn-ghost" type="button" data-act="prev" ${session.idx === 0 ? 'disabled' : ''}>${icon('back')}上一题</button>
         <button class="btn btn-outline" type="button" data-act="peek">${ans.revealed ? '收起答案' : '看答案'}</button>
         <button class="btn btn-primary" type="button" data-act="submit" ${canSubmit(question) ? '' : 'disabled'}>提交答案</button>`;

    el.innerHTML = `
      <div class="focus-head">
        <div class="focus-row">
          <button class="icon-btn" type="button" data-act="exit" aria-label="退出练习">${icon('back')}</button>
          <div class="focus-title">${escapeHtml(session.title)}<span class="focus-sub">${session.idx + 1} / ${total}</span></div>
        </div>
        <div class="progress"><div class="progress-fill" style="width:${pct}%"></div></div>
      </div>
      <div class="practice-body" data-role="card-wrap">
        ${renderCard(question, ans, { mode: 'practice', showNote: true, note: note ? note.content : '', headRight: session.mode === 'wrong' ? `<span class="badge badge-bad">错题重做</span>` : '' })}
      </div>
      ${!ans.submitted ? `<div class="q-tip" style="text-align:center;margin-top:10px"><a href="javascript:void(0)" data-act="skip">跳过本题</a></div>` : ''}
      <div class="bottom-bar">${bottom}</div>`;

    document.body.classList.add('has-bottombar');
    bindCard();
  }

  function bindCard() {
    const wrap = el.querySelector('[data-role="card-wrap"]');
    if (!wrap) return;

    const saveNoteDebounced = debounce((qid, content) => {
      saveQuestionNote(qid, content).then(() => {
        const st = el.querySelector('[data-note-status]');
        if (st) st.textContent = '已保存';
      }).catch((err) => console.error(err));
    }, 500);

    wrap.addEventListener('click', async (e) => {
      const question = currentQ();
      if (!question) return;
      const ans = getAns(session, question.id);

      // 点击题干：展开 / 收起答案
      if (e.target.closest('.q-stem.revealable')) {
        ans.revealed = !ans.revealed;
        if (ans.revealed && !ans.submitted) ans.peeked = true;
        if (ans.revealed && !ans.shownAt) ans.shownAt = Date.now();
        persist();
        renderRunner();
        return;
      }
      // 选项
      const optBtn = e.target.closest('[data-opt]');
      if (optBtn && !ans.submitted) {
        const label = optBtn.getAttribute('data-opt');
        if (question.type === 'multiple') {
          const i = ans.selected.indexOf(label);
          if (i >= 0) ans.selected.splice(i, 1);
          else ans.selected.push(label);
        } else {
          ans.selected = [label];
        }
        renderRunner();
        return;
      }
      // 自评（简答题）
      const selfBtn = e.target.closest('[data-self]');
      if (selfBtn && isSubjective(question.type) && ans.submitted) {
        ans.selfAssess = selfBtn.getAttribute('data-self');
        ans.correct = ans.selfAssess === 'yes';
        persist();
        renderRunner();
        await applyResult(question, ans, ans.correct);
        return;
      }
    });

    wrap.addEventListener('input', (e) => {
      const question = currentQ();
      if (!question) return;
      const ans = getAns(session, question.id);
      const input = e.target.closest('[data-input]');
      if (input) {
        ans.selected = [input.value];
        const btn = el.querySelector('[data-act="submit"]');
        if (btn) btn.disabled = !input.value.trim();
        return;
      }
      if (e.target.closest('[data-note-input]')) {
        saveNoteDebounced(question.id, e.target.value);
      }
    });

    wrap.addEventListener('change', (e) => {
      const question = currentQ();
      if (!question) return;
      const input = e.target.closest('[data-note-input]');
      if (input) {
        saveQuestionNote(question.id, input.value).then(() => {
          const st = el.querySelector('[data-note-status]');
          if (st) st.textContent = '已保存';
        }).catch((err) => console.error(err));
      }
    });
  }

  /* ---------- 判分与落库 ---------- */
  async function applyResult(question, ans, correct) {
    try {
      await recordAttempt({
        questionId: question.id,
        mode: session.mode,
        answer: JSON.stringify(ans.selected || []),
        correct,
        elapsedMs: ans.shownAt ? Math.min(Date.now() - ans.shownAt, 3600000) : 0,
      });
      if (correct === false) {
        await markWrong(question.id);
        ans.wrongAdded = true;
      } else if (correct === true && session.mode === 'wrong') {
        const rec = await markWrongCorrect(question.id);
        if (rec && rec.mastered) ans.masteredNow = true;
      }
    } catch (err) {
      console.error('记录作答失败', err);
    }
  }

  async function submitCurrent() {
    const question = currentQ();
    if (!question) return;
    const ans = getAns(session, question.id);
    if (ans.submitted) return;

    if (isSubjective(question.type)) {
      if (!((ans.selected || [])[0] || '').trim()) {
        toast('先写下你的答案要点');
        return;
      }
      ans.submitted = true;
      ans.revealed = true;
      ans.correct = null;
      ans.selfAssess = null;
      ans.skipped = false;
      persist();
      renderRunner();
      return;
    }

    if (!(ans.selected || []).length) {
      toast('请先作答');
      return;
    }

    // 原卷未提供标准答案（期末题库里个别题）：只展示解析，不判对错、不进错题本、不计入统计
    if (!hasAnswer(question)) {
      ans.submitted = true;
      ans.revealed = true;
      ans.correct = null;
      ans.skipped = false;
      persist();
      renderRunner();
      toast('原卷未提供标准答案，已展示解析', 'info', 1800);
      return;
    }

    const correct = judgeAnswer(question, ans.selected);
    ans.submitted = true;
    ans.revealed = true;
    ans.correct = correct;
    ans.skipped = false;
    ans.wrongAdded = false;
    persist();
    renderRunner();
    await applyResult(question, ans, correct);
    if (ans.wrongAdded) toast('已加入错题本', 'info', 1400);
    if (ans.masteredNow) toast('连续答对 2 次，已标记为掌握', 'ok', 1800);
  }

  /* ---------- 退出 / 下一题 / 完成 ---------- */
  function cleanupBars() {
    document.body.classList.remove('has-bottombar');
  }

  function goNext() {
    const question = currentQ();
    if (question) {
      const ans = getAns(session, question.id);
      if (!ans.submitted && isSubjective(question.type) && ans.selfAssess == null && ans.revealed) {
        // 简答已提交但未自评：允许跳过
      }
    }
    if (session.idx + 1 >= session.queue.length) {
      finishSession();
      return;
    }
    session.idx += 1;
    const nextId = session.queue[session.idx];
    getAns(session, nextId).shownAt = Date.now();
    persist();
    renderRunner();
    window.scrollTo(0, 0);
  }

  function finishSession() {
    session.done = true;
    session.finishedAt = Date.now();
    persist();
    renderFinish();
  }

  function renderFinish() {
    cleanupBars();
    const s = stats();
    const wrongCount = s.wrong;
    const isWrongMode = session.mode === 'wrong';
    const retryHash = isWrongMode
      ? '#/practice?mode=wrong&fresh=1'
      : `#/practice?bank=${session.bankId}&mode=${session.mode}${session.types && session.types.length ? `&types=${session.types.join(',')}` : ''}${session.chapter ? `&chapter=${encodeURIComponent(session.chapter)}` : ''}${session.count ? `&count=${session.count}` : ''}&fresh=1`;

    el.innerHTML = `
      <div class="focus-head">
        <div class="focus-row">
          <button class="icon-btn" type="button" data-act="exitFinish" aria-label="返回">${icon('back')}</button>
          <div class="focus-title">练习完成</div>
        </div>
      </div>
      <div class="card finish-card">
        <div class="finish-ic">${icon('check')}</div>
        <div class="finish-title">这一轮练完了</div>
        <div class="finish-sub">${escapeHtml(session.title)}</div>
        <div class="finish-stats">
          <div class="finish-stat"><b>${s.answered}</b><span>已作答 / 共 ${s.total}</span></div>
          <div class="finish-stat"><b>${s.correct}</b><span>答对</span></div>
          <div class="finish-stat"><b>${s.accuracy}%</b><span>正确率</span></div>
        </div>
        <div class="finish-btns">
          ${wrongCount > 0 ? `<a class="btn btn-primary btn-lg btn-block" href="#/practice?mode=wrong&fresh=1">${icon('wrong')}重做本轮错题（${wrongCount} 题）</a>` : ''}
          <a class="btn btn-outline btn-lg btn-block" href="${retryHash}">${icon('play')}再练一次</a>
          <a class="btn btn-ghost btn-lg btn-block" href="#/home">返回首页</a>
        </div>
      </div>`;

    const exit = el.querySelector('[data-act="exitFinish"]');
    if (exit) exit.addEventListener('click', () => { location.hash = exitTarget(); });
  }

  /* ---------- 全局事件 ---------- */
  const onClick = async (e) => {
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.getAttribute('data-act');

    if (act === 'exit') {
      location.hash = exitTarget();
    } else if (act === 'submit') {
      if (actEl.disabled) return;
      await submitCurrent();
    } else if (act === 'peek') {
      const question = currentQ();
      if (!question) return;
      const ans = getAns(session, question.id);
      ans.revealed = !ans.revealed;
      if (ans.revealed && !ans.submitted) ans.peeked = true;
      persist();
      renderRunner();
    } else if (act === 'next') {
      goNext();
    } else if (act === 'prev') {
      if (session.idx > 0) {
        session.idx -= 1;
        persist();
        renderRunner();
        window.scrollTo(0, 0);
      }
    } else if (act === 'skip') {
      const question = currentQ();
      if (question) getAns(session, question.id).skipped = true;
      goNext();
    } else if (act === 'exitFinish') {
      location.hash = exitTarget();
    }
  };

  el.addEventListener('click', onClick);

  if (session.done) {
    renderFinish();
  } else {
    renderRunner();
  }

  return () => {
    el.removeEventListener('click', onClick);
    cleanupBars();
  };
}
