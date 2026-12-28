// 首页：数据总览、继续练习、快捷入口、题库列表
import { state, loadPractice, loadExam, listWrong, clearAllData } from '../store.js';
import { icon, toast, confirmDialog, openFormatHelp } from '../ui.js';
import { escapeHtml } from '../util.js';
import { pickHtmlFiles, loadSample } from '../importer.js';

export const PRACTICE_MODE_LABEL = {
  seq: '顺序练习',
  type: '题型练习',
  wrong: '错题重做',
};

export function practiceSummary(session) {
  if (!session) return '';
  const labels = { seq: '顺序练习', type: '题型练习', wrong: '错题重做' };
  return `${labels[session.mode] || '练习'} · ${session.title || ''}`;
}

export function mount(el, ctx) {
  function render() {
    const totalQ = state.questions.length;
    const bankCount = state.banks.length;
    const wrongActive = listWrong().filter((w) => !w.mastered).length;
    const noteCount = state.notes.length;
    const ps = loadPractice();
    const es = loadExam();

    const continueExam = es
      ? `<div class="continue-card" data-act="go" data-href="#/exam/run">
          <div class="continue-ic" style="background:#FFF3DE;color:#A9640B">${icon('clock')}</div>
          <div class="continue-main">
            <div class="continue-title">继续考试：${escapeHtml(es.title || '模拟考试')}</div>
            <div class="continue-sub">已答 ${Object.keys(es.answers || {}).length} / ${es.queue.length} 题 · 计时仍在进行</div>
          </div>
          <span class="ic-arrow">${icon('right')}</span>
        </div>`
      : '';

    const continuePractice = (ps && !ps.done)
      ? `<div class="continue-card" data-act="go" data-href="#/practice?resume=1">
          <div class="continue-ic">${icon('play')}</div>
          <div class="continue-main">
            <div class="continue-title">继续${escapeHtml(practiceSummary(ps))}</div>
            <div class="continue-sub">进度 ${Math.min(ps.idx + 1, ps.queue.length)} / ${ps.queue.length} 题</div>
          </div>
          <span class="ic-arrow">${icon('right')}</span>
        </div>`
      : (ps && ps.done
        ? `<div class="continue-card" data-act="go" data-href="#/practice?result=1">
            <div class="continue-ic" style="background:#E5F4EB;color:#1E8A5B">${icon('check')}</div>
            <div class="continue-main">
              <div class="continue-title">查看上次练习结果</div>
              <div class="continue-sub">${escapeHtml(practiceSummary(ps))} · 已完成</div>
            </div>
            <span class="ic-arrow">${icon('right')}</span>
          </div>`
        : '');

    const onboarding = bankCount === 0
      ? `<div class="card import-card">
          <h3>先导入一份题库</h3>
          <p>支持规范 v1 的 HTML 题库，也能识别常见的「1. 题干 / A. 选项 / 答案：A / 解析：…」手写 HTML。文件只在本机解析，不会上传。</p>
          <div class="import-btns">
            <button class="btn btn-primary" type="button" data-act="import">${icon('upload')}上传 HTML 文件</button>
            <button class="btn btn-ghost" type="button" data-act="sample">${icon('spark')}载入示例题库</button>
            <button class="btn btn-ghost" type="button" data-act="help">${icon('info')}格式说明</button>
          </div>
        </div>`
      : '';

    const quick = [
      { act: 'seq', ic: 'play', cls: '', title: '顺序练习', sub: '按题库顺序' },
      { act: 'type', ic: 'target', cls: 'c2', title: '题型练习', sub: '按题型筛选' },
      { act: 'exam', ic: 'exam', cls: 'c3', title: '模拟考试', sub: '计时组卷' },
      { act: 'search', ic: 'search', cls: 'c4', title: '搜索题目', sub: '题干与选项' },
      { act: 'wrong', ic: 'wrong', cls: 'c5', title: '错题本', sub: wrongActive ? `${wrongActive} 题待复习` : '暂无错题' },
      { act: 'notes', ic: 'edit', cls: 'c6', title: '笔记', sub: noteCount ? `${noteCount} 条` : '随手记' },
    ];
    const quickHtml = quick.map((q) => `<button class="quick-item" type="button" data-act="${q.act}">
        <span class="quick-ic ${q.cls}">${icon(q.ic)}</span>
        <b>${q.title}</b><span>${escapeHtml(q.sub)}</span>
      </button>`).join('');

    const bankRows = state.banks.slice(0, 3).map((b) => `<div class="bank-row" data-act="go" data-href="#/bank/${b.id}">
        <div class="quick-ic">${icon('bank')}</div>
        <div class="bank-row-main">
          <div class="bank-row-name">${escapeHtml(b.name)}</div>
          <div class="bank-row-meta"><span>${b.count} 题</span><span>${b.chapters && b.chapters.length ? b.chapters.length + ' 章' : '未分章'}</span></div>
        </div>
        <span class="muted">${icon('right')}</span>
      </div>`).join('');

    el.innerHTML = `
      <section class="hero">
        <div class="hero-brand">${icon('spark')} 题炼 · 离线刷题</div>
        <div class="hero-title">把题库装进口袋</div>
        <div class="hero-sub">导入 HTML、搜题、刷题、错题本与模拟考试，全程离线</div>
        <div class="hero-stats">
          <div class="hero-stat"><b>${bankCount}</b><span>题库</span></div>
          <div class="hero-stat"><b>${totalQ}</b><span>题目</span></div>
          <div class="hero-stat"><b>${wrongActive}</b><span>待复习错题</span></div>
          <div class="hero-stat"><b>${noteCount}</b><span>笔记</span></div>
        </div>
      </section>
      ${continueExam}
      ${continuePractice}
      ${onboarding}
      <div class="section-title">开始学习</div>
      <div class="quick-grid">${quickHtml}</div>
      ${bankCount ? `<div class="section-title">我的题库<a class="link" href="#/banks">全部 ${bankCount} 个 ›</a></div>${bankRows}` : ''}
      <div class="home-foot">
        ${bankCount ? `<button class="btn btn-ghost btn-mini" type="button" data-act="import">${icon('upload')}导入题库</button>` : ''}
        <button class="btn btn-ghost btn-mini" type="button" data-act="help">${icon('info')}格式说明</button>
        ${bankCount || noteCount ? `<button class="btn btn-mini btn-danger" type="button" data-act="clear">${icon('trash')}清空数据</button>` : ''}
      </div>
      <div class="home-note">数据只保存在这台设备上 · 当前版本 v1.2</div>`;

    el.querySelectorAll('.quick-item').forEach((btn) => {
      btn.classList.add('quick-item');
    });
  }

  const onClick = async (e) => {
    const go = e.target.closest('[data-act="go"]');
    if (go) {
      location.hash = go.getAttribute('data-href');
      return;
    }
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.getAttribute('data-act');
    const hasBank = state.banks.length > 0;
    const firstBank = state.banks[0];

    if (act === 'import') {
      pickHtmlFiles(() => ctx.refresh());
    } else if (act === 'sample') {
      loadSample(() => ctx.refresh());
    } else if (act === 'help') {
      openFormatHelp();
    } else if (act === 'seq') {
      if (!hasBank) return toast('请先导入题库');
      location.hash = `#/practice?bank=${firstBank.id}&mode=seq`;
    } else if (act === 'type') {
      if (!hasBank) return toast('请先导入题库');
      location.hash = `#/bank/${firstBank.id}?focus=type`;
    } else if (act === 'exam') {
      if (!hasBank) return toast('请先导入题库');
      location.hash = `#/exam/setup?bank=${firstBank.id}`;
    } else if (act === 'search') {
      location.hash = '#/search';
    } else if (act === 'wrong') {
      location.hash = '#/wrong';
    } else if (act === 'notes') {
      location.hash = '#/notes';
    } else if (act === 'clear') {
      const ok = await confirmDialog({
        title: '清空所有数据',
        message: '会删除全部题库、错题本、笔记、作答记录与考试记录，且无法恢复。确定继续吗？',
        okText: '全部清空',
        danger: true,
      });
      if (!ok) return;
      await clearAllData();
      toast('已清空', 'ok');
      ctx.refresh();
    }
  };

  render();
  el.addEventListener('click', onClick);
  return () => el.removeEventListener('click', onClick);
}
