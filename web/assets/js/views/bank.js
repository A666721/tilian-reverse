// 题库详情：开始顺序练习 / 题型练习 / 模拟考试 / 搜索本题库
import { state, bankById, questionsOfBank, loadPractice, loadExam, clearPractice } from '../store.js';
import { icon, pageHeader, toast, confirmDialog, openModal, emptyState } from '../ui.js';
import { escapeHtml, fmtDateTime, typeLabel, TYPE_ORDER } from '../util.js';

export function mount(el, ctx) {
  const bankId = ctx.params[0];
  const bank = bankById(bankId);

  if (!bank) {
    el.innerHTML = `${pageHeader({ title: '题库详情', back: '#/banks' })}
      ${emptyState({ iconName: 'info', title: '题库不存在或已删除', action: `<a class="btn btn-primary" href="#/banks">回到题库</a>` })}`;
    return;
  }

  const all = questionsOfBank(bankId);
  const wrongInBank = all.filter((q) => state.wrong.has(q.id)).length;

  function seqSession() {
    const ps = loadPractice();
    return ps && !ps.done && ps.mode === 'seq' && ps.bankId === bankId ? ps : null;
  }

  function render() {
    const ps = seqSession();
    const types = TYPE_ORDER.filter((t) => bank.typeCounts && bank.typeCounts[t]);
    const chapters = bank.chapters || [];

    el.innerHTML = `
      ${pageHeader({ title: '题库详情', back: '#/banks', right: `<button class="icon-btn" type="button" data-act="delete" aria-label="删除题库">${icon('trash')}</button>` })}
      <div class="bank-hero">
        <h2>${escapeHtml(bank.name)}</h2>
        <div class="src">${escapeHtml(bank.sourceFile || '')}${bank.sourceFile ? ' · ' : ''}${escapeHtml(fmtDateTime(bank.createdAt))} 导入 · ${bank.adapter === 'native-v1' ? '规范 v1' : '通用识别'}</div>
        <div class="detail-stats">
          <div class="detail-stat"><b>${bank.count}</b><span>总题数</span></div>
          <div class="detail-stat"><b>${chapters.length}</b><span>章节</span></div>
          <div class="detail-stat"><b>${wrongInBank}</b><span>错题</span></div>
          <div class="detail-stat"><b>${types.length}</b><span>题型</span></div>
        </div>
        <div class="chip-row" style="margin-top:12px">${types.map((t) => `<span class="chip" style="pointer-events:none">${typeLabel(t)} ${bank.typeCounts[t]}</span>`).join('')}</div>
      </div>

      <div class="action-row" data-act="seq">
        <div class="quick-ic">${icon('play')}</div>
        <div class="action-row-main">
          <div class="action-row-title">顺序练习</div>
          <div class="action-row-sub">${ps ? `继续上次进度：第 ${Math.min(ps.idx + 1, ps.queue.length)} / ${ps.queue.length} 题` : '按题库原始顺序逐题作答，断点自动保存'}</div>
        </div>
        <span class="muted">${icon('right')}</span>
      </div>
      <div class="action-row" data-act="type">
        <div class="quick-ic c2">${icon('target')}</div>
        <div class="action-row-main">
          <div class="action-row-title">题型练习</div>
          <div class="action-row-sub">按题型（单选 / 多选 / 判断 / 填空 / 简答）与章节抽题</div>
        </div>
        <span class="muted">${icon('right')}</span>
      </div>
      <div class="action-row" data-act="exam">
        <div class="quick-ic c3">${icon('exam')}</div>
        <div class="action-row-main">
          <div class="action-row-title">模拟考试</div>
          <div class="action-row-sub">随机组卷 · 计时 · 答题卡 · 交卷判分</div>
        </div>
        <span class="muted">${icon('right')}</span>
      </div>
      <div class="action-row" data-act="search">
        <div class="quick-ic c4">${icon('search')}</div>
        <div class="action-row-main">
          <div class="action-row-title">搜索本题库</div>
          <div class="action-row-sub">搜题干与选项，点结果直接看答案与解析</div>
        </div>
        <span class="muted">${icon('right')}</span>
      </div>
      ${ps ? `<div class="q-tip" style="text-align:center;margin-top:6px"><a href="javascript:void(0)" data-act="restartSeq">从头开始顺序练习</a></div>` : ''}
      <button class="btn btn-danger btn-block" type="button" data-act="delete" style="margin-top:18px">${icon('trash')}删除这个题库</button>
      <div class="home-note">删除会同时清掉该题库的错题记录与笔记，操作前会再次确认</div>`;

    // 记录点击时的题库快照（防止列表刷新后引用失效）
    el.querySelectorAll('.action-row').forEach((row) => row.setAttribute('data-bank', bankId));
  }

  function openTypePicker() {
    const types = TYPE_ORDER.filter((t) => bank.typeCounts && bank.typeCounts[t]);
    const chapters = bank.chapters || [];
    const maxCount = bank.count;
    const body = `
      <div class="form-row">
        <div class="form-label">选择题型 <small>可多选</small></div>
        <div class="type-check" data-role="types">
          ${types.map((t) => `<label><input type="checkbox" value="${t}" checked><span class="chip">${typeLabel(t)} · ${bank.typeCounts[t]}</span></label>`).join('')}
        </div>
      </div>
      ${chapters.length ? `<div class="form-row">
        <div class="form-label">章节范围</div>
        <select class="form-select" data-role="chapter">
          <option value="">全部章节</option>
          ${chapters.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
        </select>
      </div>` : ''}
      <div class="form-row">
        <div class="form-label">题量 <small>最多 ${maxCount} 题</small></div>
        <div class="num-row">
          <input class="form-input num-input" type="number" min="1" max="${maxCount}" value="${Math.min(20, maxCount)}" data-role="count" inputmode="numeric">
          <span class="muted">题</span>
        </div>
      </div>`;
    const footer = `<button class="btn btn-ghost" type="button" data-close>取消</button>
      <button class="btn btn-primary" type="button" data-role="start">开始练习</button>`;
    openModal({
      title: '题型练习',
      body,
      footer,
      onMount(modal, close) {
        modal.querySelector('[data-role="start"]').addEventListener('click', () => {
          const checked = Array.from(modal.querySelectorAll('[data-role="types"] input:checked')).map((i) => i.value);
          if (!checked.length) {
            toast('至少选择一种题型');
            return;
          }
          const countInput = modal.querySelector('[data-role="count"]');
          let count = parseInt(countInput.value, 10);
          if (!Number.isFinite(count) || count < 1) count = 1;
          if (count > maxCount) count = maxCount;
          const chapterEl = modal.querySelector('[data-role="chapter"]');
          const chapter = chapterEl ? chapterEl.value : '';
          const params = new URLSearchParams({ bank: bankId, mode: 'type', types: checked.join(','), count: String(count) });
          if (chapter) params.set('chapter', chapter);
          close();
          location.hash = `#/practice?${params.toString()}`;
        });
      },
    });
  }

  const onClick = async (e) => {
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.getAttribute('data-act');
    if (act === 'seq') {
      const ps = seqSession();
      location.hash = ps ? '#/practice?resume=1' : `#/practice?bank=${bankId}&mode=seq`;
    } else if (act === 'restartSeq') {
      const ok = await confirmDialog({ title: '从头开始', message: '将放弃当前顺序练习进度，从第 1 题重新开始。', okText: '从头开始' });
      if (!ok) return;
      clearPractice();
      location.hash = `#/practice?bank=${bankId}&mode=seq&fresh=1`;
    } else if (act === 'type') {
      openTypePicker();
    } else if (act === 'exam') {
      location.hash = `#/exam/setup?bank=${bankId}`;
    } else if (act === 'search') {
      location.hash = `#/search?bank=${bankId}`;
    } else if (act === 'delete') {
      const ok = await confirmDialog({
        title: '删除题库',
        message: `将删除「${bank.name}」及其 ${bank.count} 道题，并一并删除错题记录与笔记，无法恢复。`,
        okText: '删除',
        danger: true,
      });
      if (!ok) return;
      const { deleteBank } = await import('../store.js');
      await deleteBank(bankId);
      toast('已删除题库', 'ok');
      location.hash = '#/banks';
    }
  };

  render();
  el.addEventListener('click', onClick);
  if (ctx.query.focus === 'type') {
    setTimeout(openTypePicker, 60);
  }
  return () => el.removeEventListener('click', onClick);
}
