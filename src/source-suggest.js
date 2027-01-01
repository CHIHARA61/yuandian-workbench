/**
 * 注的出处联想：根据已有注里的注者、书名、作者、编者、出版社、出版时间，给出可点选的出处组合。
 *
 * - 「完整组合」要求核心四项（注者、书名、出版社、出版时间）齐全；缺项的旧注不进入组合，避免把“待补”带进新注。
 * - 作者、编者（所据书目的作者与编者）是可选的补充信息：已有注里填了就随组合一起记住、一起填入；
 *   旧注没有填也不影响它成为完整组合，只是这两项为空。
 * - 单字段候选只用于没有任何其他已填内容的字段，相当于原来的作者名 datalist，选了也只填当前字段。
 * - 注者、书名还没输入、仅聚焦时，按注的最近使用时间（updatedAt 优先，其次 createdAt，再其次出现顺序）
 *   推荐去重后的前 5 个值，同样只是单字段候选；作者、编者、出版社、出版时间不做空 focus 推荐。
 * - 联想只出候选，不自动写任何输入框；只有用户点选或键盘确认才填入。
 */
export const SOURCE_FIELDS = ['author', 'book', 'bookAuthor', 'editor', 'publisher', 'year'];

/** 构成完整出处组合所需的字段：注者、书名、出版社、出版时间。 */
export const REQUIRED_SOURCE_FIELDS = ['author', 'book', 'publisher', 'year'];

/** 可选补充字段：所据书目的作者、编者。 */
export const OPTIONAL_SOURCE_FIELDS = ['bookAuthor', 'editor'];

export const SOURCE_FIELD_LABELS = {
  author: '注者',
  book: '书名',
  bookAuthor: '作者',
  editor: '编者',
  publisher: '出版社',
  year: '出版时间',
};

const MAX_SUGGESTIONS = 8;
const RECENT_SUGGESTION_LIMIT = 5;
const KEY_SEP = '\u0001';

/** 比较用的归一化：全半角统一、去空白、去书名号、英文小写。只用于匹配，不改写显示值。 */
export function normalizeSourceValue(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[《》〈〉]/g, '')
    .toLowerCase();
}

function clean(value) {
  return String(value ?? '').trim();
}

/** 书名的显示值：去掉外层书名号，界面统一再加《》。 */
function displayBook(value) {
  const book = clean(value);
  if (book.length >= 2 && book.startsWith('《') && book.endsWith('》')) {
    return book.slice(1, -1).trim();
  }
  return book;
}

function emptySingles() {
  return {
    author: new Map(),
    book: new Map(),
    bookAuthor: new Map(),
    editor: new Map(),
    publisher: new Map(),
    year: new Map(),
  };
}

function parseUsageTime(value) {
  if (typeof value !== 'string' || !value.trim()) return 0;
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

/**
 * 从注列表构建出处索引：
 * - combos：核心四项齐全的出处组合，按归一化后的全部六项去重（作者、编者不同算不同组合），
 *   记录使用次数、最近一次出现的顺序与写法；旧注缺作者或编者时，组合里对应值为空。
 * - singles：每个字段单独出现过的值，同样按归一化值去重并计数；usedAt 是该值最近一次被哪条注用到
 *   （取这条注的 updatedAt 与 createdAt 中较晚的时间戳，缺失或无效为 0）。
 */
export function buildSourceIndex(commentaries = []) {
  const combos = new Map();
  const singles = emptySingles();
  let order = 0;

  for (const commentary of Array.isArray(commentaries) ? commentaries : []) {
    if (!commentary || typeof commentary !== 'object') continue;
    order += 1;
    const values = {
      author: clean(commentary.author),
      book: displayBook(commentary.book),
      bookAuthor: clean(commentary.bookAuthor),
      editor: clean(commentary.editor),
      publisher: clean(commentary.publisher),
      year: clean(commentary.year),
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

/**
 * 最近使用过的单字段值（注者或书名）：去重后按最近使用时间倒序，时间相同按在注列表里靠后的在前。
 * 没有可用时间时退回出现顺序；不返回出版社、出版时间或空值。
 */
export function getRecentSourceValues(index, field, limit = RECENT_SUGGESTION_LIMIT) {
  if (field !== 'author' && field !== 'book') return [];
  const max = Number.isInteger(limit) && limit > 0 ? limit : RECENT_SUGGESTION_LIMIT;
  const entries = [...(index?.singles?.[field]?.values?.() || [])];
  entries.sort((a, b) => (b.usedAt || 0) - (a.usedAt || 0) || b.order - a.order);
  return entries.slice(0, max).map((entry) => ({
    kind: 'single',
    field,
    value: entry.value,
    count: entry.count,
    order: entry.order,
    usedAt: entry.usedAt || 0,
    recent: true,
  }));
}

/**
 * 点选一个完整组合候选时，各字段要写入的值。
 * - 注者、书名、出版社、出版时间：始终按候选写入（完整组合里这四项必有值）。
 * - 作者、编者：候选里有非空值才写入；候选来自未填这两项的旧注时跳过，
 *   免得只因为旧记录没记这两项，就把用户已经输好的作者或编者清掉。
 */
export function comboFieldWrites(values = {}) {
  const writes = [];
  for (const field of SOURCE_FIELDS) {
    const value = String(values?.[field] ?? '');
    if (OPTIONAL_SOURCE_FIELDS.includes(field) && !value) continue;
    writes.push({ field, value });
  }
  return writes;
}

/**
 * 计算某字段当前应显示的联想。
 *
 * @param {{combos: Array, singles: Object}} index buildSourceIndex 的结果
 * @param {{field: string, values: Record<string, string>}} query field 是正在输入的字段，values 是四个输入框的当前值
 * @returns {Array<{kind: 'combo', key: string, values: Record<string,string>, count: number, order: number, score: number}
 *   | {kind: 'single', field: string, value: string, count: number, order: number, score: number, recent?: boolean, usedAt?: number}>}
 */
export function getSourceSuggestions(index, { field, values = {} } = {}, options = {}) {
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
  // 什么线索都没有（当前字段为空，其他字段也全空）：
  // 注者、书名给出最近使用过的前 5 个值；作者、编者、出版社、出版时间不推荐。
  if (!current && !hasOther) {
    return getRecentSourceValues(index, field);
  }

  const typedOf = (f) => (f === field ? current : others[f]);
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
    // 六个字段（包括空着的作者、编者）已经和这条组合完全一致：无需再联想
    if (SOURCE_FIELDS.every((f) => typedOf(f) === norms[f])) continue;
    combos.push({
      kind: 'combo',
      key: combo.key,
      values: { ...combo.values },
      count: combo.count,
      order: combo.order,
      score,
    });
  }
  combos.sort((a, b) => b.score - a.score || b.count - a.count || b.order - a.order);
  const topCombos = combos.slice(0, limit);

  let singleItems = [];
  if (!hasOther && current) {
    const comboValues = new Set(combos.map((combo) => normalizeSourceValue(combo.values[field])));
    singleItems = [];
    for (const single of index?.singles?.[field]?.values?.() || []) {
      if (single.norm === current) continue; // 已经完整打出这个值，单字段候选没有意义
      if (!single.norm.includes(current)) continue;
      if (comboValues.has(single.norm)) continue; // 完整组合里已经带着同一个当前字段值
      let score = 1;
      if (single.norm.startsWith(current)) score = 2;
      singleItems.push({
        kind: 'single',
        field,
        value: single.value,
        count: single.count,
        order: single.order,
        score,
      });
    }
    singleItems.sort(
      (a, b) => b.score - a.score || b.count - a.count || a.value.localeCompare(b.value, 'zh-Hans-CN'),
    );
  }

  return topCombos.concat(singleItems.slice(0, Math.max(0, limit - topCombos.length)));
}
