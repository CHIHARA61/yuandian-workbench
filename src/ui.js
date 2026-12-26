import { setIcon } from 'obsidian';

/** 小型 DOM 构造器，文本一律走 textContent，不把用户输入当 HTML 解析。 */
export function h(tag, options = {}, ...children) {
  const el = document.createElement(tag);
  if (options.cls) {
    el.className = Array.isArray(options.cls) ? options.cls.filter(Boolean).join(' ') : options.cls;
  }
  if (options.text !== undefined && options.text !== null) el.textContent = String(options.text);
  if (options.attrs) {
    for (const [key, value] of Object.entries(options.attrs)) {
      if (value === undefined || value === null || value === false) continue;
      el.setAttribute(key, value === true ? '' : String(value));
    }
  }
  if (options.dataset) {
    for (const [key, value] of Object.entries(options.dataset)) {
      if (value === undefined || value === null) continue;
      el.dataset[key] = String(value);
    }
  }
  if (options.style) {
    for (const [key, value] of Object.entries(options.style)) {
      if (value !== undefined && value !== null) el.style[key] = String(value);
    }
  }
  appendChildren(el, children);
  return el;
}

function appendChildren(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) {
      appendChildren(parent, child);
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function icon(name, cls = '') {
  const span = h('span', { cls: `yd-icon ${cls}`.trim(), attrs: { 'aria-hidden': 'true' } });
  setIcon(span, name);
  return span;
}

export function iconButton(iconName, label, options = {}) {
  const { action, dataset, cls = '', disabled = false } = options;
  return h(
    'button',
    {
      cls: ['yd-btn', 'yd-icon-btn', cls],
      attrs: {
        type: 'button',
        title: label,
        'aria-label': label,
        disabled: disabled || undefined,
        'data-action': action,
      },
      dataset,
    },
    icon(iconName),
  );
}

export function actionButton({ iconName, label, action, dataset, cls = '', title = '', ariaLabel = '' }) {
  return h(
    'button',
    {
      cls: ['yd-btn', cls],
      attrs: { type: 'button', title: title || label, 'aria-label': ariaLabel || undefined, 'data-action': action },
      dataset,
    },
    iconName ? icon(iconName) : null,
    h('span', { cls: 'yd-btn-label', text: label }),
  );
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 将命中的关键词包进 <mark>；text 可以是含换行的用户文本。 */
export function appendHighlighted(parent, value, terms) {
  const str = String(value ?? '');
  const cleaned = [...new Set((terms || []).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (cleaned.length === 0) {
    parent.appendChild(document.createTextNode(str));
    return parent;
  }
  let regex;
  try {
    regex = new RegExp(`(${cleaned.map(escapeRegExp).join('|')})`, 'gi');
  } catch {
    parent.appendChild(document.createTextNode(str));
    return parent;
  }
  let lastIndex = 0;
  let match;
  while ((match = regex.exec(str)) !== null) {
    if (match[0].length === 0) {
      regex.lastIndex += 1;
      continue;
    }
    if (match.index > lastIndex) {
      parent.appendChild(document.createTextNode(str.slice(lastIndex, match.index)));
    }
    parent.appendChild(h('mark', { cls: 'yd-hit', text: match[0] }));
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < str.length) {
    parent.appendChild(document.createTextNode(str.slice(lastIndex)));
  }
  return parent;
}

export function excerpt(value, max = 46) {
  const flat = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max)}…`;
}

export function passageRef(passage) {
  return `《${passage.work}》· ${passage.chapter} · 第 ${passage.sentenceNo} 句`;
}
