// 搜索页：题干与选项一起搜，命中高亮，点结果看答案与解析
import { state, bankById } from '../store.js';
import { icon, pageHeader, emptyState } from '../ui.js';
import { escapeHtml, typeLabel, snippet, debounce } from '../util.js';
import { search, parseQuery, highlight } from '../search.js';
import { optionsOf } from '../card.js';

export function mount(el, ctx) {
  let scope = ctx.query.bank && bankById(ctx.query.bank) ? ctx.query.bank : '';
  const initialQ = ctx.query.q || '';

  el.innerHTML = `
    ${pageHeader({ title: '搜索', subtitle: state.questions.length ? `题干与选项同时检索 · 共 ${state.questions.length} 题` : '先导入题库后即可搜索', big: true })}
    <div class="search-box">
      <span class="search-ic">${icon('search')}</span>
      <input class="search-input" type="search" data-role="q" placeholder="搜题干或选项，如：沸点、正戊烷、CH3Cl" value="${escapeHtml(initialQ)}" autocomplete="off" enterkeyhint="search">
      <button class="icon-btn search-clear hidden" type="button" data-role="clear" aria-label="清空">${icon('x')}</button>
    </div>
    <div class="toolbar" style="margin-top:10px">
      <select class="form-select" data-role="scope" style="height:40px;flex:1;font-size:13.5px;max-width:230px">
        <option value="">全部题库</option>
        ${state.banks.map((b) => `<option value="${b.id}" ${b.id === scope ? 'selected' : ''}>${escapeHtml(b.name)}（${b.count}）</option>`).join('')}
      </select>
    </div>
    <div class="search-meta" data-role="meta"></div>
    <div data-role="results"></div>`;

  const input = el.querySelector('[data-role="q"]');
  const clearBtn = el.querySelector('[data-role="clear"]');
  const scopeSel = el.querySelector('[data-role="scope"]');
  const metaEl = el.querySelector('[data-role="meta"]');
  const resultsEl = el.querySelector('[data-role="results"]');

  function syncHash(q) {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (scope) params.set('bank', scope);
    const qs = params.toString();
    history.replaceState(null, '', '#/search' + (qs ? '?' + qs : ''));
  }

  function renderResults() {
    const q = input.value.trim();
    clearBtn.classList.toggle('hidden', !q);
    syncHash(q);
    if (!q) {
      metaEl.innerHTML = '';
      resultsEl.innerHTML = state.questions.length
        ? emptyState({
            iconName: 'search',
            title: '搜题干，也搜选项',
            desc: '输入任意关键词，同时匹配题干与选项内容：搜「沸点」命中题干，搜「正戊烷」命中选项 A。点结果即可看答案与解析。',
          })
        : emptyState({
            iconName: 'bank',
            title: '题库还是空的',
            desc: '先到题库页导入 HTML 题库，再回来搜索。',
            action: `<a class="btn btn-primary" href="#/banks">去导入题库</a>`,
          });
      return;
    }
    const phrases = parseQuery(q);
    const hits = search(state.index, q, {
      filter: scope ? (d) => d.bankId === scope : undefined,
    });
    if (!hits.length) {
      metaEl.innerHTML = `<span>关键词「${escapeHtml(q)}」</span><span>0 条结果</span>`;
      resultsEl.innerHTML = emptyState({
        iconName: 'search',
        title: '没有找到相关题目',
        desc: '换个关键词，或把搜索范围切换为「全部题库」；多个关键词用空格分开表示同时满足。',
      });
      return;
    }
    const inStemCount = hits.filter((h) => h.inStem).length;
    const inOptCount = hits.filter((h) => !h.inStem).length;
    metaEl.innerHTML = `<span>关键词「${escapeHtml(q)}」</span><span>命中 ${hits.length} 题${inOptCount ? `（其中 ${inOptCount} 题来自选项）` : ''}${inStemCount ? '' : ''}</span>`;

    resultsEl.innerHTML = hits.map((h) => {
      const item = state.qById.get(h.id);
      if (!item) return '';
      const bank = bankById(item.bankId);
      const stemSnip = snippet(item.stemText, phrases, 30, 92);
      const optsHtml = h.options.map((label) => {
        const opt = optionsOf(item).find((o) => o.label === label);
        if (!opt) return '';
        const txt = snippet(opt.text, phrases, 22, 74);
        return `<div class="result-opt"><b>选项 ${escapeHtml(label)}</b><span>${highlight(txt, phrases)}</span></div>`;
      }).join('');
      return `<div class="result-card" data-qid="${escapeHtml(item.id)}">
        <div class="result-top">
          <span class="badge badge-${item.type}">${typeLabel(item.type)}</span>
          ${item.chapter ? `<span>${escapeHtml(item.chapter)}</span>` : ''}
          ${bank ? `<span>· ${escapeHtml(bank.name)}</span>` : ''}
        </div>
        <div class="result-stem">${highlight(stemSnip, phrases)}</div>
        ${optsHtml}
        <div class="result-foot">${icon('right')} 点一下看答案与解析${h.inStem ? ' · 题干命中' : ' · 选项命中'}</div>
      </div>`;
    }).join('');
  }

  const debounced = debounce(renderResults, 140);

  input.addEventListener('input', () => {
    clearBtn.classList.toggle('hidden', !input.value.trim());
    debounced();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      debounced.cancel();
      renderResults();
      input.blur();
    }
  });
  clearBtn.addEventListener('click', () => {
    input.value = '';
    renderResults();
    input.focus();
  });
  scopeSel.addEventListener('change', () => {
    scope = scopeSel.value;
    renderResults();
  });

  const onClick = (e) => {
    const card = e.target.closest('.result-card[data-qid]');
    if (!card) return;
    const qid = card.getAttribute('data-qid');
    const params = new URLSearchParams();
    params.set('q', input.value.trim());
    if (scope) params.set('bank', scope);
    location.hash = `#/q/${qid}?from=search&${params.toString()}`;
  };
  el.addEventListener('click', onClick);

  renderResults();
  if (!initialQ) {
    // 不自动聚焦，避免移动端一进页面就弹键盘
  }

  return () => {
    debounced.cancel();
    el.removeEventListener('click', onClick);
  };
}
