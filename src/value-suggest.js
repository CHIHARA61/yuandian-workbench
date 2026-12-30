/**
 * 原典表单的简单输入建议：原典名、篇目名都只取自已有原典数据，仅作候选，不限制输入新名字。
 * 纯逻辑，不依赖 Obsidian / DOM，方便单元测试。
 */
export function normalizeSuggestText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\s\u3000]+/g, '')
    .toLowerCase();
}

/** 过滤建议项：空查询返回全部；否则按包含匹配（已经打全的值不再列出），前缀匹配在前，其余保持原有顺序。 */
export function filterValueSuggestions(items = [], query = '') {
  const list = Array.isArray(items) ? items : [];
  const q = normalizeSuggestText(query);
  if (!q) return list.slice();
  const prefix = [];
  const middle = [];
  for (const item of list) {
    if (!item || item.value === undefined) continue;
    const norm = normalizeSuggestText(item.value);
    const at = norm.indexOf(q);
    if (at === -1) continue;
    if (norm === q) continue; // 已经打全的已有名字不再重复推荐
    if (at === 0) prefix.push(item);
    else middle.push(item);
  }
  return prefix.concat(middle);
}

/** 已有原典的候选项：value 是原典名，meta 写明已有句数；排序与工作台原典列表一致。 */
export function buildWorkSuggestions(data) {
  const counts = new Map();
  for (const passage of data?.passages || []) {
    if (!passage?.work) continue;
    counts.set(passage.work, (counts.get(passage.work) || 0) + 1);
  }
  let compare;
  try {
    const collator = new Intl.Collator('zh-Hans-CN');
    compare = (a, b) => collator.compare(a, b);
  } catch {
    compare = (a, b) => a.localeCompare(b);
  }
  return [...counts.keys()].sort(compare).map((work) => ({
    value: work,
    meta: `已有原典 · ${counts.get(work)} 句`,
  }));
}

/** 已有篇目的候选项：work 为空时列出所有原典的已有篇目（与原来篇目 datalist 的范围一致）。 */
export function buildChapterSuggestions(data, work = '') {
  const counts = new Map();
  for (const passage of data?.passages || []) {
    if (!passage?.chapter) continue;
    if (work && passage.work !== work) continue;
    counts.set(passage.chapter, (counts.get(passage.chapter) || 0) + 1);
  }
  return [...counts.entries()].map(([chapter, count]) => ({
    value: chapter,
    meta: `已有篇目 · ${count} 句`,
  }));
}
