// 原典注疏工作台 · 数据模型（纯函数，不依赖 Obsidian，可在 Node 中直接测试）

import { normalizeMarks, trimFormattedText } from './marks.js';

export {
  MARK_GROUPS,
  MARK_LABELS,
  MARK_STACK_ORDER,
  MARK_STYLES,
  adjustMarksForEdit,
  cloneMarks,
  marksKey,
  normalizeMarks,
  selectionStyleState,
  toggleMarkStyle,
  trimFormattedText,
} from './marks.js';

export const SCHEMA_VERSION = 1;
export const VIEW_TYPE = 'yuandian-workbench';
export const SCOPES = ['all', 'original', 'commentary', 'note'];
export const SCOPE_LABELS = { all: '全文', original: '原典', commentary: '注', note: '按' };

let uidCounter = 0;

export function uid(prefix = 'id') {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${(uidCounter++).toString(36)}_${random}`;
}

export function isoNow() {
  return new Date().toISOString();
}

/** 本地日期 YYYY-MM-DD，不经过 UTC，避免晚上录入时日期提前一天。 */
export function todayISO(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function trimStr(value) {
  return String(value ?? '').trim();
}

function text(value) {
  return String(value ?? '');
}

function makeId(prefix, raw, fallback) {
  const id = trimStr(raw);
  return id || fallback || uid(prefix);
}

function collator() {
  return new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });
}

export function createEmptyData() {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: { autoOpen: true },
    editions: [],
    passages: [],
    commentaries: [],
    notes: [],
  };
}

/** 容错读入：文件缺字段或手改数据时，不因单个空值让整个工作台失败。 */
export function normalizeData(raw) {
  const base = raw && typeof raw === 'object' ? raw : {};
  const fallbackNow = isoNow();

  const editions = (Array.isArray(base.editions) ? base.editions : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      id: makeId('e', item.id),
      work: trimStr(item.work),
      name: trimStr(item.name),
      citation: trimStr(item.citation),
    }))
    .filter((item) => item.work && item.name);

  const passages = (Array.isArray(base.passages) ? base.passages : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const createdAt = trimStr(item.createdAt) || fallbackNow;
      return {
        id: makeId('p', item.id),
        work: trimStr(item.work),
        chapter: trimStr(item.chapter),
        sentenceNo: Math.max(1, Math.floor(Number(item.sentenceNo) || 1)),
        readings: (Array.isArray(item.readings) ? item.readings : [])
          .filter((reading) => reading && typeof reading === 'object')
          .map((reading) => {
            const body = text(reading.text);
            return {
              id: makeId('r', reading.id),
              editionId: trimStr(reading.editionId),
              text: body,
              marks: normalizeMarks(reading.marks, body),
            };
          })
          .filter((reading) => reading.editionId && reading.text.trim()),
        createdAt,
        updatedAt: trimStr(item.updatedAt) || createdAt,
      };
    })
    .filter((item) => item.work && item.chapter && item.readings.length > 0);

  const commentaries = (Array.isArray(base.commentaries) ? base.commentaries : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const createdAt = trimStr(item.createdAt) || fallbackNow;
      const body = text(item.content);
      return {
        id: makeId('c', item.id),
        passageId: trimStr(item.passageId),
        author: trimStr(item.author),
        book: trimStr(item.book),
        bookAuthor: trimStr(item.bookAuthor),
        editor: trimStr(item.editor),
        publisher: trimStr(item.publisher),
        year: trimStr(item.year),
        page: trimStr(item.page),
        content: body,
        marks: normalizeMarks(item.marks, body),
        createdAt,
        updatedAt: trimStr(item.updatedAt) || createdAt,
      };
    })
    .filter((item) => item.passageId && item.content.trim());

  const notes = (Array.isArray(base.notes) ? base.notes : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const createdAt = trimStr(item.createdAt) || fallbackNow;
      const body = text(item.content);
      return {
        id: makeId('n', item.id),
        passageId: trimStr(item.passageId),
        content: body,
        marks: normalizeMarks(item.marks, body),
        date: trimStr(item.date) || todayISO(),
        theme: trimStr(item.theme),
        createdAt,
        updatedAt: trimStr(item.updatedAt) || createdAt,
      };
    })
    .filter((item) => item.passageId && item.content.trim());

  return {
    schemaVersion: SCHEMA_VERSION,
    settings: { autoOpen: true, ...(base.settings && typeof base.settings === 'object' ? base.settings : {}) },
    editions,
    passages,
    commentaries,
    notes,
  };
}

export function getPassage(data, passageId) {
  return data.passages.find((item) => item.id === passageId) || null;
}

export function getEdition(data, editionId) {
  return data.editions.find((item) => item.id === editionId) || null;
}

export function getPassagesSorted(data) {
  const compare = collator();
  const workOrder = new Map([...new Set(data.passages.map((item) => item.work))].sort(compare.compare).map((work, index) => [work, index]));
  const chapterOrder = new Map();
  for (const passage of data.passages) {
    const key = `${passage.work}\u0000${passage.chapter}`;
    if (!chapterOrder.has(key)) chapterOrder.set(key, chapterOrder.size);
  }
  return [...data.passages].sort((a, b) => {
    const byWork = workOrder.get(a.work) - workOrder.get(b.work);
    if (byWork !== 0) return byWork;
    // 篇目按首次出现顺序排列，尊重录入顺序（也避免“第二章”被拼音排到“第一章”之前）。
    const byChapter = chapterOrder.get(`${a.work}\u0000${a.chapter}`) - chapterOrder.get(`${b.work}\u0000${b.chapter}`);
    if (byChapter !== 0) return byChapter;
    if (a.sentenceNo !== b.sentenceNo) return a.sentenceNo - b.sentenceNo;
    return String(a.createdAt).localeCompare(String(b.createdAt));
  });
}

export function getWorks(data) {
  const compare = collator();
  return [...new Set(data.passages.map((item) => item.work))].sort(compare.compare);
}

export function getChapters(data, work) {
  const chapters = [];
  const seen = new Set();
  for (const passage of data.passages) {
    if (work && passage.work !== work) continue;
    if (!seen.has(passage.chapter)) {
      seen.add(passage.chapter);
      chapters.push(passage.chapter);
    }
  }
  return chapters;
}

/** 版本按创建顺序返回（底本在前），只返回本书实际使用中的版本。 */
export function getEditions(data, work) {
  const used = new Set();
  for (const passage of data.passages) {
    for (const reading of passage.readings) used.add(reading.editionId);
  }
  return data.editions.filter((item) => item.work === work && used.has(item.id));
}

export function getThemes(data) {
  const compare = collator();
  return [...new Set(data.notes.map((item) => item.theme).filter(Boolean))].sort(compare.compare);
}

export function getStats(data) {
  const usedEditions = new Set();
  for (const passage of data.passages) {
    for (const reading of passage.readings) usedEditions.add(reading.editionId);
  }
  return {
    works: getWorks(data).length,
    passages: data.passages.length,
    editions: data.editions.filter((item) => usedEditions.has(item.id)).length,
    commentaries: data.commentaries.length,
    notes: data.notes.length,
  };
}

export function getEditionUsageCount(data, editionId) {
  let count = 0;
  for (const passage of data.passages) {
    if (passage.readings.some((reading) => reading.editionId === editionId)) count++;
  }
  return count;
}

export function cleanupUnusedEditions(data) {
  const used = new Set();
  for (const passage of data.passages) {
    for (const reading of passage.readings) used.add(reading.editionId);
  }
  const before = data.editions.length;
  data.editions = data.editions.filter((item) => used.has(item.id));
  return before - data.editions.length;
}

export function findPassage(data, work, chapter, sentenceNo) {
  const w = trimStr(work);
  const c = trimStr(chapter);
  const n = Number(sentenceNo);
  return data.passages.find((item) => item.work === w && item.chapter === c && item.sentenceNo === n) || null;
}

export function nextSentenceNo(data, work, chapter) {
  const w = trimStr(work);
  const c = trimStr(chapter);
  let max = 0;
  for (const passage of data.passages) {
    if (passage.work === w && passage.chapter === c) max = Math.max(max, passage.sentenceNo);
  }
  return max + 1;
}

/** 新建或复用版本。传 editionId 表示用已有版本；否则用 newName / newCitation 新建或按同名复用。 */
export function resolveEdition(data, work, { editionId = '', newName = '', newCitation = '' } = {}) {
  const w = trimStr(work);
  if (!w) throw new Error('请填写原典名称');
  if (editionId) {
    const existing = data.editions.find((item) => item.id === editionId && item.work === w);
    if (!existing) throw new Error('所选版本不存在，请重新选择');
    return existing;
  }
  const name = trimStr(newName);
  if (!name) throw new Error('请选择已有版本，或填写新版本名称');
  const citation = trimStr(newCitation);
  let edition = data.editions.find((item) => item.work === w && item.name === name);
  if (edition) {
    if (!edition.citation && citation) edition.citation = citation;
    return edition;
  }
  edition = { id: uid('e'), work: w, name, citation };
  data.editions.push(edition);
  return edition;
}

const ENDERS = new Set(['。', '！', '？', '!', '?', '…']);
const CLOSERS = new Set(['”', '’', '」', '』', '）', ')', '】', '》', '〉', '"', "'", '］', ']']);

/**
 * 批量导入分句。
 * - line：每个非空行算一句（默认；适合一组分好段的简文、章句）。
 * - auto：每个非空行内再按句末标点（。！？… 及半角 !?）切分，句末的引号、括号跟随前一句。
 * 分号、逗号不切分，避免把一句拆碎。返回的文本只做首尾去空白，不改动内部文字和标点。
 */
export function splitSentences(input, mode = 'line') {
  const normalized = text(input).replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n').map((line) => line.trim()).filter(Boolean);
  if (mode !== 'auto') return lines;

  const sentences = [];
  for (const line of lines) {
    let buffer = '';
    let index = 0;
    while (index < line.length) {
      const char = line[index];
      buffer += char;
      if (ENDERS.has(char)) {
        while (index + 1 < line.length && ENDERS.has(line[index + 1])) {
          index += 1;
          buffer += line[index];
        }
        while (index + 1 < line.length && CLOSERS.has(line[index + 1])) {
          index += 1;
          buffer += line[index];
        }
        const piece = buffer.trim();
        if (piece) sentences.push(piece);
        buffer = '';
      }
      index += 1;
    }
    const tail = buffer.trim();
    if (tail) sentences.push(tail);
  }
  return sentences;
}

export function buildImportPlan(data, options = {}) {
  const work = trimStr(options.work);
  const chapter = trimStr(options.chapter);
  const editionId = trimStr(options.editionId);
  const mode = options.mode === 'merge' ? 'merge' : 'append';
  const overwrite = Boolean(options.overwrite);
  const texts = (Array.isArray(options.texts) ? options.texts : [])
    .map((item) => String(item ?? '').trim())
    .filter(Boolean);

  const requestedStart = Math.floor(Number(options.startNo));
  const startNo = mode === 'merge'
    ? (Number.isFinite(requestedStart) && requestedStart >= 1 ? requestedStart : 1)
    : nextSentenceNo(data, work, chapter);

  const counts = { total: texts.length, create: 0, addReading: 0, overwrite: 0, skip: 0 };
  const items = texts.map((sentence, offset) => {
    const sentenceNo = startNo + offset;
    const existing = findPassage(data, work, chapter, sentenceNo);
    let action = 'create';
    let readingId = null;
    if (existing) {
      const same = editionId
        ? existing.readings.find((reading) => reading.editionId === editionId)
        : null;
      if (same) {
        action = overwrite ? 'overwrite' : 'skip';
        readingId = same.id;
      } else {
        action = 'addReading';
      }
    }
    counts[action] += 1;
    return {
      index: offset,
      sentenceNo,
      text: sentence,
      action,
      passageId: existing ? existing.id : null,
      readingId,
    };
  });

  return { work, chapter, editionId, mode, overwrite, startNo, items, counts };
}

/** 把导入计划落入数据。调用前确保 plan.editionId 对应的版本已在 data.editions 中。 */
export function applyImportPlan(data, plan, { now = isoNow() } = {}) {
  const createdPassageIds = [];
  const touchedPassageIds = [];
  const touchedSet = new Set();

  for (const item of plan.items) {
    if (item.action === 'skip') continue;
    let passage = item.passageId ? getPassage(data, item.passageId) : null;

    if (item.action === 'create') {
      passage = {
        id: uid('p'),
        work: plan.work,
        chapter: plan.chapter,
        sentenceNo: item.sentenceNo,
        readings: [{ id: uid('r'), editionId: plan.editionId, text: item.text, marks: [] }],
        createdAt: now,
        updatedAt: now,
      };
      data.passages.push(passage);
      createdPassageIds.push(passage.id);
      touchedPassageIds.push(passage.id);
      touchedSet.add(passage.id);
      continue;
    }

    if (!passage) {
      throw new Error(`找不到第 ${item.sentenceNo} 句，导入已中止`);
    }

    if (item.action === 'addReading') {
      passage.readings.push({ id: uid('r'), editionId: plan.editionId, text: item.text, marks: [] });
      passage.updatedAt = now;
      if (!touchedSet.has(passage.id)) {
        touchedPassageIds.push(passage.id);
        touchedSet.add(passage.id);
      }
    } else if (item.action === 'overwrite') {
      const reading = passage.readings.find((entry) => entry.id === item.readingId)
        || passage.readings.find((entry) => entry.editionId === plan.editionId);
      if (!reading) throw new Error(`第 ${item.sentenceNo} 句缺少要覆盖的版本，导入已中止`);
      reading.text = item.text;
      reading.marks = [];
      passage.updatedAt = now;
      if (!touchedSet.has(passage.id)) {
        touchedPassageIds.push(passage.id);
        touchedSet.add(passage.id);
      }
    }
  }

  return {
    ...plan.counts,
    createdPassageIds,
    touchedPassageIds,
    firstPassageId: createdPassageIds[0] || touchedPassageIds[0] || null,
    lastPassageId: touchedPassageIds[touchedPassageIds.length - 1] || null,
  };
}

/** 批量导入入口：可按导入方式追加新句，或合并到已有句（用于录入同一篇的另一版本）。 */
export function importPassages(data, options = {}) {
  const work = trimStr(options.work);
  const chapter = trimStr(options.chapter);
  if (!work) throw new Error('请填写原典名称');
  if (!chapter) throw new Error('请填写篇目');
  const texts = (Array.isArray(options.texts) ? options.texts : [])
    .map((item) => String(item ?? '').trim())
    .filter(Boolean);
  if (texts.length === 0) throw new Error('没有可导入的语句，请粘贴原文');

  const mode = options.mode === 'merge' ? 'merge' : 'append';
  const startNo = Math.floor(Number(options.startNo));
  const hasStartNo = options.startNo !== undefined && options.startNo !== null && options.startNo !== '';
  if (mode === 'merge' && hasStartNo && (!Number.isFinite(startNo) || startNo < 1 || startNo !== Number(options.startNo))) {
    throw new Error('起始句号必须是大于 0 的整数');
  }
  if (mode === 'merge' && !options.editionId && !trimStr(options.newName)) {
    throw new Error('请选择已有版本，或填写新版本名称');
  }

  // 先试算（新建版本文本校验在 resolveEdition 中），确认有实际写入再改数据。
  const edition = resolveEdition(data, work, options);
  const plan = buildImportPlan(data, {
    work,
    chapter,
    editionId: edition.id,
    texts,
    mode,
    overwrite: Boolean(options.overwrite),
    startNo,
  });
  if (plan.counts.create + plan.counts.addReading + plan.counts.overwrite === 0) {
    cleanupUnusedEditions(data);
    throw new Error('这些句在此版本下都已存在。如需覆盖原文，请勾选“覆盖已有版本”。');
  }
  const summary = applyImportPlan(data, plan);
  return { edition, plan, summary };
}

export function addPassage(data, input = {}) {
  const work = trimStr(input.work);
  const chapter = trimStr(input.chapter);
  const body = trimStr(input.text);
  if (!work) throw new Error('请填写原典名称');
  if (!chapter) throw new Error('请填写篇目');
  const hasSentenceNo = input.sentenceNo !== undefined && input.sentenceNo !== null && input.sentenceNo !== '';
  const sentenceNo = hasSentenceNo ? Number(input.sentenceNo) : nextSentenceNo(data, work, chapter);
  if (!Number.isInteger(sentenceNo) || sentenceNo < 1) throw new Error('第几句必须是大于 0 的整数');
  if (!body) throw new Error('请填写原典原文');
  const existing = findPassage(data, work, chapter, sentenceNo);
  if (existing) {
    throw new Error(`《${work}》·${chapter} 第 ${sentenceNo} 句已存在。要补充另一版本，请在原句上点“＋ 版本”，或使用批量导入的“合并已有句”。`);
  }
  const edition = resolveEdition(data, work, input);
  const now = isoNow();
  const passage = {
    id: uid('p'),
    work,
    chapter,
    sentenceNo,
    readings: [{ id: uid('r'), editionId: edition.id, text: body, marks: [] }],
    createdAt: now,
    updatedAt: now,
  };
  data.passages.push(passage);
  return { passage, edition };
}

export function addReading(data, input = {}) {
  const passage = getPassage(data, input.passageId);
  if (!passage) throw new Error('找不到要补充的原句');
  const body = trimStr(input.text);
  if (!body) throw new Error('请填写这一版本的原文');
  const edition = resolveEdition(data, passage.work, input);
  if (passage.readings.some((reading) => reading.editionId === edition.id)) {
    throw new Error(`第 ${passage.sentenceNo} 句已有“${edition.name}”这一版本，可直接编辑原文`);
  }
  const reading = { id: uid('r'), editionId: edition.id, text: body, marks: [] };
  passage.readings.push(reading);
  passage.updatedAt = isoNow();
  return { reading, edition };
}

/**
 * 修改一条版本原文；可同时传入 marks（轻量样式区间）以及 editionName / editionCitation。
 * 版本属于整部原典：改了版本名称或出处，这本书里使用同一版本的其他句子也会同步显示新信息。
 * 任何一项校验失败都不会改动数据（由调用方的 commit 快照兜底，这里先校验再赋值）。
 */
export function updateReading(data, { passageId, readingId, text: body, marks, editionName, editionCitation } = {}) {
  const passage = getPassage(data, passageId);
  if (!passage) throw new Error('找不到要修改的原句');
  const reading = passage.readings.find((item) => item.id === readingId);
  if (!reading) throw new Error('找不到要修改的版本原文');

  const rawBody = body === undefined ? reading.text : text(body);
  let nextText;
  let nextMarks;
  if (marks !== undefined) {
    const formatted = trimFormattedText(rawBody, marks);
    nextText = formatted.text;
    nextMarks = formatted.marks;
  } else {
    nextText = trimStr(rawBody);
    nextMarks = nextText === reading.text ? normalizeMarks(reading.marks, nextText) : [];
  }
  if (!nextText) throw new Error('原文不能为空');

  const edition = data.editions.find((item) => item.id === reading.editionId) || null;
  let editionPatch = null;
  if (editionName !== undefined || editionCitation !== undefined) {
    if (!edition) throw new Error('找不到这一句对应的版本，无法修改版本信息');
    const nextName = editionName === undefined ? edition.name : trimStr(editionName);
    const nextCitation = editionCitation === undefined ? (edition.citation || '') : trimStr(editionCitation);
    if (!nextName) throw new Error('请填写版本名称');
    const clash = data.editions.some(
      (item) => item.id !== edition.id && item.work === edition.work && item.name === nextName,
    );
    if (clash) throw new Error(`《${edition.work}》已有名为“${nextName}”的版本，请换一个名称`);
    editionPatch = { name: nextName, citation: nextCitation };
  }

  reading.text = nextText;
  reading.marks = nextMarks;
  if (edition && editionPatch) {
    edition.name = editionPatch.name;
    edition.citation = editionPatch.citation;
  }
  passage.updatedAt = isoNow();
  return { reading, edition: getEdition(data, reading.editionId) };
}

/** 单独修改版本名称与出处（同书内版本重名会被拒绝）。 */
export function updateEdition(data, { id, name, citation } = {}) {
  const edition = data.editions.find((item) => item.id === id);
  if (!edition) throw new Error('找不到要修改的版本');
  const nextName = trimStr(name);
  if (!nextName) throw new Error('请填写版本名称');
  const nextCitation = citation === undefined ? (edition.citation || '') : trimStr(citation);
  const clash = data.editions.some(
    (item) => item.id !== edition.id && item.work === edition.work && item.name === nextName,
  );
  if (clash) throw new Error(`《${edition.work}》已有名为“${nextName}”的版本，请换一个名称`);
  edition.name = nextName;
  edition.citation = nextCitation;
  return edition;
}

export function deleteReading(data, { passageId, readingId } = {}) {
  const passage = getPassage(data, passageId);
  if (!passage) throw new Error('找不到对应的原句');
  if (passage.readings.length <= 1) {
    throw new Error('每一句至少保留一个原典版本；如需整体移除，请删除该句');
  }
  const index = passage.readings.findIndex((item) => item.id === readingId);
  if (index === -1) throw new Error('找不到要删除的版本原文');
  const [removed] = passage.readings.splice(index, 1);
  passage.updatedAt = isoNow();
  cleanupUnusedEditions(data);
  return { removed, passage };
}

export function updatePassageMeta(data, { passageId, chapter, sentenceNo } = {}) {
  const passage = getPassage(data, passageId);
  if (!passage) throw new Error('找不到要编辑的句目');
  const nextChapter = trimStr(chapter);
  const nextNo = Number(sentenceNo);
  if (!nextChapter) throw new Error('篇目不能为空');
  if (!Number.isInteger(nextNo) || nextNo < 1) throw new Error('第几句必须是大于 0 的整数');
  const clash = data.passages.find(
    (item) => item.id !== passage.id
      && item.work === passage.work
      && item.chapter === nextChapter
      && item.sentenceNo === nextNo,
  );
  if (clash) throw new Error(`《${passage.work}》·${nextChapter} 第 ${nextNo} 句已存在`);
  passage.chapter = nextChapter;
  passage.sentenceNo = nextNo;
  passage.updatedAt = isoNow();
  return passage;
}

export function deletePassage(data, { passageId } = {}) {
  const index = data.passages.findIndex((item) => item.id === passageId);
  if (index === -1) throw new Error('找不到要删除的句目');
  const [removed] = data.passages.splice(index, 1);
  const commentaries = data.commentaries.filter((item) => item.passageId === passageId);
  const notes = data.notes.filter((item) => item.passageId === passageId);
  data.commentaries = data.commentaries.filter((item) => item.passageId !== passageId);
  data.notes = data.notes.filter((item) => item.passageId !== passageId);
  cleanupUnusedEditions(data);
  return { removed, commentaries: commentaries.length, notes: notes.length };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeBookName(value) {
  let book = trimStr(value);
  if (book.length >= 2 && book.startsWith('《') && book.endsWith('》')) {
    book = book.slice(1, -1).trim();
  }
  return book;
}

export function addCommentary(data, input = {}) {
  const passage = getPassage(data, input.passageId);
  if (!passage) throw new Error('找不到要系注的原句');
  const author = trimStr(input.author);
  const body = trimStr(input.content);
  if (!author) throw new Error('请填写注者人名');
  if (!body) throw new Error('请填写注文');
  const now = isoNow();
  const commentary = {
    id: uid('c'),
    passageId: passage.id,
    author,
    book: normalizeBookName(input.book),
    bookAuthor: trimStr(input.bookAuthor),
    editor: trimStr(input.editor),
    publisher: trimStr(input.publisher),
    year: trimStr(input.year),
    page: trimStr(input.page),
    content: body,
    marks: [],
    createdAt: now,
    updatedAt: now,
  };
  data.commentaries.push(commentary);
  passage.updatedAt = now;
  return commentary;
}

export function updateCommentary(data, { id, author, book, bookAuthor, editor, publisher, year, page, content, marks } = {}) {
  const commentary = data.commentaries.find((item) => item.id === id);
  if (!commentary) throw new Error('找不到要修改的注');
  const nextAuthor = trimStr(author);
  if (!nextAuthor) throw new Error('请填写注者人名');
  const rawContent = content === undefined ? commentary.content : text(content);
  let nextContent;
  let nextMarks;
  if (marks !== undefined) {
    const formatted = trimFormattedText(rawContent, marks);
    nextContent = formatted.text;
    nextMarks = formatted.marks;
  } else {
    nextContent = trimStr(rawContent);
    nextMarks = nextContent === commentary.content ? normalizeMarks(commentary.marks, nextContent) : [];
  }
  if (!nextContent) throw new Error('请填写注文');
  commentary.author = nextAuthor;
  commentary.book = normalizeBookName(book);
  // bookAuthor（所据书目的作者）与 editor（所据书目的编者）是可选的补充信息：
  // 调用方没传（undefined）时保留原值，传空字符串才清空，避免旧调用路径误擦已有内容。
  commentary.bookAuthor = bookAuthor === undefined ? (commentary.bookAuthor || '') : trimStr(bookAuthor);
  commentary.editor = editor === undefined ? (commentary.editor || '') : trimStr(editor);
  commentary.publisher = trimStr(publisher);
  commentary.year = trimStr(year);
  commentary.page = trimStr(page);
  commentary.content = nextContent;
  commentary.marks = nextMarks;
  commentary.updatedAt = isoNow();
  const passage = getPassage(data, commentary.passageId);
  if (passage) passage.updatedAt = commentary.updatedAt;
  return commentary;
}

export function deleteCommentary(data, { id } = {}) {
  const index = data.commentaries.findIndex((item) => item.id === id);
  if (index === -1) throw new Error('找不到要删除的注');
  const [removed] = data.commentaries.splice(index, 1);
  const passage = getPassage(data, removed.passageId);
  if (passage) passage.updatedAt = isoNow();
  return removed;
}

export function addNote(data, input = {}) {
  const passage = getPassage(data, input.passageId);
  if (!passage) throw new Error('找不到要系按的原句');
  const body = trimStr(input.content);
  if (!body) throw new Error('请填写按文');
  const date = trimStr(input.date) || todayISO();
  if (!DATE_RE.test(date)) throw new Error('日期格式应为 YYYY-MM-DD');
  const now = isoNow();
  const note = {
    id: uid('n'),
    passageId: passage.id,
    content: body,
    marks: [],
    date,
    theme: trimStr(input.theme),
    createdAt: now,
    updatedAt: now,
  };
  data.notes.push(note);
  passage.updatedAt = now;
  return note;
}

export function updateNote(data, { id, content, marks, date, theme } = {}) {
  const note = data.notes.find((item) => item.id === id);
  if (!note) throw new Error('找不到要修改的按');
  const nextDate = trimStr(date) || todayISO();
  if (!DATE_RE.test(nextDate)) throw new Error('日期格式应为 YYYY-MM-DD');
  const rawContent = content === undefined ? note.content : text(content);
  let body;
  let nextMarks;
  if (marks !== undefined) {
    const formatted = trimFormattedText(rawContent, marks);
    body = formatted.text;
    nextMarks = formatted.marks;
  } else {
    body = trimStr(rawContent);
    nextMarks = body === note.content ? normalizeMarks(note.marks, body) : [];
  }
  if (!body) throw new Error('请填写按文');
  note.content = body;
  note.marks = nextMarks;
  note.date = nextDate;
  note.theme = trimStr(theme);
  note.updatedAt = isoNow();
  const passage = getPassage(data, note.passageId);
  if (passage) passage.updatedAt = note.updatedAt;
  return note;
}

export function deleteNote(data, { id } = {}) {
  const index = data.notes.findIndex((item) => item.id === id);
  if (index === -1) throw new Error('找不到要删除的按');
  const [removed] = data.notes.splice(index, 1);
  const passage = getPassage(data, removed.passageId);
  if (passage) passage.updatedAt = isoNow();
  return removed;
}

export function commentaryHaystack(commentary) {
  return [
    commentary.content,
    commentary.author,
    commentary.book,
    commentary.bookAuthor,
    commentary.editor,
    commentary.publisher,
    commentary.year,
    commentary.page,
  ]
    .join('\n')
    .toLocaleLowerCase();
}

export function noteHaystack(note) {
  return [note.content, note.theme, note.date].join('\n').toLocaleLowerCase();
}

export function getTerms(query) {
  const pieces = String(query ?? '').trim().split(/\s+/).filter(Boolean);
  return [...new Set(pieces.map((piece) => piece.toLocaleLowerCase()))];
}

export function matchesTerms(haystack, terms) {
  if (!terms || terms.length === 0) return true;
  const hay = String(haystack).toLocaleLowerCase();
  return terms.every((term) => hay.includes(term));
}

/**
 * 组合筛选 + 范围检索。
 * 检索范围：
 * - 全文：原典、注（含注者/书名/页码）、按（含日期/主题）任一命中即显示整张句卡；
 * - 原典：只看原文命中的版本，并收起注、按；
 * - 注：只列命中的注，前面保留一句原句作上下文；
 * - 按：只列命中的按，前面保留一句原句作上下文。
 * 空格分隔的多个词按“且”处理；不区分英文大小写。
 */
export function searchPassages(data, inputState = {}) {
  const state = {
    work: 'all',
    chapter: 'all',
    edition: 'all',
    theme: 'all',
    scope: 'all',
    query: '',
    ...inputState,
  };
  const scope = SCOPES.includes(state.scope) ? state.scope : 'all';
  const terms = getTerms(state.query);
  const editionById = new Map(data.editions.map((edition) => [edition.id, edition]));

  const commentariesByPassage = new Map();
  for (const commentary of data.commentaries) {
    if (!commentariesByPassage.has(commentary.passageId)) commentariesByPassage.set(commentary.passageId, []);
    commentariesByPassage.get(commentary.passageId).push(commentary);
  }
  const notesByPassage = new Map();
  for (const note of data.notes) {
    if (!notesByPassage.has(note.passageId)) notesByPassage.set(note.passageId, []);
    notesByPassage.get(note.passageId).push(note);
  }

  const workFilter = state.work && state.work !== 'all' ? state.work : null;
  const chapterFilter = state.chapter && state.chapter !== 'all' ? state.chapter : null;
  const editionFilter = state.edition && state.edition !== 'all' ? state.edition : null;
  const themeFilter = state.theme && state.theme !== 'all' ? state.theme : null;

  const scoped = [];
  for (const passage of getPassagesSorted(data)) {
    if (workFilter && passage.work !== workFilter) continue;
    if (chapterFilter && passage.chapter !== chapterFilter) continue;

    let readings = passage.readings.map((reading) => ({
      ...reading,
      edition: editionById.get(reading.editionId) || null,
    }));
    if (editionFilter) readings = readings.filter((reading) => reading.editionId === editionFilter);
    if (readings.length === 0) continue;

    const commentaries = (commentariesByPassage.get(passage.id) || []).slice();
    let notes = (notesByPassage.get(passage.id) || []).slice();
    if (themeFilter) {
      notes = notes.filter((note) => note.theme === themeFilter);
      if (notes.length === 0) continue;
    }
    scoped.push({ passage, readings, commentaries, notes });
  }

  const scopeCounts = { all: 0, original: 0, commentary: 0, note: 0 };
  const hitCounts = { original: 0, commentary: 0, note: 0 };
  const cards = [];

  for (const entry of scoped) {
    if (terms.length === 0) {
      for (const key of SCOPES) scopeCounts[key] += 1;
      cards.push({ ...entry, contextReading: null, focused: false });
      continue;
    }

    const matchedReadings = entry.readings.filter((reading) => matchesTerms(reading.text, terms));
    const matchedCommentaries = entry.commentaries.filter((commentary) => matchesTerms(commentaryHaystack(commentary), terms));
    const matchedNotes = entry.notes.filter((note) => matchesTerms(noteHaystack(note), terms));
    const hasOriginal = matchedReadings.length > 0;
    const hasCommentary = matchedCommentaries.length > 0;
    const hasNote = matchedNotes.length > 0;

    if (hasOriginal) {
      scopeCounts.original += 1;
      scopeCounts.all += 1;
    }
    if (hasCommentary) {
      scopeCounts.commentary += 1;
      if (!hasOriginal) scopeCounts.all += 1;
    }
    if (hasNote) {
      scopeCounts.note += 1;
      if (!hasOriginal && !hasCommentary) scopeCounts.all += 1;
    }
    hitCounts.original += matchedReadings.length;
    hitCounts.commentary += matchedCommentaries.length;
    hitCounts.note += matchedNotes.length;

    if (scope === 'all' && (hasOriginal || hasCommentary || hasNote)) {
      cards.push({ ...entry, contextReading: null, focused: false });
    } else if (scope === 'original' && hasOriginal) {
      cards.push({
        passage: entry.passage,
        readings: matchedReadings,
        commentaries: [],
        notes: [],
        contextReading: null,
        focused: true,
      });
    } else if (scope === 'commentary' && hasCommentary) {
      cards.push({
        passage: entry.passage,
        readings: [],
        commentaries: matchedCommentaries,
        notes: [],
        contextReading: entry.readings[0] || null,
        focused: true,
      });
    } else if (scope === 'note' && hasNote) {
      cards.push({
        passage: entry.passage,
        readings: [],
        commentaries: [],
        notes: matchedNotes,
        contextReading: entry.readings[0] || null,
        focused: true,
      });
    }
  }

  return {
    state: { ...state, scope },
    terms,
    hasQuery: terms.length > 0,
    cards,
    scopeCounts,
    hitCounts,
    totalPassages: data.passages.length,
    scopedCount: scoped.length,
  };
}
