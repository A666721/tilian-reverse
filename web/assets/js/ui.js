// UI 基础件：图标、Toast、弹窗、确认框、空状态、格式说明
import { escapeHtml } from './util.js';

const ICON_PATHS = {
  home: '<path d="M3 10.8 12 3.5l9 7.3"/><path d="M5.5 9.5V20h13V9.5"/><path d="M9.8 20v-5.2h4.4V20"/>',
  bank: '<path d="M12 3.2 3.2 8 12 12.8 20.8 8 12 3.2Z"/><path d="M3.2 12 12 16.8 20.8 12"/><path d="M3.2 16 12 20.8 20.8 16"/>',
  search: '<circle cx="11" cy="11" r="6.8"/><path d="m16.2 16.2 4.3 4.3"/>',
  wrong: '<path d="M6 3.5h8.2L19 8.3V20.5H6z"/><path d="M14 3.5v5h5"/><path d="m9.2 12.2 5.6 5.6M14.8 12.2l-5.6 5.6"/>',
  notes: '<path d="M5 4.5h14v15H5z"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16h4.5"/>',
  back: '<path d="M15 5 8 12l7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5"/><path d="M5 19.5h14"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  flag: '<path d="M6 21V4"/><path d="M6 4.5h11l-2.2 3.8L17 12H6"/>',
  check: '<path d="m5 12.5 4.6 4.6L19 7.2"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.2h5V7"/><path d="M7 7l.9 12.8h8.2L17 7"/>',
  edit: '<path d="M4.5 19.5h4L19.5 8.5l-4-4L4.5 15.5z"/><path d="m13.5 6.5 4 4"/>',
  play: '<path d="M8 5.2v13.6L19 12 8 5.2Z" fill="currentColor" stroke="none"/>',
  exam: '<path d="M7 4.5h10v3H7z"/><path d="M7 6H5v14.5h14V6h-2"/><path d="M8.5 12h7M8.5 15.5h4.5"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.4"/>',
  book: '<path d="M4.5 5.5c2.5-.8 5-.6 7.5 1 2.5-1.6 5-1.8 7.5-1v13c-2.5-.8-5-.6-7.5 1-2.5-1.6-5-1.8-7.5-1z"/><path d="M12 6.5v13"/>',
  download: '<path d="M12 5v11M7.5 12 12 16.5 16.5 12"/><path d="M5 19.5h14"/>',
  spark: '<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18.5l-1.8-5.9L4.5 10.8 10.2 9 12 3.5Z"/>',
};

export function icon(name, cls = '') {
  const path = ICON_PATHS[name] || '';
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

/* ---------------- Toast ---------------- */
export function toast(message, type = 'info', ms = 2200) {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    document.body.appendChild(root);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 220);
  }, ms);
}

/* ---------------- Modal ---------------- */
export function openModal({ title = '', body = '', footer = '', onMount = null, dismissible = true, sheet = true, className = '' }) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `<div class="modal ${sheet ? 'modal-sheet' : 'modal-center'} ${className}" role="dialog" aria-modal="true">
    <div class="modal-head">
      <div class="modal-title">${escapeHtml(title)}</div>
      <button class="icon-btn" type="button" data-close aria-label="关闭">${icon('x')}</button>
    </div>
    <div class="modal-body">${body}</div>
    ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
  </div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('show'));

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    wrap.classList.remove('show');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => wrap.remove(), 200);
  };
  const onKey = (e) => { if (e.key === 'Escape' && dismissible) close(); };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap && dismissible) close();
    if (e.target.closest('[data-close]')) close();
  });
  const modalEl = wrap.querySelector('.modal');
  if (onMount) onMount(modalEl, close);
  return { el: modalEl, close };
}

export function confirmDialog({ title = '请确认', message = '', okText = '确定', cancelText = '取消', danger = false } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => { if (settled) return; settled = true; resolve(val); };
    const m = openModal({
      title,
      sheet: false,
      body: `<p class="confirm-msg">${escapeHtml(message)}</p>`,
      footer: `<button class="btn btn-ghost" type="button" data-act="cancel">${escapeHtml(cancelText)}</button>
               <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-act="ok">${escapeHtml(okText)}</button>`,
      onMount(el, close) {
        el.addEventListener('click', (e) => {
          const act = e.target.closest('[data-act]');
          if (!act) return;
          done(act.dataset.act === 'ok');
          close();
        });
        const backdrop = el.parentElement;
        const obs = new MutationObserver(() => {
          if (!document.body.contains(backdrop)) { done(false); obs.disconnect(); }
        });
        obs.observe(document.body, { childList: true });
      },
    });
    return m;
  });
}

/* ---------------- 页面头部与空状态 ---------------- */
export function pageHeader({ title = '', subtitle = '', back = '', right = '', big = false }) {
  return `<header class="page-head ${big ? 'page-head-big' : ''}">
    <div class="page-head-row">
      ${back ? `<button class="icon-btn" type="button" data-back="${escapeHtml(back)}" aria-label="返回">${icon('back')}</button>` : ''}
      <div class="page-head-text">
        <div class="page-title">${escapeHtml(title)}</div>
        ${subtitle ? `<div class="page-sub">${escapeHtml(subtitle)}</div>` : ''}
      </div>
      <div class="page-head-right">${right}</div>
    </div>
  </header>`;
}

export function emptyState({ iconName = 'info', title = '', desc = '', action = '' }) {
  return `<div class="empty">
    <div class="empty-ic">${icon(iconName)}</div>
    <div class="empty-title">${escapeHtml(title)}</div>
    ${desc ? `<div class="empty-desc">${desc}</div>` : ''}
    ${action ? `<div class="empty-action">${action}</div>` : ''}
  </div>`;
}

/* ---------------- 格式说明 ---------------- */
export const FORMAT_EXAMPLE = `<section class="quiz-pack" data-title="题库名称">
  <article class="quiz-item" data-type="single" data-chapter="章节名">
    <div class="stem">题干文字，可含 &lt;b&gt;&lt;sub&gt; 等简单标签</div>
    <ul class="options">
      <li data-label="A">选项 A</li>
      <li data-label="B">选项 B</li>
      <li data-label="C">选项 C</li>
      <li data-label="D">选项 D</li>
    </ul>
    <div class="answer" data-answer="A">A</div>
    <div class="analysis">答案解析</div>
  </article>
</section>`;

export function formatHelpHtml() {
  return `
  <div class="fmt-help">
    <p><b>推荐格式（规范 v1）</b>：每题一个 <code>article.quiz-item</code>，题型写在 <code>data-type</code>，可选值：</p>
    <ul class="fmt-list">
      <li><code>single</code> 单选 · <code>multiple</code> 多选 · <code>judge</code> 判断（答案为 对 / 错）</li>
      <li><code>fill</code> 填空（多个可接受答案用 <code>|</code> 分隔） · <code>short</code> 简答（data-answer 写参考答案）</li>
    </ul>
    <pre class="fmt-code"><code>${escapeHtml(FORMAT_EXAMPLE)}</code></pre>
    <p><b>字段说明</b>：题干 <code>.stem</code>；选项 <code>.options &gt; li[data-label]</code>；答案 <code>data-answer</code>（也可在正确选项上写 <code>data-correct="true"</code>）；解析 <code>.analysis</code>；章节 <code>data-chapter</code>。</p>
    <p><b>也支持手写 HTML</b>：题目以「1.」「2、」等编号开头，选项行以「A.」「B、」等开头，答案行写「答案：A」或「【答案】A」，解析行写「解析：…」。识别不稳时会直接报错，不会导入半成品。</p>
    <p class="muted">模板文件可下载：<a href="./sample/template.html" download="template.html">sample/template.html</a>；示例题库：<a href="./sample/sample-bank.html" download="sample-bank.html">sample/sample-bank.html</a></p>
  </div>`;
}

export function openFormatHelp() {
  return openModal({ title: '支持的 HTML 题库格式', body: formatHelpHtml(), sheet: true });
}
