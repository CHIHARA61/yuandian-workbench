import { Notice } from 'obsidian';
import { FormModal } from './modals.js';
import { getChapters, getPassagesSorted, getWorks, trimStr } from './model.js';
import {
  EXPORT_FOLDER,
  SECONDARY_LABELS,
  SECONDARY_MODES,
  applyDatabaseImport,
  buildExportPayload,
  describeDataGroups,
  exportFileBaseName,
  importAdditionsTotal,
  previewDatabaseImport,
  summarizeData,
  validateDatabaseExport,
} from './database.js';
import { clear, excerpt, h } from './ui.js';

function pad2(value) {
  return String(value).padStart(2, '0');
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return trimStr(value) || '未注明';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatDatabaseCounts(counts) {
  return `${counts.works} 部原典 · ${counts.passages} 句 · ${counts.editions} 个版本 · ${counts.commentaries} 条注 · ${counts.notes} 条按`;
}

function makeOption(value, label) {
  return h('option', { text: label, attrs: { value } });
}

function formatIncludedParts(includes) {
  if (!includes) return '';
  if (includes.commentaries && includes.notes) return '原典 + 注 + 按';
  if (includes.commentaries) return '原典 + 注';
  if (includes.notes) return '原典 + 按';
  return '仅原典版本';
}

/* ------------------------------------------------------------------ */
/* 导出数据库                                                          */
/* ------------------------------------------------------------------ */

export class ExportDatabaseModal extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: '导出数据库' });
    this.initialWork = options.initialWork || '';
    this.initialChapter = options.initialChapter || '';
    this.chapterPreference = this.initialChapter;
    this.selectedSentenceIds = new Set();
    this.pickerPassages = [];
    this.currentPayload = null;
    this.submitLabel = '导出文件';
  }

  buildForm(form) {
    const data = this.plugin.data;
    if (!data.passages || data.passages.length === 0) {
      throw new Error('当前工作台还没有可导出的内容');
    }
    this.introEl = h('div', {
      cls: 'yd-db-intro',
      text: '导出成可移植的 JSON 数据库文件。另一个原典注疏工作台可以在“导入数据库”里直接读入。先选导出的原典范围，再选是否带上每句下面的注和按。',
    });
    form.appendChild(this.introEl);

    this.scopeSelect = h('select', { cls: 'yd-select', attrs: { 'aria-label': '导出范围' } });
    this.scopeSelect.appendChild(makeOption('all', '全部数据库'));
    this.scopeSelect.appendChild(makeOption('work', '按原典（整部原典）'));
    this.scopeSelect.appendChild(makeOption('chapter', '按篇目（原典中的一篇）'));
    this.scopeSelect.appendChild(makeOption('sentences', '按句选择（任选若干句的全部内容）'));
    form.appendChild(this.field('导出范围', this.scopeSelect, {
      required: true,
      hint: '按原典导出整部书的全部篇目；按篇目导出其中一篇；按句选择可勾选任意若干句。',
    }));

    this.secondarySelect = h('select', { cls: 'yd-select', attrs: { 'aria-label': '次级内容' } });
    for (const mode of SECONDARY_MODES) this.secondarySelect.appendChild(makeOption(mode, SECONDARY_LABELS[mode]));
    this.secondarySelect.value = 'all';
    form.appendChild(this.field('次级内容', this.secondarySelect, {
      required: true,
      hint: '原典版本始终导出。这里决定每句下面的注、按带不带：可以全部导出、只带注、只带按，或都不带（仅原典）。',
    }));

    const works = getWorks(data);
    this.workSelect = h('select', { cls: 'yd-select', attrs: { 'aria-label': '导出原典' } });
    for (const work of works) {
      const count = data.passages.filter((passage) => passage.work === work).length;
      this.workSelect.appendChild(makeOption(work, `${work}（${count} 句）`));
    }
    this.workSelect.value = works.includes(this.initialWork) ? this.initialWork : works[0];
    this.workField = this.field('原典', this.workSelect, { required: true });

    this.chapterSelect = h('select', { cls: 'yd-select', attrs: { 'aria-label': '导出篇目' } });
    this.chapterField = this.field('篇目', this.chapterSelect, { required: true });

    this.pickCountEl = h('span', { cls: 'yd-pick-count', text: '已选 0 句' });
    this.pickAllBtn = h('button', { cls: 'yd-btn yd-btn-secondary yd-picker-btn', text: '全选当前', attrs: { type: 'button' } });
    this.pickClearBtn = h('button', { cls: 'yd-btn yd-btn-secondary yd-picker-btn', text: '清空', attrs: { type: 'button' } });
    this.pickerEl = h('div', { cls: 'yd-sentence-picker', dataset: { role: 'sentence-picker' } });
    const pickerTools = h(
      'div',
      { cls: 'yd-picker-tools' },
      h('div', { cls: 'yd-picker-left' }, this.pickCountEl, this.pickAllBtn, this.pickClearBtn),
      h('span', { cls: 'yd-help', text: '列表可滚动；勾选单句即导出它的全部版本、注、按。' }),
    );
    this.pickerField = h(
      'div',
      { cls: 'yd-field' },
      h('span', { cls: 'yd-field-label', text: '勾选句子' }),
      pickerTools,
      this.pickerEl,
    );

    form.appendChild(this.workField);
    form.appendChild(this.chapterField);
    form.appendChild(this.pickerField);

    this.previewEl = h('div', { cls: 'yd-db-preview', dataset: { role: 'export-preview' }, attrs: { 'aria-live': 'polite' } });
    form.appendChild(h(
      'div',
      { cls: 'yd-field' },
      h('span', { cls: 'yd-field-label', text: '导出预览' }),
      this.previewEl,
    ));

    this.scopeSelect.addEventListener('change', () => this.onScopeTypeChange());
    this.secondarySelect.addEventListener('change', () => this.updatePreview());
    this.workSelect.addEventListener('change', () => this.onWorkChange());
    this.chapterSelect.addEventListener('change', () => {
      this.selectedSentenceIds.clear();
      this.renderPicker();
      this.updatePreview();
    });
    this.pickAllBtn.addEventListener('click', () => {
      for (const passage of this.pickerPassages) this.selectedSentenceIds.add(passage.id);
      this.renderPicker();
      this.updatePreview();
    });
    this.pickClearBtn.addEventListener('click', () => {
      this.selectedSentenceIds.clear();
      this.renderPicker();
      this.updatePreview();
    });

    this.onScopeTypeChange(true);
  }

  afterBuild() {
    this.updatePreview();
  }

  onScopeTypeChange(initial = false) {
    const type = this.scopeSelect.value;
    this.selectedSentenceIds.clear();
    this.workField.style.display = type === 'all' ? 'none' : '';
    this.chapterField.style.display = type === 'chapter' || type === 'sentences' ? '' : 'none';
    this.pickerField.style.display = type === 'sentences' ? '' : 'none';
    if (type === 'chapter' || type === 'sentences') {
      this.refreshChapters(type === 'sentences', initial);
    }
    if (type === 'sentences') this.renderPicker();
    if (!initial) this.updatePreview();
  }

  refreshChapters(includeAll, initial = false) {
    const data = this.plugin.data;
    const work = this.workSelect.value;
    const chapters = getChapters(data, work);
    const previous = initial ? this.chapterPreference : this.chapterSelect.value;
    clear(this.chapterSelect);
    if (includeAll) {
      const count = data.passages.filter((passage) => passage.work === work).length;
      this.chapterSelect.appendChild(makeOption('all', `全部篇目（${count} 句）`));
    }
    for (const chapter of chapters) {
      const count = data.passages.filter((passage) => passage.work === work && passage.chapter === chapter).length;
      this.chapterSelect.appendChild(makeOption(chapter, `${chapter}（${count} 句）`));
    }
    const values = [...this.chapterSelect.options].map((option) => option.value);
    let desired = includeAll ? 'all' : chapters[0];
    if (previous && values.includes(previous)) {
      desired = previous;
    } else if (this.chapterPreference && values.includes(this.chapterPreference)) {
      desired = this.chapterPreference;
    }
    this.chapterSelect.value = desired;
    if (includeAll || !initial) this.chapterPreference = '';
  }

  onWorkChange() {
    const type = this.scopeSelect.value;
    this.selectedSentenceIds.clear();
    if (type === 'chapter' || type === 'sentences') {
      this.chapterSelect.value = '';
      this.refreshChapters(type === 'sentences');
    }
    if (type === 'sentences') this.renderPicker();
    this.updatePreview();
  }

  renderPicker() {
    clear(this.pickerEl);
    const data = this.plugin.data;
    const work = this.workSelect.value;
    const chapter = this.chapterSelect.value;
    this.pickerPassages = getPassagesSorted(data).filter((passage) => (
      passage.work === work && (chapter === 'all' || passage.chapter === chapter)
    ));
    if (this.pickerPassages.length === 0) {
      this.pickerEl.appendChild(h('div', { cls: 'yd-help', text: '当前条件下没有句子。' }));
      this.updatePickCount();
      return;
    }
    const groups = new Map();
    for (const passage of this.pickerPassages) {
      if (!groups.has(passage.chapter)) groups.set(passage.chapter, []);
      groups.get(passage.chapter).push(passage);
    }
    for (const [chapterName, passages] of groups) {
      const groupEl = h('div', { cls: 'yd-check-group' });
      if (chapter === 'all') {
        groupEl.appendChild(h('div', { cls: 'yd-check-group-title', text: `${chapterName} · ${passages.length} 句` }));
      }
      for (const passage of passages) {
        const checkbox = h('input', {
          attrs: {
            type: 'checkbox',
            'aria-label': `第 ${passage.sentenceNo} 句 ${excerpt(passage.readings[0]?.text || '', 26)}`,
          },
          dataset: { passageId: passage.id },
        });
        checkbox.checked = this.selectedSentenceIds.has(passage.id);
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) this.selectedSentenceIds.add(passage.id);
          else this.selectedSentenceIds.delete(passage.id);
          this.updatePickCount();
          this.updatePreview();
        });
        groupEl.appendChild(
          h(
            'label',
            { cls: 'yd-check-row' },
            checkbox,
            h('span', { cls: 'yd-check-no', text: `第 ${passage.sentenceNo} 句` }),
            h('span', { cls: 'yd-check-text', text: excerpt(passage.readings[0]?.text || '', 42) }),
          ),
        );
      }
      this.pickerEl.appendChild(groupEl);
    }
    this.updatePickCount();
  }

  updatePickCount() {
    if (this.pickCountEl) this.pickCountEl.textContent = `已选 ${this.selectedSentenceIds.size} 句`;
    if (this.pickAllBtn) {
      this.pickAllBtn.disabled = this.pickerPassages.length === 0
        || this.pickerPassages.every((passage) => this.selectedSentenceIds.has(passage.id));
    }
    if (this.pickClearBtn) this.pickClearBtn.disabled = this.selectedSentenceIds.size === 0;
  }

  getScopeInput() {
    const type = this.scopeSelect.value;
    if (type === 'work') return { type: 'work', work: this.workSelect.value };
    if (type === 'chapter') return { type: 'chapter', work: this.workSelect.value, chapter: this.chapterSelect.value };
    if (type === 'sentences') return { type: 'sentences', passageIds: [...this.selectedSentenceIds] };
    return { type: 'all' };
  }

  updatePreview() {
    if (!this.previewEl) return;
    clear(this.previewEl);
    this.currentPayload = null;
    try {
      const scope = this.getScopeInput();
      if (scope.type === 'sentences' && this.selectedSentenceIds.size === 0) {
        this.previewEl.appendChild(h('div', { cls: 'yd-help', text: '请先在上方勾选至少一句。勾选后这里会显示将导出的句目、数量和保存位置。' }));
      } else {
        const now = new Date();
        const { payload, payloadFileName } = buildExportPayload(this.plugin.data, scope, {
          now,
          pluginVersion: this.plugin.manifest?.version,
          secondary: this.secondarySelect.value,
        });
        this.currentPayload = payload;
        this.previewEl.appendChild(
          h(
            'div',
            { cls: 'yd-export-card' },
            h('div', { cls: 'yd-db-preview-title', text: `将导出：${payload.scope.label}` }),
            h('div', { cls: 'yd-db-secondary', text: `次级内容：${SECONDARY_LABELS[this.secondarySelect.value]}` }),
            h('div', { cls: 'yd-db-counts', text: formatDatabaseCounts(payload.counts) }),
            h('div', { cls: 'yd-db-groups', text: `包含：${describeDataGroups(payload.data).join('；')}` }),
            h('div', {
              cls: 'yd-db-path',
              text: `保存到：${EXPORT_FOLDER}/${payloadFileName}`,
            }),
            h('div', { cls: 'yd-help', text: `导出时间：${formatDateTime(now.toISOString())}；同一秒内重名时会自动加 -2、-3。` }),
          ),
        );
      }
    } catch (error) {
      this.previewEl.appendChild(h('div', { cls: 'yd-help', text: error?.message || String(error) }));
    }
    if (this.submitBtn) this.submitBtn.disabled = !this.currentPayload;
  }

  async handleSubmit() {
    await this.trySubmit(async () => {
      const scope = this.getScopeInput();
      const now = new Date();
      const { payload } = buildExportPayload(this.plugin.data, scope, {
        now,
        pluginVersion: this.plugin.manifest?.version,
        secondary: this.secondarySelect.value,
      });
      const file = await this.plugin.writeDatabaseExport(payload, now);
      new Notice(`已导出：${file.path}（${payload.counts.passages} 句）`);
      this.close();
      if (this.onSaved) this.onSaved({ type: 'export', path: file.path, payload });
    });
    if (this.previewEl && this.previewEl.isConnected) this.updatePreview();
  }
}

/* ------------------------------------------------------------------ */
/* 导入数据库                                                          */
/* ------------------------------------------------------------------ */

export class ImportDatabaseModal extends FormModal {
  constructor(app, plugin, options = {}) {
    super(app, plugin, { ...options, title: '导入数据库' });
    this.incoming = null;
    this.sourceFileName = '';
    this.currentSummary = null;
    this.submitLabel = '合并导入';
  }

  buildForm(form) {
    form.appendChild(h('div', {
      cls: 'yd-db-intro',
      text: '选择另一个原典注疏工作台导出的 .json 数据库文件。先看预览，再选“合并到当前数据库”或“替换当前数据库”。',
    }));

    this.fileNameEl = h('span', { cls: 'yd-file-name', text: '尚未选择文件' });
    this.fileInput = h('input', {
      cls: 'yd-file-input',
      attrs: { type: 'file', accept: '.json,application/json', 'aria-label': '选择数据库导出文件' },
    });
    const filePicker = h(
      'label',
      { cls: 'yd-file-picker' },
      this.fileInput,
      h('span', { cls: 'yd-file-btn', text: '选择导出文件…' }),
      this.fileNameEl,
    );
    form.appendChild(h(
      'div',
      { cls: 'yd-field' },
      h('span', { cls: 'yd-field-label', text: '数据库文件' }),
      filePicker,
      h('span', { cls: 'yd-help', text: '支持本工作台导出的 JSON 文件，最大 25 MB。文件可以放在电脑任意位置，不必先放进仓库。' }),
    ));

    this.previewEl = h('div', { cls: 'yd-db-preview', dataset: { role: 'import-preview' }, attrs: { 'aria-live': 'polite' } });
    form.appendChild(h(
      'div',
      { cls: 'yd-field' },
      h('span', { cls: 'yd-field-label', text: '文件与导入预览' }),
      this.previewEl,
    ));

    this.modeSelect = h('select', { cls: 'yd-select', attrs: { 'aria-label': '导入方式' } });
    this.modeSelect.appendChild(makeOption('merge', '合并到当前数据库（保留现有内容，只补入新增内容）'));
    this.modeSelect.appendChild(makeOption('replace', '替换当前数据库（清空现有内容后导入）'));
    this.modeSelect.disabled = true;
    form.appendChild(this.field('导入方式', this.modeSelect, {
      required: true,
      hint: '合并：句目按原典、篇目、句号对齐；版本按名称复用；已有同名版本原文不覆盖；完全相同的注、按跳过。替换：整体改为文件里的内容。',
    }));

    this.replaceCheck = h('input', {
      attrs: { type: 'checkbox', 'aria-label': '确认替换当前数据库' },
    });
    this.replaceLabel = h(
      'label',
      { cls: 'yd-checkbox' },
      this.replaceCheck,
      h('span', { text: '我确认清空当前数据库，并整体替换为这个文件的内容' }),
    );
    this.replaceWrap = h('div', { cls: 'yd-replace-wrap' }, this.replaceLabel);
    form.appendChild(this.replaceWrap);

    this.fileInput.addEventListener('change', () => this.onFilePicked());
    this.modeSelect.addEventListener('change', () => {
      this.replaceCheck.checked = false;
      this.renderPreview();
    });
    this.replaceCheck.addEventListener('change', () => this.updateControls());
    this.renderPreview();
  }

  afterBuild() {
    this.updateControls();
  }

  async onFilePicked() {
    const file = this.fileInput.files && this.fileInput.files[0];
    if (!file) return;
    this.setError('');
    this.incoming = null;
    this.currentSummary = null;
    this.sourceFileName = file.name || '未命名文件';
    this.fileNameEl.textContent = this.sourceFileName;
    this.modeSelect.disabled = true;
    this.modeSelect.value = 'merge';
    this.replaceCheck.checked = false;
    this.renderPreview();
    try {
      if (file.size > 25 * 1024 * 1024) throw new Error('文件超过 25 MB，无法导入');
      const text = await file.text();
      let raw;
      try {
        raw = JSON.parse(text);
      } catch {
        throw new Error('文件不是有效的 JSON，可能已损坏或不是数据库导出文件');
      }
      this.incoming = validateDatabaseExport(raw);
      this.modeSelect.disabled = false;
      this.modeSelect.value = 'merge';
      this.replaceCheck.checked = false;
    } catch (error) {
      this.incoming = null;
      this.setError(`读取失败：${error?.message || String(error)}`);
    } finally {
      // 允许再次选择同一个文件（例如在别处更新了导出文件后重试）
      this.fileInput.value = '';
    }
    this.renderPreview();
  }

  renderPreview() {
    if (!this.previewEl) return;
    clear(this.previewEl);
    this.currentSummary = null;
    const incoming = this.incoming;
    if (!incoming) {
      this.previewEl.appendChild(h('div', {
        cls: 'yd-help',
        text: '尚未载入可用文件。选择导出文件后，这里会显示导出范围、包含的篇目和将发生的变化。',
      }));
      this.updateControls();
      return;
    }
    const incomingData = incoming.data;
    const counts = summarizeData(incomingData);
    const mode = this.modeSelect.value;
    const currentCounts = summarizeData(this.plugin.data);
    let summary;
    try {
      summary = previewDatabaseImport(this.plugin.data, incomingData, mode);
    } catch (error) {
      this.previewEl.appendChild(h('div', { cls: 'yd-db-warning', text: `无法预览导入结果：${error?.message || String(error)}` }));
      this.updateControls();
      return;
    }
    this.currentSummary = summary;

    const fileCard = h('div', { cls: 'yd-db-file-card' });
    fileCard.appendChild(h('div', { cls: 'yd-db-preview-title', text: `文件范围：${incoming.scope.label}` }));
    fileCard.appendChild(h('div', {
      cls: 'yd-db-meta',
      text: `导出时间：${formatDateTime(incoming.exportedAt)} · 来源文件：${this.sourceFileName}`,
    }));
    fileCard.appendChild(h('div', { cls: 'yd-db-counts', text: formatDatabaseCounts(counts) }));
    if (incoming.includes) {
      fileCard.appendChild(h('div', { cls: 'yd-db-meta', text: `附带内容：${formatIncludedParts(incoming.includes)}` }));
    }
    fileCard.appendChild(h('div', { cls: 'yd-db-groups', text: `包含：${describeDataGroups(incomingData).join('；')}` }));
    this.previewEl.appendChild(fileCard);

    const plan = h('div', { cls: ['yd-db-plan', mode === 'replace' && 'is-danger'] });
    if (mode === 'merge') {
      const total = importAdditionsTotal(summary);
      plan.appendChild(h('div', { cls: 'yd-db-plan-title', text: `合并到当前数据库（当前 ${currentCounts.passages} 句）` }));
      if (total > 0) {
        plan.appendChild(h('div', {
          cls: 'yd-db-plan-text',
          text: `将新增：${summary.added.passages} 句、${summary.added.editions} 个版本、${summary.added.readings} 条读法、${summary.added.commentaries} 条注、${summary.added.notes} 条按。当前已有内容全部保留；同名版本已有原文时不覆盖。`,
        }));
        if (summary.skipped.readings || summary.skipped.commentaries || summary.skipped.notes) {
          plan.appendChild(h('div', {
            cls: 'yd-help',
            text: `已有而跳过的内容：读法 ${summary.skipped.readings} 条、相同的注 ${summary.skipped.commentaries} 条、相同的按 ${summary.skipped.notes} 条。`,
          }));
        }
      } else {
        plan.appendChild(h('div', {
          cls: 'yd-db-warning',
          text: '这个文件里的内容在当前数据库中都已存在，合并不会新增任何内容。若想用文件覆盖当前数据库，可把导入方式改为“替换当前数据库”。',
        }));
      }
    } else {
      plan.appendChild(h('div', { cls: 'yd-db-plan-title is-danger', text: '替换当前数据库' }));
      plan.appendChild(h('div', {
        cls: 'yd-db-warning',
        text: `将清空当前数据库（${formatDatabaseCounts(currentCounts)}），整体替换为文件中的内容（${formatDatabaseCounts(summary.added)}）。当前独有的原典、注、按不会保留。`,
      }));
      plan.appendChild(h('div', {
        cls: 'yd-help',
        text: '替换前需要勾选下方确认项。此操作无法在工作台内撤销；如不确定，先取消并导出一份当前数据库作备份。',
      }));
    }
    this.previewEl.appendChild(plan);
    this.updateControls();
  }

  updateControls() {
    if (!this.modeSelect) return;
    const hasIncoming = Boolean(this.incoming);
    const replacing = hasIncoming && this.modeSelect.value === 'replace';
    this.replaceWrap.style.display = replacing ? '' : 'none';
    this.replaceCheck.disabled = !replacing;
    if (!replacing) this.replaceCheck.checked = false;
    this.modeSelect.disabled = !hasIncoming;

    if (this.submitBtn) {
      let enabled = false;
      if (hasIncoming) {
        if (replacing) enabled = this.replaceCheck.checked;
        else enabled = Boolean(this.currentSummary) && importAdditionsTotal(this.currentSummary) > 0;
      }
      this.submitBtn.disabled = !enabled;
      this.submitBtn.textContent = replacing ? '替换并导入' : '合并导入';
      this.submitBtn.classList.toggle('yd-btn-danger', replacing);
      this.submitBtn.classList.toggle('yd-btn-primary', !replacing);
    }
  }

  async handleSubmit() {
    await this.trySubmit(async () => {
      if (!this.incoming) throw new Error('请先选择要导入的数据库文件');
      const mode = this.modeSelect.value;
      if (mode === 'replace' && !this.replaceCheck.checked) {
        throw new Error('替换当前数据库前，请先勾选确认项');
      }
      const incomingData = this.incoming.data;
      const summary = await this.plugin.commit((data) => applyDatabaseImport(data, incomingData, mode));
      const message = mode === 'replace'
        ? `已替换当前数据库：${formatDatabaseCounts(summary.added)}`
        : `已合并导入：新增 ${summary.added.passages} 句、${summary.added.editions} 个版本、${summary.added.readings} 条读法、${summary.added.commentaries} 条注、${summary.added.notes} 条按`;
      new Notice(message);
      this.close();
      if (this.onSaved) this.onSaved({ type: 'database', mode, summary });
    });
    if (this.previewEl && this.previewEl.isConnected) this.renderPreview();
  }
}
