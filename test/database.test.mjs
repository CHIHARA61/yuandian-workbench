import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCommentary,
  addNote,
  addPassage,
  addReading,
  createEmptyData,
  findPassage,
  getEditions,
  normalizeData,
} from '../src/model.js';
import {
  DATABASE_EXPORT_FORMAT,
  DATABASE_FORMAT_VERSION,
  applyDatabaseImport,
  buildExportPayload,
  compactTimestamp,
  describeDataGroups,
  exportFileBaseName,
  formatSentenceNumbers,
  importAdditionsTotal,
  previewDatabaseImport,
  sanitizeFileComponent,
  summarizeData,
  validateDatabaseExport,
} from '../src/database.js';

function fixture() {
  const data = createEmptyData();
  // 道德经 · 第一章：3 句；第 1 句有两个版本、两条注、一条按
  const w1 = addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '道可道，非常道。', newName: '王弼本', newCitation: '中华书局，2011' });
  addReading(data, { passageId: w1.passage.id, text: '道可道，非恒道。', newName: '帛书本', newCitation: '文物出版社，1980' });
  addCommentary(data, { passageId: w1.passage.id, author: '王弼', book: '老子道德经注', publisher: '中华书局', year: '2011', page: '12', content: '可道之道，指事造形。' });
  addCommentary(data, { passageId: w1.passage.id, author: '河上公', book: '老子道德经河上公章句', publisher: '上海古籍出版社', year: '1993', page: '45', content: '经术政教之道也。' });
  addNote(data, { passageId: w1.passage.id, content: '道与常：可道与不可道之分。', date: '2026-12-20', theme: '老子·道论' });

  const w2 = addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 2, text: '名可名，非常名。', editionId: getEditions(data, '道德经')[0].id });
  addCommentary(data, { passageId: w2.passage.id, author: '王弼', book: '老子道德经注', publisher: '中华书局', year: '2011', page: '13', content: '可名之名，指事造形。' });
  addNote(data, { passageId: w2.passage.id, content: '名与实。', date: '2026-12-21', theme: '老子·道论' });

  importTestText(data, { work: '道德经', chapter: '第一章', text: '无名天地之始。', editionId: getEditions(data, '道德经')[0].id });
  const w4 = addPassage(data, { work: '道德经', chapter: '第二章', sentenceNo: 1, text: '天下皆知美之为美，斯恶已。', newName: '王弼本' });
  assert.equal(w4.edition.id, getEditions(data, '道德经')[0].id);
  addNote(data, { passageId: w4.passage.id, content: '美恶相生。', date: '2026-12-22', theme: '老子·道论' });

  // 性自命出：2 句，同一版本
  const x1 = addPassage(data, { work: '性自命出', chapter: '性自命出', sentenceNo: 1, text: '凡人虽有性，心无定志。', newName: '郭沂本', newCitation: '管子学刊，2014' });
  addCommentary(data, { passageId: x1.passage.id, author: '李零', content: '‘心’是人的精神活动。' });
  addNote(data, { passageId: x1.passage.id, content: '志待物、悦、习而定。', date: '2026-12-26', theme: '性自命出' });
  addPassage(data, { work: '性自命出', chapter: '性自命出', sentenceNo: 2, text: '性自命出，命自天降。', editionId: x1.edition.id });

  return data;
}

function importTestText(data, { work, chapter, text, editionId }) {
  // 通过 addPassage 的自动编号加下一句（避免直接依赖内部实现）
  return addPassage(data, { work, chapter, text, editionId });
}

function fixedNow() {
  return new Date(2026, 11, 26, 14, 5, 9);
}

test('formatSentenceNumbers：连续三句起用区间，否则逐句列出', () => {
  assert.equal(formatSentenceNumbers([1, 2, 3]), '第 1–3 句');
  assert.equal(formatSentenceNumbers([3, 1, 2, 4]), '第 1–4 句');
  assert.equal(formatSentenceNumbers([1, 2, 4]), '第 1、2、4 句');
  assert.equal(formatSentenceNumbers([1, 3, 4, 5, 9]), '第 1、3–5、9 句');
  assert.equal(formatSentenceNumbers([]), '');
});

test('文件名辅助：清理非法字符、限制长度、时间戳本地格式', () => {
  assert.equal(sanitizeFileComponent('论语/学而:第一*篇?'), '论语_学而_第一_篇_');
  assert.equal(sanitizeFileComponent('   '), '未命名');
  assert.equal(sanitizeFileComponent('一二三四五六', 3), '一二三');
  assert.equal(compactTimestamp(fixedNow()), '20261226-140509');
});

test('buildExportPayload：全部范围包含所有原典、版本、注、按和完整关联', () => {
  const data = fixture();
  const { payload, payloadFileName } = buildExportPayload(data, { type: 'all' }, { now: fixedNow() });
  assert.equal(payload.format, DATABASE_EXPORT_FORMAT);
  assert.equal(payload.formatVersion, DATABASE_FORMAT_VERSION);
  assert.equal(payload.exportedAt, fixedNow().toISOString());
  assert.equal(payload.source.pluginId, 'yuandian-workbench');
  assert.deepEqual(payload.includes, { commentaries: true, notes: true });
  assert.deepEqual(payload.counts, { works: 2, passages: 6, editions: 3, readings: 7, commentaries: 4, notes: 4 });
  assert.deepEqual(payload.scope, { type: 'all', label: '全部数据库', work: null, chapter: null, passages: [] });
  assert.equal(payloadFileName, '原典注疏-全部-20261226-140509.json');
  assert.deepEqual(payload.data.passages.map((p) => p.sentenceNo), [1, 2, 3, 1, 1, 2]);
  assert.deepEqual(payload.data.passages.map((p) => p.work), ['道德经', '道德经', '道德经', '道德经', '性自命出', '性自命出']);
  assert.equal(payload.data.editions.length, 3);
  assert.equal(payload.data.commentaries.length, 4);
  assert.equal(payload.data.notes.length, 4);
  const wangCommentary = payload.data.commentaries.find((c) => c.author === '王弼' && c.page === '12');
  assert.equal(wangCommentary.publisher, '中华书局', '导出保留出版社');
  assert.equal(wangCommentary.year, '2011', '导出保留出版时间（年）');
  // 导出的数组与源数据不共享引用
  payload.data.passages[0].readings[0].text = '被改动';
  payload.data.notes[0].content = '被改动';
  assert.equal(data.passages.find((p) => p.work === '道德经').readings[0].text, '道可道，非常道。');
  assert.equal(data.notes[0].content.includes('道与常'), true);
});

test('buildExportPayload：按原典只导出该书全部篇目及关联内容', () => {
  const data = fixture();
  const { payload } = buildExportPayload(data, { type: 'work', work: '道德经' }, { now: fixedNow() });
  assert.equal(payload.scope.type, 'work');
  assert.equal(payload.scope.work, '道德经');
  assert.equal(payload.scope.chapter, null);
  assert.equal(payload.scope.label, '《道德经》全部');
  assert.deepEqual(payload.counts, { works: 1, passages: 4, editions: 2, readings: 5, commentaries: 3, notes: 3 });
  assert.ok(payload.data.passages.every((p) => p.work === '道德经'));
  assert.ok(payload.data.editions.every((e) => e.work === '道德经'));
  assert.ok(!payload.data.editions.some((e) => e.name === '郭沂本'));
  assert.ok(payload.data.commentaries.every((c) => payload.data.passages.some((p) => p.id === c.passageId)));
  assert.ok(payload.data.notes.every((n) => payload.data.passages.some((p) => p.id === n.passageId)));
  assert.ok(!payload.data.commentaries.some((c) => c.author === '李零'));

  const { payload: xing } = buildExportPayload(data, { type: 'work', work: '性自命出' });
  assert.deepEqual(xing.counts, { works: 1, passages: 2, editions: 1, readings: 2, commentaries: 1, notes: 1 });
  assert.equal(xing.scope.label, '《性自命出》全部');
});

test('buildExportPayload：按篇目只导出某一篇，保留该篇所有版本与批注', () => {
  const data = fixture();
  const { payload, payloadFileName } = buildExportPayload(data, { type: 'chapter', work: '道德经', chapter: '第一章' }, { now: fixedNow() });
  assert.equal(payload.scope.type, 'chapter');
  assert.equal(payload.scope.work, '道德经');
  assert.equal(payload.scope.chapter, '第一章');
  assert.equal(payload.scope.label, '《道德经》· 第一章');
  assert.equal(payloadFileName, '原典注疏-道德经-第一章-20261226-140509.json');
  assert.deepEqual(payload.counts, { works: 1, passages: 3, editions: 2, readings: 4, commentaries: 3, notes: 2 });
  assert.ok(payload.data.passages.every((p) => p.chapter === '第一章'));
  assert.equal(payload.data.passages[0].readings.length, 2);
  assert.ok(!payload.data.commentaries.some((c) => c.page === '45' && c.author !== '河上公'));
  assert.ok(payload.data.notes.every((n) => n.date !== '2026-12-22'), '第二章的按没有混入');
});

test('buildExportPayload：按句选择导出所选句的全部读法、注、按，可跨篇跨原典', () => {
  const data = fixture();
  const p1 = findPassage(data, '道德经', '第一章', 1);
  const p2 = findPassage(data, '道德经', '第二章', 1);
  const x2 = findPassage(data, '性自命出', '性自命出', 2);
  const { payload, payloadFileName } = buildExportPayload(data, { type: 'sentences', passageIds: [p2.id, p1.id, x2.id] }, { now: fixedNow() });
  assert.equal(payload.scope.type, 'sentences');
  assert.equal(payload.scope.work, null);
  assert.equal(payload.scope.chapter, null);
  assert.deepEqual(payload.scope.passages, [
    { work: '道德经', chapter: '第一章', sentenceNo: 1 },
    { work: '道德经', chapter: '第二章', sentenceNo: 1 },
    { work: '性自命出', chapter: '性自命出', sentenceNo: 2 },
  ]);
  assert.ok(payload.scope.label.includes('《道德经》· 第一章 · 第 1 句'));
  assert.ok(payload.scope.label.includes('《道德经》· 第二章 · 第 1 句'));
  assert.ok(payload.scope.label.includes('《性自命出》· 性自命出 · 第 2 句'));
  assert.deepEqual(payload.counts, { works: 2, passages: 3, editions: 3, readings: 4, commentaries: 2, notes: 2 });
  const first = payload.data.passages.find((p) => p.id === p1.id);
  assert.equal(first.readings.length, 2, '所选句的全部版本都导出');
  assert.equal(payload.data.commentaries.filter((c) => c.passageId === p1.id).length, 2, '所选句的多人注全部导出');
  assert.equal(payload.data.commentaries.some((c) => c.passageId === findPassage(data, '道德经', '第一章', 2).id), false, '未选句的注不导出');
  assert.equal(payload.data.notes.some((n) => n.passageId === findPassage(data, '道德经', '第一章', 2).id), false, '未选句的按不导出');
  assert.equal(payload.data.notes.some((n) => n.passageId === findPassage(data, '性自命出', '性自命出', 1).id), false, '未选句的按不导出');
  assert.equal(payloadFileName, '原典注疏-选句3句-20261226-140509.json');

  // 同一篇内连续 3 句：标签用区间，文件名用第1-3句
  const ids = [1, 2, 3].map((n) => findPassage(data, '道德经', '第一章', n).id);
  const { payload: sameChapter, payloadFileName: fileName } = buildExportPayload(data, { type: 'sentences', passageIds: ids }, { now: fixedNow() });
  assert.equal(sameChapter.scope.label, '《道德经》· 第一章 · 第 1–3 句');
  assert.equal(sameChapter.scope.work, '道德经');
  assert.equal(sameChapter.scope.chapter, '第一章');
  assert.equal(fileName, '原典注疏-道德经-第一章-第1-3句-20261226-140509.json');
});

test('buildExportPayload：空范围与非法选择给出明确报错', () => {
  const data = fixture();
  assert.throws(() => buildExportPayload(createEmptyData(), { type: 'all' }), /还没有可导出/);
  assert.throws(() => buildExportPayload(data, {}), /未知的导出范围/);
  assert.throws(() => buildExportPayload(data, { type: 'work' }), /请选择要导出的原典/);
  assert.throws(() => buildExportPayload(data, { type: 'work', work: '庄子' }), /没有可导出的句子/);
  assert.throws(() => buildExportPayload(data, { type: 'chapter', work: '道德经' }), /请选择要导出的篇目/);
  assert.throws(() => buildExportPayload(data, { type: 'chapter', work: '道德经', chapter: '第九章' }), /没有可导出的句子/);
  assert.throws(() => buildExportPayload(data, { type: 'sentences', passageIds: [] }), /至少勾选一句/);
  assert.throws(() => buildExportPayload(data, { type: 'sentences', passageIds: ['not-exist'] }), /所选句子不在当前数据库/);
});

test('次级内容范围：全部导出 / 只导出注 / 只导出按 / 都不导出，影响数据、计数与文件名', () => {
  const data = fixture();
  const chapter = (secondary) => buildExportPayload(
    data,
    { type: 'chapter', work: '道德经', chapter: '第一章' },
    { now: fixedNow(), secondary },
  );

  const all = chapter('all').payload;
  assert.deepEqual(all.includes, { commentaries: true, notes: true });
  assert.equal(chapter('all').payloadFileName, '原典注疏-道德经-第一章-20261226-140509.json', '默认全部导出的文件名不变');
  assert.deepEqual(all.counts, { works: 1, passages: 3, editions: 2, readings: 4, commentaries: 3, notes: 2 });

  const onlyComments = chapter('commentary');
  assert.deepEqual(onlyComments.payload.includes, { commentaries: true, notes: false });
  assert.deepEqual(onlyComments.payload.counts, { works: 1, passages: 3, editions: 2, readings: 4, commentaries: 3, notes: 0 });
  assert.equal(onlyComments.payload.data.passages.length, 3, '原典句始终保留');
  assert.equal(onlyComments.payload.data.passages[0].readings.length, 2, '原典版本始终保留');
  assert.equal(onlyComments.payload.data.commentaries.length, 3, '注全部保留');
  assert.deepEqual(onlyComments.payload.data.notes, [], '按被排除');
  assert.equal(onlyComments.payloadFileName, '原典注疏-道德经-第一章-仅注-20261226-140509.json');

  const onlyNotes = chapter('note');
  assert.deepEqual(onlyNotes.payload.includes, { commentaries: false, notes: true });
  assert.deepEqual(onlyNotes.payload.counts, { works: 1, passages: 3, editions: 2, readings: 4, commentaries: 0, notes: 2 });
  assert.deepEqual(onlyNotes.payload.data.commentaries, [], '注被排除');
  assert.equal(onlyNotes.payload.data.notes.length, 2, '按全部保留');
  assert.ok(onlyNotes.payload.data.notes.every((n) => n.theme === '老子·道论'));
  assert.equal(onlyNotes.payloadFileName, '原典注疏-道德经-第一章-仅按-20261226-140509.json');

  const originalsOnly = chapter('none');
  assert.deepEqual(originalsOnly.payload.includes, { commentaries: false, notes: false });
  assert.deepEqual(originalsOnly.payload.counts, { works: 1, passages: 3, editions: 2, readings: 4, commentaries: 0, notes: 0 });
  assert.deepEqual(originalsOnly.payload.data.commentaries, []);
  assert.deepEqual(originalsOnly.payload.data.notes, []);
  assert.equal(originalsOnly.payload.data.passages.length, 3);
  assert.equal(originalsOnly.payload.data.editions.length, 2);
  assert.equal(originalsOnly.payloadFileName, '原典注疏-道德经-第一章-仅原典-20261226-140509.json');

  // 未知的次级内容值回退为“全部导出”，旧文件没有 includes 时文件名不加后缀
  assert.deepEqual(chapter('bogus').payload.includes, { commentaries: true, notes: true });
  assert.equal(chapter('bogus').payloadFileName, '原典注疏-道德经-第一章-20261226-140509.json');
  const legacy = JSON.parse(JSON.stringify(all));
  delete legacy.includes;
  assert.equal(exportFileBaseName(legacy, fixedNow()), '原典注疏-道德经-第一章-20261226-140509');

  // 按句 + 只导出按：保留该句全部版本，只带该句的按
  const p1 = findPassage(data, '道德经', '第一章', 1);
  const sentenceNotes = buildExportPayload(data, { type: 'sentences', passageIds: [p1.id] }, { now: fixedNow(), secondary: 'note' });
  assert.deepEqual(sentenceNotes.payload.includes, { commentaries: false, notes: true });
  assert.deepEqual(sentenceNotes.payload.counts, { works: 1, passages: 1, editions: 2, readings: 2, commentaries: 0, notes: 1 });
  assert.equal(sentenceNotes.payloadFileName, '原典注疏-道德经-第一章-第1句-仅按-20261226-140509.json');
  assert.equal(sentenceNotes.payload.data.commentaries.length, 0);
  assert.equal(sentenceNotes.payload.data.notes.length, 1);
  assert.equal(sentenceNotes.payload.data.passages[0].readings.length, 2);

  // 校验读入新的 includes，旧文件没有该字段时为 null
  const validated = validateDatabaseExport(JSON.parse(JSON.stringify(onlyComments.payload)));
  assert.deepEqual(validated.includes, { commentaries: true, notes: false });
  assert.equal(validated.data.commentaries.length, 3);
  assert.equal(validated.data.notes.length, 0);
  assert.equal(validateDatabaseExport(legacy).includes, null);
});

test('只含原典的导出文件：导入空库只有原典；替换导入会清掉当前注按；合并不会删除现有注按', () => {
  const source = fixture();
  const originals = validateDatabaseExport(JSON.parse(JSON.stringify(
    buildExportPayload(source, { type: 'chapter', work: '道德经', chapter: '第一章' }, { secondary: 'none' }).payload,
  )));
  // 导入空工作台：只有原典与版本
  const target = createEmptyData();
  const merged = applyDatabaseImport(target, originals.data, 'merge');
  assert.equal(merged.added.passages, 3);
  assert.equal(merged.added.readings, 4);
  assert.equal(merged.added.commentaries, 0);
  assert.equal(merged.added.notes, 0);
  assert.equal(target.commentaries.length, 0);
  assert.equal(target.notes.length, 0);
  assert.equal(target.editions.length, 2);
  assert.equal(findPassage(target, '道德经', '第一章', 1).readings.length, 2);

  // 替换已有数据库：当前注按清空，只保留文件中的原典
  const existing = fixture();
  const replaced = applyDatabaseImport(existing, originals.data, 'replace');
  assert.equal(replaced.added.commentaries, 0);
  assert.equal(replaced.added.notes, 0);
  assert.equal(existing.passages.length, 3);
  assert.equal(existing.editions.length, 2);
  assert.equal(existing.commentaries.length, 0);
  assert.equal(existing.notes.length, 0);

  // 合并到有注按的同内容库：原文/版本已在，注按不在合并中删除，也不产生变化
  const rich = fixture();
  const beforeComments = rich.commentaries.length;
  const beforeNotes = rich.notes.length;
  const noop = applyDatabaseImport(rich, originals.data, 'merge');
  assert.equal(noop.added.passages, 0);
  assert.equal(noop.added.readings, 0);
  assert.equal(noop.added.commentaries, 0);
  assert.equal(noop.added.notes, 0);
  assert.equal(rich.commentaries.length, beforeComments);
  assert.equal(rich.notes.length, beforeNotes);
});

test('validateDatabaseExport：接受导出文件并剔除未使用版本，其他文件类型被拒绝', () => {
  const data = fixture();
  const { payload } = buildExportPayload(data, { type: 'chapter', work: '道德经', chapter: '第一章' });
  const parsed = JSON.parse(JSON.stringify(payload));
  const incoming = validateDatabaseExport(parsed);
  assert.equal(incoming.format, DATABASE_EXPORT_FORMAT);
  assert.equal(incoming.formatVersion, DATABASE_FORMAT_VERSION);
  assert.equal(incoming.scope.label, '《道德经》· 第一章');
  assert.deepEqual(summarizeData(incoming.data), payload.counts);
  assert.equal(incoming.data.passages.length, 3);

  // 多带一个未引用的版本，导入时会被剔除
  const withUnused = JSON.parse(JSON.stringify(payload));
  withUnused.data.editions.push({ id: 'e_unused', work: '道德经', name: '未引用版本', citation: '' });
  const cleaned = validateDatabaseExport(withUnused);
  assert.equal(cleaned.data.editions.length, payload.data.editions.length);
  assert.ok(!cleaned.data.editions.some((e) => e.id === 'e_unused'));

  // 兼容旧版导出文件：注里没有 publisher/year 字段，读入后补为空字符串
  const oldExport = JSON.parse(JSON.stringify(payload));
  for (const commentary of oldExport.data.commentaries) {
    delete commentary.publisher;
    delete commentary.year;
  }
  const oldIncoming = validateDatabaseExport(oldExport);
  assert.ok(oldIncoming.data.commentaries.every((c) => c.publisher === '' && c.year === ''));
  assert.equal(oldIncoming.data.commentaries.length, 3);

  assert.throws(() => validateDatabaseExport(null), /有效的 JSON 对象/);
  assert.throws(() => validateDatabaseExport([]), /有效的 JSON 对象/);
  assert.throws(() => validateDatabaseExport({ foo: 1 }), /不是原典注疏工作台导出的数据库文件/);
  assert.throws(() => validateDatabaseExport({ ...payload, formatVersion: 2 }), /不支持的数据库文件版本/);
  assert.throws(() => validateDatabaseExport({ ...payload, data: null }), /缺少 data/);
  assert.throws(() => validateDatabaseExport({ ...payload, data: { ...payload.data, notes: undefined } }), /缺少 notes 列表/);
  assert.throws(() => validateDatabaseExport({ ...payload, data: { ...payload.data, passages: [] } }), /没有可用的原典句/);
});

test('validateDatabaseExport：拒绝断链、重复句目、重复版本与重复 ID', () => {
  const data = fixture();
  const { payload } = buildExportPayload(data, { type: 'all' });
  const clone = () => JSON.parse(JSON.stringify(payload));

  let bad = clone(); bad.data.passages[0].readings[0].editionId = 'e_missing';
  assert.throws(() => validateDatabaseExport(bad), /引用了不存在的版本/);

  bad = clone(); bad.data.editions.find((e) => e.name === '郭沂本').work = '道德经';
  assert.throws(() => validateDatabaseExport(bad), /不属于原典《性自命出》/);

  bad = clone(); bad.data.passages.push(JSON.parse(JSON.stringify(bad.data.passages[0])));
  assert.throws(() => validateDatabaseExport(bad), /重复的(原句 ID|句目)/);

  bad = clone(); bad.data.passages.push({ ...JSON.parse(JSON.stringify(bad.data.passages[0])), id: 'p_new_id' });
  assert.throws(() => validateDatabaseExport(bad), /重复句目/);

  bad = clone(); bad.data.passages[0].readings.push({ ...bad.data.passages[0].readings[0], id: 'r_dup' });
  assert.throws(() => validateDatabaseExport(bad), /存在重复版本/);

  bad = clone(); bad.data.commentaries.push({ ...bad.data.commentaries[0] });
  assert.throws(() => validateDatabaseExport(bad), /重复的注 ID/);

  bad = clone(); bad.data.commentaries[0].passageId = 'missing';
  assert.throws(() => validateDatabaseExport(bad), /注指向不存在的原句/);

  bad = clone(); bad.data.notes[0].passageId = 'missing';
  assert.throws(() => validateDatabaseExport(bad), /按指向不存在的原句/);

  bad = clone(); bad.data.editions.push({ ...bad.data.editions[0] });
  assert.throws(() => validateDatabaseExport(bad), /重复的版本 ID/);
});

test('跨工作台：导出→校验→空工作台合并，数据与批注完整保留', () => {
  const source = fixture();
  const p1 = findPassage(source, '道德经', '第一章', 1);
  const p2 = findPassage(source, '道德经', '第二章', 1);
  const x1 = findPassage(source, '性自命出', '性自命出', 1);
  const { payload, payloadFileName } = buildExportPayload(source, { type: 'sentences', passageIds: [p1.id, p2.id, x1.id] }, { now: fixedNow() });
  const incoming = validateDatabaseExport(JSON.parse(JSON.stringify(payload)));

  const target = createEmptyData();
  const preview = previewDatabaseImport(target, incoming.data, 'merge');
  assert.equal(target.passages.length, 0, '预览不修改当前数据库');
  assert.deepEqual(preview.added, { works: 2, editions: 3, passages: 3, readings: 4, commentaries: 3, notes: 3 });
  assert.equal(preview.addedWorks, undefined);

  const summary = applyDatabaseImport(target, incoming.data, 'merge');
  assert.deepEqual(summary.added, { works: 2, editions: 3, passages: 3, readings: 4, commentaries: 3, notes: 3 });
  assert.equal(importAdditionsTotal(summary), 3 + 3 + 4 + 3 + 3);
  assert.deepEqual(summarizeData(target), payload.counts);
  const t1 = findPassage(target, '道德经', '第一章', 1);
  const t2 = findPassage(target, '道德经', '第二章', 1);
  const tx1 = findPassage(target, '性自命出', '性自命出', 1);
  assert.notEqual(t1.id, p1.id, '新工作台不应复用旧库的实体 ID');
  assert.equal(t1.readings.length, 2);
  assert.deepEqual(t1.readings.map((r) => target.editions.find((e) => e.id === r.editionId).name).sort(), ['帛书本', '王弼本']);
  assert.deepEqual(t1.readings.map((r) => r.text).sort(), ['道可道，非常道。', '道可道，非恒道。'].sort());
  const t1Comments = target.commentaries.filter((c) => c.passageId === t1.id).map((c) => c.author).sort();
  assert.deepEqual(t1Comments, ['河上公', '王弼']);
  const importedWang = target.commentaries.find((c) => c.passageId === t1.id && c.author === '王弼');
  assert.equal(importedWang.publisher, '中华书局', '跨工作台导入保留出版社');
  assert.equal(importedWang.year, '2011', '跨工作台导入保留出版时间（年）');
  assert.equal(target.notes.filter((n) => n.passageId === t1.id)[0].theme, '老子·道论');
  assert.equal(target.commentaries.filter((c) => c.passageId === t2.id).length, 0);
  assert.equal(target.notes.filter((n) => n.passageId === t2.id).length, 1);
  assert.equal(target.commentaries.filter((c) => c.passageId === tx1.id)[0].author, '李零');
  assert.equal(target.notes.filter((n) => n.passageId === tx1.id)[0].date, '2026-12-26');
  assert.equal(t1.readings[0].id === p1.readings[0].id, false);

  // 第二个空工作台从同一文件导入，得到的逻辑内容与第一个一致
  const target2 = createEmptyData();
  applyDatabaseImport(target2, incoming.data, 'merge');
  assert.deepEqual(summarizeData(target2), payload.counts);
  assert.deepEqual(target2.commentaries.map((c) => c.content).sort(), target.commentaries.map((c) => c.content).sort());
  assert.deepEqual(target2.notes.map((n) => n.content).sort(), target.notes.map((n) => n.content).sort());
  // 对目标再按原典范围导出，与直接导出的该范围（按内容比较）一致
  const reexport = buildExportPayload(target, { type: 'work', work: '道德经' }, { now: fixedNow() }).payload;
  assert.deepEqual(reexport.counts, { works: 1, passages: 2, editions: 2, readings: 3, commentaries: 2, notes: 2 });
  assert.equal(payloadFileName.startsWith('原典注疏-选句3句-'), true);
});

test('合并导入是幂等的：再次导入同一文件没有新增，版本/注/按/原文都不重复', () => {
  const source = fixture();
  const incoming = validateDatabaseExport(JSON.parse(JSON.stringify(buildExportPayload(source, { type: 'all' }).payload)));
  const target = createEmptyData();
  applyDatabaseImport(target, incoming.data, 'merge');
  const before = JSON.stringify(target);

  const preview = previewDatabaseImport(target, incoming.data, 'merge');
  assert.equal(importAdditionsTotal(preview), 0);
  assert.equal(preview.added.passages, 0);
  assert.equal(preview.added.readings, 0);
  assert.equal(preview.added.commentaries, 0);
  assert.equal(preview.added.notes, 0);
  assert.deepEqual(preview.skipped, { readings: 7, commentaries: 4, notes: 4 });

  const summary = applyDatabaseImport(target, incoming.data, 'merge');
  assert.equal(importAdditionsTotal(summary), 0);
  assert.equal(JSON.stringify(target), before);
  assert.equal(target.passages.length, 6);
  assert.equal(target.commentaries.length, 4);
  assert.equal(target.notes.length, 4);
});

test('合并到已有数据库：复用版本、补充新读法/注/按、不覆盖现有原文，重复内容跳过', () => {
  const source = fixture();
  const incoming = validateDatabaseExport(JSON.parse(JSON.stringify(buildExportPayload(source, { type: 'chapter', work: '道德经', chapter: '第一章' }).payload)));

  // 现有库只存了第一章第1句，且有自己改过的王弼本原文、一条相同的王弼注、一条相同的按；版本出处留空
  const current = createEmptyData();
  current.settings = { autoOpen: false, custom: 'keep-me' };
  const wang = addPassage(current, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '当前库自己改过的王弼本文字。', newName: '王弼本', newCitation: '' });
  addCommentary(current, { passageId: wang.passage.id, author: '王弼', book: '老子道德经注', publisher: '中华书局', year: '2011', page: '12', content: '可道之道，指事造形。' });
  addNote(current, { passageId: wang.passage.id, content: '道与常：可道与不可道之分。', date: '2026-12-20', theme: '老子·道论' });
  const oldPassageId = wang.passage.id;
  const oldReadingId = wang.passage.readings[0].id;

  const preview = previewDatabaseImport(current, incoming.data, 'merge');
  assert.equal(current.passages.length, 1, '预览不修改当前数据库');
  assert.deepEqual(preview.added, { works: 0, editions: 1, passages: 2, readings: 3, commentaries: 2, notes: 1 });
  assert.deepEqual(preview.skipped, { readings: 1, commentaries: 1, notes: 1 });

  const summary = applyDatabaseImport(current, incoming.data, 'merge');
  assert.deepEqual(summary.added, { works: 0, editions: 1, passages: 2, readings: 3, commentaries: 2, notes: 1 });
  assert.deepEqual(summary.skipped, { readings: 1, commentaries: 1, notes: 1 });
  assert.equal(importAdditionsTotal(summary), 9);
  assert.equal(current.passages.length, 3);
  // 现有版本和原文保留、出处空位被补上
  const existingEdition = current.editions.find((e) => e.work === '道德经' && e.name === '王弼本');
  assert.equal(existingEdition.id, wang.edition.id, '同名版本复用原 ID');
  assert.equal(existingEdition.citation, '中华书局，2011', '现有版本缺出处时从导入文件补齐');
  assert.equal(current.editions.filter((e) => e.name === '王弼本').length, 1);
  assert.equal(current.editions.filter((e) => e.name === '帛书本').length, 1);
  assert.ok(current.editions.some((e) => e.work === '道德经' && e.name === '帛书本' && e.citation === '文物出版社，1980'));

  const p1 = findPassage(current, '道德经', '第一章', 1);
  assert.equal(p1.id, oldPassageId, '已有句按（原典, 篇目, 句号）对齐，保留原 ID');
  assert.equal(p1.readings.length, 2);
  const readingWang = p1.readings.find((r) => r.editionId === existingEdition.id);
  assert.equal(readingWang.id, oldReadingId);
  assert.equal(readingWang.text, '当前库自己改过的王弼本文字。', '合并不会覆盖现有同名版本的原文');
  const readingSilk = p1.readings.find((r) => r.editionId !== existingEdition.id);
  assert.equal(readingSilk.text, '道可道，非恒道。', '缺少的帛书本读法被补入');
  assert.equal(current.editions.find((e) => e.id === readingSilk.editionId).name, '帛书本');

  const c1 = current.commentaries.filter((c) => c.passageId === p1.id);
  assert.equal(c1.length, 2, '相同的王弼注跳过，新的河上公注补入');
  assert.ok(c1.some((c) => c.author === '河上公' && c.page === '45' && c.book === '老子道德经河上公章句' && c.publisher === '上海古籍出版社' && c.year === '1993'));
  const n1 = current.notes.filter((n) => n.passageId === p1.id);
  assert.equal(n1.length, 1, '相同的按跳过，不重复');
  assert.equal(n1[0].date, '2026-12-20');

  const p2 = findPassage(current, '道德经', '第一章', 2);
  assert.ok(p2 && p2.id !== findPassage(source, '道德经', '第一章', 1).id);
  assert.equal(p2.readings.length, 1);
  assert.equal(current.commentaries.filter((c) => c.passageId === p2.id).length, 1);
  assert.equal(current.notes.filter((n) => n.passageId === p2.id).length, 1);
  assert.ok(summary.addedPassageIds.includes(p2.id));
  assert.ok(summary.touchedPassageIds.includes(p1.id) && summary.touchedPassageIds.includes(p2.id));
  assert.equal(summary.firstAddedPassageId, p2.id);
  assert.deepEqual(current.settings, { autoOpen: false, custom: 'keep-me' }, '合并保留当前设置');

  // 再次合并：完全没有新增
  const again = applyDatabaseImport(current, incoming.data, 'merge');
  assert.equal(importAdditionsTotal(again), 0);
  assert.equal(current.passages.length, 3);
  assert.equal(current.commentaries.length, 3);
  assert.equal(current.notes.length, 2);
});

test('合并去重按内容字段判定：同注文不同页码、不同出版社或出版年、同按文不同日期都会分别保留', () => {
  const source = fixture();
  const incomingData = validateDatabaseExport(JSON.parse(JSON.stringify(buildExportPayload(source, { type: 'chapter', work: '道德经', chapter: '第一章' }).payload))).data;
  const current = createEmptyData();
  const p = addPassage(current, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '道可道，非常道。', newName: '王弼本' }).passage;
  addCommentary(current, { passageId: p.id, author: '王弼', book: '老子道德经注', publisher: '中华书局', year: '2011', page: '999', content: '可道之道，指事造形。' });
  addCommentary(current, { passageId: p.id, author: '王弼', book: '老子道德经注', publisher: '旧版出版社', year: '2011', page: '12', content: '可道之道，指事造形。' });
  addCommentary(current, { passageId: p.id, author: '王弼', book: '老子道德经注', publisher: '中华书局', year: '1999', page: '12', content: '可道之道，指事造形。' });
  addNote(current, { passageId: p.id, content: '道与常：可道与不可道之分。', date: '2025-01-01', theme: '老子·道论' });
  const summary = applyDatabaseImport(current, incomingData, 'merge');
  assert.equal(summary.skipped.commentaries, 0, '页码、出版社或出版时间任一不同，都视为不同出处记录');
  assert.equal(summary.skipped.notes, 0, '日期不同视为不同按');
  assert.equal(current.commentaries.filter((c) => c.passageId === p.id).length, 5);
  assert.equal(current.notes.filter((n) => n.passageId === p.id).length, 2);
  // 再次合并同一份文件：全部注、按都已存在，一条也不重复加
  const again = applyDatabaseImport(current, incomingData, 'merge');
  assert.equal(again.added.commentaries, 0);
  assert.equal(again.skipped.commentaries, 3);
  assert.equal(again.added.notes, 0);
  assert.equal(again.skipped.notes, 2);
});

test('注的作者、编者：导出、校验、合并导入都保留，任一项不同即视为不同记录', () => {
  const current = createEmptyData();
  const p = addPassage(current, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '道可道，非常道。', newName: '王弼本' }).passage;
  addCommentary(current, {
    passageId: p.id,
    author: '王弼',
    book: '老子道德经注',
    bookAuthor: '老子',
    editor: '楼宇烈',
    publisher: '中华书局',
    year: '2011',
    page: '12',
    content: '可道之道，指事造形。',
  });
  const { payload } = buildExportPayload(current, { type: 'all' }, { now: fixedNow() });
  assert.equal(payload.data.commentaries[0].bookAuthor, '老子', '导出包含作者');
  assert.equal(payload.data.commentaries[0].editor, '楼宇烈', '导出包含编者');
  const incoming = validateDatabaseExport(JSON.parse(JSON.stringify(payload)));
  assert.equal(incoming.data.commentaries[0].bookAuthor, '老子', '校验后保留作者');
  assert.equal(incoming.data.commentaries[0].editor, '楼宇烈', '校验后保留编者');

  const target = createEmptyData();
  applyDatabaseImport(target, incoming.data, 'merge');
  const imported = target.commentaries[0];
  assert.equal(imported.bookAuthor, '老子', '跨工作台导入保留作者');
  assert.equal(imported.editor, '楼宇烈', '跨工作台导入保留编者');

  // 新工作台里已有同文注，分别只有作者或编者不同：合并导入时 incoming 那条应作为新记录加入，而不是误判重复
  const other = createEmptyData();
  const otherPassage = addPassage(other, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '道可道，非常道。', newName: '王弼本' }).passage;
  addCommentary(other, {
    passageId: otherPassage.id,
    author: '王弼',
    book: '老子道德经注',
    bookAuthor: '庄子',
    editor: '楼宇烈',
    publisher: '中华书局',
    year: '2011',
    page: '12',
    content: '可道之道，指事造形。',
  });
  addCommentary(other, {
    passageId: otherPassage.id,
    author: '王弼',
    book: '老子道德经注',
    bookAuthor: '老子',
    editor: '陈鼓应',
    publisher: '中华书局',
    year: '2011',
    page: '12',
    content: '可道之道，指事造形。',
  });
  const summary = applyDatabaseImport(other, incoming.data, 'merge');
  assert.equal(summary.skipped.commentaries, 0, '作者或编者不同的注不是重复记录');
  assert.equal(summary.added.commentaries, 1);
  assert.equal(other.commentaries.length, 3);
  const again = applyDatabaseImport(other, incoming.data, 'merge');
  assert.equal(again.added.commentaries, 0);
  assert.equal(again.skipped.commentaries, 1, '内容完全相同的注仍按重复跳过');

  // 旧版导出文件缺少作者/编者字段时兼容为空字符串
  const legacy = JSON.parse(JSON.stringify(payload));
  delete legacy.data.commentaries[0].bookAuthor;
  delete legacy.data.commentaries[0].editor;
  const legacyIn = validateDatabaseExport(legacy);
  assert.equal(legacyIn.data.commentaries[0].bookAuthor, '');
  assert.equal(legacyIn.data.commentaries[0].editor, '');
});

test('替换导入：清空当前内容后完整采用导入文件，保留当前设置，不残留旧数据', () => {
  const source = fixture();
  const incoming = validateDatabaseExport(JSON.parse(JSON.stringify(buildExportPayload(source, { type: 'chapter', work: '道德经', chapter: '第一章' }).payload)));
  const current = fixture();
  current.settings = { autoOpen: false, custom: 'keep-me' };
  const beforeCounts = summarizeData(current);

  const preview = previewDatabaseImport(current, incoming.data, 'replace');
  assert.equal(current.passages.length, 6, '预览不修改当前数据库');
  assert.deepEqual(preview.removed, beforeCounts);
  assert.deepEqual(preview.added, { works: 1, editions: 2, passages: 3, readings: 4, commentaries: 3, notes: 2 });

  const summary = applyDatabaseImport(current, incoming.data, 'replace', {});
  assert.deepEqual(summary.removed, beforeCounts);
  assert.deepEqual(summary.added, { works: 1, editions: 2, passages: 3, readings: 4, commentaries: 3, notes: 2 });
  assert.deepEqual(summarizeData(current), summarizeData(incoming.data));
  assert.equal(current.passages.length, 3);
  assert.equal(current.passages.some((p) => p.work === '性自命出'), false);
  assert.equal(current.commentaries.some((c) => c.author === '李零'), false);
  assert.equal(current.notes.some((n) => n.theme === '性自命出'), false);
  assert.equal(current.editions.some((e) => e.name === '郭沂本'), false);
  assert.deepEqual(current.settings, { autoOpen: false, custom: 'keep-me' });
  // 替换保留导入文件的实体 ID（用于恢复备份的语义）
  assert.deepEqual(current.passages, incoming.data.passages);
  assert.deepEqual(current.commentaries, incoming.data.commentaries);
  // 替换后再次导出，数据应与导入文件一致
  const reexport = buildExportPayload(current, { type: 'all' }, { now: fixedNow() }).payload;
  assert.deepEqual(reexport.data.passages, incoming.data.passages);
  assert.deepEqual(reexport.data.commentaries, incoming.data.commentaries);
  assert.deepEqual(reexport.data.notes, incoming.data.notes);
});

test('规范化后的导入文件可直接用于替换空工作台；scope 缺失时给出兜底标签', () => {
  const source = fixture();
  const payload = JSON.parse(JSON.stringify(buildExportPayload(source, { type: 'work', work: '性自命出' }).payload));
  delete payload.scope;
  const incoming = validateDatabaseExport(payload);
  assert.equal(incoming.scope.type, 'custom');
  assert.equal(incoming.scope.label, '共 2 句');
  const target = createEmptyData();
  const summary = applyDatabaseImport(target, incoming.data, 'replace');
  assert.equal(summary.added.passages, 2);
  assert.equal(summarizeData(target).commentaries, 1);
  assert.equal(summarizeData(target).notes, 1);
  assert.throws(() => applyDatabaseImport(createEmptyData(), incoming.data, 'invalid'), /未知的导入方式/);
});

test('describeDataGroups 与 summarizeData 供界面预览范围与计数', () => {
  const data = fixture();
  assert.deepEqual(describeDataGroups(data), ['《道德经》· 第一章（3 句）', '《道德经》· 第二章（1 句）', '《性自命出》· 性自命出（2 句）']);
  assert.deepEqual(summarizeData(data), { works: 2, passages: 6, editions: 3, readings: 7, commentaries: 4, notes: 4 });
  const normalized = normalizeData(data);
  assert.equal(summarizeData(normalized).passages, 6);
});
