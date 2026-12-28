// 应用状态与数据访问：banks / questions / wrong / notes / 索引 / 本地会话
import { idb } from './db.js';
import { buildIndex } from './search.js';
import { uid } from './util.js';

export const state = {
  banks: [],
  questions: [],
  qById: new Map(),
  wrong: new Map(), // questionId -> wrong record
  notes: [],
  index: null,
  meta: {},
  ready: false,
};

export async function initStore() {
  const [banks, questions, wrongList, notes, metaList] = await Promise.all([
    idb.getAll('banks'),
    idb.getAll('questions'),
    idb.getAll('wrong'),
    idb.getAll('notes'),
    idb.getAll('meta'),
  ]);
  state.banks = banks.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  state.questions = questions.sort((a, b) => {
    if (a.bankId !== b.bankId) return a.bankId < b.bankId ? -1 : 1;
    return a.seq - b.seq;
  });
  state.qById = new Map(state.questions.map((q) => [q.id, q]));
  state.wrong = new Map(wrongList.map((w) => [w.questionId, w]));
  state.notes = notes.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  state.meta = {};
  for (const m of metaList) state.meta[m.k] = m.v;
  rebuildIndex();
  state.ready = true;
}

export function rebuildIndex() {
  state.index = buildIndex(state.questions.map((q) => ({
    id: q.id,
    bankId: q.bankId,
    type: q.type,
    stemText: q.stemText,
    options: (q.options || []).map((o) => ({ label: o.label, text: o.text })),
  })));
}

export function questionsOfBank(bankId) {
  return state.questions.filter((q) => q.bankId === bankId);
}

export function bankById(id) {
  return state.banks.find((b) => b.id === id) || null;
}

/* ---------------- meta ---------------- */

export async function setMeta(key, value) {
  state.meta[key] = value;
  await idb.put('meta', { k: key, v: value });
}

export function getMeta(key, fallback = null) {
  return key in state.meta ? state.meta[key] : fallback;
}

/* ---------------- 导入 ---------------- */

function summarize(questions) {
  const typeCounts = {};
  const chapters = [];
  for (const q of questions) {
    typeCounts[q.type] = (typeCounts[q.type] || 0) + 1;
    if (q.chapter && !chapters.includes(q.chapter)) chapters.push(q.chapter);
  }
  return { typeCounts, chapters };
}

/** 由解析结果生成待写入的 bank + questions（不落库，供预览） */
export function buildImportPayload(parsed, filename = '', reserved = []) {
  const baseName = parsed.title || '未命名题库';
  let name = baseName;
  let n = 2;
  const used = new Set([...state.banks.map((b) => b.name), ...reserved]);
  while (used.has(name)) {
    name = `${baseName} (${n})`;
    n += 1;
  }
  const bankId = uid('bank');
  const { typeCounts, chapters } = summarize(parsed.questions);
  const bank = {
    id: bankId,
    name,
    sourceFile: filename,
    createdAt: Date.now(),
    count: parsed.questions.length,
    typeCounts,
    chapters,
    adapter: parsed.adapter,
  };
  const questions = parsed.questions.map((q, i) => ({
    id: `${bankId}-${i + 1}`,
    bankId,
    seq: i + 1,
    ...q,
  }));
  return { bank, questions };
}

export async function commitImport(payload) {
  await idb.put('banks', payload.bank);
  await idb.putMany('questions', payload.questions);
  state.banks.unshift(payload.bank);
  for (const q of payload.questions) {
    state.questions.push(q);
    state.qById.set(q.id, q);
  }
  state.questions.sort((a, b) => {
    if (a.bankId !== b.bankId) return a.bankId < b.bankId ? -1 : 1;
    return a.seq - b.seq;
  });
  rebuildIndex();
}

export async function deleteBank(bankId) {
  const qids = state.questions.filter((q) => q.bankId === bankId).map((q) => q.id);
  const qidSet = new Set(qids);
  const noteIds = state.notes.filter((n) => (n.questionId && qidSet.has(n.questionId)) || n.bankId === bankId).map((n) => n.id);
  const wrongIds = Array.from(state.wrong.keys()).filter((id) => qidSet.has(id));
  const exams = await idb.getAll('exams');
  const examIds = exams.filter((e) => e.bankId === bankId).map((e) => e.id);

  await idb.del('banks', bankId);
  if (qids.length) {
    await idb.delMany('questions', qids);
    await idb.delMany('wrong', wrongIds);
  }
  if (noteIds.length) await idb.delMany('notes', noteIds);
  if (examIds.length) await idb.delMany('exams', examIds);

  state.banks = state.banks.filter((b) => b.id !== bankId);
  state.questions = state.questions.filter((q) => !qidSet.has(q.id));
  for (const id of qids) state.qById.delete(id);
  for (const id of wrongIds) state.wrong.delete(id);
  state.notes = state.notes.filter((n) => !noteIds.includes(n.id));
  rebuildIndex();

  // 清理与该题库相关的本地会话
  const ps = loadPractice();
  if (ps && ps.bankId === bankId) clearPractice();
  const es = loadExam();
  if (es && es.bankId === bankId) clearExam();
}

export async function clearAllData() {
  await Promise.all(['banks', 'questions', 'wrong', 'notes', 'attempts', 'exams', 'meta'].map((s) => idb.clear(s)));
  state.banks = [];
  state.questions = [];
  state.qById = new Map();
  state.wrong = new Map();
  state.notes = [];
  state.meta = {};
  rebuildIndex();
  clearPractice();
  clearExam();
}

/* ---------------- 错题本 ---------------- */

export function getWrong(questionId) {
  return state.wrong.get(questionId) || null;
}

export async function saveWrong(rec) {
  state.wrong.set(rec.questionId, rec);
  await idb.put('wrong', rec);
}

export async function removeWrong(questionId) {
  state.wrong.delete(questionId);
  await idb.del('wrong', questionId);
}

/** 练习/考试中答错：错次 +1，连对清零，取消已掌握 */
export async function markWrong(questionId) {
  const q = state.qById.get(questionId);
  if (!q) return null;
  const prev = state.wrong.get(questionId);
  const rec = {
    questionId,
    bankId: q.bankId,
    wrongCnt: (prev ? prev.wrongCnt : 0) + 1,
    rightStreak: 0,
    mastered: false,
    firstWrongAt: prev ? prev.firstWrongAt : Date.now(),
    lastWrongAt: Date.now(),
  };
  await saveWrong(rec);
  return rec;
}

/** 错题重做中答对：连对 +1，连续 2 次标记为已掌握 */
export async function markWrongCorrect(questionId) {
  const prev = state.wrong.get(questionId);
  if (!prev) return null;
  const streak = (prev.rightStreak || 0) + 1;
  const rec = {
    ...prev,
    rightStreak: streak,
    mastered: streak >= 2 ? true : prev.mastered,
    lastRightAt: Date.now(),
  };
  await saveWrong(rec);
  return rec;
}

export async function setWrongMastered(questionId, mastered) {
  const prev = state.wrong.get(questionId);
  if (!prev) return null;
  const rec = { ...prev, mastered: !!mastered, rightStreak: mastered ? Math.max(prev.rightStreak || 0, 2) : 0 };
  await saveWrong(rec);
  return rec;
}

/** 错题列表：[{...wrong, q}]，按最近错误倒序 */
export function listWrong() {
  const list = [];
  for (const w of state.wrong.values()) {
    const q = state.qById.get(w.questionId);
    if (q) list.push({ ...w, q });
  }
  return list.sort((a, b) => (b.lastWrongAt || 0) - (a.lastWrongAt || 0));
}

/* ---------------- 笔记 ---------------- */

export function noteForQuestion(questionId) {
  return state.notes.find((n) => n.questionId === questionId) || null;
}

export function standaloneNotes() {
  return state.notes.filter((n) => !n.questionId);
}

export async function saveNote(rec) {
  const now = Date.now();
  const note = {
    id: rec.id || uid('note'),
    questionId: rec.questionId || null,
    bankId: rec.bankId || null,
    content: rec.content || '',
    createdAt: rec.createdAt || now,
    updatedAt: now,
  };
  await idb.put('notes', note);
  const idx = state.notes.findIndex((n) => n.id === note.id);
  if (idx >= 0) state.notes[idx] = note;
  else state.notes.unshift(note);
  state.notes.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return note;
}

export async function deleteNote(id) {
  await idb.del('notes', id);
  state.notes = state.notes.filter((n) => n.id !== id);
}

/** 保存题目笔记：内容为空则删除已有笔记 */
export async function saveQuestionNote(questionId, content) {
  const prev = noteForQuestion(questionId);
  const text = String(content || '').trim();
  if (!text) {
    if (prev) await deleteNote(prev.id);
    return null;
  }
  return saveNote({ ...(prev || {}), questionId, content: text });
}

/* ---------------- 作答记录与考试 ---------------- */

export async function recordAttempt(attempt) {
  await idb.put('attempts', { id: uid('att'), createdAt: Date.now(), ...attempt });
}

export async function saveExam(rec) {
  await idb.put('exams', rec);
}

export async function getExam(id) {
  return idb.get('exams', id);
}

export async function listExams() {
  const list = await idb.getAll('exams');
  return list.sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0));
}

/* ---------------- 本地会话（localStorage） ---------------- */

const PKEY = 'tilian-practice-session';
const EKEY = 'tilian-exam-session';

function readJson(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    return false;
  }
}

export function loadPractice() {
  const s = readJson(PKEY);
  return s && Array.isArray(s.queue) && s.queue.length ? s : null;
}
export function savePractice(session) {
  return writeJson(PKEY, session);
}
export function clearPractice() {
  try { localStorage.removeItem(PKEY); } catch (err) { /* ignore */ }
}

export function loadExam() {
  const s = readJson(EKEY);
  return s && Array.isArray(s.queue) && s.queue.length ? s : null;
}
export function saveExamSession(session) {
  return writeJson(EKEY, session);
}
export function clearExam() {
  try { localStorage.removeItem(EKEY); } catch (err) { /* ignore */ }
}
