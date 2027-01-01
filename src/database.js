// 原典注疏工作台 · 数据库导出/导入（纯函数，不依赖 Obsidian）

import {
  cleanupUnusedEditions,
  getPassagesSorted,
  getStats,
  isoNow,
  normalizeData,
  trimStr,
  uid,
} from './model.js';
import { cloneMarks, marksKey } from './marks.js';

export const DATABASE_EXPORT_FORMAT = 'yuandian-workbench-database';
export const DATABASE_FORMAT_VERSION = 1;
export const EXPORT_FOLDER = '原典注疏导出';
export const SECONDARY_MODES = ['all', 'commentary', 'note', 'none'];
export const SECONDARY_LABELS = {
  all: '全部导出（原典 + 注 + 按）',
  commentary: '只导出注（原典 + 注，不含按）',
  note: '只导出按（原典 + 按，不含注）',
  none: '都不导出（仅原典版本，不含注和按）',
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function passageKey(passage) {
  return `${passage.work}\u0000${passage.chapter}\u0000${passage.sentenceNo}`;
}

function editionKey(edition) {
  return `${edition.work}\u0000${edition.name}`;
}

export function summarizeData(data) {
  const stats = getStats(data);
  return {
    works: stats.works,
    passages: stats.passages,
    editions: stats.editions,
    readings: data.passages.reduce((total, passage) => total + passage.readings.length, 0),
    commentaries: data.commentaries.length,
    notes: data.notes.length,
  };
}

/** 把一组句号压缩显示，如 [1,2,3] → “第 1–3 句”，[1,2,4] → “第 1、2、4 句”。 */
export function formatSentenceNumbers(numbers) {
  const nums = [...new Set(numbers.map(Number).filter(Number.isInteger))].sort((a, b) => a - b);
  if (nums.length === 0) return '';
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
  return `第 ${parts.join('、')} 句`;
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
  return `第${parts.join('、')}句`;
}

function groupPassagesByChapter(passages, withSentences = false) {
  const groups = [];
  const byKey = new Map();
  for (const passage of passages) {
    const key = `${passage.work}\u0000${passage.chapter}`;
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

export function describeDataGroups(data) {
  return groupPassagesByChapter(getPassagesSorted(data))
    .map((group) => `《${group.work}》· ${group.chapter}（${group.count} 句）`);
}

export function sanitizeFileComponent(value, maxLength = 44) {
  const cleaned = String(value ?? '')
    .replace(/[\\/:*?"<>|\r\n\t]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  const safe = cleaned || '未命名';
  return [...safe].slice(0, maxLength).join('');
}

export function compactTimestamp(now = new Date()) {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${yyyy}${mm}${dd}-${hh}${mi}${ss}`;
}

/**
 * 按范围从当前工作台数据生成导出文件内容。
 * 可选范围：
 *   { type: 'all' }
 *   { type: 'work', work }
 *   { type: 'chapter', work, chapter }
 *   { type: 'sentences', passageIds: [...] }
 * 原典版本始终导出。options.secondary 控制次级内容（每句下面的注、按）：
 *   'all'（默认）原典 + 注 + 按；'commentary' 原典 + 注；'note' 原典 + 按；'none' 仅原典版本。
 * 版本信息只保留所选句实际引用的条目。
 */
export function buildExportPayload(data, scopeInput = {}, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const secondary = SECONDARY_MODES.includes(options.secondary) ? options.secondary : 'all';
  const includeCommentaries = secondary === 'all' || secondary === 'commentary';
  const includeNotes = secondary === 'all' || secondary === 'note';
  if (!data || !Array.isArray(data.passages) || data.passages.length === 0) {
    throw new Error('当前工作台还没有可导出的内容');
  }
  const type = scopeInput?.type;
  const allPassages = getPassagesSorted(data);
  let selected;

  if (type === 'all') {
    selected = allPassages;
  } else if (type === 'work') {
    const work = trimStr(scopeInput.work);
    if (!work) throw new Error('请选择要导出的原典');
    selected = allPassages.filter((passage) => passage.work === work);
    if (selected.length === 0) throw new Error('所选原典没有可导出的句子');
  } else if (type === 'chapter') {
    const work = trimStr(scopeInput.work);
    const chapter = trimStr(scopeInput.chapter);
    if (!work) throw new Error('请选择要导出的原典');
    if (!chapter) throw new Error('请选择要导出的篇目');
    selected = allPassages.filter((passage) => passage.work === work && passage.chapter === chapter);
    if (selected.length === 0) throw new Error('所选篇目没有可导出的句子');
  } else if (type === 'sentences') {
    const ids = new Set((Array.isArray(scopeInput.passageIds) ? scopeInput.passageIds : []).map(String));
    if (ids.size === 0) throw new Error('请至少勾选一句要导出的句子');
    selected = allPassages.filter((passage) => ids.has(passage.id));
    if (selected.length === 0) throw new Error('所选句子不在当前数据库中');
  } else {
    throw new Error('未知的导出范围');
  }

  let scope;
  if (type === 'all') {
    scope = { type: 'all', label: '全部数据库', work: null, chapter: null, passages: [] };
  } else if (type === 'work') {
    scope = { type: 'work', label: `《${selected[0].work}》全部`, work: selected[0].work, chapter: null, passages: [] };
  } else if (type === 'chapter') {
    scope = {
      type: 'chapter',
      label: `《${selected[0].work}》· ${selected[0].chapter}`,
      work: selected[0].work,
      chapter: selected[0].chapter,
      passages: [],
    };
  } else {
    const groups = groupPassagesByChapter(selected, true);
    scope = {
      type: 'sentences',
      label: groups
        .map((group) => `《${group.work}》· ${group.chapter} · ${formatSentenceNumbers(group.sentenceNos)}`)
        .join('；'),
      work: groups.length === 1 ? groups[0].work : null,
      chapter: groups.length === 1 ? groups[0].chapter : null,
      passages: selected.map((passage) => ({
        work: passage.work,
        chapter: passage.chapter,
        sentenceNo: passage.sentenceNo,
      })),
    };
  }

  const passageIds = new Set(selected.map((passage) => passage.id));
  const usedEditionIds = new Set();
  for (const passage of selected) {
    for (const reading of passage.readings) usedEditionIds.add(reading.editionId);
  }
  const exportData = {
    editions: data.editions.filter((edition) => usedEditionIds.has(edition.id)).map(clone),
    passages: selected.map(clone),
    commentaries: includeCommentaries
      ? data.commentaries.filter((commentary) => passageIds.has(commentary.passageId)).map(clone)
      : [],
    notes: includeNotes
      ? data.notes.filter((note) => passageIds.has(note.passageId)).map(clone)
      : [],
  };

  const payload = {
    format: DATABASE_EXPORT_FORMAT,
    formatVersion: DATABASE_FORMAT_VERSION,
    exportedAt: now.toISOString(),
    source: { pluginId: 'yuandian-workbench', pluginVersion: trimStr(options.pluginVersion) || '1.7.0' },
    includes: { commentaries: includeCommentaries, notes: includeNotes },
    scope,
    counts: summarizeData(exportData),
    data: exportData,
  };
  return { payload, payloadFileName: `${exportFileBaseName(payload, now)}.json` };
}

/** 导出文件名（不含目录和扩展名）；实际写入时若同秒重名会由插件追加 -2、-3。 */
export function exportFileBaseName(payload, now = new Date()) {
  const scope = payload?.scope || { type: 'all' };
  const includes = payload?.includes && typeof payload.includes === 'object'
    ? payload.includes
    : { commentaries: true, notes: true };
  let secondarySuffix = '';
  if (!includes.commentaries && !includes.notes) secondarySuffix = '-仅原典';
  else if (!includes.commentaries) secondarySuffix = '-仅按';
  else if (!includes.notes) secondarySuffix = '-仅注';
  let component = '全部';
  if (scope.type === 'work') {
    component = sanitizeFileComponent(scope.work);
  } else if (scope.type === 'chapter') {
    component = `${sanitizeFileComponent(scope.work, 24)}-${sanitizeFileComponent(scope.chapter, 24)}`;
  } else if (scope.type === 'sentences') {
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

/**
 * 校验并规范化一个数据库导出文件。
 * 返回 { format, formatVersion, exportedAt, scope, data }；data 已规范化且只保留实际用到的版本。
 * 任何结构、引用或重复问题都会抛出可直接展示给用户的中文错误。
 */
export function validateDatabaseExport(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('文件内容不是有效的 JSON 对象');
  }
  if (raw.format !== DATABASE_EXPORT_FORMAT) {
    throw new Error('这不是原典注疏工作台导出的数据库文件（缺少格式标记）');
  }
  if (raw.formatVersion !== DATABASE_FORMAT_VERSION) {
    throw new Error(`不支持的数据库文件版本：${raw.formatVersion ?? '缺失'}（当前支持版本 ${DATABASE_FORMAT_VERSION}）`);
  }
  if (!raw.data || typeof raw.data !== 'object' || Array.isArray(raw.data)) {
    throw new Error('数据库文件缺少 data 内容');
  }
  for (const key of ['editions', 'passages', 'commentaries', 'notes']) {
    if (!Array.isArray(raw.data[key])) throw new Error(`数据库文件缺少 ${key} 列表`);
  }

  const incoming = normalizeData({ ...raw.data, settings: { autoOpen: true } });
  if (incoming.passages.length === 0) throw new Error('导入文件里没有可用的原典句');

  const uniqueIds = (list, label) => {
    const seen = new Set();
    for (const item of list) {
      if (seen.has(item.id)) throw new Error(`导入文件里有重复的${label} ID：${item.id}`);
      seen.add(item.id);
    }
  };
  uniqueIds(incoming.editions, '版本');
  uniqueIds(incoming.passages, '原句');
  uniqueIds(incoming.commentaries, '注');
  uniqueIds(incoming.notes, '按');

  const editionById = new Map(incoming.editions.map((edition) => [edition.id, edition]));
  const passageIds = new Set();
  const sentenceKeys = new Set();
  for (const passage of incoming.passages) {
    const key = passageKey(passage);
    if (sentenceKeys.has(key)) {
      throw new Error(`导入文件里有重复句目：《${passage.work}》· ${passage.chapter} · 第 ${passage.sentenceNo} 句`);
    }
    sentenceKeys.add(key);
    passageIds.add(passage.id);
    const seenEditions = new Set();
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
    if (!passageIds.has(commentary.passageId)) throw new Error('导入文件里有注指向不存在的原句');
  }
  for (const note of incoming.notes) {
    if (!passageIds.has(note.passageId)) throw new Error('导入文件里有按指向不存在的原句');
  }
  cleanupUnusedEditions(incoming);

  let scope;
  const rawScope = raw.scope && typeof raw.scope === 'object' && !Array.isArray(raw.scope) ? raw.scope : {};
  const scopeType = ['all', 'work', 'chapter', 'sentences'].includes(rawScope.type) ? rawScope.type : 'custom';
  const label = trimStr(rawScope.label) || (scopeType === 'all' ? '全部数据库' : `共 ${incoming.passages.length} 句`);
  scope = {
    type: scopeType,
    label,
    work: trimStr(rawScope.work) || null,
    chapter: trimStr(rawScope.chapter) || null,
    passages: (Array.isArray(rawScope.passages) ? rawScope.passages : [])
      .filter((item) => item && typeof item === 'object')
      .map((item) => ({
        work: trimStr(item.work),
        chapter: trimStr(item.chapter),
        sentenceNo: Math.floor(Number(item.sentenceNo) || 0),
      })),
  };

  return {
    format: DATABASE_EXPORT_FORMAT,
    formatVersion: DATABASE_FORMAT_VERSION,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
    includes: raw.includes && typeof raw.includes === 'object' && !Array.isArray(raw.includes)
      ? { commentaries: Boolean(raw.includes.commentaries), notes: Boolean(raw.includes.notes) }
      : null,
    scope,
    data: incoming,
  };
}

/**
 * 把导入文件的数据应用到当前数据库（原地修改）。
 * mode:
 *   'merge'   保留当前全部内容。句目按（原典, 篇目, 第几句）对齐；版本按（原典, 名称）复用/新建；
 *             已有读法不覆盖，只补缺少的读法、注、按；完全相同的注/按不重复添加。
 *   'replace' 清空当前的原典、版本、注、按，整体替换为导入文件的内容；settings 保留。
 * 返回统计摘要，供界面展示。预览时可先在深拷贝上调用。
 */
export function applyDatabaseImport(currentData, incomingData, mode = 'merge', options = {}) {
  const now = options.now || isoNow();
  const summary = {
    mode,
    added: { works: 0, editions: 0, passages: 0, readings: 0, commentaries: 0, notes: 0 },
    skipped: { readings: 0, commentaries: 0, notes: 0 },
    removed: null,
    touchedPassageIds: [],
    addedPassageIds: [],
    firstAddedPassageId: null,
  };

  if (mode === 'replace') {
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
  if (mode !== 'merge') throw new Error('未知的导入方式');

  const existingWorks = new Set(currentData.passages.map((passage) => passage.work));
  const existingEditionByKey = new Map(currentData.editions.map((edition) => [editionKey(edition), edition]));
  const usedIncomingEditions = new Set();
  for (const passage of incomingData.passages) {
    for (const reading of passage.readings) usedIncomingEditions.add(reading.editionId);
  }
  const editionIdMap = new Map();
  for (const incomingEdition of incomingData.editions) {
    if (!usedIncomingEditions.has(incomingEdition.id)) continue;
    const key = editionKey(incomingEdition);
    let target = existingEditionByKey.get(key);
    if (!target) {
      target = {
        id: uid('e'),
        work: incomingEdition.work,
        name: incomingEdition.name,
        citation: incomingEdition.citation || '',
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
  const passageIdMap = new Map();
  const touchedIds = new Set();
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
        id: uid('p'),
        work: incomingPassage.work,
        chapter: incomingPassage.chapter,
        sentenceNo: incomingPassage.sentenceNo,
        readings: [],
        createdAt: incomingPassage.createdAt || now,
        updatedAt: now,
      };
      for (const reading of incomingPassage.readings) {
        const editionId = editionIdMap.get(reading.editionId);
        if (!editionId) continue;
        target.readings.push({ id: uid('r'), editionId, text: reading.text, marks: cloneMarks(reading.marks) });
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
        target.readings.push({ id: uid('r'), editionId, text: reading.text, marks: cloneMarks(reading.marks) });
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

  const commentaryKeys = new Set(currentData.commentaries.map((commentary) => (
    [
      commentary.passageId,
      commentary.author,
      commentary.book || '',
      commentary.bookAuthor || '',
      commentary.editor || '',
      commentary.publisher || '',
      commentary.year || '',
      commentary.page || '',
      commentary.content,
      marksKey(commentary.marks, commentary.content),
    ].join('\u0000')
  )));
  for (const incomingCommentary of incomingData.commentaries) {
    const targetPassageId = passageIdMap.get(incomingCommentary.passageId);
    if (!targetPassageId) continue;
    const key = [
      targetPassageId,
      incomingCommentary.author,
      incomingCommentary.book || '',
      incomingCommentary.bookAuthor || '',
      incomingCommentary.editor || '',
      incomingCommentary.publisher || '',
      incomingCommentary.year || '',
      incomingCommentary.page || '',
      incomingCommentary.content,
      marksKey(incomingCommentary.marks, incomingCommentary.content),
    ].join('\u0000');
    if (commentaryKeys.has(key)) {
      summary.skipped.commentaries += 1;
      continue;
    }
    currentData.commentaries.push({
      id: uid('c'),
      passageId: targetPassageId,
      author: incomingCommentary.author,
      book: incomingCommentary.book || '',
      bookAuthor: incomingCommentary.bookAuthor || '',
      editor: incomingCommentary.editor || '',
      publisher: incomingCommentary.publisher || '',
      year: incomingCommentary.year || '',
      page: incomingCommentary.page || '',
      content: incomingCommentary.content,
      marks: cloneMarks(incomingCommentary.marks),
      createdAt: incomingCommentary.createdAt || now,
      updatedAt: now,
    });
    commentaryKeys.add(key);
    summary.added.commentaries += 1;
    touchExistingPassage(targetPassageId);
  }

  const noteKeys = new Set(currentData.notes.map((note) => (
    [note.passageId, note.content, note.date || '', note.theme || '', marksKey(note.marks, note.content)].join('\u0000')
  )));
  for (const incomingNote of incomingData.notes) {
    const targetPassageId = passageIdMap.get(incomingNote.passageId);
    if (!targetPassageId) continue;
    const key = [
      targetPassageId,
      incomingNote.content,
      incomingNote.date || '',
      incomingNote.theme || '',
      marksKey(incomingNote.marks, incomingNote.content),
    ].join('\u0000');
    if (noteKeys.has(key)) {
      summary.skipped.notes += 1;
      continue;
    }
    currentData.notes.push({
      id: uid('n'),
      passageId: targetPassageId,
      content: incomingNote.content,
      marks: cloneMarks(incomingNote.marks),
      date: incomingNote.date || now.slice(0, 10),
      theme: incomingNote.theme || '',
      createdAt: incomingNote.createdAt || now,
      updatedAt: now,
    });
    noteKeys.add(key);
    summary.added.notes += 1;
    touchExistingPassage(targetPassageId);
  }

  summary.firstAddedPassageId = summary.addedPassageIds[0] || summary.touchedPassageIds[0] || null;
  return summary;
}

/** 只计算合并/替换的结果统计，不修改传入的当前数据库。 */
export function previewDatabaseImport(currentData, incomingData, mode = 'merge') {
  const scratch = clone(currentData);
  return applyDatabaseImport(scratch, incomingData, mode);
}

export function importAdditionsTotal(summary) {
  const added = summary?.added || {};
  return (added.passages || 0) + (added.readings || 0) + (added.commentaries || 0) + (added.notes || 0) + (added.editions || 0);
}
