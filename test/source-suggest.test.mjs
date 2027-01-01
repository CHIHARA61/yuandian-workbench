import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOURCE_FIELDS,
  buildSourceIndex,
  comboFieldWrites,
  getRecentSourceValues,
  getSourceSuggestions,
  normalizeSourceValue,
} from '../src/source-suggest.js';

const c = (author, book, publisher, year) => ({ author, book, publisher, year });

const samples = [
  c('朱熹', '四书章句集注', '中华书局', '2011'),
  c('朱熹', '四书章句集注', '中华书局', '1983'),
  c('朱熹', '楚辞集注', '上海古籍出版社', '1979'),
  c('郭沂', '郭店竹简与先秦学术思想', '上海教育出版社', '2001'),
  c('朱熹', '四书章句集注', '中华书局', '2011'),
  c('小猪', '小猪的书', '', '1'),
  c('李零', '', '', ''),
  c('', '', '生活·读书·新知三联书店', ''),
];

const index = buildSourceIndex(samples);
const ask = (field, values, options) => getSourceSuggestions(index, { field, values }, options);
const comboSummary = (items) => items.filter((i) => i.kind === 'combo').map((i) => i.values);

test('归一化：去空白、统一全半角与大小写、忽略书名号，只用于匹配', () => {
  assert.equal(normalizeSourceValue('  中华书局 '), '中华书局');
  assert.equal(normalizeSourceValue('《四书章句集注》'), '四书章句集注');
  assert.equal(normalizeSourceValue('ＡＢＣ　2011'), 'abc2011');
  assert.equal(normalizeSourceValue('四书 章句 集注'), '四书章句集注');
  assert.equal(normalizeSourceValue(''), '');
  assert.equal(normalizeSourceValue(null), '');
});

test('索引：核心四项齐全的注进入组合；按归一化六项去重计数并保留最近写法', () => {
  assert.deepEqual(SOURCE_FIELDS, ['author', 'book', 'bookAuthor', 'editor', 'publisher', 'year']);
  assert.equal(index.combos.length, 4, '四条不同的完整出处（2011 版的重复注合并）');
  const fourBooks = index.combos.find((item) => item.values.year === '2011' && item.values.book === '四书章句集注');
  assert.equal(fourBooks.count, 2, '同一条完整出处被两条注使用，计数为 2');
  assert.equal(fourBooks.values.bookAuthor, '', '旧注没有作者字段时组合里作者为空');
  assert.equal(fourBooks.values.editor, '', '旧注没有编者字段时组合里编者为空');
  assert.equal(index.combos.some((item) => item.values.author === '小猪'), false, '缺出版社的半成品不进入组合');
  assert.equal(index.combos.some((item) => item.values.author === '李零'), false, '只有作者的不进入组合');
  assert.equal(index.combos.some((item) => item.values.author === ''), false, '缺作者的不进入组合');
});

test('索引：写法差异归一后算同一组合；相同归一值的单字段去重并计次', () => {
  const dup = buildSourceIndex([
    c('朱熹', '《四书章句集注》', '中华书局', '2011'),
    c('朱熹', '四书章句集注', ' 中华书局 ', '2011'),
  ]);
  assert.equal(dup.combos.length, 1);
  assert.equal(dup.combos[0].count, 2);
  assert.equal(dup.combos[0].values.book, '四书章句集注', '显示写法用最近一条，且不带外层书名号');
  assert.equal(dup.combos[0].values.publisher, '中华书局');
  assert.equal(dup.singles.author.get('朱熹').count, 2);
});

test('索引：单字段记录全部已有非空值；空输入与非数组不报错', () => {
  assert.deepEqual(
    [...index.singles.author.values()].map((item) => item.value).sort(),
    ['小猪', '朱熹', '李零', '郭沂'].sort(),
  );
  assert.deepEqual(
    [...index.singles.publisher.values()].map((item) => item.value).sort(),
    ['中华书局', '上海古籍出版社', '上海教育出版社', '生活·读书·新知三联书店'].sort(),
  );
  assert.deepEqual(buildSourceIndex().combos, []);
  assert.deepEqual(buildSourceIndex(null).combos, []);
  assert.deepEqual(buildSourceIndex([null, 1, {}]).combos, []);
  assert.deepEqual(buildSourceIndex([{}]).singles.author.size, 0);
});

test('出版社、出版时间在没有输入时不弹候选；只有空白不算输入；无效字段不联想', () => {
  const empty = { author: '', book: '', publisher: '', year: '' };
  for (const field of ['publisher', 'year']) {
    assert.deepEqual(ask(field, empty), [], `${field} 全空`);
    assert.deepEqual(ask(field, { ...empty, [field]: '   ' }), [], `${field} 只有空白`);
  }
  assert.deepEqual(ask('page', { ...empty, author: '朱熹' }), [], '非出处字段不联想');
});

test('空 focus 推荐注者/书名：按最近使用时间取去重后的前 5 个，全部是单字段候选', () => {
  const recentIndex = buildSourceIndex([
    { author: '甲', book: '书A', updatedAt: '2026-12-01T00:00:00Z' },
    { author: '乙', book: '书B', updatedAt: '2026-12-03T00:00:00Z' },
    { author: '丙', book: '', createdAt: '2026-12-05T00:00:00Z' },
    { author: '丁', book: '书A', updatedAt: '2026-12-02T00:00:00Z' },
    { author: '戊', book: '书C', updatedAt: '2026-12-04T00:00:00Z' },
    { author: '己', book: '书D', updatedAt: '2026-12-06T00:00:00Z' },
    { author: '庚', book: '书E', updatedAt: '2026-11-01T00:00:00Z' },
    { author: '甲', book: '', updatedAt: '2026-11-15T00:00:00Z' },
  ]);
  const empty = { author: '', book: '', publisher: '', year: '' };
  const authors = getSourceSuggestions(recentIndex, { field: 'author', values: empty });
  assert.deepEqual(authors.map((i) => i.value), ['己', '丙', '戊', '乙', '丁'], '7 个不同注者只取最近 5 个；丙用 createdAt，甲较新的那条记录决定其时间');
  assert.equal(authors.length, 5);
  assert.equal(authors.every((i) => i.kind === 'single' && i.field === 'author' && i.recent === true), true);
  assert.equal(authors.every((i) => i.values === undefined), true, '最近推荐不带其他字段，点选只会填当前字段');
  const books = getSourceSuggestions(recentIndex, { field: 'book', values: empty });
  assert.deepEqual(books.map((i) => i.value), ['书D', '书C', '书B', '书A', '书E'], '书名同样按最近使用排序；「书A」由两条注使用时只推荐一次');
  assert.equal(books.every((i) => i.kind === 'single' && i.field === 'book' && i.recent === true), true);
  assert.deepEqual(getSourceSuggestions(recentIndex, { field: 'publisher', values: empty }), [], '出版社空 focus 不推荐');
  assert.deepEqual(getSourceSuggestions(recentIndex, { field: 'year', values: empty }), [], '出版时间空 focus 不推荐');
  assert.deepEqual(getRecentSourceValues(recentIndex, 'author', 2).map((i) => i.value), ['己', '丙'], '可取更少条数');
  assert.deepEqual(getRecentSourceValues(recentIndex, 'publisher'), [], '低层函数也只提供注者、书名的最近值');
});

test('最近使用时间：取 updatedAt 与 createdAt 中较晚者；都缺失时按出现顺序靠后的在前', () => {
  const timed = buildSourceIndex([
    { author: '早建晚改', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-12-10T00:00:00Z' },
    { author: '早改晚建', createdAt: '2026-12-05T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' },
    { author: '无时间旧写法', updatedAt: 'not-a-date' },
  ]);
  assert.deepEqual(getRecentSourceValues(timed, 'author').map((i) => i.value), ['早建晚改', '早改晚建', '无时间旧写法']);
  const untimed = buildSourceIndex([{ author: '先' }, { author: '后' }, { author: '先' }]);
  assert.deepEqual(getRecentSourceValues(untimed, 'author').map((i) => i.value), ['先', '后'], '无时间时，最后出现「先」的那条更靠后，排在前面');
  const normalized = buildSourceIndex([
    { author: '朱熹', book: '《四书章句集注》', updatedAt: '2026-12-01T00:00:00Z' },
    { author: '朱熹', book: '四书章句集注', updatedAt: '2026-12-02T00:00:00Z' },
  ]);
  assert.deepEqual(getRecentSourceValues(normalized, 'author').map((i) => i.value), ['朱熹'], '注者去重');
  assert.deepEqual(getRecentSourceValues(normalized, 'book').map((i) => i.value), ['四书章句集注'], '书名归一后只推荐一次，显示不带外层书名号');
});

test('最近推荐只在当前字段为空且其他出处字段全空时出现；一旦有输入或上下文，仍走原有组合与单字段匹配', () => {
  const typed = ask('author', { author: '朱', book: '', publisher: '', year: '' });
  assert.equal(typed.length, 3);
  assert.equal(typed.every((i) => i.kind === 'combo' && i.recent === undefined), true, '有输入时给完整组合，不带最近推荐标记');
  const typedSingle = ask('author', { author: '小', book: '', publisher: '', year: '' });
  assert.equal(typedSingle.length, 1);
  assert.equal(typedSingle[0].kind, 'single');
  assert.equal(typedSingle[0].value, '小猪');
  assert.equal(typedSingle[0].recent, undefined, '输入后的单字段候选仍按原匹配规则，不带最近推荐标记');
  const withAuthorContext = ask('book', { author: '朱熹', book: '', publisher: '', year: '' });
  assert.equal(withAuthorContext.length, 3);
  assert.equal(withAuthorContext.every((i) => i.kind === 'combo' && i.recent === undefined), true, '作者已填、书名空时仍按该作者给完整组合，不改给全局最近书名');
  const recentIndex = buildSourceIndex([
    { author: '甲', book: '书A', updatedAt: '2026-12-02T00:00:00Z' },
    { author: '乙', book: '书B', updatedAt: '2026-12-01T00:00:00Z' },
  ]);
  const contextOnly = getSourceSuggestions(recentIndex, { field: 'book', values: { author: '甲', book: '', publisher: '', year: '' } });
  assert.deepEqual(contextOnly, [], '有作者上下文但没有完整出处时，不把全局最近书名当成该作者的书推荐');
});

test('输入作者片段：给出该作者的全部完整出处，按使用次数与匹配度排序，不预填任何字段', () => {
  const values = { author: '朱', book: '', publisher: '', year: '' };
  const before = JSON.stringify(values);
  const items = ask('author', values);
  assert.equal(JSON.stringify(values), before, '查询不修改输入值');
  const combos = comboSummary(items);
  assert.deepEqual(
    combos.map((v) => `${v.book}/${v.year}`),
    ['四书章句集注/2011', '楚辞集注/1979', '四书章句集注/1983'],
    '两条四书版本与一条楚辞都出现；最常用的 2011 版排第一，其余同为前缀匹配时最近出现的在前',
  );
  assert.equal(items.every((item) => item.kind === 'combo'), true, '完整组合已覆盖“朱熹”这个作者名，不再重复给单字段');
  assert.deepEqual(comboSummary(items).find((v) => v.year === '1979'), {
    author: '朱熹', book: '楚辞集注', bookAuthor: '', editor: '', publisher: '上海古籍出版社', year: '1979',
  });
});

test('输入完整作者名不会直接带出唯一书名；同作者多本书、多版本都保留', () => {
  const items = ask('author', { author: '朱熹', book: '', publisher: '', year: '' });
  assert.deepEqual(comboSummary(items).map((v) => v.year), ['2011', '1979', '1983']);
  assert.equal(items.length, 3);
});

test('继续输入书名后按“且”过滤：同一本书的不同年份仍同时保留，由用户决定', () => {
  const values = { author: '朱熹', book: '四书', publisher: '', year: '' };
  const items = ask('book', values);
  assert.deepEqual(comboSummary(items).map((v) => v.year), ['2011', '1983']);
  assert.equal(ask('book', { ...values, book: '楚辞' }).length, 1);
  assert.equal(comboSummary(ask('book', { ...values, book: '楚辞' }))[0].publisher, '上海古籍出版社');
});

test('作者与书名都对上后，再输出版社或年份继续收窄；无匹配自动没有候选', () => {
  const base = { author: '朱熹', book: '四书章句集注', publisher: '', year: '' };
  assert.deepEqual(comboSummary(ask('publisher', { ...base, publisher: '中华' })).map((v) => v.year), ['2011', '1983']);
  assert.deepEqual(comboSummary(ask('year', { ...base, publisher: '中华书局', year: '198' })).map((v) => v.year), ['1983']);
  const threeFilled = { ...base, year: '2011' };
  assert.deepEqual(comboSummary(ask('year', threeFilled)).map((v) => v.year), ['2011'], '还缺出版社，保留匹配的 2011 版');
  assert.deepEqual(comboSummary(ask('publisher', threeFilled)).map((v) => v.year), ['2011']);
  assert.deepEqual(ask('year', { ...threeFilled, publisher: '中华书局' }), [], '四项填满且与已有出处一致：不再提示');
  assert.deepEqual(ask('publisher', { ...base, publisher: '上海古籍' }), []);
  assert.deepEqual(ask('year', { ...base, publisher: '中华书局', year: '1999' }), []);
});

test('出版社单独输入也能联想；书名号、全半角、空格不影响匹配', () => {
  const items = ask('publisher', { author: '', book: '', publisher: '上海古籍', year: '' });
  assert.equal(items.length, 1);
  assert.equal(items[0].values.book, '楚辞集注');
  assert.equal(items[0].values.author, '朱熹');
  assert.deepEqual(comboSummary(ask('book', { author: '', book: '《四书', publisher: '', year: '' })).map((v) => v.year), ['2011', '1983']);
  assert.deepEqual(comboSummary(ask('author', { author: ' 朱熹 ', book: '', publisher: '', year: '' })).length, 3);
  assert.equal(comboSummary(ask('publisher', { author: '郭沂', book: '', publisher: '', year: '' }))[0].publisher, '上海教育出版社');
  assert.deepEqual(comboSummary(ask('author', { author: 'ｚ', book: '', publisher: '', year: '' })), [], '不存在的作者没有候选');
});

test('四个字段已经和某条已有出处完全一致时不再提示；部分一致仍提示未填的部分', () => {
  const full = { author: '朱熹', book: '四书章句集注', publisher: '中华书局', year: '2011' };
  assert.deepEqual(ask('year', full), [], '填满且等于已有出处：无需联想');
  assert.deepEqual(ask('author', full), [], '从任一字段查看都不再提示');
  const partial = { author: '朱熹', book: '四书章句集注', publisher: '', year: '' };
  assert.deepEqual(comboSummary(ask('book', partial)).map((v) => v.year), ['2011', '1983'], '只填作者与书名：仍给两个版次');
  assert.deepEqual(comboSummary(ask('publisher', partial)).map((v) => v.year), ['2011', '1983'], '聚焦空出版社字段同样可见');
  const mismatch = { author: '朱熹', book: '四书章句集注', publisher: '中华书局', year: '2000' };
  assert.deepEqual(ask('year', mismatch), [], '已填内容与任何完整出处都不完全一致时不硬套');
});

test('单字段候选：只在没有其他已填内容时出现，点击语义是只填当前字段；排除已打全与已在组合中的同名值', () => {
  const values = { author: '小', book: '', publisher: '', year: '' };
  const items = ask('author', values);
  assert.equal(items.length, 1);
  assert.deepEqual(
    { kind: items[0].kind, field: items[0].field, value: items[0].value, count: items[0].count },
    { kind: 'single', field: 'author', value: '小猪', count: 1 },
    '缺项旧注的作者只作为单字段候选出现',
  );
  assert.equal(ask('author', { ...values, author: '朱' }).some((i) => i.kind === 'single'), false, '完整组合已覆盖同名作者，不重复');
  assert.equal(ask('author', { ...values, author: '朱熹' }).some((i) => i.kind === 'single'), false, '打全后不再给单字段');
  assert.deepEqual(ask('book', { author: '', book: '小猪', publisher: '', year: '' })[0].kind, 'single');
  assert.equal(ask('book', { author: '', book: '小猪', publisher: '', year: '' })[0].value, '小猪的书');
  const publisherSingle = ask('publisher', { author: '', book: '', publisher: '三联', year: '' });
  assert.equal(publisherSingle.length, 1);
  assert.equal(publisherSingle[0].kind, 'single');
  assert.equal(publisherSingle[0].value, '生活·读书·新知三联书店', '只有出版社的半成品记录也可作为“仅填出版社”候选');
  const withContext = ask('book', { author: '', book: '楚', publisher: '', year: '' });
  assert.deepEqual(comboSummary(withContext).map((v) => v.book), ['楚辞集注']);
  assert.equal(withContext.length, 1, '完整组合命中后不附加单字段');
  assert.deepEqual(ask('publisher', { author: '朱熹', book: '', publisher: '中', year: '' }).filter((i) => i.kind === 'single'), [], '其他字段已填时不提供单字段候选');
});

test('候选上限：默认最多 8 条，可用 limit 覆盖；返回的是副本，调用方修改不影响索引', () => {
  const many = [];
  for (let i = 0; i < 12; i += 1) many.push(c('某作者', `书${i}`, '某出版社', String(2000 + i)));
  const bigIndex = buildSourceIndex(many);
  const items = getSourceSuggestions(bigIndex, { field: 'author', values: { author: '某', book: '', publisher: '', year: '' } });
  assert.equal(items.length, 8);
  assert.equal(getSourceSuggestions(bigIndex, { field: 'author', values: { author: '某', book: '', publisher: '', year: '' } }, { limit: 3 }).length, 3);
  items[0].values.book = '被改掉';
  assert.notEqual(bigIndex.combos.find((x) => x.key === items[0].key)?.values.book, '被改掉');
  const again = getSourceSuggestions(bigIndex, { field: 'author', values: { author: '某', book: '', publisher: '', year: '' } });
  assert.notEqual(again[0].values.book, '被改掉');
});

test('作者、编者进入组合索引：有则随组合记住，旧注缺项仍成组合；任一项不同即不同组合', () => {
  const idx = buildSourceIndex([
    { author: '郭庆藩', book: '庄子集释', bookAuthor: ' 庄周 ', editor: ' 王孝鱼 ', publisher: '中华书局', year: '2012' },
    { author: '郭庆藩', book: '庄子集释', bookAuthor: '庄周', editor: '王孝鱼', publisher: '中华书局', year: '2012' },
    { author: '郭庆藩', book: '庄子集释', bookAuthor: '', editor: '王孝鱼', publisher: '中华书局', year: '2012' },
    { author: '郭庆藩', book: '庄子集释', bookAuthor: '庄周', editor: '', publisher: '中华书局', year: '2012' },
    { author: '王先谦', book: '庄子集解', publisher: '中华书局', year: '1987' },
  ]);
  assert.equal(idx.combos.length, 4, '同一作者/编者/版次的两条注合并；缺作者、缺编者、旧注四项各算不同组合');
  const full = idx.combos.find((c) => c.values.book === '庄子集释' && c.values.bookAuthor === '庄周' && c.values.editor === '王孝鱼');
  assert.equal(full.count, 2);
  assert.deepEqual(full.values, {
    author: '郭庆藩', book: '庄子集释', bookAuthor: '庄周', editor: '王孝鱼', publisher: '中华书局', year: '2012',
  });
  assert.equal(idx.combos.filter((c) => c.values.book === '庄子集释').length, 3, '作者或编者不同的同版次注分别成组合');
  const legacy = idx.combos.find((c) => c.values.author === '王先谦');
  assert.equal(legacy.values.bookAuthor, '', '旧注没有作者字段时组合仍成立，作者为空');
  assert.equal(legacy.values.editor, '', '旧注没有编者字段时组合仍成立，编者为空');
  assert.deepEqual([...idx.singles.bookAuthor.values()].map((i) => i.value), ['庄周']);
  assert.deepEqual([...idx.singles.editor.values()].map((i) => i.value), ['王孝鱼']);
});

test('输入作者、编者也按已有组合联想；六项一致后不再提示；旧组合的空缺不产生多余候选', () => {
  const optionalIndex = buildSourceIndex([
    { author: '郭庆藩', book: '庄子集释', bookAuthor: '庄周', editor: '王孝鱼', publisher: '中华书局', year: '2012' },
    { author: '王先谦', book: '庄子集解', publisher: '中华书局', year: '1987' },
  ]);
  const askOpt = (field, values) => getSourceSuggestions(optionalIndex, { field, values });
  const empty6 = { author: '', book: '', bookAuthor: '', editor: '', publisher: '', year: '' };

  const byBookAuthor = askOpt('bookAuthor', { ...empty6, bookAuthor: '庄' });
  assert.equal(byBookAuthor.length, 1);
  assert.equal(byBookAuthor[0].kind, 'combo');
  assert.equal(byBookAuthor[0].values.bookAuthor, '庄周');
  assert.equal(byBookAuthor[0].values.editor, '王孝鱼', '组合候选带着同一出处的编者');
  assert.equal(byBookAuthor[0].values.book, '庄子集释');
  const byEditor = askOpt('editor', { ...empty6, editor: '王孝' });
  assert.equal(byEditor.length, 1);
  assert.equal(byEditor[0].kind, 'combo');
  assert.equal(byEditor[0].values.editor, '王孝鱼');
  assert.equal(byEditor[0].values.bookAuthor, '庄周', '组合候选带着同一出处的作者');
  assert.equal(byEditor[0].values.author, '郭庆藩');

  const narrowed = askOpt('bookAuthor', { ...empty6, bookAuthor: '庄周', editor: '王孝鱼' });
  assert.equal(narrowed.length, 1, '已填作者、编者仍能收窄到对应组合');
  const mismatch = askOpt('bookAuthor', { ...empty6, bookAuthor: '庄周', editor: '别人' });
  assert.deepEqual(mismatch, [], '作者、编者的已填内容与已有组合对不上时不给候选');

  const full6 = {
    author: '郭庆藩', book: '庄子集释', bookAuthor: '庄周', editor: '王孝鱼', publisher: '中华书局', year: '2012',
  };
  assert.deepEqual(askOpt('editor', full6), [], '六项都填好且与已有组合一致：不再提示');
  assert.deepEqual(askOpt('bookAuthor', full6), []);

  const core4 = { author: '郭庆藩', book: '庄子集释', publisher: '中华书局', year: '2012' };
  const suggestsOptional = askOpt('bookAuthor', core4);
  assert.equal(suggestsOptional.length, 1, '核心四项对上后，聚焦空的作者字段会给出带作者的组合');
  assert.equal(suggestsOptional[0].kind, 'combo');
  assert.equal(suggestsOptional[0].values.bookAuthor, '庄周');
  assert.equal(suggestsOptional[0].values.editor, '王孝鱼');
  assert.equal(askOpt('editor', core4)[0].values.editor, '王孝鱼', '聚焦空的编者字段同样给出带编者的组合');

  const legacy4 = { author: '王先谦', book: '庄子集解', publisher: '中华书局', year: '1987' };
  assert.deepEqual(askOpt('bookAuthor', legacy4), [], '旧组合没有作者/编者可填：不产生多余候选');
  assert.deepEqual(askOpt('editor', legacy4), []);

  assert.deepEqual(getSourceSuggestions(optionalIndex, { field: 'bookAuthor', values: empty6 }), [], '作者空 focus 不推荐最近值');
  assert.deepEqual(getSourceSuggestions(optionalIndex, { field: 'editor', values: empty6 }), [], '编者空 focus 不推荐最近值');
  assert.deepEqual(getRecentSourceValues(optionalIndex, 'bookAuthor'), [], '低层函数不为作者提供空 focus 最近值');
  assert.deepEqual(getRecentSourceValues(optionalIndex, 'editor'), [], '低层函数不为编者提供空 focus 最近值');
});

test('单字段候选：只有不成组合的旧注里出现过的作者、编者才以「仅填…」出现', () => {
  const singlesIndex = buildSourceIndex([
    { author: '某', bookAuthor: '庄周', editor: '', publisher: '', year: '' },
    { author: '某', bookAuthor: '', editor: '王孝鱼', publisher: '', year: '' },
  ]);
  const empty6 = { author: '', book: '', bookAuthor: '', editor: '', publisher: '', year: '' };
  const authorSingle = getSourceSuggestions(singlesIndex, { field: 'bookAuthor', values: { ...empty6, bookAuthor: '庄' } });
  assert.equal(authorSingle.length, 1);
  assert.equal(authorSingle[0].kind, 'single');
  assert.equal(authorSingle[0].field, 'bookAuthor');
  assert.equal(authorSingle[0].value, '庄周');
  const editorSingle = getSourceSuggestions(singlesIndex, { field: 'editor', values: { ...empty6, editor: '王孝' } });
  assert.equal(editorSingle.length, 1);
  assert.equal(editorSingle[0].kind, 'single');
  assert.equal(editorSingle[0].field, 'editor');
  assert.equal(editorSingle[0].value, '王孝鱼');
});

test('组合写入规则：核心四项始终写入，作者、编者有值才写入，旧组合的空缺不清掉已填内容', () => {
  const full = comboFieldWrites({
    author: '郭庆藩', book: '庄子集释', bookAuthor: '庄周', editor: '王孝鱼', publisher: '中华书局', year: '2012',
  });
  assert.deepEqual(full, [
    { field: 'author', value: '郭庆藩' },
    { field: 'book', value: '庄子集释' },
    { field: 'bookAuthor', value: '庄周' },
    { field: 'editor', value: '王孝鱼' },
    { field: 'publisher', value: '中华书局' },
    { field: 'year', value: '2012' },
  ]);
  const legacy = comboFieldWrites({ author: '王先谦', book: '庄子集解', publisher: '中华书局', year: '1987' });
  assert.deepEqual(legacy.map((w) => w.field), ['author', 'book', 'publisher', 'year'], '旧组合缺作者、编者时不写入这两个字段');
  const partial = comboFieldWrites({
    author: '甲', book: '乙', bookAuthor: '丙', editor: '', publisher: '丁', year: '2000',
  });
  assert.equal(partial.some((w) => w.field === 'bookAuthor' && w.value === '丙'), true);
  assert.equal(partial.some((w) => w.field === 'editor'), false);
});
