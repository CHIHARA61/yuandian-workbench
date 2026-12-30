import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChapterSuggestions,
  buildWorkSuggestions,
  filterValueSuggestions,
  normalizeSuggestText,
} from '../src/value-suggest.js';

test('建议过滤：空查询返回全部副本；忽略空格、全半角与大小写；前缀匹配排前，其次包含，其余保持原顺序', () => {
  const items = [
    { value: '道德经', meta: '已有原典 · 3 句' },
    { value: '论语', meta: '已有原典 · 16 句' },
    { value: '孟子章句', meta: '已有原典 · 2 句' },
    { value: '子夜', meta: '已有原典 · 1 句' },
    { value: 'ABC 注', meta: 'x' },
  ];
  const all = filterValueSuggestions(items, '');
  assert.deepEqual(all.map((i) => i.value), items.map((i) => i.value));
  assert.notEqual(all, items, '返回新数组，不把内部列表交出去');
  all.pop();
  assert.equal(items.length, 5);
  assert.deepEqual(filterValueSuggestions(items, '   ').length, 5, '只有空白也算空查询');
  assert.deepEqual(filterValueSuggestions(items, '子').map((i) => i.value), ['子夜', '孟子章句'], '前缀「子夜」在包含「孟子章句」前');
  assert.deepEqual(filterValueSuggestions(items, '章句').map((i) => i.value), ['孟子章句']);
  assert.deepEqual(filterValueSuggestions(items, ' abc ').map((i) => i.value), ['ABC 注'], '全角/空白/大小写归一后按包含匹配');
  assert.deepEqual(filterValueSuggestions(items, '　论语 '), [], '已经打全的已有名字不再重复推荐');
  assert.deepEqual(filterValueSuggestions(items, '没有这本'), []);
  assert.deepEqual(filterValueSuggestions(null, '论'), []);
  assert.equal(normalizeSuggestText('ＡＢＣ　注'), 'abc注');
});

test('已有原典候选：按原典计数并去重，meta 写明已有句数', () => {
  const data = {
    passages: [
      { work: '论语', chapter: '学而' },
      { work: '论语', chapter: '学而' },
      { work: '性自命出', chapter: '上篇' },
      { work: '论语', chapter: '为政' },
    ],
  };
  const works = buildWorkSuggestions(data);
  assert.deepEqual(works.map((w) => w.value), ['论语', '性自命出']);
  assert.deepEqual(works.map((w) => w.meta), ['已有原典 · 3 句', '已有原典 · 1 句']);
  assert.deepEqual(buildWorkSuggestions({}).length, 0);
  assert.deepEqual(buildWorkSuggestions(null).length, 0);
});

test('已有篇目候选：按所属原典筛选并按出现顺序去重计数；原典为空时列出所有已有篇目', () => {
  const data = {
    passages: [
      { work: '论语', chapter: '学而' },
      { work: '论语', chapter: '学而' },
      { work: '论语', chapter: '为政' },
      { work: '性自命出', chapter: '上篇' },
    ],
  };
  assert.deepEqual(buildChapterSuggestions(data, '论语'), [
    { value: '学而', meta: '已有篇目 · 2 句' },
    { value: '为政', meta: '已有篇目 · 1 句' },
  ]);
  assert.deepEqual(buildChapterSuggestions(data, '不存在'), []);
  assert.deepEqual(buildChapterSuggestions(data, '').map((c) => c.value), ['学而', '为政', '上篇'], '原典为空时与旧篇目 datalist 的范围一致');
  assert.deepEqual(buildChapterSuggestions({}, '论语'), []);
});
