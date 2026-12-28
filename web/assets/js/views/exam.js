// 模拟考试：设置 → 答题（计时 / 答题卡 / 标记）→ 交卷判分 → 成绩报告
import {
  state, bankById, questionsOfBank, loadExam, saveExamSession, clearExam,
  saveExam, getExam, listExams, recordAttempt, markWrong,
} from '../store.js';
import { icon, pageHeader, emptyState, toast, confirmDialog, openModal } from '../ui.js';
import { renderCard, judgeAnswer, optionsOf, hasAnswer } from '../card.js';
import { escapeHtml, typeLabel, TYPE_ORDER, fmtDuration, fmtMs, shuffle, truncate, uid, fmtDateTime, answerText, isSubjective } from '../util.js';

function userAnswerText(q, selected) {
  const sel = (selected || []).filter((s) => String(s || '').trim());
  if (!sel.length) return '未作答';
  if (q.type === 'single' || q.type === 'multiple' || q.type === 'judge') return sel.join('、');
  return truncate(sel[0], 40);
}

function remainingText(es) {
  if (!es.durationMin) return '不限时';
  return fmtDuration((es.startedAt + es.durationMin * 60000 - Date.now()) / 1000);
}

/* ============================== 考试设置 ============================== */
export function mountSetup(el, ctx) {
  const active = loadExam();
  const banks = state.banks;
  if (!banks.length) {
    el.innerHTML = `${pageHeader({ title: '模拟考试', back: '#/home' })}
      ${emptyState({ iconName: 'exam', title: '还没有题库', desc: '先导入一个 HTML 题库，就可以开始组卷考试。', action: `<a class="btn btn-primary" href="#/banks">去导入题库</a>` })}`;
    return;
  }

  const form = {
    bankId: ctx.query.bank && bankById(ctx.query.bank) ? ctx.query.bank : banks[0].id,
    count: 20,
    duration: 60,
    types: null, // null = 全部题型
  };

  function poolOf() {
    const all = questionsOfBank(form.bankId);
    if (!form.types) return all;
    return all.filter((q) => form.types.includes(q.type));
  }
  function clampCount() {
    const pool = poolOf();
    const max = Math.max(1, pool.length);
    if (!Number.isFinite(form.count) || form.count < 1) form.count = 1;
    if (form.count > max) form.count = max;
  }

  function render() {
    clampCount();
    const bank = bankById(form.bankId);
    const pool = poolOf();
    const types = TYPE_ORDER.filter((t) => bank.typeCounts && bank.typeCounts[t]);
    if (!form.types) form.types = types.slice();

    const durationChips = [0, 20, 45, 60, 90].map((m) => `<button type="button" class="chip ${form.duration === m ? 'active' : ''}" data-duration="${m}">${m === 0 ? '不限时' : m + ' 分钟'}</button>`).join('');
    const countChips = [10, 20, 50].filter((n) => n < pool.length).concat([pool.length]).map((n) => `<button type="button" class="chip ${form.count === Math.min(n, pool.length) ? 'active' : ''}" data-count="${n}">${n >= pool.length ? `全部 ${pool.length} 题` : n + ' 题'}</button>`).join('');
    const typeChecks = types.map((t) => `<label><input type="checkbox" value="${t}" ${form.types.includes(t) ? 'checked' : ''}><span class="chip">${typeLabel(t)} · ${bank.typeCounts[t]}</span></label>`).join('');

    el.innerHTML = `
      ${pageHeader({ title: '模拟考试', back: `#/bank/${form.bankId}`, subtitle: '随机组卷 · 计时 · 交卷自动判分' })}
      ${active ? `<div class="continue-card" data-act="resume">
        <div class="continue-ic" style="background:#FFF3DE;color:#A9640B">${icon('clock')}</div>
        <div class="continue-main">
          <div class="continue-title">进行中的考试：${escapeHtml(active.title || '模拟考试')}</div>
          <div class="continue-sub">已答 ${Object.values(active.answers || {}).filter((a) => (a.selected || []).some((x) => String(x || '').trim())).length} / ${active.queue.length} 题 · 剩余 ${remainingText(active)}</div>
        </div>
        <span class="muted">${icon('right')}</span>
      </div>` : ''}
      <div class="card">
        <div class="form-row">
          <div class="form-label">题库</div>
          <select class="form-select" data-role="bank">
            ${banks.map((b) => `<option value="${b.id}" ${b.id === form.bankId ? 'selected' : ''}>${escapeHtml(b.name)}（${b.count} 题）</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <div class="form-label">题型范围 <small>至少选一种</small></div>
          <div class="type-check" data-role="types">${typeChecks}</div>
        </div>
        <div class="form-row">
          <div class="form-label">题量 <small>可选范围 1–${pool.length}</small></div>
          <div class="num-row" style="margin-bottom:8px">
            <input class="form-input num-input" type="number" min="1" max="${Math.max(1, pool.length)}" value="${form.count}" data-role="count" inputmode="numeric">
            <span class="muted">题</span>
          </div>
          <div class="chip-row">${countChips}</div>
        </div>
        <div class="form-row" style="margin-bottom:6px">
          <div class="form-label">考试时长</div>
          <div class="chip-row">${durationChips}</div>
        </div>
      </div>
      <div class="q-tip" style="margin:0 4px 12px">将从符合条件的 ${pool.length} 题中随机抽取 ${form.count} 题；考试中选项选中即记录，不显示对错；交卷后客观题自动判分，答错的题自动进入错题本；简答 / 名词解释以及原卷未提供标准答案的题不参与自动判分，交卷后对照参考答案自评。</div>
      <button class="btn btn-primary btn-lg btn-block" type="button" data-act="start" ${pool.length ? '' : 'disabled'}>${icon('play')}开始考试</button>
      ${active ? `<div class="home-foot"><button class="btn btn-mini btn-danger" type="button" data-act="discard">放弃进行中的考试</button></div>` : ''}`;
  }

  const onClick = async (e) => {
    const actEl = e.target.closest('[data-act]');
    if (actEl) {
      const act = actEl.getAttribute('data-act');
      if (act === 'resume') {
        location.hash = '#/exam/run';
        return;
      }
      if (act === 'discard') {
        const ok = await confirmDialog({ title: '放弃考试', message: '将清除进行中的考试与已答记录，确定放弃吗？', okText: '放弃考试', danger: true });
        if (!ok) return;
        clearExam();
        location.reload();
        return;
      }
      if (act === 'start') {
        const pool = poolOf();
        if (!pool.length) {
          toast('当前筛选条件下没有题目');
          return;
        }
        const n = Math.min(Math.max(1, form.count), pool.length);
        const queue = shuffle(pool).slice(0, n).map((q) => q.id);
        const bank = bankById(form.bankId);
        const exam = {
          bankId: form.bankId,
          title: `${bank.name} · 模拟考试`,
          queue,
          answers: {},
          idx: 0,
          startedAt: Date.now(),
          durationMin: form.duration || 0,
          submitted: false,
        };
        saveExamSession(exam);
        location.hash = '#/exam/run';
        return;
      }
    }
    const dur = e.target.closest('[data-duration]');
    if (dur) {
      form.duration = Number(dur.getAttribute('data-duration')) || 0;
      render();
      return;
    }
    const cnt = e.target.closest('[data-count]');
    if (cnt) {
      form.count = Number(cnt.getAttribute('data-count'));
      render();
    }
  };

  const onChange = (e) => {
    if (e.target.matches('[data-role="bank"]')) {
      form.bankId = e.target.value;
      form.types = null;
      const bank = bankById(form.bankId);
      form.count = Math.min(20, bank ? bank.count : 20);
      render();
    } else if (e.target.matches('[data-role="types"] input')) {
      const checked = Array.from(el.querySelectorAll('[data-role="types"] input:checked')).map((i) => i.value);
      if (!checked.length) {
        e.target.checked = true;
        toast('至少保留一种题型');
        return;
      }
      form.types = checked;
      render();
    } else if (e.target.matches('[data-role="count"]')) {
      form.count = Number(e.target.value) || 1;
      render();
    }
  };

  render();
  el.addEventListener('click', onClick);
  el.addEventListener('change', onChange);
  return () => {
    el.removeEventListener('click', onClick);
    el.removeEventListener('change', onChange);
  };
}

/* ============================== 考试进行中 ============================== */
export function mountRun(el, ctx) {
  let es = loadExam();
  if (!es) {
    el.innerHTML = `${pageHeader({ title: '模拟考试', back: '#/home' })}
      ${emptyState({ iconName: 'exam', title: '当前没有进行中的考试', desc: '先设置题量与时长，再开始一场模拟考试。', action: `<a class="btn btn-primary" href="#/exam/setup">去设置考试</a>` })}`;
    return;
  }
  if (es.submitted) {
    location.hash = '#/exam/setup';
    return;
  }

  let timerId = null;
  let submitting = false;

  function getAns(qid) {
    if (!es.answers[qid]) es.answers[qid] = { selected: [], flagged: false };
    if (!Array.isArray(es.answers[qid].selected)) es.answers[qid].selected = [];
    return es.answers[qid];
  }
  function persist() {
    saveExamSession(es);
  }
  function total() {
    return es.queue.length;
  }
  function currentQ() {
    return state.qById.get(es.queue[es.idx]);
  }
  function remMs() {
    if (!es.durationMin) return null;
    return es.startedAt + es.durationMin * 60000 - Date.now();
  }

  function tick() {
    const rem = remMs();
    const box = el.querySelector('[data-role="timer"]');
    if (rem == null) {
      if (box) box.innerHTML = `${icon('clock')}不限时`;
      return;
    }
    if (rem <= 0) {
      if (box) box.innerHTML = `${icon('clock')}00:00`;
      submit(true);
      return;
    }
    if (box) {
      box.innerHTML = `${icon('clock')}${fmtDuration(rem / 1000)}`;
      box.classList.toggle('warn', rem < 5 * 60000);
    }
  }

  function render() {
    if (es.idx >= es.queue.length) es.idx = es.queue.length - 1;
    if (es.idx < 0) es.idx = 0;
    const q = currentQ();
    if (!q) {
      // 题目不存在（题库被删）：跳到下一题或结束
      const nextIdx = es.queue.findIndex((id) => state.qById.has(id));
      if (nextIdx >= 0) {
        es.idx = nextIdx;
        return render();
      }
      clearExam();
      el.innerHTML = emptyState({ iconName: 'info', title: '考试题目已不存在', action: `<a class="btn btn-primary" href="#/home">回到首页</a>` });
      return;
    }
    const a = getAns(q.id);
    const n = total();
    const pct = Math.round((es.idx / n) * 100);
    const isLast = es.idx + 1 >= n;
    const answeredCount = es.queue.filter((id) => {
      const aa = es.answers[id];
      return aa && (aa.selected || []).some((x) => String(x || '').trim());
    }).length;

    el.innerHTML = `
      <div class="focus-head">
        <div class="focus-row">
          <button class="icon-btn" type="button" data-act="exit" aria-label="暂时退出">${icon('back')}</button>
          <div class="focus-title">模拟考试<span class="focus-sub">${es.idx + 1} / ${n}</span></div>
          <span class="timer" data-role="timer">${icon('clock')}${remainingText(es)}</span>
          <button class="small-btn" type="button" data-act="sheet">答题卡</button>
        </div>
        <div class="progress"><div class="progress-fill" style="width:${pct}%"></div></div>
      </div>
      <div class="practice-body" data-role="card-wrap">
        ${renderCard(q, { selected: a.selected, submitted: false, revealed: false }, {
          mode: 'exam',
          headRight: `<button class="small-btn ${a.flagged ? 'active' : ''}" type="button" data-act="flag">${icon('flag')}${a.flagged ? '已标记' : '标记'}</button>`,
        })}
      </div>
      <div class="q-tip" style="text-align:center;margin-top:10px">已答 ${answeredCount} / ${n} 题 · 选中即保存</div>
      <div class="bottom-bar">
        <button class="btn btn-ghost" type="button" data-act="prev" ${es.idx === 0 ? 'disabled' : ''}>${icon('back')}上一题</button>
        <button class="btn btn-primary" type="button" data-act="${isLast ? 'submit' : 'next'}">${isLast ? '交卷' : '下一题'}</button>
      </div>`;
    document.body.classList.add('has-bottombar');

    const wrap = el.querySelector('[data-role="card-wrap"]');
    wrap.addEventListener('click', (e) => {
      const optBtn = e.target.closest('[data-opt]');
      if (!optBtn) return;
      const qq = currentQ();
      if (!qq) return;
      const ans = getAns(qq.id);
      const label = optBtn.getAttribute('data-opt');
      if (qq.type === 'multiple') {
        const i = ans.selected.indexOf(label);
        if (i >= 0) ans.selected.splice(i, 1);
        else ans.selected.push(label);
      } else {
        ans.selected = [label];
      }
      persist();
      render();
    });
    wrap.addEventListener('input', (e) => {
      const input = e.target.closest('[data-input]');
      if (!input) return;
      const qq = currentQ();
      if (!qq) return;
      getAns(qq.id).selected = [input.value];
      persist();
    });
    tick();
  }

  function openSheet() {
    const cells = es.queue.map((qid, i) => {
      const q = state.qById.get(qid);
      const aa = es.answers[qid];
      const answered = aa && (aa.selected || []).some((x) => String(x || '').trim());
      const flagged = aa && aa.flagged;
      return `<button type="button" class="sheet-cell ${answered ? 'answered' : ''} ${flagged ? 'flagged' : ''} ${i === es.idx ? 'current' : ''}" data-jump="${i}">${i + 1}</button>`;
    }).join('');
    openModal({
      title: `答题卡（已答 ${es.queue.filter((id) => { const aa = es.answers[id]; return aa && (aa.selected || []).some((x) => String(x || '').trim()); }).length} / ${total()}）`,
      body: `<div class="sheet-grid">${cells}</div>
        <div class="sheet-legend"><span><i class="legend-dot done"></i>已作答</span><span><i class="legend-dot flag"></i>已标记</span><span><i class="legend-dot cur"></i>当前题</span></div>`,
      footer: `<button class="btn btn-ghost" type="button" data-close>继续答题</button><button class="btn btn-primary" type="button" data-act="submit">交卷</button>`,
      onMount(modal, close) {
        modal.addEventListener('click', (e) => {
          const cell = e.target.closest('[data-jump]');
          if (cell) {
            es.idx = Number(cell.getAttribute('data-jump'));
            persist();
            close();
            render();
            return;
          }
          if (e.target.closest('[data-act="submit"]')) {
            close();
            submit(false);
          }
        });
      },
    });
  }

  async function submit(auto = false) {
    if (submitting || es.submitted) return;
    const unanswered = es.queue.filter((qid) => {
      const q = state.qById.get(qid);
      if (!q) return false;
      const aa = es.answers[qid];
      return !(aa && (aa.selected || []).some((x) => String(x || '').trim()));
    }).length;
    if (!auto) {
      const ok = await confirmDialog({
        title: '交卷',
        message: unanswered
          ? `还有 ${unanswered} 题未作答。交卷后客观题自动判分，答错（含未作答）的题会进入错题本。确定交卷吗？`
          : '确定交卷吗？交卷后不能再修改答案。',
        okText: '确定交卷',
      });
      if (!ok) return;
    }
    submitting = true;
    if (timerId) clearInterval(timerId);
    try {
      const now = Date.now();
      const items = [];
      let objective = 0, correctCount = 0, selfCount = 0, answered = 0;
      for (const qid of es.queue) {
        const q = state.qById.get(qid);
        if (!q) continue;
        const selected = (es.answers[qid] && es.answers[qid].selected) || [];
        const hasAns = selected.some((x) => String(x || '').trim());
        if (hasAns) answered++;
        if (isSubjective(q.type) || !hasAnswer(q)) {
          selfCount++;
          items.push({ qid, selected, correct: null, self: true });
          continue;
        }
        objective++;
        const correct = judgeAnswer(q, selected);
        if (correct) correctCount++;
        items.push({ qid, selected, correct });
        try {
          await recordAttempt({ questionId: qid, mode: 'exam', answer: JSON.stringify(selected), correct, elapsedMs: 0 });
        } catch (err) { console.warn(err); }
        if (!correct) {
          try { await markWrong(qid); } catch (err) { console.warn(err); }
        }
      }
      const score = objective ? Math.round((correctCount / objective) * 100) : 0;
      const record = {
        id: uid('exam'),
        bankId: es.bankId,
        title: es.title,
        durationMin: es.durationMin,
        startedAt: es.startedAt,
        submittedAt: now,
        durationMs: now - es.startedAt,
        total: items.length,
        objective,
        selfCount,
        answered,
        correctCount,
        score,
        items,
      };
      await saveExam(record);
      es.submitted = true;
      clearExam();
      location.hash = `#/exam/result?id=${record.id}`;
    } catch (err) {
      console.error(err);
      submitting = false;
      toast('交卷失败：' + ((err && err.message) || err), 'bad');
      timerId = setInterval(tick, 500);
    }
  }

  const onClick = async (e) => {
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.getAttribute('data-act');
    if (act === 'exit') {
      persist();
      const ok = await confirmDialog({
        title: '暂时退出考试',
        message: '退出后计时不会暂停，考试进度会保留；可以从首页或考试设置页继续作答。',
        okText: '退出到首页',
        cancelText: '继续答题',
      });
      if (ok) {
        location.hash = '#/home';
      }
      return;
    }
    if (act === 'sheet') {
      openSheet();
    } else if (act === 'flag') {
      const qq = currentQ();
      if (!qq) return;
      const aa = getAns(qq.id);
      aa.flagged = !aa.flagged;
      persist();
      render();
    } else if (act === 'prev') {
      if (es.idx > 0) {
        es.idx -= 1;
        persist();
        render();
        window.scrollTo(0, 0);
      }
    } else if (act === 'next') {
      if (es.idx + 1 < total()) {
        es.idx += 1;
        persist();
        render();
        window.scrollTo(0, 0);
      }
    } else if (act === 'submit') {
      submit(false);
    }
  };

  el.addEventListener('click', onClick);
  render();
  timerId = setInterval(tick, 500);

  return () => {
    if (timerId) clearInterval(timerId);
    el.removeEventListener('click', onClick);
    document.body.classList.remove('has-bottombar');
  };
}

/* ============================== 成绩报告 ============================== */
export async function mountResult(el, ctx) {
  let record = null;
  if (ctx.query.id) {
    record = await getExam(ctx.query.id);
  }
  if (!record) {
    const list = await listExams();
    record = list[0] || null;
  }
  if (!record) {
    el.innerHTML = `${pageHeader({ title: '考试报告', back: '#/home' })}
      ${emptyState({ iconName: 'exam', title: '还没有考试记录', desc: '完成一场模拟考试后，这里会显示得分、用时与错题回顾。', action: `<a class="btn btn-primary" href="#/exam/setup">去考试</a>` })}`;
    return;
  }

  const missing = record.items.some((it) => !state.qById.has(it.qid));
  const wrongItems = record.items.filter((it) => it.correct === false);
  const rows = record.items.map((it, i) => {
    const q = state.qById.get(it.qid);
    if (!q) return '';
    const cls = it.correct === true ? 'ok' : (it.correct === null ? 'self' : '');
    const mark = it.correct === true ? '✓' : (it.correct === null ? '自' : '✕');
    const meta = it.correct === null
      ? (isSubjective(q.type) ? '自评题 · 点开对照参考答案' : '原卷未提供标准答案 · 点开看解析')
      : `你的答案：${escapeHtml(userAnswerText(q, it.selected))} · 正确答案：${escapeHtml(truncate(answerText(q), 26))}`;
    return `<div class="res-item" data-qid="${escapeHtml(q.id)}">
      <div class="res-idx ${cls}">${mark}</div>
      <div class="res-item-main">
        <div class="res-item-stem">${escapeHtml(truncate(q.stemText, 44))}</div>
        <div class="res-item-meta">${i + 1}. ${meta}</div>
      </div>
    </div>`;
  }).join('');

  el.innerHTML = `
    ${pageHeader({ title: '考试报告', back: '#/home', subtitle: escapeHtml(record.title || '模拟考试') })}
    <div class="card result-hero">
      <div class="score-big">${record.score}<small>分</small></div>
      <div class="score-label">客观题得分率 · ${escapeHtml(fmtDateTime(record.submittedAt))}</div>
      <div class="result-stats">
        <div class="finish-stat"><b>${record.correctCount}/${record.objective}</b><span>客观题答对</span></div>
        <div class="finish-stat"><b>${escapeHtml(fmtMs(record.durationMs))}</b><span>用时</span></div>
        <div class="finish-stat"><b>${record.answered}/${record.total}</b><span>已作答</span></div>
      </div>
      ${record.selfCount ? `<div class="q-tip" style="margin-top:10px">含 ${record.selfCount} 道不参与自动判分的题（简答 / 名词解释 / 原卷无标准答案），请点开对照参考答案自评。</div>` : ''}
      <div class="finish-btns" style="margin-top:16px">
        ${wrongItems.length ? `<a class="btn btn-primary btn-lg btn-block" href="#/practice?mode=wrong&fresh=1">${icon('wrong')}重做错题（错题本未掌握）</a>` : ''}
        <a class="btn btn-outline btn-lg btn-block" href="#/exam/setup?bank=${encodeURIComponent(record.bankId || '')}">${icon('exam')}再考一次</a>
        <a class="btn btn-ghost btn-lg btn-block" href="#/home">返回首页</a>
      </div>
    </div>
    <div class="section-title">逐题回顾<a class="link" href="#/wrong">去错题本 ›</a></div>
    <div class="card" style="padding:4px 16px">
      ${rows || '<div class="q-tip" style="text-align:center;padding:14px 0">题目已被删除，无法回顾</div>'}
    </div>
    ${missing ? '<div class="home-note">部分题目所属题库已被删除，仅显示仍存在的题目。</div>' : ''}`;

  const onClick = (e) => {
    const item = e.target.closest('.res-item[data-qid]');
    if (item) location.hash = `#/q/${item.getAttribute('data-qid')}?from=exam`;
  };
  el.addEventListener('click', onClick);
  return () => el.removeEventListener('click', onClick);
}
