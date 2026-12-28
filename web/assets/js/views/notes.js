// 笔记页：独立笔记 + 题目笔记，可搜索、可编辑
import { state, saveNote, deleteNote, standaloneNotes } from '../store.js';
import { icon, pageHeader, emptyState, openModal, confirmDialog, toast } from '../ui.js';
import { escapeHtml, fmtDateTime, truncate, typeLabel } from '../util.js';

function noteTitle(content) {
  const first = String(content || '').trim().split('\n')[0] || '';
  return truncate(first.replace(/^#+\s*/, ''), 22) || '未命名笔记';
}

export function mount(el, ctx) {
  let keyword = '';

  function openEditor(existing) {
    const isNew = !existing;
    const body = `
      <textarea class="short-input" data-role="content" rows="9" placeholder="写点什么… 第一行会作为标题，例如：&#10;苯酚与碳酸酸性比较&#10;苯酚 Ka≈1.0×10⁻¹⁰，碳酸 Ka1≈4.3×10⁻⁷，所以苯酚不能使石蕊变红。">${escapeHtml(existing ? existing.content : '')}</textarea>
      <div class="q-tip" style="margin-top:8px">保存后可在此页搜索；题目笔记请在题目详情或练习解析下方直接写。</div>`;
    const footer = `${existing ? `<button class="btn btn-danger" type="button" data-role="del">${icon('trash')}删除</button>` : ''}
      <button class="btn btn-ghost" type="button" data-close>取消</button>
      <button class="btn btn-primary" type="button" data-role="save">保存</button>`;
    openModal({
      title: isNew ? '新建笔记' : '编辑笔记',
      body,
      footer,
      onMount(modal, close) {
        const ta = modal.querySelector('[data-role="content"]');
        setTimeout(() => ta.focus(), 120);
        modal.querySelector('[data-role="save"]').addEventListener('click', async () => {
          const content = ta.value.trim();
          if (!content) {
            toast('先写点内容再保存');
            return;
          }
          await saveNote({ ...(existing || {}), questionId: null, content });
          close();
          toast('笔记已保存', 'ok');
          render();
        });
        const del = modal.querySelector('[data-role="del"]');
        if (del) {
          del.addEventListener('click', async () => {
            const ok = await confirmDialog({ title: '删除笔记', message: '删除后无法恢复，确定删除这条笔记吗？', okText: '删除', danger: true });
            if (!ok) return;
            await deleteNote(existing.id);
            close();
            toast('笔记已删除', 'ok');
            render();
          });
        }
      },
    });
  }

  function render() {
    const kw = keyword.trim().toLowerCase();
    const match = (text) => !kw || String(text || '').toLowerCase().includes(kw);
    const standalone = standaloneNotes().filter((n) => match(n.content));
    const qNotes = state.notes
      .filter((n) => n.questionId && state.qById.has(n.questionId))
      .filter((n) => match(n.content) || match((state.qById.get(n.questionId) || {}).stemText || ''));

    const standaloneHtml = standalone.length
      ? standalone.map((n) => `<div class="note-card" data-edit="${n.id}">
          <div class="note-card-head">
            <div class="note-card-title">${escapeHtml(noteTitle(n.content))}</div>
            <div class="acts">
              <button class="icon-btn" type="button" data-edit="${n.id}" aria-label="编辑">${icon('edit')}</button>
              <button class="icon-btn" type="button" data-del="${n.id}" aria-label="删除">${icon('trash')}</button>
            </div>
          </div>
          <div class="note-card-body">${escapeHtml(n.content)}</div>
          <div class="note-card-foot"><span>${escapeHtml(fmtDateTime(n.updatedAt))}</span></div>
        </div>`).join('')
      : `<div class="card" style="font-size:13.5px;color:var(--muted);text-align:center">${kw ? '没有匹配的独立笔记' : '还没有独立笔记，点右上角 + 或下方按钮新建一条。'}</div>`;

    const qNotesHtml = qNotes.length
      ? qNotes.map((n) => {
          const q = state.qById.get(n.questionId);
          return `<div class="note-card" data-qid="${escapeHtml(q.id)}">
            <div class="note-card-head">
              <div class="note-card-title" style="font-size:13.5px;color:var(--ink-2)"><span class="badge badge-${q.type}" style="margin-right:6px">${typeLabel(q.type)}</span>${escapeHtml(truncate(q.stemText, 34))}</div>
            </div>
            <div class="note-card-body">${escapeHtml(truncate(n.content, 160))}</div>
            <div class="note-card-foot"><span>${escapeHtml(fmtDateTime(n.updatedAt))}</span><span style="color:var(--primary-2);font-weight:600">查看题目 ›</span></div>
          </div>`;
        }).join('')
      : `<div class="card" style="font-size:13.5px;color:var(--muted);text-align:center">${kw ? '没有匹配的题目笔记' : '还没有题目笔记。做练习时展开答案后，可以在「我的笔记」里随手记。'}</div>`;

    el.innerHTML = `
      ${pageHeader({
        title: '笔记',
        subtitle: `独立笔记 ${standaloneNotes().length} 条 · 题目笔记 ${state.notes.filter((n) => n.questionId).length} 条`,
        big: true,
        right: `<button class="icon-btn" type="button" data-act="add" aria-label="新建笔记">${icon('plus')}</button>`,
      })}
      <div class="search-box">
        <span class="search-ic">${icon('search')}</span>
        <input class="search-input" type="search" data-role="kw" placeholder="搜索笔记内容或关联题目" value="${escapeHtml(keyword)}" autocomplete="off">
      </div>
      ${state.notes.length ? `
        <div class="section-title">独立笔记</div>
        ${standaloneHtml}
        <div class="section-title">题目笔记</div>
        ${qNotesHtml}
        <div class="home-foot"><button class="btn btn-ghost btn-mini" type="button" data-act="add">${icon('plus')}新建笔记</button></div>
      ` : emptyState({
          iconName: 'notes',
          title: '还没有笔记',
          desc: '独立笔记可记录章节总结；题目笔记在练习展开答案后直接写，会自动关联到那道题。',
          action: `<button class="btn btn-primary" type="button" data-act="add">${icon('plus')}新建第一条笔记</button>`,
        })}`;
  }

  const onClick = async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      const id = del.getAttribute('data-del');
      const ok = await confirmDialog({ title: '删除笔记', message: '删除后无法恢复，确定删除这条笔记吗？', okText: '删除', danger: true });
      if (!ok) return;
      await deleteNote(id);
      toast('笔记已删除', 'ok');
      render();
      return;
    }
    const edit = e.target.closest('[data-edit]');
    if (edit) {
      const id = edit.getAttribute('data-edit');
      const note = state.notes.find((n) => n.id === id);
      if (note) openEditor(note);
      return;
    }
    const qcard = e.target.closest('.note-card[data-qid]');
    if (qcard) {
      location.hash = `#/q/${qcard.getAttribute('data-qid')}?from=notes`;
      return;
    }
    const act = e.target.closest('[data-act="add"]');
    if (act) openEditor(null);
  };

  const onInput = (e) => {
    if (e.target.matches('[data-role="kw"]')) {
      keyword = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const input = el.querySelector('[data-role="kw"]');
      if (input) {
        input.focus();
        try { input.setSelectionRange(pos, pos); } catch (err) { /* ignore */ }
      }
    }
  };

  render();
  el.addEventListener('click', onClick);
  el.addEventListener('input', onInput);
  return () => {
    el.removeEventListener('click', onClick);
    el.removeEventListener('input', onInput);
  };
}
