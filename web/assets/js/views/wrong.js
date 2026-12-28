// 错题本：自动收录的错题、掌握状态、错题重做入口
import { state, listWrong } from '../store.js';
import { icon, pageHeader, emptyState } from '../ui.js';
import { escapeHtml, typeLabel, timeAgo, truncate } from '../util.js';
import { bankById } from '../store.js';

export function mount(el, ctx) {
  let filter = 'all'; // all | active | mastered
  let sort = 'recent'; // recent | count

  function items() {
    let list = listWrong();
    if (filter === 'active') list = list.filter((w) => !w.mastered);
    if (filter === 'mastered') list = list.filter((w) => w.mastered);
    if (sort === 'count') list.sort((a, b) => (b.wrongCnt || 0) - (a.wrongCnt || 0) || (b.lastWrongAt || 0) - (a.lastWrongAt || 0));
    return list;
  }

  function render() {
    const all = listWrong();
    const active = all.filter((w) => !w.mastered);
    const list = items();

    const rows = list.map((w) => {
      const q = w.q;
      const bank = bankById(q.bankId);
      return `<div class="list-item" data-qid="${escapeHtml(q.id)}">
        <div class="list-item-top">
          <span class="badge badge-${q.type}">${typeLabel(q.type)}</span>
          ${q.chapter ? `<span>${escapeHtml(q.chapter)}</span>` : ''}
          ${w.mastered ? `<span class="badge badge-ok">已掌握</span>` : ''}
        </div>
        <div class="list-item-stem">${escapeHtml(truncate(q.stemText, 72))}</div>
        <div class="list-item-foot">
          <span>错 ${w.wrongCnt || 1} 次</span>
          <span class="dot-sep">最近 ${escapeHtml(timeAgo(w.lastWrongAt))}</span>
          ${bank ? `<span class="dot-sep">${escapeHtml(bank.name)}</span>` : ''}
        </div>
      </div>`;
    }).join('');

    el.innerHTML = `
      ${pageHeader({ title: '错题本', subtitle: `共 ${all.length} 题 · 未掌握 ${active.length} 题`, big: true })}
      ${all.length ? `
        <div class="toolbar">
          <div class="chip-scroll">
            <button class="chip ${filter === 'all' ? 'active' : ''}" type="button" data-filter="all">全部 ${all.length}</button>
            <button class="chip ${filter === 'active' ? 'active' : ''}" type="button" data-filter="active">未掌握 ${active.length}</button>
            <button class="chip ${filter === 'mastered' ? 'active' : ''}" type="button" data-filter="mastered">已掌握 ${all.length - active.length}</button>
          </div>
          <select class="form-select" style="height:36px;width:auto;font-size:12.5px;padding:0 8px" data-role="sort">
            <option value="recent" ${sort === 'recent' ? 'selected' : ''}>最近错误</option>
            <option value="count" ${sort === 'count' ? 'selected' : ''}>错误次数</option>
          </select>
        </div>
        ${active.length ? `<a class="btn btn-primary btn-lg btn-block" style="margin-bottom:12px" href="#/practice?mode=wrong&fresh=1">${icon('play')}错题重做（未掌握 ${active.length} 题）</a>` : `<div class="card" style="text-align:center;font-size:13.5px;color:var(--muted)">${icon('check')} 未掌握的错题已清空，可以把「已掌握」的题取消标记后再练</div>`}
        ${rows || emptyState({ iconName: 'wrong', title: '这个分类下没有错题', desc: '切换上方筛选看看其他分类。' })}
      ` : emptyState({
        iconName: 'wrong',
        title: '错题本还是空的',
        desc: '练习或考试中答错的题会自动出现在这里；答错时的作答记录、错误次数与最近错误时间都会保存。',
        action: `<a class="btn btn-primary" href="#/home">去开始练习</a><a class="btn btn-ghost" href="#/banks">题库</a>`,
      })}`;
  }

  const onClick = (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) {
      filter = f.getAttribute('data-filter');
      render();
      return;
    }
    const item = e.target.closest('.list-item[data-qid]');
    if (item) {
      location.hash = `#/q/${item.getAttribute('data-qid')}?from=wrong`;
    }
  };
  const onChange = (e) => {
    if (e.target.matches('[data-role="sort"]')) {
      sort = e.target.value;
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
