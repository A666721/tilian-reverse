// 导入流程：选文件 / 载入示例 → 解析 → 预览确认 → 写库
import { parseBankHtml } from './parser.js';
import { buildImportPayload, commitImport } from './store.js';
import { openModal, toast, icon } from './ui.js';
import { escapeHtml, TYPE_LABEL, TYPE_ORDER, typeLabel } from './util.js';

let busy = false;
const MAX_SIZE = 20 * 1024 * 1024;

export function pickHtmlFiles(onDone) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.html,.htm,text/html';
  input.multiple = true;
  input.style.display = 'none';
  document.body.appendChild(input);
  input.addEventListener('change', () => {
    const files = Array.from(input.files || []);
    setTimeout(() => input.remove(), 0);
    if (files.length) handleFiles(files, onDone);
  });
  input.click();
}

export async function handleFiles(files, onDone) {
  if (busy) {
    toast('正在处理上一批文件，请稍候');
    return;
  }
  busy = true;
  toast(`正在解析 ${files.length} 个文件…`, 'info', 1200);
  try {
    const results = [];
    const reserved = [];
    for (const f of files) {
      if (f.size > MAX_SIZE) {
        results.push({ file: f.name, error: '文件超过 20MB，请拆分后再导入' });
        continue;
      }
      try {
        const text = await f.text();
        const parsed = parseBankHtml(text, f.name);
        const payload = buildImportPayload(parsed, f.name, reserved);
        reserved.push(payload.bank.name);
        results.push({ file: f.name, parsed, payload, warnings: parsed.warnings || [] });
      } catch (err) {
        results.push({ file: f.name, error: (err && err.message) || String(err) });
      }
    }
    showPreview(results, onDone);
  } finally {
    busy = false;
  }
}

export async function loadSample(onDone) {
  try {
    const res = await fetch('./sample/sample-bank.html', { cache: 'no-cache' });
    if (!res.ok) throw new Error('找不到示例文件（sample/sample-bank.html）');
    const text = await res.text();
    const parsed = parseBankHtml(text, 'sample-bank.html');
    const payload = buildImportPayload(parsed, 'sample-bank.html');
    showPreview([{ file: 'sample-bank.html', parsed, payload, warnings: parsed.warnings || [] }], onDone);
  } catch (err) {
    toast('示例题库载入失败：' + ((err && err.message) || err), 'bad');
  }
}

function typeSummary(typeCounts) {
  return TYPE_ORDER.filter((t) => typeCounts[t]).map((t) => `${TYPE_LABEL[t]} ${typeCounts[t]}`).join(' · ');
}

function rowHtml(r) {
  if (r.error) {
    return `<div class="preview-row">
      <div class="preview-name">${escapeHtml(r.file)} <span class="badge badge-bad">无法导入</span></div>
      <div class="preview-err">${escapeHtml(r.error)}</div>
    </div>`;
  }
  const bank = r.payload.bank;
  const ADAPTER_BADGE = {
    'native-v1': '<span class="badge badge-ok">规范 v1</span>',
    'merged-v1': '<span class="badge badge-ok">期末题库格式</span>',
    heuristic: '<span class="badge badge-fill">通用识别</span>',
  };
  const adapter = ADAPTER_BADGE[r.parsed.adapter] || '<span class="badge badge-fill">通用识别</span>';
  const warns = (r.warnings || []).map((w) => `<div class="preview-warn">· ${escapeHtml(w)}</div>`).join('');
  return `<div class="preview-row">
    <div class="preview-name">${escapeHtml(bank.name)} ${adapter}<span class="badge badge-plain">${bank.count} 题</span></div>
    <div class="preview-meta">${escapeHtml(r.file)} · ${escapeHtml(typeSummary(bank.typeCounts))}${bank.chapters.length ? ` · ${bank.chapters.length} 个章节` : ''}</div>
    ${warns}
  </div>`;
}

function showPreview(results, onDone) {
  const okList = results.filter((r) => r.payload);
  const total = okList.reduce((sum, r) => sum + r.payload.bank.count, 0);
  const html = `
    <p class="preview-total">${okList.length ? `成功识别 ${okList.length} 个题库、共 ${total} 题，确认后写入本地题库：` : '没有可导入的题库：'}</p>
    ${results.map(rowHtml).join('')}`;
  const footer = `<button class="btn btn-ghost" type="button" data-close>取消</button>
    <button class="btn btn-primary" type="button" data-act="confirm" ${okList.length ? '' : 'disabled'}>导入 ${total} 题</button>`;
  const modal = openModal({
    title: '导入预览',
    body: html,
    footer,
    onMount(el, close) {
      el.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-act="confirm"]');
        if (!btn || btn.disabled) return;
        btn.disabled = true;
        btn.textContent = '正在写入…';
        try {
          for (const r of okList) await commitImport(r.payload);
          close();
          const names = okList.map((r) => r.payload.bank.name).join('、');
          toast(`已导入 ${names}（${total} 题）`, 'ok', 2600);
          if (typeof onDone === 'function') onDone(okList);
        } catch (err) {
          console.error(err);
          btn.disabled = false;
          btn.textContent = `导入 ${total} 题`;
          toast('写入失败：' + ((err && err.message) || err), 'bad');
        }
      });
    },
  });
  return modal;
}
