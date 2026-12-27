// 原典注疏工作台 · 文本轻量样式（纯函数，不依赖 Obsidian / DOM，可在 Node 中直接测试）
//
// 正文仍是纯文本，样式单独存为 marks 数组：{ start, end, style }。
// start / end 是相对纯文本的 UTF-16 偏移（与 textarea 的 selectionStart / selectionEnd 一致），区间左闭右开。
// 目前支持八档样式，分组如下：
// - 字下标记组：下划线 / 波浪线 / 底部圈点（三选一，互斥；都是字底部的记号）；
// - 高亮组：黄色高亮 / 绿色高亮（二选一，互斥）；
// - 独立组：方框、加粗、斜体（各自独立，可与任何其他组叠加）。
// 不同组的样式可以叠加在同一段文字上；检索、复制、字数校验都只看纯文本，不受样式影响。

export const MARK_STYLES = ['underline', 'wavy', 'emphasis', 'box', 'bold', 'italic', 'highlight-yellow', 'highlight-green'];

export const MARK_GROUPS = {
  underline: 'line',
  wavy: 'line',
  emphasis: 'line',
  box: 'box',
  bold: 'bold',
  italic: 'italic',
  'highlight-yellow': 'highlight',
  'highlight-green': 'highlight',
};

export const MARK_LABELS = {
  underline: '下划线',
  wavy: '波浪线',
  emphasis: '底部圈点',
  box: '方框',
  bold: '加粗',
  italic: '斜体',
  'highlight-yellow': '黄色高亮',
  'highlight-green': '绿色高亮',
};

/** 渲染嵌套顺序：从外到内。方框最外，接着高亮、加粗、斜体，字下标记在最内层直接作用于文字。 */
export const MARK_STACK_ORDER = ['box', 'highlight-yellow', 'highlight-green', 'bold', 'italic', 'underline', 'wavy', 'emphasis'];

const STACK_RANK = Object.fromEntries(MARK_STACK_ORDER.map((style, index) => [style, index]));

function styleRank(style) {
  return STACK_RANK[style] ?? MARK_STACK_ORDER.length;
}

function isHighSurrogate(code) {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code) {
  return code >= 0xdc00 && code <= 0xdfff;
}

/** 把选区边界从代理对中间挪开，避免把生僻字或 emoji 切一半。 */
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

export function cloneMarks(marks) {
  return (Array.isArray(marks) ? marks : [])
    .filter((mark) => mark && typeof mark === 'object')
    .map((mark) => ({ start: mark.start, end: mark.end, style: mark.style }));
}

/**
 * 规范化样式区间：
 * - 丢弃不认识的样式、空区间、越界或非数字的区间；
 * - 超界部分夹到正文长度内，边界不切开代理对；
 * - 同一组样式互斥：按（起点靠前、范围更长、原顺序靠前）优先，后来的重叠部分被裁掉；
 * - 相邻或重叠的同一档样式合并成一段；
 * - 输出按起点排序，同一位置按渲染嵌套顺序排列。
 * 始终返回新数组、新对象，不修改入参。
 */
export function normalizeMarks(rawMarks, rawText) {
  const value = String(rawText ?? '');
  const length = value.length;
  if (!Array.isArray(rawMarks) || length === 0) return [];

  const candidates = [];
  rawMarks.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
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

  const acceptedByGroup = new Map();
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
  const lastByStyle = new Map();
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

/** 从所有符合 filter 的样式中减去 [start, end)，跨区间的样式会被切成左右两段。 */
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

/**
 * 选区内每档样式是否“整段都已有”，用于工具栏的按下态与切换逻辑。
 * 只有选区非空且被该样式完整覆盖时才算已有；部分覆盖按“没有”处理。
 */
export function selectionStyleState(rawMarks, start, end, rawText) {
  const state = Object.fromEntries(MARK_STYLES.map((style) => [style, false]));
  const value = String(rawText ?? '');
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

/**
 * 对选区内点击某档样式：
 * - 选区已经整段具备该样式 → 从选区里取消这档样式（其他组不受影响）；
 * - 否则 → 在选区内应用这档样式，并替换同组的其他样式（下划线↔波浪线、黄高亮↔绿高亮）；
 * - 其他组的样式保持不动，因此方框、线型、高亮可以叠加。
 */
export function toggleMarkStyle(rawMarks, start, end, style, rawText) {
  const value = String(rawText ?? '');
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

/**
 * 文本在 textarea 里被编辑后，按“最小替换区间”（公共前缀 + 公共后缀）调整样式偏移。
 * - 纯插入：落在样式区间内部或两端的插入都并入样式（在样式末尾继续输入仍是同样式）；
 * - 纯删除 / 替换：样式随文字收短、平移；整段样式被删掉时一并移除，新输入的字符不凭空继承；
 *   只有部分与删除区重叠的样式保留下来，并接到替换后的文字上。
 */
export function adjustMarksForEdit(rawMarks, rawOldText, rawNewText) {
  const oldText = String(rawOldText ?? '');
  const newText = String(rawNewText ?? '');
  const marks = normalizeMarks(rawMarks, oldText);
  if (oldText === newText) return marks;

  let prefix = 0;
  const maxPrefix = Math.min(oldText.length, newText.length);
  while (prefix < maxPrefix && oldText.charCodeAt(prefix) === newText.charCodeAt(prefix)) prefix += 1;
  // 不让公共前缀停在代理对中间
  while (prefix > 0 && prefix < oldText.length && prefix < newText.length
    && isLowSurrogate(oldText.charCodeAt(prefix)) && isHighSurrogate(oldText.charCodeAt(prefix - 1))
    && isLowSurrogate(newText.charCodeAt(prefix)) && isHighSurrogate(newText.charCodeAt(prefix - 1))) {
    prefix -= 1;
  }
  let oldEnd = oldText.length;
  let newEnd = newText.length;
  while (oldEnd > prefix && newEnd > prefix && oldText.charCodeAt(oldEnd - 1) === newText.charCodeAt(newEnd - 1)) {
    oldEnd -= 1;
    newEnd -= 1;
  }
  // 公共后缀也不停在代理对中间：停在低代理之前（即把整个代理对留在变更区）
  while (oldEnd > prefix && oldEnd < oldText.length && isLowSurrogate(oldText.charCodeAt(oldEnd)) && isHighSurrogate(oldText.charCodeAt(oldEnd - 1))
    && newEnd > prefix && newEnd < newText.length && isLowSurrogate(newText.charCodeAt(newEnd)) && isHighSurrogate(newText.charCodeAt(newEnd - 1))) {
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
      // 纯插入，插入位置为 prefix
      if (prefix < start) {
        start += inserted;
        end += inserted;
      } else if (prefix <= end) {
        end += inserted;
      }
    } else if (end <= prefix) {
      // 样式完全在修改区之前，不动
    } else if (start >= oldEnd) {
      // 样式完全在修改区之后，随长度变化平移
      start += delta;
      end += delta;
    } else if (prefix <= start && end <= oldEnd) {
      // 整段样式被替换掉：不保留样式
      continue;
    } else {
      // 与替换区部分重叠：保留未删掉的部分，并把替换后的文字接到仍在的样式上
      start = start < prefix ? start : prefix;
      end = end > oldEnd ? end + delta : prefix + inserted;
      if (end < start) end = start;
    }
    if (end > start) next.push({ start, end, style: mark.style });
  }
  return normalizeMarks(next, newText);
}

/**
 * 保存前按编辑规则去首尾空白，并同步调整样式区间。
 * 模型层拿到的 text 可能是未去空白的编辑器原值，marks 相对这个原值定位。
 */
export function trimFormattedText(rawText, rawMarks) {
  const raw = String(rawText ?? '');
  const trimmed = raw.trim();
  if (trimmed === raw) return { text: trimmed, marks: normalizeMarks(rawMarks, raw) };
  if (!trimmed) return { text: '', marks: [] };
  const leading = raw.length - raw.trimStart().length;
  const shifted = normalizeMarks(rawMarks, raw).map((mark) => ({
    start: mark.start - leading,
    end: mark.end - leading,
    style: mark.style,
  }));
  return { text: trimmed, marks: normalizeMarks(shifted, trimmed) };
}

/** 用于导入合并时判断两条内容的样式是否一致。 */
export function marksKey(rawMarks, rawText) {
  return normalizeMarks(rawMarks, rawText)
    .map((mark) => `${mark.start}-${mark.end}:${mark.style}`)
    .join('|');
}
