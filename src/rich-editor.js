// 原典注疏工作台 · 原地轻量富文本编辑器（不依赖 Obsidian）
//
// 输入层是一个原生 textarea（文字透明、光标可见），下面垫一层按同样字体与排版渲染的样式预览。
// 这样输入、删除、中文输入法、选区、原生撤销都走 textarea；样式只在预览层绘制，不改变字宽与换行。
// 样式区间按纯文本偏移保存在 marks 中，工具栏对当前选区应用/取消样式后即时刷新预览。

import { clear, h, appendStyledText } from './ui.js';
import {
  MARK_LABELS,
  adjustMarksForEdit,
  cloneMarks,
  normalizeMarks,
  selectionStyleState,
  toggleMarkStyle,
} from './marks.js';

const DEFAULT_HINT = '选中文字后点上方样式，再点一次同一项即可取消。下划线、波浪线、底部圈点三选一；加粗、斜体、方框可与高亮叠加。';
const NO_SELECTION_HINT = '请先选中要加样式的文字。';

const TOOLBAR_ITEMS = [
  { style: 'underline', kind: 'sample' },
  { style: 'wavy', kind: 'sample' },
  { style: 'emphasis', kind: 'sample' },
  { style: 'box', kind: 'sample' },
  { style: 'bold', kind: 'sample', sepBefore: true },
  { style: 'italic', kind: 'sample' },
  { style: 'highlight-yellow', kind: 'swatch', sepBefore: true },
  { style: 'highlight-green', kind: 'swatch' },
];

/**
 * 创建一个原地样式文本编辑器。
 * @param {object} options
 * @param {string} options.text 初始纯文本
 * @param {Array} options.marks 初始样式区间
 * @param {'original'|'commentary'|'note'} options.variant 决定字号、字体与行高
 * @param {string} options.ariaLabel 输入框的无障碍名称
 * @param {string} [options.placeholder] 清空时显示的占位提示
 * @param {(state: {text: string, marks: Array}) => void} [options.onChange] 文本或样式变化时回调
 * @returns {{ el: HTMLElement, input: HTMLTextAreaElement, getState: () => {text: string, marks: Array} }}
 */
export function createRichEditor({ text = '', marks = [], variant = 'commentary', ariaLabel = '正文', placeholder = '', onChange = null } = {}) {
  const initialText = String(text ?? '');
  const state = {
    text: initialText,
    marks: normalizeMarks(marks, initialText),
  };

  const toolbar = h('div', { cls: 'yd-mark-toolbar', attrs: { role: 'group', 'aria-label': '文字样式' } });
  toolbar.appendChild(h('span', { cls: 'yd-mark-toolbar-caption', text: '样式' }));
  const buttons = new Map();
  TOOLBAR_ITEMS.forEach((item) => {
    const label = MARK_LABELS[item.style];
    const content = item.kind === 'swatch'
      ? [
          h('span', { cls: ['yd-swatch', item.style === 'highlight-yellow' ? 'is-yellow' : 'is-green'], attrs: { 'aria-hidden': 'true' } }),
          h('span', { text: label }),
        ]
      : [h('span', { cls: ['yd-tb-sample', `is-${item.style}`], text: label })];
    const button = h(
      'button',
      {
        cls: 'yd-btn yd-mark-btn',
        attrs: {
          type: 'button',
          'aria-pressed': 'false',
          'aria-label': label,
          title: `${label}（对选中文字生效，再点一次取消）`,
          'data-mark': item.style,
        },
      },
      content,
    );
    if (item.sepBefore) toolbar.appendChild(h('span', { cls: 'yd-mark-toolbar-sep', attrs: { 'aria-hidden': 'true' } }));
    button.addEventListener('mousedown', (event) => {
      // 按下工具栏时不让 textarea 失焦丢选区
      event.preventDefault();
    });
    button.addEventListener('click', () => applyStyle(item.style));
    buttons.set(item.style, button);
    toolbar.appendChild(button);
  });

  const backdrop = h('div', { cls: 'yd-rich-backdrop', attrs: { 'aria-hidden': 'true', 'data-role': 'rich-preview' } });
  const input = h('textarea', {
    cls: 'yd-rich-input',
    attrs: {
      rows: 1,
      spellcheck: 'false',
      autocomplete: 'off',
      autocapitalize: 'off',
      'aria-label': ariaLabel,
      'data-role': 'rich-input',
    },
  });
  input.value = state.text;
  const field = h('div', { cls: 'yd-rich-field' }, backdrop, input);
  const hint = h('div', { cls: 'yd-editor-hint', text: DEFAULT_HINT, attrs: { 'data-role': 'mark-hint' } });
  const el = h('div', { cls: ['yd-rich-editor', `is-${variant}`] }, toolbar, field, hint);

  function renderBackdrop() {
    clear(backdrop);
    if (!state.text && placeholder) {
      backdrop.appendChild(h('span', { cls: 'yd-rich-placeholder', text: placeholder }));
    }
    appendStyledText(backdrop, state.text, state.marks, null);
    // 末尾补一个零宽字符，保证以换行结尾或清空时预览层仍撑出对应行高，与 textarea 对齐。
    backdrop.appendChild(document.createTextNode('\u200b'));
  }

  function updateToolbar() {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const active = selectionStyleState(state.marks, start, end, state.text);
    for (const [style, button] of buttons) {
      const pressed = Boolean(active[style]);
      button.classList.toggle('is-active', pressed);
      button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    }
    if (end > start && hint.classList.contains('is-warn')) {
      hint.textContent = DEFAULT_HINT;
      hint.classList.remove('is-warn');
    }
  }

  function emitChange() {
    if (typeof onChange === 'function') {
      onChange({ text: state.text, marks: cloneMarks(state.marks) });
    }
  }

  function applyStyle(style) {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    if (start === end) {
      hint.textContent = NO_SELECTION_HINT;
      hint.classList.add('is-warn');
      input.focus({ preventScroll: true });
      return;
    }
    const nextMarks = toggleMarkStyle(state.marks, start, end, style, state.text);
    state.marks = nextMarks;
    renderBackdrop();
    updateToolbar();
    input.focus({ preventScroll: true });
    input.setSelectionRange(start, end);
    emitChange();
  }

  input.addEventListener('input', () => {
    const nextText = input.value;
    if (nextText !== state.text) {
      state.marks = adjustMarksForEdit(state.marks, state.text, nextText);
      state.text = nextText;
      renderBackdrop();
    }
    updateToolbar();
    emitChange();
  });
  for (const eventName of ['select', 'keyup', 'mouseup', 'focus', 'selectionchange']) {
    input.addEventListener(eventName, updateToolbar);
  }

  renderBackdrop();
  updateToolbar();

  return {
    el,
    input,
    getState: () => ({ text: state.text, marks: cloneMarks(state.marks) }),
  };
}
