// 应用入口：初始化数据、路由、底部导航、Service Worker
import { initStore, state } from './store.js';
import { icon, toast } from './ui.js';
import { escapeHtml } from './util.js';
import * as home from './views/home.js';
import * as banks from './views/banks.js';
import * as bank from './views/bank.js';
import * as detail from './views/detail.js';
import * as search from './views/search.js';
import * as wrong from './views/wrong.js';
import * as notes from './views/notes.js';
import * as practice from './views/practice.js';
import * as exam from './views/exam.js';

const TABS = [
  { id: 'home', label: '首页', icon: 'home', hash: '#/home' },
  { id: 'banks', label: '题库', icon: 'bank', hash: '#/banks' },
  { id: 'search', label: '搜索', icon: 'search', hash: '#/search' },
  { id: 'wrong', label: '错题本', icon: 'wrong', hash: '#/wrong' },
  { id: 'notes', label: '笔记', icon: 'notes', hash: '#/notes' },
];

const ROUTES = [
  { re: /^\/home\/?$/, mod: home, tab: 'home' },
  { re: /^\/banks\/?$/, mod: banks, tab: 'banks' },
  { re: /^\/bank\/([^/]+)$/, mod: bank, tab: 'banks' },
  { re: /^\/q\/([^/]+)$/, mod: detail, tab: '' },
  { re: /^\/search\/?$/, mod: search, tab: 'search' },
  { re: /^\/wrong\/?$/, mod: wrong, tab: 'wrong' },
  { re: /^\/notes\/?$/, mod: notes, tab: 'notes' },
  { re: /^\/practice\/?$/, mod: practice, tab: '' },
  { re: /^\/exam\/setup\/?$/, mod: exam, method: 'mountSetup', tab: '' },
  { re: /^\/exam\/run\/?$/, mod: exam, method: 'mountRun', tab: '' },
  { re: /^\/exam\/result\/?$/, mod: exam, method: 'mountResult', tab: '' },
];

const viewEl = document.getElementById('view');
const tabbarEl = document.getElementById('tabbar');
let cleanup = null;
let seq = 0;

function renderTabbar(activeId) {
  if (!activeId) {
    tabbarEl.hidden = true;
    tabbarEl.innerHTML = '';
    document.body.classList.remove('has-tabbar');
    return;
  }
  document.body.classList.add('has-tabbar');
  tabbarEl.hidden = false;
  tabbarEl.innerHTML = TABS.map((t) => `<a href="${t.hash}" class="${t.id === activeId ? 'active' : ''}" aria-label="${t.label}">${icon(t.icon)}<span>${t.label}</span></a>`).join('');
}

function parseHash() {
  const raw = location.hash || '#/home';
  const withoutHash = raw.replace(/^#/, '');
  const [pathPart, queryPart = ''] = withoutHash.split('?');
  const query = {};
  new URLSearchParams(queryPart).forEach((v, k) => { query[k] = v; });
  return { path: pathPart || '/home', query };
}

async function route() {
  const { path, query } = parseHash();
  let matched = null;
  let params = [];
  for (const r of ROUTES) {
    const m = path.match(r.re);
    if (m) {
      matched = r;
      params = m.slice(1).map((s) => decodeURIComponent(s));
      break;
    }
  }
  if (!matched) {
    location.hash = '#/home';
    return;
  }
  if (cleanup) {
    try { cleanup(); } catch (err) { console.warn(err); }
    cleanup = null;
  }
  const mySeq = ++seq;
  renderTabbar(matched.tab);
  const ctx = {
    params,
    query,
    path,
    navigate(hash) {
      if (location.hash === hash) route();
      else location.hash = hash;
    },
    /** 重新执行当前路由（数据变化后刷新页面） */
    refresh() {
      if (mySeq === seq) route();
    },
  };
  const fn = matched.method ? matched.mod[matched.method] : matched.mod.mount;
  try {
    const ret = await fn(viewEl, ctx);
    if (mySeq === seq) {
      cleanup = typeof ret === 'function' ? ret : null;
      window.scrollTo(0, 0);
    } else if (typeof ret === 'function') {
      ret();
    }
  } catch (err) {
    console.error(err);
    viewEl.innerHTML = `<div class="empty"><div class="empty-ic">${icon('info')}</div>
      <div class="empty-title">页面出错了</div>
      <div class="empty-desc">${escapeHtml(err && err.message ? err.message : String(err))}</div>
      <div class="empty-action"><button class="btn btn-primary" data-back="#/home">回到首页</button></div></div>`;
  }
}

// 全局返回按钮
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-back]');
  if (!btn) return;
  const target = btn.getAttribute('data-back');
  if (target === 'history') {
    if (history.length > 1) history.back();
    else location.hash = '#/home';
  } else if (target) {
    location.hash = target;
  }
});

// 键盘可达性：题目卡展开热区支持 Enter / Space
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const stem = e.target.closest && e.target.closest('.q-stem.revealable');
  if (stem) {
    e.preventDefault();
    stem.click();
  }
});

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
  // 原生壳内（WebViewAssetLoader 虚拟域名）不注册 SW，资源本来就在本地
  if (location.hostname === 'appassets.androidplatform.net') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* 忽略：不影响主流程 */ });
  });
}

async function boot() {
  try {
    await initStore();
  } catch (err) {
    console.error(err);
    viewEl.innerHTML = `<div class="empty"><div class="empty-ic">${icon('info')}</div>
      <div class="empty-title">本地数据库打不开</div>
      <div class="empty-desc">${escapeHtml(err.message || String(err))}<br>请确认没有使用无痕模式，或换用 Chrome / Edge / 系统浏览器打开。</div></div>`;
    return;
  }
  window.addEventListener('hashchange', route);
  registerServiceWorker();
  if (!location.hash) {
    history.replaceState(null, '', '#/home');
    await route();
  } else {
    await route();
  }
  window.__tilian = { state }; // 调试 / 自动化测试可用：只读查看当前数据
  window.__tilianReady = true;
}

// 防止未处理的 Promise 异常悄悄失败
window.addEventListener('unhandledrejection', (e) => {
  console.error('unhandledrejection', e.reason);
  toast('操作失败：' + (e.reason && e.reason.message ? e.reason.message : '未知错误'), 'bad');
});

boot();
