import { clear, h } from './ui.js';
import { filterValueSuggestions } from './value-suggest.js';
import { closeOtherOverlays, setOverlayCloser } from './suggest-overlay.js';

let panelSeq = 0;
let activeValueSuggestions = null;

setOverlayCloser('value', () => {
  if (activeValueSuggestions?.isOpen) activeValueSuggestions.close();
});

/**
 * 给一个输入框挂上和出处联想同款外观的简单建议浮层（用于原典名、篇目名等已有值的候选）。
 *
 * - 聚焦且输入框为空时列出全部已有候选；输入后按包含过滤，前缀匹配在前；没有命中就收起，不阻止输入新名字。
 * - 只出候选：点选（或方向键 + Enter）才把该值写进输入框并派发 input 事件，交给原表单做联动。
 * - 浮层面板沿用 .yd-suggest-panel 样式，固定在视口上，不被弹窗的滚动区域裁切。
 *
 * @param {{ input: HTMLInputElement, getItems: () => Array<{value: string, meta?: string}>, ariaLabel?: string }} options
 */
export function attachValueSuggestions({ input, getItems, ariaLabel = '已有内容' } = {}) {
  if (!input) throw new Error('attachValueSuggestions 需要一个输入框');
  const doc = input.ownerDocument;
  const win = doc.defaultView || window;
  const panelId = `yd-value-suggest-${++panelSeq}`;

  let panel = null;
  let destroyed = false;
  let open = false;
  let items = [];
  let activeIndex = -1;
  let applying = false;
  let composing = false;
  const teardown = [];

  const readItems = () => filterValueSuggestions(typeof getItems === 'function' ? getItems() : [], input.value);

  const close = () => {
    open = false;
    activeIndex = -1;
    items = [];
    if (panel) {
      panel.classList.remove('is-open');
      clear(panel);
    }
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    if (activeValueSuggestions === notice) activeValueSuggestions = null;
  };

  const position = () => {
    if (!open || !panel) return;
    if (!input.isConnected) {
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
    const width = Math.min(Math.max(rect.width, 280), viewportW - margin * 2);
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
    rows.forEach((row, index) => {
      const on = index === next;
      row.classList.toggle('is-active', on);
      row.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (next >= 0 && rows[next]) input.setAttribute('aria-activedescendant', rows[next].id);
    else input.removeAttribute('aria-activedescendant');
    const row = rows[next];
    if (row) {
      const top = row.offsetTop;
      const bottom = top + row.offsetHeight;
      if (top < panel.scrollTop) panel.scrollTop = top;
      else if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight;
    }
  };

  const choose = (index) => {
    const item = items[index];
    if (!item || destroyed) return;
    applying = true;
    try {
      if (input.value !== item.value) {
        input.value = item.value;
        input.dispatchEvent(new win.Event('input', { bubbles: true }));
      }
    } finally {
      applying = false;
    }
    close();
  };

  const renderRows = () => {
    clear(panel);
    items.forEach((item, index) => {
      const row = h(
        'div',
        {
          cls: ['yd-suggest-item', 'is-single', 'yd-value-suggest-item'],
          attrs: {
            role: 'option',
            id: `${panelId}-opt-${index}`,
            'data-index': index,
            'data-value': item.value,
            'aria-selected': 'false',
          },
        },
        h('span', { cls: 'yd-suggest-single-value', text: item.value }),
        item.meta ? h('span', { cls: 'yd-suggest-kind', text: item.meta }) : null,
      );
      row.addEventListener('mousemove', () => {
        if (activeIndex !== index) setActiveIndex(index);
      });
      row.addEventListener('click', (event) => {
        event.preventDefault();
        choose(index);
      });
      panel.appendChild(row);
    });
  };

  const refresh = () => {
    if (destroyed || !panel) return;
    if (!input.isConnected || input.disabled || input.readOnly) {
      close();
      return;
    }
    const next = readItems();
    if (next.length === 0) {
      close();
      return;
    }
    if (activeValueSuggestions && activeValueSuggestions !== notice) activeValueSuggestions.close();
    closeOtherOverlays('value');
    items = next;
    activeIndex = -1;
    open = true;
    activeValueSuggestions = notice;
    renderRows();
    panel.classList.add('is-open');
    input.setAttribute('aria-expanded', 'true');
    input.removeAttribute('aria-activedescendant');
    position();
  };

  const onKeyDown = (event) => {
    if (destroyed || event.isComposing || event.keyCode === 229) return;
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        refresh();
        if (open && items.length > 0) {
          event.preventDefault();
          event.stopPropagation();
          setActiveIndex(event.key === 'ArrowUp' ? items.length - 1 : 0);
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
      attrs: { id: panelId, role: 'listbox', 'aria-label': ariaLabel },
    });
    panel.dataset.suggest = 'value';
    doc.body.appendChild(panel);
    const prevent = (event) => event.preventDefault();
    panel.addEventListener('pointerdown', prevent);
    panel.addEventListener('mousedown', prevent);
    teardown.push(() => panel.remove());
  }

  input.removeAttribute('list');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', panelId);
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('autocomplete', 'off');

  const handlers = {
    focus: () => {
      if (destroyed) return;
      refresh();
    },
    input: () => {
      if (destroyed || applying || composing) return;
      refresh();
    },
    compositionstart: () => {
      if (destroyed) return;
      composing = true;
      close();
    },
    compositionend: () => {
      if (destroyed) return;
      composing = false;
      refresh();
    },
    keydown: onKeyDown,
    focusout: () => {
      win.setTimeout(() => {
        if (destroyed || !open) return;
        if (doc.activeElement === input) return;
        close();
      }, 0);
    },
  };
  for (const [name, handler] of Object.entries(handlers)) {
    input.addEventListener(name, handler);
    teardown.push(() => input.removeEventListener(name, handler));
  }

  const onDocPointerDown = (event) => {
    if (!open || !panel) return;
    const target = event.target;
    if (target && (panel.contains(target) || target === input || input.contains?.(target))) return;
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
      if (doc.activeElement === input) refresh();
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
    },
    get isOpen() {
      return open;
    },
    get items() {
      return items;
    },
  };
  return notice;
}
