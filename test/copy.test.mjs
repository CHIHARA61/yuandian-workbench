import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCardCopy,
  formatCommentaryCopy,
  formatNoteCopy,
  formatReadingCopy,
} from '../src/copy.js';

test('复制原典、注、按：统一带分区标题、属性与内容，与句块中的单条格式一致', () => {
  const reading = {
    id: 'r1',
    editionId: 'e1',
    text: '道可道，非常道。\n名可名，非常名。',
    edition: { id: 'e1', name: '王弼本', citation: '中华书局，2011' },
  };
  const commentary = {
    id: 'c1',
    passageId: 'p1',
    author: '王弼',
    book: '老子道德经注',
    publisher: '中华书局',
    year: '2011',
    page: '12',
    content: '可道之道，指事造形。\n非其常也。',
  };
  const note = {
    id: 'n1',
    passageId: 'p1',
    date: '2026-12-26',
    theme: '老子·道论',
    content: '道与常：两种读法。\n按文第二行。',
  };
  assert.equal(
    formatReadingCopy(reading),
    '【原典】\n版本：王弼本｜出处：中华书局，2011\n道可道，非常道。\n名可名，非常名。',
  );
  assert.equal(
    formatCommentaryCopy(commentary),
    '【注】\n王弼《老子道德经注》，出版社：中华书局，出版时间：2011，页码：12\n可道之道，指事造形。\n非其常也。',
  );
  assert.equal(
    formatNoteCopy(note),
    '【按】\n日期：2026-12-26｜主题：老子·道论\n道与常：两种读法。\n按文第二行。',
  );
  assert.equal(formatReadingCopy({ text: '  前后空白换行  \r\n尾行  ' }), '【原典】\n版本：未知版本\n前后空白换行  \n尾行');
  assert.equal(formatReadingCopy(null), '【原典】\n版本：未知版本');
  assert.equal(formatCommentaryCopy(undefined), '【注】');
  assert.equal(formatNoteCopy({ content: '   ' }), '【按】\n日期：未注明');
});

test('复制单条原典、注、按：缺失的属性省略，不写占位字；不丢已填字段', () => {
  assert.equal(
    formatReadingCopy({ text: '性自命出，命自天降。', edition: { name: '郭沂本', citation: '' } }),
    '【原典】\n版本：郭沂本\n性自命出，命自天降。',
  );
  assert.equal(
    formatCommentaryCopy({ author: '郭沂', book: '郭店竹简与先秦学术思想', publisher: '上海教育出版社', year: '2001', page: '', content: '注文。' }),
    '【注】\n郭沂《郭店竹简与先秦学术思想》，出版社：上海教育出版社，出版时间：2001\n注文。',
  );
  assert.equal(formatCommentaryCopy({ author: '李零', book: '', publisher: '', year: '', page: '', content: '只填人名。' }), '【注】\n李零\n只填人名。');
  const bareNote = formatNoteCopy({ date: '2026-12-27', theme: '', content: '随手记。' });
  assert.equal(bareNote, '【按】\n日期：2026-12-27\n随手记。');
  assert.equal(bareNote.split('\n')[1].includes('主题'), false);
  assert.equal(formatNoteCopy({ date: '', theme: '', content: '按文。' }), '【按】\n日期：未注明\n按文。');
  assert.equal(formatCommentaryCopy({ author: '某人', book: '', publisher: '', year: '', page: '', content: 'x' }).includes('待补'), false);
});

test('注的作者、编者：已填写入出处细节，未填省略，不写占位字', () => {
  assert.equal(
    formatCommentaryCopy({
      author: '郭庆藩',
      book: '庄子集释',
      bookAuthor: '庄周',
      editor: '王孝鱼',
      publisher: '中华书局',
      year: '2012',
      page: '5',
      content: '注文。',
    }),
    '【注】\n郭庆藩《庄子集释》，作者：庄周，编者：王孝鱼，出版社：中华书局，出版时间：2012，页码：5\n注文。',
  );
  assert.equal(
    formatCommentaryCopy({ author: '郭庆藩', book: '庄子集释', bookAuthor: '庄周', editor: '', publisher: '', year: '', page: '', content: '注文。' }),
    '【注】\n郭庆藩《庄子集释》，作者：庄周\n注文。',
  );
  assert.equal(
    formatCommentaryCopy({ author: '郭庆藩', book: '庄子集释', bookAuthor: '', editor: '王孝鱼', publisher: '', year: '', page: '', content: '注文。' }),
    '【注】\n郭庆藩《庄子集释》，编者：王孝鱼\n注文。',
  );
  assert.equal(
    formatCommentaryCopy({ author: '郭庆藩', book: '庄子集释', bookAuthor: '', editor: '', publisher: '', year: '', page: '', content: '注文。' }),
    '【注】\n郭庆藩《庄子集释》\n注文。',
  );
  const card = {
    passage: { id: 'p1', work: '道德经', chapter: '第一章', sentenceNo: 1 },
    readings: [{ id: 'r1', text: '道可道，非常道。', edition: { name: '王弼本' } }],
    commentaries: [{ id: 'c1', author: '郭庆藩', book: '庄子集释', bookAuthor: '庄周', editor: '王孝鱼', content: '注文。' }],
    notes: [],
  };
  const copied = formatCardCopy(card);
  assert.ok(copied.includes('郭庆藩《庄子集释》，作者：庄周，编者：王孝鱼\n注文。'), '句块复制带上作者、编者');
});

test('句块复制：标题、全部版本与出处、注的全部出处字段、按的日期主题都包含', () => {
  const card = {
    passage: { id: 'p1', work: '道德经', chapter: '第一章', sentenceNo: 1 },
    readings: [
      { id: 'r1', editionId: 'e1', text: '道可道，非常道。', edition: { name: '王弼本', citation: '中华书局，2011' } },
      { id: 'r2', editionId: 'e2', text: '道可道，非恒道。', edition: { name: '帛书本', citation: '文物出版社，1980' } },
    ],
    commentaries: [
      { id: 'c1', author: '王弼', book: '老子道德经注', publisher: '中华书局', year: '2011', page: '12', content: '可道之道，指事造形。' },
      { id: 'c2', author: '李零', book: '', publisher: '', year: '', page: '', content: '只填人名和注文的旧注。' },
    ],
    notes: [
      { id: 'n1', date: '2026-12-26', theme: '老子·道论', content: '道与常：两种读法。' },
      { id: 'n2', date: '2026-12-27', theme: '', content: '无主题的按。' },
    ],
  };
  const expected = [
    '《道德经》· 第一章 · 第 1 句',
    '',
    '【原典】',
    '1. 版本：王弼本｜出处：中华书局，2011',
    '道可道，非常道。',
    '',
    '2. 版本：帛书本｜出处：文物出版社，1980',
    '道可道，非恒道。',
    '',
    '【注】',
    '1. 王弼《老子道德经注》，出版社：中华书局，出版时间：2011，页码：12',
    '可道之道，指事造形。',
    '',
    '2. 李零',
    '只填人名和注文的旧注。',
    '',
    '【按】',
    '1. 日期：2026-12-26｜主题：老子·道论',
    '道与常：两种读法。',
    '',
    '2. 日期：2026-12-27',
    '无主题的按。',
  ].join('\n');
  assert.equal(formatCardCopy(card), expected);
  assert.equal(formatCardCopy(card).endsWith('\n'), false, '末尾不带多余换行');
});

test('句块复制：缺失的出处与主题省略，不写成待补；没有注或按时不留空段标题', () => {
  const card = {
    passage: { work: '性自命出', chapter: '性自命出', sentenceNo: 2 },
    readings: [{ id: 'r1', text: '性自命出，命自天降。', edition: { name: '郭沂本', citation: '' } }],
    commentaries: [{ id: 'c1', author: '郭沂', book: '郭店竹简与先秦学术思想', publisher: '上海教育出版社', year: '2001', page: '', content: '注文。' }],
    notes: [],
  };
  const text = formatCardCopy(card);
  assert.equal(
    text,
    [
      '《性自命出》· 性自命出 · 第 2 句',
      '',
      '【原典】',
      '1. 版本：郭沂本',
      '性自命出，命自天降。',
      '',
      '【注】',
      '1. 郭沂《郭店竹简与先秦学术思想》，出版社：上海教育出版社，出版时间：2001',
      '注文。',
    ].join('\n'),
  );
  assert.equal(text.includes('待补'), false);
  assert.equal(text.includes('【按】'), false, '没有按时不输出空标题');
  assert.equal(text.includes('页码：'), false, '缺失页码时省略该字段');

  const readingOnly = formatCardCopy({ passage: { work: '道德经', chapter: '第一章', sentenceNo: 1 }, readings: card.readings, commentaries: [], notes: [] });
  assert.equal(readingOnly.includes('【注】'), false);
  assert.equal(readingOnly.includes('【按】'), false);
});

test('句块复制：按“注”或“按”检索的上下文结果卡复制显示的原句与命中内容', () => {
  const card = {
    passage: { work: '论语', chapter: '学而', sentenceNo: 1 },
    readings: [],
    commentaries: [{ id: 'c1', author: '小猪', book: '小猪的书', publisher: '', year: '', page: '1', content: '我是猪' }],
    notes: [],
    contextReading: { id: 'r1', text: '子曰：“学而时习之……”', edition: { name: '中国哲学书电子化计划（简体）', citation: '' } },
  };
  assert.equal(
    formatCardCopy(card),
    [
      '《论语》· 学而 · 第 1 句',
      '',
      '【原句】',
      '1. 版本：中国哲学书电子化计划（简体）',
      '子曰：“学而时习之……”',
      '',
      '【注】',
      '1. 小猪《小猪的书》，页码：1',
      '我是猪',
    ].join('\n'),
  );
  assert.equal(formatCardCopy(card).includes('【原典】'), false);
  assert.equal(formatCardCopy(card).includes('【按】'), false);
});

test('句块复制：空日期写作未注明，未知版本有兜底，空句块也不抛错', () => {
  const text = formatCardCopy({
    passage: { work: '论语', chapter: '学而', sentenceNo: 3 },
    readings: [{ id: 'r1', text: '巧言令色，鲜矣仁。' }],
    commentaries: [],
    notes: [{ id: 'n1', date: '', theme: '   ', content: '按文。' }],
  });
  assert.equal(
    text,
    [
      '《论语》· 学而 · 第 3 句',
      '',
      '【原典】',
      '1. 版本：未知版本',
      '巧言令色，鲜矣仁。',
      '',
      '【按】',
      '1. 日期：未注明',
      '按文。',
    ].join('\n'),
  );
  assert.equal(formatCardCopy(), '原典句块');
  assert.equal(formatCardCopy({ passage: { work: '论语', chapter: '学而', sentenceNo: 1 } }), '《论语》· 学而 · 第 1 句');
});
