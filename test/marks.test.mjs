import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MARK_GROUPS,
  MARK_LABELS,
  MARK_STYLES,
  adjustMarksForEdit,
  cloneMarks,
  marksKey,
  normalizeMarks,
  selectionStyleState,
  toggleMarkStyle,
  trimFormattedText,
} from '../src/marks.js';
import {
  addCommentary,
  addNote,
  addPassage,
  addReading,
  createEmptyData,
  findPassage,
  getEdition,
  getEditions,
  normalizeData,
  searchPassages,
  updateCommentary,
  updateEdition,
  updateNote,
  updateReading,
} from '../src/model.js';
import {
  applyDatabaseImport,
  buildExportPayload,
  validateDatabaseExport,
} from '../src/database.js';
import { formatReadingCopy } from '../src/copy.js';

/* ------------------------------ 样式纯函数 ------------------------------ */

test('样式常量：八档样式、分组与中文标签齐全', () => {
  assert.deepEqual(MARK_STYLES, ['underline', 'wavy', 'emphasis', 'box', 'bold', 'italic', 'highlight-yellow', 'highlight-green']);
  assert.deepEqual(Object.keys(MARK_LABELS), MARK_STYLES);
  assert.equal(MARK_LABELS.emphasis, '底部圈点');
  assert.equal(MARK_LABELS.bold, '加粗');
  assert.equal(MARK_LABELS.italic, '斜体');
  assert.equal(MARK_GROUPS.underline, 'line');
  assert.equal(MARK_GROUPS.wavy, 'line');
  assert.equal(MARK_GROUPS.emphasis, 'line');
  assert.equal(MARK_GROUPS.bold, 'bold');
  assert.equal(MARK_GROUPS.italic, 'italic');
  assert.equal(MARK_LABELS['highlight-yellow'], '黄色高亮');
  assert.equal(MARK_LABELS['highlight-green'], '绿色高亮');
});

test('normalizeMarks：按起点排序，丢弃坏数据，越界夹紧，整数化并保留跨组叠加', () => {
  const text = '道可道，非常道。';
  const marks = normalizeMarks([
    { start: 9, end: 2, style: 'underline' }, // start > end，丢弃
    { start: 6, end: 6, style: 'wavy' }, // 空区间，丢弃
    { start: 0, end: 99, style: 'bogus' }, // 未知样式，丢弃
    null,
    'x',
    { start: -5, end: 2, style: 'box' },
    { start: 1, end: 7, style: 'highlight-yellow' },
    { start: '3', end: '4', style: 'underline' },
    { start: 4, end: 5, style: 'underline' }, // 与上一条相邻同档，合并成 3–5
    { start: 7, end: 9, style: 'highlight-green' },
  ], text);
  assert.deepEqual(marks, [
    { start: 0, end: 2, style: 'box' },
    { start: 1, end: 7, style: 'highlight-yellow' },
    { start: 3, end: 5, style: 'underline' },
    { start: 7, end: 8, style: 'highlight-green' },
  ]);
  assert.deepEqual(normalizeMarks(marks, text), marks, '再次规范化保持稳定');
  assert.deepEqual(normalizeMarks(null, text), []);
  assert.deepEqual(normalizeMarks(marks, ''), []);
  assert.notEqual(cloneMarks(marks)[0], marks[0], 'cloneMarks 返回新对象');
});

test('normalizeMarks：同组样式互斥，先到者优先，重叠部分裁剪或让位', () => {
  // 下划线与波浪线同属线型组：先开始的下划线保留，波浪线只留下未重叠的右段
  assert.deepEqual(
    normalizeMarks([
      { start: 0, end: 5, style: 'underline' },
      { start: 2, end: 7, style: 'wavy' },
    ], '0123456789'),
    [
      { start: 0, end: 5, style: 'underline' },
      { start: 5, end: 7, style: 'wavy' },
    ],
  );
  // 后者完全被前者包住时丢弃；同起点时长者优先
  assert.deepEqual(
    normalizeMarks([
      { start: 1, end: 4, style: 'underline' },
      { start: 0, end: 6, style: 'wavy' },
    ], '0123456789'),
    [{ start: 0, end: 6, style: 'wavy' }],
  );
  // 高亮两色互斥：黄色在左、绿色在右各占一段，交叠部分归先开始的黄色
  assert.deepEqual(
    normalizeMarks([
      { start: 0, end: 6, style: 'highlight-yellow' },
      { start: 3, end: 9, style: 'highlight-green' },
    ], '0123456789'),
    [
      { start: 0, end: 6, style: 'highlight-yellow' },
      { start: 6, end: 9, style: 'highlight-green' },
    ],
  );
  // 方框属于独立组，不被线型或高亮的冲突影响
  assert.deepEqual(
    normalizeMarks([
      { start: 2, end: 8, style: 'box' },
      { start: 0, end: 5, style: 'underline' },
      { start: 3, end: 7, style: 'wavy' },
      { start: 1, end: 9, style: 'highlight-green' },
    ], '0123456789'),
    [
      { start: 0, end: 5, style: 'underline' },
      { start: 1, end: 9, style: 'highlight-green' },
      { start: 2, end: 8, style: 'box' },
      { start: 5, end: 7, style: 'wavy' },
    ],
  );
});

test('normalizeMarks：相邻同档样式合并，嵌套顺序稳定（方框→高亮→线型）', () => {
  assert.deepEqual(
    normalizeMarks([
      { start: 2, end: 4, style: 'underline' },
      { start: 0, end: 2, style: 'underline' },
      { start: 4, end: 6, style: 'wavy' },
    ], '0123456789'),
    [
      { start: 0, end: 4, style: 'underline' },
      { start: 4, end: 6, style: 'wavy' },
    ],
  );
  assert.deepEqual(
    normalizeMarks([
      { start: 0, end: 3, style: 'underline' },
      { start: 0, end: 3, style: 'box' },
      { start: 0, end: 3, style: 'highlight-yellow' },
    ], '0123456789'),
    [
      { start: 0, end: 3, style: 'box' },
      { start: 0, end: 3, style: 'highlight-yellow' },
      { start: 0, end: 3, style: 'underline' },
    ],
  );
});

test('normalizeMarks：不把代理对（生僻字、emoji）切一半', () => {
  const text = '𠀀a𠀀b'; // 每个扩展区汉字占 2 个 UTF-16 码元：𠀀(0,1) a(2) 𠀀(3,4) b(5)
  assert.equal(text.length, 6);
  assert.deepEqual(
    normalizeMarks([{ start: 1, end: 2, style: 'underline' }], text),
    [{ start: 0, end: 2, style: 'underline' }],
  );
  assert.deepEqual(
    normalizeMarks([{ start: 2, end: 4, style: 'box' }], text),
    [{ start: 2, end: 5, style: 'box' }],
  );
  assert.deepEqual(
    normalizeMarks([{ start: 3, end: 4, style: 'wavy' }], text),
    [{ start: 3, end: 5, style: 'wavy' }],
  );
});

test('toggleMarkStyle：应用、再点取消、选区内部取消、跨段取消', () => {
  const text = '道可道，非常道。';
  // 应用
  let marks = toggleMarkStyle([], 1, 3, 'underline', text);
  assert.deepEqual(marks, [{ start: 1, end: 3, style: 'underline' }]);
  assert.deepEqual(toggleMarkStyle(marks, 1, 3, 'underline', text), [], '整段再点一次取消');
  // 在已标记区间的内部取消：切成左右两段
  let full = [{ start: 0, end: 6, style: 'underline' }];
  assert.deepEqual(toggleMarkStyle(full, 2, 4, 'underline', text), [
    { start: 0, end: 2, style: 'underline' },
    { start: 4, end: 6, style: 'underline' },
  ]);
  // 部分覆盖时点击 → 把整段选区都补上
  assert.deepEqual(toggleMarkStyle([{ start: 0, end: 3, style: 'underline' }], 2, 5, 'underline', text), [
    { start: 0, end: 5, style: 'underline' },
  ]);
  // 跨两段但中间有缺口：视为“没整段覆盖”→ 把整段都补上下划线并合并
  assert.deepEqual(
    toggleMarkStyle([
      { start: 0, end: 3, style: 'underline' },
      { start: 4, end: 8, style: 'underline' },
    ], 2, 6, 'underline', text),
    [{ start: 0, end: 8, style: 'underline' }],
  );
  // 再对中间一段点击取消：左右保留，中间断开
  assert.deepEqual(
    toggleMarkStyle([{ start: 0, end: 8, style: 'underline' }], 2, 6, 'underline', text),
    [
      { start: 0, end: 2, style: 'underline' },
      { start: 6, end: 8, style: 'underline' },
    ],
  );
  // 空选区、坏参数不改动
  assert.deepEqual(toggleMarkStyle(marks, 3, 3, 'underline', text), marks);
  assert.deepEqual(toggleMarkStyle(marks, 5, 2, 'underline', text), marks);
  assert.deepEqual(toggleMarkStyle(marks, 0, 2, 'unknown', text), marks);
});

test('toggleMarkStyle：下划线↔波浪线互斥替换，高亮两色互斥，方框/高亮/线型可叠加', () => {
  const text = '道可道，非常道。名可名，非常名。';
  // 下划线上局部换波浪线
  let marks = toggleMarkStyle([{ start: 0, end: 4, style: 'underline' }], 1, 3, 'wavy', text);
  assert.deepEqual(marks, [
    { start: 0, end: 1, style: 'underline' },
    { start: 1, end: 3, style: 'wavy' },
    { start: 3, end: 4, style: 'underline' },
  ]);
  // 对整段点下划线：把波浪线替换回下划线并合并整段
  marks = toggleMarkStyle(marks, 0, 4, 'underline', text);
  assert.deepEqual(marks, [{ start: 0, end: 4, style: 'underline' }]);
  // 高亮换色
  marks = toggleMarkStyle([], 0, 6, 'highlight-yellow', text);
  marks = toggleMarkStyle(marks, 2, 4, 'highlight-green', text);
  assert.deepEqual(marks, [
    { start: 0, end: 2, style: 'highlight-yellow' },
    { start: 2, end: 4, style: 'highlight-green' },
    { start: 4, end: 6, style: 'highlight-yellow' },
  ]);
  marks = toggleMarkStyle(marks, 2, 4, 'highlight-yellow', text);
  assert.deepEqual(marks, [{ start: 0, end: 6, style: 'highlight-yellow' }], '换回黄后又与两侧合并');
  // 方框、高亮、下划线叠加
  marks = toggleMarkStyle([], 1, 5, 'box', text);
  marks = toggleMarkStyle(marks, 2, 6, 'highlight-yellow', text);
  marks = toggleMarkStyle(marks, 0, 4, 'underline', text);
  assert.deepEqual(marks, [
    { start: 0, end: 4, style: 'underline' },
    { start: 1, end: 5, style: 'box' },
    { start: 2, end: 6, style: 'highlight-yellow' },
  ]);
  // 改成波浪线只动线型，方框与高亮仍在
  marks = toggleMarkStyle(marks, 0, 4, 'wavy', text);
  assert.deepEqual(marks, [
    { start: 0, end: 4, style: 'wavy' },
    { start: 1, end: 5, style: 'box' },
    { start: 2, end: 6, style: 'highlight-yellow' },
  ]);
  // 取消高亮不影响方框与波浪线
  marks = toggleMarkStyle(marks, 2, 6, 'highlight-yellow', text);
  assert.deepEqual(marks, [
    { start: 0, end: 4, style: 'wavy' },
    { start: 1, end: 5, style: 'box' },
  ]);
});

test('selectionStyleState：只有整段选区都被某档样式覆盖才算按下', () => {
  const text = '0123456789';
  const marks = [
    { start: 0, end: 4, style: 'underline' },
    { start: 2, end: 6, style: 'highlight-yellow' },
  ];
  assert.deepEqual(selectionStyleState(marks, 1, 3, text), {
    underline: true,
    wavy: false,
    emphasis: false,
    box: false,
    bold: false,
    italic: false,
    'highlight-yellow': false, // 只覆盖 2–3，不是整段
    'highlight-green': false,
  });
  assert.deepEqual(selectionStyleState(marks, 2, 4, text), {
    underline: true,
    wavy: false,
    emphasis: false,
    box: false,
    bold: false,
    italic: false,
    'highlight-yellow': true,
    'highlight-green': false,
  });
  assert.equal(selectionStyleState(marks, 5, 7, text)['highlight-yellow'], false);
  assert.ok(Object.values(selectionStyleState(marks, 4, 4, text)).every((value) => value === false));
  assert.ok(Object.values(selectionStyleState(marks, 3, 1, text)).every((value) => value === false));
});

test('底部圈点与下划线、波浪线同组三选一，互斥替换且整段再点取消', () => {
  const text = '道可道，非常道。';
  // 先加底部圈点，再换波浪线、换下划线、再换回圈点
  let marks = toggleMarkStyle([], 1, 4, 'emphasis', text);
  assert.deepEqual(marks, [{ start: 1, end: 4, style: 'emphasis' }]);
  marks = toggleMarkStyle(marks, 1, 4, 'wavy', text);
  assert.deepEqual(marks, [{ start: 1, end: 4, style: 'wavy' }]);
  marks = toggleMarkStyle(marks, 1, 4, 'underline', text);
  assert.deepEqual(marks, [{ start: 1, end: 4, style: 'underline' }]);
  marks = toggleMarkStyle(marks, 1, 4, 'emphasis', text);
  assert.deepEqual(marks, [{ start: 1, end: 4, style: 'emphasis' }]);
  // 底部圈点整段再点取消
  assert.deepEqual(toggleMarkStyle(marks, 1, 4, 'emphasis', text), []);
  // 下划线上局部改底部圈点：左右下划线保留，中间换成圈点
  assert.deepEqual(toggleMarkStyle([{ start: 0, end: 6, style: 'underline' }], 2, 5, 'emphasis', text), [
    { start: 0, end: 2, style: 'underline' },
    { start: 2, end: 5, style: 'emphasis' },
    { start: 5, end: 6, style: 'underline' },
  ]);
  // 在圈点上只选一部分点下划线：选区 [0,4) 换成下划线，圈点只留下选区外的 [4,5)
  assert.deepEqual(toggleMarkStyle([{ start: 2, end: 5, style: 'emphasis' }], 0, 4, 'underline', text), [
    { start: 0, end: 4, style: 'underline' },
    { start: 4, end: 5, style: 'emphasis' },
  ]);
  // 对覆盖整段的选区再点下划线：整段换成下划线
  assert.deepEqual(toggleMarkStyle([{ start: 2, end: 5, style: 'emphasis' }], 0, 5, 'underline', text), [
    { start: 0, end: 5, style: 'underline' },
  ]);
  // 圈点不影响高亮、方框、加粗、斜体
  const stacked = toggleMarkStyle([
    { start: 2, end: 5, style: 'highlight-green' },
    { start: 2, end: 5, style: 'bold' },
    { start: 2, end: 5, style: 'box' },
  ], 2, 5, 'emphasis', text);
  assert.deepEqual(stacked, [
    { start: 2, end: 5, style: 'box' },
    { start: 2, end: 5, style: 'highlight-green' },
    { start: 2, end: 5, style: 'bold' },
    { start: 2, end: 5, style: 'emphasis' },
  ]);
});

test('加粗与斜体各自独立：可单独应用/取消，可互相叠加，也可和其他样式叠加', () => {
  const text = '道可道，非常道。名可名，非常名。';
  // 加粗单独开关
  let marks = toggleMarkStyle([], 0, 4, 'bold', text);
  assert.deepEqual(marks, [{ start: 0, end: 4, style: 'bold' }]);
  assert.deepEqual(toggleMarkStyle(marks, 0, 4, 'bold', text), []);
  // 斜体不受加粗取消影响
  const boldMarks = toggleMarkStyle([], 0, 4, 'bold', text);
  const withItalic = toggleMarkStyle(boldMarks, 0, 4, 'italic', text);
  assert.deepEqual(withItalic, [
    { start: 0, end: 4, style: 'bold' },
    { start: 0, end: 4, style: 'italic' },
  ]);
  // 取消加粗只去掉加粗，斜体仍在
  assert.deepEqual(toggleMarkStyle(withItalic, 0, 4, 'bold', text), [{ start: 0, end: 4, style: 'italic' }]);
  const italicOnly = toggleMarkStyle([], 0, 4, 'italic', text);
  assert.deepEqual(italicOnly, [{ start: 0, end: 4, style: 'italic' }]);
  // 局部取消斜体只影响选区
  assert.deepEqual(toggleMarkStyle(withItalic, 1, 3, 'italic', text), [
    { start: 0, end: 4, style: 'bold' },
    { start: 0, end: 1, style: 'italic' },
    { start: 3, end: 4, style: 'italic' },
  ]);
  // 加粗、斜体与底部圈点、高亮、方框全部叠加，并按固定嵌套顺序输出
  let rich = toggleMarkStyle([], 2, 6, 'italic', text);
  rich = toggleMarkStyle(rich, 2, 6, 'bold', text);
  rich = toggleMarkStyle(rich, 2, 6, 'emphasis', text);
  rich = toggleMarkStyle(rich, 2, 6, 'highlight-yellow', text);
  rich = toggleMarkStyle(rich, 2, 6, 'box', text);
  assert.deepEqual(rich, [
    { start: 2, end: 6, style: 'box' },
    { start: 2, end: 6, style: 'highlight-yellow' },
    { start: 2, end: 6, style: 'bold' },
    { start: 2, end: 6, style: 'italic' },
    { start: 2, end: 6, style: 'emphasis' },
  ]);
  // 换线型只影响字下标记组，不动加粗与斜体
  assert.deepEqual(toggleMarkStyle(rich, 2, 6, 'underline', text), [
    { start: 2, end: 6, style: 'box' },
    { start: 2, end: 6, style: 'highlight-yellow' },
    { start: 2, end: 6, style: 'bold' },
    { start: 2, end: 6, style: 'italic' },
    { start: 2, end: 6, style: 'underline' },
  ]);
  // 取消加粗不动斜体与其他样式
  const noBold = toggleMarkStyle(rich, 3, 5, 'bold', text);
  assert.deepEqual(noBold, [
    { start: 2, end: 6, style: 'box' },
    { start: 2, end: 6, style: 'highlight-yellow' },
    { start: 2, end: 3, style: 'bold' },
    { start: 2, end: 6, style: 'italic' },
    { start: 2, end: 6, style: 'emphasis' },
    { start: 5, end: 6, style: 'bold' },
  ]);
  // selectionStyleState 能识别新样式按下态
  assert.deepEqual(selectionStyleState(rich, 2, 6, text), {
    underline: false,
    wavy: false,
    emphasis: true,
    box: true,
    bold: true,
    italic: true,
    'highlight-yellow': true,
    'highlight-green': false,
  });
});

test('adjustMarksForEdit：插入时偏移平移、区间内或两端插入并入样式、区间外不动', () => {
  const marks = [{ start: 2, end: 4, style: 'underline' }];
  // 在样式前插入
  assert.deepEqual(adjustMarksForEdit(marks, 'abcdef', 'XXabcdef'), [{ start: 4, end: 6, style: 'underline' }]);
  // 在样式起点边界插入 → 并入
  assert.deepEqual(adjustMarksForEdit(marks, 'abcdef', 'abXcdef'), [{ start: 2, end: 5, style: 'underline' }]);
  // 在样式内部插入
  assert.deepEqual(adjustMarksForEdit(marks, 'abcdef', 'abcXdef'), [{ start: 2, end: 5, style: 'underline' }]);
  // 在样式末尾边界继续输入 → 并入
  assert.deepEqual(adjustMarksForEdit(marks, 'abcdef', 'abcdXef'), [{ start: 2, end: 5, style: 'underline' }]);
  // 在样式之后插入
  assert.deepEqual(adjustMarksForEdit(marks, 'abcdef', 'abcdeXf'), [{ start: 2, end: 4, style: 'underline' }]);
  // 多字符粘贴
  assert.deepEqual(adjustMarksForEdit(marks, 'abcdef', 'ab123456cdef'), [{ start: 2, end: 10, style: 'underline' }]);
});

test('adjustMarksForEdit：删除、退格、部分重叠与整段删除/替换', () => {
  const text = 'abcdef';
  // 样式内部删除一个字 → 收短
  assert.deepEqual(adjustMarksForEdit([{ start: 1, end: 5, style: 'underline' }], text, 'abcef'), [{ start: 1, end: 4, style: 'underline' }]);
  // 删除样式起点处的字 → 左边界不动，右边界收短
  assert.deepEqual(adjustMarksForEdit([{ start: 2, end: 4, style: 'underline' }], text, 'abdef'), [{ start: 2, end: 3, style: 'underline' }]);
  // 删除样式末尾的字 → 右边界随平移
  assert.deepEqual(adjustMarksForEdit([{ start: 2, end: 4, style: 'underline' }], text, 'abcef'), [{ start: 2, end: 3, style: 'underline' }]);
  // 删除样式之前的字 → 整体左移
  assert.deepEqual(adjustMarksForEdit([{ start: 2, end: 4, style: 'underline' }], text, 'bcdef'), [{ start: 1, end: 3, style: 'underline' }]);
  // 删除样式之后的字 → 不动
  assert.deepEqual(adjustMarksForEdit([{ start: 2, end: 4, style: 'underline' }], text, 'abcde'), [{ start: 2, end: 4, style: 'underline' }]);
  // 整段样式被选中删除 → 移除
  assert.deepEqual(adjustMarksForEdit([{ start: 2, end: 4, style: 'underline' }], text, 'abef'), []);
  // 大范围删除吞掉整段样式 → 移除
  assert.deepEqual(adjustMarksForEdit([{ start: 1, end: 3, style: 'underline' }], text, 'ef'), []);
  // 替换样式内部一段：替换文字留在样式中
  assert.deepEqual(adjustMarksForEdit([{ start: 0, end: 6, style: 'underline' }], text, 'abXYef'), [{ start: 0, end: 6, style: 'underline' }]);
  assert.deepEqual(adjustMarksForEdit([{ start: 0, end: 4, style: 'underline' }], text, 'abXYef'), [{ start: 0, end: 4, style: 'underline' }]);
  // 替换只覆盖样式左半 → 右半保留并接到替换文字
  assert.deepEqual(adjustMarksForEdit([{ start: 2, end: 6, style: 'wavy' }], text, 'abXYef'), [{ start: 2, end: 6, style: 'wavy' }]);
  // 替换只覆盖样式右半 → 左半保留并延伸到替换文字
  assert.deepEqual(adjustMarksForEdit([{ start: 1, end: 3, style: 'box' }], text, 'abXYZf'), [{ start: 1, end: 5, style: 'box' }]);
  // 替换范围正好是整段样式 → 不凭空继承样式
  assert.deepEqual(adjustMarksForEdit([{ start: 2, end: 4, style: 'underline' }], text, 'abXYZef'), []);
  // 文本没变 → 原样规范化返回
  assert.deepEqual(adjustMarksForEdit([{ start: 2, end: 4, style: 'underline' }], text, text), [{ start: 2, end: 4, style: 'underline' }]);
});

test('adjustMarksForEdit：连续输入、退格与多行文本的样式跟随', () => {
  let text = '心无定志';
  let marks = toggleMarkStyle([], 1, 3, 'highlight-yellow', text); // “无定”
  // 在“定”后面继续输入“，待物而后作。”
  text += '，待物而后作。';
  marks = adjustMarksForEdit(marks, '心无定志', text);
  assert.deepEqual(marks, [{ start: 1, end: 3, style: 'highlight-yellow' }]);
  // 在“定”与“志”之间插入“而”→ 落入高亮内部
  const next = '心无定而志，待物而后作。';
  marks = adjustMarksForEdit(marks, text, next);
  text = next;
  assert.deepEqual(marks, [{ start: 1, end: 4, style: 'highlight-yellow' }]);
  // 换行后继续输入
  const multiline = '心无定而志，\n待物而后作。';
  marks = adjustMarksForEdit(marks, text, multiline);
  text = multiline;
  assert.deepEqual(marks, [{ start: 1, end: 4, style: 'highlight-yellow' }]);
  // 退格删掉“而”，高亮回到“无定”
  const back = '心无定志，\n待物而后作。';
  marks = adjustMarksForEdit(marks, text, back);
  assert.deepEqual(marks, [{ start: 1, end: 3, style: 'highlight-yellow' }]);
});

test('trimFormattedText：去首尾空白时同步平移、夹紧并丢弃落在空白里的样式', () => {
  assert.deepEqual(trimFormattedText('  道可道，非常道。  ', [{ start: 2, end: 5, style: 'underline' }, { start: 3, end: 7, style: 'highlight-yellow' }]), {
    text: '道可道，非常道。',
    marks: [
      { start: 0, end: 3, style: 'underline' },
      { start: 1, end: 5, style: 'highlight-yellow' },
    ],
  });
  // 只标了尾部空白 → 去掉
  assert.deepEqual(trimFormattedText('道可道  ', [{ start: 3, end: 5, style: 'box' }]), { text: '道可道', marks: [] });
  // 样式跨到尾部空白 → 右边界夹到正文末尾
  assert.deepEqual(trimFormattedText('道可道  ', [{ start: 1, end: 5, style: 'box' }]), {
    text: '道可道',
    marks: [{ start: 1, end: 3, style: 'box' }],
  });
  // 全空白
  assert.deepEqual(trimFormattedText(' \n\t ', [{ start: 0, end: 2, style: 'underline' }]), { text: '', marks: [] });
  // 没有空白时等价于 normalizeMarks
  assert.deepEqual(trimFormattedText('道可道', [{ start: 0, end: 2, style: 'wavy' }]), {
    text: '道可道',
    marks: [{ start: 0, end: 2, style: 'wavy' }],
  });
});

test('marksKey：规范化后稳定，样式不同则键不同', () => {
  assert.equal(marksKey([{ start: 0, end: 2, style: 'underline' }], '道可道'), '0-2:underline');
  assert.equal(marksKey([{ start: 1, end: 3, style: 'highlight-yellow' }, { start: 0, end: 2, style: 'highlight-yellow' }], '道可道'), '0-3:highlight-yellow');
  assert.notEqual(marksKey([{ start: 0, end: 2, style: 'underline' }], '道可道'), marksKey([{ start: 0, end: 2, style: 'wavy' }], '道可道'));
  assert.equal(marksKey([], '道可道'), '');
});

/* ------------------------------ 数据模型 ------------------------------ */

function styledSample() {
  const data = createEmptyData();
  addPassage(data, {
    work: '道德经',
    chapter: '第一章',
    text: '道可道，非常道。名可名，非常名。',
    newName: '王弼本',
    newCitation: '中华书局，2011',
  });
  const p1 = findPassage(data, '道德经', '第一章', 1);
  const edition = getEditions(data, '道德经')[0];
  addPassage(data, { work: '道德经', chapter: '第一章', text: '无名天地之始，有名万物之母。', editionId: edition.id });
  const p2 = findPassage(data, '道德经', '第一章', 2);
  addReading(data, { passageId: p1.id, text: '道可道，非恒道。名可名，非恒名。', newName: '帛书本', newCitation: '文物出版社，1980' });
  const commentary = addCommentary(data, {
    passageId: p1.id,
    author: '王弼',
    book: '《老子道德经注》',
    publisher: '中华书局',
    year: '2011',
    page: '12',
    content: '可道之道，指事造形，非其常也。',
  });
  const note = addNote(data, {
    passageId: p1.id,
    content: '道与常：可道与不可道之分。',
    date: '2026-12-26',
    theme: '老子·道论',
  });
  return { data, p1, p2, edition, commentary, note };
}

test('新建的阅读、注、按默认带空 marks；normalizeData 兼容旧数据并清洗非法样式', () => {
  const { data, p1, commentary, note, edition } = styledSample();
  assert.deepEqual(p1.readings[0].marks, []);
  assert.deepEqual(p1.readings[1].marks, []);
  assert.deepEqual(commentary.marks, []);
  assert.deepEqual(note.marks, []);

  // 旧数据（没有 marks 字段）读入后补空数组，其余字段原样保留
  const legacy = JSON.parse(JSON.stringify(data));
  delete legacy.passages[0].readings[0].marks;
  delete legacy.commentaries[0].marks;
  delete legacy.notes[0].marks;
  const loaded = normalizeData(legacy);
  assert.deepEqual(loaded.passages[0].readings[0].marks, []);
  assert.deepEqual(loaded.commentaries[0].marks, []);
  assert.deepEqual(loaded.notes[0].marks, []);
  assert.equal(loaded.passages[0].readings[0].text, p1.readings[0].text);

  // 越界、未知样式、非数组都能容错
  const dirty = JSON.parse(JSON.stringify(data));
  dirty.passages[0].readings[0].marks = [
    { start: 0, end: 3, style: 'underline' },
    { start: 1, end: 2, style: 'wavy' },
    { start: 0, end: 99, style: 'neon' },
    { start: 8, end: 99, style: 'highlight-yellow' },
  ];
  dirty.commentaries[0].marks = 'not-an-array';
  dirty.notes[0].marks = [{ start: -3, end: 2, style: 'box' }];
  const washed = normalizeData(dirty);
  assert.deepEqual(washed.passages[0].readings[0].marks, [
    { start: 0, end: 3, style: 'underline' },
    { start: 8, end: 16, style: 'highlight-yellow' },
  ]);
  assert.deepEqual(washed.commentaries[0].marks, []);
  const noteText = dirty.notes[0].content;
  assert.deepEqual(washed.notes[0].marks, [{ start: 0, end: Math.min(2, noteText.length), style: 'box' }]);
  assert.equal(washed.editions.length, 2);
  assert.equal(washed.editions[0].id, edition.id);
});

test('updateReading：原文、样式与版本名称/出处可在一次保存里原子更新，并同步到同版本其他句', () => {
  const { data, p1, p2, edition } = styledSample();
  const reading = p1.readings[0];
  const beforeP2UpdatedAt = p2.updatedAt;
  const result = updateReading(data, {
    passageId: p1.id,
    readingId: reading.id,
    text: '  道可道，非常道。名可名，非常名。  ',
    marks: [
      { start: 2, end: 5, style: 'underline' },
      { start: 3, end: 7, style: 'highlight-yellow' },
      { start: 7, end: 13, style: 'wavy' },
    ],
    editionName: '王弼本（校订）',
    editionCitation: '中华书局，2011，修订版',
  });
  assert.equal(result.reading.text, '道可道，非常道。名可名，非常名。');
  // 前导 2 个空格裁掉后，区间整体左移 2
  assert.deepEqual(result.reading.marks, [
    { start: 0, end: 3, style: 'underline' },
    { start: 1, end: 5, style: 'highlight-yellow' },
    { start: 5, end: 11, style: 'wavy' },
  ]);
  assert.equal(result.edition.id, edition.id);
  assert.equal(result.edition.name, '王弼本（校订）');
  assert.equal(result.edition.citation, '中华书局，2011，修订版');
  // 同一版本的其他句子自动跟随
  assert.equal(getEdition(data, p2.readings[0].editionId).name, '王弼本（校订）');
  assert.equal(getEditions(data, '道德经')[0].name, '王弼本（校订）');
  // 另一版本不受影响
  assert.equal(getEdition(data, p1.readings[1].editionId).name, '帛书本');
  // 未改动的另一句时间戳不变
  assert.equal(p2.updatedAt, beforeP2UpdatedAt);
  // 旧的阅读对象是同一引用，已更新
  assert.equal(p1.readings[0].marks.length, 3);
});

test('updateReading：版本重名、空版本名、空原文全部拒绝且不改动任何数据', () => {
  const { data, p1 } = styledSample();
  const reading = p1.readings[0];
  updateReading(data, {
    passageId: p1.id,
    readingId: reading.id,
    text: reading.text,
    marks: [{ start: 0, end: 2, style: 'underline' }],
  });
  const snapshot = JSON.stringify(data);

  assert.throws(
    () => updateReading(data, {
      passageId: p1.id,
      readingId: reading.id,
      text: '另起的原文',
      marks: [],
      editionName: '帛书本',
      editionCitation: '改掉的出处',
    }),
    /已有名为“帛书本”的版本/,
  );
  assert.equal(JSON.stringify(data), snapshot, '重名失败后原文、样式与版本都未改变');

  assert.throws(
    () => updateReading(data, { passageId: p1.id, readingId: reading.id, text: '另起的原文', marks: [], editionName: '   ' }),
    /请填写版本名称/,
  );
  assert.equal(JSON.stringify(data), snapshot);

  assert.throws(
    () => updateReading(data, { passageId: p1.id, readingId: reading.id, text: ' \n ', marks: [], editionName: '新名' }),
    /原文不能为空/,
  );
  assert.equal(JSON.stringify(data), snapshot);

  assert.throws(() => updateReading(data, { passageId: p1.id, readingId: 'missing', text: 'x' }), /找不到要修改的版本原文/);
  assert.throws(() => updateReading(data, { passageId: 'missing', readingId: reading.id, text: 'x' }), /找不到要修改的原句/);
});

test('updateReading：兼容旧调用；只改版本信息时保留原文与样式；旧式改文本会清掉过期样式', () => {
  const { data, p1 } = styledSample();
  const reading = p1.readings[0];
  updateReading(data, {
    passageId: p1.id,
    readingId: reading.id,
    text: reading.text,
    marks: [{ start: 0, end: 2, style: 'box' }],
  });
  // 只改版本出处，不传 text / marks
  updateReading(data, { passageId: p1.id, readingId: reading.id, editionCitation: '新出处' });
  assert.equal(reading.text, '道可道，非常道。名可名，非常名。');
  assert.deepEqual(reading.marks, [{ start: 0, end: 2, style: 'box' }]);
  assert.equal(getEdition(data, reading.editionId).citation, '新出处');
  // 旧式调用：文本没变 → 保留样式
  updateReading(data, { passageId: p1.id, readingId: reading.id, text: reading.text });
  assert.deepEqual(reading.marks, [{ start: 0, end: 2, style: 'box' }]);
  // 旧式调用：改了文本却没给样式 → 不留下错位的旧区间
  updateReading(data, { passageId: p1.id, readingId: reading.id, text: '全新的句子。' });
  assert.equal(reading.text, '全新的句子。');
  assert.deepEqual(reading.marks, []);
});

test('updateEdition：可单独改版本名与出处，校验重名与空名；不会冒名顶替别的版本', () => {
  const { data, edition, p1 } = styledSample();
  const updated = updateEdition(data, { id: edition.id, name: '王弼本（重订）', citation: '中华书局，2016' });
  assert.equal(updated.name, '王弼本（重订）');
  assert.equal(updated.citation, '中华书局，2016');
  assert.equal(getEdition(data, p1.readings[0].editionId).name, '王弼本（重订）');
  // 只改名称，不带 citation → 出处保持
  updateEdition(data, { id: edition.id, name: '王弼本' });
  assert.equal(updated.name, '王弼本');
  assert.equal(updated.citation, '中华书局，2016');
  assert.throws(() => updateEdition(data, { id: edition.id, name: '帛书本' }), /已有名为“帛书本”的版本/);
  assert.throws(() => updateEdition(data, { id: edition.id, name: '  ' }), /请填写版本名称/);
  assert.throws(() => updateEdition(data, { id: 'missing', name: '某本' }), /找不到要修改的版本/);
  assert.equal(updated.name, '王弼本');
});

test('updateCommentary / updateNote：保存样式并去首尾空白，旧式改文本清掉过期样式，校验失败不改数据', () => {
  const { data, commentary, note } = styledSample();

  updateCommentary(data, {
    id: commentary.id,
    author: ' 王弼 ',
    book: '《老子道德经注》',
    publisher: '中华书局',
    year: '2011',
    page: '12',
    content: '  可道之道，指事造形。  ',
    marks: [
      { start: 2, end: 5, style: 'box' },
      { start: 3, end: 7, style: 'wavy' },
      { start: 0, end: 4, style: 'highlight-green' },
    ],
  });
  assert.equal(commentary.author, '王弼');
  assert.equal(commentary.content, '可道之道，指事造形。');
  assert.deepEqual(commentary.marks, [
    { start: 0, end: 3, style: 'box' },
    { start: 0, end: 2, style: 'highlight-green' },
    { start: 1, end: 5, style: 'wavy' },
  ]);

  // 旧式调用：同文本保留样式
  updateCommentary(data, {
    id: commentary.id,
    author: '王弼',
    book: '老子道德经注',
    publisher: '中华书局',
    year: '2011',
    page: '12',
    content: commentary.content,
  });
  assert.equal(commentary.marks.length, 3);
  // 旧式调用：改文本清空样式
  updateCommentary(data, {
    id: commentary.id,
    author: '王弼',
    book: '老子道德经注',
    publisher: '中华书局',
    year: '2011',
    page: '12',
    content: '改过的注文。',
  });
  assert.deepEqual(commentary.marks, []);

  // 空作者、空注文、失败时不改内容与样式
  const cSnapshot = JSON.stringify(commentary);
  assert.throws(() => updateCommentary(data, { id: commentary.id, author: ' ', content: 'x', marks: [] }), /请填写注者人名/);
  assert.throws(() => updateCommentary(data, { id: commentary.id, author: '王弼', content: '   ', marks: [] }), /请填写注文/);
  assert.equal(JSON.stringify(commentary), cSnapshot);

  // 按
  updateNote(data, {
    id: note.id,
    content: '  道与常：两种读法。  ',
    marks: [
      { start: 2, end: 4, style: 'highlight-yellow' },
      { start: 4, end: 8, style: 'underline' },
    ],
    date: '2026-12-27',
    theme: '老子·道论',
  });
  assert.equal(note.content, '道与常：两种读法。');
  assert.deepEqual(note.marks, [
    { start: 0, end: 2, style: 'highlight-yellow' },
    { start: 2, end: 6, style: 'underline' },
  ]);
  assert.equal(note.date, '2026-12-27');
  assert.equal(note.theme, '老子·道论');
  // 旧式调用：同文本保留样式
  updateNote(data, { id: note.id, content: note.content, date: '2026-12-27', theme: '新主题' });
  assert.equal(note.marks.length, 2);
  assert.equal(note.theme, '新主题');
  // 日期非法被拒，不改任何字段（包括样式）
  const nSnapshot = JSON.stringify(note);
  assert.throws(() => updateNote(data, { id: note.id, content: '改文', marks: [], date: '2026/12/27', theme: 'X' }), /日期格式应为 YYYY-MM-DD/);
  assert.equal(JSON.stringify(note), nSnapshot);
  assert.throws(() => updateNote(data, { id: note.id, content: '   ', marks: [], date: '2026-12-27', theme: 'X' }), /请填写按文/);
  assert.equal(JSON.stringify(note), nSnapshot);
  // 旧式调用：改文本清空样式
  updateNote(data, { id: note.id, content: '重写的按文。', date: '2026-12-27', theme: '新主题' });
  assert.deepEqual(note.marks, []);
});

test('检索与复制只看纯文本：带样式不影响关键词命中、命中文本与复制格式', () => {
  const { data, p1, commentary, note } = styledSample();
  updateReading(data, {
    passageId: p1.id,
    readingId: p1.readings[0].id,
    text: p1.readings[0].text,
    marks: [
      { start: 0, end: 2, style: 'underline' },
      { start: 2, end: 4, style: 'highlight-yellow' },
      { start: 1, end: 3, style: 'box' },
    ],
  });
  updateCommentary(data, {
    id: commentary.id,
    author: commentary.author,
    book: commentary.book,
    publisher: commentary.publisher,
    year: commentary.year,
    page: commentary.page,
    content: commentary.content,
    marks: [{ start: 0, end: 4, style: 'wavy' }],
  });
  updateNote(data, { id: note.id, content: note.content, marks: [{ start: 0, end: 2, style: 'highlight-green' }], date: note.date, theme: note.theme });

  for (const scope of ['all', 'original', 'commentary', 'note']) {
    const result = searchPassages(data, { scope, query: '道' });
    assert.ok(result.cards.length > 0, `范围 ${scope} 应命中带样式的“道”`);
    const first = result.cards[0];
    const allText = [
      ...first.readings.map((item) => item.text),
      ...first.commentaries.map((item) => item.content),
      ...first.notes.map((item) => item.content),
    ].join('\n');
    assert.ok(allText.includes('道'));
    assert.ok(!allText.includes('yd-mark') && !allText.includes('highlight'));
  }
  const reading = p1.readings[0];
  const copied = formatReadingCopy({ ...reading, edition: getEdition(data, reading.editionId) });
  assert.equal(copied, `【原典】\n版本：王弼本｜出处：中华书局，2011\n${reading.text}`);
  assert.ok(!copied.includes('highlight') && !copied.includes('underline'));
});

/* ------------------------------ 导出与导入 ------------------------------ */

test('数据库导出包含 marks，校验后可往返保留；替换导入完整保留样式', () => {
  const { data, p1, commentary, note } = styledSample();
  updateReading(data, {
    passageId: p1.id,
    readingId: p1.readings[0].id,
    text: p1.readings[0].text,
    marks: [
      { start: 0, end: 3, style: 'underline' },
      { start: 1, end: 5, style: 'highlight-yellow' },
      { start: 2, end: 4, style: 'box' },
    ],
    editionName: '王弼本',
    editionCitation: '中华书局，2011',
  });
  updateCommentary(data, {
    id: commentary.id,
    author: commentary.author,
    book: commentary.book,
    publisher: commentary.publisher,
    year: commentary.year,
    page: commentary.page,
    content: commentary.content,
    marks: [{ start: 0, end: 4, style: 'wavy' }, { start: 1, end: 2, style: 'highlight-green' }],
  });
  const editedNote = updateNote(data, {
    id: note.id,
    content: note.content,
    marks: [{ start: 0, end: 5, style: 'box' }],
    date: note.date,
    theme: note.theme,
  });

  const { payload } = buildExportPayload(data, { type: 'all' });
  const exportedReading = payload.data.passages.find((item) => item.id === p1.id).readings[0];
  assert.deepEqual(exportedReading.marks, [
    { start: 0, end: 3, style: 'underline' },
    { start: 1, end: 5, style: 'highlight-yellow' },
    { start: 2, end: 4, style: 'box' },
  ]);
  assert.deepEqual(payload.data.commentaries[0].marks, [
    { start: 0, end: 4, style: 'wavy' },
    { start: 1, end: 2, style: 'highlight-green' },
  ]);
  assert.deepEqual(payload.data.notes[0].marks, editedNote.marks);

  // 校验（规范化）后仍保留
  const validated = validateDatabaseExport(JSON.parse(JSON.stringify(payload)));
  assert.deepEqual(validated.data.passages.find((item) => item.id === p1.id).readings[0].marks, exportedReading.marks);
  assert.deepEqual(validated.data.commentaries[0].marks, payload.data.commentaries[0].marks);
  assert.deepEqual(validated.data.notes[0].marks, editedNote.marks);

  // 替换导入空库：样式保留
  const target = createEmptyData();
  applyDatabaseImport(target, validated.data, 'replace');
  assert.deepEqual(target.passages.find((item) => item.work === '道德经' && item.sentenceNo === 1).readings[0].marks, exportedReading.marks);
  assert.deepEqual(target.commentaries[0].marks, payload.data.commentaries[0].marks);
  assert.deepEqual(target.notes[0].marks, editedNote.marks);
});

test('合并导入：新句读法、注、按都带上样式；旧导出文件缺 marks 仍可导入；重复判定计入样式', () => {
  const { data, commentary, note } = styledSample();
  updateReading(data, {
    passageId: findPassage(data, '道德经', '第一章', 1).id,
    readingId: findPassage(data, '道德经', '第一章', 1).readings[0].id,
    text: findPassage(data, '道德经', '第一章', 1).readings[0].text,
    marks: [{ start: 0, end: 2, style: 'highlight-green' }],
  });
  updateCommentary(data, {
    id: commentary.id,
    author: commentary.author,
    book: commentary.book,
    publisher: commentary.publisher,
    year: commentary.year,
    page: commentary.page,
    content: commentary.content,
    marks: [{ start: 0, end: 3, style: 'box' }],
  });
  updateNote(data, {
    id: note.id,
    content: note.content,
    marks: [{ start: 0, end: 3, style: 'underline' }],
    date: note.date,
    theme: note.theme,
  });
  const { payload } = buildExportPayload(data, { type: 'all' });
  const validated = validateDatabaseExport(JSON.parse(JSON.stringify(payload)));

  // 合并进空库
  const empty = createEmptyData();
  const summary = applyDatabaseImport(empty, validated.data, 'merge');
  assert.equal(summary.added.passages, 2);
  assert.equal(summary.added.readings, 3);
  assert.deepEqual(empty.passages.find((item) => item.work === '道德经' && item.sentenceNo === 1).readings[0].marks, [{ start: 0, end: 2, style: 'highlight-green' }]);
  assert.deepEqual(empty.commentaries[0].marks, [{ start: 0, end: 3, style: 'box' }]);
  assert.deepEqual(empty.notes[0].marks, [{ start: 0, end: 3, style: 'underline' }]);

  // 再导入一次是幂等的
  const again = applyDatabaseImport(empty, validated.data, 'merge');
  assert.equal(again.added.passages + again.added.readings + again.added.commentaries + again.added.notes + again.added.editions, 0);
  assert.equal(again.skipped.commentaries, 1);
  assert.equal(again.skipped.notes, 1);

  // 目标库已有同文但无样式的注/按：带样式的一条作为不同内容补入，而不是静默丢掉样式
  const plainTarget = createEmptyData();
  addPassage(plainTarget, { work: '道德经', chapter: '第一章', text: '道可道，非常道。名可名，非常名。', newName: '王弼本', newCitation: '中华书局，2011' });
  addPassage(plainTarget, { work: '道德经', chapter: '第一章', text: '无名天地之始，有名万物之母。', editionId: getEditions(plainTarget, '道德经')[0].id });
  addCommentary(plainTarget, {
    passageId: plainTarget.passages[0].id,
    author: '王弼',
    book: '老子道德经注',
    publisher: '中华书局',
    year: '2011',
    page: '12',
    content: commentary.content,
  });
  addNote(plainTarget, {
    passageId: plainTarget.passages[0].id,
    content: note.content,
    date: note.date,
    theme: note.theme,
  });
  const merged = applyDatabaseImport(plainTarget, validated.data, 'merge');
  assert.equal(merged.added.readings, 1, '同版本读法仍按原有规则跳过');
  assert.equal(merged.skipped.readings, 2, '第 1 句的王弼本与第 2 句的王弼本都跳过');
  assert.equal(merged.added.commentaries, 1, '同注文但带样式的版本保留');
  assert.equal(merged.added.notes, 1, '同按文但带样式的版本保留');
  assert.equal(plainTarget.commentaries.length, 2);
  assert.equal(plainTarget.notes.length, 2);
  assert.deepEqual(plainTarget.commentaries.find((item) => item.marks.length > 0).marks, [{ start: 0, end: 3, style: 'box' }]);
  assert.deepEqual(plainTarget.notes.find((item) => item.marks.length > 0).marks, [{ start: 0, end: 3, style: 'underline' }]);

  // 旧版导出文件（完全没有 marks 字段）仍可校验和导入
  const legacyPayload = JSON.parse(JSON.stringify(payload));
  for (const passage of legacyPayload.data.passages) for (const reading of passage.readings) delete reading.marks;
  for (const item of legacyPayload.data.commentaries) delete item.marks;
  for (const item of legacyPayload.data.notes) delete item.marks;
  const legacy = validateDatabaseExport(legacyPayload);
  assert.deepEqual(legacy.data.passages[0].readings[0].marks, []);
  assert.deepEqual(legacy.data.commentaries[0].marks, []);
  assert.deepEqual(legacy.data.notes[0].marks, []);
  const legacyTarget = createEmptyData();
  applyDatabaseImport(legacyTarget, legacy.data, 'merge');
  assert.equal(legacyTarget.passages.length, 2);
  assert.equal(legacyTarget.commentaries.length, 1);
  assert.equal(legacyTarget.commentaries[0].marks.length, 0);
});
