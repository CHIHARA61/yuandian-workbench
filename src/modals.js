import { Modal, Notice } from 'obsidian';
import {
  addCommentary,
  addNote,
  addPassage,
  addReading,
  buildImportPlan,
  getEditions,
  getPassage,
  getPassagesSorted,
  getThemes,
  getWorks,
  getChapters,
  importPassages,
  nextSentenceNo,
  splitSentences,
  todayISO,
  trimStr,
  uid,
  updatePassageMeta,
} from './model.js';
import { excerpt, h, passageRef, clear } from './ui.js';
import { attachSourceSuggestions } from './source-suggest-ui.js';
import { attachValueSuggestions } from './value-suggest-ui.js';
import { createCustomSelect } from './custom-select.js';
import { buildChapterSuggestions, buildWorkSuggestions } from './value-suggest.js';

const NEW_EDITION = '__new_edition__';

function makeInput(value = '', options = {}) {
  const { type = 'text', placeholder = '', list = '', min = undefined, max = undefined, step = undefined, ariaLabel = '' } = options;
  const input = h('input', {
    cls: 'yd-input',
    attrs: {
      type,
      placeholder,
      list: list || undefined,
      min,
      max,
      step,
      'aria-label': ariaLabel || placeholder || undefined,
      autocomplete: 'off',
      spellcheck: 'false',
    },
  });
  input.value = value ?? '';
  return input;
}

function makeTextarea(value = '', options = {}) {
  const { placeholder = '', rows = 5, ariaLabel = '' } = options;
  const textarea = h('textarea', {
    cls: 'yd-textarea',
    attrs: {
      rows,
      placeholder,
      'aria-label': ariaLabel || placeholder || undefined,
      spellcheck: 'false',
    },
  });
  textarea.value = value ?? '';
  return textarea;
}

function contextBox(title, body) {
  return h(
    'div',
    { cls: 'yd-context-box' },
    h('div', { cls: 'yd-context-box-label', text: title }),
    body ? h('div', { cls: 'yd-context-box-text', text: body }) : null,
  );
}

function passageSelect(data, selectedId = '', workHint = 'all') {
  const passages = getPassagesSorted(data);
  const options = passages.map((passage) => ({
    value: passage.id,
    label: `${passage.chapter} · 第 ${passage.sentenceNo} 句 — ${excerpt(passage.readings[0]?.text || '', 30)}`,
    group: passage.work,
  }));
  const preferred = passages.find((item) => item.id === selectedId)
    || (workHint && workHint !== 'all' ? passages.find((item) => item.work === workHint) : null)
    || passages[0];
  return createCustomSelect({
    options,
    value: preferred ? preferred.id : '',
    ariaLabel: '所属原句',
  });
}

function editionOptions(data, work, placeholder = '请选择版本') {
  const editions = work ? getEditions(data, work) : [];
  const options = editions.map((edition) => ({
    value: edition.id,
    label: edition.citation ? `${edition.name}（${edition.citation}）` : edition.name,
  }));
  options.push({ value: NEW_EDITION, label: '＋ 新建版本…' });
  if (options.length === 1) options.unshift({ value: '', label: placeholder, disabled: true });
  return { editions, options };
}

export class FormModal extends Modal {
  constructor(app, plugin, options = {}) {
    super(app);
    this.plugin = plugin;
    this.formTitle = options.title || '';
    this.onSaved = options.onSaved || null;
    this.formEl = null;
    this.errorEl = null;
    this.actionsEl = null;
    this.submitBtn = null;
    this.submitLabel = '保存';
    this._submitting = false;
    this.overlays = [];
  }

  onOpen() {
    this.modalEl.addClass('yd-modal');
    this.contentEl.addClass('yd-modal-content');
    if (this.titleEl) {
      this.titleEl.addClass('yd-modal-title');
      this.titleEl.setText(this.formTitle);
    }
    this.formEl = h('form', { cls: 'yd-form', attrs: { novalidate: 'novalidate' } });
    this.errorEl = h('div', { cls: 'yd-form-error', attrs: { role: 'alert' } });
    this.contentEl.appendChild(this.formEl);
    this.buildForm(this.formEl);
    this.actionsEl = h('div', { cls: 'yd-form-actions' });
    const cancelBtn = h('button', { cls: 'yd-btn yd-btn-secondary', text: '取消', attrs: { type: 'button' } });
    cancelBtn.addEventListener('click', () => this.close());
    this.submitBtn = h('button', {
      cls: 'yd-btn yd-btn-primary',
      text: this.submitLabel,
      attrs: { type: 'submit' },
    });
    this.actionsEl.appendChild(cancelBtn);
    this.actionsEl.appendChild(this.submitBtn);
    this.formEl.appendChild(this.errorEl);
    this.formEl.appendChild(this.actionsEl);
    this.formEl.addEventListener('submit', (event) => {
      event.preventDefault();
      this.handleSubmit();
    });
    if (typeof this.afterBuild === 'function') this.afterBuild();
    this.installOverlayEscapeGuard();
  }

  onClose() {
    for (const controller of this.overlays.splice(0)) {
      try {
        controller?.destroy?.();
      } catch {
        // 清理单个浮层失败不阻止弹窗关闭
      }
    }
    this.contentEl.empty();
  }

  /** 把联想/建议/下拉控制器登记到弹窗：关闭时统一销毁，按 Esc 时优先收起。 */
  registerOverlay(controller) {
    if (controller) this.overlays.push(controller);
    return controller;
  }

  /**
   * Obsidian 的 Modal 在构造时就把 Escape 绑成了关闭弹窗。有浮层（出处联想、原典/篇目建议、自定义下拉）
   * 开着时，把这层 Scope 的 Escape 换成先收起浮层、再走原来的关闭行为，避免输入到一半按 Esc 连弹窗带内容一起丢掉。
   */
  installOverlayEscapeGuard() {
    const scope = this.scope;
    const keys = scope && Array.isArray(scope.keys) ? scope.keys : null;
    if (!keys || typeof scope.unregister !== 'function' || typeof scope.register !== 'function') return;
    const binding = keys.find((entry) => entry && entry.key === 'Escape' && typeof entry.func === 'function');
    if (!binding) return;
    const original = binding.func;
    scope.unregister(binding);
    scope.register([], 'Escape', (event, ...rest) => {
      const openOverlays = this.overlays.filter((controller) => controller && controller.isOpen);
      if (openOverlays.length > 0) {
        if (event && typeof event.preventDefault === 'function') event.preventDefault();
        for (const controller of openOverlays) controller.close();
        return false;
      }
      return original(event, ...rest);
    });
  }

  field(label, control, options = {}) {
    const { hint = '', required = false, cls = [] } = options;
    return h(
      'label',
      { cls: ['yd-field', ...cls] },
      h(
        'span',
        { cls: 'yd-field-label' },
        label,
        required ? h('span', { cls: 'yd-required', text: ' *', attrs: { 'aria-hidden': 'true' } }) : null,
      ),
      control,
      hint ? h('span', { cls: 'yd-help', text: hint }) : null,
    );
  }

  setError(message) {
    if (!this.errorEl) return;
    this.errorEl.textContent = message || '';
    this.errorEl.classList.toggle('is-visible', Boolean(message));
  }

  async trySubmit(work) {
    if (this._submitting) return;
    this._submitting = true;
    this.setError('');
    if (this.submitBtn) this.submitBtn.disabled = true;
    try {
      await work();
    } catch (error) {
      this.setError(error && error.message ? error.message : String(error));
    } finally {
      this._submitting = false;
      if (this.submitBtn) this.submitBtn.disabled = false;
    }
  }
}

/** 通用确认弹窗。关闭（含 Esc / 点 X）都视为取消。 */
export class ConfirmModal extends Modal {
  constructor(app, options = {}) {
    super(app);
    this.options = options;
    this.finished = false;
    this.resolve = options.resolve || (() => {});
  }

  onOpen() {
    this.modalEl.addClass('yd-modal', 'yd-confirm-modal');
    this.contentEl.addClass('yd-modal-content');
    if (this.titleEl) {
      this.titleEl.addClass('yd-modal-title');
      this.titleEl.setText(this.options.title || '请确认');
    }
    const message = h('div', { cls: 'yd-confirm-message' });
    const lines = Array.isArray(this.options.message) ? this.options.message : [this.options.message || ''];
    for (const line of lines) message.appendChild(h('p', { text: line }));
    if (this.options.detail) message.appendChild(h('p', { cls: 'yd-confirm-detail', text: this.options.detail }));
    this.contentEl.appendChild(message);

    const actions = h('div', { cls: 'yd-form-actions' });
    const cancel = h('button', { cls: 'yd-btn yd-btn-secondary', text: this.options.cancelLabel || '取消', attrs: { type: 'button' } });
    const confirm = h('button', {
      cls: `yd-btn ${this.options.danger === false ? 'yd-btn-primary' : 'yd-btn-danger'}`,
      text: this.options.confirmLabel || '确认',
      attrs: { type: 'button' },
    });
    cancel.addEventListener('click', () => this.finish(false));
    confirm.addEventListener('click', () => this.finish(true));
    actions.appendChild(cancel);
    actions.appendChild(confirm);
    this.contentEl.appendChild(actions);
    confirm.focus();
  }

  finish(value) {
    if (this.finished) return;
    this.finished = true;
    this.close();
    this.resolve(value);
  }

  onClose() {
    this.contentEl.empty();
    if (!this.finished) {
      this.finished = true;
      this.resolve(false);
    }
  }
}

export function confirmAction(app, options) {
  return new Promise((resolve) => {
    new ConfirmModal(app, { ...options, resolve }).open();
  });
}

/* ------------------------------------------------------------------ */
/* 添加原典句                                                          */
/* ------------------------------------------------------------------ */

export class AddPassageModal extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: '添加原典句' });
    this.initialWork = options.initialWork || '';
    this.initialChapter = options.initialChapter || '';
    this.initialEditionId = options.initialEditionId || '';
    this.submitLabel = '保存原句';
    this.autoNo = true;
  }

  buildForm(form) {
    const data = this.plugin.data;

    this.workInput = makeInput(this.initialWork, { placeholder: '如：道德经、性自命出', ariaLabel: '原典名称' });
    this.chapterInput = makeInput(this.initialChapter, { placeholder: '如：第一章；短篇可直接填篇名', ariaLabel: '篇目' });
    this.sentenceInput = makeInput('1', { type: 'number', min: 1, step: 1, ariaLabel: '第几句' });
    this.workSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.workInput,
      getItems: () => buildWorkSuggestions(this.plugin.data),
      ariaLabel: '已有原典',
    }));
    this.chapterSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.chapterInput,
      getItems: () => buildChapterSuggestions(this.plugin.data, trimStr(this.workInput.value)),
      ariaLabel: '已有篇目',
    }));
    this.editionSelect = this.registerOverlay(createCustomSelect({
      ariaLabel: '原典版本',
      onChange: () => this.toggleNewEdition(),
    }));
    this.newNameInput = makeInput('', { placeholder: '新版本名称，如：王弼本', ariaLabel: '新版本名称' });
    this.newCitationInput = makeInput('', { placeholder: '如：中华书局，2011（可留空）', ariaLabel: '新版本出处信息' });
    this.textInput = makeTextarea('', { rows: 5, placeholder: '输入这一版本的原典原文…', ariaLabel: '原典原文' });

    form.appendChild(
      h(
        'div',
        { cls: 'yd-field-row is-three' },
        this.field('原典', this.workInput, { required: true }),
        this.field('篇目', this.chapterInput, { required: true }),
        this.field('第几句', this.sentenceInput, { required: true }),
      ),
    );
    form.appendChild(this.field('原典版本', this.editionSelect.el, { required: true }));
    this.newEditionFields = h(
      'div',
      { cls: 'yd-field-row' },
      this.field('新版本名称', this.newNameInput, { required: true }),
      this.field('版本出处', this.newCitationInput, { hint: '期刊、年份、整理者等，可后补' }),
    );
    form.appendChild(this.newEditionFields);
    form.appendChild(this.field('原文', this.textInput, { required: true }));
    const hint = h('div', { cls: 'yd-help', text: '同一句的不同版本会并排显示在同一张句卡中。第几句默认自动接续当前篇目的最大句号，也可以手动修改。' });
    form.appendChild(hint);

    this.workInput.addEventListener('input', () => {
      this.refreshEditionOptions();
      this.autoNo = true;
      this.updateNumber();
    });
    this.chapterInput.addEventListener('input', () => {
      this.autoNo = true;
      this.updateNumber();
    });
    this.sentenceInput.addEventListener('input', () => {
      this.autoNo = false;
    });

    this.refreshEditionOptions(this.initialEditionId);
    this.updateNumber();
  }

  refreshEditionOptions(preferredId = '') {
    const data = this.plugin.data;
    const work = trimStr(this.workInput.value);
    const { editions } = editionOptions(data, work);
    const options = editions.map((edition) => ({
      value: edition.id,
      label: edition.citation ? `${edition.name}（${edition.citation}）` : edition.name,
    }));
    options.push({ value: NEW_EDITION, label: '＋ 新建版本…' });
    const preferred = editions.find((edition) => edition.id === preferredId);
    this.editionSelect.setOptions(options, preferred ? preferred.id : (editions[0]?.id || NEW_EDITION));
    this.toggleNewEdition();
  }

  toggleNewEdition() {
    const isNew = this.editionSelect.value === NEW_EDITION;
    this.newEditionFields.style.display = isNew ? '' : 'none';
    this.newNameInput.disabled = !isNew;
    this.newCitationInput.disabled = !isNew;
  }

  updateNumber() {
    if (!this.autoNo) return;
    this.sentenceInput.value = String(nextSentenceNo(this.plugin.data, trimStr(this.workInput.value), trimStr(this.chapterInput.value)));
  }

  afterBuild() {
    this.workInput.focus();
  }

  handleSubmit() {
    this.trySubmit(async () => {
      const work = trimStr(this.workInput.value);
      const chapter = trimStr(this.chapterInput.value);
      const sentenceNo = Number(this.sentenceInput.value);
      const body = trimStr(this.textInput.value);
      const editionSpec = this.editionSelect.value === NEW_EDITION
        ? { newName: trimStr(this.newNameInput.value), newCitation: trimStr(this.newCitationInput.value) }
        : { editionId: this.editionSelect.value };
      const result = await this.plugin.commit((data) => addPassage(data, {
        work,
        chapter,
        sentenceNo,
        text: body,
        ...editionSpec,
      }));
      new Notice(`已添加《${work}》· ${chapter} · 第 ${sentenceNo} 句`);
      this.close();
      if (this.onSaved) this.onSaved({ type: 'passage', passageId: result.passage.id, work, chapter });
    });
  }
}

/* ------------------------------------------------------------------ */
/* 为已有句补充另一版本 / 编辑原文                                      */
/* ------------------------------------------------------------------ */

export class AddReadingModal extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: '添加原典版本' });
    this.passageId = options.passageId;
    this.submitLabel = '添加版本';
  }

  buildForm(form) {
    const data = this.plugin.data;
    const passage = getPassage(data, this.passageId);
    if (!passage) throw new Error('找不到要补充版本的原句');
    this.passage = passage;
    const existingNames = passage.readings
      .map((reading) => data.editions.find((edition) => edition.id === reading.editionId)?.name || '未知版本')
      .join('、');
    form.appendChild(contextBox(
      `《${passage.work}》· ${passage.chapter} · 第 ${passage.sentenceNo} 句`,
      `原句（${existingNames}）：${passage.readings[0]?.text || ''}`,
    ));

    const allEditions = getEditions(data, passage.work);
    const unused = allEditions.filter((edition) => !passage.readings.some((reading) => reading.editionId === edition.id));
    const options = allEditions.map((edition) => {
      const used = passage.readings.some((reading) => reading.editionId === edition.id);
      const suffix = used ? '（本句已录入）' : '';
      return {
        value: edition.id,
        label: `${edition.name}${suffix}${edition.citation ? ` · ${edition.citation}` : ''}`,
        disabled: used,
      };
    });
    options.push({ value: NEW_EDITION, label: '＋ 新建版本…' });
    this.editionSelect = this.registerOverlay(createCustomSelect({
      options,
      value: unused[0]?.id || NEW_EDITION,
      ariaLabel: '选择版本',
      onChange: () => this.toggleNewEdition(),
    }));

    this.newNameInput = makeInput('', { placeholder: '新版本名称，如：上博简本、王弼本', ariaLabel: '新版本名称' });
    this.newCitationInput = makeInput('', { placeholder: '如：上海古籍出版社，2001（可留空）', ariaLabel: '新版本出处信息' });
    this.textInput = makeTextarea('', { rows: 5, placeholder: '输入这一版本在本句的原文…', ariaLabel: '这一版本的原文' });
    this.newEditionFields = h(
      'div',
      { cls: 'yd-field-row' },
      this.field('新版本名称', this.newNameInput, { required: true }),
      this.field('版本出处', this.newCitationInput, { hint: '整理者、出版信息或年份，可后补' }),
    );

    form.appendChild(this.field('选择版本', this.editionSelect.el, {
      required: true,
      hint: unused.length === 0 ? '已有版本都已录入本句，可新建一个版本。' : '同一个版本在同一句下只能有一份原文。',
    }));
    form.appendChild(this.newEditionFields);
    form.appendChild(this.field('这一版本的原文', this.textInput, { required: true }));

    this.toggleNewEdition();
  }

  toggleNewEdition() {
    const isNew = this.editionSelect.value === NEW_EDITION;
    this.newEditionFields.style.display = isNew ? '' : 'none';
    this.newNameInput.disabled = !isNew;
    this.newCitationInput.disabled = !isNew;
  }

  afterBuild() {
    this.textInput.focus();
  }

  handleSubmit() {
    this.trySubmit(async () => {
      const text = trimStr(this.textInput.value);
      const editionSpec = this.editionSelect.value === NEW_EDITION
        ? { newName: trimStr(this.newNameInput.value), newCitation: trimStr(this.newCitationInput.value) }
        : { editionId: this.editionSelect.value };
      const result = await this.plugin.commit((data) => addReading(data, {
        passageId: this.passageId,
        text,
        ...editionSpec,
      }));
      new Notice(`已添加版本：${result.edition.name}`);
      this.close();
      if (this.onSaved) this.onSaved({ type: 'reading', passageId: this.passageId });
    });
  }
}

export class EditPassageMetaModal extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: '编辑篇目与句号' });
    this.passageId = options.passageId;
    this.submitLabel = '保存';
  }

  buildForm(form) {
    const data = this.plugin.data;
    const passage = getPassage(data, this.passageId);
    if (!passage) throw new Error('找不到要编辑的句目');
    this.passage = passage;
    form.appendChild(contextBox(
      `《${passage.work}》· 第 ${passage.sentenceNo} 句`,
      passage.readings[0]?.text || '',
    ));
    this.chapterInput = makeInput(passage.chapter, { ariaLabel: '篇目' });
    this.sentenceInput = makeInput(String(passage.sentenceNo), { type: 'number', min: 1, step: 1, ariaLabel: '第几句' });
    this.chapterSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.chapterInput,
      getItems: () => buildChapterSuggestions(this.plugin.data, this.passage.work),
      ariaLabel: '已有篇目',
    }));
    form.appendChild(
      h(
        'div',
        { cls: 'yd-field-row' },
        this.field('篇目', this.chapterInput, { required: true, hint: '修改篇目可用于纠正错放的句目' }),
        this.field('第几句', this.sentenceInput, { required: true, hint: '同一篇目内编号不能重复' }),
      ),
    );
    form.appendChild(h('div', { cls: 'yd-help', text: `所属原典《${passage.work}》不可在此修改；如需更改原典，请重新添加该句。` }));
  }

  afterBuild() {
    this.chapterInput.focus();
  }

  handleSubmit() {
    this.trySubmit(async () => {
      const chapter = trimStr(this.chapterInput.value);
      const sentenceNo = Number(this.sentenceInput.value);
      await this.plugin.commit((data) => updatePassageMeta(data, {
        passageId: this.passageId,
        chapter,
        sentenceNo,
      }));
      new Notice('篇目与句号已更新');
      this.close();
      if (this.onSaved) this.onSaved({ type: 'meta', passageId: this.passageId });
    });
  }
}

/* ------------------------------------------------------------------ */
/* 批量导入原典 + 自动编号                                              */
/* ------------------------------------------------------------------ */

const ACTION_LABELS = {
  create: '新句',
  addReading: '补充版本',
  overwrite: '覆盖原文',
  skip: '跳过 · 已有此版本',
};

export class BatchImportModal extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: '批量导入原典' });
    this.initialWork = options.initialWork || '';
    this.initialChapter = options.initialChapter || '';
    this.initialEditionId = options.initialEditionId || '';
    this.submitLabel = '确认导入';
    this.previewLimit = 160;
  }

  buildForm(form) {
    const data = this.plugin.data;

    this.workInput = makeInput(this.initialWork, { placeholder: '如：道德经、性自命出', ariaLabel: '原典名称' });
    this.chapterInput = makeInput(this.initialChapter, { placeholder: '如：第一章；短篇可直接填篇名', ariaLabel: '篇目' });
    this.workSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.workInput,
      getItems: () => buildWorkSuggestions(this.plugin.data),
      ariaLabel: '已有原典',
    }));
    this.chapterSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.chapterInput,
      getItems: () => buildChapterSuggestions(this.plugin.data, trimStr(this.workInput.value)),
      ariaLabel: '已有篇目',
    }));
    this.editionSelect = this.registerOverlay(createCustomSelect({
      ariaLabel: '原典版本',
      onChange: () => {
        this.toggleNewEdition();
        this.updatePreview();
      },
    }));
    this.newNameInput = makeInput('', { placeholder: '新版本名称，如：王弼本、上博简本', ariaLabel: '新版本名称' });
    this.newCitationInput = makeInput('', { placeholder: '如：中华书局，2011（可留空）', ariaLabel: '新版本出处信息' });
    this.modeSelect = this.registerOverlay(createCustomSelect({
      options: [
      { value: 'append', label: '追加到篇末（自动接续编号）' },
      { value: 'merge', label: '合并到已有句（录入另一版本时用）' },
      ],
      value: 'append',
      ariaLabel: '导入方式',
      onChange: () => this.updateMode(),
    }));
    this.splitSelect = this.registerOverlay(createCustomSelect({
      options: [
      { value: 'line', label: '每行一句（推荐：已分段的简文、章句）' },
      { value: 'auto', label: '自动按句末标点分句（。！？…）' },
      ],
      value: 'line',
      ariaLabel: '分句方式',
      onChange: () => this.updatePreview(),
    }));
    this.startNoInput = makeInput('1', { type: 'number', min: 1, step: 1, ariaLabel: '合并的起始句号' });
    this.overwriteInput = h('input', { attrs: { type: 'checkbox', 'aria-label': '覆盖已有版本' } });
    this.overwriteLabel = h('label', { cls: 'yd-checkbox' }, this.overwriteInput, h('span', { text: '若该句已有此版本，覆盖已有原文（默认跳过）' }));
    this.textInput = makeTextarea('', {
      rows: 10,
      placeholder: '把原文粘贴到这里：\n• 每行一句：一行会自动成为“第 N 句”；\n• 或选择“自动按句末标点分句”，由工作台负责断句编号。',
      ariaLabel: '要导入的原文',
    });
    this.previewEl = h('div', { cls: 'yd-import-preview', dataset: { role: 'import-preview' } });

    form.appendChild(
      h(
        'div',
        { cls: 'yd-field-row' },
        this.field('原典', this.workInput, { required: true }),
        this.field('篇目', this.chapterInput, { required: true }),
      ),
    );
    form.appendChild(this.field('原典版本', this.editionSelect.el, {
      required: true,
      hint: '同一部原典可建多个版本；同一句的不同版本会自动对齐在同一张句卡里。',
    }));
    this.newEditionFields = h(
      'div',
      { cls: 'yd-field-row' },
      this.field('新版本名称', this.newNameInput, { required: true }),
      this.field('版本出处', this.newCitationInput, { hint: '整理者、出版信息或年份，可后补' }),
    );
    form.appendChild(this.newEditionFields);
    form.appendChild(
      h(
        'div',
        { cls: 'yd-field-row' },
        this.field('导入方式', this.modeSelect.el),
        this.field('分句方式', this.splitSelect.el),
      ),
    );
    this.mergeFields = h(
      'div',
      { cls: 'yd-merge-options' },
      h(
        'div',
        { cls: 'yd-field-row is-merge' },
        this.field('从第几句开始合并', this.startNoInput, { hint: '第一段会放到这一句，之后逐句对齐' }),
        h('div', { cls: 'yd-field yd-field-check' }, this.overwriteLabel),
      ),
    );
    form.appendChild(this.mergeFields);
    form.appendChild(this.field('原文', this.textInput, { required: true }));
    const previewField = h(
      'div',
      { cls: 'yd-field' },
      h('span', { cls: 'yd-field-label', text: '自动编号预览' }),
      this.previewEl,
    );
    form.appendChild(previewField);

    this.workInput.addEventListener('input', () => {
      this.refreshEditionOptions();
      this.updatePreview();
    });
    this.chapterInput.addEventListener('input', () => this.updatePreview());
    this.newNameInput.addEventListener('input', () => this.updatePreview());
    this.startNoInput.addEventListener('input', () => this.updatePreview());
    this.overwriteInput.addEventListener('change', () => this.updatePreview());
    this.textInput.addEventListener('input', () => this.updatePreview());

    this.refreshEditionOptions(this.initialEditionId);
    this.updateMode();
  }

  refreshEditionOptions(preferredId = '') {
    const work = trimStr(this.workInput.value);
    const { editions } = editionOptions(this.plugin.data, work);
    const options = editions.map((edition) => ({
      value: edition.id,
      label: edition.citation ? `${edition.name}（${edition.citation}）` : edition.name,
    }));
    options.push({ value: NEW_EDITION, label: '＋ 新建版本…' });
    const preferred = editions.find((edition) => edition.id === preferredId);
    this.editionSelect.setOptions(options, preferred ? preferred.id : (editions[0]?.id || NEW_EDITION));
    this.toggleNewEdition();
  }

  toggleNewEdition() {
    const isNew = this.editionSelect.value === NEW_EDITION;
    this.newEditionFields.style.display = isNew ? '' : 'none';
    this.newNameInput.disabled = !isNew;
    this.newCitationInput.disabled = !isNew;
  }

  updateMode() {
    const isMerge = this.modeSelect.value === 'merge';
    this.mergeFields.style.display = isMerge ? '' : 'none';
    this.startNoInput.disabled = !isMerge;
    this.overwriteInput.disabled = !isMerge;
    this.updatePreview();
  }

  updatePreview() {
    const work = trimStr(this.workInput.value);
    const chapter = trimStr(this.chapterInput.value);
    const texts = splitSentences(this.textInput.value, this.splitSelect.value);
    const mode = this.modeSelect.value;
    let editionId = this.editionSelect.value === NEW_EDITION ? '__new_edition__' : this.editionSelect.value;
    if (this.editionSelect.value === NEW_EDITION) {
      // 若“新建版本”里填的名称其实与已有版本同名，提交时会复用已有版本，预览也按已有版本计算。
      const typedName = trimStr(this.newNameInput.value);
      const sameName = typedName
        ? this.plugin.data.editions.find((edition) => edition.work === work && edition.name === typedName)
        : null;
      if (sameName) editionId = sameName.id;
    }
    const plan = buildImportPlan(this.plugin.data, {
      work,
      chapter,
      editionId,
      texts,
      mode,
      startNo: Number(this.startNoInput.value),
      overwrite: this.overwriteInput.checked,
    });

    clear(this.previewEl);
    if (!work || !chapter) {
      this.previewEl.appendChild(h('div', { cls: 'yd-help', text: '填写原典与篇目后，这里会显示每一段将落到第几句。' }));
      return;
    }
    if (texts.length === 0) {
      this.previewEl.appendChild(h('div', { cls: 'yd-help', text: '粘贴原文后，这里会按分句方式自动编号。' }));
      return;
    }

    const lastNo = plan.startNo + texts.length - 1;
    const summary = h('div', { cls: 'yd-preview-summary' });
    summary.appendChild(h('strong', { text: `共 ${texts.length} 句` }));
    summary.appendChild(h('span', { text: ` · 自动编号：第 ${plan.startNo}${texts.length > 1 ? `–${lastNo}` : ''} 句` }));
    if (mode === 'merge') {
      const parts = [];
      if (plan.counts.create) parts.push(`新句 ${plan.counts.create}`);
      if (plan.counts.addReading) parts.push(`补充版本 ${plan.counts.addReading}`);
      if (plan.counts.overwrite) parts.push(`覆盖 ${plan.counts.overwrite}`);
      if (plan.counts.skip) parts.push(`跳过 ${plan.counts.skip}`);
      summary.appendChild(h('div', { cls: 'yd-preview-counts', text: parts.join(' · ') || '没有可写入的内容' }));
    }
    this.previewEl.appendChild(summary);

    if (mode === 'merge' && plan.counts.create + plan.counts.addReading + plan.counts.overwrite === 0) {
      this.previewEl.appendChild(h('div', { cls: 'yd-preview-empty', text: '这些句在此版本下都已存在；如要覆盖原文，请勾选“覆盖已有原文”。' }));
    }

    const list = h('div', { cls: 'yd-preview-list' });
    for (const item of plan.items.slice(0, this.previewLimit)) {
      list.appendChild(
        h(
          'div',
          { cls: `yd-preview-item is-${item.action}` },
          h(
            'div',
            { cls: 'yd-preview-item-head' },
            h('span', { cls: 'yd-preview-no', text: `第 ${item.sentenceNo} 句` }),
            h('span', { cls: `yd-preview-badge is-${item.action}`, text: ACTION_LABELS[item.action] || item.action }),
          ),
          h('div', { cls: 'yd-preview-text', text: item.text }),
        ),
      );
    }
    if (plan.items.length > this.previewLimit) {
      list.appendChild(h('div', { cls: 'yd-help', text: `仅预览前 ${this.previewLimit} 句，导入时会处理全部 ${plan.items.length} 句。` }));
    }
    this.previewEl.appendChild(list);
  }

  afterBuild() {
    this.workInput.focus();
  }

  handleSubmit() {
    this.trySubmit(async () => {
      const work = trimStr(this.workInput.value);
      const chapter = trimStr(this.chapterInput.value);
      const texts = splitSentences(this.textInput.value, this.splitSelect.value);
      const mode = this.modeSelect.value;
      const editionSpec = this.editionSelect.value === NEW_EDITION
        ? { newName: trimStr(this.newNameInput.value), newCitation: trimStr(this.newCitationInput.value) }
        : { editionId: this.editionSelect.value };
      const result = await this.plugin.commit((data) => importPassages(data, {
        work,
        chapter,
        texts,
        mode,
        overwrite: this.overwriteInput.checked,
        startNo: Number(this.startNoInput.value),
        ...editionSpec,
      }));
      const s = result.summary;
      const pieces = [];
      if (s.create) pieces.push(`新增 ${s.create} 句`);
      if (s.addReading) pieces.push(`补充版本 ${s.addReading} 句`);
      if (s.overwrite) pieces.push(`覆盖 ${s.overwrite} 句`);
      if (s.skip) pieces.push(`跳过 ${s.skip} 句`);
      new Notice(`已导入《${work}》· ${chapter}：${pieces.join('，') || '没有改动'}`);
      this.close();
      if (this.onSaved) {
        this.onSaved({
          type: 'import',
          work,
          chapter,
          firstPassageId: result.summary.firstPassageId,
          lastPassageId: result.summary.lastPassageId,
          summary: result.summary,
        });
      }
    });
  }
}

/* ------------------------------------------------------------------ */
/* 注                                                                  */
/* ------------------------------------------------------------------ */

export class AddCommentaryModal extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: '添加注' });
    this.fixedPassageId = options.passageId || '';
    this.workHint = options.workHint || 'all';
    this.submitLabel = '保存注';
  }

  buildForm(form) {
    const data = this.plugin.data;
    const passages = getPassagesSorted(data);
    if (passages.length === 0) throw new Error('还没有原典，请先添加原句或批量导入');

    if (this.fixedPassageId) {
      const passage = getPassage(data, this.fixedPassageId);
      if (!passage) throw new Error('找不到要系注的原句');
      this.passageId = passage.id;
      form.appendChild(contextBox(
        passageRef(passage),
        passage.readings[0]?.text || '',
      ));
    } else {
      this.passageSelect = this.registerOverlay(passageSelect(data, '', this.workHint));
      form.appendChild(this.field('系于哪一句', this.passageSelect.el, { required: true }));
    }

    this.authorInput = makeInput('', { placeholder: '如：王弼、朱熹', ariaLabel: '注者人名' });
    this.bookInput = makeInput('', { placeholder: '如：老子道德经注', ariaLabel: '书名' });
    this.bookAuthorInput = makeInput('', { placeholder: '如：老子、庄子', ariaLabel: '作者' });
    this.editorInput = makeInput('', { placeholder: '如：楼宇烈、陈鼓应', ariaLabel: '编者' });
    this.publisherInput = makeInput('', { placeholder: '如：中华书局', ariaLabel: '出版社' });
    this.yearInput = makeInput('', { placeholder: '如：2011', ariaLabel: '出版时间（年）' });
    this.pageInput = makeInput('', { placeholder: '如：12 或 12–13', ariaLabel: '页码' });
    this.contentInput = makeTextarea('', { rows: 5, placeholder: '录入注文原文…', ariaLabel: '注文' });

    this.sourceSuggest = attachSourceSuggestions({
      inputs: {
        author: this.authorInput,
        book: this.bookInput,
        bookAuthor: this.bookAuthorInput,
        editor: this.editorInput,
        publisher: this.publisherInput,
        year: this.yearInput,
      },
      getCommentaries: () => this.plugin.data.commentaries,
    });
    this.registerOverlay(this.sourceSuggest);
    form.appendChild(
      h(
        'div',
        { cls: 'yd-field-row is-three' },
        this.field('注者（人名）', this.authorInput, { required: true }),
        this.field('书名', this.bookInput),
        this.field('出版社', this.publisherInput),
      ),
    );
    form.appendChild(
      h(
        'div',
        { cls: 'yd-field-row' },
        this.field('作者', this.bookAuthorInput),
        this.field('编者', this.editorInput),
      ),
    );
    form.appendChild(
      h(
        'div',
        { cls: 'yd-field-row' },
        this.field('出版时间（年）', this.yearInput, { hint: '只填年份即可，如 2011；可后补' }),
        this.field('页码', this.pageInput),
      ),
    );
    form.appendChild(h('div', { cls: 'yd-help', text: '输入注者、书名、作者、编者、出版社或出版时间时，下方会按已有注联想出处，点选候选项才填入，不会自动预填。书名、出版社、出版时间、页码可先留空，工作台会明确标为“待补”；作者、编者是可选的补充信息，留空不显示，也不标“待补”，点选组合候选时会把已有记录里填过的作者、编者一并带入；同一句可连续添加多位学者的注。' }));
    form.appendChild(this.field('注文', this.contentInput, { required: true }));
  }

  afterBuild() {
    this.authorInput.focus();
  }

  handleSubmit() {
    this.trySubmit(async () => {
      const passageId = this.passageId || this.passageSelect.value;
      const commentary = await this.plugin.commit((data) => addCommentary(data, {
        passageId,
        author: trimStr(this.authorInput.value),
        book: trimStr(this.bookInput.value),
        bookAuthor: trimStr(this.bookAuthorInput.value),
        editor: trimStr(this.editorInput.value),
        publisher: trimStr(this.publisherInput.value),
        year: trimStr(this.yearInput.value),
        page: trimStr(this.pageInput.value),
        content: trimStr(this.contentInput.value),
      }));
      new Notice(`已添加 ${commentary.author} 的注`);
      this.close();
      if (this.onSaved) this.onSaved({ type: 'commentary', passageId, commentaryId: commentary.id });
    });
  }
}

/* ------------------------------------------------------------------ */
/* 按                                                                  */
/* ------------------------------------------------------------------ */

export class AddNoteModal extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: '添加自己的按' });
    this.fixedPassageId = options.passageId || '';
    this.workHint = options.workHint || 'all';
    this.themeHint = options.themeHint || '';
    this.submitLabel = '保存按';
  }

  buildForm(form) {
    const data = this.plugin.data;
    const passages = getPassagesSorted(data);
    if (passages.length === 0) throw new Error('还没有原典，请先添加原句或批量导入');

    if (this.fixedPassageId) {
      const passage = getPassage(data, this.fixedPassageId);
      if (!passage) throw new Error('找不到要系按的原句');
      this.passageId = passage.id;
      form.appendChild(contextBox(passageRef(passage), passage.readings[0]?.text || ''));
    } else {
      this.passageSelect = this.registerOverlay(passageSelect(data, '', this.workHint));
      form.appendChild(this.field('系于哪一句', this.passageSelect.el, { required: true }));
    }

    this.contentInput = makeTextarea('', { rows: 6, placeholder: '写下自己的理解、疑问、联想或待查线索…', ariaLabel: '按文' });
    this.dateInput = makeInput(todayISO(), { type: 'date', ariaLabel: '日期' });
    this.themeInput = makeInput(this.themeHint, { placeholder: '如：性自命出、心性论', ariaLabel: '项目主题' });
    this.themeSuggest = this.registerOverlay(attachValueSuggestions({
      input: this.themeInput,
      getItems: () => getThemes(this.plugin.data).map((theme) => ({ value: theme, meta: '已有主题' })),
      ariaLabel: '已有主题',
    }));
    form.appendChild(this.field('按文', this.contentInput, { required: true }));
    form.appendChild(
      h(
        'div',
        { cls: 'yd-field-row' },
        this.field('日期', this.dateInput, { required: true, hint: '默认今天，可改为实际写作日期' }),
        this.field('项目主题', this.themeInput, { hint: '可新建或复用已有主题，用于按主题筛选' }),
      ),
    );
  }

  afterBuild() {
    this.contentInput.focus();
  }

  handleSubmit() {
    this.trySubmit(async () => {
      const passageId = this.passageId || this.passageSelect.value;
      const note = await this.plugin.commit((data) => addNote(data, {
        passageId,
        content: trimStr(this.contentInput.value),
        date: trimStr(this.dateInput.value),
        theme: trimStr(this.themeInput.value),
      }));
      new Notice('按已保存');
      this.close();
      if (this.onSaved) this.onSaved({ type: 'note', passageId, noteId: note.id, theme: note.theme });
    });
  }
}
