import { clear, h } from './ui.js';
import {
  SOURCE_FIELDS,
  SOURCE_FIELD_LABELS,
  buildSourceIndex,
  comboFieldWrites,
  getSourceSuggestions,
} from './source-suggest.js';
import { closeOtherOverlays, setOverlayCloser } from './suggest-overlay.js';

let panelSeq = 0;
/** 当前页面上活动的联想面板（打开新面板或弹窗/编辑区重建时用于先销毁旧的）。 */
let activeSuggestions = null;

setOverlayCloser('source', () => {
  if (activeSuggestions?.isOpen) activeSuggestions.close();
});

/**
 * 给六个出处输入框（注者、书名、作者、编者、出版社、出版时间）挂上「已有出处」联想面板。
 *
 * - 只出候选：输入、聚焦、上下键都不会改动任何输入框；点选或 Enter 确认后才把值写入。
 * - 完整组合候选一次填满核心四项，并把候选里已填的作者、编者一并填入；候选没有记录作者或编者时
 *   不擦掉用户已填的内容。单字段候选只填当前字段（标「仅填…」）。
 * - 注者、书名在还没输入、仅聚焦时给出最近使用过的前 5 个值（标「最近使用 · 仅填…」），选了同样只填当前字段。
 * - 选完单个注者后，如果这位注者有过完整出处，面板顺势换成他的作者-书名-出版社-出版时间组合，接着选书或版次即可。
 * - 选完单个书名后同理：一本书的注者跟着书走，面板顺势换成以这本书为准的完整组合（书名、注者、出版社、出版时间），
 *   同一本书的不同版次并列保留。
 * - 作者、编者也是出处的一部分：输入它们会按已有注匹配组合，组合候选里会标出「作者 …」「编者 …」。
 * - 面板挂在 body 上固定定位，不被弹窗或原地编辑区的滚动容器裁切。
 * - 同一时间只在页面上保留一个联想面板：新挂上的实例会先销毁旧实例。
 *
 * @param {{
 *   inputs: {
 *     author: HTMLInputElement, book: HTMLInputElement, bookAuthor: HTMLInputElement, editor: HTMLInputElement,
 *     publisher: HTMLInputElement, year: HTMLInputElement,
 *   },
 *   getCommentaries: () => Array<object>,
 *   limit?: number,
 * }} options
 * @returns {{ refresh: () => void, close: () => void, destroy: () => void, readonly open: boolean }}
 */
export function attachSourceSuggestions(options = {}) {
  const { inputs = {}, getCommentaries, limit } = options;
  const first = SOURCE_FIELDS.map((field) => inputs[field]).find(Boolean);
  const doc = options.document || (first ? first.ownerDocument : typeof document !== 'undefined' ? document : null);
  if (!doc) throw new Error('无法确定出处联想面板所在的文档');
  const win = options.window || doc.defaultView || window;

  if (typeof activeSuggestions?.destroy === 'function') activeSuggestions.destroy();

  const index = buildSourceIndex(typeof getCommentaries === 'function' ? getCommentaries() : []);
  const panelId = `yd-suggest-${++panelSeq}`;
  let panel = null;
  let destroyed = false;
  let open = false;
  let active = '';
  let items = [];
  let activeIndex = -1;
  let applying = false;
  let composing = false;
  const teardown = [];

  const readValues = () => {
    const values = {};
    for (const field of SOURCE_FIELDS) values[field] = inputs[field]?.value ?? '';
    return values;
  };

  const close = () => {
    open = false;
    activeIndex = -1;
    items = [];
    if (panel) {
      panel.classList.remove('is-open');
      panel.removeAttribute('data-field');
      clear(panel);
    }
    for (const field of SOURCE_FIELDS) {
      const input = inputs[field];
      if (!input) continue;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }
  };

  const position = () => {
    if (!open || !panel || !active) return;
    const input = inputs[active];
    if (!input || !input.isConnected) {
      close();
      return;
    }
    const rect = input.getBoundingClientRect();
    const viewportW = win.innerWidth || doc.documentElement.clientWidth || 1024;
    const viewportH = win.innerHeight || doc.documentElement.clientHeight || 768;
    if ((rect.width === 0 && rect.height === 0) || rect.bottom <= 0 || rect.top >= viewportH) {
      close();
      return;
    }
    const gap = 4;
    const margin = 8;
    const width = Math.min(Math.max(rect.width, 420), viewportW - margin * 2);
    let left = rect.left;
    if (left + width > viewportW - margin) left = rect.right - width;
    if (left < margin) left = margin;
    panel.style.width = `${Math.round(width)}px`;
    panel.style.left = `${Math.round(left)}px`;
    panel.style.maxHeight = `${Math.min(280, Math.max(96, viewportH - margin * 2))}px`;
    panel.style.top = `${Math.round(rect.bottom + gap)}px`;
    const height = panel.offsetHeight;
    let top = rect.bottom + gap;
    if (top + height > viewportH - margin) {
      const above = rect.top - gap - height;
      if (above >= margin) top = above;
      else top = Math.max(margin, viewportH - margin - height);
    }
    panel.style.top = `${Math.round(top)}px`;
  };

  const setActiveIndex = (next) => {
    if (!panel) return;
    activeIndex = next;
    const rows = [...panel.children];
    rows.forEach((row, i) => {
      const on = i === next;
      row.classList.toggle('is-active', on);
      row.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const input = inputs[active];
    if (input) {
      if (next >= 0 && rows[next]) input.setAttribute('aria-activedescendant', rows[next].id);
      else input.removeAttribute('aria-activedescendant');
    }
    const row = rows[next];
    if (row) {
      const top = row.offsetTop;
      const bottom = top + row.offsetHeight;
      if (top < panel.scrollTop) panel.scrollTop = top;
      else if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight;
    }
  };

  const writeValue = (input, value) => {
    if (!input || input.value === value) return;
    input.value = value;
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
  };

  const choose = (index) => {
    const item = items[index];
    if (!item || destroyed) return;
    applying = true;
    try {
      if (item.kind === 'combo') {
        for (const { field, value } of comboFieldWrites(item.values)) writeValue(inputs[field], value);
      } else {
        writeValue(inputs[item.field], item.value);
      }
    } finally {
      applying = false;
    }
    // 点选单个注者或书名（最近推荐或输入匹配到的名字）：只填好当前字段后，若这个名字已有四项齐全的出处，
    // 面板立刻换成对应组合（作者→他的书；书名→这本书的注者与版次），接着选具体组合；
    // 只有半成品旧注的名字没有组合可选，面板收起。
    if (item.kind === 'single' && (item.field === 'author' || item.field === 'book')) {
      active = item.field;
      refresh();
      if (open && items.length > 0) return;
    }
    close();
  };

  const makeComboRow = (item, i) => {
    const sub = [];
    const sep = () => h('span', { cls: 'yd-suggest-sep', text: '·', attrs: { 'aria-hidden': 'true' } });
    if (item.values.bookAuthor) {
      sub.push(h('span', { cls: 'yd-suggest-book-author', text: `作者 ${item.values.bookAuthor}` }));
      sub.push(sep());
    }
    if (item.values.editor) {
      sub.push(h('span', { cls: 'yd-suggest-editor', text: `编者 ${item.values.editor}` }));
      sub.push(sep());
    }
    sub.push(h('span', { cls: 'yd-suggest-publisher', text: item.values.publisher }));
    sub.push(sep());
    sub.push(h('span', { cls: 'yd-suggest-year', text: item.values.year }));
    if (item.count > 1) sub.push(h('span', { cls: 'yd-suggest-count', text: `用过 ${item.count} 次` }));
    const row = h(
      'div',
      {
        cls: 'yd-suggest-item is-combo',
        attrs: {
          role: 'option',
          id: `${panelId}-opt-${i}`,
          'aria-selected': 'false',
          'data-kind': 'combo',
          'data-author': item.values.author,
          'data-book': item.values.book,
          'data-book-author': item.values.bookAuthor || '',
          'data-editor': item.values.editor || '',
          'data-publisher': item.values.publisher,
          'data-year': item.values.year,
          'data-index': i,
        },
      },
      h(
        'div',
        { cls: 'yd-suggest-body' },
        h(
          'div',
          { cls: 'yd-suggest-main' },
          h('span', { cls: 'yd-suggest-author', text: item.values.author }),
          h('span', { cls: 'yd-suggest-sep', text: '·', attrs: { 'aria-hidden': 'true' } }),
          h('span', { cls: 'yd-suggest-book', text: `《${item.values.book}》` }),
        ),
        h('div', { cls: 'yd-suggest-sub' }, sub),
      ),
    );
    return row;
  };

  const makeSingleRow = (item, i) => {
    const label = SOURCE_FIELD_LABELS[item.field] || item.field;
    const valueText = item.field === 'book' ? `《${item.value}》` : item.value;
    const isRecent = item.recent === true;
    const kindLabel = isRecent ? `最近使用 · 仅填${label}` : `仅填${label}`;
    return h(
      'div',
      {
        cls: 'yd-suggest-item is-single',
        attrs: {
          role: 'option',
          id: `${panelId}-opt-${i}`,
          'aria-selected': 'false',
          'data-kind': 'single',
          'data-field': item.field,
          'data-value': item.value,
          'data-recent': isRecent ? 'true' : undefined,
          'data-index': i,
          'aria-label': `${item.value}，${isRecent ? '最近使用，' : ''}仅填${label}`,
        },
      },
      h('span', { cls: 'yd-suggest-single-value', text: valueText }),
      h('span', { cls: 'yd-suggest-kind', text: kindLabel }),
    );
  };

  const renderPanel = () => {
    clear(panel);
    items.forEach((item, i) => {
      const row = item.kind === 'combo' ? makeComboRow(item, i) : makeSingleRow(item, i);
      row.addEventListener('mousemove', () => {
        if (activeIndex !== i) setActiveIndex(i);
      });
      row.addEventListener('click', (event) => {
        event.preventDefault();
        choose(i);
      });
      panel.appendChild(row);
    });
    if (items.some((item) => item.kind === 'combo') && items.some((item) => item.kind === 'single')) {
      const firstSingle = items.findIndex((item) => item.kind === 'single');
      if (firstSingle > 0) panel.children[firstSingle]?.classList.add('has-divider');
    }
  };

  const refresh = () => {
    if (destroyed || !active || !panel) return;
    const input = inputs[active];
    if (!input || !input.isConnected || input.disabled || input.readOnly) {
      close();
      return;
    }
    const next = getSourceSuggestions(index, { field: active, values: readValues() }, limit ? { limit } : undefined);
    if (next.length === 0) {
      close();
      return;
    }
    closeOtherOverlays('source');
    items = next;
    open = true;
    activeIndex = -1;
    panel.dataset.field = active;
    panel.classList.add('is-open');
    renderPanel();
    for (const field of SOURCE_FIELDS) {
      const other = inputs[field];
      if (other) other.setAttribute('aria-expanded', field === active ? 'true' : 'false');
    }
    input.removeAttribute('aria-activedescendant');
    position();
  };

  const makeKeyDown = (fieldName) => (event) => {
    if (destroyed || event.isComposing || event.keyCode === 229) return;
    if (active !== fieldName) return;
    if (!open) {
      if (event.key === 'ArrowDown') {
        refresh();
        if (open && items.length > 0) {
          event.preventDefault();
          event.stopPropagation();
          setActiveIndex(0);
        }
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex((activeIndex + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(activeIndex <= 0 ? items.length - 1 : activeIndex - 1);
    } else if (event.key === 'Enter') {
      if (activeIndex >= 0 && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        choose(activeIndex);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      close();
    }
  };

  if (doc.body) {
    panel = h('div', {
      cls: 'yd-suggest-panel',
      attrs: { id: panelId, role: 'listbox', 'aria-label': '已有出处联想' },
    });
    doc.body.appendChild(panel);
    const onPanelPointerDown = (event) => event.preventDefault();
    const onPanelMouseDown = (event) => event.preventDefault();
    panel.addEventListener('pointerdown', onPanelPointerDown);
    panel.addEventListener('mousedown', onPanelMouseDown);
    teardown.push(() => panel.remove());
  }

  for (const fieldName of SOURCE_FIELDS) {
    const input = inputs[fieldName];
    if (!input) continue;
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', panelId);
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('autocomplete', 'off');
    const handlers = {
      focus: () => {
        if (destroyed) return;
        active = fieldName;
        refresh();
      },
      input: () => {
        if (destroyed || applying || composing) return;
        active = fieldName;
        refresh();
      },
      compositionstart: () => {
        if (destroyed) return;
        composing = true;
        active = fieldName;
        close();
      },
      compositionend: () => {
        if (destroyed) return;
        composing = false;
        active = fieldName;
        refresh();
      },
      keydown: makeKeyDown(fieldName),
      focusout: () => {
        win.setTimeout(() => {
          if (destroyed || !open) return;
          const focused = doc.activeElement;
          if (focused && SOURCE_FIELDS.some((name) => inputs[name] === focused)) return;
          close();
        }, 0);
      },
    };
    for (const [name, handler] of Object.entries(handlers)) {
      input.addEventListener(name, handler);
      teardown.push(() => input.removeEventListener(name, handler));
    }
  }

  const onDocPointerDown = (event) => {
    if (!open || !panel) return;
    const target = event.target;
    if (target && panel.contains(target)) return;
    if (target && SOURCE_FIELDS.some((name) => inputs[name] && (inputs[name] === target || inputs[name].contains?.(target)))) return;
    close();
  };
  const onViewportChange = () => {
    if (open) position();
  };
  doc.addEventListener('pointerdown', onDocPointerDown, true);
  win.addEventListener('scroll', onViewportChange, true);
  win.addEventListener('resize', onViewportChange);
  teardown.push(() => doc.removeEventListener('pointerdown', onDocPointerDown, true));
  teardown.push(() => win.removeEventListener('scroll', onViewportChange, true));
  teardown.push(() => win.removeEventListener('resize', onViewportChange));

  const notice = {
    refresh: () => {
      if (active) refresh();
    },
    close,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      close();
      for (const off of teardown.splice(0)) {
        try {
          off();
        } catch {
          // 忽略已随 DOM 移除的清理
        }
      }
      if (activeSuggestions === notice) activeSuggestions = null;
    },
    get open() {
      return open;
    },
    get isOpen() {
      return open;
    },
    get items() {
      return items;
    },
  };
  activeSuggestions = notice;
  return notice;
}
