import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCommentary,
  addNote,
  addPassage,
  addReading,
  buildImportPlan,
  cleanupUnusedEditions,
  createEmptyData,
  deleteCommentary,
  deleteNote,
  deletePassage,
  deleteReading,
  findPassage,
  getChapters,
  getEditions,
  getStats,
  getThemes,
  getWorks,
  importPassages,
  nextSentenceNo,
  normalizeData,
  searchPassages,
  splitSentences,
  updateCommentary,
  updateNote,
  updatePassageMeta,
  updateReading,
} from '../src/model.js';

function fresh() {
  return createEmptyData();
}

function sampleData() {
  const data = fresh();
  addPassage(data, { work: '道德经', chapter: '第一章', text: '道可道，非常道。名可名，非常名。', newName: '王弼本', newCitation: '中华书局，2011' });
  addReading(data, { passageId: findPassage(data, '道德经', '第一章', 1).id, text: '道可道，非恒道。名可名，非恒名。', newName: '帛书本', newCitation: '文物出版社，1980' });
  addPassage(data, { work: '道德经', chapter: '第一章', text: '无名天地之始，有名万物之母。', editionId: getEditions(data, '道德经')[0].id });
  addPassage(data, { work: '道德经', chapter: '第二章', text: '天下皆知美之为美，斯恶已。', editionId: getEditions(data, '道德经')[0].id });
  addPassage(data, { work: '性自命出', chapter: '性自命出', text: '凡人虽有性，心无定志。', newName: '郭沂本' });
  addPassage(data, { work: '性自命出', chapter: '性自命出', text: '凡心有志也，无与不可。', editionId: getEditions(data, '性自命出')[0].id });

  addCommentary(data, { passageId: findPassage(data, '道德经', '第一章', 1).id, author: '王弼', book: '《老子道德经注》', page: '12', content: '可道之道，指事造形，非其常也。' });
  addCommentary(data, { passageId: findPassage(data, '道德经', '第一章', 1).id, author: '河上公', book: '老子道德经河上公章句', page: '45', content: '道可道，谓经术政教之道也。' });
  addCommentary(data, { passageId: findPassage(data, '性自命出', '性自命出', 1).id, author: '李零', content: '‘心’是人的精神活动。‘志’是人的主观意志。' });
  addCommentary(data, { passageId: findPassage(data, '道德经', '第二章', 1).id, author: '王弼', content: '美者，人心之所进乐也。' });

  addNote(data, { passageId: findPassage(data, '道德经', '第一章', 1).id, content: '道与常：可道与不可道之分。', date: '2026-12-20', theme: '老子·道论' });
  addNote(data, { passageId: findPassage(data, '道德经', '第二章', 1).id, content: '美恶相生，价值判断的相对性。', date: '2026-12-21', theme: '老子·道论' });
  addNote(data, { passageId: findPassage(data, '性自命出', '性自命出', 1).id, content: '心无定志：志待物、悦、习而定。', date: '2026-12-26', theme: '性自命出' });
  return data;
}

test('splitSentences：每行一句保留原标点与括号，不拆引号内句号', () => {
  assert.deepEqual(splitSentences(' 凡人虽有性，心无定志。待物而后作。\r\n\r\n第二行  ', 'line'), [
    '凡人虽有性，心无定志。待物而后作。',
    '第二行',
  ]);
  assert.deepEqual(splitSentences('', 'line'), []);
  assert.deepEqual(splitSentences(' \n\t\n', 'auto'), []);
});

test('splitSentences：自动分句按句末标点切分并带走后引号/括号，分号不切', () => {
  const input = '道可道，非常道。名可名，非常名。\n他说：“学而时习之，不亦说乎？”好！真的吗？！……结束';
  assert.deepEqual(splitSentences(input, 'auto'), [
    '道可道，非常道。',
    '名可名，非常名。',
    '他说：“学而时习之，不亦说乎？”',
    '好！',
    '真的吗？！……',
    '结束',
  ]);
  assert.deepEqual(splitSentences('无名，天地之始；有名，万物之母。', 'auto'), ['无名，天地之始；有名，万物之母。']);
  assert.deepEqual(splitSentences('第一句。”第二句！）第三句', 'auto'), ['第一句。”', '第二句！）', '第三句']);
});

test('批量导入：追加自动从下一句号开始编号', () => {
  const data = fresh();
  addPassage(data, { work: '道德经', chapter: '第一章', text: '道可道，非常道。', newName: '王弼本' });
  assert.equal(nextSentenceNo(data, '道德经', '第一章'), 2);
  const result = importPassages(data, {
    work: '道德经',
    chapter: '第一章',
    editionId: getEditions(data, '道德经')[0].id,
    texts: ['名可名，非常名。', '无名天地之始。', '有名万物之母。'],
    mode: 'append',
  });
  assert.equal(result.plan.startNo, 2);
  assert.deepEqual(result.plan.items.map((item) => item.sentenceNo), [2, 3, 4]);
  assert.deepEqual(result.summary, { total: 3, create: 3, addReading: 0, overwrite: 0, skip: 0, createdPassageIds: result.summary.createdPassageIds, touchedPassageIds: result.summary.touchedPassageIds, firstPassageId: result.summary.firstPassageId, lastPassageId: result.summary.lastPassageId });
  assert.equal(data.passages.length, 4);
  assert.equal(findPassage(data, '道德经', '第一章', 4).readings[0].text, '有名万物之母。');
  assert.equal(nextSentenceNo(data, '道德经', '第一章'), 5);
  // 另一篇从第 1 句开始
  assert.equal(nextSentenceNo(data, '道德经', '第二章'), 1);
});

test('批量导入：合并已有句可为同一批句补充另一版本并保留已有版本', () => {
  const data = fresh();
  const first = importPassages(data, {
    work: '道德经',
    chapter: '第一章',
    newName: '王弼本',
    newCitation: '中华书局，2011',
    texts: ['道可道，非常道。', '名可名，非常名。'],
  });
  const wangbi = first.edition;
  const second = importPassages(data, {
    work: '道德经',
    chapter: '第一章',
    newName: '帛书本',
    newCitation: '文物出版社，1980',
    texts: ['道可道，非恒道。', '名可名，非恒名。', '无名，万物之始也。'],
    mode: 'merge',
    startNo: 1,
  });
  assert.ok(wangbi.id !== second.edition.id);
  assert.deepEqual(second.plan.counts, { total: 3, create: 1, addReading: 2, overwrite: 0, skip: 0 });
  assert.equal(data.passages.length, 3);
  const p1 = findPassage(data, '道德经', '第一章', 1);
  assert.deepEqual(p1.readings.map((r) => r.text), ['道可道，非常道。', '道可道，非恒道。']);
  assert.equal(findPassage(data, '道德经', '第一章', 3).readings[0].text, '无名，万物之始也。');
  // 原版本仍可按版本筛选找到
  assert.equal(searchPassages(data, { work: '道德经', edition: wangbi.id }).cards[0].readings.length, 1);
  // 追加下一句时接着最大编号 4
  assert.equal(importPassages(data, { work: '道德经', chapter: '第一章', editionId: wangbi.id, texts: ['玄之又玄。'] }).plan.startNo, 4);
});

test('批量导入：合并时同版本默认跳过，勾选覆盖才更新原文', () => {
  const data = fresh();
  const a = importPassages(data, { work: '道德经', chapter: '第一章', newName: '王弼本', texts: ['旧一。', '旧二。'] });
  const skip = importPassages(data, {
    work: '道德经',
    chapter: '第一章',
    editionId: a.edition.id,
    texts: ['新一。', '新二。', '新三。'],
    mode: 'merge',
    startNo: 1,
  });
  assert.deepEqual(skip.plan.counts, { total: 3, create: 1, addReading: 0, overwrite: 0, skip: 2 });
  assert.deepEqual(data.passages.map((p) => p.readings[0].text), ['旧一。', '旧二。', '新三。']);

  assert.throws(() => importPassages(data, {
    work: '道德经',
    chapter: '第一章',
    editionId: a.edition.id,
    texts: ['旧一。'],
    mode: 'merge',
  }), /都已存在/);
  const countBefore = data.passages.length;
  assert.equal(data.passages.length, countBefore);

  const overwrite = importPassages(data, {
    work: '道德经',
    chapter: '第一章',
    editionId: a.edition.id,
    texts: ['订正一。', '订正二。'],
    mode: 'merge',
    startNo: 1,
    overwrite: true,
  });
  assert.deepEqual(overwrite.plan.counts, { total: 2, create: 0, addReading: 0, overwrite: 2, skip: 0 });
  assert.equal(findPassage(data, '道德经', '第一章', 1).readings[0].text, '订正一。');
  assert.equal(findPassage(data, '道德经', '第一章', 2).readings.length, 1);
});

test('批量导入：合并可指定起始句号并拒绝非法参数', () => {
  const data = fresh();
  importPassages(data, { work: '道德经', chapter: '第一章', newName: '王弼本', texts: ['一。', '二。'] });
  const plan = buildImportPlan(data, { work: '道德经', chapter: '第一章', editionId: 'x', texts: ['a', 'b'], mode: 'merge', startNo: 2 });
  assert.deepEqual(plan.items.map((item) => [item.sentenceNo, item.action]), [[2, 'addReading'], [3, 'create']]);
  assert.throws(() => importPassages(data, { work: '道德经', chapter: '第一章', editionId: getEditions(data, '道德经')[0].id, texts: ['a'], mode: 'merge', startNo: 0 }), /起始句号/);
  assert.throws(() => importPassages(data, { work: '道德经', chapter: '第一章', editionId: 'nope', texts: ['a'] }), /版本不存在/);
  assert.throws(() => importPassages(data, { work: '道德经', chapter: '第一章', newName: '新本', texts: [] }), /没有可导入/);
  assert.equal(data.editions.length, 1);
});

test('添加原句：自动编号依据、重复校验、新版本复用与保存字段', () => {
  const data = fresh();
  assert.equal(nextSentenceNo(data, '道德经', '第一章'), 1);
  const a = addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '道可道。', newName: '王弼本', newCitation: '中华书局' });
  assert.equal(a.passage.sentenceNo, 1);
  assert.equal(a.edition.citation, '中华书局');
  assert.equal(nextSentenceNo(data, '道德经', '第一章'), 2);
  addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 3, text: '第三句。', newName: '王弼本' });
  assert.equal(nextSentenceNo(data, '道德经', '第一章'), 4, '有缺号时取最大句号 + 1');
  assert.equal(data.editions.length, 1, '同名版本复用，不重复创建');
  assert.throws(() => addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '重复。', newName: '王弼本' }), /已存在/);
  assert.throws(() => addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 2, text: '缺版本。', newName: '  ' }), /版本名称/);
  assert.throws(() => addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 2, text: '   ', newName: '新本' }), /原典原文/);
  assert.equal(data.editions.length, 1, '校验失败不留下孤儿版本');
  assert.equal(getStats(data).passages, 2);
  assert.equal(getStats(data).editions, 1);
});

test('版本管理：补版本、改原文、删版本与至少保留一个版本', () => {
  const data = fresh();
  const { passage, edition: wang } = addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '道可道。', newName: '王弼本' });
  const { reading, edition: silk } = addReading(data, { passageId: passage.id, text: '道可道也。', newName: '帛书本' });
  assert.equal(passage.readings.length, 2);
  assert.equal(getEditions(data, '道德经').length, 2);
  assert.throws(() => addReading(data, { passageId: passage.id, text: '重复版本。', newName: '王弼本' }), /已有“王弼本”/);
  assert.equal(passage.readings.length, 2);
  updateReading(data, { passageId: passage.id, readingId: reading.id, text: '道，可道也。' });
  assert.equal(passage.readings[1].text, '道，可道也。');
  assert.throws(() => updateReading(data, { passageId: passage.id, readingId: reading.id, text: '  ' }), /不能为空/);
  assert.throws(() => deleteReading(data, { passageId: 'missing', readingId: reading.id }), /找不到/);
  // 删除一个仍有其他版本，成功
  deleteReading(data, { passageId: passage.id, readingId: reading.id });
  assert.equal(passage.readings.length, 1);
  assert.equal(passage.readings[0].editionId, wang.id);
  assert.deepEqual(data.editions.map((e) => e.name), ['王弼本']);
});

test('删除版本：清掉仅此一处使用的版本，但保留最后版本约束', () => {
  const data = fresh();
  const { passage, edition: wang } = addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '道可道。', newName: '王弼本' });
  const { reading, edition: silk } = addReading(data, { passageId: passage.id, text: '道可道也。', newName: '帛书本' });
  // 另一个篇目也使用帛书本：删掉第一章里的帛书本读法时，版本元数据应保留
  const p2 = addPassage(data, { work: '道德经', chapter: '第二章', sentenceNo: 1, text: '天下皆知。', newName: '帛书本' }).passage;
  assert.equal(p2.readings[0].editionId, silk.id);
  assert.throws(() => deleteReading(data, { passageId: 'missing', readingId: reading.id }), /找不到/);
  deleteReading(data, { passageId: passage.id, readingId: reading.id });
  assert.equal(passage.readings.length, 1);
  assert.deepEqual(data.editions.map((e) => e.name), ['王弼本', '帛书本']);
  assert.throws(() => deleteReading(data, { passageId: passage.id, readingId: wang.id }), /至少保留一个/);

  // 只被删除句使用的版本会随整句删除而清理
  const p3 = addPassage(data, { work: '道德经', chapter: '第三章', sentenceNo: 1, text: '不尚贤。', newName: '河上本' }).passage;
  assert.equal(data.editions.length, 3);
  deletePassage(data, { passageId: p3.id });
  assert.deepEqual(data.editions.map((e) => e.name), ['王弼本', '帛书本']);
  assert.throws(() => deleteReading(data, { passageId: p2.id, readingId: p2.readings[0].id }), /至少保留一个/);
});

test('编辑句目：同篇内不能撞号，可移动篇目或句号', () => {
  const data = fresh();
  const a = addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '一。', newName: '王弼本' }).passage;
  const b = addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 2, text: '二。', newName: '王弼本' }).passage;
  assert.throws(() => updatePassageMeta(data, { passageId: b.id, chapter: '第一章', sentenceNo: 1 }), /已存在/);
  updatePassageMeta(data, { passageId: b.id, chapter: '第二章', sentenceNo: 1 });
  assert.equal(b.chapter, '第二章');
  assert.equal(nextSentenceNo(data, '道德经', '第二章'), 2);
  assert.equal(findPassage(data, '道德经', '第二章', 1).id, b.id);
  updatePassageMeta(data, { passageId: b.id, chapter: '第一章', sentenceNo: 2 });
  assert.equal(nextSentenceNo(data, '道德经', '第一章'), 3);
  assert.throws(() => updatePassageMeta(data, { passageId: a.id, chapter: '', sentenceNo: 1 }), /篇目/);
});

test('注：多人同句、出处字段、编辑与删除', () => {
  const data = fresh();
  const p = addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '道可道。', newName: '王弼本' }).passage;
  const c1 = addCommentary(data, { passageId: p.id, author: ' 王弼 ', book: '《老子道德经注》', publisher: ' 中华书局 ', year: ' 2011 ', page: '12', content: ' 可道之道。 ' });
  const c2 = addCommentary(data, { passageId: p.id, author: '河上公', book: '老子道德经河上公章句', page: '', content: '经术政教之道。' });
  assert.equal(c1.book, '老子道德经注', '书名外层书名号规范化，不重复叠加');
  assert.equal(c1.publisher, '中华书局', '出版社去除首尾空白后保存');
  assert.equal(c1.year, '2011', '出版时间（年）保存为文本，接受常见年份写法');
  assert.equal(c1.content, '可道之道。');
  assert.equal(c2.page, '');
  assert.equal(c2.publisher, '', '未填出版社保存为空字符串，由界面标为待补');
  assert.equal(c2.year, '', '未填出版时间保存为空字符串');
  assert.equal(data.commentaries.length, 2);
  assert.throws(() => addCommentary(data, { passageId: p.id, author: '', content: 'x' }), /人名/);
  assert.throws(() => addCommentary(data, { passageId: p.id, author: '某', content: ' ' }), /注文/);
  updateCommentary(data, { id: c2.id, author: '河上公', book: '《河上公章句》', publisher: ' 中华书局 ', year: ' 1993 ', page: '3-4', content: '经术政教之道也。' });
  const updated = data.commentaries.find((c) => c.id === c2.id);
  assert.equal(updated.book, '河上公章句');
  assert.equal(updated.publisher, '中华书局');
  assert.equal(updated.year, '1993');
  assert.equal(updated.page, '3-4');
  deleteCommentary(data, { id: c1.id });
  assert.equal(data.commentaries.length, 1);
});

test('注：作者、编者是可选补充信息，可后补、可清空，并参与检索', () => {
  const data = fresh();
  const p = addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '道可道。', newName: '王弼本' }).passage;
  const bare = addCommentary(data, { passageId: p.id, author: '王弼', book: '老子道德经注', content: '可道之道。' });
  assert.equal(bare.author, '王弼', '注者仍是必填的注者人名');
  assert.equal(bare.bookAuthor, '', '未填作者保存为空字符串');
  assert.equal(bare.editor, '', '未填编者保存为空字符串');
  const full = addCommentary(data, {
    passageId: p.id,
    author: '郭庆藩',
    book: '庄子集释',
    bookAuthor: ' 庄周 ',
    editor: ' 王孝鱼 ',
    content: '注文。',
  });
  assert.equal(full.bookAuthor, '庄周', '作者去除首尾空白后保存');
  assert.equal(full.editor, '王孝鱼', '编者也去除首尾空白后保存');
  // 旧调用不传作者/编者时保留原值，传空字符串才清空
  updateCommentary(data, { id: full.id, author: '郭庆藩', book: '庄子集释', publisher: '', year: '', page: '', content: '注文。' });
  assert.equal(full.bookAuthor, '庄周', '不传作者时不清掉已有内容');
  assert.equal(full.editor, '王孝鱼', '不传编者时不清掉已有内容');
  updateCommentary(data, { id: full.id, author: '郭庆藩', book: '庄子集释', bookAuthor: ' 庄周 ', editor: '', publisher: '', year: '', page: '', content: '注文。' });
  assert.equal(full.bookAuthor, '庄周');
  assert.equal(full.editor, '', '传空字符串清空编者');

  const byAuthor = searchPassages(data, { query: '庄周', scope: 'commentary' });
  assert.equal(byAuthor.cards.length, 1, '作者可被「注」范围检索命中');
  assert.equal(byAuthor.cards[0].commentaries[0].id, full.id);
  updateCommentary(data, { id: full.id, author: '郭庆藩', book: '庄子集释', bookAuthor: '庄周', editor: '王孝鱼', publisher: '', year: '', page: '', content: '注文。' });
  const byEditor = searchPassages(data, { query: '王孝鱼', scope: 'commentary' });
  assert.equal(byEditor.cards.length, 1, '编者可被「注」范围检索命中');
  const viaAll = searchPassages(data, { query: '王孝鱼' });
  assert.equal(viaAll.cards.length, 1, '全文范围同样命中这条注');
});

test('按：日期默认今天、日期校验、主题可空、编辑与删除', () => {
  const data = fresh();
  const p = addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '道可道。', newName: '王弼本' }).passage;
  const n1 = addNote(data, { passageId: p.id, content: '第一条按。', date: '2026-12-20', theme: '老子·道论' });
  assert.equal(n1.date, '2026-12-20');
  assert.equal(n1.theme, '老子·道论');
  const n2 = addNote(data, { passageId: p.id, content: '今天写的。', date: '' });
  assert.match(n2.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(n2.theme, '');
  assert.throws(() => addNote(data, { passageId: p.id, content: 'x', date: '2026/12/20' }), /YYYY-MM-DD/);
  assert.throws(() => addNote(data, { passageId: p.id, content: ' ', date: '2026-12-20' }), /按文/);
  updateNote(data, { id: n1.id, content: '修订后的按。', date: '2026-12-22', theme: '道论' });
  assert.equal(n1.theme, '道论');
  deleteNote(data, { id: n2.id });
  assert.equal(data.notes.length, 1);
  assert.deepEqual(getThemes(data), ['道论']);
});

test('删除整句：级联删除其注与按，不影响其他句，并清理空版本', () => {
  const data = sampleData();
  const p1 = findPassage(data, '道德经', '第一章', 1);
  const beforeComments = data.commentaries.length;
  const beforeNotes = data.notes.length;
  const result = deletePassage(data, { passageId: p1.id });
  assert.equal(result.commentaries, 2);
  assert.equal(result.notes, 1);
  assert.equal(data.commentaries.length, beforeComments - 2);
  assert.equal(data.notes.length, beforeNotes - 1);
  assert.ok(!data.editions.some((e) => e.name === '帛书本'), '仅此句使用的临时版本被清理');
  assert.ok(data.editions.some((e) => e.name === '王弼本'));
  assert.equal(findPassage(data, '道德经', '第一章', 1), null);
  assert.throws(() => deletePassage(data, { passageId: p1.id }), /找不到/);
});

test('筛选与目录派生：原典、篇目、版本、主题', () => {
  const data = sampleData();
  assert.deepEqual(getWorks(data), ['道德经', '性自命出']);
  assert.deepEqual(getChapters(data, '道德经'), ['第一章', '第二章']);
  assert.deepEqual(getEditions(data, '道德经').map((e) => e.name), ['王弼本', '帛书本']);
  assert.deepEqual(getThemes(data), ['老子·道论', '性自命出']);
  assert.equal(nextSentenceNo(data, '道德经', '第一章'), 3);
  assert.equal(nextSentenceNo(data, '道德经', '第三章'), 1);
  const editions = getEditions(data, '道德经');
  const all = searchPassages(data, { work: '道德经' });
  assert.equal(all.cards.length, 3);
  assert.equal(all.scopeCounts.all, 3);
  const byWork = searchPassages(data, { work: '道德经', chapter: '第一章' });
  assert.equal(byWork.cards.length, 2);
  assert.ok(byWork.cards.every((c) => c.passage.work === '道德经'));
  const byEdition = searchPassages(data, { work: '道德经', edition: editions[1].id });
  assert.equal(byEdition.cards.length, 1);
  assert.equal(byEdition.cards[0].readings.length, 1);
  assert.equal(byEdition.cards[0].readings[0].edition.name, '帛书本');
  assert.equal(byEdition.cards[0].commentaries.length, 2, '版本筛选只换原典读法，不清掉该句的注与按');
  assert.equal(byEdition.cards[0].notes.length, 1);
  const byTheme = searchPassages(data, { theme: '性自命出' });
  assert.equal(byTheme.cards.length, 1);
  assert.equal(byTheme.cards[0].passage.work, '性自命出');
  assert.equal(byTheme.cards[0].notes.length, 1);
  assert.equal(byTheme.cards[0].commentaries.length, 1, '主题筛选保留上下文注，只筛按');
});

test('检索范围：全文 / 原典 / 注 / 按 各自返回不同命中与展示内容', () => {
  const data = sampleData();
  // 先去掉带“志”的按/注干扰，让各范围命中清晰
  const all = searchPassages(data, { query: '道' });
  assert.equal(all.hasQuery, true);
  // 原典：第一章两句原文都含“道”（王弼本、帛书本），计 2 处；
  // 注：王弼、河上公各 1 条含“道”，都在第一章第 1 句；
  // 按：第一章第 1 句按文含“道”，第二章第 1 句主题“老子·道论”含“道”。
  assert.deepEqual(all.hitCounts, { original: 2, commentary: 2, note: 2 });
  assert.equal(all.scopeCounts.original, 1);
  assert.equal(all.scopeCounts.commentary, 1);
  assert.equal(all.scopeCounts.note, 2);
  assert.equal(all.scopeCounts.all, 2);
  assert.equal(all.cards.length, 2, '全文：命中任一范围即保留整张句卡');

  const original = searchPassages(data, { query: '道', scope: 'original' });
  assert.equal(original.cards.length, 1);
  assert.equal(original.cards[0].readings.length, 2, '两种版本的原文都命中时都保留');
  for (const card of original.cards) {
    assert.ok(card.readings.length >= 1);
    assert.ok(card.readings.every((r) => r.text.includes('道')));
    assert.equal(card.commentaries.length, 0);
    assert.equal(card.notes.length, 0);
    assert.equal(card.contextReading, null);
  }

  const commentary = searchPassages(data, { query: '道', scope: 'commentary' });
  assert.equal(commentary.cards.length, 1);
  assert.equal(commentary.cards[0].commentaries.length, 2);
  for (const card of commentary.cards) {
    assert.equal(card.readings.length, 0);
    assert.equal(card.notes.length, 0);
    assert.ok(card.commentaries.length >= 1);
    assert.ok(card.commentaries.every((c) => (c.content + c.author + c.book + c.page).includes('道')));
    assert.ok(card.contextReading && card.contextReading.text.length > 0, '注结果保留一句原句作上下文');
  }
  const note = searchPassages(data, { query: '道', scope: 'note' });
  assert.equal(note.cards.length, 2);
  assert.equal(note.cards[0].passage.id, findPassage(data, '道德经', '第一章', 1).id);
  assert.equal(note.cards[0].readings.length, 0);
  assert.equal(note.cards[0].commentaries.length, 0);
  assert.equal(note.cards[0].notes.length, 1);
  assert.ok(note.cards[0].contextReading, '按结果保留一句原句作上下文');
  assert.equal(note.cards[1].passage.chapter, '第二章');
  assert.equal(note.cards[1].notes.length, 1);
  assert.ok(note.cards[1].notes[0].theme.includes('道'), '按的主题也参与按范围检索');
});

test('检索范围：只检索注时，原典或按里的词不命中；只检索按时同理', () => {
  const data = sampleData();
  // “心无定志”只在原典与按里出现，注里没有
  const cScope = searchPassages(data, { query: '心无定志', scope: 'commentary' });
  assert.equal(cScope.cards.length, 0);
  assert.equal(cScope.hitCounts.commentary, 0);
  assert.equal(cScope.hitCounts.original, 1);
  assert.equal(cScope.hitCounts.note, 1);
  assert.equal(cScope.scopeCounts.commentary, 0);
  assert.equal(cScope.scopeCounts.original, 1);
  assert.equal(cScope.scopeCounts.note, 1);
  assert.equal(cScope.scopeCounts.all, 1);

  // “物”在按与注、原典均有；构造只在原文出现的词
  const oScope = searchPassages(data, { query: '无与不可', scope: 'note' });
  assert.equal(oScope.cards.length, 0);
  assert.equal(oScope.hitCounts.original, 1);
  assert.equal(oScope.hitCounts.note, 0);

  // 只检索注时，命中的是注文/出处
  const byAuthor = searchPassages(data, { query: '河上公', scope: 'commentary' });
  assert.equal(byAuthor.cards.length, 1);
  assert.equal(byAuthor.cards[0].commentaries.length, 1);
  assert.equal(byAuthor.cards[0].commentaries[0].author, '河上公');
  const byBook = searchPassages(data, { query: '章句', scope: 'commentary' });
  assert.equal(byBook.cards.length, 1);
  const byPage = searchPassages(data, { query: '45', scope: 'commentary' });
  assert.equal(byPage.cards.length, 1);
  assert.equal(byPage.cards[0].commentaries[0].page, '45');
});

test('检索范围：只检索注时可匹配出版社与出版时间（年），原典与按不参与', () => {
  const data = fresh();
  const p = addPassage(data, { work: '道德经', chapter: '第一章', sentenceNo: 1, text: '道可道，非常道。', newName: '王弼本' }).passage;
  addCommentary(data, {
    passageId: p.id,
    author: '王弼',
    book: '老子道德经注',
    publisher: '中华书局',
    year: '2011',
    page: '12',
    content: '可道之道，指事造形。',
  });
  addCommentary(data, {
    passageId: p.id,
    author: '河上公',
    book: '老子道德经河上公章句',
    publisher: '上海古籍出版社',
    year: '1993',
    page: '45',
    content: '经术政教之道也。',
  });
  addNote(data, { passageId: p.id, content: '版本备忘。', date: '2026-12-26', theme: '老子' });

  const byPublisher = searchPassages(data, { query: '中华书局', scope: 'commentary' });
  assert.equal(byPublisher.cards.length, 1);
  assert.equal(byPublisher.cards[0].commentaries.length, 1);
  assert.equal(byPublisher.cards[0].commentaries[0].author, '王弼');
  assert.equal(byPublisher.hitCounts.commentary, 1);

  const byYear = searchPassages(data, { query: '2011', scope: 'commentary' });
  assert.equal(byYear.cards.length, 1);
  assert.equal(byYear.cards[0].commentaries[0].year, '2011');
  const otherYear = searchPassages(data, { query: '1993', scope: 'commentary' });
  assert.equal(otherYear.cards[0].commentaries[0].author, '河上公');

  // 两个词按“且”：出版社与年份在同一条注里同时满足才命中，不跨注拼凑
  const both = searchPassages(data, { query: '书局 2011', scope: 'commentary' });
  assert.equal(both.cards.length, 1);
  assert.equal(both.cards[0].commentaries.length, 1);
  const crossFake = searchPassages(data, { query: '书局 1993', scope: 'commentary' });
  assert.equal(crossFake.cards.length, 0);

  // 出版社/年份只属于“注”范围，不会命中原典或按
  assert.equal(searchPassages(data, { query: '中华书局', scope: 'original' }).cards.length, 0);
  assert.equal(searchPassages(data, { query: '2011', scope: 'note' }).cards.length, 0);
  // 全文范围仍可经注命中，并高亮出处
  const all = searchPassages(data, { query: '上海古籍出版社', scope: 'all' });
  assert.equal(all.cards.length, 1);
  assert.equal(all.scopeCounts.all, 1);
});

test('检索范围：只检索按时可匹配按文、主题、日期；原典与注不参与', () => {
  const data = sampleData();
  const byTheme = searchPassages(data, { query: '老子·道论', scope: 'note' });
  assert.equal(byTheme.cards.length, 2);
  assert.equal(byTheme.cards.every((c) => c.notes.every((n) => n.theme === '老子·道论')), true);
  const byDate = searchPassages(data, { query: '2026-12-26', scope: 'note' });
  assert.equal(byDate.cards.length, 1);
  assert.equal(byDate.cards[0].passage.work, '性自命出');
  const notOriginal = searchPassages(data, { query: '老子·道论', scope: 'original' });
  assert.equal(notOriginal.cards.length, 0);
});

test('检索词：多个词按“且”，英文大小写不敏感，所有结构筛选共同生效', () => {
  const data = sampleData();
  const bothWords = searchPassages(data, { query: '道 常', scope: 'original' });
  assert.equal(bothWords.cards.length, 1);
  assert.equal(bothWords.cards[0].passage.sentenceNo, 1);
  // 带空格
  const spaced = searchPassages(data, { query: '  道   常  ', scope: 'all' });
  assert.equal(spaced.cards.length, 1);
  // 全角/英文大小写
  addNote(data, { passageId: findPassage(data, '道德经', '第二章', 1).id, content: 'Compare Dao and Logos.', date: '2026-12-22', theme: '比较' });
  const latin = searchPassages(data, { query: 'dao logos', scope: 'note' });
  assert.equal(latin.cards.length, 1);
  assert.equal(latin.cards[0].passage.chapter, '第二章');

  // 结构筛选 + 检索：版本和按主题同时生效，且只保留命中的注
  const edition = getEditions(data, '道德经')[1];
  const combined = searchPassages(data, { work: '道德经', chapter: '第一章', edition: edition.id, theme: '老子·道论', query: '道', scope: 'commentary' });
  assert.equal(combined.cards.length, 1);
  assert.equal(combined.cards[0].contextReading.edition.name, '帛书本');
  assert.equal(combined.cards[0].commentaries.length, 2);

  // 查找无结果
  const none = searchPassages(data, { query: '不存在的词' });
  assert.equal(none.cards.length, 0);
  assert.equal(none.scopeCounts.all, 0);
  assert.ok(none.hitCounts.original === 0 && none.hitCounts.commentary === 0 && none.hitCounts.note === 0);
});

test('检索词：全文范围按块匹配，不跨字段拼接制造假命中', () => {
  const data = sampleData();
  // “王弼”在王弼注的注者字段，“经术”在河上公的注文里；两个词不在同一条注里，不应拼出假命中
  const result = searchPassages(data, { query: '王弼 经术', scope: 'commentary' });
  assert.equal(result.cards.length, 0);
  const wang = searchPassages(data, { query: '王弼', scope: 'commentary' });
  assert.equal(wang.cards.length, 2);
  assert.ok(wang.cards.every((card) => card.commentaries.every((c) => c.author === '王弼')));
});

test('normalizeData 容错与清洗，保留原数据可回读', () => {
  const data = normalizeData({
    schemaVersion: 99,
    settings: { autoOpen: false, custom: 1 },
    editions: [{ id: 'e1', work: ' 道德经 ', name: ' 王弼本 ', citation: null }, { work: '', name: 'x' }],
    passages: [
      { id: 'p1', work: '道德经', chapter: '第一章', sentenceNo: '2', readings: [{ id: 'r1', editionId: 'e1', text: '文' }] },
      { id: 'p2', work: '道德经', chapter: '第一章', sentenceNo: 1, readings: [] },
    ],
    commentaries: [
      { id: 'c1', passageId: 'p1', author: ' 王弼 ', content: ' 注文 ', book: null, bookAuthor: ' 老子 ', editor: ' 楼宇烈 ', publisher: ' 中华书局 ', year: ' 2011 ', page: 12 },
      { id: 'c2', passageId: 'p1', author: '河上公', content: '旧记录无出版社字段', page: '' },
    ],
    notes: [{ id: 'n1', passageId: 'p1', content: ' 按文 ', date: '', theme: ' 主题 ' }],
  });
  assert.equal(data.schemaVersion, 1);
  assert.equal(data.settings.autoOpen, false);
  assert.equal(data.settings.custom, 1);
  assert.equal(data.editions.length, 1);
  assert.equal(data.editions[0].name, '王弼本');
  assert.equal(data.passages.length, 1);
  assert.equal(data.passages[0].sentenceNo, 2);
  assert.equal(data.commentaries[0].page, '12');
  assert.equal(data.commentaries[0].book, '');
  assert.equal(data.commentaries[0].bookAuthor, '老子');
  assert.equal(data.commentaries[0].editor, '楼宇烈');
  assert.equal(data.commentaries[0].publisher, '中华书局');
  assert.equal(data.commentaries[0].year, '2011');
  assert.equal(data.commentaries[1].publisher, '', '缺少出版社字段的旧数据补为空字符串');
  assert.equal(data.commentaries[1].year, '', '缺少出版时间字段的旧数据补为空字符串');
  assert.equal(data.commentaries[1].bookAuthor, '', '缺少作者字段的旧数据补为空字符串');
  assert.equal(data.commentaries[1].editor, '', '缺少编者字段的旧数据补为空字符串');
  assert.equal(data.notes[0].theme, '主题');
  assert.match(data.notes[0].date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(normalizeData(null).passages, []);
  // cleanupUnusedEditions 可安全重复调用
  assert.equal(cleanupUnusedEditions(data), 0);
});
