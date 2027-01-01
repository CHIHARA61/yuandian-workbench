var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.js
var main_exports = {};
__export(main_exports, {
  default: () => YuandianWorkbenchPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian5 = require("obsidian");

// src/marks.js
var MARK_STYLES = ["underline", "wavy", "emphasis", "box", "bold", "italic", "highlight-yellow", "highlight-green"];
var MARK_GROUPS = {
  underline: "line",
  wavy: "line",
  emphasis: "line",
  box: "box",
  bold: "bold",
  italic: "italic",
  "highlight-yellow": "highlight",
  "highlight-green": "highlight"
};
var MARK_LABELS = {
  underline: "下划线",
  wavy: "波浪线",
  emphasis: "底部圈点",
  box: "方框",
  bold: "加粗",
  italic: "斜体",
  "highlight-yellow": "黄色高亮",
  "highlight-green": "绿色高亮"
};
var MARK_STACK_ORDER = ["box", "highlight-yellow", "highlight-green", "bold", "italic", "underline", "wavy", "emphasis"];
var STACK_RANK = Object.fromEntries(MARK_STACK_ORDER.map((style, index) => [style, index]));
function styleRank(style) {
  return STACK_RANK[style] ?? MARK_STACK_ORDER.length;
}
function isHighSurrogate(code) {
  return code >= 55296 && code <= 56319;
}
function isLowSurrogate(code) {
  return code >= 56320 && code <= 57343;
}
function alignStart(value, index) {
  if (index > 0 && index < value.length && isLowSurrogate(value.charCodeAt(index)) && isHighSurrogate(value.charCodeAt(index - 1))) {
    return index - 1;
  }
  return index;
}
function alignEnd(value, index) {
  if (index > 0 && index < value.length && isLowSurrogate(value.charCodeAt(index)) && isHighSurrogate(value.charCodeAt(index - 1))) {
    return index + 1;
  }
  return index;
}
function clampOffset(raw, length) {
  const number = Number(raw);
  if (!Number.isFinite(number)) return null;
  return Math.min(length, Math.max(0, Math.floor(number)));
}
function cloneMarks(marks) {
  return (Array.isArray(marks) ? marks : []).filter((mark) => mark && typeof mark === "object").map((mark) => ({ start: mark.start, end: mark.end, style: mark.style }));
}
function normalizeMarks(rawMarks, rawText) {
  const value = String(rawText ?? "");
  const length = value.length;
  if (!Array.isArray(rawMarks) || length === 0) return [];
  const candidates = [];
  rawMarks.forEach((entry, index) => {
    if (!entry || typeof entry !== "object") return;
    const style = entry.style;
    if (!MARK_STYLES.includes(style)) return;
    let start = clampOffset(entry.start, length);
    let end = clampOffset(entry.end, length);
    if (start === null || end === null) return;
    start = alignStart(value, start);
    end = alignEnd(value, end);
    if (start >= end) return;
    candidates.push({ start, end, style, index });
  });
  if (candidates.length === 0) return [];
  candidates.sort((a, b) => a.start - b.start || b.end - a.end || a.index - b.index);
  const acceptedByGroup = /* @__PURE__ */ new Map();
  const pieces = [];
  for (const mark of candidates) {
    const group = MARK_GROUPS[mark.style];
    const taken = acceptedByGroup.get(group) || [];
    let segments = [{ start: mark.start, end: mark.end }];
    for (const used of taken) {
      const remaining = [];
      for (const segment of segments) {
        if (used.end <= segment.start || used.start >= segment.end) {
          remaining.push(segment);
          continue;
        }
        if (segment.start < used.start) remaining.push({ start: segment.start, end: used.start });
        if (used.end < segment.end) remaining.push({ start: used.end, end: segment.end });
      }
      segments = remaining;
      if (segments.length === 0) break;
    }
    for (const segment of segments) {
      if (segment.start >= segment.end) continue;
      pieces.push({ start: segment.start, end: segment.end, style: mark.style });
      taken.push({ start: segment.start, end: segment.end });
    }
    acceptedByGroup.set(group, taken);
  }
  if (pieces.length === 0) return [];
  pieces.sort((a, b) => a.start - b.start || styleRank(a.style) - styleRank(b.style) || a.end - b.end);
  const merged = [];
  const lastByStyle = /* @__PURE__ */ new Map();
  for (const piece of pieces) {
    const previous = lastByStyle.get(piece.style);
    if (previous && piece.start <= previous.end) {
      if (piece.end > previous.end) previous.end = piece.end;
      continue;
    }
    const copy = { start: piece.start, end: piece.end, style: piece.style };
    merged.push(copy);
    lastByStyle.set(piece.style, copy);
  }
  merged.sort((a, b) => a.start - b.start || styleRank(a.style) - styleRank(b.style) || a.end - b.end);
  return merged;
}
function subtractRange(marks, start, end, filter) {
  const next = [];
  for (const mark of marks) {
    if (!filter(mark) || mark.end <= start || mark.start >= end) {
      next.push({ start: mark.start, end: mark.end, style: mark.style });
      continue;
    }
    if (mark.start < start) next.push({ start: mark.start, end: start, style: mark.style });
    if (mark.end > end) next.push({ start: end, end: mark.end, style: mark.style });
  }
  return next;
}
function coversSelection(marks, style, start, end) {
  let cursor = start;
  for (const mark of marks) {
    if (mark.style !== style) continue;
    if (mark.end <= cursor) continue;
    if (mark.start > cursor) return false;
    cursor = Math.max(cursor, mark.end);
    if (cursor >= end) return true;
  }
  return cursor >= end;
}
function selectionStyleState(rawMarks, start, end, rawText) {
  const state = Object.fromEntries(MARK_STYLES.map((style) => [style, false]));
  const value = String(rawText ?? "");
  const marks = normalizeMarks(rawMarks, value);
  const length = value.length || Math.max(0, ...marks.map((mark) => mark.end), 0);
  let from = clampOffset(start, length);
  let to = clampOffset(end, length);
  if (from === null || to === null) return state;
  if (value.length > 0) {
    from = alignStart(value, from);
    to = alignEnd(value, to);
  }
  if (from >= to) return state;
  for (const style of MARK_STYLES) {
    state[style] = coversSelection(marks, style, from, to);
  }
  return state;
}
function toggleMarkStyle(rawMarks, start, end, style, rawText) {
  const value = String(rawText ?? "");
  const marks = normalizeMarks(rawMarks, value);
  if (!MARK_STYLES.includes(style)) return marks;
  const length = value.length;
  let from = clampOffset(start, length);
  let to = clampOffset(end, length);
  if (from === null || to === null) return marks;
  from = alignStart(value, from);
  to = alignEnd(value, to);
  if (from >= to) return marks;
  const group = MARK_GROUPS[style];
  if (coversSelection(marks, style, from, to)) {
    return normalizeMarks(subtractRange(marks, from, to, (mark) => mark.style === style), value);
  }
  const next = subtractRange(marks, from, to, (mark) => MARK_GROUPS[mark.style] === group);
  next.push({ start: from, end: to, style });
  return normalizeMarks(next, value);
}
function adjustMarksForEdit(rawMarks, rawOldText, rawNewText) {
  const oldText = String(rawOldText ?? "");
  const newText = String(rawNewText ?? "");
  const marks = normalizeMarks(rawMarks, oldText);
  if (oldText === newText) return marks;
  let prefix = 0;
  const maxPrefix = Math.min(oldText.length, newText.length);
  while (prefix < maxPrefix && oldText.charCodeAt(prefix) === newText.charCodeAt(prefix)) prefix += 1;
  while (prefix > 0 && prefix < oldText.length && prefix < newText.length && isLowSurrogate(oldText.charCodeAt(prefix)) && isHighSurrogate(oldText.charCodeAt(prefix - 1)) && isLowSurrogate(newText.charCodeAt(prefix)) && isHighSurrogate(newText.charCodeAt(prefix - 1))) {
    prefix -= 1;
  }
  let oldEnd = oldText.length;
  let newEnd = newText.length;
  while (oldEnd > prefix && newEnd > prefix && oldText.charCodeAt(oldEnd - 1) === newText.charCodeAt(newEnd - 1)) {
    oldEnd -= 1;
    newEnd -= 1;
  }
  while (oldEnd > prefix && oldEnd < oldText.length && isLowSurrogate(oldText.charCodeAt(oldEnd)) && isHighSurrogate(oldText.charCodeAt(oldEnd - 1)) && newEnd > prefix && newEnd < newText.length && isLowSurrogate(newText.charCodeAt(newEnd)) && isHighSurrogate(newText.charCodeAt(newEnd - 1))) {
    oldEnd -= 1;
    newEnd -= 1;
  }
  const inserted = newEnd - prefix;
  const delta = newEnd - oldEnd;
  const next = [];
  for (const mark of marks) {
    let start = mark.start;
    let end = mark.end;
    if (oldEnd === prefix) {
      if (prefix < start) {
        start += inserted;
        end += inserted;
      } else if (prefix <= end) {
        end += inserted;
      }
    } else if (end <= prefix) {
    } else if (start >= oldEnd) {
      start += delta;
      end += delta;
    } else if (prefix <= start && end <= oldEnd) {
      continue;
    } else {
      start = start < prefix ? start : prefix;
      end = end > oldEnd ? end + delta : prefix + inserted;
      if (end < start) end = start;
    }
    if (end > start) next.push({ start, end, style: mark.style });
  }
  return normalizeMarks(next, newText);
}
function trimFormattedText(rawText, rawMarks) {
  const raw = String(rawText ?? "");
  const trimmed = raw.trim();
  if (trimmed === raw) return { text: trimmed, marks: normalizeMarks(rawMarks, raw) };
  if (!trimmed) return { text: "", marks: [] };
  const leading = raw.length - raw.trimStart().length;
  const shifted = normalizeMarks(rawMarks, raw).map((mark) => ({
    start: mark.start - leading,
    end: mark.end - leading,
    style: mark.style
  }));
  return { text: trimmed, marks: normalizeMarks(shifted, trimmed) };
}
function marksKey(rawMarks, rawText) {
  return normalizeMarks(rawMarks, rawText).map((mark) => `${mark.start}-${mark.end}:${mark.style}`).join("|");
}

// src/model.js
var SCHEMA_VERSION = 1;
var VIEW_TYPE = "yuandian-workbench";
var SCOPES = ["all", "original", "commentary", "note"];
var SCOPE_LABELS = { all: "全文", original: "原典", commentary: "注", note: "按" };
var uidCounter = 0;
function uid(prefix = "id") {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${(uidCounter++).toString(36)}_${random}`;
}
function isoNow() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function todayISO(date = /* @__PURE__ */ new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function trimStr(value) {
  return String(value ?? "").trim();
}
function text(value) {
  return String(value ?? "");
}
function makeId(prefix, raw, fallback) {
  const id = trimStr(raw);
  return id || fallback || uid(prefix);
}
function collator() {
  return new Intl.Collator("zh-Hans-CN", { numeric: true, sensitivity: "base" });
}
function createEmptyData() {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: { autoOpen: true },
    editions: [],
    passages: [],
    commentaries: [],
    notes: []
  };
}
function normalizeData(raw) {
  const base = raw && typeof raw === "object" ? raw : {};
  const fallbackNow = isoNow();
  const editions = (Array.isArray(base.editions) ? base.editions : []).filter((item) => item && typeof item === "object").map((item) => ({
    id: makeId("e", item.id),
    work: trimStr(item.work),
    name: trimStr(item.name),
    citation: trimStr(item.citation)
  })).filter((item) => item.work && item.name);
  const passages = (Array.isArray(base.passages) ? base.passages : []).filter((item) => item && typeof item === "object").map((item) => {
    const createdAt = trimStr(item.createdAt) || fallbackNow;
    return {
      id: makeId("p", item.id),
      work: trimStr(item.work),
      chapter: trimStr(item.chapter),
      sentenceNo: Math.max(1, Math.floor(Number(item.sentenceNo) || 1)),
      readings: (Array.isArray(item.readings) ? item.readings : []).filter((reading) => reading && typeof reading === "object").map((reading) => {
        const body = text(reading.text);
        return {
          id: makeId("r", reading.id),
          editionId: trimStr(reading.editionId),
          text: body,
          marks: normalizeMarks(reading.marks, body)
        };
      }).filter((reading) => reading.editionId && reading.text.trim()),
      createdAt,
      updatedAt: trimStr(item.updatedAt) || createdAt
    };
  }).filter((item) => item.work && item.chapter && item.readings.length > 0);
  const commentaries = (Array.isArray(base.commentaries) ? base.commentaries : []).filter((item) => item && typeof item === "object").map((item) => {
    const createdAt = trimStr(item.createdAt) || fallbackNow;
    const body = text(item.content);
    return {
      id: makeId("c", item.id),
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
      updatedAt: trimStr(item.updatedAt) || createdAt
    };
  }).filter((item) => item.passageId && item.content.trim());
  const notes = (Array.isArray(base.notes) ? base.notes : []).filter((item) => item && typeof item === "object").map((item) => {
    const createdAt = trimStr(item.createdAt) || fallbackNow;
    const body = text(item.content);
    return {
      id: makeId("n", item.id),
      passageId: trimStr(item.passageId),
      content: body,
      marks: normalizeMarks(item.marks, body),
      date: trimStr(item.date) || todayISO(),
      theme: trimStr(item.theme),
      createdAt,
      updatedAt: trimStr(item.updatedAt) || createdAt
    };
  }).filter((item) => item.passageId && item.content.trim());
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: { autoOpen: true, ...base.settings && typeof base.settings === "object" ? base.settings : {} },
    editions,
    passages,
    commentaries,
    notes
  };
}
function getPassage(data, passageId) {
  return data.passages.find((item) => item.id === passageId) || null;
}
function getEdition(data, editionId) {
  return data.editions.find((item) => item.id === editionId) || null;
}
function getPassagesSorted(data) {
  const compare = collator();
  const workOrder = new Map([...new Set(data.passages.map((item) => item.work))].sort(compare.compare).map((work, index) => [work, index]));
  const chapterOrder = /* @__PURE__ */ new Map();
  for (const passage of data.passages) {
    const key = `${passage.work}\0${passage.chapter}`;
    if (!chapterOrder.has(key)) chapterOrder.set(key, chapterOrder.size);
  }
  return [...data.passages].sort((a, b) => {
    const byWork = workOrder.get(a.work) - workOrder.get(b.work);
    if (byWork !== 0) return byWork;
    const byChapter = chapterOrder.get(`${a.work}\0${a.chapter}`) - chapterOrder.get(`${b.work}\0${b.chapter}`);
    if (byChapter !== 0) return byChapter;
    if (a.sentenceNo !== b.sentenceNo) return a.sentenceNo - b.sentenceNo;
    return String(a.createdAt).localeCompare(String(b.createdAt));
  });
}
function getWorks(data) {
  const compare = collator();
  return [...new Set(data.passages.map((item) => item.work))].sort(compare.compare);
}
function getChapters(data, work) {
  const chapters = [];
  const seen = /* @__PURE__ */ new Set();
  for (const passage of data.passages) {
    if (work && passage.work !== work) continue;
    if (!seen.has(passage.chapter)) {
      seen.add(passage.chapter);
      chapters.push(passage.chapter);
    }
  }
  return chapters;
}
function getEditions(data, work) {
  const used = /* @__PURE__ */ new Set();
  for (const passage of data.passages) {
    for (const reading of passage.readings) used.add(reading.editionId);
  }
  return data.editions.filter((item) => item.work === work && used.has(item.id));
}
function getThemes(data) {
  const compare = collator();
  return [...new Set(data.notes.map((item) => item.theme).filter(Boolean))].sort(compare.compare);
}
function getStats(data) {
  const usedEditions = /* @__PURE__ */ new Set();
  for (const passage of data.passages) {
    for (const reading of passage.readings) usedEditions.add(reading.editionId);
  }
  return {
    works: getWorks(data).length,
    passages: data.passages.length,
    editions: data.editions.filter((item) => usedEditions.has(item.id)).length,
    commentaries: data.commentaries.length,
    notes: data.notes.length
  };
}
function cleanupUnusedEditions(data) {
  const used = /* @__PURE__ */ new Set();
  for (const passage of data.passages) {
    for (const reading of passage.readings) used.add(reading.editionId);
  }
  const before = data.editions.length;
  data.editions = data.editions.filter((item) => used.has(item.id));
  return before - data.editions.length;
}
function findPassage(data, work, chapter, sentenceNo) {
  const w = trimStr(work);
  const c = trimStr(chapter);
  const n = Number(sentenceNo);
  return data.passages.find((item) => item.work === w && item.chapter === c && item.sentenceNo === n) || null;
}
function nextSentenceNo(data, work, chapter) {
  const w = trimStr(work);
  const c = trimStr(chapter);
  let max = 0;
  for (const passage of data.passages) {
    if (passage.work === w && passage.chapter === c) max = Math.max(max, passage.sentenceNo);
  }
  return max + 1;
}
function resolveEdition(data, work, { editionId = "", newName = "", newCitation = "" } = {}) {
  const w = trimStr(work);
  if (!w) throw new Error("请填写原典名称");
  if (editionId) {
    const existing = data.editions.find((item) => item.id === editionId && item.work === w);
    if (!existing) throw new Error("所选版本不存在，请重新选择");
    return existing;
  }
  const name = trimStr(newName);
  if (!name) throw new Error("请选择已有版本，或填写新版本名称");
  const citation = trimStr(newCitation);
  let edition = data.editions.find((item) => item.work === w && item.name === name);
  if (edition) {
    if (!edition.citation && citation) edition.citation = citation;
    return edition;
  }
  edition = { id: uid("e"), work: w, name, citation };
  data.editions.push(edition);
  return edition;
}
var ENDERS = /* @__PURE__ */ new Set(["。", "！", "？", "!", "?", "…"]);
var CLOSERS = /* @__PURE__ */ new Set(["”", "’", "」", "』", "）", ")", "】", "》", "〉", '"', "'", "］", "]"]);
function splitSentences(input, mode = "line") {
  const normalized = text(input).replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n").map((line) => line.trim()).filter(Boolean);
  if (mode !== "auto") return lines;
  const sentences = [];
  for (const line of lines) {
    let buffer = "";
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
        buffer = "";
      }
      index += 1;
    }
    const tail = buffer.trim();
    if (tail) sentences.push(tail);
  }
  return sentences;
}
function buildImportPlan(data, options = {}) {
  const work = trimStr(options.work);
  const chapter = trimStr(options.chapter);
  const editionId = trimStr(options.editionId);
  const mode = options.mode === "merge" ? "merge" : "append";
  const overwrite = Boolean(options.overwrite);
  const texts = (Array.isArray(options.texts) ? options.texts : []).map((item) => String(item ?? "").trim()).filter(Boolean);
  const requestedStart = Math.floor(Number(options.startNo));
  const startNo = mode === "merge" ? Number.isFinite(requestedStart) && requestedStart >= 1 ? requestedStart : 1 : nextSentenceNo(data, work, chapter);
  const counts = { total: texts.length, create: 0, addReading: 0, overwrite: 0, skip: 0 };
  const items = texts.map((sentence, offset) => {
    const sentenceNo = startNo + offset;
    const existing = findPassage(data, work, chapter, sentenceNo);
    let action = "create";
    let readingId = null;
    if (existing) {
      const same = editionId ? existing.readings.find((reading) => reading.editionId === editionId) : null;
      if (same) {
        action = overwrite ? "overwrite" : "skip";
        readingId = same.id;
      } else {
        action = "addReading";
      }
    }
    counts[action] += 1;
    return {
      index: offset,
      sentenceNo,
      text: sentence,
      action,
      passageId: existing ? existing.id : null,
      readingId
    };
  });
  return { work, chapter, editionId, mode, overwrite, startNo, items, counts };
}
function applyImportPlan(data, plan, { now = isoNow() } = {}) {
  const createdPassageIds = [];
  const touchedPassageIds = [];
  const touchedSet = /* @__PURE__ */ new Set();
  for (const item of plan.items) {
    if (item.action === "skip") continue;
    let passage = item.passageId ? getPassage(data, item.passageId) : null;
    if (item.action === "create") {
      passage = {
        id: uid("p"),
        work: plan.work,
        chapter: plan.chapter,
        sentenceNo: item.sentenceNo,
        readings: [{ id: uid("r"), editionId: plan.editionId, text: item.text, marks: [] }],
        createdAt: now,
        updatedAt: now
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
    if (item.action === "addReading") {
      passage.readings.push({ id: uid("r"), editionId: plan.editionId, text: item.text, marks: [] });
      passage.updatedAt = now;
      if (!touchedSet.has(passage.id)) {
        touchedPassageIds.push(passage.id);
        touchedSet.add(passage.id);
      }
    } else if (item.action === "overwrite") {
      const reading = passage.readings.find((entry) => entry.id === item.readingId) || passage.readings.find((entry) => entry.editionId === plan.editionId);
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
    lastPassageId: touchedPassageIds[touchedPassageIds.length - 1] || null
  };
}
function importPassages(data, options = {}) {
  const work = trimStr(options.work);
  const chapter = trimStr(options.chapter);
  if (!work) throw new Error("请填写原典名称");
  if (!chapter) throw new Error("请填写篇目");
  const texts = (Array.isArray(options.texts) ? options.texts : []).map((item) => String(item ?? "").trim()).filter(Boolean);
  if (texts.length === 0) throw new Error("没有可导入的语句，请粘贴原文");
  const mode = options.mode === "merge" ? "merge" : "append";
  const startNo = Math.floor(Number(options.startNo));
  const hasStartNo = options.startNo !== void 0 && options.startNo !== null && options.startNo !== "";
  if (mode === "merge" && hasStartNo && (!Number.isFinite(startNo) || startNo < 1 || startNo !== Number(options.startNo))) {
    throw new Error("起始句号必须是大于 0 的整数");
  }
  if (mode === "merge" && !options.editionId && !trimStr(options.newName)) {
    throw new Error("请选择已有版本，或填写新版本名称");
  }
  const edition = resolveEdition(data, work, options);
  const plan = buildImportPlan(data, {
    work,
    chapter,
    editionId: edition.id,
    texts,
    mode,
    overwrite: Boolean(options.overwrite),
    startNo
  });
  if (plan.counts.create + plan.counts.addReading + plan.counts.overwrite === 0) {
    cleanupUnusedEditions(data);
    throw new Error("这些句在此版本下都已存在。如需覆盖原文，请勾选“覆盖已有版本”。");
  }
  const summary = applyImportPlan(data, plan);
  return { edition, plan, summary };
}
function addPassage(data, input = {}) {
  const work = trimStr(input.work);
  const chapter = trimStr(input.chapter);
  const body = trimStr(input.text);
  if (!work) throw new Error("请填写原典名称");
  if (!chapter) throw new Error("请填写篇目");
  const hasSentenceNo = input.sentenceNo !== void 0 && input.sentenceNo !== null && input.sentenceNo !== "";
  const sentenceNo = hasSentenceNo ? Number(input.sentenceNo) : nextSentenceNo(data, work, chapter);
  if (!Number.isInteger(sentenceNo) || sentenceNo < 1) throw new Error("第几句必须是大于 0 的整数");
  if (!body) throw new Error("请填写原典原文");
  const existing = findPassage(data, work, chapter, sentenceNo);
  if (existing) {
    throw new Error(`《${work}》·${chapter} 第 ${sentenceNo} 句已存在。要补充另一版本，请在原句上点“＋ 版本”，或使用批量导入的“合并已有句”。`);
  }
  const edition = resolveEdition(data, work, input);
  const now = isoNow();
  const passage = {
    id: uid("p"),
    work,
    chapter,
    sentenceNo,
    readings: [{ id: uid("r"), editionId: edition.id, text: body, marks: [] }],
    createdAt: now,
    updatedAt: now
  };
  data.passages.push(passage);
  return { passage, edition };
}
function addReading(data, input = {}) {
  const passage = getPassage(data, input.passageId);
  if (!passage) throw new Error("找不到要补充的原句");
  const body = trimStr(input.text);
  if (!body) throw new Error("请填写这一版本的原文");
  const edition = resolveEdition(data, passage.work, input);
  if (passage.readings.some((reading2) => reading2.editionId === edition.id)) {
    throw new Error(`第 ${passage.sentenceNo} 句已有“${edition.name}”这一版本，可直接编辑原文`);
  }
  const reading = { id: uid("r"), editionId: edition.id, text: body, marks: [] };
  passage.readings.push(reading);
  passage.updatedAt = isoNow();
  return { reading, edition };
}
function updateReading(data, { passageId, readingId, text: body, marks, editionName, editionCitation } = {}) {
  const passage = getPassage(data, passageId);
  if (!passage) throw new Error("找不到要修改的原句");
  const reading = passage.readings.find((item) => item.id === readingId);
  if (!reading) throw new Error("找不到要修改的版本原文");
  const rawBody = body === void 0 ? reading.text : text(body);
  let nextText;
  let nextMarks;
  if (marks !== void 0) {
    const formatted = trimFormattedText(rawBody, marks);
    nextText = formatted.text;
    nextMarks = formatted.marks;
  } else {
    nextText = trimStr(rawBody);
    nextMarks = nextText === reading.text ? normalizeMarks(reading.marks, nextText) : [];
  }
  if (!nextText) throw new Error("原文不能为空");
  const edition = data.editions.find((item) => item.id === reading.editionId) || null;
  let editionPatch = null;
  if (editionName !== void 0 || editionCitation !== void 0) {
    if (!edition) throw new Error("找不到这一句对应的版本，无法修改版本信息");
    const nextName = editionName === void 0 ? edition.name : trimStr(editionName);
    const nextCitation = editionCitation === void 0 ? edition.citation || "" : trimStr(editionCitation);
    if (!nextName) throw new Error("请填写版本名称");
    const clash = data.editions.some(
      (item) => item.id !== edition.id && item.work === edition.work && item.name === nextName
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
function deleteReading(data, { passageId, readingId } = {}) {
  const passage = getPassage(data, passageId);
  if (!passage) throw new Error("找不到对应的原句");
  if (passage.readings.length <= 1) {
    throw new Error("每一句至少保留一个原典版本；如需整体移除，请删除该句");
  }
  const index = passage.readings.findIndex((item) => item.id === readingId);
  if (index === -1) throw new Error("找不到要删除的版本原文");
  const [removed] = passage.readings.splice(index, 1);
  passage.updatedAt = isoNow();
  cleanupUnusedEditions(data);
  return { removed, passage };
}
function updatePassageMeta(data, { passageId, chapter, sentenceNo } = {}) {
  const passage = getPassage(data, passageId);
  if (!passage) throw new Error("找不到要编辑的句目");
  const nextChapter = trimStr(chapter);
  const nextNo = Number(sentenceNo);
  if (!nextChapter) throw new Error("篇目不能为空");
  if (!Number.isInteger(nextNo) || nextNo < 1) throw new Error("第几句必须是大于 0 的整数");
  const clash = data.passages.find(
    (item) => item.id !== passage.id && item.work === passage.work && item.chapter === nextChapter && item.sentenceNo === nextNo
  );
  if (clash) throw new Error(`《${passage.work}》·${nextChapter} 第 ${nextNo} 句已存在`);
  passage.chapter = nextChapter;
  passage.sentenceNo = nextNo;
  passage.updatedAt = isoNow();
  return passage;
}
function deletePassage(data, { passageId } = {}) {
  const index = data.passages.findIndex((item) => item.id === passageId);
  if (index === -1) throw new Error("找不到要删除的句目");
  const [removed] = data.passages.splice(index, 1);
  const commentaries = data.commentaries.filter((item) => item.passageId === passageId);
  const notes = data.notes.filter((item) => item.passageId === passageId);
  data.commentaries = data.commentaries.filter((item) => item.passageId !== passageId);
  data.notes = data.notes.filter((item) => item.passageId !== passageId);
  cleanupUnusedEditions(data);
  return { removed, commentaries: commentaries.length, notes: notes.length };
}
var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function normalizeBookName(value) {
  let book = trimStr(value);
  if (book.length >= 2 && book.startsWith("《") && book.endsWith("》")) {
    book = book.slice(1, -1).trim();
  }
  return book;
}
function addCommentary(data, input = {}) {
  const passage = getPassage(data, input.passageId);
  if (!passage) throw new Error("找不到要系注的原句");
  const author = trimStr(input.author);
  const body = trimStr(input.content);
  if (!author) throw new Error("请填写注者人名");
  if (!body) throw new Error("请填写注文");
  const now = isoNow();
  const commentary = {
    id: uid("c"),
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
    updatedAt: now
  };
  data.commentaries.push(commentary);
  passage.updatedAt = now;
  return commentary;
}
function updateCommentary(data, { id, author, book, bookAuthor, editor, publisher, year, page, content, marks } = {}) {
  const commentary = data.commentaries.find((item) => item.id === id);
  if (!commentary) throw new Error("找不到要修改的注");
  const nextAuthor = trimStr(author);
  if (!nextAuthor) throw new Error("请填写注者人名");
  const rawContent = content === void 0 ? commentary.content : text(content);
  let nextContent;
  let nextMarks;
  if (marks !== void 0) {
    const formatted = trimFormattedText(rawContent, marks);
    nextContent = formatted.text;
    nextMarks = formatted.marks;
  } else {
    nextContent = trimStr(rawContent);
    nextMarks = nextContent === commentary.content ? normalizeMarks(commentary.marks, nextContent) : [];
  }
  if (!nextContent) throw new Error("请填写注文");
  commentary.author = nextAuthor;
  commentary.book = normalizeBookName(book);
  commentary.bookAuthor = bookAuthor === void 0 ? commentary.bookAuthor || "" : trimStr(bookAuthor);
  commentary.editor = editor === void 0 ? commentary.editor || "" : trimStr(editor);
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
function deleteCommentary(data, { id } = {}) {
  const index = data.commentaries.findIndex((item) => item.id === id);
  if (index === -1) throw new Error("找不到要删除的注");
  const [removed] = data.commentaries.splice(index, 1);
  const passage = getPassage(data, removed.passageId);
  if (passage) passage.updatedAt = isoNow();
  return removed;
}
function addNote(data, input = {}) {
  const passage = getPassage(data, input.passageId);
  if (!passage) throw new Error("找不到要系按的原句");
  const body = trimStr(input.content);
  if (!body) throw new Error("请填写按文");
  const date = trimStr(input.date) || todayISO();
  if (!DATE_RE.test(date)) throw new Error("日期格式应为 YYYY-MM-DD");
  const now = isoNow();
  const note = {
    id: uid("n"),
    passageId: passage.id,
    content: body,
    marks: [],
    date,
    theme: trimStr(input.theme),
    createdAt: now,
    updatedAt: now
  };
  data.notes.push(note);
  passage.updatedAt = now;
  return note;
}
function updateNote(data, { id, content, marks, date, theme } = {}) {
  const note = data.notes.find((item) => item.id === id);
  if (!note) throw new Error("找不到要修改的按");
  const nextDate = trimStr(date) || todayISO();
  if (!DATE_RE.test(nextDate)) throw new Error("日期格式应为 YYYY-MM-DD");
  const rawContent = content === void 0 ? note.content : text(content);
  let body;
  let nextMarks;
  if (marks !== void 0) {
    const formatted = trimFormattedText(rawContent, marks);
    body = formatted.text;
    nextMarks = formatted.marks;
  } else {
    body = trimStr(rawContent);
    nextMarks = body === note.content ? normalizeMarks(note.marks, body) : [];
  }
  if (!body) throw new Error("请填写按文");
  note.content = body;
  note.marks = nextMarks;
  note.date = nextDate;
  note.theme = trimStr(theme);
  note.updatedAt = isoNow();
  const passage = getPassage(data, note.passageId);
  if (passage) passage.updatedAt = note.updatedAt;
  return note;
}
function deleteNote(data, { id } = {}) {
  const index = data.notes.findIndex((item) => item.id === id);
  if (index === -1) throw new Error("找不到要删除的按");
  const [removed] = data.notes.splice(index, 1);
  const passage = getPassage(data, removed.passageId);
  if (passage) passage.updatedAt = isoNow();
  return removed;
}
function commentaryHaystack(commentary) {
  return [
    commentary.content,
    commentary.author,
    commentary.book,
    commentary.bookAuthor,
    commentary.editor,
    commentary.publisher,
    commentary.year,
    commentary.page
  ].join("\n").toLocaleLowerCase();
}
function noteHaystack(note) {
  return [note.content, note.theme, note.date].join("\n").toLocaleLowerCase();
}
function getTerms(query) {
  const pieces = String(query ?? "").trim().split(/\s+/).filter(Boolean);
  return [...new Set(pieces.map((piece) => piece.toLocaleLowerCase()))];
}
function matchesTerms(haystack, terms) {
  if (!terms || terms.length === 0) return true;
  const hay = String(haystack).toLocaleLowerCase();
  return terms.every((term) => hay.includes(term));
}
function searchPassages(data, inputState = {}) {
  const state = {
    work: "all",
    chapter: "all",
    edition: "all",
    theme: "all",
    scope: "all",
    query: "",
    ...inputState
  };
  const scope = SCOPES.includes(state.scope) ? state.scope : "all";
  const terms = getTerms(state.query);
  const editionById = new Map(data.editions.map((edition) => [edition.id, edition]));
  const commentariesByPassage = /* @__PURE__ */ new Map();
  for (const commentary of data.commentaries) {
    if (!commentariesByPassage.has(commentary.passageId)) commentariesByPassage.set(commentary.passageId, []);
    commentariesByPassage.get(commentary.passageId).push(commentary);
  }
  const notesByPassage = /* @__PURE__ */ new Map();
  for (const note of data.notes) {
    if (!notesByPassage.has(note.passageId)) notesByPassage.set(note.passageId, []);
    notesByPassage.get(note.passageId).push(note);
  }
  const workFilter = state.work && state.work !== "all" ? state.work : null;
  const chapterFilter = state.chapter && state.chapter !== "all" ? state.chapter : null;
  const editionFilter = state.edition && state.edition !== "all" ? state.edition : null;
  const themeFilter = state.theme && state.theme !== "all" ? state.theme : null;
  const scoped = [];
  for (const passage of getPassagesSorted(data)) {
    if (workFilter && passage.work !== workFilter) continue;
    if (chapterFilter && passage.chapter !== chapterFilter) continue;
    let readings = passage.readings.map((reading) => ({
      ...reading,
      edition: editionById.get(reading.editionId) || null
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
    if (scope === "all" && (hasOriginal || hasCommentary || hasNote)) {
      cards.push({ ...entry, contextReading: null, focused: false });
    } else if (scope === "original" && hasOriginal) {
      cards.push({
        passage: entry.passage,
        readings: matchedReadings,
        commentaries: [],
        notes: [],
        contextReading: null,
        focused: true
      });
    } else if (scope === "commentary" && hasCommentary) {
      cards.push({
        passage: entry.passage,
        readings: [],
        commentaries: matchedCommentaries,
        notes: [],
        contextReading: entry.readings[0] || null,
        focused: true
      });
    } else if (scope === "note" && hasNote) {
      cards.push({
        passage: entry.passage,
        readings: [],
        commentaries: [],
        notes: matchedNotes,
        contextReading: entry.readings[0] || null,
        focused: true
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
    scopedCount: scoped.length
  };
}

// src/view.js
var import_obsidian4 = require("obsidian");

// src/modals.js
var import_obsidian2 = require("obsidian");

// src/ui.js
var import_obsidian = require("obsidian");
function h(tag, options = {}, ...children) {
  const el = document.createElement(tag);
  if (options.cls) {
    el.className = Array.isArray(options.cls) ? options.cls.filter(Boolean).join(" ") : options.cls;
  }
  if (options.text !== void 0 && options.text !== null) el.textContent = String(options.text);
  if (options.attrs) {
    for (const [key, value] of Object.entries(options.attrs)) {
      if (value === void 0 || value === null || value === false) continue;
      el.setAttribute(key, value === true ? "" : String(value));
    }
  }
  if (options.dataset) {
    for (const [key, value] of Object.entries(options.dataset)) {
      if (value === void 0 || value === null) continue;
      el.dataset[key] = String(value);
    }
  }
  if (options.style) {
    for (const [key, value] of Object.entries(options.style)) {
      if (value !== void 0 && value !== null) el.style[key] = String(value);
    }
  }
  appendChildren(el, children);
  return el;
}
function appendChildren(parent, children) {
  for (const child of children) {
    if (child === null || child === void 0 || child === false) continue;
    if (Array.isArray(child)) {
      appendChildren(parent, child);
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}
function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}
function icon(name, cls = "") {
  const span = h("span", { cls: `yd-icon ${cls}`.trim(), attrs: { "aria-hidden": "true" } });
  (0, import_obsidian.setIcon)(span, name);
  return span;
}
function iconButton(iconName, label, options = {}) {
  const { action, dataset, cls = "", disabled = false } = options;
  return h(
    "button",
    {
      cls: ["yd-btn", "yd-icon-btn", cls],
      attrs: {
        type: "button",
        title: label,
        "aria-label": label,
        disabled: disabled || void 0,
        "data-action": action
      },
      dataset
    },
    icon(iconName)
  );
}
function actionButton({ iconName, label, action, dataset, cls = "", title = "", ariaLabel = "" }) {
  return h(
    "button",
    {
      cls: ["yd-btn", cls],
      attrs: { type: "button", title: title || label, "aria-label": ariaLabel || void 0, "data-action": action },
      dataset
    },
    iconName ? icon(iconName) : null,
    h("span", { cls: "yd-btn-label", text: label })
  );
}
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function appendHighlighted(parent, value, terms) {
  const str = String(value ?? "");
  const cleaned = [...new Set((terms || []).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (cleaned.length === 0) {
    parent.appendChild(document.createTextNode(str));
    return parent;
  }
  let regex;
  try {
    regex = new RegExp(`(${cleaned.map(escapeRegExp).join("|")})`, "gi");
  } catch {
    parent.appendChild(document.createTextNode(str));
    return parent;
  }
  let lastIndex = 0;
  let match;
  while ((match = regex.exec(str)) !== null) {
    if (match[0].length === 0) {
      regex.lastIndex += 1;
      continue;
    }
    if (match.index > lastIndex) {
      parent.appendChild(document.createTextNode(str.slice(lastIndex, match.index)));
    }
    parent.appendChild(h("mark", { cls: "yd-hit", text: match[0] }));
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < str.length) {
    parent.appendChild(document.createTextNode(str.slice(lastIndex)));
  }
  return parent;
}
function appendStyledText(parent, value, rawMarks, terms) {
  const str = String(value ?? "");
  if (!str) return parent;
  const marks = normalizeMarks(rawMarks, str);
  const cleaned = [...new Set((terms || []).filter(Boolean))].sort((a, b) => b.length - a.length);
  const hits = [];
  if (cleaned.length > 0) {
    let regex;
    try {
      regex = new RegExp(`(${cleaned.map(escapeRegExp).join("|")})`, "gi");
    } catch {
      regex = null;
    }
    if (regex) {
      let match;
      while ((match = regex.exec(str)) !== null) {
        if (match[0].length === 0) {
          regex.lastIndex += 1;
          continue;
        }
        hits.push({ start: match.index, end: match.index + match[0].length });
      }
    }
  }
  if (marks.length === 0 && hits.length === 0) {
    parent.appendChild(document.createTextNode(str));
    return parent;
  }
  const boundaries = /* @__PURE__ */ new Set([0, str.length]);
  for (const mark of marks) {
    boundaries.add(mark.start);
    boundaries.add(mark.end);
  }
  for (const hit of hits) {
    boundaries.add(hit.start);
    boundaries.add(hit.end);
  }
  const points = [...boundaries].filter((n) => n >= 0 && n <= str.length).sort((a, b) => a - b);
  const stackRank = Object.fromEntries(MARK_STACK_ORDER.map((style, index) => [style, index]));
  for (let index = 0; index < points.length - 1; index += 1) {
    const from = points[index];
    const to = points[index + 1];
    if (from >= to) continue;
    const piece = str.slice(from, to);
    const isHit = hits.some((hit) => hit.start <= from && to <= hit.end);
    let node = isHit ? h("mark", { cls: "yd-hit", text: piece }) : document.createTextNode(piece);
    const active = marks.filter((mark) => mark.start <= from && to <= mark.end).sort((a, b) => (stackRank[a.style] ?? 99) - (stackRank[b.style] ?? 99));
    for (let cursor = active.length - 1; cursor >= 0; cursor -= 1) {
      const style = active[cursor].style;
      node = h("span", {
        cls: ["yd-text-mark", `yd-mark-${style}`],
        attrs: { "data-mark": style }
      }, node);
    }
    parent.appendChild(node);
  }
  return parent;
}
function excerpt(value, max = 46) {
  const flat = String(value ?? "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max)}…`;
}
function passageRef(passage) {
  return `《${passage.work}》· ${passage.chapter} · 第 ${passage.sentenceNo} 句`;
}
async function copyTextToClipboard(text2) {
  const value = String(text2 ?? "");
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
  }
  let area = null;
  try {
    if (typeof document.execCommand !== "function") return false;
    area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.setAttribute("aria-hidden", "true");
    Object.assign(area.style, { position: "fixed", top: "0", left: "-9999px", opacity: "0", pointerEvents: "none" });
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, value.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    if (area) area.remove();
  }
}

// src/source-suggest.js
var SOURCE_FIELDS = ["author", "book", "bookAuthor", "editor", "publisher", "year"];
var REQUIRED_SOURCE_FIELDS = ["author", "book", "publisher", "year"];
var OPTIONAL_SOURCE_FIELDS = ["bookAuthor", "editor"];
var SOURCE_FIELD_LABELS = {
  author: "注者",
  book: "书名",
  bookAuthor: "作者",
  editor: "编者",
  publisher: "出版社",
  year: "出版时间"
};
var MAX_SUGGESTIONS = 8;
var RECENT_SUGGESTION_LIMIT = 5;
var KEY_SEP = "";
function normalizeSourceValue(value) {
  return String(value ?? "").normalize("NFKC").replace(/[\s\u3000]+/g, "").replace(/[《》〈〉]/g, "").toLowerCase();
}
function clean(value) {
  return String(value ?? "").trim();
}
function displayBook(value) {
  const book = clean(value);
  if (book.length >= 2 && book.startsWith("《") && book.endsWith("》")) {
    return book.slice(1, -1).trim();
  }
  return book;
}
function emptySingles() {
  return {
    author: /* @__PURE__ */ new Map(),
    book: /* @__PURE__ */ new Map(),
    bookAuthor: /* @__PURE__ */ new Map(),
    editor: /* @__PURE__ */ new Map(),
    publisher: /* @__PURE__ */ new Map(),
    year: /* @__PURE__ */ new Map()
  };
}
function parseUsageTime(value) {
  if (typeof value !== "string" || !value.trim()) return 0;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}
function addSingle(map, norm, value, order, usedAt) {
  const existing = map.get(norm);
  if (existing) {
    existing.count += 1;
    existing.order = order;
    existing.value = value;
    existing.usedAt = Math.max(existing.usedAt, usedAt);
  } else {
    map.set(norm, { norm, value, count: 1, order, usedAt });
  }
}
function buildSourceIndex(commentaries = []) {
  const combos = /* @__PURE__ */ new Map();
  const singles = emptySingles();
  let order = 0;
  for (const commentary of Array.isArray(commentaries) ? commentaries : []) {
    if (!commentary || typeof commentary !== "object") continue;
    order += 1;
    const values = {
      author: clean(commentary.author),
      book: displayBook(commentary.book),
      bookAuthor: clean(commentary.bookAuthor),
      editor: clean(commentary.editor),
      publisher: clean(commentary.publisher),
      year: clean(commentary.year)
    };
    const norms = {};
    const usedAt = Math.max(parseUsageTime(commentary.updatedAt), parseUsageTime(commentary.createdAt));
    for (const field of SOURCE_FIELDS) {
      norms[field] = normalizeSourceValue(values[field]);
      if (norms[field]) addSingle(singles[field], norms[field], values[field], order, usedAt);
    }
    if (!REQUIRED_SOURCE_FIELDS.every((field) => norms[field])) continue;
    const key = SOURCE_FIELDS.map((field) => norms[field]).join(KEY_SEP);
    const existing = combos.get(key);
    if (existing) {
      existing.count += 1;
      existing.order = order;
      existing.values = values;
    } else {
      combos.set(key, { key, values, count: 1, order });
    }
  }
  return { combos: [...combos.values()], singles };
}
function getRecentSourceValues(index, field, limit = RECENT_SUGGESTION_LIMIT) {
  if (field !== "author" && field !== "book") return [];
  const max = Number.isInteger(limit) && limit > 0 ? limit : RECENT_SUGGESTION_LIMIT;
  const entries = [...index?.singles?.[field]?.values?.() || []];
  entries.sort((a, b) => (b.usedAt || 0) - (a.usedAt || 0) || b.order - a.order);
  return entries.slice(0, max).map((entry) => ({
    kind: "single",
    field,
    value: entry.value,
    count: entry.count,
    order: entry.order,
    usedAt: entry.usedAt || 0,
    recent: true
  }));
}
function comboFieldWrites(values = {}) {
  const writes = [];
  for (const field of SOURCE_FIELDS) {
    const value = String(values?.[field] ?? "");
    if (OPTIONAL_SOURCE_FIELDS.includes(field) && !value) continue;
    writes.push({ field, value });
  }
  return writes;
}
function getSourceSuggestions(index, { field, values = {} } = {}, options = {}) {
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : MAX_SUGGESTIONS;
  if (!SOURCE_FIELDS.includes(field)) return [];
  const current = normalizeSourceValue(values[field]);
  const others = {};
  let hasOther = false;
  for (const f of SOURCE_FIELDS) {
    if (f === field) continue;
    others[f] = normalizeSourceValue(values[f]);
    if (others[f]) hasOther = true;
  }
  if (!current && !hasOther) {
    return getRecentSourceValues(index, field);
  }
  const typedOf = (f) => f === field ? current : others[f];
  const combos = [];
  for (const combo of index?.combos || []) {
    const norms = {};
    let matches = true;
    let score = 0;
    for (const f of SOURCE_FIELDS) {
      norms[f] = normalizeSourceValue(combo.values[f]);
      const typed = typedOf(f);
      if (!typed) continue;
      const at = norms[f].indexOf(typed);
      if (at === -1) {
        matches = false;
        break;
      }
      let quality = 1;
      if (norms[f] === typed) quality = 3;
      else if (at === 0) quality = 2;
      score += quality * (f === field ? 2 : 1);
    }
    if (!matches) continue;
    if (SOURCE_FIELDS.every((f) => typedOf(f) === norms[f])) continue;
    combos.push({
      kind: "combo",
      key: combo.key,
      values: { ...combo.values },
      count: combo.count,
      order: combo.order,
      score
    });
  }
  combos.sort((a, b) => b.score - a.score || b.count - a.count || b.order - a.order);
  const topCombos = combos.slice(0, limit);
  let singleItems = [];
  if (!hasOther && current) {
    const comboValues = new Set(combos.map((combo) => normalizeSourceValue(combo.values[field])));
    singleItems = [];
    for (const single of index?.singles?.[field]?.values?.() || []) {
      if (single.norm === current) continue;
      if (!single.norm.includes(current)) continue;
      if (comboValues.has(single.norm)) continue;
      let score = 1;
      if (single.norm.startsWith(current)) score = 2;
      singleItems.push({
        kind: "single",
        field,
        value: single.value,
        count: single.count,
        order: single.order,
        score
      });
    }
    singleItems.sort(
      (a, b) => b.score - a.score || b.count - a.count || a.value.localeCompare(b.value, "zh-Hans-CN")
    );
  }
  return topCombos.concat(singleItems.slice(0, Math.max(0, limit - topCombos.length)));
}

// src/suggest-overlay.js
var closers = /* @__PURE__ */ new Map();
function setOverlayCloser(kind, closer) {
  closers.set(kind, closer);
}
function closeOtherOverlays(kind) {
  for (const [name, closer] of closers) {
    if (name === kind) continue;
    try {
      if (typeof closer === "function") closer();
    } catch {
    }
  }
}

// src/source-suggest-ui.js
var panelSeq = 0;
var activeSuggestions = null;
setOverlayCloser("source", () => {
  if (activeSuggestions?.isOpen) activeSuggestions.close();
});
function attachSourceSuggestions(options = {}) {
  const { inputs = {}, getCommentaries, limit } = options;
  const first = SOURCE_FIELDS.map((field) => inputs[field]).find(Boolean);
  const doc = options.document || (first ? first.ownerDocument : typeof document !== "undefined" ? document : null);
  if (!doc) throw new Error("无法确定出处联想面板所在的文档");
  const win = options.window || doc.defaultView || window;
  if (typeof activeSuggestions?.destroy === "function") activeSuggestions.destroy();
  const index = buildSourceIndex(typeof getCommentaries === "function" ? getCommentaries() : []);
  const panelId = `yd-suggest-${++panelSeq}`;
  let panel = null;
  let destroyed = false;
  let open = false;
  let active = "";
  let items = [];
  let activeIndex = -1;
  let applying = false;
  let composing = false;
  const teardown = [];
  const readValues = () => {
    const values = {};
    for (const field of SOURCE_FIELDS) values[field] = inputs[field]?.value ?? "";
    return values;
  };
  const close = () => {
    open = false;
    activeIndex = -1;
    items = [];
    if (panel) {
      panel.classList.remove("is-open");
      panel.removeAttribute("data-field");
      clear(panel);
    }
    for (const field of SOURCE_FIELDS) {
      const input = inputs[field];
      if (!input) continue;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    }
  };
  const position = () => {
    if (!open || !panel || !active) return;
    const input = inputs[active];
    if (!input || !input.isConnected) {
      close();
      return;
    }
    const rect = input.getBoundingClientRect();
    const viewportW = win.innerWidth || doc.documentElement.clientWidth || 1024;
    const viewportH = win.innerHeight || doc.documentElement.clientHeight || 768;
    if (rect.width === 0 && rect.height === 0 || rect.bottom <= 0 || rect.top >= viewportH) {
      close();
      return;
    }
    const gap = 4;
    const margin = 8;
    const width = Math.min(Math.max(rect.width, 420), viewportW - margin * 2);
    let left = rect.left;
    if (left + width > viewportW - margin) left = rect.right - width;
    if (left < margin) left = margin;
    panel.style.width = `${Math.round(width)}px`;
    panel.style.left = `${Math.round(left)}px`;
    panel.style.maxHeight = `${Math.min(280, Math.max(96, viewportH - margin * 2))}px`;
    panel.style.top = `${Math.round(rect.bottom + gap)}px`;
    const height = panel.offsetHeight;
    let top = rect.bottom + gap;
    if (top + height > viewportH - margin) {
      const above = rect.top - gap - height;
      if (above >= margin) top = above;
      else top = Math.max(margin, viewportH - margin - height);
    }
    panel.style.top = `${Math.round(top)}px`;
  };
  const setActiveIndex = (next) => {
    if (!panel) return;
    activeIndex = next;
    const rows = [...panel.children];
    rows.forEach((row2, i) => {
      const on = i === next;
      row2.classList.toggle("is-active", on);
      row2.setAttribute("aria-selected", on ? "true" : "false");
    });
    const input = inputs[active];
    if (input) {
      if (next >= 0 && rows[next]) input.setAttribute("aria-activedescendant", rows[next].id);
      else input.removeAttribute("aria-activedescendant");
    }
    const row = rows[next];
    if (row) {
      const top = row.offsetTop;
      const bottom = top + row.offsetHeight;
      if (top < panel.scrollTop) panel.scrollTop = top;
      else if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight;
    }
  };
  const writeValue = (input, value) => {
    if (!input || input.value === value) return;
    input.value = value;
    input.dispatchEvent(new win.Event("input", { bubbles: true }));
  };
  const choose = (index2) => {
    const item = items[index2];
    if (!item || destroyed) return;
    applying = true;
    try {
      if (item.kind === "combo") {
        for (const { field, value } of comboFieldWrites(item.values)) writeValue(inputs[field], value);
      } else {
        writeValue(inputs[item.field], item.value);
      }
    } finally {
      applying = false;
    }
    if (item.kind === "single" && (item.field === "author" || item.field === "book")) {
      active = item.field;
      refresh();
      if (open && items.length > 0) return;
    }
    close();
  };
  const makeComboRow = (item, i) => {
    const sub = [];
    const sep = () => h("span", { cls: "yd-suggest-sep", text: "·", attrs: { "aria-hidden": "true" } });
    if (item.values.bookAuthor) {
      sub.push(h("span", { cls: "yd-suggest-book-author", text: `作者 ${item.values.bookAuthor}` }));
      sub.push(sep());
    }
    if (item.values.editor) {
      sub.push(h("span", { cls: "yd-suggest-editor", text: `编者 ${item.values.editor}` }));
      sub.push(sep());
    }
    sub.push(h("span", { cls: "yd-suggest-publisher", text: item.values.publisher }));
    sub.push(sep());
    sub.push(h("span", { cls: "yd-suggest-year", text: item.values.year }));
    if (item.count > 1) sub.push(h("span", { cls: "yd-suggest-count", text: `用过 ${item.count} 次` }));
    const row = h(
      "div",
      {
        cls: "yd-suggest-item is-combo",
        attrs: {
          role: "option",
          id: `${panelId}-opt-${i}`,
          "aria-selected": "false",
          "data-kind": "combo",
          "data-author": item.values.author,
          "data-book": item.values.book,
          "data-book-author": item.values.bookAuthor || "",
          "data-editor": item.values.editor || "",
          "data-publisher": item.values.publisher,
          "data-year": item.values.year,
          "data-index": i
        }
      },
      h(
        "div",
        { cls: "yd-suggest-body" },
        h(
          "div",
          { cls: "yd-suggest-main" },
          h("span", { cls: "yd-suggest-author", text: item.values.author }),
          h("span", { cls: "yd-suggest-sep", text: "·", attrs: { "aria-hidden": "true" } }),
          h("span", { cls: "yd-suggest-book", text: `《${item.values.book}》` })
        ),
        h("div", { cls: "yd-suggest-sub" }, sub)
      )
    );
    return row;
  };
  const makeSingleRow = (item, i) => {
    const label = SOURCE_FIELD_LABELS[item.field] || item.field;
    const valueText = item.field === "book" ? `《${item.value}》` : item.value;
    const isRecent = item.recent === true;
    const kindLabel = isRecent ? `最近使用 · 仅填${label}` : `仅填${label}`;
    return h(
      "div",
      {
        cls: "yd-suggest-item is-single",
        attrs: {
          role: "option",
          id: `${panelId}-opt-${i}`,
          "aria-selected": "false",
          "data-kind": "single",
          "data-field": item.field,
          "data-value": item.value,
          "data-recent": isRecent ? "true" : void 0,
          "data-index": i,
          "aria-label": `${item.value}，${isRecent ? "最近使用，" : ""}仅填${label}`
        }
      },
      h("span", { cls: "yd-suggest-single-value", text: valueText }),
      h("span", { cls: "yd-suggest-kind", text: kindLabel })
    );
  };
  const renderPanel = () => {
    clear(panel);
    items.forEach((item, i) => {
      const row = item.kind === "combo" ? makeComboRow(item, i) : makeSingleRow(item, i);
      row.addEventListener("mousemove", () => {
        if (activeIndex !== i) setActiveIndex(i);
      });
      row.addEventListener("click", (event) => {
        event.preventDefault();
        choose(i);
      });
      panel.appendChild(row);
    });
    if (items.some((item) => item.kind === "combo") && items.some((item) => item.kind === "single")) {
      const firstSingle = items.findIndex((item) => item.kind === "single");
      if (firstSingle > 0) panel.children[firstSingle]?.classList.add("has-divider");
    }
  };
  const refresh = () => {
    if (destroyed || !active || !panel) return;
    const input = inputs[active];
    if (!input || !input.isConnected || input.disabled || input.readOnly) {
      close();
      return;
    }
    const next = getSourceSuggestions(index, { field: active, values: readValues() }, limit ? { limit } : void 0);
    if (next.length === 0) {
      close();
      return;
    }
    closeOtherOverlays("source");
    items = next;
    open = true;
    activeIndex = -1;
    panel.dataset.field = active;
    panel.classList.add("is-open");
    renderPanel();
    for (const field of SOURCE_FIELDS) {
      const other = inputs[field];
      if (other) other.setAttribute("aria-expanded", field === active ? "true" : "false");
    }
    input.removeAttribute("aria-activedescendant");
    position();
  };
  const makeKeyDown = (fieldName) => (event) => {
    if (destroyed || event.isComposing || event.keyCode === 229) return;
    if (active !== fieldName) return;
    if (!open) {
      if (event.key === "ArrowDown") {
        refresh();
        if (open && items.length > 0) {
          event.preventDefault();
          event.stopPropagation();
          setActiveIndex(0);
        }
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex((activeIndex + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(activeIndex <= 0 ? items.length - 1 : activeIndex - 1);
    } else if (event.key === "Enter") {
      if (activeIndex >= 0 && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        choose(activeIndex);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") {
      close();
    }
  };
  if (doc.body) {
    panel = h("div", {
      cls: "yd-suggest-panel",
      attrs: { id: panelId, role: "listbox", "aria-label": "已有出处联想" }
    });
    doc.body.appendChild(panel);
    const onPanelPointerDown = (event) => event.preventDefault();
    const onPanelMouseDown = (event) => event.preventDefault();
    panel.addEventListener("pointerdown", onPanelPointerDown);
    panel.addEventListener("mousedown", onPanelMouseDown);
    teardown.push(() => panel.remove());
  }
  for (const fieldName of SOURCE_FIELDS) {
    const input = inputs[fieldName];
    if (!input) continue;
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", panelId);
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("autocomplete", "off");
    const handlers = {
      focus: () => {
        if (destroyed) return;
        active = fieldName;
        refresh();
      },
      input: () => {
        if (destroyed || applying || composing) return;
        active = fieldName;
        refresh();
      },
      compositionstart: () => {
        if (destroyed) return;
        composing = true;
        active = fieldName;
        close();
      },
      compositionend: () => {
        if (destroyed) return;
        composing = false;
        active = fieldName;
        refresh();
      },
      keydown: makeKeyDown(fieldName),
      focusout: () => {
        win.setTimeout(() => {
          if (destroyed || !open) return;
          const focused = doc.activeElement;
          if (focused && SOURCE_FIELDS.some((name) => inputs[name] === focused)) return;
          close();
        }, 0);
      }
    };
    for (const [name, handler] of Object.entries(handlers)) {
      input.addEventListener(name, handler);
      teardown.push(() => input.removeEventListener(name, handler));
    }
  }
  const onDocPointerDown = (event) => {
    if (!open || !panel) return;
    const target = event.target;
    if (target && panel.contains(target)) return;
    if (target && SOURCE_FIELDS.some((name) => inputs[name] && (inputs[name] === target || inputs[name].contains?.(target)))) return;
    close();
  };
  const onViewportChange = () => {
    if (open) position();
  };
  doc.addEventListener("pointerdown", onDocPointerDown, true);
  win.addEventListener("scroll", onViewportChange, true);
  win.addEventListener("resize", onViewportChange);
  teardown.push(() => doc.removeEventListener("pointerdown", onDocPointerDown, true));
  teardown.push(() => win.removeEventListener("scroll", onViewportChange, true));
  teardown.push(() => win.removeEventListener("resize", onViewportChange));
  const notice = {
    refresh: () => {
      if (active) refresh();
    },
    close,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      close();
      for (const off of teardown.splice(0)) {
        try {
          off();
        } catch {
        }
      }
      if (activeSuggestions === notice) activeSuggestions = null;
    },
    get open() {
      return open;
    },
    get isOpen() {
      return open;
    },
    get items() {
      return items;
    }
  };
  activeSuggestions = notice;
  return notice;
}

// src/value-suggest.js
function normalizeSuggestText(value) {
  return String(value ?? "").normalize("NFKC").replace(/[\s\u3000]+/g, "").toLowerCase();
}
function filterValueSuggestions(items = [], query = "") {
  const list = Array.isArray(items) ? items : [];
  const q = normalizeSuggestText(query);
  if (!q) return list.slice();
  const prefix = [];
  const middle = [];
  for (const item of list) {
    if (!item || item.value === void 0) continue;
    const norm = normalizeSuggestText(item.value);
    const at = norm.indexOf(q);
    if (at === -1) continue;
    if (norm === q) continue;
    if (at === 0) prefix.push(item);
    else middle.push(item);
  }
  return prefix.concat(middle);
}
function buildWorkSuggestions(data) {
  const counts = /* @__PURE__ */ new Map();
  for (const passage of data?.passages || []) {
    if (!passage?.work) continue;
    counts.set(passage.work, (counts.get(passage.work) || 0) + 1);
  }
  let compare;
  try {
    const collator2 = new Intl.Collator("zh-Hans-CN");
    compare = (a, b) => collator2.compare(a, b);
  } catch {
    compare = (a, b) => a.localeCompare(b);
  }
  return [...counts.keys()].sort(compare).map((work) => ({
    value: work,
    meta: `已有原典 · ${counts.get(work)} 句`
  }));
}
function buildChapterSuggestions(data, work = "") {
  const counts = /* @__PURE__ */ new Map();
  for (const passage of data?.passages || []) {
    if (!passage?.chapter) continue;
    if (work && passage.work !== work) continue;
    counts.set(passage.chapter, (counts.get(passage.chapter) || 0) + 1);
  }
  return [...counts.entries()].map(([chapter, count]) => ({
    value: chapter,
    meta: `已有篇目 · ${count} 句`
  }));
}

// src/value-suggest-ui.js
var panelSeq2 = 0;
var activeValueSuggestions = null;
setOverlayCloser("value", () => {
  if (activeValueSuggestions?.isOpen) activeValueSuggestions.close();
});
function attachValueSuggestions({ input, getItems, ariaLabel = "已有内容" } = {}) {
  if (!input) throw new Error("attachValueSuggestions 需要一个输入框");
  const doc = input.ownerDocument;
  const win = doc.defaultView || window;
  const panelId = `yd-value-suggest-${++panelSeq2}`;
  let panel = null;
  let destroyed = false;
  let open = false;
  let items = [];
  let activeIndex = -1;
  let applying = false;
  let composing = false;
  const teardown = [];
  const readItems = () => filterValueSuggestions(typeof getItems === "function" ? getItems() : [], input.value);
  const close = () => {
    open = false;
    activeIndex = -1;
    items = [];
    if (panel) {
      panel.classList.remove("is-open");
      clear(panel);
    }
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    if (activeValueSuggestions === notice) activeValueSuggestions = null;
  };
  const position = () => {
    if (!open || !panel) return;
    if (!input.isConnected) {
      close();
      return;
    }
    const rect = input.getBoundingClientRect();
    const viewportW = win.innerWidth || doc.documentElement.clientWidth || 1024;
    const viewportH = win.innerHeight || doc.documentElement.clientHeight || 768;
    if (rect.width === 0 && rect.height === 0 || rect.bottom <= 0 || rect.top >= viewportH) {
      close();
      return;
    }
    const gap = 4;
    const margin = 8;
    const width = Math.min(Math.max(rect.width, 280), viewportW - margin * 2);
    let left = rect.left;
    if (left + width > viewportW - margin) left = rect.right - width;
    if (left < margin) left = margin;
    panel.style.width = `${Math.round(width)}px`;
    panel.style.left = `${Math.round(left)}px`;
    panel.style.maxHeight = `${Math.min(280, Math.max(96, viewportH - margin * 2))}px`;
    panel.style.top = `${Math.round(rect.bottom + gap)}px`;
    const height = panel.offsetHeight;
    let top = rect.bottom + gap;
    if (top + height > viewportH - margin) {
      const above = rect.top - gap - height;
      if (above >= margin) top = above;
      else top = Math.max(margin, viewportH - margin - height);
    }
    panel.style.top = `${Math.round(top)}px`;
  };
  const setActiveIndex = (next) => {
    if (!panel) return;
    activeIndex = next;
    const rows = [...panel.children];
    rows.forEach((row2, index) => {
      const on = index === next;
      row2.classList.toggle("is-active", on);
      row2.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (next >= 0 && rows[next]) input.setAttribute("aria-activedescendant", rows[next].id);
    else input.removeAttribute("aria-activedescendant");
    const row = rows[next];
    if (row) {
      const top = row.offsetTop;
      const bottom = top + row.offsetHeight;
      if (top < panel.scrollTop) panel.scrollTop = top;
      else if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight;
    }
  };
  const choose = (index) => {
    const item = items[index];
    if (!item || destroyed) return;
    applying = true;
    try {
      if (input.value !== item.value) {
        input.value = item.value;
        input.dispatchEvent(new win.Event("input", { bubbles: true }));
      }
    } finally {
      applying = false;
    }
    close();
  };
  const renderRows = () => {
    clear(panel);
    items.forEach((item, index) => {
      const row = h(
        "div",
        {
          cls: ["yd-suggest-item", "is-single", "yd-value-suggest-item"],
          attrs: {
            role: "option",
            id: `${panelId}-opt-${index}`,
            "data-index": index,
            "data-value": item.value,
            "aria-selected": "false"
          }
        },
        h("span", { cls: "yd-suggest-single-value", text: item.value }),
        item.meta ? h("span", { cls: "yd-suggest-kind", text: item.meta }) : null
      );
      row.addEventListener("mousemove", () => {
        if (activeIndex !== index) setActiveIndex(index);
      });
      row.addEventListener("click", (event) => {
        event.preventDefault();
        choose(index);
      });
      panel.appendChild(row);
    });
  };
  const refresh = () => {
    if (destroyed || !panel) return;
    if (!input.isConnected || input.disabled || input.readOnly) {
      close();
      return;
    }
    const next = readItems();
    if (next.length === 0) {
      close();
      return;
    }
    if (activeValueSuggestions && activeValueSuggestions !== notice) activeValueSuggestions.close();
    closeOtherOverlays("value");
    items = next;
    activeIndex = -1;
    open = true;
    activeValueSuggestions = notice;
    renderRows();
    panel.classList.add("is-open");
    input.setAttribute("aria-expanded", "true");
    input.removeAttribute("aria-activedescendant");
    position();
  };
  const onKeyDown = (event) => {
    if (destroyed || event.isComposing || event.keyCode === 229) return;
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        refresh();
        if (open && items.length > 0) {
          event.preventDefault();
          event.stopPropagation();
          setActiveIndex(event.key === "ArrowUp" ? items.length - 1 : 0);
        }
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex((activeIndex + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(activeIndex <= 0 ? items.length - 1 : activeIndex - 1);
    } else if (event.key === "Enter") {
      if (activeIndex >= 0 && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        choose(activeIndex);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") {
      close();
    }
  };
  if (doc.body) {
    panel = h("div", {
      cls: "yd-suggest-panel",
      attrs: { id: panelId, role: "listbox", "aria-label": ariaLabel }
    });
    panel.dataset.suggest = "value";
    doc.body.appendChild(panel);
    const prevent = (event) => event.preventDefault();
    panel.addEventListener("pointerdown", prevent);
    panel.addEventListener("mousedown", prevent);
    teardown.push(() => panel.remove());
  }
  input.removeAttribute("list");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", panelId);
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("autocomplete", "off");
  const handlers = {
    focus: () => {
      if (destroyed) return;
      refresh();
    },
    input: () => {
      if (destroyed || applying || composing) return;
      refresh();
    },
    compositionstart: () => {
      if (destroyed) return;
      composing = true;
      close();
    },
    compositionend: () => {
      if (destroyed) return;
      composing = false;
      refresh();
    },
    keydown: onKeyDown,
    focusout: () => {
      win.setTimeout(() => {
        if (destroyed || !open) return;
        if (doc.activeElement === input) return;
        close();
      }, 0);
    }
  };
  for (const [name, handler] of Object.entries(handlers)) {
    input.addEventListener(name, handler);
    teardown.push(() => input.removeEventListener(name, handler));
  }
  const onDocPointerDown = (event) => {
    if (!open || !panel) return;
    const target = event.target;
    if (target && (panel.contains(target) || target === input || input.contains?.(target))) return;
    close();
  };
  const onViewportChange = () => {
    if (open) position();
  };
  doc.addEventListener("pointerdown", onDocPointerDown, true);
  win.addEventListener("scroll", onViewportChange, true);
  win.addEventListener("resize", onViewportChange);
  teardown.push(() => doc.removeEventListener("pointerdown", onDocPointerDown, true));
  teardown.push(() => win.removeEventListener("scroll", onViewportChange, true));
  teardown.push(() => win.removeEventListener("resize", onViewportChange));
  const notice = {
    refresh: () => {
      if (doc.activeElement === input) refresh();
    },
    close,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      close();
      for (const off of teardown.splice(0)) {
        try {
          off();
        } catch {
        }
      }
    },
    get isOpen() {
      return open;
    },
    get items() {
      return items;
    }
  };
  return notice;
}

// src/custom-select.js
var pickerSeq = 0;
var activePicker = null;
setOverlayCloser("picker", () => {
  if (activePicker?.isOpen) activePicker.close();
});
function createCustomSelect({ options = [], value = "", ariaLabel = "", placeholder = "请选择", onChange = null } = {}) {
  const el = h("button", {
    cls: "yd-select-trigger",
    attrs: {
      type: "button",
      role: "combobox",
      "aria-haspopup": "listbox",
      "aria-expanded": "false",
      "aria-label": ariaLabel || void 0
    }
  });
  const valueEl = h("span", { cls: "yd-select-trigger-value" });
  el.appendChild(valueEl);
  el.appendChild(icon("chevron-down", "yd-select-chevron"));
  const doc = el.ownerDocument;
  const win = doc.defaultView || window;
  const panelId = `yd-picker-${++pickerSeq}`;
  el.setAttribute("aria-controls", panelId);
  let list = [];
  let current = "";
  let panel = null;
  let open = false;
  let activeIndex = -1;
  let rowEls = [];
  let destroyed = false;
  const teardown = [];
  const syncTrigger = () => {
    const selected = list.find((option) => option.value === current);
    valueEl.textContent = selected ? selected.label : placeholder;
    el.dataset.value = current;
    el.classList.toggle("is-placeholder", !selected);
  };
  const ensurePanel = () => {
    if (panel) return;
    panel = h("div", {
      cls: "yd-suggest-panel yd-picker-panel",
      attrs: { id: panelId, role: "listbox", "aria-label": ariaLabel || "选项" }
    });
    panel.dataset.picker = "select";
    doc.body.appendChild(panel);
    const prevent = (event) => event.preventDefault();
    panel.addEventListener("pointerdown", prevent);
    panel.addEventListener("mousedown", prevent);
  };
  const position = () => {
    if (!open || !panel) return;
    if (!el.isConnected) {
      close();
      return;
    }
    const rect = el.getBoundingClientRect();
    const viewportW = win.innerWidth || doc.documentElement.clientWidth || 1024;
    const viewportH = win.innerHeight || doc.documentElement.clientHeight || 768;
    if (rect.width === 0 && rect.height === 0 || rect.bottom <= 0 || rect.top >= viewportH) {
      close();
      return;
    }
    const gap = 4;
    const margin = 8;
    const width = Math.min(Math.max(rect.width, 260), viewportW - margin * 2);
    let left = rect.left;
    if (left + width > viewportW - margin) left = rect.right - width;
    if (left < margin) left = margin;
    panel.style.width = `${Math.round(width)}px`;
    panel.style.left = `${Math.round(left)}px`;
    panel.style.maxHeight = `${Math.min(300, Math.max(96, viewportH - margin * 2))}px`;
    panel.style.top = `${Math.round(rect.bottom + gap)}px`;
    const height = panel.offsetHeight;
    let top = rect.bottom + gap;
    if (top + height > viewportH - margin) {
      const above = rect.top - gap - height;
      if (above >= margin) top = above;
      else top = Math.max(margin, viewportH - margin - height);
    }
    panel.style.top = `${Math.round(top)}px`;
  };
  const setActiveIndex = (next) => {
    if (!panel) return;
    activeIndex = next;
    rowEls.forEach((row2, index) => row2.classList.toggle("is-active", index === next));
    const row = rowEls[next];
    if (row) {
      el.setAttribute("aria-activedescendant", row.id);
      const top = row.offsetTop;
      const bottom = top + row.offsetHeight;
      if (top < panel.scrollTop) panel.scrollTop = top;
      else if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight;
    } else {
      el.removeAttribute("aria-activedescendant");
    }
  };
  const renderPanel = () => {
    clear(panel);
    rowEls = [];
    let lastGroup = null;
    list.forEach((option, index) => {
      if (option.group && option.group !== lastGroup) {
        lastGroup = option.group;
        panel.appendChild(h("div", { cls: "yd-picker-group", text: option.group }));
      }
      const selected = option.value === current;
      const row = h(
        "div",
        {
          cls: [
            "yd-suggest-item",
            "is-single",
            "yd-picker-item",
            selected && "is-selected",
            option.disabled && "is-disabled"
          ],
          attrs: {
            role: "option",
            id: `${panelId}-opt-${index}`,
            "data-index": index,
            "data-value": option.value,
            "data-disabled": option.disabled ? "true" : void 0,
            "aria-selected": selected ? "true" : "false",
            "aria-disabled": option.disabled ? "true" : void 0
          }
        },
        h("span", { cls: "yd-suggest-single-value", text: option.label }),
        selected ? icon("check", "yd-picker-check") : null
      );
      if (!option.disabled) {
        row.addEventListener("mousemove", () => {
          if (activeIndex !== index) setActiveIndex(index);
        });
        row.addEventListener("click", (event) => {
          event.preventDefault();
          choose(index);
        });
      }
      rowEls.push(row);
      panel.appendChild(row);
    });
  };
  const close = () => {
    open = false;
    activeIndex = -1;
    if (panel) {
      panel.classList.remove("is-open");
      clear(panel);
    }
    el.setAttribute("aria-expanded", "false");
    el.removeAttribute("aria-activedescendant");
    if (activePicker === notice) activePicker = null;
  };
  const choose = (index) => {
    const option = list[index];
    if (!option || option.disabled || destroyed) return;
    const changed = option.value !== current;
    current = option.value;
    syncTrigger();
    close();
    if (changed && typeof onChange === "function") onChange(current, { ...option });
  };
  const openPanel = (initial = "current") => {
    if (open || destroyed || !el.isConnected || el.disabled) return;
    if (list.length === 0) return;
    ensurePanel();
    closeOtherOverlays("picker");
    if (activePicker && activePicker !== notice) activePicker.close();
    let index = -1;
    if (initial === "last") {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (!list[i].disabled) {
          index = i;
          break;
        }
      }
    } else {
      index = list.findIndex((option) => !option.disabled && option.value === current);
      if (index < 0) index = list.findIndex((option) => !option.disabled);
    }
    if (index < 0) return;
    renderPanel();
    open = true;
    activePicker = notice;
    panel.classList.add("is-open");
    el.setAttribute("aria-expanded", "true");
    setActiveIndex(index);
    position();
  };
  const move = (step) => {
    if (list.length === 0) return;
    let index = activeIndex;
    for (let tries = 0; tries < list.length; tries += 1) {
      index = (index + step + list.length) % list.length;
      if (!list[index].disabled) {
        setActiveIndex(index);
        return;
      }
    }
  };
  const onKeyDown = (event) => {
    if (destroyed || event.isComposing || event.keyCode === 229) return;
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        openPanel(event.key === "ArrowUp" ? "last" : "current");
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      move(-1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      choose(activeIndex);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") {
      close();
    }
  };
  const setOptions = (next = [], preferred) => {
    if (open) close();
    list = (Array.isArray(next) ? next : []).map((option) => ({
      value: String(option?.value ?? ""),
      label: String(option?.label ?? option?.value ?? ""),
      group: option?.group ? String(option.group) : "",
      disabled: Boolean(option?.disabled)
    }));
    el.dataset.options = JSON.stringify(list.map((option) => ({
      value: option.value,
      label: option.label,
      disabled: option.disabled
    })));
    const wanted = preferred === void 0 || preferred === null ? "" : String(preferred);
    const pick = list.find((option) => !option.disabled && option.value === wanted) || list.find((option) => !option.disabled) || null;
    current = pick ? pick.value : "";
    syncTrigger();
  };
  const onDocPointerDown = (event) => {
    if (!open || !panel) return;
    const target = event.target;
    if (target && (panel.contains(target) || target === el || el.contains?.(target))) return;
    close();
  };
  const onViewportChange = () => {
    if (open) position();
  };
  const notice = {
    el,
    get value() {
      return current;
    },
    set value(next) {
      const wanted = String(next ?? "");
      const option = list.find((item) => item.value === wanted);
      if (open) close();
      current = option ? option.value : "";
      syncTrigger();
    },
    setOptions,
    open: () => openPanel("current"),
    close,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      close();
      for (const off of teardown.splice(0)) {
        try {
          off();
        } catch {
        }
      }
      if (panel) panel.remove();
    },
    get isOpen() {
      return open;
    },
    get disabled() {
      return el.disabled;
    },
    set disabled(next) {
      el.disabled = Boolean(next);
      if (el.disabled) close();
    },
    get options() {
      return list.map((option) => ({ ...option }));
    }
  };
  Object.defineProperty(el, "value", {
    configurable: true,
    enumerable: false,
    get: () => current,
    set: (next) => {
      notice.value = next;
    }
  });
  setOptions(options, value);
  el.addEventListener("click", () => {
    if (destroyed) return;
    if (open) close();
    else openPanel("current");
  });
  el.addEventListener("keydown", onKeyDown);
  el.addEventListener("focusout", () => {
    win.setTimeout(() => {
      if (!destroyed && open && doc.activeElement !== el) close();
    }, 0);
  });
  doc.addEventListener("pointerdown", onDocPointerDown, true);
  win.addEventListener("scroll", onViewportChange, true);
  win.addEventListener("resize", onViewportChange);
  teardown.push(() => doc.removeEventListener("pointerdown", onDocPointerDown, true));
  teardown.push(() => win.removeEventListener("scroll", onViewportChange, true));
  teardown.push(() => win.removeEventListener("resize", onViewportChange));
  return notice;
}

// src/modals.js
var NEW_EDITION = "__new_edition__";
function makeInput(value = "", options = {}) {
  const { type = "text", placeholder = "", list = "", min = void 0, max = void 0, step = void 0, ariaLabel = "" } = options;
  const input = h("input", {
    cls: "yd-input",
    attrs: {
      type,
      placeholder,
      list: list || void 0,
      min,
      max,
      step,
      "aria-label": ariaLabel || placeholder || void 0,
      autocomplete: "off",
      spellcheck: "false"
    }
  });
  input.value = value ?? "";
  return input;
}
function makeTextarea(value = "", options = {}) {
  const { placeholder = "", rows = 5, ariaLabel = "" } = options;
  const textarea = h("textarea", {
    cls: "yd-textarea",
    attrs: {
      rows,
      placeholder,
      "aria-label": ariaLabel || placeholder || void 0,
      spellcheck: "false"
    }
  });
  textarea.value = value ?? "";
  return textarea;
}
function contextBox(title, body) {
  return h(
    "div",
    { cls: "yd-context-box" },
    h("div", { cls: "yd-context-box-label", text: title }),
    body ? h("div", { cls: "yd-context-box-text", text: body }) : null
  );
}
function passageSelect(data, selectedId = "", workHint = "all") {
  const passages = getPassagesSorted(data);
  const options = passages.map((passage) => ({
    value: passage.id,
    label: `${passage.chapter} · 第 ${passage.sentenceNo} 句 — ${excerpt(passage.readings[0]?.text || "", 30)}`,
    group: passage.work
  }));
  const preferred = passages.find((item) => item.id === selectedId) || (workHint && workHint !== "all" ? passages.find((item) => item.work === workHint) : null) || passages[0];
  return createCustomSelect({
    options,
    value: preferred ? preferred.id : "",
    ariaLabel: "所属原句"
  });
}
function editionOptions(data, work, placeholder = "请选择版本") {
  const editions = work ? getEditions(data, work) : [];
  const options = editions.map((edition) => ({
    value: edition.id,
    label: edition.citation ? `${edition.name}（${edition.citation}）` : edition.name
  }));
  options.push({ value: NEW_EDITION, label: "＋ 新建版本…" });
  if (options.length === 1) options.unshift({ value: "", label: placeholder, disabled: true });
  return { editions, options };
}
var FormModal = class extends import_obsidian2.Modal {
  constructor(app, plugin, options = {}) {
    super(app);
    this.plugin = plugin;
    this.formTitle = options.title || "";
    this.onSaved = options.onSaved || null;
    this.formEl = null;
    this.errorEl = null;
    this.actionsEl = null;
    this.submitBtn = null;
    this.submitLabel = "保存";
    this._submitting = false;
    this.overlays = [];
  }
  onOpen() {
    this.modalEl.addClass("yd-modal");
    this.contentEl.addClass("yd-modal-content");
    if (this.titleEl) {
      this.titleEl.addClass("yd-modal-title");
      this.titleEl.setText(this.formTitle);
    }
    this.formEl = h("form", { cls: "yd-form", attrs: { novalidate: "novalidate" } });
    this.errorEl = h("div", { cls: "yd-form-error", attrs: { role: "alert" } });
    this.contentEl.appendChild(this.formEl);
    this.buildForm(this.formEl);
    this.actionsEl = h("div", { cls: "yd-form-actions" });
    const cancelBtn = h("button", { cls: "yd-btn yd-btn-secondary", text: "取消", attrs: { type: "button" } });
    cancelBtn.addEventListener("click", () => this.close());
    this.submitBtn = h("button", {
      cls: "yd-btn yd-btn-primary",
      text: this.submitLabel,
      attrs: { type: "submit" }
    });
    this.actionsEl.appendChild(cancelBtn);
    this.actionsEl.appendChild(this.submitBtn);
    this.formEl.appendChild(this.errorEl);
    this.formEl.appendChild(this.actionsEl);
    this.formEl.addEventListener("submit", (event) => {
      event.preventDefault();
      this.handleSubmit();
    });
    if (typeof this.afterBuild === "function") this.afterBuild();
    this.installOverlayEscapeGuard();
  }
  onClose() {
    for (const controller of this.overlays.splice(0)) {
      try {
        controller?.destroy?.();
      } catch {
      }
    }
    this.contentEl.empty();
  }
  /** 把联想/建议/下拉控制器登记到弹窗：关闭时统一销毁，按 Esc 时优先收起。 */
  registerOverlay(controller) {
    if (controller) this.overlays.push(controller);
    return controller;
  }
  /**
   * Obsidian 的 Modal 在构造时就把 Escape 绑成了关闭弹窗。有浮层（出处联想、原典/篇目建议、自定义下拉）
   * 开着时，把这层 Scope 的 Escape 换成先收起浮层、再走原来的关闭行为，避免输入到一半按 Esc 连弹窗带内容一起丢掉。
   */
  installOverlayEscapeGuard() {
    const scope = this.scope;
    const keys = scope && Array.isArray(scope.keys) ? scope.keys : null;
    if (!keys || typeof scope.unregister !== "function" || typeof scope.register !== "function") return;
    const binding = keys.find((entry) => entry && entry.key === "Escape" && typeof entry.func === "function");
    if (!binding) return;
    const original = binding.func;
    scope.unregister(binding);
    scope.register([], "Escape", (event, ...rest) => {
      const openOverlays = this.overlays.filter((controller) => controller && controller.isOpen);
      if (openOverlays.length > 0) {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        for (const controller of openOverlays) controller.close();
        return false;
      }
      return original(event, ...rest);
    });
  }
  field(label, control, options = {}) {
    const { hint = "", required = false, cls = [] } = options;
    return h(
      "label",
      { cls: ["yd-field", ...cls] },
      h(
        "span",
        { cls: "yd-field-label" },
        label,
        required ? h("span", { cls: "yd-required", text: " *", attrs: { "aria-hidden": "true" } }) : null
      ),
      control,
      hint ? h("span", { cls: "yd-help", text: hint }) : null
    );
  }
  setError(message) {
    if (!this.errorEl) return;
    this.errorEl.textContent = message || "";
    this.errorEl.classList.toggle("is-visible", Boolean(message));
  }
  async trySubmit(work) {
    if (this._submitting) return;
    this._submitting = true;
    this.setError("");
    if (this.submitBtn) this.submitBtn.disabled = true;
    try {
      await work();
    } catch (error) {
      this.setError(error && error.message ? error.message : String(error));
    } finally {
      this._submitting = false;
      if (this.submitBtn) this.submitBtn.disabled = false;
    }
  }
};
var ConfirmModal = class extends import_obsidian2.Modal {
  constructor(app, options = {}) {
    super(app);
    this.options = options;
    this.finished = false;
    this.resolve = options.resolve || (() => {
    });
  }
  onOpen() {
    this.modalEl.addClass("yd-modal", "yd-confirm-modal");
    this.contentEl.addClass("yd-modal-content");
    if (this.titleEl) {
      this.titleEl.addClass("yd-modal-title");
      this.titleEl.setText(this.options.title || "请确认");
    }
    const message = h("div", { cls: "yd-confirm-message" });
    const lines = Array.isArray(this.options.message) ? this.options.message : [this.options.message || ""];
    for (const line of lines) message.appendChild(h("p", { text: line }));
    if (this.options.detail) message.appendChild(h("p", { cls: "yd-confirm-detail", text: this.options.detail }));
    this.contentEl.appendChild(message);
    const actions = h("div", { cls: "yd-form-actions" });
    const cancel = h("button", { cls: "yd-btn yd-btn-secondary", text: this.options.cancelLabel || "取消", attrs: { type: "button" } });
    const confirm = h("button", {
      cls: `yd-btn ${this.options.danger === false ? "yd-btn-primary" : "yd-btn-danger"}`,
      text: this.options.confirmLabel || "确认",
      attrs: { type: "button" }
    });
    cancel.addEventListener("click", () => this.finish(false));
    confirm.addEventListener("click", () => this.finish(true));
    actions.appendChild(cancel);
    actions.appendChild(confirm);
    this.contentEl.appendChild(actions);
    confirm.focus();
  }
  finish(value) {
    if (this.finished) return;
    this.finished = true;
    this.close();
    this.resolve(value);
  }
  onClose() {
    this.contentEl.empty();
    if (!this.finished) {
      this.finished = true;
      this.resolve(false);
    }
  }
};
function confirmAction(app, options) {
  return new Promise((resolve) => {
    new ConfirmModal(app, { ...options, resolve }).open();
  });
}
var AddPassageModal = class extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: "添加原典句" });
    this.initialWork = options.initialWork || "";
    this.initialChapter = options.initialChapter || "";
    this.initialEditionId = options.initialEditionId || "";
    this.submitLabel = "保存原句";
    this.autoNo = true;
  }
  buildForm(form) {
    const data = this.plugin.data;
    this.workInput = makeInput(this.initialWork, { placeholder: "如：道德经、性自命出", ariaLabel: "原典名称" });
    this.chapterInput = makeInput(this.initialChapter, { placeholder: "如：第一章；短篇可直接填篇名", ariaLabel: "篇目" });
    this.sentenceInput = makeInput("1", { type: "number", min: 1, step: 1, ariaLabel: "第几句" });
    this.workSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.workInput,
      getItems: () => buildWorkSuggestions(this.plugin.data),
      ariaLabel: "已有原典"
    }));
    this.chapterSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.chapterInput,
      getItems: () => buildChapterSuggestions(this.plugin.data, trimStr(this.workInput.value)),
      ariaLabel: "已有篇目"
    }));
    this.editionSelect = this.registerOverlay(createCustomSelect({
      ariaLabel: "原典版本",
      onChange: () => this.toggleNewEdition()
    }));
    this.newNameInput = makeInput("", { placeholder: "新版本名称，如：王弼本", ariaLabel: "新版本名称" });
    this.newCitationInput = makeInput("", { placeholder: "如：中华书局，2011（可留空）", ariaLabel: "新版本出处信息" });
    this.textInput = makeTextarea("", { rows: 5, placeholder: "输入这一版本的原典原文…", ariaLabel: "原典原文" });
    form.appendChild(
      h(
        "div",
        { cls: "yd-field-row is-three" },
        this.field("原典", this.workInput, { required: true }),
        this.field("篇目", this.chapterInput, { required: true }),
        this.field("第几句", this.sentenceInput, { required: true })
      )
    );
    form.appendChild(this.field("原典版本", this.editionSelect.el, { required: true }));
    this.newEditionFields = h(
      "div",
      { cls: "yd-field-row" },
      this.field("新版本名称", this.newNameInput, { required: true }),
      this.field("版本出处", this.newCitationInput, { hint: "期刊、年份、整理者等，可后补" })
    );
    form.appendChild(this.newEditionFields);
    form.appendChild(this.field("原文", this.textInput, { required: true }));
    const hint = h("div", { cls: "yd-help", text: "同一句的不同版本会并排显示在同一张句卡中。第几句默认自动接续当前篇目的最大句号，也可以手动修改。" });
    form.appendChild(hint);
    this.workInput.addEventListener("input", () => {
      this.refreshEditionOptions();
      this.autoNo = true;
      this.updateNumber();
    });
    this.chapterInput.addEventListener("input", () => {
      this.autoNo = true;
      this.updateNumber();
    });
    this.sentenceInput.addEventListener("input", () => {
      this.autoNo = false;
    });
    this.refreshEditionOptions(this.initialEditionId);
    this.updateNumber();
  }
  refreshEditionOptions(preferredId = "") {
    const data = this.plugin.data;
    const work = trimStr(this.workInput.value);
    const { editions } = editionOptions(data, work);
    const options = editions.map((edition) => ({
      value: edition.id,
      label: edition.citation ? `${edition.name}（${edition.citation}）` : edition.name
    }));
    options.push({ value: NEW_EDITION, label: "＋ 新建版本…" });
    const preferred = editions.find((edition) => edition.id === preferredId);
    this.editionSelect.setOptions(options, preferred ? preferred.id : editions[0]?.id || NEW_EDITION);
    this.toggleNewEdition();
  }
  toggleNewEdition() {
    const isNew = this.editionSelect.value === NEW_EDITION;
    this.newEditionFields.style.display = isNew ? "" : "none";
    this.newNameInput.disabled = !isNew;
    this.newCitationInput.disabled = !isNew;
  }
  updateNumber() {
    if (!this.autoNo) return;
    this.sentenceInput.value = String(nextSentenceNo(this.plugin.data, trimStr(this.workInput.value), trimStr(this.chapterInput.value)));
  }
  afterBuild() {
    this.workInput.focus();
  }
  handleSubmit() {
    this.trySubmit(async () => {
      const work = trimStr(this.workInput.value);
      const chapter = trimStr(this.chapterInput.value);
      const sentenceNo = Number(this.sentenceInput.value);
      const body = trimStr(this.textInput.value);
      const editionSpec = this.editionSelect.value === NEW_EDITION ? { newName: trimStr(this.newNameInput.value), newCitation: trimStr(this.newCitationInput.value) } : { editionId: this.editionSelect.value };
      const result = await this.plugin.commit((data) => addPassage(data, {
        work,
        chapter,
        sentenceNo,
        text: body,
        ...editionSpec
      }));
      new import_obsidian2.Notice(`已添加《${work}》· ${chapter} · 第 ${sentenceNo} 句`);
      this.close();
      if (this.onSaved) this.onSaved({ type: "passage", passageId: result.passage.id, work, chapter });
    });
  }
};
var AddReadingModal = class extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: "添加原典版本" });
    this.passageId = options.passageId;
    this.submitLabel = "添加版本";
  }
  buildForm(form) {
    const data = this.plugin.data;
    const passage = getPassage(data, this.passageId);
    if (!passage) throw new Error("找不到要补充版本的原句");
    this.passage = passage;
    const existingNames = passage.readings.map((reading) => data.editions.find((edition) => edition.id === reading.editionId)?.name || "未知版本").join("、");
    form.appendChild(contextBox(
      `《${passage.work}》· ${passage.chapter} · 第 ${passage.sentenceNo} 句`,
      `原句（${existingNames}）：${passage.readings[0]?.text || ""}`
    ));
    const allEditions = getEditions(data, passage.work);
    const unused = allEditions.filter((edition) => !passage.readings.some((reading) => reading.editionId === edition.id));
    const options = allEditions.map((edition) => {
      const used = passage.readings.some((reading) => reading.editionId === edition.id);
      const suffix = used ? "（本句已录入）" : "";
      return {
        value: edition.id,
        label: `${edition.name}${suffix}${edition.citation ? ` · ${edition.citation}` : ""}`,
        disabled: used
      };
    });
    options.push({ value: NEW_EDITION, label: "＋ 新建版本…" });
    this.editionSelect = this.registerOverlay(createCustomSelect({
      options,
      value: unused[0]?.id || NEW_EDITION,
      ariaLabel: "选择版本",
      onChange: () => this.toggleNewEdition()
    }));
    this.newNameInput = makeInput("", { placeholder: "新版本名称，如：上博简本、王弼本", ariaLabel: "新版本名称" });
    this.newCitationInput = makeInput("", { placeholder: "如：上海古籍出版社，2001（可留空）", ariaLabel: "新版本出处信息" });
    this.textInput = makeTextarea("", { rows: 5, placeholder: "输入这一版本在本句的原文…", ariaLabel: "这一版本的原文" });
    this.newEditionFields = h(
      "div",
      { cls: "yd-field-row" },
      this.field("新版本名称", this.newNameInput, { required: true }),
      this.field("版本出处", this.newCitationInput, { hint: "整理者、出版信息或年份，可后补" })
    );
    form.appendChild(this.field("选择版本", this.editionSelect.el, {
      required: true,
      hint: unused.length === 0 ? "已有版本都已录入本句，可新建一个版本。" : "同一个版本在同一句下只能有一份原文。"
    }));
    form.appendChild(this.newEditionFields);
    form.appendChild(this.field("这一版本的原文", this.textInput, { required: true }));
    this.toggleNewEdition();
  }
  toggleNewEdition() {
    const isNew = this.editionSelect.value === NEW_EDITION;
    this.newEditionFields.style.display = isNew ? "" : "none";
    this.newNameInput.disabled = !isNew;
    this.newCitationInput.disabled = !isNew;
  }
  afterBuild() {
    this.textInput.focus();
  }
  handleSubmit() {
    this.trySubmit(async () => {
      const text2 = trimStr(this.textInput.value);
      const editionSpec = this.editionSelect.value === NEW_EDITION ? { newName: trimStr(this.newNameInput.value), newCitation: trimStr(this.newCitationInput.value) } : { editionId: this.editionSelect.value };
      const result = await this.plugin.commit((data) => addReading(data, {
        passageId: this.passageId,
        text: text2,
        ...editionSpec
      }));
      new import_obsidian2.Notice(`已添加版本：${result.edition.name}`);
      this.close();
      if (this.onSaved) this.onSaved({ type: "reading", passageId: this.passageId });
    });
  }
};
var EditPassageMetaModal = class extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: "编辑篇目与句号" });
    this.passageId = options.passageId;
    this.submitLabel = "保存";
  }
  buildForm(form) {
    const data = this.plugin.data;
    const passage = getPassage(data, this.passageId);
    if (!passage) throw new Error("找不到要编辑的句目");
    this.passage = passage;
    form.appendChild(contextBox(
      `《${passage.work}》· 第 ${passage.sentenceNo} 句`,
      passage.readings[0]?.text || ""
    ));
    this.chapterInput = makeInput(passage.chapter, { ariaLabel: "篇目" });
    this.sentenceInput = makeInput(String(passage.sentenceNo), { type: "number", min: 1, step: 1, ariaLabel: "第几句" });
    this.chapterSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.chapterInput,
      getItems: () => buildChapterSuggestions(this.plugin.data, this.passage.work),
      ariaLabel: "已有篇目"
    }));
    form.appendChild(
      h(
        "div",
        { cls: "yd-field-row" },
        this.field("篇目", this.chapterInput, { required: true, hint: "修改篇目可用于纠正错放的句目" }),
        this.field("第几句", this.sentenceInput, { required: true, hint: "同一篇目内编号不能重复" })
      )
    );
    form.appendChild(h("div", { cls: "yd-help", text: `所属原典《${passage.work}》不可在此修改；如需更改原典，请重新添加该句。` }));
  }
  afterBuild() {
    this.chapterInput.focus();
  }
  handleSubmit() {
    this.trySubmit(async () => {
      const chapter = trimStr(this.chapterInput.value);
      const sentenceNo = Number(this.sentenceInput.value);
      await this.plugin.commit((data) => updatePassageMeta(data, {
        passageId: this.passageId,
        chapter,
        sentenceNo
      }));
      new import_obsidian2.Notice("篇目与句号已更新");
      this.close();
      if (this.onSaved) this.onSaved({ type: "meta", passageId: this.passageId });
    });
  }
};
var ACTION_LABELS = {
  create: "新句",
  addReading: "补充版本",
  overwrite: "覆盖原文",
  skip: "跳过 · 已有此版本"
};
var BatchImportModal = class extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: "批量导入原典" });
    this.initialWork = options.initialWork || "";
    this.initialChapter = options.initialChapter || "";
    this.initialEditionId = options.initialEditionId || "";
    this.submitLabel = "确认导入";
    this.previewLimit = 160;
  }
  buildForm(form) {
    const data = this.plugin.data;
    this.workInput = makeInput(this.initialWork, { placeholder: "如：道德经、性自命出", ariaLabel: "原典名称" });
    this.chapterInput = makeInput(this.initialChapter, { placeholder: "如：第一章；短篇可直接填篇名", ariaLabel: "篇目" });
    this.workSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.workInput,
      getItems: () => buildWorkSuggestions(this.plugin.data),
      ariaLabel: "已有原典"
    }));
    this.chapterSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.chapterInput,
      getItems: () => buildChapterSuggestions(this.plugin.data, trimStr(this.workInput.value)),
      ariaLabel: "已有篇目"
    }));
    this.editionSelect = this.registerOverlay(createCustomSelect({
      ariaLabel: "原典版本",
      onChange: () => {
        this.toggleNewEdition();
        this.updatePreview();
      }
    }));
    this.newNameInput = makeInput("", { placeholder: "新版本名称，如：王弼本、上博简本", ariaLabel: "新版本名称" });
    this.newCitationInput = makeInput("", { placeholder: "如：中华书局，2011（可留空）", ariaLabel: "新版本出处信息" });
    this.modeSelect = this.registerOverlay(createCustomSelect({
      options: [
        { value: "append", label: "追加到篇末（自动接续编号）" },
        { value: "merge", label: "合并到已有句（录入另一版本时用）" }
      ],
      value: "append",
      ariaLabel: "导入方式",
      onChange: () => this.updateMode()
    }));
    this.splitSelect = this.registerOverlay(createCustomSelect({
      options: [
        { value: "line", label: "每行一句（推荐：已分段的简文、章句）" },
        { value: "auto", label: "自动按句末标点分句（。！？…）" }
      ],
      value: "line",
      ariaLabel: "分句方式",
      onChange: () => this.updatePreview()
    }));
    this.startNoInput = makeInput("1", { type: "number", min: 1, step: 1, ariaLabel: "合并的起始句号" });
    this.overwriteInput = h("input", { attrs: { type: "checkbox", "aria-label": "覆盖已有版本" } });
    this.overwriteLabel = h("label", { cls: "yd-checkbox" }, this.overwriteInput, h("span", { text: "若该句已有此版本，覆盖已有原文（默认跳过）" }));
    this.textInput = makeTextarea("", {
      rows: 10,
      placeholder: "把原文粘贴到这里：\n• 每行一句：一行会自动成为“第 N 句”；\n• 或选择“自动按句末标点分句”，由工作台负责断句编号。",
      ariaLabel: "要导入的原文"
    });
    this.previewEl = h("div", { cls: "yd-import-preview", dataset: { role: "import-preview" } });
    form.appendChild(
      h(
        "div",
        { cls: "yd-field-row" },
        this.field("原典", this.workInput, { required: true }),
        this.field("篇目", this.chapterInput, { required: true })
      )
    );
    form.appendChild(this.field("原典版本", this.editionSelect.el, {
      required: true,
      hint: "同一部原典可建多个版本；同一句的不同版本会自动对齐在同一张句卡里。"
    }));
    this.newEditionFields = h(
      "div",
      { cls: "yd-field-row" },
      this.field("新版本名称", this.newNameInput, { required: true }),
      this.field("版本出处", this.newCitationInput, { hint: "整理者、出版信息或年份，可后补" })
    );
    form.appendChild(this.newEditionFields);
    form.appendChild(
      h(
        "div",
        { cls: "yd-field-row" },
        this.field("导入方式", this.modeSelect.el),
        this.field("分句方式", this.splitSelect.el)
      )
    );
    this.mergeFields = h(
      "div",
      { cls: "yd-merge-options" },
      h(
        "div",
        { cls: "yd-field-row is-merge" },
        this.field("从第几句开始合并", this.startNoInput, { hint: "第一段会放到这一句，之后逐句对齐" }),
        h("div", { cls: "yd-field yd-field-check" }, this.overwriteLabel)
      )
    );
    form.appendChild(this.mergeFields);
    form.appendChild(this.field("原文", this.textInput, { required: true }));
    const previewField = h(
      "div",
      { cls: "yd-field" },
      h("span", { cls: "yd-field-label", text: "自动编号预览" }),
      this.previewEl
    );
    form.appendChild(previewField);
    this.workInput.addEventListener("input", () => {
      this.refreshEditionOptions();
      this.updatePreview();
    });
    this.chapterInput.addEventListener("input", () => this.updatePreview());
    this.newNameInput.addEventListener("input", () => this.updatePreview());
    this.startNoInput.addEventListener("input", () => this.updatePreview());
    this.overwriteInput.addEventListener("change", () => this.updatePreview());
    this.textInput.addEventListener("input", () => this.updatePreview());
    this.refreshEditionOptions(this.initialEditionId);
    this.updateMode();
  }
  refreshEditionOptions(preferredId = "") {
    const work = trimStr(this.workInput.value);
    const { editions } = editionOptions(this.plugin.data, work);
    const options = editions.map((edition) => ({
      value: edition.id,
      label: edition.citation ? `${edition.name}（${edition.citation}）` : edition.name
    }));
    options.push({ value: NEW_EDITION, label: "＋ 新建版本…" });
    const preferred = editions.find((edition) => edition.id === preferredId);
    this.editionSelect.setOptions(options, preferred ? preferred.id : editions[0]?.id || NEW_EDITION);
    this.toggleNewEdition();
  }
  toggleNewEdition() {
    const isNew = this.editionSelect.value === NEW_EDITION;
    this.newEditionFields.style.display = isNew ? "" : "none";
    this.newNameInput.disabled = !isNew;
    this.newCitationInput.disabled = !isNew;
  }
  updateMode() {
    const isMerge = this.modeSelect.value === "merge";
    this.mergeFields.style.display = isMerge ? "" : "none";
    this.startNoInput.disabled = !isMerge;
    this.overwriteInput.disabled = !isMerge;
    this.updatePreview();
  }
  updatePreview() {
    const work = trimStr(this.workInput.value);
    const chapter = trimStr(this.chapterInput.value);
    const texts = splitSentences(this.textInput.value, this.splitSelect.value);
    const mode = this.modeSelect.value;
    let editionId = this.editionSelect.value === NEW_EDITION ? "__new_edition__" : this.editionSelect.value;
    if (this.editionSelect.value === NEW_EDITION) {
      const typedName = trimStr(this.newNameInput.value);
      const sameName = typedName ? this.plugin.data.editions.find((edition) => edition.work === work && edition.name === typedName) : null;
      if (sameName) editionId = sameName.id;
    }
    const plan = buildImportPlan(this.plugin.data, {
      work,
      chapter,
      editionId,
      texts,
      mode,
      startNo: Number(this.startNoInput.value),
      overwrite: this.overwriteInput.checked
    });
    clear(this.previewEl);
    if (!work || !chapter) {
      this.previewEl.appendChild(h("div", { cls: "yd-help", text: "填写原典与篇目后，这里会显示每一段将落到第几句。" }));
      return;
    }
    if (texts.length === 0) {
      this.previewEl.appendChild(h("div", { cls: "yd-help", text: "粘贴原文后，这里会按分句方式自动编号。" }));
      return;
    }
    const lastNo = plan.startNo + texts.length - 1;
    const summary = h("div", { cls: "yd-preview-summary" });
    summary.appendChild(h("strong", { text: `共 ${texts.length} 句` }));
    summary.appendChild(h("span", { text: ` · 自动编号：第 ${plan.startNo}${texts.length > 1 ? `–${lastNo}` : ""} 句` }));
    if (mode === "merge") {
      const parts = [];
      if (plan.counts.create) parts.push(`新句 ${plan.counts.create}`);
      if (plan.counts.addReading) parts.push(`补充版本 ${plan.counts.addReading}`);
      if (plan.counts.overwrite) parts.push(`覆盖 ${plan.counts.overwrite}`);
      if (plan.counts.skip) parts.push(`跳过 ${plan.counts.skip}`);
      summary.appendChild(h("div", { cls: "yd-preview-counts", text: parts.join(" · ") || "没有可写入的内容" }));
    }
    this.previewEl.appendChild(summary);
    if (mode === "merge" && plan.counts.create + plan.counts.addReading + plan.counts.overwrite === 0) {
      this.previewEl.appendChild(h("div", { cls: "yd-preview-empty", text: "这些句在此版本下都已存在；如要覆盖原文，请勾选“覆盖已有原文”。" }));
    }
    const list = h("div", { cls: "yd-preview-list" });
    for (const item of plan.items.slice(0, this.previewLimit)) {
      list.appendChild(
        h(
          "div",
          { cls: `yd-preview-item is-${item.action}` },
          h(
            "div",
            { cls: "yd-preview-item-head" },
            h("span", { cls: "yd-preview-no", text: `第 ${item.sentenceNo} 句` }),
            h("span", { cls: `yd-preview-badge is-${item.action}`, text: ACTION_LABELS[item.action] || item.action })
          ),
          h("div", { cls: "yd-preview-text", text: item.text })
        )
      );
    }
    if (plan.items.length > this.previewLimit) {
      list.appendChild(h("div", { cls: "yd-help", text: `仅预览前 ${this.previewLimit} 句，导入时会处理全部 ${plan.items.length} 句。` }));
    }
    this.previewEl.appendChild(list);
  }
  afterBuild() {
    this.workInput.focus();
  }
  handleSubmit() {
    this.trySubmit(async () => {
      const work = trimStr(this.workInput.value);
      const chapter = trimStr(this.chapterInput.value);
      const texts = splitSentences(this.textInput.value, this.splitSelect.value);
      const mode = this.modeSelect.value;
      const editionSpec = this.editionSelect.value === NEW_EDITION ? { newName: trimStr(this.newNameInput.value), newCitation: trimStr(this.newCitationInput.value) } : { editionId: this.editionSelect.value };
      const result = await this.plugin.commit((data) => importPassages(data, {
        work,
        chapter,
        texts,
        mode,
        overwrite: this.overwriteInput.checked,
        startNo: Number(this.startNoInput.value),
        ...editionSpec
      }));
      const s = result.summary;
      const pieces = [];
      if (s.create) pieces.push(`新增 ${s.create} 句`);
      if (s.addReading) pieces.push(`补充版本 ${s.addReading} 句`);
      if (s.overwrite) pieces.push(`覆盖 ${s.overwrite} 句`);
      if (s.skip) pieces.push(`跳过 ${s.skip} 句`);
      new import_obsidian2.Notice(`已导入《${work}》· ${chapter}：${pieces.join("，") || "没有改动"}`);
      this.close();
      if (this.onSaved) {
        this.onSaved({
          type: "import",
          work,
          chapter,
          firstPassageId: result.summary.firstPassageId,
          lastPassageId: result.summary.lastPassageId,
          summary: result.summary
        });
      }
    });
  }
};
var AddCommentaryModal = class extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: "添加注" });
    this.fixedPassageId = options.passageId || "";
    this.workHint = options.workHint || "all";
    this.submitLabel = "保存注";
  }
  buildForm(form) {
    const data = this.plugin.data;
    const passages = getPassagesSorted(data);
    if (passages.length === 0) throw new Error("还没有原典，请先添加原句或批量导入");
    if (this.fixedPassageId) {
      const passage = getPassage(data, this.fixedPassageId);
      if (!passage) throw new Error("找不到要系注的原句");
      this.passageId = passage.id;
      form.appendChild(contextBox(
        passageRef(passage),
        passage.readings[0]?.text || ""
      ));
    } else {
      this.passageSelect = this.registerOverlay(passageSelect(data, "", this.workHint));
      form.appendChild(this.field("系于哪一句", this.passageSelect.el, { required: true }));
    }
    this.authorInput = makeInput("", { placeholder: "如：王弼、朱熹", ariaLabel: "注者人名" });
    this.bookInput = makeInput("", { placeholder: "如：老子道德经注", ariaLabel: "书名" });
    this.bookAuthorInput = makeInput("", { placeholder: "如：老子、庄子", ariaLabel: "作者" });
    this.editorInput = makeInput("", { placeholder: "如：楼宇烈、陈鼓应", ariaLabel: "编者" });
    this.publisherInput = makeInput("", { placeholder: "如：中华书局", ariaLabel: "出版社" });
    this.yearInput = makeInput("", { placeholder: "如：2011", ariaLabel: "出版时间（年）" });
    this.pageInput = makeInput("", { placeholder: "如：12 或 12–13", ariaLabel: "页码" });
    this.contentInput = makeTextarea("", { rows: 5, placeholder: "录入注文原文…", ariaLabel: "注文" });
    this.sourceSuggest = attachSourceSuggestions({
      inputs: {
        author: this.authorInput,
        book: this.bookInput,
        bookAuthor: this.bookAuthorInput,
        editor: this.editorInput,
        publisher: this.publisherInput,
        year: this.yearInput
      },
      getCommentaries: () => this.plugin.data.commentaries
    });
    this.registerOverlay(this.sourceSuggest);
    form.appendChild(
      h(
        "div",
        { cls: "yd-field-row is-three" },
        this.field("注者（人名）", this.authorInput, { required: true }),
        this.field("书名", this.bookInput),
        this.field("出版社", this.publisherInput)
      )
    );
    form.appendChild(
      h(
        "div",
        { cls: "yd-field-row" },
        this.field("作者", this.bookAuthorInput),
        this.field("编者", this.editorInput)
      )
    );
    form.appendChild(
      h(
        "div",
        { cls: "yd-field-row" },
        this.field("出版时间（年）", this.yearInput, { hint: "只填年份即可，如 2011；可后补" }),
        this.field("页码", this.pageInput)
      )
    );
    form.appendChild(h("div", { cls: "yd-help", text: "输入注者、书名、作者、编者、出版社或出版时间时，下方会按已有注联想出处，点选候选项才填入，不会自动预填。书名、出版社、出版时间、页码可先留空，工作台会明确标为“待补”；作者、编者是可选的补充信息，留空不显示，也不标“待补”，点选组合候选时会把已有记录里填过的作者、编者一并带入；同一句可连续添加多位学者的注。" }));
    form.appendChild(this.field("注文", this.contentInput, { required: true }));
  }
  afterBuild() {
    this.authorInput.focus();
  }
  handleSubmit() {
    this.trySubmit(async () => {
      const passageId = this.passageId || this.passageSelect.value;
      const commentary = await this.plugin.commit((data) => addCommentary(data, {
        passageId,
        author: trimStr(this.authorInput.value),
        book: trimStr(this.bookInput.value),
        bookAuthor: trimStr(this.bookAuthorInput.value),
        editor: trimStr(this.editorInput.value),
        publisher: trimStr(this.publisherInput.value),
        year: trimStr(this.yearInput.value),
        page: trimStr(this.pageInput.value),
        content: trimStr(this.contentInput.value)
      }));
      new import_obsidian2.Notice(`已添加 ${commentary.author} 的注`);
      this.close();
      if (this.onSaved) this.onSaved({ type: "commentary", passageId, commentaryId: commentary.id });
    });
  }
};
var AddNoteModal = class extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: "添加自己的按" });
    this.fixedPassageId = options.passageId || "";
    this.workHint = options.workHint || "all";
    this.themeHint = options.themeHint || "";
    this.submitLabel = "保存按";
  }
  buildForm(form) {
    const data = this.plugin.data;
    const passages = getPassagesSorted(data);
    if (passages.length === 0) throw new Error("还没有原典，请先添加原句或批量导入");
    if (this.fixedPassageId) {
      const passage = getPassage(data, this.fixedPassageId);
      if (!passage) throw new Error("找不到要系按的原句");
      this.passageId = passage.id;
      form.appendChild(contextBox(passageRef(passage), passage.readings[0]?.text || ""));
    } else {
      this.passageSelect = this.registerOverlay(passageSelect(data, "", this.workHint));
      form.appendChild(this.field("系于哪一句", this.passageSelect.el, { required: true }));
    }
    this.contentInput = makeTextarea("", { rows: 6, placeholder: "写下自己的理解、疑问、联想或待查线索…", ariaLabel: "按文" });
    this.dateInput = makeInput(todayISO(), { type: "date", ariaLabel: "日期" });
    this.themeInput = makeInput(this.themeHint, { placeholder: "如：性自命出、心性论", ariaLabel: "项目主题" });
    this.themeSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.themeInput,
      getItems: () => getThemes(this.plugin.data).map((theme) => ({ value: theme, meta: "已有主题" })),
      ariaLabel: "已有主题"
    }));
    form.appendChild(this.field("按文", this.contentInput, { required: true }));
    form.appendChild(
      h(
        "div",
        { cls: "yd-field-row" },
        this.field("日期", this.dateInput, { required: true, hint: "默认今天，可改为实际写作日期" }),
        this.field("项目主题", this.themeInput, { hint: "可新建或复用已有主题，用于按主题筛选" })
      )
    );
  }
  afterBuild() {
    this.contentInput.focus();
  }
  handleSubmit() {
    this.trySubmit(async () => {
      const passageId = this.passageId || this.passageSelect.value;
      const note = await this.plugin.commit((data) => addNote(data, {
        passageId,
        content: trimStr(this.contentInput.value),
        date: trimStr(this.dateInput.value),
        theme: trimStr(this.themeInput.value)
      }));
      new import_obsidian2.Notice("按已保存");
      this.close();
      if (this.onSaved) this.onSaved({ type: "note", passageId, noteId: note.id, theme: note.theme });
    });
  }
};

// src/database-modals.js
var import_obsidian3 = require("obsidian");

// src/database.js
var DATABASE_EXPORT_FORMAT = "yuandian-workbench-database";
var DATABASE_FORMAT_VERSION = 1;
var EXPORT_FOLDER = "原典注疏导出";
var SECONDARY_MODES = ["all", "commentary", "note", "none"];
var SECONDARY_LABELS = {
  all: "全部导出（原典 + 注 + 按）",
  commentary: "只导出注（原典 + 注，不含按）",
  note: "只导出按（原典 + 按，不含注）",
  none: "都不导出（仅原典版本，不含注和按）"
};
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
function passageKey(passage) {
  return `${passage.work}\0${passage.chapter}\0${passage.sentenceNo}`;
}
function editionKey(edition) {
  return `${edition.work}\0${edition.name}`;
}
function summarizeData(data) {
  const stats = getStats(data);
  return {
    works: stats.works,
    passages: stats.passages,
    editions: stats.editions,
    readings: data.passages.reduce((total, passage) => total + passage.readings.length, 0),
    commentaries: data.commentaries.length,
    notes: data.notes.length
  };
}
function formatSentenceNumbers(numbers) {
  const nums = [...new Set(numbers.map(Number).filter(Number.isInteger))].sort((a, b) => a - b);
  if (nums.length === 0) return "";
  const parts = [];
  let index = 0;
  while (index < nums.length) {
    let end = index;
    while (end + 1 < nums.length && nums[end + 1] === nums[end] + 1) end += 1;
    const length = end - index + 1;
    if (length >= 3) {
      parts.push(`${nums[index]}–${nums[end]}`);
    } else {
      for (let cursor = index; cursor <= end; cursor += 1) parts.push(String(nums[cursor]));
    }
    index = end + 1;
  }
  return `第 ${parts.join("、")} 句`;
}
function compactSentenceNumbers(numbers) {
  const nums = [...new Set(numbers.map(Number).filter(Number.isInteger))].sort((a, b) => a - b);
  const parts = [];
  let index = 0;
  while (index < nums.length) {
    let end = index;
    while (end + 1 < nums.length && nums[end + 1] === nums[end] + 1) end += 1;
    const length = end - index + 1;
    if (length >= 3) {
      parts.push(`${nums[index]}-${nums[end]}`);
    } else {
      for (let cursor = index; cursor <= end; cursor += 1) parts.push(String(nums[cursor]));
    }
    index = end + 1;
  }
  return `第${parts.join("、")}句`;
}
function groupPassagesByChapter(passages, withSentences = false) {
  const groups = [];
  const byKey = /* @__PURE__ */ new Map();
  for (const passage of passages) {
    const key = `${passage.work}\0${passage.chapter}`;
    let group = byKey.get(key);
    if (!group) {
      group = { work: passage.work, chapter: passage.chapter, count: 0 };
      if (withSentences) group.sentenceNos = [];
      byKey.set(key, group);
      groups.push(group);
    }
    group.count += 1;
    if (withSentences) group.sentenceNos.push(passage.sentenceNo);
  }
  return groups;
}
function describeDataGroups(data) {
  return groupPassagesByChapter(getPassagesSorted(data)).map((group) => `《${group.work}》· ${group.chapter}（${group.count} 句）`);
}
function sanitizeFileComponent(value, maxLength = 44) {
  const cleaned = String(value ?? "").replace(/[\\/:*?"<>|\r\n\t]/g, "_").replace(/\s+/g, " ").trim();
  const safe = cleaned || "未命名";
  return [...safe].slice(0, maxLength).join("");
}
function compactTimestamp(now = /* @__PURE__ */ new Date()) {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const mi = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `${yyyy}${mm}${dd}-${hh}${mi}${ss}`;
}
function buildExportPayload(data, scopeInput = {}, options = {}) {
  const now = options.now instanceof Date ? options.now : /* @__PURE__ */ new Date();
  const secondary = SECONDARY_MODES.includes(options.secondary) ? options.secondary : "all";
  const includeCommentaries = secondary === "all" || secondary === "commentary";
  const includeNotes = secondary === "all" || secondary === "note";
  if (!data || !Array.isArray(data.passages) || data.passages.length === 0) {
    throw new Error("当前工作台还没有可导出的内容");
  }
  const type = scopeInput?.type;
  const allPassages = getPassagesSorted(data);
  let selected;
  if (type === "all") {
    selected = allPassages;
  } else if (type === "work") {
    const work = trimStr(scopeInput.work);
    if (!work) throw new Error("请选择要导出的原典");
    selected = allPassages.filter((passage) => passage.work === work);
    if (selected.length === 0) throw new Error("所选原典没有可导出的句子");
  } else if (type === "chapter") {
    const work = trimStr(scopeInput.work);
    const chapter = trimStr(scopeInput.chapter);
    if (!work) throw new Error("请选择要导出的原典");
    if (!chapter) throw new Error("请选择要导出的篇目");
    selected = allPassages.filter((passage) => passage.work === work && passage.chapter === chapter);
    if (selected.length === 0) throw new Error("所选篇目没有可导出的句子");
  } else if (type === "sentences") {
    const ids = new Set((Array.isArray(scopeInput.passageIds) ? scopeInput.passageIds : []).map(String));
    if (ids.size === 0) throw new Error("请至少勾选一句要导出的句子");
    selected = allPassages.filter((passage) => ids.has(passage.id));
    if (selected.length === 0) throw new Error("所选句子不在当前数据库中");
  } else {
    throw new Error("未知的导出范围");
  }
  let scope;
  if (type === "all") {
    scope = { type: "all", label: "全部数据库", work: null, chapter: null, passages: [] };
  } else if (type === "work") {
    scope = { type: "work", label: `《${selected[0].work}》全部`, work: selected[0].work, chapter: null, passages: [] };
  } else if (type === "chapter") {
    scope = {
      type: "chapter",
      label: `《${selected[0].work}》· ${selected[0].chapter}`,
      work: selected[0].work,
      chapter: selected[0].chapter,
      passages: []
    };
  } else {
    const groups = groupPassagesByChapter(selected, true);
    scope = {
      type: "sentences",
      label: groups.map((group) => `《${group.work}》· ${group.chapter} · ${formatSentenceNumbers(group.sentenceNos)}`).join("；"),
      work: groups.length === 1 ? groups[0].work : null,
      chapter: groups.length === 1 ? groups[0].chapter : null,
      passages: selected.map((passage) => ({
        work: passage.work,
        chapter: passage.chapter,
        sentenceNo: passage.sentenceNo
      }))
    };
  }
  const passageIds = new Set(selected.map((passage) => passage.id));
  const usedEditionIds = /* @__PURE__ */ new Set();
  for (const passage of selected) {
    for (const reading of passage.readings) usedEditionIds.add(reading.editionId);
  }
  const exportData = {
    editions: data.editions.filter((edition) => usedEditionIds.has(edition.id)).map(clone),
    passages: selected.map(clone),
    commentaries: includeCommentaries ? data.commentaries.filter((commentary) => passageIds.has(commentary.passageId)).map(clone) : [],
    notes: includeNotes ? data.notes.filter((note) => passageIds.has(note.passageId)).map(clone) : []
  };
  const payload = {
    format: DATABASE_EXPORT_FORMAT,
    formatVersion: DATABASE_FORMAT_VERSION,
    exportedAt: now.toISOString(),
    source: { pluginId: "yuandian-workbench", pluginVersion: trimStr(options.pluginVersion) || "1.7.0" },
    includes: { commentaries: includeCommentaries, notes: includeNotes },
    scope,
    counts: summarizeData(exportData),
    data: exportData
  };
  return { payload, payloadFileName: `${exportFileBaseName(payload, now)}.json` };
}
function exportFileBaseName(payload, now = /* @__PURE__ */ new Date()) {
  const scope = payload?.scope || { type: "all" };
  const includes = payload?.includes && typeof payload.includes === "object" ? payload.includes : { commentaries: true, notes: true };
  let secondarySuffix = "";
  if (!includes.commentaries && !includes.notes) secondarySuffix = "-仅原典";
  else if (!includes.commentaries) secondarySuffix = "-仅按";
  else if (!includes.notes) secondarySuffix = "-仅注";
  let component = "全部";
  if (scope.type === "work") {
    component = sanitizeFileComponent(scope.work);
  } else if (scope.type === "chapter") {
    component = `${sanitizeFileComponent(scope.work, 24)}-${sanitizeFileComponent(scope.chapter, 24)}`;
  } else if (scope.type === "sentences") {
    const passages = payload?.data?.passages || [];
    const groups = groupPassagesByChapter(passages, true);
    if (groups.length === 1 && passages.length <= 6) {
      const group = groups[0];
      component = `${sanitizeFileComponent(group.work, 24)}-${sanitizeFileComponent(group.chapter, 24)}-${compactSentenceNumbers(group.sentenceNos)}`;
    } else {
      component = `选句${passages.length}句`;
    }
  }
  return `原典注疏-${component}${secondarySuffix}-${compactTimestamp(now)}`;
}
function validateDatabaseExport(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("文件内容不是有效的 JSON 对象");
  }
  if (raw.format !== DATABASE_EXPORT_FORMAT) {
    throw new Error("这不是原典注疏工作台导出的数据库文件（缺少格式标记）");
  }
  if (raw.formatVersion !== DATABASE_FORMAT_VERSION) {
    throw new Error(`不支持的数据库文件版本：${raw.formatVersion ?? "缺失"}（当前支持版本 ${DATABASE_FORMAT_VERSION}）`);
  }
  if (!raw.data || typeof raw.data !== "object" || Array.isArray(raw.data)) {
    throw new Error("数据库文件缺少 data 内容");
  }
  for (const key of ["editions", "passages", "commentaries", "notes"]) {
    if (!Array.isArray(raw.data[key])) throw new Error(`数据库文件缺少 ${key} 列表`);
  }
  const incoming = normalizeData({ ...raw.data, settings: { autoOpen: true } });
  if (incoming.passages.length === 0) throw new Error("导入文件里没有可用的原典句");
  const uniqueIds = (list, label2) => {
    const seen = /* @__PURE__ */ new Set();
    for (const item of list) {
      if (seen.has(item.id)) throw new Error(`导入文件里有重复的${label2} ID：${item.id}`);
      seen.add(item.id);
    }
  };
  uniqueIds(incoming.editions, "版本");
  uniqueIds(incoming.passages, "原句");
  uniqueIds(incoming.commentaries, "注");
  uniqueIds(incoming.notes, "按");
  const editionById = new Map(incoming.editions.map((edition) => [edition.id, edition]));
  const passageIds = /* @__PURE__ */ new Set();
  const sentenceKeys = /* @__PURE__ */ new Set();
  for (const passage of incoming.passages) {
    const key = passageKey(passage);
    if (sentenceKeys.has(key)) {
      throw new Error(`导入文件里有重复句目：《${passage.work}》· ${passage.chapter} · 第 ${passage.sentenceNo} 句`);
    }
    sentenceKeys.add(key);
    passageIds.add(passage.id);
    const seenEditions = /* @__PURE__ */ new Set();
    for (const reading of passage.readings) {
      const edition = editionById.get(reading.editionId);
      if (!edition) {
        throw new Error(`导入文件里的《${passage.work}》· ${passage.chapter} 第 ${passage.sentenceNo} 句引用了不存在的版本`);
      }
      if (edition.work !== passage.work) {
        throw new Error(`导入文件里的版本“${edition.name}”不属于原典《${passage.work}》`);
      }
      if (seenEditions.has(reading.editionId)) {
        throw new Error(`导入文件里的《${passage.work}》· ${passage.chapter} 第 ${passage.sentenceNo} 句存在重复版本`);
      }
      seenEditions.add(reading.editionId);
    }
  }
  for (const commentary of incoming.commentaries) {
    if (!passageIds.has(commentary.passageId)) throw new Error("导入文件里有注指向不存在的原句");
  }
  for (const note of incoming.notes) {
    if (!passageIds.has(note.passageId)) throw new Error("导入文件里有按指向不存在的原句");
  }
  cleanupUnusedEditions(incoming);
  let scope;
  const rawScope = raw.scope && typeof raw.scope === "object" && !Array.isArray(raw.scope) ? raw.scope : {};
  const scopeType = ["all", "work", "chapter", "sentences"].includes(rawScope.type) ? rawScope.type : "custom";
  const label = trimStr(rawScope.label) || (scopeType === "all" ? "全部数据库" : `共 ${incoming.passages.length} 句`);
  scope = {
    type: scopeType,
    label,
    work: trimStr(rawScope.work) || null,
    chapter: trimStr(rawScope.chapter) || null,
    passages: (Array.isArray(rawScope.passages) ? rawScope.passages : []).filter((item) => item && typeof item === "object").map((item) => ({
      work: trimStr(item.work),
      chapter: trimStr(item.chapter),
      sentenceNo: Math.floor(Number(item.sentenceNo) || 0)
    }))
  };
  return {
    format: DATABASE_EXPORT_FORMAT,
    formatVersion: DATABASE_FORMAT_VERSION,
    exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "",
    includes: raw.includes && typeof raw.includes === "object" && !Array.isArray(raw.includes) ? { commentaries: Boolean(raw.includes.commentaries), notes: Boolean(raw.includes.notes) } : null,
    scope,
    data: incoming
  };
}
function applyDatabaseImport(currentData, incomingData, mode = "merge", options = {}) {
  const now = options.now || isoNow();
  const summary = {
    mode,
    added: { works: 0, editions: 0, passages: 0, readings: 0, commentaries: 0, notes: 0 },
    skipped: { readings: 0, commentaries: 0, notes: 0 },
    removed: null,
    touchedPassageIds: [],
    addedPassageIds: [],
    firstAddedPassageId: null
  };
  if (mode === "replace") {
    summary.removed = summarizeData(currentData);
    const copy = clone(incomingData);
    currentData.editions = copy.editions || [];
    currentData.passages = copy.passages || [];
    currentData.commentaries = copy.commentaries || [];
    currentData.notes = copy.notes || [];
    summary.added = summarizeData(currentData);
    summary.touchedPassageIds = currentData.passages.map((passage) => passage.id);
    summary.addedPassageIds = [...summary.touchedPassageIds];
    summary.firstAddedPassageId = summary.touchedPassageIds[0] || null;
    return summary;
  }
  if (mode !== "merge") throw new Error("未知的导入方式");
  const existingWorks = new Set(currentData.passages.map((passage) => passage.work));
  const existingEditionByKey = new Map(currentData.editions.map((edition) => [editionKey(edition), edition]));
  const usedIncomingEditions = /* @__PURE__ */ new Set();
  for (const passage of incomingData.passages) {
    for (const reading of passage.readings) usedIncomingEditions.add(reading.editionId);
  }
  const editionIdMap = /* @__PURE__ */ new Map();
  for (const incomingEdition of incomingData.editions) {
    if (!usedIncomingEditions.has(incomingEdition.id)) continue;
    const key = editionKey(incomingEdition);
    let target = existingEditionByKey.get(key);
    if (!target) {
      target = {
        id: uid("e"),
        work: incomingEdition.work,
        name: incomingEdition.name,
        citation: incomingEdition.citation || ""
      };
      currentData.editions.push(target);
      existingEditionByKey.set(key, target);
      summary.added.editions += 1;
    } else if (!target.citation && incomingEdition.citation) {
      target.citation = incomingEdition.citation;
    }
    editionIdMap.set(incomingEdition.id, target.id);
  }
  const existingPassageByKey = new Map(currentData.passages.map((passage) => [passageKey(passage), passage]));
  const passageIdMap = /* @__PURE__ */ new Map();
  const touchedIds = /* @__PURE__ */ new Set();
  summary.touchedPassageIds = [];
  const markTouched = (passageId) => {
    if (touchedIds.has(passageId)) return;
    touchedIds.add(passageId);
    summary.touchedPassageIds.push(passageId);
  };
  for (const incomingPassage of incomingData.passages) {
    const key = passageKey(incomingPassage);
    let target = existingPassageByKey.get(key);
    if (!target) {
      target = {
        id: uid("p"),
        work: incomingPassage.work,
        chapter: incomingPassage.chapter,
        sentenceNo: incomingPassage.sentenceNo,
        readings: [],
        createdAt: incomingPassage.createdAt || now,
        updatedAt: now
      };
      for (const reading of incomingPassage.readings) {
        const editionId = editionIdMap.get(reading.editionId);
        if (!editionId) continue;
        target.readings.push({ id: uid("r"), editionId, text: reading.text, marks: cloneMarks(reading.marks) });
        summary.added.readings += 1;
      }
      currentData.passages.push(target);
      existingPassageByKey.set(key, target);
      summary.added.passages += 1;
      summary.addedPassageIds.push(target.id);
      if (!existingWorks.has(target.work)) {
        existingWorks.add(target.work);
        summary.added.works += 1;
      }
      passageIdMap.set(incomingPassage.id, target.id);
      markTouched(target.id);
    } else {
      let changed = false;
      for (const reading of incomingPassage.readings) {
        const editionId = editionIdMap.get(reading.editionId);
        if (!editionId) continue;
        if (target.readings.some((entry) => entry.editionId === editionId)) {
          summary.skipped.readings += 1;
          continue;
        }
        target.readings.push({ id: uid("r"), editionId, text: reading.text, marks: cloneMarks(reading.marks) });
        summary.added.readings += 1;
        changed = true;
      }
      if (changed) {
        target.updatedAt = now;
        markTouched(target.id);
      }
      passageIdMap.set(incomingPassage.id, target.id);
    }
  }
  const passageById = new Map(currentData.passages.map((passage) => [passage.id, passage]));
  const touchExistingPassage = (passageId) => {
    const passage = passageById.get(passageId);
    if (!passage) return;
    passage.updatedAt = now;
    markTouched(passageId);
  };
  const commentaryKeys = new Set(currentData.commentaries.map((commentary) => [
    commentary.passageId,
    commentary.author,
    commentary.book || "",
    commentary.bookAuthor || "",
    commentary.editor || "",
    commentary.publisher || "",
    commentary.year || "",
    commentary.page || "",
    commentary.content,
    marksKey(commentary.marks, commentary.content)
  ].join("\0")));
  for (const incomingCommentary of incomingData.commentaries) {
    const targetPassageId = passageIdMap.get(incomingCommentary.passageId);
    if (!targetPassageId) continue;
    const key = [
      targetPassageId,
      incomingCommentary.author,
      incomingCommentary.book || "",
      incomingCommentary.bookAuthor || "",
      incomingCommentary.editor || "",
      incomingCommentary.publisher || "",
      incomingCommentary.year || "",
      incomingCommentary.page || "",
      incomingCommentary.content,
      marksKey(incomingCommentary.marks, incomingCommentary.content)
    ].join("\0");
    if (commentaryKeys.has(key)) {
      summary.skipped.commentaries += 1;
      continue;
    }
    currentData.commentaries.push({
      id: uid("c"),
      passageId: targetPassageId,
      author: incomingCommentary.author,
      book: incomingCommentary.book || "",
      bookAuthor: incomingCommentary.bookAuthor || "",
      editor: incomingCommentary.editor || "",
      publisher: incomingCommentary.publisher || "",
      year: incomingCommentary.year || "",
      page: incomingCommentary.page || "",
      content: incomingCommentary.content,
      marks: cloneMarks(incomingCommentary.marks),
      createdAt: incomingCommentary.createdAt || now,
      updatedAt: now
    });
    commentaryKeys.add(key);
    summary.added.commentaries += 1;
    touchExistingPassage(targetPassageId);
  }
  const noteKeys = new Set(currentData.notes.map((note) => [note.passageId, note.content, note.date || "", note.theme || "", marksKey(note.marks, note.content)].join("\0")));
  for (const incomingNote of incomingData.notes) {
    const targetPassageId = passageIdMap.get(incomingNote.passageId);
    if (!targetPassageId) continue;
    const key = [
      targetPassageId,
      incomingNote.content,
      incomingNote.date || "",
      incomingNote.theme || "",
      marksKey(incomingNote.marks, incomingNote.content)
    ].join("\0");
    if (noteKeys.has(key)) {
      summary.skipped.notes += 1;
      continue;
    }
    currentData.notes.push({
      id: uid("n"),
      passageId: targetPassageId,
      content: incomingNote.content,
      marks: cloneMarks(incomingNote.marks),
      date: incomingNote.date || now.slice(0, 10),
      theme: incomingNote.theme || "",
      createdAt: incomingNote.createdAt || now,
      updatedAt: now
    });
    noteKeys.add(key);
    summary.added.notes += 1;
    touchExistingPassage(targetPassageId);
  }
  summary.firstAddedPassageId = summary.addedPassageIds[0] || summary.touchedPassageIds[0] || null;
  return summary;
}
function previewDatabaseImport(currentData, incomingData, mode = "merge") {
  const scratch = clone(currentData);
  return applyDatabaseImport(scratch, incomingData, mode);
}
function importAdditionsTotal(summary) {
  const added = summary?.added || {};
  return (added.passages || 0) + (added.readings || 0) + (added.commentaries || 0) + (added.notes || 0) + (added.editions || 0);
}

// src/database-modals.js
function pad2(value) {
  return String(value).padStart(2, "0");
}
function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return trimStr(value) || "未注明";
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}
function formatDatabaseCounts(counts) {
  return `${counts.works} 部原典 · ${counts.passages} 句 · ${counts.editions} 个版本 · ${counts.commentaries} 条注 · ${counts.notes} 条按`;
}
function formatIncludedParts(includes) {
  if (!includes) return "";
  if (includes.commentaries && includes.notes) return "原典 + 注 + 按";
  if (includes.commentaries) return "原典 + 注";
  if (includes.notes) return "原典 + 按";
  return "仅原典版本";
}
var ExportDatabaseModal = class extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: "导出数据库" });
    this.initialWork = options.initialWork || "";
    this.initialChapter = options.initialChapter || "";
    this.chapterPreference = this.initialChapter;
    this.selectedSentenceIds = /* @__PURE__ */ new Set();
    this.pickerPassages = [];
    this.currentPayload = null;
    this.submitLabel = "导出文件";
  }
  buildForm(form) {
    const data = this.plugin.data;
    if (!data.passages || data.passages.length === 0) {
      throw new Error("当前工作台还没有可导出的内容");
    }
    this.introEl = h("div", {
      cls: "yd-db-intro",
      text: "导出成可移植的 JSON 数据库文件。另一个原典注疏工作台可以在“导入数据库”里直接读入。先选导出的原典范围，再选是否带上每句下面的注和按。"
    });
    form.appendChild(this.introEl);
    this.scopeSelect = this.registerOverlay(createCustomSelect({
      options: [
        { value: "all", label: "全部数据库" },
        { value: "work", label: "按原典（整部原典）" },
        { value: "chapter", label: "按篇目（原典中的一篇）" },
        { value: "sentences", label: "按句选择（任选若干句的全部内容）" }
      ],
      value: "all",
      ariaLabel: "导出范围",
      onChange: () => this.onScopeTypeChange()
    }));
    form.appendChild(this.field("导出范围", this.scopeSelect.el, {
      required: true,
      hint: "按原典导出整部书的全部篇目；按篇目导出其中一篇；按句选择可勾选任意若干句。"
    }));
    this.secondarySelect = this.registerOverlay(createCustomSelect({
      options: SECONDARY_MODES.map((mode) => ({ value: mode, label: SECONDARY_LABELS[mode] })),
      value: "all",
      ariaLabel: "次级内容",
      onChange: () => this.updatePreview()
    }));
    form.appendChild(this.field("次级内容", this.secondarySelect.el, {
      required: true,
      hint: "原典版本始终导出。这里决定每句下面的注、按带不带：可以全部导出、只带注、只带按，或都不带（仅原典）。"
    }));
    const works = getWorks(data);
    this.workSelect = this.registerOverlay(createCustomSelect({
      options: works.map((work) => ({
        value: work,
        label: `${work}（${data.passages.filter((passage) => passage.work === work).length} 句）`
      })),
      value: works.includes(this.initialWork) ? this.initialWork : works[0],
      ariaLabel: "导出原典",
      onChange: () => this.onWorkChange()
    }));
    this.workField = this.field("原典", this.workSelect.el, { required: true });
    this.chapterSelect = this.registerOverlay(createCustomSelect({
      ariaLabel: "导出篇目",
      onChange: () => {
        this.selectedSentenceIds.clear();
        this.renderPicker();
        this.updatePreview();
      }
    }));
    this.chapterField = this.field("篇目", this.chapterSelect.el, { required: true });
    this.pickCountEl = h("span", { cls: "yd-pick-count", text: "已选 0 句" });
    this.pickAllBtn = h("button", { cls: "yd-btn yd-btn-secondary yd-picker-btn", text: "全选当前", attrs: { type: "button" } });
    this.pickClearBtn = h("button", { cls: "yd-btn yd-btn-secondary yd-picker-btn", text: "清空", attrs: { type: "button" } });
    this.pickerEl = h("div", { cls: "yd-sentence-picker", dataset: { role: "sentence-picker" } });
    const pickerTools = h(
      "div",
      { cls: "yd-picker-tools" },
      h("div", { cls: "yd-picker-left" }, this.pickCountEl, this.pickAllBtn, this.pickClearBtn),
      h("span", { cls: "yd-help", text: "列表可滚动；勾选单句即导出它的全部版本、注、按。" })
    );
    this.pickerField = h(
      "div",
      { cls: "yd-field" },
      h("span", { cls: "yd-field-label", text: "勾选句子" }),
      pickerTools,
      this.pickerEl
    );
    form.appendChild(this.workField);
    form.appendChild(this.chapterField);
    form.appendChild(this.pickerField);
    this.previewEl = h("div", { cls: "yd-db-preview", dataset: { role: "export-preview" }, attrs: { "aria-live": "polite" } });
    form.appendChild(h(
      "div",
      { cls: "yd-field" },
      h("span", { cls: "yd-field-label", text: "导出预览" }),
      this.previewEl
    ));
    this.pickAllBtn.addEventListener("click", () => {
      for (const passage of this.pickerPassages) this.selectedSentenceIds.add(passage.id);
      this.renderPicker();
      this.updatePreview();
    });
    this.pickClearBtn.addEventListener("click", () => {
      this.selectedSentenceIds.clear();
      this.renderPicker();
      this.updatePreview();
    });
    this.onScopeTypeChange(true);
  }
  afterBuild() {
    this.updatePreview();
  }
  onScopeTypeChange(initial = false) {
    const type = this.scopeSelect.value;
    this.selectedSentenceIds.clear();
    this.workField.style.display = type === "all" ? "none" : "";
    this.chapterField.style.display = type === "chapter" || type === "sentences" ? "" : "none";
    this.pickerField.style.display = type === "sentences" ? "" : "none";
    if (type === "chapter" || type === "sentences") {
      this.refreshChapters(type === "sentences", initial);
    }
    if (type === "sentences") this.renderPicker();
    if (!initial) this.updatePreview();
  }
  refreshChapters(includeAll, initial = false) {
    const data = this.plugin.data;
    const work = this.workSelect.value;
    const chapters = getChapters(data, work);
    const previous = initial ? this.chapterPreference : this.chapterSelect.value;
    const options = [];
    if (includeAll) {
      const count = data.passages.filter((passage) => passage.work === work).length;
      options.push({ value: "all", label: `全部篇目（${count} 句）` });
    }
    for (const chapter of chapters) {
      const count = data.passages.filter((passage) => passage.work === work && passage.chapter === chapter).length;
      options.push({ value: chapter, label: `${chapter}（${count} 句）` });
    }
    const values = options.map((option) => option.value);
    let desired = includeAll ? "all" : chapters[0];
    if (previous && values.includes(previous)) {
      desired = previous;
    } else if (this.chapterPreference && values.includes(this.chapterPreference)) {
      desired = this.chapterPreference;
    }
    this.chapterSelect.setOptions(options, desired);
    if (includeAll || !initial) this.chapterPreference = "";
  }
  onWorkChange() {
    const type = this.scopeSelect.value;
    this.selectedSentenceIds.clear();
    if (type === "chapter" || type === "sentences") {
      this.chapterSelect.value = "";
      this.refreshChapters(type === "sentences");
    }
    if (type === "sentences") this.renderPicker();
    this.updatePreview();
  }
  renderPicker() {
    clear(this.pickerEl);
    const data = this.plugin.data;
    const work = this.workSelect.value;
    const chapter = this.chapterSelect.value;
    this.pickerPassages = getPassagesSorted(data).filter((passage) => passage.work === work && (chapter === "all" || passage.chapter === chapter));
    if (this.pickerPassages.length === 0) {
      this.pickerEl.appendChild(h("div", { cls: "yd-help", text: "当前条件下没有句子。" }));
      this.updatePickCount();
      return;
    }
    const groups = /* @__PURE__ */ new Map();
    for (const passage of this.pickerPassages) {
      if (!groups.has(passage.chapter)) groups.set(passage.chapter, []);
      groups.get(passage.chapter).push(passage);
    }
    for (const [chapterName, passages] of groups) {
      const groupEl = h("div", { cls: "yd-check-group" });
      if (chapter === "all") {
        groupEl.appendChild(h("div", { cls: "yd-check-group-title", text: `${chapterName} · ${passages.length} 句` }));
      }
      for (const passage of passages) {
        const checkbox = h("input", {
          attrs: {
            type: "checkbox",
            "aria-label": `第 ${passage.sentenceNo} 句 ${excerpt(passage.readings[0]?.text || "", 26)}`
          },
          dataset: { passageId: passage.id }
        });
        checkbox.checked = this.selectedSentenceIds.has(passage.id);
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) this.selectedSentenceIds.add(passage.id);
          else this.selectedSentenceIds.delete(passage.id);
          this.updatePickCount();
          this.updatePreview();
        });
        groupEl.appendChild(
          h(
            "label",
            { cls: "yd-check-row" },
            checkbox,
            h("span", { cls: "yd-check-no", text: `第 ${passage.sentenceNo} 句` }),
            h("span", { cls: "yd-check-text", text: excerpt(passage.readings[0]?.text || "", 42) })
          )
        );
      }
      this.pickerEl.appendChild(groupEl);
    }
    this.updatePickCount();
  }
  updatePickCount() {
    if (this.pickCountEl) this.pickCountEl.textContent = `已选 ${this.selectedSentenceIds.size} 句`;
    if (this.pickAllBtn) {
      this.pickAllBtn.disabled = this.pickerPassages.length === 0 || this.pickerPassages.every((passage) => this.selectedSentenceIds.has(passage.id));
    }
    if (this.pickClearBtn) this.pickClearBtn.disabled = this.selectedSentenceIds.size === 0;
  }
  getScopeInput() {
    const type = this.scopeSelect.value;
    if (type === "work") return { type: "work", work: this.workSelect.value };
    if (type === "chapter") return { type: "chapter", work: this.workSelect.value, chapter: this.chapterSelect.value };
    if (type === "sentences") return { type: "sentences", passageIds: [...this.selectedSentenceIds] };
    return { type: "all" };
  }
  updatePreview() {
    if (!this.previewEl) return;
    clear(this.previewEl);
    this.currentPayload = null;
    try {
      const scope = this.getScopeInput();
      if (scope.type === "sentences" && this.selectedSentenceIds.size === 0) {
        this.previewEl.appendChild(h("div", { cls: "yd-help", text: "请先在上方勾选至少一句。勾选后这里会显示将导出的句目、数量和保存位置。" }));
      } else {
        const now = /* @__PURE__ */ new Date();
        const { payload, payloadFileName } = buildExportPayload(this.plugin.data, scope, {
          now,
          pluginVersion: this.plugin.manifest?.version,
          secondary: this.secondarySelect.value
        });
        this.currentPayload = payload;
        this.previewEl.appendChild(
          h(
            "div",
            { cls: "yd-export-card" },
            h("div", { cls: "yd-db-preview-title", text: `将导出：${payload.scope.label}` }),
            h("div", { cls: "yd-db-secondary", text: `次级内容：${SECONDARY_LABELS[this.secondarySelect.value]}` }),
            h("div", { cls: "yd-db-counts", text: formatDatabaseCounts(payload.counts) }),
            h("div", { cls: "yd-db-groups", text: `包含：${describeDataGroups(payload.data).join("；")}` }),
            h("div", {
              cls: "yd-db-path",
              text: `保存到：${EXPORT_FOLDER}/${payloadFileName}`
            }),
            h("div", { cls: "yd-help", text: `导出时间：${formatDateTime(now.toISOString())}；同一秒内重名时会自动加 -2、-3。` })
          )
        );
      }
    } catch (error) {
      this.previewEl.appendChild(h("div", { cls: "yd-help", text: error?.message || String(error) }));
    }
    if (this.submitBtn) this.submitBtn.disabled = !this.currentPayload;
  }
  async handleSubmit() {
    await this.trySubmit(async () => {
      const scope = this.getScopeInput();
      const now = /* @__PURE__ */ new Date();
      const { payload } = buildExportPayload(this.plugin.data, scope, {
        now,
        pluginVersion: this.plugin.manifest?.version,
        secondary: this.secondarySelect.value
      });
      const file = await this.plugin.writeDatabaseExport(payload, now);
      new import_obsidian3.Notice(`已导出：${file.path}（${payload.counts.passages} 句）`);
      this.close();
      if (this.onSaved) this.onSaved({ type: "export", path: file.path, payload });
    });
    if (this.previewEl && this.previewEl.isConnected) this.updatePreview();
  }
};
var ImportDatabaseModal = class extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: "导入数据库" });
    this.incoming = null;
    this.sourceFileName = "";
    this.currentSummary = null;
    this.submitLabel = "合并导入";
  }
  buildForm(form) {
    form.appendChild(h("div", {
      cls: "yd-db-intro",
      text: "选择另一个原典注疏工作台导出的 .json 数据库文件。先看预览，再选“合并到当前数据库”或“替换当前数据库”。"
    }));
    this.fileNameEl = h("span", { cls: "yd-file-name", text: "尚未选择文件" });
    this.fileInput = h("input", {
      cls: "yd-file-input",
      attrs: { type: "file", accept: ".json,application/json", "aria-label": "选择数据库导出文件" }
    });
    const filePicker = h(
      "label",
      { cls: "yd-file-picker" },
      this.fileInput,
      h("span", { cls: "yd-file-btn", text: "选择导出文件…" }),
      this.fileNameEl
    );
    form.appendChild(h(
      "div",
      { cls: "yd-field" },
      h("span", { cls: "yd-field-label", text: "数据库文件" }),
      filePicker,
      h("span", { cls: "yd-help", text: "支持本工作台导出的 JSON 文件，最大 25 MB。文件可以放在电脑任意位置，不必先放进仓库。" })
    ));
    this.previewEl = h("div", { cls: "yd-db-preview", dataset: { role: "import-preview" }, attrs: { "aria-live": "polite" } });
    form.appendChild(h(
      "div",
      { cls: "yd-field" },
      h("span", { cls: "yd-field-label", text: "文件与导入预览" }),
      this.previewEl
    ));
    this.modeSelect = this.registerOverlay(createCustomSelect({
      options: [
        { value: "merge", label: "合并到当前数据库（保留现有内容，只补入新增内容）" },
        { value: "replace", label: "替换当前数据库（清空现有内容后导入）" }
      ],
      value: "merge",
      ariaLabel: "导入方式",
      onChange: () => {
        this.replaceCheck.checked = false;
        this.renderPreview();
      }
    }));
    this.modeSelect.disabled = true;
    form.appendChild(this.field("导入方式", this.modeSelect.el, {
      required: true,
      hint: "合并：句目按原典、篇目、句号对齐；版本按名称复用；已有同名版本原文不覆盖；完全相同的注、按跳过。替换：整体改为文件里的内容。"
    }));
    this.replaceCheck = h("input", {
      attrs: { type: "checkbox", "aria-label": "确认替换当前数据库" }
    });
    this.replaceLabel = h(
      "label",
      { cls: "yd-checkbox" },
      this.replaceCheck,
      h("span", { text: "我确认清空当前数据库，并整体替换为这个文件的内容" })
    );
    this.replaceWrap = h("div", { cls: "yd-replace-wrap" }, this.replaceLabel);
    form.appendChild(this.replaceWrap);
    this.fileInput.addEventListener("change", () => this.onFilePicked());
    this.replaceCheck.addEventListener("change", () => this.updateControls());
    this.renderPreview();
  }
  afterBuild() {
    this.updateControls();
  }
  async onFilePicked() {
    const file = this.fileInput.files && this.fileInput.files[0];
    if (!file) return;
    this.setError("");
    this.incoming = null;
    this.currentSummary = null;
    this.sourceFileName = file.name || "未命名文件";
    this.fileNameEl.textContent = this.sourceFileName;
    this.modeSelect.disabled = true;
    this.modeSelect.value = "merge";
    this.replaceCheck.checked = false;
    this.renderPreview();
    try {
      if (file.size > 25 * 1024 * 1024) throw new Error("文件超过 25 MB，无法导入");
      const text2 = await file.text();
      let raw;
      try {
        raw = JSON.parse(text2);
      } catch {
        throw new Error("文件不是有效的 JSON，可能已损坏或不是数据库导出文件");
      }
      this.incoming = validateDatabaseExport(raw);
      this.modeSelect.disabled = false;
      this.modeSelect.value = "merge";
      this.replaceCheck.checked = false;
    } catch (error) {
      this.incoming = null;
      this.setError(`读取失败：${error?.message || String(error)}`);
    } finally {
      this.fileInput.value = "";
    }
    this.renderPreview();
  }
  renderPreview() {
    if (!this.previewEl) return;
    clear(this.previewEl);
    this.currentSummary = null;
    const incoming = this.incoming;
    if (!incoming) {
      this.previewEl.appendChild(h("div", {
        cls: "yd-help",
        text: "尚未载入可用文件。选择导出文件后，这里会显示导出范围、包含的篇目和将发生的变化。"
      }));
      this.updateControls();
      return;
    }
    const incomingData = incoming.data;
    const counts = summarizeData(incomingData);
    const mode = this.modeSelect.value;
    const currentCounts = summarizeData(this.plugin.data);
    let summary;
    try {
      summary = previewDatabaseImport(this.plugin.data, incomingData, mode);
    } catch (error) {
      this.previewEl.appendChild(h("div", { cls: "yd-db-warning", text: `无法预览导入结果：${error?.message || String(error)}` }));
      this.updateControls();
      return;
    }
    this.currentSummary = summary;
    const fileCard = h("div", { cls: "yd-db-file-card" });
    fileCard.appendChild(h("div", { cls: "yd-db-preview-title", text: `文件范围：${incoming.scope.label}` }));
    fileCard.appendChild(h("div", {
      cls: "yd-db-meta",
      text: `导出时间：${formatDateTime(incoming.exportedAt)} · 来源文件：${this.sourceFileName}`
    }));
    fileCard.appendChild(h("div", { cls: "yd-db-counts", text: formatDatabaseCounts(counts) }));
    if (incoming.includes) {
      fileCard.appendChild(h("div", { cls: "yd-db-meta", text: `附带内容：${formatIncludedParts(incoming.includes)}` }));
    }
    fileCard.appendChild(h("div", { cls: "yd-db-groups", text: `包含：${describeDataGroups(incomingData).join("；")}` }));
    this.previewEl.appendChild(fileCard);
    const plan = h("div", { cls: ["yd-db-plan", mode === "replace" && "is-danger"] });
    if (mode === "merge") {
      const total = importAdditionsTotal(summary);
      plan.appendChild(h("div", { cls: "yd-db-plan-title", text: `合并到当前数据库（当前 ${currentCounts.passages} 句）` }));
      if (total > 0) {
        plan.appendChild(h("div", {
          cls: "yd-db-plan-text",
          text: `将新增：${summary.added.passages} 句、${summary.added.editions} 个版本、${summary.added.readings} 条读法、${summary.added.commentaries} 条注、${summary.added.notes} 条按。当前已有内容全部保留；同名版本已有原文时不覆盖。`
        }));
        if (summary.skipped.readings || summary.skipped.commentaries || summary.skipped.notes) {
          plan.appendChild(h("div", {
            cls: "yd-help",
            text: `已有而跳过的内容：读法 ${summary.skipped.readings} 条、相同的注 ${summary.skipped.commentaries} 条、相同的按 ${summary.skipped.notes} 条。`
          }));
        }
      } else {
        plan.appendChild(h("div", {
          cls: "yd-db-warning",
          text: "这个文件里的内容在当前数据库中都已存在，合并不会新增任何内容。若想用文件覆盖当前数据库，可把导入方式改为“替换当前数据库”。"
        }));
      }
    } else {
      plan.appendChild(h("div", { cls: "yd-db-plan-title is-danger", text: "替换当前数据库" }));
      plan.appendChild(h("div", {
        cls: "yd-db-warning",
        text: `将清空当前数据库（${formatDatabaseCounts(currentCounts)}），整体替换为文件中的内容（${formatDatabaseCounts(summary.added)}）。当前独有的原典、注、按不会保留。`
      }));
      plan.appendChild(h("div", {
        cls: "yd-help",
        text: "替换前需要勾选下方确认项。此操作无法在工作台内撤销；如不确定，先取消并导出一份当前数据库作备份。"
      }));
    }
    this.previewEl.appendChild(plan);
    this.updateControls();
  }
  updateControls() {
    if (!this.modeSelect) return;
    const hasIncoming = Boolean(this.incoming);
    const replacing = hasIncoming && this.modeSelect.value === "replace";
    this.replaceWrap.style.display = replacing ? "" : "none";
    this.replaceCheck.disabled = !replacing;
    if (!replacing) this.replaceCheck.checked = false;
    this.modeSelect.disabled = !hasIncoming;
    if (this.submitBtn) {
      let enabled = false;
      if (hasIncoming) {
        if (replacing) enabled = this.replaceCheck.checked;
        else enabled = Boolean(this.currentSummary) && importAdditionsTotal(this.currentSummary) > 0;
      }
      this.submitBtn.disabled = !enabled;
      this.submitBtn.textContent = replacing ? "替换并导入" : "合并导入";
      this.submitBtn.classList.toggle("yd-btn-danger", replacing);
      this.submitBtn.classList.toggle("yd-btn-primary", !replacing);
    }
  }
  async handleSubmit() {
    await this.trySubmit(async () => {
      if (!this.incoming) throw new Error("请先选择要导入的数据库文件");
      const mode = this.modeSelect.value;
      if (mode === "replace" && !this.replaceCheck.checked) {
        throw new Error("替换当前数据库前，请先勾选确认项");
      }
      const incomingData = this.incoming.data;
      const summary = await this.plugin.commit((data) => applyDatabaseImport(data, incomingData, mode));
      const message = mode === "replace" ? `已替换当前数据库：${formatDatabaseCounts(summary.added)}` : `已合并导入：新增 ${summary.added.passages} 句、${summary.added.editions} 个版本、${summary.added.readings} 条读法、${summary.added.commentaries} 条注、${summary.added.notes} 条按`;
      new import_obsidian3.Notice(message);
      this.close();
      if (this.onSaved) this.onSaved({ type: "database", mode, summary });
    });
    if (this.previewEl && this.previewEl.isConnected) this.renderPreview();
  }
};

// src/copy.js
function clean2(value) {
  return String(value ?? "").replace(/\r\n?/g, "\n").trim();
}
function formatReadingBlock(reading) {
  const edition = reading?.edition || null;
  const editionName = clean2(edition?.name) || "未知版本";
  const citation = clean2(edition?.citation);
  const meta = `版本：${editionName}${citation ? `｜出处：${citation}` : ""}`;
  return `${meta}
${clean2(reading?.text)}`.trimEnd();
}
function formatCommentaryBlock(commentary) {
  const author = clean2(commentary?.author);
  const book = clean2(commentary?.book);
  const details = [];
  const bookAuthor = clean2(commentary?.bookAuthor);
  const editor = clean2(commentary?.editor);
  const publisher = clean2(commentary?.publisher);
  const year = clean2(commentary?.year);
  const page = clean2(commentary?.page);
  if (bookAuthor) details.push(`作者：${bookAuthor}`);
  if (editor) details.push(`编者：${editor}`);
  if (publisher) details.push(`出版社：${publisher}`);
  if (year) details.push(`出版时间：${year}`);
  if (page) details.push(`页码：${page}`);
  let source = `${author}${book ? `《${book}》` : ""}`;
  if (details.length > 0) source += `${source ? "，" : ""}${details.join("，")}`;
  return `${source ? `${source}
` : ""}${clean2(commentary?.content)}`.trimEnd();
}
function formatNoteBlock(note) {
  const date = clean2(note?.date) || "未注明";
  const theme = clean2(note?.theme);
  const meta = `日期：${date}${theme ? `｜主题：${theme}` : ""}`;
  return `${meta}
${clean2(note?.content)}`.trimEnd();
}
function buildSection(title, blocks) {
  return `【${title}】
${blocks.map((block, index) => `${index + 1}. ${block}`).join("\n\n")}`;
}
function formatReadingCopy(reading) {
  return `【原典】
${formatReadingBlock(reading)}`;
}
function formatCommentaryCopy(commentary) {
  return `【注】
${formatCommentaryBlock(commentary)}`.trimEnd();
}
function formatNoteCopy(note) {
  return `【按】
${formatNoteBlock(note)}`;
}
function formatCardCopy(card = {}) {
  const { passage, readings = [], commentaries = [], notes = [], contextReading = null } = card;
  const header = passage ? `《${clean2(passage.work)}》· ${clean2(passage.chapter)} · 第 ${passage.sentenceNo} 句` : "原典句块";
  const sections = [];
  const readingList = Array.isArray(readings) ? readings.filter(Boolean) : [];
  if (readingList.length > 0) {
    sections.push(buildSection("原典", readingList.map(formatReadingBlock)));
  } else if (contextReading) {
    sections.push(buildSection("原句", [formatReadingBlock(contextReading)]));
  }
  const commentaryList = Array.isArray(commentaries) ? commentaries.filter(Boolean) : [];
  if (commentaryList.length > 0) {
    sections.push(buildSection("注", commentaryList.map(formatCommentaryBlock)));
  }
  const noteList = Array.isArray(notes) ? notes.filter(Boolean) : [];
  if (noteList.length > 0) {
    sections.push(buildSection("按", noteList.map(formatNoteBlock)));
  }
  return [header, ...sections].join("\n\n");
}

// src/rich-editor.js
var DEFAULT_HINT = "选中文字后点上方样式，再点一次同一项即可取消。下划线、波浪线、底部圈点三选一；加粗、斜体、方框可与高亮叠加。";
var NO_SELECTION_HINT = "请先选中要加样式的文字。";
var TOOLBAR_ITEMS = [
  { style: "underline", kind: "sample" },
  { style: "wavy", kind: "sample" },
  { style: "emphasis", kind: "sample" },
  { style: "box", kind: "sample" },
  { style: "bold", kind: "sample", sepBefore: true },
  { style: "italic", kind: "sample" },
  { style: "highlight-yellow", kind: "swatch", sepBefore: true },
  { style: "highlight-green", kind: "swatch" }
];
function createRichEditor({ text: text2 = "", marks = [], variant = "commentary", ariaLabel = "正文", placeholder = "", onChange = null } = {}) {
  const initialText = String(text2 ?? "");
  const state = {
    text: initialText,
    marks: normalizeMarks(marks, initialText)
  };
  const toolbar = h("div", { cls: "yd-mark-toolbar", attrs: { role: "group", "aria-label": "文字样式" } });
  toolbar.appendChild(h("span", { cls: "yd-mark-toolbar-caption", text: "样式" }));
  const buttons = /* @__PURE__ */ new Map();
  TOOLBAR_ITEMS.forEach((item) => {
    const label = MARK_LABELS[item.style];
    const content = item.kind === "swatch" ? [
      h("span", { cls: ["yd-swatch", item.style === "highlight-yellow" ? "is-yellow" : "is-green"], attrs: { "aria-hidden": "true" } }),
      h("span", { text: label })
    ] : [h("span", { cls: ["yd-tb-sample", `is-${item.style}`], text: label })];
    const button = h(
      "button",
      {
        cls: "yd-btn yd-mark-btn",
        attrs: {
          type: "button",
          "aria-pressed": "false",
          "aria-label": label,
          title: `${label}（对选中文字生效，再点一次取消）`,
          "data-mark": item.style
        }
      },
      content
    );
    if (item.sepBefore) toolbar.appendChild(h("span", { cls: "yd-mark-toolbar-sep", attrs: { "aria-hidden": "true" } }));
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
    });
    button.addEventListener("click", () => applyStyle(item.style));
    buttons.set(item.style, button);
    toolbar.appendChild(button);
  });
  const backdrop = h("div", { cls: "yd-rich-backdrop", attrs: { "aria-hidden": "true", "data-role": "rich-preview" } });
  const input = h("textarea", {
    cls: "yd-rich-input",
    attrs: {
      rows: 1,
      spellcheck: "false",
      autocomplete: "off",
      autocapitalize: "off",
      "aria-label": ariaLabel,
      "data-role": "rich-input"
    }
  });
  input.value = state.text;
  const field = h("div", { cls: "yd-rich-field" }, backdrop, input);
  const hint = h("div", { cls: "yd-editor-hint", text: DEFAULT_HINT, attrs: { "data-role": "mark-hint" } });
  const el = h("div", { cls: ["yd-rich-editor", `is-${variant}`] }, toolbar, field, hint);
  function renderBackdrop() {
    clear(backdrop);
    if (!state.text && placeholder) {
      backdrop.appendChild(h("span", { cls: "yd-rich-placeholder", text: placeholder }));
    }
    appendStyledText(backdrop, state.text, state.marks, null);
    backdrop.appendChild(document.createTextNode("​"));
  }
  function updateToolbar() {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const active = selectionStyleState(state.marks, start, end, state.text);
    for (const [style, button] of buttons) {
      const pressed = Boolean(active[style]);
      button.classList.toggle("is-active", pressed);
      button.setAttribute("aria-pressed", pressed ? "true" : "false");
    }
    if (end > start && hint.classList.contains("is-warn")) {
      hint.textContent = DEFAULT_HINT;
      hint.classList.remove("is-warn");
    }
  }
  function emitChange() {
    if (typeof onChange === "function") {
      onChange({ text: state.text, marks: cloneMarks(state.marks) });
    }
  }
  function applyStyle(style) {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    if (start === end) {
      hint.textContent = NO_SELECTION_HINT;
      hint.classList.add("is-warn");
      input.focus({ preventScroll: true });
      return;
    }
    const nextMarks = toggleMarkStyle(state.marks, start, end, style, state.text);
    state.marks = nextMarks;
    renderBackdrop();
    updateToolbar();
    input.focus({ preventScroll: true });
    input.setSelectionRange(start, end);
    emitChange();
  }
  input.addEventListener("input", () => {
    const nextText = input.value;
    if (nextText !== state.text) {
      state.marks = adjustMarksForEdit(state.marks, state.text, nextText);
      state.text = nextText;
      renderBackdrop();
    }
    updateToolbar();
    emitChange();
  });
  for (const eventName of ["select", "keyup", "mouseup", "focus", "selectionchange"]) {
    input.addEventListener(eventName, updateToolbar);
  }
  renderBackdrop();
  updateToolbar();
  return {
    el,
    input,
    getState: () => ({ text: state.text, marks: cloneMarks(state.marks) })
  };
}

// src/view.js
function editorStateFrom(rawText, rawMarks) {
  const raw = String(rawText ?? "");
  const normalized = raw.replace(/\r\n?/g, "\n");
  const safeMarks = normalizeMarks(rawMarks, raw);
  return {
    text: normalized,
    marks: normalized === raw ? safeMarks : adjustMarksForEdit(safeMarks, raw, normalized)
  };
}
function inlineInput(ariaLabel, value, options = {}) {
  const { type = "text", placeholder = "", list = "" } = options;
  const input = h("input", {
    cls: "yd-input",
    attrs: {
      type,
      placeholder: placeholder || void 0,
      list: list || void 0,
      "aria-label": ariaLabel,
      autocomplete: "off",
      spellcheck: "false"
    }
  });
  input.value = value ?? "";
  return input;
}
function editorField(label, control, options = {}) {
  const { required = false, cls = [] } = options;
  return h(
    "label",
    { cls: ["yd-editor-field", ...cls] },
    h(
      "span",
      { cls: "yd-editor-label" },
      label,
      required ? h("span", { cls: "yd-editor-required", text: " *", attrs: { "aria-hidden": "true" } }) : null
    ),
    control
  );
}
function richEditorField(label, control) {
  return h(
    "div",
    { cls: "yd-editor-field is-rich" },
    h("span", { cls: "yd-editor-label", text: label }),
    control
  );
}
var SCOPE_TITLES = {
  all: "检索全部：原典 + 注（含出处：人名、书名、作者、编者、出版社、出版时间、页码）+ 按（含日期、主题）；结果保留整张句卡",
  original: "只检索原典原文；结果中收起注与按",
  commentary: "只检索注文与出处（人名、书名、作者、编者、出版社、出版时间、页码）；结果只列命中的注",
  note: "只检索自己的按（含日期、项目主题）；结果只列命中的按"
};
function defaultState() {
  return { work: "all", chapter: "all", edition: "all", theme: "all", scope: "all", query: "" };
}
var WorkbenchView = class extends import_obsidian4.ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.state = defaultState();
    this.lastResult = null;
    this.root = null;
    this.editing = null;
    this.sourceSuggest = null;
    this.themeSuggest = null;
    this.filterPickers = [];
  }
  getViewType() {
    return VIEW_TYPE;
  }
  getDisplayText() {
    return "原典注疏工作台";
  }
  getIcon() {
    return "library-big";
  }
  async onOpen() {
    this.contentEl.addClass("yd-view");
    this.contentEl.empty();
    this.root = h("div", { cls: "yd-workbench" });
    this.headerEl = h("header", { cls: "yd-header" });
    this.topEl = h("div", { cls: "yd-top" });
    this.topInner = h("div", { cls: "yd-top-inner" });
    this.resultsEl = h("main", { cls: "yd-results", attrs: { "aria-live": "polite" } });
    this.topEl.appendChild(this.topInner);
    this.root.appendChild(this.headerEl);
    this.root.appendChild(this.topEl);
    this.root.appendChild(this.resultsEl);
    this.contentEl.appendChild(this.root);
    this.buildHeader();
    this.buildTop();
    this.root.addEventListener("click", (event) => this.handleClick(event));
    this.renderAll();
  }
  async onClose() {
    this.editing = null;
    this.destroySourceSuggest();
    this.destroyThemeSuggest();
    this.destroyFilterPickers();
    this.root = null;
    this.contentEl.removeClass("yd-view");
    this.contentEl.empty();
  }
  get data() {
    return this.plugin.data;
  }
  /* ---------------------------- 骨架 ---------------------------- */
  buildHeader() {
    clear(this.headerEl);
    this.statsEl = h("div", { cls: "yd-stats", dataset: { role: "stats" } });
    const brand = h(
      "div",
      { cls: "yd-brand" },
      h("div", { cls: "yd-mark", text: "疏", attrs: { "aria-hidden": "true" } }),
      h(
        "div",
        { cls: "yd-brand-text" },
        h("div", { cls: "yd-title-row" }, h("h1", { cls: "yd-title", text: "原典注疏" }), h("span", { cls: "yd-kicker", text: "工作台" })),
        this.statsEl
      )
    );
    const actions = h(
      "div",
      { cls: "yd-header-actions" },
      actionButton({
        iconName: "upload",
        label: "批量导入",
        action: "open-import",
        cls: "yd-header-btn",
        title: "整篇导入原文，自动分句编号；也可导入另一版本合并到已有句"
      }),
      actionButton({
        iconName: "plus",
        label: "原典",
        action: "open-add-passage",
        cls: "yd-header-btn is-primary",
        title: "添加一句原典原文"
      }),
      actionButton({
        iconName: "message-square-plus",
        label: "注",
        action: "open-add-commentary",
        cls: "yd-header-btn",
        title: "添加一条他人的注，注明人名、书名、页码"
      }),
      actionButton({
        iconName: "pen-line",
        label: "按",
        action: "open-add-note",
        cls: "yd-header-btn",
        title: "添加一条自己的按，可记日期与项目主题"
      }),
      actionButton({
        iconName: "download",
        label: "导出数据库",
        action: "open-export-db",
        cls: "yd-header-btn is-quiet",
        title: "选择范围导出数据库文件，可交给另一个工作台导入"
      }),
      actionButton({
        iconName: "database",
        label: "导入数据库",
        action: "open-import-db",
        cls: "yd-header-btn is-quiet",
        title: "导入从另一个工作台导出的数据库文件"
      })
    );
    this.headerEl.appendChild(brand);
    this.headerEl.appendChild(actions);
  }
  buildTop() {
    clear(this.topInner);
    this.searchInput = h("input", {
      cls: "yd-search-input",
      attrs: {
        type: "search",
        placeholder: "检索原典、注、按… 多个词用空格隔开",
        "aria-label": "检索关键词",
        autocomplete: "off",
        spellcheck: "false"
      }
    });
    this.searchInput.value = this.state.query;
    this.searchClearBtn = iconButton("x", "清空关键词", { action: "clear-query", cls: "yd-search-clear" });
    const searchField = h(
      "div",
      { cls: "yd-search-field" },
      icon("search", "yd-search-icon"),
      this.searchInput,
      this.searchClearBtn
    );
    this.scopeEl = h("div", { cls: "yd-scope", attrs: { role: "group", "aria-label": "检索范围" } });
    this.searchRow = h("div", { cls: "yd-search-row" }, searchField, this.scopeEl);
    this.filtersEl = h("div", { cls: "yd-filters", attrs: { role: "group", "aria-label": "筛选条件" } });
    this.summaryEl = h("div", { cls: "yd-summary", attrs: { "aria-live": "polite" } });
    this.topInner.appendChild(this.searchRow);
    this.topInner.appendChild(this.filtersEl);
    this.topInner.appendChild(this.summaryEl);
    this.searchInput.addEventListener("input", () => this.onSearchInput());
    this.searchInput.addEventListener("search", () => this.onSearchInput());
  }
  /* ---------------------------- 状态与渲染入口 ---------------------------- */
  syncState() {
    const data = this.data;
    const works = getWorks(data);
    if (this.state.work !== "all" && !works.includes(this.state.work)) {
      this.state.work = "all";
      this.state.chapter = "all";
      this.state.edition = "all";
    }
    if (this.state.work === "all") {
      this.state.chapter = "all";
      this.state.edition = "all";
    } else {
      const chapters = getChapters(data, this.state.work);
      if (this.state.chapter !== "all" && !chapters.includes(this.state.chapter)) this.state.chapter = "all";
      const editions = getEditions(data, this.state.work);
      if (this.state.edition !== "all" && !editions.some((edition) => edition.id === this.state.edition)) {
        this.state.edition = "all";
      }
    }
    if (this.state.theme !== "all" && !getThemes(data).includes(this.state.theme)) this.state.theme = "all";
    if (!SCOPES.includes(this.state.scope)) this.state.scope = "all";
  }
  /** 插件保存后由主类调用；即使视图在后台标签也保持数据同步。 */
  syncAndRender() {
    if (!this.root) return;
    this.renderAll();
  }
  renderAll() {
    if (!this.root) return;
    this.syncState();
    if (this.searchInput.value !== this.state.query) this.searchInput.value = this.state.query;
    this.renderHeaderStats();
    this.renderFilters();
    this.lastResult = searchPassages(this.data, this.state);
    this.renderScopeButtons();
    this.renderSummary();
    this.renderResults(this.lastResult);
    this.updateClearButtons();
  }
  refreshResults() {
    if (!this.root) return;
    this.lastResult = searchPassages(this.data, this.state);
    this.renderScopeButtons();
    this.renderSummary();
    this.renderResults(this.lastResult);
    this.updateClearButtons();
  }
  renderHeaderStats() {
    if (!this.statsEl) return;
    const stats = getStats(this.data);
    if (stats.passages === 0) {
      this.statsEl.textContent = "尚未录入原典 · 先添加第一句，或批量导入一整篇";
      return;
    }
    this.statsEl.textContent = `${stats.works} 部原典 · ${stats.passages} 句 · ${stats.editions} 个版本 · ${stats.commentaries} 条注 · ${stats.notes} 条按`;
  }
  /* ---------------------------- 筛选器 ---------------------------- */
  makeFilter(label, name, options, value, disabled = false) {
    const picker = createCustomSelect({
      options: options.map((option) => ({
        value: option.value,
        label: option.label,
        disabled: Boolean(option.disabled)
      })),
      value,
      ariaLabel: label,
      onChange: (next) => this.onFilterChange(name, next)
    });
    picker.el.classList.add("yd-filter-select");
    picker.el.dataset.filter = name;
    picker.disabled = Boolean(disabled);
    this.filterPickers.push(picker);
    return h(
      "label",
      { cls: ["yd-filter", disabled && "is-disabled"] },
      h("span", { cls: "yd-filter-label", text: label }),
      picker.el
    );
  }
  renderFilters() {
    if (!this.filtersEl) return;
    this.destroyFilterPickers();
    clear(this.filtersEl);
    const data = this.data;
    const state = this.state;
    const passages = data.passages;
    const works = getWorks(data);
    const workOptions = [{ value: "all", label: `全部原典（${passages.length} 句）` }];
    for (const work of works) {
      const count = passages.filter((passage) => passage.work === work).length;
      workOptions.push({ value: work, label: `${work}（${count} 句）` });
    }
    this.filtersEl.appendChild(this.makeFilter("原典", "work", workOptions, state.work, works.length === 0));
    if (state.work === "all") {
      this.filtersEl.appendChild(this.makeFilter("篇目", "chapter", [{ value: "all", label: "先选原典" }], "all", true));
      this.filtersEl.appendChild(this.makeFilter("版本", "edition", [{ value: "all", label: "先选原典" }], "all", true));
    } else {
      const inWork = passages.filter((passage) => passage.work === state.work);
      const chapters = getChapters(data, state.work);
      const chapterOptions = [{ value: "all", label: `全部篇目（${inWork.length} 句）` }];
      for (const chapter of chapters) {
        chapterOptions.push({
          value: chapter,
          label: `${chapter}（${inWork.filter((passage) => passage.chapter === chapter).length} 句）`
        });
      }
      this.filtersEl.appendChild(this.makeFilter("篇目", "chapter", chapterOptions, state.chapter));
      const editions = getEditions(data, state.work);
      const editionOptions2 = [{ value: "all", label: `全部版本（${inWork.length} 句）` }];
      for (const edition of editions) {
        const count = inWork.filter((passage) => passage.readings.some((reading) => reading.editionId === edition.id)).length;
        editionOptions2.push({ value: edition.id, label: `${edition.name}（${count} 句）` });
      }
      this.filtersEl.appendChild(this.makeFilter("版本", "edition", editionOptions2, state.edition));
    }
    const themes = getThemes(data);
    const themeOptions = [{ value: "all", label: themes.length ? `全部主题（${data.notes.length} 条按）` : "全部主题" }];
    for (const theme of themes) {
      const count = data.notes.filter((note) => note.theme === theme).length;
      themeOptions.push({ value: theme, label: `${theme}（${count} 条）` });
    }
    this.filtersEl.appendChild(this.makeFilter("主题", "theme", themeOptions, state.theme, themes.length === 0));
    const active = this.hasActiveConditions();
    const clearBtn = actionButton({
      iconName: "rotate-ccw",
      label: this.state.query || this.state.scope !== "all" ? "清除全部" : "清除筛选",
      action: "clear-filters",
      cls: "yd-btn-ghost yd-clear-btn",
      title: "清除全部筛选条件、检索范围与关键词"
    });
    clearBtn.disabled = !active;
    this.filtersEl.appendChild(clearBtn);
  }
  onFilterChange(name, value) {
    if (name === "work") {
      this.state.work = value;
      this.state.chapter = "all";
      this.state.edition = "all";
    } else if (name === "chapter") {
      this.state.chapter = value;
    } else if (name === "edition") {
      this.state.edition = value;
    } else if (name === "theme") {
      this.state.theme = value;
    }
    this.syncState();
    this.renderAll();
  }
  hasActiveConditions() {
    const state = this.state;
    return state.work !== "all" || state.chapter !== "all" || state.edition !== "all" || state.theme !== "all" || state.scope !== "all" || Boolean(state.query.trim());
  }
  updateClearButtons() {
    if (this.searchClearBtn) {
      this.searchClearBtn.classList.toggle("is-visible", Boolean(this.state.query));
    }
    const clearBtn = this.filtersEl?.querySelector('[data-action="clear-filters"]');
    if (clearBtn) {
      clearBtn.disabled = !this.hasActiveConditions();
      const label = clearBtn.querySelector(".yd-btn-label");
      if (label) label.textContent = this.state.query || this.state.scope !== "all" ? "清除全部" : "清除筛选";
    }
  }
  clearAll() {
    this.state = defaultState();
    this.searchInput.value = "";
    this.renderAll();
    this.searchInput.focus();
  }
  clearQuery() {
    this.state.query = "";
    this.searchInput.value = "";
    this.refreshResults();
    this.searchInput.focus();
  }
  onSearchInput() {
    this.state.query = this.searchInput.value;
    this.refreshResults();
  }
  setScope(scope) {
    if (!SCOPES.includes(scope)) return;
    this.state.scope = scope;
    this.refreshResults();
  }
  /* ---------------------------- 范围、统计栏 ---------------------------- */
  renderScopeButtons() {
    if (!this.scopeEl) return;
    clear(this.scopeEl);
    this.scopeEl.appendChild(h("span", { cls: "yd-scope-caption", text: "检索范围" }));
    const result = this.lastResult;
    for (const scope of SCOPES) {
      const count = result?.hasQuery ? result.scopeCounts[scope] : null;
      const active = this.state.scope === scope;
      this.scopeEl.appendChild(
        h(
          "button",
          {
            cls: ["yd-scope-btn", active && "is-active"],
            attrs: {
              type: "button",
              title: SCOPE_TITLES[scope],
              "aria-pressed": active ? "true" : "false",
              "data-action": "set-scope",
              "data-scope": scope
            }
          },
          h("span", { cls: "yd-scope-label", text: SCOPE_LABELS[scope] }),
          count !== null ? h("span", { cls: "yd-scope-count", text: String(count) }) : null
        )
      );
    }
  }
  renderSummary() {
    if (!this.summaryEl) return;
    clear(this.summaryEl);
    const result = this.lastResult;
    if (!result) return;
    const left = h("div", { cls: "yd-summary-left" });
    left.appendChild(h("span", { cls: "yd-summary-main", text: `显示 ${result.cards.length} / ${result.totalPassages} 句` }));
    if (result.hasQuery) {
      left.appendChild(h("span", { cls: "yd-summary-sep", text: "·" }));
      left.appendChild(h("span", {
        cls: "yd-summary-hits",
        text: `命中：原典 ${result.hitCounts.original} 处 · 注 ${result.hitCounts.commentary} 条 · 按 ${result.hitCounts.note} 条`
      }));
    }
    this.summaryEl.appendChild(left);
    const notes = [];
    if (this.state.scope !== "all" && !result.hasQuery) {
      notes.push(`已选范围「${SCOPE_LABELS[this.state.scope]}」，输入关键词后生效`);
    } else if (this.state.scope !== "all" && result.hasQuery) {
      notes.push(`当前只显示命中的「${SCOPE_LABELS[this.state.scope]}」`);
    }
    if (this.state.theme !== "all") notes.push(`只看主题“${this.state.theme}”的按`);
    if (this.state.edition !== "all") notes.push("原典只显示所选版本");
    if (notes.length) {
      this.summaryEl.appendChild(h("div", { cls: "yd-summary-note", text: notes.join(" · ") }));
    }
  }
  /* ---------------------------- 结果列表 ---------------------------- */
  renderResults(result = searchPassages(this.data, this.state)) {
    if (!this.resultsEl) return;
    this.destroySourceSuggest();
    this.destroyThemeSuggest();
    clear(this.resultsEl);
    const data = this.data;
    if (data.passages.length === 0) {
      this.renderEmptyOnboarding();
      return;
    }
    if (result.cards.length === 0) {
      this.renderEmptyResults(result);
      return;
    }
    const groups = /* @__PURE__ */ new Map();
    for (const card of result.cards) {
      const work = card.passage.work;
      if (!groups.has(work)) groups.set(work, []);
      groups.get(work).push(card);
    }
    for (const [work, cards] of groups) {
      const group = h("section", { cls: "yd-work-group", attrs: { "aria-label": `《${work}》` } });
      group.appendChild(
        h(
          "div",
          { cls: "yd-work-head" },
          h("h2", { cls: "yd-work-title", text: work }),
          h("span", { cls: "yd-work-count", text: `${cards.length} 句` })
        )
      );
      for (const card of cards) group.appendChild(this.buildCard(card, result));
      this.resultsEl.appendChild(group);
    }
  }
  buildCard(card, result) {
    const { passage, readings, commentaries, notes, contextReading } = card;
    const article = h("article", {
      cls: ["yd-card", card.focused && "is-focused"],
      dataset: { passageId: passage.id },
      attrs: { "aria-label": `《${passage.work}》${passage.chapter} 第 ${passage.sentenceNo} 句` }
    });
    const actions = h(
      "div",
      { cls: "yd-card-actions" },
      actionButton({
        iconName: "plus",
        label: "版本",
        action: "add-reading",
        dataset: { passageId: passage.id },
        cls: "yd-card-action",
        title: "为这一句添加另一版本的原文",
        ariaLabel: "添加版本"
      }),
      actionButton({
        iconName: "message-square-plus",
        label: "注",
        action: "add-commentary",
        dataset: { passageId: passage.id },
        cls: "yd-card-action",
        title: "为这一句添加注（人名、书名、作者、编者、出版社、出版时间、页码）",
        ariaLabel: "添加注"
      }),
      actionButton({
        iconName: "pen-line",
        label: "按",
        action: "add-note",
        dataset: { passageId: passage.id },
        cls: "yd-card-action",
        title: "为这一句添加自己的按（日期、项目主题）",
        ariaLabel: "添加按"
      }),
      iconButton("copy", "复制整个句块（含原文、注、按及出处）", {
        action: "copy-passage",
        dataset: { passageId: passage.id },
        cls: "yd-card-icon"
      }),
      iconButton("pencil", "编辑篇目与句号", {
        action: "edit-passage-meta",
        dataset: { passageId: passage.id },
        cls: "yd-card-icon"
      }),
      iconButton("trash-2", "删除整句及其注、按", {
        action: "delete-passage",
        dataset: { passageId: passage.id },
        cls: "yd-card-icon is-danger"
      })
    );
    const head = h(
      "header",
      { cls: "yd-card-head" },
      h(
        "div",
        { cls: "yd-card-id" },
        h("span", { cls: "yd-sentence-no", text: `第 ${passage.sentenceNo} 句` }),
        h("span", { cls: "yd-chapter", text: `篇目 · ${passage.chapter}` })
      ),
      actions
    );
    article.appendChild(head);
    const body = h("div", { cls: "yd-card-body" });
    if (contextReading) {
      const ctx = h("div", { cls: "yd-original-context" });
      const editionName = contextReading.edition?.name || "未知版本";
      ctx.appendChild(
        h(
          "div",
          { cls: "yd-original-context-head" },
          h("span", { cls: "yd-context-tag", text: "原句" }),
          h("span", { cls: "yd-context-edition", text: editionName })
        )
      );
      const contextText = h("p", { cls: "yd-context-text" });
      appendStyledText(contextText, contextReading.text, contextReading.marks, null);
      ctx.appendChild(contextText);
      body.appendChild(ctx);
    }
    if (readings.length > 0) {
      const wrap = h("div", { cls: "yd-readings" });
      for (const reading of readings) wrap.appendChild(this.buildReading(passage, reading, result.terms));
      body.appendChild(wrap);
    }
    if (commentaries.length > 0) body.appendChild(this.buildCommentarySection(commentaries, result.terms));
    if (notes.length > 0) body.appendChild(this.buildNoteSection(notes, result.terms));
    article.appendChild(body);
    return article;
  }
  buildReading(passage, reading, terms) {
    if (this.isEditingItem("reading", reading.id)) {
      return h(
        "div",
        { cls: "yd-reading is-editing", dataset: { readingId: reading.id } },
        this.buildReadingEditor(passage, reading)
      );
    }
    const edition = reading.edition || getEdition(this.data, reading.editionId);
    const meta = h(
      "div",
      { cls: "yd-reading-head" },
      h("span", { cls: "yd-version-tag", text: "版本" }),
      h("span", { cls: "yd-edition-name", text: edition?.name || "未知版本" }),
      edition?.citation ? h("span", { cls: "yd-edition-citation", text: edition.citation }) : null,
      h(
        "div",
        { cls: "yd-item-actions" },
        iconButton("copy", "复制此版本原典（含版本、出处与原文）", {
          action: "copy-reading",
          dataset: { passageId: passage.id, readingId: reading.id }
        }),
        iconButton("pencil", "编辑此版本原文", {
          action: "edit-reading",
          dataset: { passageId: passage.id, readingId: reading.id }
        }),
        iconButton("trash-2", "删除此版本原文", {
          action: "delete-reading",
          dataset: { passageId: passage.id, readingId: reading.id },
          cls: "is-danger"
        })
      )
    );
    const textEl = h("p", { cls: "yd-original-text" });
    appendStyledText(textEl, reading.text, reading.marks, terms);
    return h("div", { cls: "yd-reading", dataset: { readingId: reading.id } }, meta, textEl);
  }
  buildCommentarySection(commentaries, terms) {
    const section = h("section", { cls: "yd-annotations yd-commentaries", attrs: { "aria-label": "注" } });
    section.appendChild(
      h(
        "div",
        { cls: "yd-section-head" },
        h("span", { cls: "yd-section-label", text: "注" }),
        h("span", { cls: "yd-section-count", text: `${commentaries.length} 条` })
      )
    );
    for (const commentary of commentaries) {
      if (this.isEditingItem("commentary", commentary.id)) {
        section.appendChild(
          h(
            "div",
            { cls: "yd-commentary is-editing", dataset: { commentaryId: commentary.id } },
            this.buildCommentaryEditor(commentary)
          )
        );
        continue;
      }
      const authorEl = h("span", { cls: "yd-author" });
      appendHighlighted(authorEl, commentary.author, terms);
      const sourceEl = h("span", { cls: "yd-source" });
      if (commentary.book) {
        const bookEl = h("span", { cls: "yd-book" });
        bookEl.append("《");
        appendHighlighted(bookEl, commentary.book, terms);
        bookEl.append("》");
        sourceEl.appendChild(bookEl);
      } else {
        sourceEl.appendChild(h("span", { cls: "yd-missing", text: "书名待补" }));
      }
      if (commentary.bookAuthor) {
        sourceEl.appendChild(h("span", { cls: "yd-dot", text: "·" }));
        const bookAuthorEl = h("span", { cls: "yd-source-author" });
        bookAuthorEl.append("作者 ");
        appendHighlighted(bookAuthorEl, commentary.bookAuthor, terms);
        sourceEl.appendChild(bookAuthorEl);
      }
      if (commentary.editor) {
        sourceEl.appendChild(h("span", { cls: "yd-dot", text: "·" }));
        const editorEl = h("span", { cls: "yd-source-editor" });
        editorEl.append("编者 ");
        appendHighlighted(editorEl, commentary.editor, terms);
        sourceEl.appendChild(editorEl);
      }
      sourceEl.appendChild(h("span", { cls: "yd-dot", text: "·" }));
      if (commentary.publisher) {
        const publisherEl = h("span", { cls: "yd-publisher" });
        publisherEl.append("出版社 ");
        appendHighlighted(publisherEl, commentary.publisher, terms);
        sourceEl.appendChild(publisherEl);
      } else {
        sourceEl.appendChild(h("span", { cls: "yd-missing", text: "出版社待补" }));
      }
      sourceEl.appendChild(h("span", { cls: "yd-dot", text: "·" }));
      if (commentary.year) {
        const yearEl = h("span", { cls: "yd-year" });
        yearEl.append("出版时间 ");
        appendHighlighted(yearEl, commentary.year, terms);
        sourceEl.appendChild(yearEl);
      } else {
        sourceEl.appendChild(h("span", { cls: "yd-missing", text: "出版时间待补" }));
      }
      sourceEl.appendChild(h("span", { cls: "yd-dot", text: "·" }));
      if (commentary.page) {
        const pageEl = h("span", { cls: "yd-page" });
        pageEl.append("页码 ");
        appendHighlighted(pageEl, commentary.page, terms);
        sourceEl.appendChild(pageEl);
      } else {
        sourceEl.appendChild(h("span", { cls: "yd-missing", text: "页码待补" }));
      }
      const head = h(
        "div",
        { cls: "yd-commentary-head" },
        authorEl,
        sourceEl,
        h(
          "div",
          { cls: "yd-item-actions" },
          iconButton("copy", "复制这条注（含出处与注文）", { action: "copy-commentary", dataset: { commentaryId: commentary.id } }),
          iconButton("pencil", "编辑这条注", { action: "edit-commentary", dataset: { commentaryId: commentary.id } }),
          iconButton("trash-2", "删除这条注", {
            action: "delete-commentary",
            dataset: { commentaryId: commentary.id },
            cls: "is-danger"
          })
        )
      );
      const body = h("div", { cls: "yd-commentary-text" });
      appendStyledText(body, commentary.content, commentary.marks, terms);
      section.appendChild(h("div", { cls: "yd-commentary", dataset: { commentaryId: commentary.id } }, head, body));
    }
    return section;
  }
  buildNoteSection(notes, terms) {
    const section = h("section", { cls: "yd-annotations yd-own-notes", attrs: { "aria-label": "按" } });
    section.appendChild(
      h(
        "div",
        { cls: "yd-section-head" },
        h("span", { cls: "yd-section-label is-yan", text: "按" }),
        h("span", { cls: "yd-section-count", text: `${notes.length} 条` })
      )
    );
    for (const note of notes) {
      if (this.isEditingItem("note", note.id)) {
        section.appendChild(
          h(
            "div",
            { cls: "yd-note is-editing", dataset: { noteId: note.id } },
            this.buildNoteEditor(note)
          )
        );
        continue;
      }
      const dateValue = h("span", { cls: "yd-note-date" });
      appendHighlighted(dateValue, note.date, terms);
      const meta = h(
        "div",
        { cls: "yd-note-meta" },
        h("span", { cls: "yd-note-chip" }, h("span", { cls: "yd-chip-label", text: "日期" }), dateValue)
      );
      if (note.theme) {
        const themeValue = h("span", { cls: "yd-note-theme" });
        appendHighlighted(themeValue, note.theme, terms);
        meta.appendChild(
          h("span", { cls: "yd-note-chip is-theme" }, h("span", { cls: "yd-chip-label", text: "主题" }), themeValue)
        );
      } else {
        meta.appendChild(
          h("span", { cls: "yd-note-chip is-theme" }, h("span", { cls: "yd-chip-label", text: "主题" }), h("span", { cls: "yd-missing", text: "未填" }))
        );
      }
      const head = h(
        "div",
        { cls: "yd-note-head" },
        meta,
        h(
          "div",
          { cls: "yd-item-actions" },
          iconButton("copy", "复制这条按（含日期、主题与按文）", { action: "copy-note", dataset: { noteId: note.id } }),
          iconButton("pencil", "编辑这条按", { action: "edit-note", dataset: { noteId: note.id } }),
          iconButton("trash-2", "删除这条按", {
            action: "delete-note",
            dataset: { noteId: note.id },
            cls: "is-danger"
          })
        )
      );
      const body = h("div", { cls: "yd-note-text" });
      appendStyledText(body, note.content, note.marks, terms);
      section.appendChild(h("div", { cls: "yd-note", dataset: { noteId: note.id } }, head, body));
    }
    return section;
  }
  /* ---------------------------- 原地编辑 ---------------------------- */
  isEditingItem(kind, itemId) {
    return Boolean(this.editing && this.editing.kind === kind && this.editing.itemId === itemId);
  }
  bindDraftField(control, key) {
    control.addEventListener("input", () => {
      if (!this.editing) return;
      this.editing.draft[key] = control.value;
      this.setEditingError("");
    });
    return control;
  }
  updateDraft(patch) {
    if (!this.editing) return;
    Object.assign(this.editing.draft, patch);
    if (this.editing.error) this.setEditingError("");
  }
  destroySourceSuggest() {
    if (this.sourceSuggest) {
      this.sourceSuggest.destroy();
      this.sourceSuggest = null;
    }
  }
  destroyThemeSuggest() {
    if (this.themeSuggest) {
      this.themeSuggest.destroy();
      this.themeSuggest = null;
    }
  }
  destroyFilterPickers() {
    for (const picker of this.filterPickers.splice(0)) {
      try {
        picker?.destroy?.();
      } catch {
      }
    }
  }
  buildEditorActions() {
    const cancel = h("button", {
      cls: "yd-btn yd-inline-btn is-secondary",
      text: "取消",
      attrs: { type: "button", "data-action": "cancel-edit", title: "放弃修改（Esc）" }
    });
    const save = h("button", {
      cls: "yd-btn yd-inline-btn is-primary",
      text: "保存修改",
      attrs: { type: "button", "data-action": "save-edit", "data-role": "save-edit", title: "保存修改（Ctrl+Enter）" }
    });
    cancel.addEventListener("click", () => this.cancelEdit());
    save.addEventListener("click", () => {
      void this.saveEdit();
    });
    return h("div", { cls: "yd-editor-actions" }, cancel, save);
  }
  wrapInlineEditor({ kind, id, extraCls = [], kicker, topNote = "", fields = [] }) {
    const editing = this.editing;
    const errorEl = h("div", {
      cls: ["yd-form-error", "yd-inline-error", editing?.error && "is-visible"],
      text: editing?.error || "",
      attrs: { role: "alert", "data-role": "edit-error" }
    });
    const el = h(
      "div",
      { cls: ["yd-inline-editor", ...extraCls], dataset: { editor: kind, itemId: id } },
      h(
        "div",
        { cls: "yd-editor-top" },
        h("span", { cls: "yd-editor-kicker", text: kicker }),
        topNote ? h("span", { cls: "yd-editor-topnote", text: topNote }) : null
      ),
      ...fields,
      errorEl,
      this.buildEditorActions()
    );
    el.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.cancelEdit();
      } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void this.saveEdit();
      }
    });
    return el;
  }
  buildReadingEditor(passage, reading) {
    const draft = this.editing.draft;
    const nameInput = this.bindDraftField(
      inlineInput("版本名称", draft.editionName, { placeholder: "如：王弼本、帛书本" }),
      "editionName"
    );
    const citationInput = this.bindDraftField(
      inlineInput("版本出处", draft.editionCitation, { placeholder: "如：中华书局，2011（可留空）" }),
      "editionCitation"
    );
    const rich = createRichEditor({
      text: draft.text,
      marks: draft.marks,
      variant: "original",
      ariaLabel: "原典原文",
      placeholder: "输入这一版本的原典原文…",
      onChange: ({ text: text2, marks }) => this.updateDraft({ text: text2, marks })
    });
    return this.wrapInlineEditor({
      kind: "reading",
      id: reading.id,
      extraCls: ["is-reading"],
      kicker: "编辑原典",
      topNote: `版本属于《${passage.work}》：名称与出处的改动会同步到使用该版本的所有句子`,
      fields: [
        h(
          "div",
          { cls: "yd-editor-grid is-two" },
          editorField("版本名称", nameInput, { required: true }),
          editorField("版本出处", citationInput)
        ),
        richEditorField("原文", rich.el)
      ]
    });
  }
  buildCommentaryEditor(commentary) {
    const draft = this.editing.draft;
    const authorInput = this.bindDraftField(inlineInput("注者人名", draft.author, { placeholder: "如：王弼、朱熹" }), "author");
    const bookInput = this.bindDraftField(inlineInput("书名", draft.book, { placeholder: "如：老子道德经注" }), "book");
    const bookAuthorInput = this.bindDraftField(inlineInput("作者", draft.bookAuthor, { placeholder: "如：老子、庄子" }), "bookAuthor");
    const editorInput = this.bindDraftField(inlineInput("编者", draft.editor, { placeholder: "如：楼宇烈、陈鼓应" }), "editor");
    const publisherInput = this.bindDraftField(inlineInput("出版社", draft.publisher, { placeholder: "如：中华书局" }), "publisher");
    const yearInput = this.bindDraftField(inlineInput("出版时间（年）", draft.year, { placeholder: "如：2011" }), "year");
    const pageInput = this.bindDraftField(inlineInput("页码", draft.page, { placeholder: "如：12 或 12–13" }), "page");
    this.destroySourceSuggest();
    this.sourceSuggest = attachSourceSuggestions({
      inputs: {
        author: authorInput,
        book: bookInput,
        bookAuthor: bookAuthorInput,
        editor: editorInput,
        publisher: publisherInput,
        year: yearInput
      },
      getCommentaries: () => this.data.commentaries
    });
    const rich = createRichEditor({
      text: draft.text,
      marks: draft.marks,
      variant: "commentary",
      ariaLabel: "注文",
      placeholder: "录入注文原文…",
      onChange: ({ text: text2, marks }) => this.updateDraft({ text: text2, marks })
    });
    return this.wrapInlineEditor({
      kind: "commentary",
      id: commentary.id,
      extraCls: ["is-commentary"],
      kicker: "编辑注",
      fields: [
        h(
          "div",
          { cls: "yd-editor-grid is-three" },
          editorField("注者（人名）", authorInput, { required: true }),
          editorField("书名", bookInput),
          editorField("出版社", publisherInput)
        ),
        h(
          "div",
          { cls: "yd-editor-grid is-two" },
          editorField("作者", bookAuthorInput),
          editorField("编者", editorInput)
        ),
        h(
          "div",
          { cls: "yd-editor-grid is-two" },
          editorField("出版时间（年）", yearInput),
          editorField("页码", pageInput)
        ),
        richEditorField("注文", rich.el)
      ]
    });
  }
  buildNoteEditor(note) {
    const draft = this.editing.draft;
    const dateInput = this.bindDraftField(inlineInput("日期", draft.date, { type: "date" }), "date");
    const themeInput = this.bindDraftField(
      inlineInput("项目主题", draft.theme, { placeholder: "如：性自命出、心性论" }),
      "theme"
    );
    this.destroyThemeSuggest();
    this.themeSuggest = attachValueSuggestions({
      input: themeInput,
      getItems: () => getThemes(this.data).map((theme) => ({ value: theme, meta: "已有主题" })),
      ariaLabel: "已有主题"
    });
    const rich = createRichEditor({
      text: draft.text,
      marks: draft.marks,
      variant: "note",
      ariaLabel: "按文",
      placeholder: "写下自己的理解、疑问、联想或待查线索…",
      onChange: ({ text: text2, marks }) => this.updateDraft({ text: text2, marks })
    });
    return this.wrapInlineEditor({
      kind: "note",
      id: note.id,
      extraCls: ["is-note"],
      kicker: "编辑按",
      fields: [
        richEditorField("按文", rich.el),
        h(
          "div",
          { cls: "yd-editor-grid is-two" },
          editorField("日期", dateInput, { required: true }),
          editorField("项目主题", themeInput)
        )
      ]
    });
  }
  startEdit(kind, passageId, itemId) {
    const data = this.data;
    if (this.editing) {
      if (this.editing.kind === kind && this.editing.itemId === itemId) {
        this.focusActiveEditor();
        return;
      }
      if (this.isEditDirty()) {
        new import_obsidian4.Notice("请先保存或取消当前正在编辑的内容");
        this.focusActiveEditor();
        return;
      }
      this.editing = null;
    }
    let draft;
    let resolvedPassageId = passageId;
    if (kind === "reading") {
      const passage = getPassage(data, passageId);
      const reading = passage?.readings.find((item) => item.id === itemId);
      if (!passage || !reading) return;
      const edition = getEdition(data, reading.editionId);
      draft = {
        ...editorStateFrom(reading.text, reading.marks),
        editionName: edition?.name || "",
        editionCitation: edition?.citation || ""
      };
    } else if (kind === "commentary") {
      const commentary = data.commentaries.find((item) => item.id === itemId);
      if (!commentary) return;
      resolvedPassageId = commentary.passageId;
      draft = {
        ...editorStateFrom(commentary.content, commentary.marks),
        author: commentary.author || "",
        book: commentary.book || "",
        bookAuthor: commentary.bookAuthor || "",
        editor: commentary.editor || "",
        publisher: commentary.publisher || "",
        year: commentary.year || "",
        page: commentary.page || ""
      };
    } else if (kind === "note") {
      const note = data.notes.find((item) => item.id === itemId);
      if (!note) return;
      resolvedPassageId = note.passageId;
      draft = {
        ...editorStateFrom(note.content, note.marks),
        date: note.date || "",
        theme: note.theme || ""
      };
    } else {
      return;
    }
    this.editing = {
      kind,
      passageId: resolvedPassageId,
      itemId,
      draft,
      original: JSON.stringify(draft),
      error: "",
      submitting: false
    };
    this.refreshResults();
    this.focusActiveEditor();
  }
  isEditDirty() {
    if (!this.editing) return false;
    return JSON.stringify(this.editing.draft) !== this.editing.original;
  }
  focusActiveEditor() {
    if (!this.editing || !this.resultsEl) return;
    const wrapper = this.resultsEl.querySelector(".yd-inline-editor");
    if (!wrapper) return;
    const input = wrapper.querySelector(".yd-rich-input");
    if (input) {
      try {
        input.focus({ preventScroll: true });
      } catch {
        input.focus();
      }
      const end = input.value.length;
      try {
        input.setSelectionRange(end, end);
      } catch {
      }
    }
    if (typeof wrapper.scrollIntoView === "function") wrapper.scrollIntoView({ block: "nearest" });
    this.keepEditorBelowStickyBar(wrapper);
  }
  /** 搜索与筛选栏是吸顶的：编辑器滚到可见位置后，若顶部被吸顶栏盖住，就再往下让出这段高度。 */
  keepEditorBelowStickyBar(wrapper) {
    const topBar = this.topEl;
    if (!wrapper || !topBar) return;
    const overlap = topBar.getBoundingClientRect().bottom + 10 - wrapper.getBoundingClientRect().top;
    if (overlap <= 0) return;
    let scroller = wrapper.parentElement;
    while (scroller && scroller !== document.body) {
      const style = window.getComputedStyle(scroller);
      if (/(auto|scroll)/.test(style.overflowY) && scroller.scrollHeight > scroller.clientHeight + 1) break;
      scroller = scroller.parentElement;
    }
    if (scroller && scroller !== document.body) {
      scroller.scrollTop = Math.max(0, scroller.scrollTop - overlap);
    } else if (typeof window.scrollBy === "function") {
      window.scrollBy(0, -overlap);
    }
  }
  setEditingError(message) {
    if (this.editing) this.editing.error = message || "";
    const el = this.resultsEl?.querySelector(".yd-inline-editor .yd-inline-error");
    if (el) {
      el.textContent = message || "";
      el.classList.toggle("is-visible", Boolean(message));
    }
  }
  setEditorBusy(busy) {
    const wrapper = this.resultsEl?.querySelector(".yd-inline-editor");
    if (!wrapper) return;
    wrapper.classList.toggle("is-submitting", Boolean(busy));
    wrapper.querySelectorAll("input, textarea, button").forEach((el) => {
      el.disabled = Boolean(busy);
    });
  }
  cancelEdit() {
    if (!this.editing || this.editing.submitting) return;
    this.editing = null;
    this.refreshResults();
  }
  async saveEdit() {
    const editing = this.editing;
    if (!editing || editing.submitting) return;
    const { draft } = editing;
    editing.submitting = true;
    this.setEditorBusy(true);
    let mutator;
    let payload;
    let successMessage;
    if (editing.kind === "reading") {
      mutator = (data) => updateReading(data, {
        passageId: editing.passageId,
        readingId: editing.itemId,
        text: draft.text,
        marks: draft.marks,
        editionName: draft.editionName,
        editionCitation: draft.editionCitation
      });
      payload = { type: "reading", passageId: editing.passageId };
      successMessage = "原文与版本信息已更新";
    } else if (editing.kind === "commentary") {
      mutator = (data) => updateCommentary(data, {
        id: editing.itemId,
        author: draft.author,
        book: draft.book,
        bookAuthor: draft.bookAuthor,
        editor: draft.editor,
        publisher: draft.publisher,
        year: draft.year,
        page: draft.page,
        content: draft.text,
        marks: draft.marks
      });
      payload = { type: "commentary", passageId: editing.passageId, commentaryId: editing.itemId };
      successMessage = "注已更新";
    } else if (editing.kind === "note") {
      mutator = (data) => updateNote(data, {
        id: editing.itemId,
        content: draft.text,
        marks: draft.marks,
        date: draft.date,
        theme: draft.theme
      });
      payload = { type: "note", passageId: editing.passageId, noteId: editing.itemId, theme: trimStr(draft.theme) };
      successMessage = "按已更新";
    } else {
      editing.submitting = false;
      this.setEditorBusy(false);
      return;
    }
    this.editing = null;
    try {
      await this.plugin.commit(mutator);
      new import_obsidian4.Notice(successMessage);
      this.afterSaved(payload);
    } catch (error) {
      this.editing = editing;
      editing.submitting = false;
      this.refreshResults();
      this.setEditingError(error?.message || String(error));
      this.focusActiveEditor();
    }
  }
  renderEmptyOnboarding() {
    const actions = h(
      "div",
      { cls: "yd-empty-actions" },
      actionButton({ iconName: "upload", label: "批量导入原典", action: "open-import", cls: "yd-btn-primary" }),
      actionButton({ iconName: "plus", label: "添加第一句", action: "open-add-passage", cls: "yd-btn-secondary" })
    );
    this.resultsEl.appendChild(
      h(
        "div",
        { cls: "yd-empty" },
        icon("library-big", "yd-empty-icon"),
        h("h2", { cls: "yd-empty-title", text: "从第一条原典开始" }),
        h("p", {
          cls: "yd-empty-text",
          text: "添加一句原典，或把一篇原文整篇粘贴进来。工作台会自动编句号，之后可以逐句补充不同版本、他人的注，以及自己的按。"
        }),
        actions
      )
    );
  }
  renderEmptyResults(result) {
    const query = this.state.query.trim();
    let title = "没有符合条件的句目";
    let message = "当前筛选条件下没有内容，可以放宽原典、篇目、版本或主题条件。";
    if (result.hasQuery) {
      title = `没有找到“${query}”`;
      if (this.state.scope !== "all") {
        message = `在检索范围「${SCOPE_LABELS[this.state.scope]}」内没有命中。`;
        const alternatives = SCOPES.filter((scope) => scope !== this.state.scope && result.scopeCounts[scope] > 0);
        if (alternatives.length > 0) {
          message += `其他范围仍有命中（按句计）：${alternatives.map((scope) => `${SCOPE_LABELS[scope]} ${result.scopeCounts[scope]} 句`).join("、")}。可以切换上方检索范围。`;
        } else {
          message += "其他范围也没有命中，可以换一个关键词。";
        }
      } else {
        message = "原典、注、按里都没有命中。可以换一个关键词或减少关键词，也可以清除筛选查看全部。";
      }
    }
    this.resultsEl.appendChild(
      h(
        "div",
        { cls: "yd-empty" },
        icon("search", "yd-empty-icon"),
        h("h2", { cls: "yd-empty-title", text: title }),
        h("p", { cls: "yd-empty-text", text: message }),
        h(
          "div",
          { cls: "yd-empty-actions" },
          actionButton({ iconName: "rotate-ccw", label: "清除检索与筛选", action: "clear-filters", cls: "yd-btn-secondary" })
        )
      )
    );
  }
  /* ---------------------------- 定位与外部保存后的处理 ---------------------------- */
  resetToWork(work) {
    this.state = { ...defaultState(), work: work || "all" };
    if (this.searchInput) this.searchInput.value = "";
    this.renderAll();
  }
  scheduleFocus(passageId) {
    if (!passageId) return;
    window.setTimeout(() => this.focusPassage(passageId), 80);
  }
  focusPassage(passageId) {
    if (!this.root || !passageId) return;
    const cards = [...this.resultsEl.querySelectorAll("[data-passage-id]")];
    const card = cards.find((el) => el.dataset.passageId === passageId);
    if (!card) return;
    card.classList.add("is-just-added");
    card.scrollIntoView({ block: "center", behavior: "smooth" });
    window.setTimeout(() => card.classList.remove("is-just-added"), 2200);
  }
  afterSaved(payload) {
    if (!payload) return;
    if (payload.type === "database") {
      this.resetToWork("all");
      this.scheduleFocus(payload.summary?.firstAddedPassageId);
      return;
    }
    if (payload.type === "passage" || payload.type === "import") {
      this.resetToWork(payload.work);
      this.scheduleFocus(payload.passageId || payload.firstPassageId);
      return;
    }
    let changed = false;
    if (payload.type === "reading" && this.state.edition !== "all") {
      this.state.edition = "all";
      changed = true;
    }
    if (payload.type === "note" && this.state.theme !== "all" && payload.theme !== this.state.theme) {
      this.state.theme = "all";
      changed = true;
    }
    if (payload.type === "meta" && this.state.chapter !== "all") {
      this.state.chapter = "all";
      changed = true;
    }
    if (changed) this.renderAll();
    this.scheduleFocus(payload.passageId);
  }
  /* ---------------------------- 弹窗入口 ---------------------------- */
  defaultThemeHint() {
    return this.state.theme !== "all" ? this.state.theme : "";
  }
  openAddPassage() {
    new AddPassageModal(this.app, this.plugin, {
      initialWork: this.state.work !== "all" ? this.state.work : "",
      initialChapter: this.state.chapter !== "all" ? this.state.chapter : "",
      initialEditionId: this.state.edition !== "all" ? this.state.edition : "",
      onSaved: (payload) => this.afterSaved(payload)
    }).open();
  }
  openImport() {
    new BatchImportModal(this.app, this.plugin, {
      initialWork: this.state.work !== "all" ? this.state.work : "",
      initialChapter: this.state.chapter !== "all" ? this.state.chapter : "",
      initialEditionId: this.state.edition !== "all" ? this.state.edition : "",
      onSaved: (payload) => this.afterSaved(payload)
    }).open();
  }
  openExportDatabase() {
    if (this.data.passages.length === 0) {
      new import_obsidian4.Notice("当前工作台还没有可导出的内容");
      return;
    }
    new ExportDatabaseModal(this.app, this.plugin, {
      initialWork: this.state.work !== "all" ? this.state.work : "",
      initialChapter: this.state.chapter !== "all" ? this.state.chapter : ""
    }).open();
  }
  openImportDatabase() {
    new ImportDatabaseModal(this.app, this.plugin, {
      onSaved: (payload) => this.afterSaved(payload)
    }).open();
  }
  openAddCommentary(passageId = "") {
    if (this.data.passages.length === 0) {
      new import_obsidian4.Notice("还没有原典，请先添加原句或批量导入");
      return;
    }
    new AddCommentaryModal(this.app, this.plugin, {
      passageId: passageId || "",
      workHint: this.state.work,
      onSaved: (payload) => this.afterSaved(payload)
    }).open();
  }
  openAddNote(passageId = "") {
    if (this.data.passages.length === 0) {
      new import_obsidian4.Notice("还没有原典，请先添加原句或批量导入");
      return;
    }
    new AddNoteModal(this.app, this.plugin, {
      passageId: passageId || "",
      workHint: this.state.work,
      themeHint: this.defaultThemeHint(),
      onSaved: (payload) => this.afterSaved(payload)
    }).open();
  }
  openAddReading(passageId) {
    if (!getPassage(this.data, passageId)) return;
    new AddReadingModal(this.app, this.plugin, {
      passageId,
      onSaved: (payload) => this.afterSaved(payload)
    }).open();
  }
  openEditPassageMeta(passageId) {
    new EditPassageMetaModal(this.app, this.plugin, {
      passageId,
      onSaved: (payload) => this.afterSaved(payload)
    }).open();
  }
  /* ---------------------------- 删除确认 ---------------------------- */
  async confirmDeleteReading(passageId, readingId) {
    const passage = getPassage(this.data, passageId);
    const reading = passage?.readings.find((item) => item.id === readingId);
    if (!passage || !reading) return;
    if (passage.readings.length <= 1) {
      new import_obsidian4.Notice("每一句至少保留一个原典版本；如需整体移除，请点句卡右上角的“删除整句”");
      return;
    }
    const edition = getEdition(this.data, reading.editionId);
    const ok = await confirmAction(this.app, {
      title: "删除这一版本的原文？",
      message: `将删除《${passage.work}》· ${passage.chapter} · 第 ${passage.sentenceNo} 句的“${edition?.name || "未知版本"}”原文。该句的其他版本、注、按不受影响。`,
      detail: excerpt(reading.text, 80),
      confirmLabel: "删除版本"
    });
    if (!ok) return;
    try {
      await this.plugin.commit((data) => deleteReading(data, { passageId, readingId }));
      new import_obsidian4.Notice("已删除该版本原文");
    } catch (error) {
      new import_obsidian4.Notice(error?.message || String(error));
    }
  }
  async confirmDeletePassage(passageId) {
    const passage = getPassage(this.data, passageId);
    if (!passage) return;
    const commentaryCount = this.data.commentaries.filter((item) => item.passageId === passageId).length;
    const noteCount = this.data.notes.filter((item) => item.passageId === passageId).length;
    const related = [];
    if (commentaryCount) related.push(`${commentaryCount} 条注`);
    if (noteCount) related.push(`${noteCount} 条按`);
    const ok = await confirmAction(this.app, {
      title: "删除整句？",
      message: `将删除《${passage.work}》· ${passage.chapter} · 第 ${passage.sentenceNo} 句的全部 ${passage.readings.length} 个版本${related.length ? `，以及其下 ${related.join("、")}` : ""}。`,
      detail: excerpt(passage.readings[0]?.text || "", 80),
      confirmLabel: "删除整句"
    });
    if (!ok) return;
    try {
      const result = await this.plugin.commit((data) => deletePassage(data, { passageId }));
      new import_obsidian4.Notice(`已删除第 ${result.removed.sentenceNo} 句${related.length ? `及 ${related.join("、")}` : ""}`);
    } catch (error) {
      new import_obsidian4.Notice(error?.message || String(error));
    }
  }
  async confirmDeleteCommentary(commentaryId) {
    const commentary = this.data.commentaries.find((item) => item.id === commentaryId);
    if (!commentary) return;
    const ok = await confirmAction(this.app, {
      title: "删除这条注？",
      message: `将删除 ${commentary.author} 的注及出处信息（书名、作者、编者、出版社、出版时间、页码）。`,
      detail: excerpt(commentary.content, 90),
      confirmLabel: "删除注"
    });
    if (!ok) return;
    try {
      await this.plugin.commit((data) => deleteCommentary(data, { id: commentaryId }));
      new import_obsidian4.Notice("已删除该条注");
    } catch (error) {
      new import_obsidian4.Notice(error?.message || String(error));
    }
  }
  async confirmDeleteNote(noteId) {
    const note = this.data.notes.find((item) => item.id === noteId);
    if (!note) return;
    const ok = await confirmAction(this.app, {
      title: "删除这条按？",
      message: `将删除 ${note.date}${note.theme ? ` · ${note.theme}` : ""} 的这条按。`,
      detail: excerpt(note.content, 90),
      confirmLabel: "删除按"
    });
    if (!ok) return;
    try {
      await this.plugin.commit((data) => deleteNote(data, { id: noteId }));
      new import_obsidian4.Notice("已删除该条按");
    } catch (error) {
      new import_obsidian4.Notice(error?.message || String(error));
    }
  }
  /* ---------------------------- 复制 ---------------------------- */
  async copyWithFeedback(getText, successMessage) {
    try {
      const text2 = getText();
      if (!text2) throw new Error("没有可复制的内容");
      const copied = await copyTextToClipboard(text2);
      if (!copied) throw new Error("无法写入剪贴板，请检查系统剪贴板权限");
      new import_obsidian4.Notice(successMessage);
    } catch (error) {
      new import_obsidian4.Notice(`复制失败：${error?.message || String(error)}`);
    }
  }
  async copyPassage(passageId) {
    await this.copyWithFeedback(() => {
      const card = this.lastResult?.cards?.find((item) => item.passage.id === passageId);
      if (!card) throw new Error("找不到要复制的句块");
      return formatCardCopy(card);
    }, "已复制整个句块");
  }
  async copyReading(passageId, readingId) {
    await this.copyWithFeedback(() => {
      const passage = getPassage(this.data, passageId);
      const reading = passage?.readings.find((item) => item.id === readingId);
      if (!reading) throw new Error("找不到要复制的原文");
      return formatReadingCopy({ ...reading, edition: getEdition(this.data, reading.editionId) });
    }, "已复制原典（含版本与出处）");
  }
  async copyCommentary(commentaryId) {
    await this.copyWithFeedback(() => {
      const commentary = this.data.commentaries.find((item) => item.id === commentaryId);
      if (!commentary) throw new Error("找不到要复制的注");
      return formatCommentaryCopy(commentary);
    }, "已复制注（含出处）");
  }
  async copyNote(noteId) {
    await this.copyWithFeedback(() => {
      const note = this.data.notes.find((item) => item.id === noteId);
      if (!note) throw new Error("找不到要复制的按");
      return formatNoteCopy(note);
    }, "已复制按（含日期与主题）");
  }
  /* ---------------------------- 事件分发 ---------------------------- */
  handleClick(event) {
    const target = event.target instanceof Element ? event.target.closest("[data-action]") : null;
    if (!target || !this.root || !this.root.contains(target)) return;
    if (target.disabled) return;
    const { action, ...dataset } = target.dataset;
    switch (action) {
      case "open-add-passage":
        this.openAddPassage();
        break;
      case "open-import":
        this.openImport();
        break;
      case "open-add-commentary":
        this.openAddCommentary();
        break;
      case "open-add-note":
        this.openAddNote();
        break;
      case "open-export-db":
        this.openExportDatabase();
        break;
      case "open-import-db":
        this.openImportDatabase();
        break;
      case "set-scope":
        this.setScope(dataset.scope);
        break;
      case "clear-query":
        this.clearQuery();
        break;
      case "clear-filters":
        this.clearAll();
        break;
      case "add-reading":
        this.openAddReading(dataset.passageId);
        break;
      case "edit-reading":
        this.startEdit("reading", dataset.passageId, dataset.readingId);
        break;
      case "delete-reading":
        this.confirmDeleteReading(dataset.passageId, dataset.readingId);
        break;
      case "edit-passage-meta":
        this.openEditPassageMeta(dataset.passageId);
        break;
      case "delete-passage":
        this.confirmDeletePassage(dataset.passageId);
        break;
      case "add-commentary":
        this.openAddCommentary(dataset.passageId);
        break;
      case "edit-commentary":
        {
          const commentary = this.data.commentaries.find((item) => item.id === dataset.commentaryId);
          if (commentary) this.startEdit("commentary", commentary.passageId, commentary.id);
        }
        break;
      case "delete-commentary":
        this.confirmDeleteCommentary(dataset.commentaryId);
        break;
      case "add-note":
        this.openAddNote(dataset.passageId);
        break;
      case "edit-note":
        {
          const note = this.data.notes.find((item) => item.id === dataset.noteId);
          if (note) this.startEdit("note", note.passageId, note.id);
        }
        break;
      case "delete-note":
        this.confirmDeleteNote(dataset.noteId);
        break;
      case "copy-passage":
        void this.copyPassage(dataset.passageId);
        break;
      case "copy-reading":
        void this.copyReading(dataset.passageId, dataset.readingId);
        break;
      case "copy-commentary":
        void this.copyCommentary(dataset.commentaryId);
        break;
      case "copy-note":
        void this.copyNote(dataset.noteId);
        break;
      default:
        break;
    }
  }
};

// src/main.js
var YuandianWorkbenchPlugin = class extends import_obsidian5.Plugin {
  async onload() {
    const raw = await this.loadData();
    this.data = normalizeData(raw || createEmptyData());
    if (!raw) await this.saveData(this.data);
    this.registerView(VIEW_TYPE, (leaf) => new WorkbenchView(leaf, this));
    this.addRibbonIcon("library-big", "打开原典注疏工作台", () => {
      this.activateView();
    });
    this.addCommand({
      id: "open-workbench",
      name: "打开原典注疏工作台",
      callback: () => this.activateView()
    });
    this.addCommand({
      id: "add-passage",
      name: "添加原典句",
      callback: () => this.runAction((view) => view.openAddPassage())
    });
    this.addCommand({
      id: "batch-import",
      name: "批量导入原典",
      callback: () => this.runAction((view) => view.openImport())
    });
    this.addCommand({
      id: "add-commentary",
      name: "添加注",
      callback: () => this.runAction((view) => view.openAddCommentary())
    });
    this.addCommand({
      id: "add-note",
      name: "添加自己的按",
      callback: () => this.runAction((view) => view.openAddNote())
    });
    this.addCommand({
      id: "export-database",
      name: "导出数据库",
      callback: () => this.runAction((view) => view.openExportDatabase())
    });
    this.addCommand({
      id: "import-database",
      name: "导入数据库",
      callback: () => this.runAction((view) => view.openImportDatabase())
    });
    this.app.workspace.onLayoutReady(async () => {
      const existing = this.getView();
      if (existing) {
        existing.syncAndRender();
        return;
      }
      if (this.data.settings.autoOpen !== false) {
        this.data.settings.autoOpen = false;
        try {
          await this.saveData(this.data);
        } catch (error) {
          console.error("[原典注疏] 保存 autoOpen 设置失败", error);
        }
        await this.activateView();
      }
    });
  }
  onunload() {
  }
  getView() {
    const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) return null;
    const view = leaf.view;
    return view && typeof view.syncAndRender === "function" ? view : null;
  }
  async activateView() {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = this.app.workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    await this.app.workspace.revealLeaf(leaf);
    const view = leaf.view;
    if (view && typeof view.syncAndRender === "function") view.syncAndRender();
    return leaf;
  }
  async runAction(fn) {
    let view = this.getView();
    if (!view) {
      await this.activateView();
      view = this.getView();
    }
    if (view) await fn(view);
  }
  /**
   * 把导出文件写进当前仓库的“原典注疏导出”目录，返回创建的 TFile。
   * 用 vault.create 而不是 adapter.write，Obsidian 文件列表和链接索引会立即看到新文件。
   */
  async writeDatabaseExport(payload, now = /* @__PURE__ */ new Date()) {
    const vault = this.app.vault;
    const existingFolder = vault.getAbstractFileByPath(EXPORT_FOLDER);
    if (!existingFolder) {
      try {
        await vault.createFolder(EXPORT_FOLDER);
      } catch (error) {
        if (!vault.getAbstractFileByPath(EXPORT_FOLDER)) throw error;
      }
    }
    const base = exportFileBaseName(payload, now);
    let filePath = `${EXPORT_FOLDER}/${base}.json`;
    let suffix = 2;
    while (await vault.adapter.exists(filePath)) {
      filePath = `${EXPORT_FOLDER}/${base}-${suffix}.json`;
      suffix += 1;
    }
    return await vault.create(filePath, `${JSON.stringify(payload, null, 2)}
`);
  }
  /**
   * 所有写操作都经这里：先快照，再改内存，再保存到 data.json；失败时回滚内存并通知所有打开的视图。
   * 弹窗的 trySubmit 会接住抛出的错误，显示在表单内。
   */
  async commit(mutator) {
    const snapshot = JSON.parse(JSON.stringify(this.data));
    try {
      const result = mutator(this.data);
      await this.saveData(this.data);
      this.refreshViews();
      return result;
    } catch (error) {
      this.data = normalizeData(snapshot);
      this.refreshViews();
      throw error;
    }
  }
  refreshViews() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      const view = leaf.view;
      if (view && typeof view.syncAndRender === "function") view.syncAndRender();
    }
  }
};
