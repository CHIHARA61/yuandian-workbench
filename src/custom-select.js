import { clear, h, icon } from './ui.js';
import { closeOtherOverlays, setOverlayCloser } from './suggest-overlay.js';

let pickerSeq = 0;
let activePicker = null;

setOverlayCloser('picker', () => {
  if (activePicker?.isOpen) activePicker.close();
});

/**
 * 与出处联想同风格的自定义下拉选择器，替代原生 <select>（原生选项弹层跟随系统样式，无法统一）。
 *
 * - 外观像输入框的按钮：显示当前选项文字与箭头；点开后的选项面板沿用 .yd-suggest-panel 浮层样式。
 * - 键盘：Enter / 空格 / ↓ / ↑ 打开，↑↓ 在可选项之间移动，Enter / 空格 选定，Esc 收起，Tab 移走焦点并收起；
 *   禁用的选项（如本句已录入的版本）可见但不可选。
 * - API 兼容原来的取值习惯：control.value 读当前值，control.el 是按钮（放进表单位置），
 *   control.setOptions(list, preferredValue) 重建选项并选默认值，用户选定后回调 onChange(value)。
 */
export function createCustomSelect({ options = [], value = '', ariaLabel = '', placeholder = '请选择', onChange = null } = {}) {
  const el = h('button', {
    cls: 'yd-select-trigger',
    attrs: {
      type: 'button',
      role: 'combobox',
      'aria-haspopup': 'listbox',
      'aria-expanded': 'false',
      'aria-label': ariaLabel || undefined,
    },
  });
  const valueEl = h('span', { cls: 'yd-select-trigger-value' });
  el.appendChild(valueEl);
  el.appendChild(icon('chevron-down', 'yd-select-chevron'));

  const doc = el.ownerDocument;
  const win = doc.defaultView || window;
  const panelId = `yd-picker-${++pickerSeq}`;
  el.setAttribute('aria-controls', panelId);

  let list = [];
  let current = '';
  let panel = null;
  let open = false;
  let activeIndex = -1;
  let rowEls = [];
  let destroyed = false;
  const teardown = [];

  const syncTrigger = () => {
    const selected = list.find((option) => option.value === current);
    valueEl.textContent = selected ? selected.label : placeholder;
    el.dataset.value = current;
    el.classList.toggle('is-placeholder', !selected);
  };

  const ensurePanel = () => {
    if (panel) return;
    panel = h('div', {
      cls: 'yd-suggest-panel yd-picker-panel',
      attrs: { id: panelId, role: 'listbox', 'aria-label': ariaLabel || '选项' },
    });
    panel.dataset.picker = 'select';
    doc.body.appendChild(panel);
    const prevent = (event) => event.preventDefault();
    panel.addEventListener('pointerdown', prevent);
    panel.addEventListener('mousedown', prevent);
  };

  const position = () => {
    if (!open || !panel) return;
    if (!el.isConnected) {
      close();
      return;
    }
    const rect = el.getBoundingClientRect();
    const viewportW = win.innerWidth || doc.documentElement.clientWidth || 1024;
    const viewportH = win.innerHeight || doc.documentElement.clientHeight || 768;
    if ((rect.width === 0 && rect.height === 0) || rect.bottom <= 0 || rect.top >= viewportH) {
      close();
      return;
    }
    const gap = 4;
    const margin = 8;
    const width = Math.min(Math.max(rect.width, 260), viewportW - margin * 2);
    let left = rect.left;
    if (left + width > viewportW - margin) left = rect.right - width;
    if (left < margin) left = margin;
    panel.style.width = `${Math.round(width)}px`;
    panel.style.left = `${Math.round(left)}px`;
    panel.style.maxHeight = `${Math.min(300, Math.max(96, viewportH - margin * 2))}px`;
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
    rowEls.forEach((row, index) => row.classList.toggle('is-active', index === next));
    const row = rowEls[next];
    if (row) {
      el.setAttribute('aria-activedescendant', row.id);
      const top = row.offsetTop;
      const bottom = top + row.offsetHeight;
      if (top < panel.scrollTop) panel.scrollTop = top;
      else if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight;
    } else {
      el.removeAttribute('aria-activedescendant');
    }
  };

  const renderPanel = () => {
    clear(panel);
    rowEls = [];
    let lastGroup = null;
    list.forEach((option, index) => {
      if (option.group && option.group !== lastGroup) {
        lastGroup = option.group;
        panel.appendChild(h('div', { cls: 'yd-picker-group', text: option.group }));
      }
      const selected = option.value === current;
      const row = h(
        'div',
        {
          cls: [
            'yd-suggest-item',
            'is-single',
            'yd-picker-item',
            selected && 'is-selected',
            option.disabled && 'is-disabled',
          ],
          attrs: {
            role: 'option',
            id: `${panelId}-opt-${index}`,
            'data-index': index,
            'data-value': option.value,
            'data-disabled': option.disabled ? 'true' : undefined,
            'aria-selected': selected ? 'true' : 'false',
            'aria-disabled': option.disabled ? 'true' : undefined,
          },
        },
        h('span', { cls: 'yd-suggest-single-value', text: option.label }),
        selected ? icon('check', 'yd-picker-check') : null,
      );
      if (!option.disabled) {
        row.addEventListener('mousemove', () => {
          if (activeIndex !== index) setActiveIndex(index);
        });
        row.addEventListener('click', (event) => {
          event.preventDefault();
          choose(index);
        });
      }
      rowEls.push(row);
      panel.appendChild(row);
    });
  };

  const close = () => {
    open = false;
    activeIndex = -1;
    if (panel) {
      panel.classList.remove('is-open');
      clear(panel);
    }
    el.setAttribute('aria-expanded', 'false');
    el.removeAttribute('aria-activedescendant');
    if (activePicker === notice) activePicker = null;
  };

  const choose = (index) => {
    const option = list[index];
    if (!option || option.disabled || destroyed) return;
    const changed = option.value !== current;
    current = option.value;
    syncTrigger();
    close();
    if (changed && typeof onChange === 'function') onChange(current, { ...option });
  };

  const openPanel = (initial = 'current') => {
    if (open || destroyed || !el.isConnected || el.disabled) return;
    if (list.length === 0) return;
    ensurePanel();
    closeOtherOverlays('picker');
    if (activePicker && activePicker !== notice) activePicker.close();
    let index = -1;
    if (initial === 'last') {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (!list[i].disabled) {
          index = i;
          break;
        }
      }
    } else {
      index = list.findIndex((option) => !option.disabled && option.value === current);
      if (index < 0) index = list.findIndex((option) => !option.disabled);
    }
    if (index < 0) return;
    renderPanel();
    open = true;
    activePicker = notice;
    panel.classList.add('is-open');
    el.setAttribute('aria-expanded', 'true');
    setActiveIndex(index);
    position();
  };

  const move = (step) => {
    if (list.length === 0) return;
    let index = activeIndex;
    for (let tries = 0; tries < list.length; tries += 1) {
      index = (index + step + list.length) % list.length;
      if (!list[index].disabled) {
        setActiveIndex(index);
        return;
      }
    }
  };

  const onKeyDown = (event) => {
    if (destroyed || event.isComposing || event.keyCode === 229) return;
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        openPanel(event.key === 'ArrowUp' ? 'last' : 'current');
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      move(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      move(-1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      choose(activeIndex);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      close();
    }
  };

  const setOptions = (next = [], preferred) => {
    if (open) close();
    list = (Array.isArray(next) ? next : []).map((option) => ({
      value: String(option?.value ?? ''),
      label: String(option?.label ?? option?.value ?? ''),
      group: option?.group ? String(option.group) : '',
      disabled: Boolean(option?.disabled),
    }));
    el.dataset.options = JSON.stringify(list.map((option) => ({
      value: option.value,
      label: option.label,
      disabled: option.disabled,
    })));
    const wanted = preferred === undefined || preferred === null ? '' : String(preferred);
    const pick = list.find((option) => !option.disabled && option.value === wanted)
      || list.find((option) => !option.disabled)
      || null;
    current = pick ? pick.value : '';
    syncTrigger();
  };

  const onDocPointerDown = (event) => {
    if (!open || !panel) return;
    const target = event.target;
    if (target && (panel.contains(target) || target === el || el.contains?.(target))) return;
    close();
  };
  const onViewportChange = () => {
    if (open) position();
  };

  const notice = {
    el,
    get value() {
      return current;
    },
    set value(next) {
      const wanted = String(next ?? '');
      const option = list.find((item) => item.value === wanted);
      if (open) close();
      current = option ? option.value : '';
      syncTrigger();
    },
    setOptions,
    open: () => openPanel('current'),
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
      if (panel) panel.remove();
    },
    get isOpen() {
      return open;
    },
    get disabled() {
      return el.disabled;
    },
    set disabled(next) {
      el.disabled = Boolean(next);
      if (el.disabled) close();
    },
    get options() {
      return list.map((option) => ({ ...option }));
    },
  };

  // 让触发器在脚本与测试里也像旧版 select 一样能读/写 .value（同时仍写回 dataset.value 供桥接读取）。
  Object.defineProperty(el, 'value', {
    configurable: true,
    enumerable: false,
    get: () => current,
    set: (next) => {
      notice.value = next;
    },
  });
  setOptions(options, value);
  el.addEventListener('click', () => {
    if (destroyed) return;
    if (open) close();
    else openPanel('current');
  });
  el.addEventListener('keydown', onKeyDown);
  el.addEventListener('focusout', () => {
    win.setTimeout(() => {
      if (!destroyed && open && doc.activeElement !== el) close();
    }, 0);
  });
  doc.addEventListener('pointerdown', onDocPointerDown, true);
  win.addEventListener('scroll', onViewportChange, true);
  win.addEventListener('resize', onViewportChange);
  teardown.push(() => doc.removeEventListener('pointerdown', onDocPointerDown, true));
  teardown.push(() => win.removeEventListener('scroll', onViewportChange, true));
  teardown.push(() => win.removeEventListener('resize', onViewportChange));
  return notice;
}
