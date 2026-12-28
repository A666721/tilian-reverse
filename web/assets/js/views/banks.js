// 题库列表页
import { state, deleteBank } from '../store.js';
import { icon, pageHeader, emptyState, toast, confirmDialog, openFormatHelp } from '../ui.js';
import { escapeHtml, fmtDateTime, typeLabel, TYPE_ORDER } from '../util.js';
import { pickHtmlFiles, loadSample } from '../importer.js';

export function mount(el, ctx) {
  function render() {
    const list = state.banks;
    const rows = list.map((b) => `
      <div class="bank-row" data-href="#/bank/${b.id}">
        <div class="quick-ic">${icon('bank')}</div>
        <div class="bank-row-main">
          <div class="bank-row-name">${escapeHtml(b.name)}</div>
          <div class="bank-row-meta">
            <span>${b.count} 题</span>
            <span>${b.chapters && b.chapters.length ? b.chapters.length + ' 章' : '未分章'}</span>
            <span>${escapeHtml(fmtDateTime(b.createdAt).slice(0, 10))} 导入</span>
          </div>
          <div class="bank-row-meta" style="margin-top:6px;gap:4px">${TYPE_ORDER.filter((t) => b.typeCounts && b.typeCounts[t]).map((t) => `<span class="badge badge-${t}">${typeLabel(t)} ${b.typeCounts[t]}</span>`).join('')}</div>
        </div>
        <button class="small-btn del-btn" type="button" data-del="${b.id}" aria-label="删除题库">${icon('trash')}删除</button>
      </div>`).join('');

    el.innerHTML = `
      ${pageHeader({ title: '题库', subtitle: `共 ${list.length} 个题库 · ${state.questions.length} 道题`, big: true })}
      <div class="card import-card">
        <h3>导入 HTML 题库</h3>
        <p>选择本机的 .html 文件（可多选），解析后先预览再入库；文件只在本机处理。</p>
        <div class="import-btns">
          <button class="btn btn-primary" type="button" data-act="import">${icon('upload')}上传 HTML</button>
          <button class="btn btn-ghost" type="button" data-act="sample">${icon('spark')}示例题库</button>
          <button class="btn btn-ghost" type="button" data-act="help">${icon('info')}格式说明</button>
        </div>
      </div>
      ${list.length ? rows : emptyState({
        iconName: 'bank',
        title: '还没有题库',
        desc: '上传一个 HTML 题库文件，或先载入示例题库体验全部功能。',
        action: `<button class="btn btn-primary" type="button" data-act="import">上传 HTML</button><button class="btn btn-ghost" type="button" data-act="sample">载入示例题库</button>`,
      })}`;
  }

  const onClick = async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      const id = del.getAttribute('data-del');
      const bank = state.banks.find((b) => b.id === id);
      if (!bank) return;
      const ok = await confirmDialog({
        title: '删除题库',
        message: `将删除「${bank.name}」及其 ${bank.count} 道题，并一并删除这些题的错题记录与笔记，无法恢复。`,
        okText: '删除',
        danger: true,
      });
      if (!ok) return;
      await deleteBank(id);
      toast('已删除题库', 'ok');
      render();
      return;
    }
    const actEl = e.target.closest('[data-act]');
    if (actEl) {
      const act = actEl.getAttribute('data-act');
      if (act === 'import') pickHtmlFiles(() => render());
      else if (act === 'sample') loadSample(() => render());
      else if (act === 'help') openFormatHelp();
      return;
    }
    const row = e.target.closest('.bank-row[data-href]');
    if (row) location.hash = row.getAttribute('data-href');
  };

  render();
  el.addEventListener('click', onClick);
  return () => el.removeEventListener('click', onClick);
}
