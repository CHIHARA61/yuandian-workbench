import { ItemView, Notice } from 'obsidian';
import {
  SCOPES,
  SCOPE_LABELS,
  VIEW_TYPE,
  deleteCommentary,
  deleteNote,
  deletePassage,
  deleteReading,
  getChapters,
  getEdition,
  getEditions,
  getPassage,
  getStats,
  getThemes,
  getWorks,
  adjustMarksForEdit,
  cloneMarks,
  normalizeMarks,
  searchPassages,
  trimStr,
  uid,
  updateCommentary,
  updateNote,
  updateReading,
} from './model.js';
import {
  AddCommentaryModal,
  AddNoteModal,
  AddPassageModal,
  AddReadingModal,
  BatchImportModal,
  EditPassageMetaModal,
  confirmAction,
} from './modals.js';
import { ExportDatabaseModal, ImportDatabaseModal } from './database-modals.js';
import {
  formatCardCopy,
  formatCommentaryCopy,
  formatNoteCopy,
  formatReadingCopy,
} from './copy.js';
import {
  actionButton,
  appendHighlighted,
  appendStyledText,
  clear,
  copyTextToClipboard,
  excerpt,
  h,
  icon,
  iconButton,
} from './ui.js';
import { createRichEditor } from './rich-editor.js';
import { attachSourceSuggestions } from './source-suggest-ui.js';
import { attachValueSuggestions } from './value-suggest-ui.js';
import { createCustomSelect } from './custom-select.js';

/** 进入原地编辑前把文本与样式对齐到 textarea 使用的换行（\n）。 */
function editorStateFrom(rawText, rawMarks) {
  const raw = String(rawText ?? '');
  const normalized = raw.replace(/\r\n?/g, '\n');
  const safeMarks = normalizeMarks(rawMarks, raw);
  return {
    text: normalized,
    marks: normalized === raw ? safeMarks : adjustMarksForEdit(safeMarks, raw, normalized),
  };
}

function inlineInput(ariaLabel, value, options = {}) {
  const { type = 'text', placeholder = '', list = '' } = options;
  const input = h('input', {
    cls: 'yd-input',
    attrs: {
      type,
      placeholder: placeholder || undefined,
      list: list || undefined,
      'aria-label': ariaLabel,
      autocomplete: 'off',
      spellcheck: 'false',
    },
  });
  input.value = value ?? '';
  return input;
}

function editorField(label, control, options = {}) {
  const { required = false, cls = [] } = options;
  return h(
    'label',
    { cls: ['yd-editor-field', ...cls] },
    h(
      'span',
      { cls: 'yd-editor-label' },
      label,
      required ? h('span', { cls: 'yd-editor-required', text: ' *', attrs: { 'aria-hidden': 'true' } }) : null,
    ),
    control,
  );
}

function richEditorField(label, control) {
  return h(
    'div',
    { cls: 'yd-editor-field is-rich' },
    h('span', { cls: 'yd-editor-label', text: label }),
    control,
  );
}

const SCOPE_TITLES = {
  all: '检索全部：原典 + 注（含出处：人名、书名、作者、编者、出版社、出版时间、页码）+ 按（含日期、主题）；结果保留整张句卡',
  original: '只检索原典原文；结果中收起注与按',
  commentary: '只检索注文与出处（人名、书名、作者、编者、出版社、出版时间、页码）；结果只列命中的注',
  note: '只检索自己的按（含日期、项目主题）；结果只列命中的按',
};

function defaultState() {
  return { work: 'all', chapter: 'all', edition: 'all', theme: 'all', scope: 'all', query: '' };
}

export class WorkbenchView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.state = defaultState();
    this.lastResult = null;
    this.root = null;
    this.editing = null;
    this.sourceSuggest = null;
    this.themeSuggest = null;
    this.filterPickers = [];
  }

  getViewType() {
    return VIEW_TYPE;
  }

  getDisplayText() {
    return '原典注疏工作台';
  }

  getIcon() {
    return 'library-big';
  }

  async onOpen() {
    this.contentEl.addClass('yd-view');
    this.contentEl.empty();
    this.root = h('div', { cls: 'yd-workbench' });
    this.headerEl = h('header', { cls: 'yd-header' });
    this.topEl = h('div', { cls: 'yd-top' });
    this.topInner = h('div', { cls: 'yd-top-inner' });
    this.resultsEl = h('main', { cls: 'yd-results', attrs: { 'aria-live': 'polite' } });
    this.topEl.appendChild(this.topInner);
    this.root.appendChild(this.headerEl);
    this.root.appendChild(this.topEl);
    this.root.appendChild(this.resultsEl);
    this.contentEl.appendChild(this.root);
    this.buildHeader();
    this.buildTop();
    this.root.addEventListener('click', (event) => this.handleClick(event));
    this.renderAll();
  }

  async onClose() {
    this.editing = null;
    this.destroySourceSuggest();
    this.destroyThemeSuggest();
    this.destroyFilterPickers();
    this.root = null;
    this.contentEl.removeClass('yd-view');
    this.contentEl.empty();
  }

  get data() {
    return this.plugin.data;
  }

  /* ---------------------------- 骨架 ---------------------------- */

  buildHeader() {
    clear(this.headerEl);
    this.statsEl = h('div', { cls: 'yd-stats', dataset: { role: 'stats' } });
    const brand = h(
      'div',
      { cls: 'yd-brand' },
      h('div', { cls: 'yd-mark', text: '疏', attrs: { 'aria-hidden': 'true' } }),
      h(
        'div',
        { cls: 'yd-brand-text' },
        h('div', { cls: 'yd-title-row' }, h('h1', { cls: 'yd-title', text: '原典注疏' }), h('span', { cls: 'yd-kicker', text: '工作台' })),
        this.statsEl,
      ),
    );
    const actions = h(
      'div',
      { cls: 'yd-header-actions' },
      actionButton({
        iconName: 'upload',
        label: '批量导入',
        action: 'open-import',
        cls: 'yd-header-btn',
        title: '整篇导入原文，自动分句编号；也可导入另一版本合并到已有句',
      }),
      actionButton({
        iconName: 'plus',
        label: '原典',
        action: 'open-add-passage',
        cls: 'yd-header-btn is-primary',
        title: '添加一句原典原文',
      }),
      actionButton({
        iconName: 'message-square-plus',
        label: '注',
        action: 'open-add-commentary',
        cls: 'yd-header-btn',
        title: '添加一条他人的注，注明人名、书名、页码',
      }),
      actionButton({
        iconName: 'pen-line',
        label: '按',
        action: 'open-add-note',
        cls: 'yd-header-btn',
        title: '添加一条自己的按，可记日期与项目主题',
      }),
      actionButton({
        iconName: 'download',
        label: '导出数据库',
        action: 'open-export-db',
        cls: 'yd-header-btn is-quiet',
        title: '选择范围导出数据库文件，可交给另一个工作台导入',
      }),
      actionButton({
        iconName: 'database',
        label: '导入数据库',
        action: 'open-import-db',
        cls: 'yd-header-btn is-quiet',
        title: '导入从另一个工作台导出的数据库文件',
      }),
    );
    this.headerEl.appendChild(brand);
    this.headerEl.appendChild(actions);
  }

  buildTop() {
    clear(this.topInner);
    this.searchInput = h('input', {
      cls: 'yd-search-input',
      attrs: {
        type: 'search',
        placeholder: '检索原典、注、按… 多个词用空格隔开',
        'aria-label': '检索关键词',
        autocomplete: 'off',
        spellcheck: 'false',
      },
    });
    this.searchInput.value = this.state.query;
    this.searchClearBtn = iconButton('x', '清空关键词', { action: 'clear-query', cls: 'yd-search-clear' });
    const searchField = h(
      'div',
      { cls: 'yd-search-field' },
      icon('search', 'yd-search-icon'),
      this.searchInput,
      this.searchClearBtn,
    );
    this.scopeEl = h('div', { cls: 'yd-scope', attrs: { role: 'group', 'aria-label': '检索范围' } });
    this.searchRow = h('div', { cls: 'yd-search-row' }, searchField, this.scopeEl);
    this.filtersEl = h('div', { cls: 'yd-filters', attrs: { role: 'group', 'aria-label': '筛选条件' } });
    this.summaryEl = h('div', { cls: 'yd-summary', attrs: { 'aria-live': 'polite' } });
    this.topInner.appendChild(this.searchRow);
    this.topInner.appendChild(this.filtersEl);
    this.topInner.appendChild(this.summaryEl);

    this.searchInput.addEventListener('input', () => this.onSearchInput());
    this.searchInput.addEventListener('search', () => this.onSearchInput());
  }

  /* ---------------------------- 状态与渲染入口 ---------------------------- */

  syncState() {
    const data = this.data;
    const works = getWorks(data);
    if (this.state.work !== 'all' && !works.includes(this.state.work)) {
      this.state.work = 'all';
      this.state.chapter = 'all';
      this.state.edition = 'all';
    }
    if (this.state.work === 'all') {
      this.state.chapter = 'all';
      this.state.edition = 'all';
    } else {
      const chapters = getChapters(data, this.state.work);
      if (this.state.chapter !== 'all' && !chapters.includes(this.state.chapter)) this.state.chapter = 'all';
      const editions = getEditions(data, this.state.work);
      if (this.state.edition !== 'all' && !editions.some((edition) => edition.id === this.state.edition)) {
        this.state.edition = 'all';
      }
    }
    if (this.state.theme !== 'all' && !getThemes(data).includes(this.state.theme)) this.state.theme = 'all';
    if (!SCOPES.includes(this.state.scope)) this.state.scope = 'all';
  }

  /** 插件保存后由主类调用；即使视图在后台标签也保持数据同步。 */
  syncAndRender() {
    if (!this.root) return;
    this.renderAll();
  }

  renderAll() {
    if (!this.root) return;
    this.syncState();
    if (this.searchInput.value !== this.state.query) this.searchInput.value = this.state.query;
    this.renderHeaderStats();
    this.renderFilters();
    this.lastResult = searchPassages(this.data, this.state);
    this.renderScopeButtons();
    this.renderSummary();
    this.renderResults(this.lastResult);
    this.updateClearButtons();
  }

  refreshResults() {
    if (!this.root) return;
    this.lastResult = searchPassages(this.data, this.state);
    this.renderScopeButtons();
    this.renderSummary();
    this.renderResults(this.lastResult);
    this.updateClearButtons();
  }

  renderHeaderStats() {
    if (!this.statsEl) return;
    const stats = getStats(this.data);
    if (stats.passages === 0) {
      this.statsEl.textContent = '尚未录入原典 · 先添加第一句，或批量导入一整篇';
      return;
    }
    this.statsEl.textContent = `${stats.works} 部原典 · ${stats.passages} 句 · ${stats.editions} 个版本 · ${stats.commentaries} 条注 · ${stats.notes} 条按`;
  }

  /* ---------------------------- 筛选器 ---------------------------- */

  makeFilter(label, name, options, value, disabled = false) {
    const picker = createCustomSelect({
      options: options.map((option) => ({
        value: option.value,
        label: option.label,
        disabled: Boolean(option.disabled),
      })),
      value,
      ariaLabel: label,
      onChange: (next) => this.onFilterChange(name, next),
    });
    picker.el.classList.add('yd-filter-select');
    picker.el.dataset.filter = name;
    picker.disabled = Boolean(disabled);
    this.filterPickers.push(picker);
    return h(
      'label',
      { cls: ['yd-filter', disabled && 'is-disabled'] },
      h('span', { cls: 'yd-filter-label', text: label }),
      picker.el,
    );
  }

  renderFilters() {
    if (!this.filtersEl) return;
    this.destroyFilterPickers();
    clear(this.filtersEl);
    const data = this.data;
    const state = this.state;
    const passages = data.passages;

    const works = getWorks(data);
    const workOptions = [{ value: 'all', label: `全部原典（${passages.length} 句）` }];
    for (const work of works) {
      const count = passages.filter((passage) => passage.work === work).length;
      workOptions.push({ value: work, label: `${work}（${count} 句）` });
    }
    this.filtersEl.appendChild(this.makeFilter('原典', 'work', workOptions, state.work, works.length === 0));

    if (state.work === 'all') {
      this.filtersEl.appendChild(this.makeFilter('篇目', 'chapter', [{ value: 'all', label: '先选原典' }], 'all', true));
      this.filtersEl.appendChild(this.makeFilter('版本', 'edition', [{ value: 'all', label: '先选原典' }], 'all', true));
    } else {
      const inWork = passages.filter((passage) => passage.work === state.work);
      const chapters = getChapters(data, state.work);
      const chapterOptions = [{ value: 'all', label: `全部篇目（${inWork.length} 句）` }];
      for (const chapter of chapters) {
        chapterOptions.push({
          value: chapter,
          label: `${chapter}（${inWork.filter((passage) => passage.chapter === chapter).length} 句）`,
        });
      }
      this.filtersEl.appendChild(this.makeFilter('篇目', 'chapter', chapterOptions, state.chapter));

      const editions = getEditions(data, state.work);
      const editionOptions = [{ value: 'all', label: `全部版本（${inWork.length} 句）` }];
      for (const edition of editions) {
        const count = inWork.filter((passage) => passage.readings.some((reading) => reading.editionId === edition.id)).length;
        editionOptions.push({ value: edition.id, label: `${edition.name}（${count} 句）` });
      }
      this.filtersEl.appendChild(this.makeFilter('版本', 'edition', editionOptions, state.edition));
    }

    const themes = getThemes(data);
    const themeOptions = [{ value: 'all', label: themes.length ? `全部主题（${data.notes.length} 条按）` : '全部主题' }];
    for (const theme of themes) {
      const count = data.notes.filter((note) => note.theme === theme).length;
      themeOptions.push({ value: theme, label: `${theme}（${count} 条）` });
    }
    this.filtersEl.appendChild(this.makeFilter('主题', 'theme', themeOptions, state.theme, themes.length === 0));

    const active = this.hasActiveConditions();
    const clearBtn = actionButton({
      iconName: 'rotate-ccw',
      label: this.state.query || this.state.scope !== 'all' ? '清除全部' : '清除筛选',
      action: 'clear-filters',
      cls: 'yd-btn-ghost yd-clear-btn',
      title: '清除全部筛选条件、检索范围与关键词',
    });
    clearBtn.disabled = !active;
    this.filtersEl.appendChild(clearBtn);
  }

  onFilterChange(name, value) {
    if (name === 'work') {
      this.state.work = value;
      this.state.chapter = 'all';
      this.state.edition = 'all';
    } else if (name === 'chapter') {
      this.state.chapter = value;
    } else if (name === 'edition') {
      this.state.edition = value;
    } else if (name === 'theme') {
      this.state.theme = value;
    }
    this.syncState();
    this.renderAll();
  }

  hasActiveConditions() {
    const state = this.state;
    return state.work !== 'all' || state.chapter !== 'all' || state.edition !== 'all'
      || state.theme !== 'all' || state.scope !== 'all' || Boolean(state.query.trim());
  }

  updateClearButtons() {
    if (this.searchClearBtn) {
      this.searchClearBtn.classList.toggle('is-visible', Boolean(this.state.query));
    }
    const clearBtn = this.filtersEl?.querySelector('[data-action="clear-filters"]');
    if (clearBtn) {
      clearBtn.disabled = !this.hasActiveConditions();
      const label = clearBtn.querySelector('.yd-btn-label');
      if (label) label.textContent = this.state.query || this.state.scope !== 'all' ? '清除全部' : '清除筛选';
    }
  }

  clearAll() {
    this.state = defaultState();
    this.searchInput.value = '';
    this.renderAll();
    this.searchInput.focus();
  }

  clearQuery() {
    this.state.query = '';
    this.searchInput.value = '';
    this.refreshResults();
    this.searchInput.focus();
  }

  onSearchInput() {
    this.state.query = this.searchInput.value;
    this.refreshResults();
  }

  setScope(scope) {
    if (!SCOPES.includes(scope)) return;
    this.state.scope = scope;
    this.refreshResults();
  }

  /* ---------------------------- 范围、统计栏 ---------------------------- */

  renderScopeButtons() {
    if (!this.scopeEl) return;
    clear(this.scopeEl);
    this.scopeEl.appendChild(h('span', { cls: 'yd-scope-caption', text: '检索范围' }));
    const result = this.lastResult;
    for (const scope of SCOPES) {
      const count = result?.hasQuery ? result.scopeCounts[scope] : null;
      const active = this.state.scope === scope;
      this.scopeEl.appendChild(
        h(
          'button',
          {
            cls: ['yd-scope-btn', active && 'is-active'],
            attrs: {
              type: 'button',
              title: SCOPE_TITLES[scope],
              'aria-pressed': active ? 'true' : 'false',
              'data-action': 'set-scope',
              'data-scope': scope,
            },
          },
          h('span', { cls: 'yd-scope-label', text: SCOPE_LABELS[scope] }),
          count !== null ? h('span', { cls: 'yd-scope-count', text: String(count) }) : null,
        ),
      );
    }
  }

  renderSummary() {
    if (!this.summaryEl) return;
    clear(this.summaryEl);
    const result = this.lastResult;
    if (!result) return;
    const left = h('div', { cls: 'yd-summary-left' });
    left.appendChild(h('span', { cls: 'yd-summary-main', text: `显示 ${result.cards.length} / ${result.totalPassages} 句` }));
    if (result.hasQuery) {
      left.appendChild(h('span', { cls: 'yd-summary-sep', text: '·' }));
      left.appendChild(h('span', {
        cls: 'yd-summary-hits',
        text: `命中：原典 ${result.hitCounts.original} 处 · 注 ${result.hitCounts.commentary} 条 · 按 ${result.hitCounts.note} 条`,
      }));
    }
    this.summaryEl.appendChild(left);

    const notes = [];
    if (this.state.scope !== 'all' && !result.hasQuery) {
      notes.push(`已选范围「${SCOPE_LABELS[this.state.scope]}」，输入关键词后生效`);
    } else if (this.state.scope !== 'all' && result.hasQuery) {
      notes.push(`当前只显示命中的「${SCOPE_LABELS[this.state.scope]}」`);
    }
    if (this.state.theme !== 'all') notes.push(`只看主题“${this.state.theme}”的按`);
    if (this.state.edition !== 'all') notes.push('原典只显示所选版本');
    if (notes.length) {
      this.summaryEl.appendChild(h('div', { cls: 'yd-summary-note', text: notes.join(' · ') }));
    }
  }

  /* ---------------------------- 结果列表 ---------------------------- */

  renderResults(result = searchPassages(this.data, this.state)) {
    if (!this.resultsEl) return;
    this.destroySourceSuggest();
    this.destroyThemeSuggest();
    clear(this.resultsEl);
    const data = this.data;
    if (data.passages.length === 0) {
      this.renderEmptyOnboarding();
      return;
    }
    if (result.cards.length === 0) {
      this.renderEmptyResults(result);
      return;
    }

    const groups = new Map();
    for (const card of result.cards) {
      const work = card.passage.work;
      if (!groups.has(work)) groups.set(work, []);
      groups.get(work).push(card);
    }

    for (const [work, cards] of groups) {
      const group = h('section', { cls: 'yd-work-group', attrs: { 'aria-label': `《${work}》` } });
      group.appendChild(
        h(
          'div',
          { cls: 'yd-work-head' },
          h('h2', { cls: 'yd-work-title', text: work }),
          h('span', { cls: 'yd-work-count', text: `${cards.length} 句` }),
        ),
      );
      for (const card of cards) group.appendChild(this.buildCard(card, result));
      this.resultsEl.appendChild(group);
    }
  }

  buildCard(card, result) {
    const { passage, readings, commentaries, notes, contextReading } = card;
    const article = h('article', {
      cls: ['yd-card', card.focused && 'is-focused'],
      dataset: { passageId: passage.id },
      attrs: { 'aria-label': `《${passage.work}》${passage.chapter} 第 ${passage.sentenceNo} 句` },
    });

    const actions = h(
      'div',
      { cls: 'yd-card-actions' },
      actionButton({
        iconName: 'plus',
        label: '版本',
        action: 'add-reading',
        dataset: { passageId: passage.id },
        cls: 'yd-card-action',
        title: '为这一句添加另一版本的原文',
        ariaLabel: '添加版本',
      }),
      actionButton({
        iconName: 'message-square-plus',
        label: '注',
        action: 'add-commentary',
        dataset: { passageId: passage.id },
        cls: 'yd-card-action',
        title: '为这一句添加注（人名、书名、作者、编者、出版社、出版时间、页码）',
        ariaLabel: '添加注',
      }),
      actionButton({
        iconName: 'pen-line',
        label: '按',
        action: 'add-note',
        dataset: { passageId: passage.id },
        cls: 'yd-card-action',
        title: '为这一句添加自己的按（日期、项目主题）',
        ariaLabel: '添加按',
      }),
      iconButton('copy', '复制整个句块（含原文、注、按及出处）', {
        action: 'copy-passage',
        dataset: { passageId: passage.id },
        cls: 'yd-card-icon',
      }),
      iconButton('pencil', '编辑篇目与句号', {
        action: 'edit-passage-meta',
        dataset: { passageId: passage.id },
        cls: 'yd-card-icon',
      }),
      iconButton('trash-2', '删除整句及其注、按', {
        action: 'delete-passage',
        dataset: { passageId: passage.id },
        cls: 'yd-card-icon is-danger',
      }),
    );
    const head = h(
      'header',
      { cls: 'yd-card-head' },
      h(
        'div',
        { cls: 'yd-card-id' },
        h('span', { cls: 'yd-sentence-no', text: `第 ${passage.sentenceNo} 句` }),
        h('span', { cls: 'yd-chapter', text: `篇目 · ${passage.chapter}` }),
      ),
      actions,
    );
    article.appendChild(head);

    const body = h('div', { cls: 'yd-card-body' });
    if (contextReading) {
      const ctx = h('div', { cls: 'yd-original-context' });
      const editionName = contextReading.edition?.name || '未知版本';
      ctx.appendChild(
        h(
          'div',
          { cls: 'yd-original-context-head' },
          h('span', { cls: 'yd-context-tag', text: '原句' }),
          h('span', { cls: 'yd-context-edition', text: editionName }),
        ),
      );
      const contextText = h('p', { cls: 'yd-context-text' });
      appendStyledText(contextText, contextReading.text, contextReading.marks, null);
      ctx.appendChild(contextText);
      body.appendChild(ctx);
    }
    if (readings.length > 0) {
      const wrap = h('div', { cls: 'yd-readings' });
      for (const reading of readings) wrap.appendChild(this.buildReading(passage, reading, result.terms));
      body.appendChild(wrap);
    }
    if (commentaries.length > 0) body.appendChild(this.buildCommentarySection(commentaries, result.terms));
    if (notes.length > 0) body.appendChild(this.buildNoteSection(notes, result.terms));
    article.appendChild(body);
    return article;
  }

  buildReading(passage, reading, terms) {
    if (this.isEditingItem('reading', reading.id)) {
      return h(
        'div',
        { cls: 'yd-reading is-editing', dataset: { readingId: reading.id } },
        this.buildReadingEditor(passage, reading),
      );
    }
    const edition = reading.edition || getEdition(this.data, reading.editionId);
    const meta = h(
      'div',
      { cls: 'yd-reading-head' },
      h('span', { cls: 'yd-version-tag', text: '版本' }),
      h('span', { cls: 'yd-edition-name', text: edition?.name || '未知版本' }),
      edition?.citation ? h('span', { cls: 'yd-edition-citation', text: edition.citation }) : null,
      h(
        'div',
        { cls: 'yd-item-actions' },
        iconButton('copy', '复制此版本原典（含版本、出处与原文）', {
          action: 'copy-reading',
          dataset: { passageId: passage.id, readingId: reading.id },
        }),
        iconButton('pencil', '编辑此版本原文', {
          action: 'edit-reading',
          dataset: { passageId: passage.id, readingId: reading.id },
        }),
        iconButton('trash-2', '删除此版本原文', {
          action: 'delete-reading',
          dataset: { passageId: passage.id, readingId: reading.id },
          cls: 'is-danger',
        }),
      ),
    );
    const textEl = h('p', { cls: 'yd-original-text' });
    appendStyledText(textEl, reading.text, reading.marks, terms);
    return h('div', { cls: 'yd-reading', dataset: { readingId: reading.id } }, meta, textEl);
  }

  buildCommentarySection(commentaries, terms) {
    const section = h('section', { cls: 'yd-annotations yd-commentaries', attrs: { 'aria-label': '注' } });
    section.appendChild(
      h(
        'div',
        { cls: 'yd-section-head' },
        h('span', { cls: 'yd-section-label', text: '注' }),
        h('span', { cls: 'yd-section-count', text: `${commentaries.length} 条` }),
      ),
    );
    for (const commentary of commentaries) {
      if (this.isEditingItem('commentary', commentary.id)) {
        section.appendChild(
          h(
            'div',
            { cls: 'yd-commentary is-editing', dataset: { commentaryId: commentary.id } },
            this.buildCommentaryEditor(commentary),
          ),
        );
        continue;
      }
      const authorEl = h('span', { cls: 'yd-author' });
      appendHighlighted(authorEl, commentary.author, terms);
      const sourceEl = h('span', { cls: 'yd-source' });
      if (commentary.book) {
        const bookEl = h('span', { cls: 'yd-book' });
        bookEl.append('《');
        appendHighlighted(bookEl, commentary.book, terms);
        bookEl.append('》');
        sourceEl.appendChild(bookEl);
      } else {
        sourceEl.appendChild(h('span', { cls: 'yd-missing', text: '书名待补' }));
      }
      if (commentary.bookAuthor) {
        sourceEl.appendChild(h('span', { cls: 'yd-dot', text: '·' }));
        const bookAuthorEl = h('span', { cls: 'yd-source-author' });
        bookAuthorEl.append('作者 ');
        appendHighlighted(bookAuthorEl, commentary.bookAuthor, terms);
        sourceEl.appendChild(bookAuthorEl);
      }
      if (commentary.editor) {
        sourceEl.appendChild(h('span', { cls: 'yd-dot', text: '·' }));
        const editorEl = h('span', { cls: 'yd-source-editor' });
        editorEl.append('编者 ');
        appendHighlighted(editorEl, commentary.editor, terms);
        sourceEl.appendChild(editorEl);
      }
      sourceEl.appendChild(h('span', { cls: 'yd-dot', text: '·' }));
      if (commentary.publisher) {
        const publisherEl = h('span', { cls: 'yd-publisher' });
        publisherEl.append('出版社 ');
        appendHighlighted(publisherEl, commentary.publisher, terms);
        sourceEl.appendChild(publisherEl);
      } else {
        sourceEl.appendChild(h('span', { cls: 'yd-missing', text: '出版社待补' }));
      }
      sourceEl.appendChild(h('span', { cls: 'yd-dot', text: '·' }));
      if (commentary.year) {
        const yearEl = h('span', { cls: 'yd-year' });
        yearEl.append('出版时间 ');
        appendHighlighted(yearEl, commentary.year, terms);
        sourceEl.appendChild(yearEl);
      } else {
        sourceEl.appendChild(h('span', { cls: 'yd-missing', text: '出版时间待补' }));
      }
      sourceEl.appendChild(h('span', { cls: 'yd-dot', text: '·' }));
      if (commentary.page) {
        const pageEl = h('span', { cls: 'yd-page' });
        pageEl.append('页码 ');
        appendHighlighted(pageEl, commentary.page, terms);
        sourceEl.appendChild(pageEl);
      } else {
        sourceEl.appendChild(h('span', { cls: 'yd-missing', text: '页码待补' }));
      }
      const head = h(
        'div',
        { cls: 'yd-commentary-head' },
        authorEl,
        sourceEl,
        h(
          'div',
          { cls: 'yd-item-actions' },
          iconButton('copy', '复制这条注（含出处与注文）', { action: 'copy-commentary', dataset: { commentaryId: commentary.id } }),
          iconButton('pencil', '编辑这条注', { action: 'edit-commentary', dataset: { commentaryId: commentary.id } }),
          iconButton('trash-2', '删除这条注', {
            action: 'delete-commentary',
            dataset: { commentaryId: commentary.id },
            cls: 'is-danger',
          }),
        ),
      );
      const body = h('div', { cls: 'yd-commentary-text' });
      appendStyledText(body, commentary.content, commentary.marks, terms);
      section.appendChild(h('div', { cls: 'yd-commentary', dataset: { commentaryId: commentary.id } }, head, body));
    }
    return section;
  }

  buildNoteSection(notes, terms) {
    const section = h('section', { cls: 'yd-annotations yd-own-notes', attrs: { 'aria-label': '按' } });
    section.appendChild(
      h(
        'div',
        { cls: 'yd-section-head' },
        h('span', { cls: 'yd-section-label is-yan', text: '按' }),
        h('span', { cls: 'yd-section-count', text: `${notes.length} 条` }),
      ),
    );
    for (const note of notes) {
      if (this.isEditingItem('note', note.id)) {
        section.appendChild(
          h(
            'div',
            { cls: 'yd-note is-editing', dataset: { noteId: note.id } },
            this.buildNoteEditor(note),
          ),
        );
        continue;
      }
      const dateValue = h('span', { cls: 'yd-note-date' });
      appendHighlighted(dateValue, note.date, terms);
      const meta = h(
        'div',
        { cls: 'yd-note-meta' },
        h('span', { cls: 'yd-note-chip' }, h('span', { cls: 'yd-chip-label', text: '日期' }), dateValue),
      );
      if (note.theme) {
        const themeValue = h('span', { cls: 'yd-note-theme' });
        appendHighlighted(themeValue, note.theme, terms);
        meta.appendChild(
          h('span', { cls: 'yd-note-chip is-theme' }, h('span', { cls: 'yd-chip-label', text: '主题' }), themeValue),
        );
      } else {
        meta.appendChild(
          h('span', { cls: 'yd-note-chip is-theme' }, h('span', { cls: 'yd-chip-label', text: '主题' }), h('span', { cls: 'yd-missing', text: '未填' })),
        );
      }
      const head = h(
        'div',
        { cls: 'yd-note-head' },
        meta,
        h(
          'div',
          { cls: 'yd-item-actions' },
          iconButton('copy', '复制这条按（含日期、主题与按文）', { action: 'copy-note', dataset: { noteId: note.id } }),
          iconButton('pencil', '编辑这条按', { action: 'edit-note', dataset: { noteId: note.id } }),
          iconButton('trash-2', '删除这条按', {
            action: 'delete-note',
            dataset: { noteId: note.id },
            cls: 'is-danger',
          }),
        ),
      );
      const body = h('div', { cls: 'yd-note-text' });
      appendStyledText(body, note.content, note.marks, terms);
      section.appendChild(h('div', { cls: 'yd-note', dataset: { noteId: note.id } }, head, body));
    }
    return section;
  }

  /* ---------------------------- 原地编辑 ---------------------------- */

  isEditingItem(kind, itemId) {
    return Boolean(this.editing && this.editing.kind === kind && this.editing.itemId === itemId);
  }

  bindDraftField(control, key) {
    control.addEventListener('input', () => {
      if (!this.editing) return;
      this.editing.draft[key] = control.value;
      this.setEditingError('');
    });
    return control;
  }

  updateDraft(patch) {
    if (!this.editing) return;
    Object.assign(this.editing.draft, patch);
    if (this.editing.error) this.setEditingError('');
  }

  destroySourceSuggest() {
    if (this.sourceSuggest) {
      this.sourceSuggest.destroy();
      this.sourceSuggest = null;
    }
  }

  destroyThemeSuggest() {
    if (this.themeSuggest) {
      this.themeSuggest.destroy();
      this.themeSuggest = null;
    }
  }

  destroyFilterPickers() {
    for (const picker of this.filterPickers.splice(0)) {
      try {
        picker?.destroy?.();
      } catch {
        // 清理单个筛选器下拉失败不影响重绘
      }
    }
  }

  buildEditorActions() {
    const cancel = h('button', {
      cls: 'yd-btn yd-inline-btn is-secondary',
      text: '取消',
      attrs: { type: 'button', 'data-action': 'cancel-edit', title: '放弃修改（Esc）' },
    });
    const save = h('button', {
      cls: 'yd-btn yd-inline-btn is-primary',
      text: '保存修改',
      attrs: { type: 'button', 'data-action': 'save-edit', 'data-role': 'save-edit', title: '保存修改（Ctrl+Enter）' },
    });
    cancel.addEventListener('click', () => this.cancelEdit());
    save.addEventListener('click', () => { void this.saveEdit(); });
    return h('div', { cls: 'yd-editor-actions' }, cancel, save);
  }

  wrapInlineEditor({ kind, id, extraCls = [], kicker, topNote = '', fields = [] }) {
    const editing = this.editing;
    const errorEl = h('div', {
      cls: ['yd-form-error', 'yd-inline-error', editing?.error && 'is-visible'],
      text: editing?.error || '',
      attrs: { role: 'alert', 'data-role': 'edit-error' },
    });
    const el = h(
      'div',
      { cls: ['yd-inline-editor', ...extraCls], dataset: { editor: kind, itemId: id } },
      h(
        'div',
        { cls: 'yd-editor-top' },
        h('span', { cls: 'yd-editor-kicker', text: kicker }),
        topNote ? h('span', { cls: 'yd-editor-topnote', text: topNote }) : null,
      ),
      ...fields,
      errorEl,
      this.buildEditorActions(),
    );
    el.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.cancelEdit();
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void this.saveEdit();
      }
    });
    return el;
  }

  buildReadingEditor(passage, reading) {
    const draft = this.editing.draft;
    const nameInput = this.bindDraftField(
      inlineInput('版本名称', draft.editionName, { placeholder: '如：王弼本、帛书本' }),
      'editionName',
    );
    const citationInput = this.bindDraftField(
      inlineInput('版本出处', draft.editionCitation, { placeholder: '如：中华书局，2011（可留空）' }),
      'editionCitation',
    );
    const rich = createRichEditor({
      text: draft.text,
      marks: draft.marks,
      variant: 'original',
      ariaLabel: '原典原文',
      placeholder: '输入这一版本的原典原文…',
      onChange: ({ text, marks }) => this.updateDraft({ text, marks }),
    });
    return this.wrapInlineEditor({
      kind: 'reading',
      id: reading.id,
      extraCls: ['is-reading'],
      kicker: '编辑原典',
      topNote: `版本属于《${passage.work}》：名称与出处的改动会同步到使用该版本的所有句子`,
      fields: [
        h(
          'div',
          { cls: 'yd-editor-grid is-two' },
          editorField('版本名称', nameInput, { required: true }),
          editorField('版本出处', citationInput),
        ),
        richEditorField('原文', rich.el),
      ],
    });
  }

  buildCommentaryEditor(commentary) {
    const draft = this.editing.draft;
    const authorInput = this.bindDraftField(inlineInput('注者人名', draft.author, { placeholder: '如：王弼、朱熹' }), 'author');
    const bookInput = this.bindDraftField(inlineInput('书名', draft.book, { placeholder: '如：老子道德经注' }), 'book');
    const bookAuthorInput = this.bindDraftField(inlineInput('作者', draft.bookAuthor, { placeholder: '如：老子、庄子' }), 'bookAuthor');
    const editorInput = this.bindDraftField(inlineInput('编者', draft.editor, { placeholder: '如：楼宇烈、陈鼓应' }), 'editor');
    const publisherInput = this.bindDraftField(inlineInput('出版社', draft.publisher, { placeholder: '如：中华书局' }), 'publisher');
    const yearInput = this.bindDraftField(inlineInput('出版时间（年）', draft.year, { placeholder: '如：2011' }), 'year');
    const pageInput = this.bindDraftField(inlineInput('页码', draft.page, { placeholder: '如：12 或 12–13' }), 'page');
    this.destroySourceSuggest();
    this.sourceSuggest = attachSourceSuggestions({
      inputs: {
        author: authorInput,
        book: bookInput,
        bookAuthor: bookAuthorInput,
        editor: editorInput,
        publisher: publisherInput,
        year: yearInput,
      },
      getCommentaries: () => this.data.commentaries,
    });
    const rich = createRichEditor({
      text: draft.text,
      marks: draft.marks,
      variant: 'commentary',
      ariaLabel: '注文',
      placeholder: '录入注文原文…',
      onChange: ({ text, marks }) => this.updateDraft({ text, marks }),
    });
    return this.wrapInlineEditor({
      kind: 'commentary',
      id: commentary.id,
      extraCls: ['is-commentary'],
      kicker: '编辑注',
      fields: [
        h(
          'div',
          { cls: 'yd-editor-grid is-three' },
          editorField('注者（人名）', authorInput, { required: true }),
          editorField('书名', bookInput),
          editorField('出版社', publisherInput),
        ),
        h(
          'div',
          { cls: 'yd-editor-grid is-two' },
          editorField('作者', bookAuthorInput),
          editorField('编者', editorInput),
        ),
        h(
          'div',
          { cls: 'yd-editor-grid is-two' },
          editorField('出版时间（年）', yearInput),
          editorField('页码', pageInput),
        ),
        richEditorField('注文', rich.el),
      ],
    });
  }

  buildNoteEditor(note) {
    const draft = this.editing.draft;
    const dateInput = this.bindDraftField(inlineInput('日期', draft.date, { type: 'date' }), 'date');
    const themeInput = this.bindDraftField(
      inlineInput('项目主题', draft.theme, { placeholder: '如：性自命出、心性论' }),
      'theme',
    );
    this.destroyThemeSuggest();
    this.themeSuggest = attachValueSuggestions({
      input: themeInput,
      getItems: () => getThemes(this.data).map((theme) => ({ value: theme, meta: '已有主题' })),
      ariaLabel: '已有主题',
    });
    const rich = createRichEditor({
      text: draft.text,
      marks: draft.marks,
      variant: 'note',
      ariaLabel: '按文',
      placeholder: '写下自己的理解、疑问、联想或待查线索…',
      onChange: ({ text, marks }) => this.updateDraft({ text, marks }),
    });
    return this.wrapInlineEditor({
      kind: 'note',
      id: note.id,
      extraCls: ['is-note'],
      kicker: '编辑按',
      fields: [
        richEditorField('按文', rich.el),
        h(
          'div',
          { cls: 'yd-editor-grid is-two' },
          editorField('日期', dateInput, { required: true }),
          editorField('项目主题', themeInput),
        ),
      ],
    });
  }

  startEdit(kind, passageId, itemId) {
    const data = this.data;
    if (this.editing) {
      if (this.editing.kind === kind && this.editing.itemId === itemId) {
        this.focusActiveEditor();
        return;
      }
      if (this.isEditDirty()) {
        new Notice('请先保存或取消当前正在编辑的内容');
        this.focusActiveEditor();
        return;
      }
      this.editing = null;
    }

    let draft;
    let resolvedPassageId = passageId;
    if (kind === 'reading') {
      const passage = getPassage(data, passageId);
      const reading = passage?.readings.find((item) => item.id === itemId);
      if (!passage || !reading) return;
      const edition = getEdition(data, reading.editionId);
      draft = {
        ...editorStateFrom(reading.text, reading.marks),
        editionName: edition?.name || '',
        editionCitation: edition?.citation || '',
      };
    } else if (kind === 'commentary') {
      const commentary = data.commentaries.find((item) => item.id === itemId);
      if (!commentary) return;
      resolvedPassageId = commentary.passageId;
      draft = {
        ...editorStateFrom(commentary.content, commentary.marks),
        author: commentary.author || '',
        book: commentary.book || '',
        bookAuthor: commentary.bookAuthor || '',
        editor: commentary.editor || '',
        publisher: commentary.publisher || '',
        year: commentary.year || '',
        page: commentary.page || '',
      };
    } else if (kind === 'note') {
      const note = data.notes.find((item) => item.id === itemId);
      if (!note) return;
      resolvedPassageId = note.passageId;
      draft = {
        ...editorStateFrom(note.content, note.marks),
        date: note.date || '',
        theme: note.theme || '',
      };
    } else {
      return;
    }

    this.editing = {
      kind,
      passageId: resolvedPassageId,
      itemId,
      draft,
      original: JSON.stringify(draft),
      error: '',
      submitting: false,
    };
    this.refreshResults();
    this.focusActiveEditor();
  }

  isEditDirty() {
    if (!this.editing) return false;
    return JSON.stringify(this.editing.draft) !== this.editing.original;
  }

  focusActiveEditor() {
    if (!this.editing || !this.resultsEl) return;
    const wrapper = this.resultsEl.querySelector('.yd-inline-editor');
    if (!wrapper) return;
    const input = wrapper.querySelector('.yd-rich-input');
    if (input) {
      try {
        input.focus({ preventScroll: true });
      } catch {
        input.focus();
      }
      const end = input.value.length;
      try {
        input.setSelectionRange(end, end);
      } catch {
        // 某些环境不支持在失焦时设选区，忽略即可
      }
    }
    if (typeof wrapper.scrollIntoView === 'function') wrapper.scrollIntoView({ block: 'nearest' });
    this.keepEditorBelowStickyBar(wrapper);
  }

  /** 搜索与筛选栏是吸顶的：编辑器滚到可见位置后，若顶部被吸顶栏盖住，就再往下让出这段高度。 */
  keepEditorBelowStickyBar(wrapper) {
    const topBar = this.topEl;
    if (!wrapper || !topBar) return;
    const overlap = topBar.getBoundingClientRect().bottom + 10 - wrapper.getBoundingClientRect().top;
    if (overlap <= 0) return;
    let scroller = wrapper.parentElement;
    while (scroller && scroller !== document.body) {
      const style = window.getComputedStyle(scroller);
      if (/(auto|scroll)/.test(style.overflowY) && scroller.scrollHeight > scroller.clientHeight + 1) break;
      scroller = scroller.parentElement;
    }
    if (scroller && scroller !== document.body) {
      // 向下滚会让内容往上跑，所以要让被吸顶栏盖住的编辑器重新露出来，需要往回（向上）滚。
      scroller.scrollTop = Math.max(0, scroller.scrollTop - overlap);
    } else if (typeof window.scrollBy === 'function') {
      window.scrollBy(0, -overlap);
    }
  }

  setEditingError(message) {
    if (this.editing) this.editing.error = message || '';
    const el = this.resultsEl?.querySelector('.yd-inline-editor .yd-inline-error');
    if (el) {
      el.textContent = message || '';
      el.classList.toggle('is-visible', Boolean(message));
    }
  }

  setEditorBusy(busy) {
    const wrapper = this.resultsEl?.querySelector('.yd-inline-editor');
    if (!wrapper) return;
    wrapper.classList.toggle('is-submitting', Boolean(busy));
    wrapper.querySelectorAll('input, textarea, button').forEach((el) => {
      el.disabled = Boolean(busy);
    });
  }

  cancelEdit() {
    if (!this.editing || this.editing.submitting) return;
    this.editing = null;
    this.refreshResults();
  }

  async saveEdit() {
    const editing = this.editing;
    if (!editing || editing.submitting) return;
    const { draft } = editing;
    editing.submitting = true;
    this.setEditorBusy(true);

    let mutator;
    let payload;
    let successMessage;
    if (editing.kind === 'reading') {
      mutator = (data) => updateReading(data, {
        passageId: editing.passageId,
        readingId: editing.itemId,
        text: draft.text,
        marks: draft.marks,
        editionName: draft.editionName,
        editionCitation: draft.editionCitation,
      });
      payload = { type: 'reading', passageId: editing.passageId };
      successMessage = '原文与版本信息已更新';
    } else if (editing.kind === 'commentary') {
      mutator = (data) => updateCommentary(data, {
        id: editing.itemId,
        author: draft.author,
        book: draft.book,
        bookAuthor: draft.bookAuthor,
        editor: draft.editor,
        publisher: draft.publisher,
        year: draft.year,
        page: draft.page,
        content: draft.text,
        marks: draft.marks,
      });
      payload = { type: 'commentary', passageId: editing.passageId, commentaryId: editing.itemId };
      successMessage = '注已更新';
    } else if (editing.kind === 'note') {
      mutator = (data) => updateNote(data, {
        id: editing.itemId,
        content: draft.text,
        marks: draft.marks,
        date: draft.date,
        theme: draft.theme,
      });
      payload = { type: 'note', passageId: editing.passageId, noteId: editing.itemId, theme: trimStr(draft.theme) };
      successMessage = '按已更新';
    } else {
      editing.submitting = false;
      this.setEditorBusy(false);
      return;
    }

    // 先退出编辑态，保存成功后 commit 里的 refreshViews 才会按展示态重绘。
    this.editing = null;
    try {
      await this.plugin.commit(mutator);
      new Notice(successMessage);
      this.afterSaved(payload);
    } catch (error) {
      // 保存失败：恢复编辑态，保留未保存的输入，在编辑区里显示原因。
      this.editing = editing;
      editing.submitting = false;
      this.refreshResults();
      this.setEditingError(error?.message || String(error));
      this.focusActiveEditor();
    }
  }

  renderEmptyOnboarding() {
    const actions = h(
      'div',
      { cls: 'yd-empty-actions' },
      actionButton({ iconName: 'upload', label: '批量导入原典', action: 'open-import', cls: 'yd-btn-primary' }),
      actionButton({ iconName: 'plus', label: '添加第一句', action: 'open-add-passage', cls: 'yd-btn-secondary' }),
    );
    this.resultsEl.appendChild(
      h(
        'div',
        { cls: 'yd-empty' },
        icon('library-big', 'yd-empty-icon'),
        h('h2', { cls: 'yd-empty-title', text: '从第一条原典开始' }),
        h('p', {
          cls: 'yd-empty-text',
          text: '添加一句原典，或把一篇原文整篇粘贴进来。工作台会自动编句号，之后可以逐句补充不同版本、他人的注，以及自己的按。',
        }),
        actions,
      ),
    );
  }

  renderEmptyResults(result) {
    const query = this.state.query.trim();
    let title = '没有符合条件的句目';
    let message = '当前筛选条件下没有内容，可以放宽原典、篇目、版本或主题条件。';
    if (result.hasQuery) {
      title = `没有找到“${query}”`;
      if (this.state.scope !== 'all') {
        message = `在检索范围「${SCOPE_LABELS[this.state.scope]}」内没有命中。`;
        const alternatives = SCOPES.filter((scope) => scope !== this.state.scope && result.scopeCounts[scope] > 0);
        if (alternatives.length > 0) {
          message += `其他范围仍有命中（按句计）：${alternatives.map((scope) => `${SCOPE_LABELS[scope]} ${result.scopeCounts[scope]} 句`).join('、')}。可以切换上方检索范围。`;
        } else {
          message += '其他范围也没有命中，可以换一个关键词。';
        }
      } else {
        message = '原典、注、按里都没有命中。可以换一个关键词或减少关键词，也可以清除筛选查看全部。';
      }
    }
    this.resultsEl.appendChild(
      h(
        'div',
        { cls: 'yd-empty' },
        icon('search', 'yd-empty-icon'),
        h('h2', { cls: 'yd-empty-title', text: title }),
        h('p', { cls: 'yd-empty-text', text: message }),
        h(
          'div',
          { cls: 'yd-empty-actions' },
          actionButton({ iconName: 'rotate-ccw', label: '清除检索与筛选', action: 'clear-filters', cls: 'yd-btn-secondary' }),
        ),
      ),
    );
  }

  /* ---------------------------- 定位与外部保存后的处理 ---------------------------- */

  resetToWork(work) {
    this.state = { ...defaultState(), work: work || 'all' };
    if (this.searchInput) this.searchInput.value = '';
    this.renderAll();
  }

  scheduleFocus(passageId) {
    if (!passageId) return;
    window.setTimeout(() => this.focusPassage(passageId), 80);
  }

  focusPassage(passageId) {
    if (!this.root || !passageId) return;
    const cards = [...this.resultsEl.querySelectorAll('[data-passage-id]')];
    const card = cards.find((el) => el.dataset.passageId === passageId);
    if (!card) return;
    card.classList.add('is-just-added');
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    window.setTimeout(() => card.classList.remove('is-just-added'), 2200);
  }

  afterSaved(payload) {
    if (!payload) return;
    if (payload.type === 'database') {
      this.resetToWork('all');
      this.scheduleFocus(payload.summary?.firstAddedPassageId);
      return;
    }
    if (payload.type === 'passage' || payload.type === 'import') {
      this.resetToWork(payload.work);
      this.scheduleFocus(payload.passageId || payload.firstPassageId);
      return;
    }
    let changed = false;
    if (payload.type === 'reading' && this.state.edition !== 'all') {
      this.state.edition = 'all';
      changed = true;
    }
    if (payload.type === 'note' && this.state.theme !== 'all' && payload.theme !== this.state.theme) {
      this.state.theme = 'all';
      changed = true;
    }
    if (payload.type === 'meta' && this.state.chapter !== 'all') {
      this.state.chapter = 'all';
      changed = true;
    }
    if (changed) this.renderAll();
    this.scheduleFocus(payload.passageId);
  }

  /* ---------------------------- 弹窗入口 ---------------------------- */

  defaultThemeHint() {
    // 只有用户当前正按某个主题筛选时才沿用该主题；不把全库唯一的主题擅自套到新按上，
    // 否则在《道德经》下写按可能被误标成《性自命出》的主题。
    return this.state.theme !== 'all' ? this.state.theme : '';
  }

  openAddPassage() {
    new AddPassageModal(this.app, this.plugin, {
      initialWork: this.state.work !== 'all' ? this.state.work : '',
      initialChapter: this.state.chapter !== 'all' ? this.state.chapter : '',
      initialEditionId: this.state.edition !== 'all' ? this.state.edition : '',
      onSaved: (payload) => this.afterSaved(payload),
    }).open();
  }

  openImport() {
    new BatchImportModal(this.app, this.plugin, {
      initialWork: this.state.work !== 'all' ? this.state.work : '',
      initialChapter: this.state.chapter !== 'all' ? this.state.chapter : '',
      initialEditionId: this.state.edition !== 'all' ? this.state.edition : '',
      onSaved: (payload) => this.afterSaved(payload),
    }).open();
  }

  openExportDatabase() {
    if (this.data.passages.length === 0) {
      new Notice('当前工作台还没有可导出的内容');
      return;
    }
    new ExportDatabaseModal(this.app, this.plugin, {
      initialWork: this.state.work !== 'all' ? this.state.work : '',
      initialChapter: this.state.chapter !== 'all' ? this.state.chapter : '',
    }).open();
  }

  openImportDatabase() {
    new ImportDatabaseModal(this.app, this.plugin, {
      onSaved: (payload) => this.afterSaved(payload),
    }).open();
  }

  openAddCommentary(passageId = '') {
    if (this.data.passages.length === 0) {
      new Notice('还没有原典，请先添加原句或批量导入');
      return;
    }
    new AddCommentaryModal(this.app, this.plugin, {
      passageId: passageId || '',
      workHint: this.state.work,
      onSaved: (payload) => this.afterSaved(payload),
    }).open();
  }

  openAddNote(passageId = '') {
    if (this.data.passages.length === 0) {
      new Notice('还没有原典，请先添加原句或批量导入');
      return;
    }
    new AddNoteModal(this.app, this.plugin, {
      passageId: passageId || '',
      workHint: this.state.work,
      themeHint: this.defaultThemeHint(),
      onSaved: (payload) => this.afterSaved(payload),
    }).open();
  }

  openAddReading(passageId) {
    if (!getPassage(this.data, passageId)) return;
    new AddReadingModal(this.app, this.plugin, {
      passageId,
      onSaved: (payload) => this.afterSaved(payload),
    }).open();
  }

  openEditPassageMeta(passageId) {
    new EditPassageMetaModal(this.app, this.plugin, {
      passageId,
      onSaved: (payload) => this.afterSaved(payload),
    }).open();
  }

  /* ---------------------------- 删除确认 ---------------------------- */

  async confirmDeleteReading(passageId, readingId) {
    const passage = getPassage(this.data, passageId);
    const reading = passage?.readings.find((item) => item.id === readingId);
    if (!passage || !reading) return;
    if (passage.readings.length <= 1) {
      new Notice('每一句至少保留一个原典版本；如需整体移除，请点句卡右上角的“删除整句”');
      return;
    }
    const edition = getEdition(this.data, reading.editionId);
    const ok = await confirmAction(this.app, {
      title: '删除这一版本的原文？',
      message: `将删除《${passage.work}》· ${passage.chapter} · 第 ${passage.sentenceNo} 句的“${edition?.name || '未知版本'}”原文。该句的其他版本、注、按不受影响。`,
      detail: excerpt(reading.text, 80),
      confirmLabel: '删除版本',
    });
    if (!ok) return;
    try {
      await this.plugin.commit((data) => deleteReading(data, { passageId, readingId }));
      new Notice('已删除该版本原文');
    } catch (error) {
      new Notice(error?.message || String(error));
    }
  }

  async confirmDeletePassage(passageId) {
    const passage = getPassage(this.data, passageId);
    if (!passage) return;
    const commentaryCount = this.data.commentaries.filter((item) => item.passageId === passageId).length;
    const noteCount = this.data.notes.filter((item) => item.passageId === passageId).length;
    const related = [];
    if (commentaryCount) related.push(`${commentaryCount} 条注`);
    if (noteCount) related.push(`${noteCount} 条按`);
    const ok = await confirmAction(this.app, {
      title: '删除整句？',
      message: `将删除《${passage.work}》· ${passage.chapter} · 第 ${passage.sentenceNo} 句的全部 ${passage.readings.length} 个版本${related.length ? `，以及其下 ${related.join('、')}` : ''}。`,
      detail: excerpt(passage.readings[0]?.text || '', 80),
      confirmLabel: '删除整句',
    });
    if (!ok) return;
    try {
      const result = await this.plugin.commit((data) => deletePassage(data, { passageId }));
      new Notice(`已删除第 ${result.removed.sentenceNo} 句${related.length ? `及 ${related.join('、')}` : ''}`);
    } catch (error) {
      new Notice(error?.message || String(error));
    }
  }

  async confirmDeleteCommentary(commentaryId) {
    const commentary = this.data.commentaries.find((item) => item.id === commentaryId);
    if (!commentary) return;
    const ok = await confirmAction(this.app, {
      title: '删除这条注？',
      message: `将删除 ${commentary.author} 的注及出处信息（书名、作者、编者、出版社、出版时间、页码）。`,
      detail: excerpt(commentary.content, 90),
      confirmLabel: '删除注',
    });
    if (!ok) return;
    try {
      await this.plugin.commit((data) => deleteCommentary(data, { id: commentaryId }));
      new Notice('已删除该条注');
    } catch (error) {
      new Notice(error?.message || String(error));
    }
  }

  async confirmDeleteNote(noteId) {
    const note = this.data.notes.find((item) => item.id === noteId);
    if (!note) return;
    const ok = await confirmAction(this.app, {
      title: '删除这条按？',
      message: `将删除 ${note.date}${note.theme ? ` · ${note.theme}` : ''} 的这条按。`,
      detail: excerpt(note.content, 90),
      confirmLabel: '删除按',
    });
    if (!ok) return;
    try {
      await this.plugin.commit((data) => deleteNote(data, { id: noteId }));
      new Notice('已删除该条按');
    } catch (error) {
      new Notice(error?.message || String(error));
    }
  }

  /* ---------------------------- 复制 ---------------------------- */

  async copyWithFeedback(getText, successMessage) {
    try {
      const text = getText();
      if (!text) throw new Error('没有可复制的内容');
      const copied = await copyTextToClipboard(text);
      if (!copied) throw new Error('无法写入剪贴板，请检查系统剪贴板权限');
      new Notice(successMessage);
    } catch (error) {
      new Notice(`复制失败：${error?.message || String(error)}`);
    }
  }

  async copyPassage(passageId) {
    await this.copyWithFeedback(() => {
      const card = this.lastResult?.cards?.find((item) => item.passage.id === passageId);
      if (!card) throw new Error('找不到要复制的句块');
      return formatCardCopy(card);
    }, '已复制整个句块');
  }

  async copyReading(passageId, readingId) {
    await this.copyWithFeedback(() => {
      const passage = getPassage(this.data, passageId);
      const reading = passage?.readings.find((item) => item.id === readingId);
      if (!reading) throw new Error('找不到要复制的原文');
      return formatReadingCopy({ ...reading, edition: getEdition(this.data, reading.editionId) });
    }, '已复制原典（含版本与出处）');
  }

  async copyCommentary(commentaryId) {
    await this.copyWithFeedback(() => {
      const commentary = this.data.commentaries.find((item) => item.id === commentaryId);
      if (!commentary) throw new Error('找不到要复制的注');
      return formatCommentaryCopy(commentary);
    }, '已复制注（含出处）');
  }

  async copyNote(noteId) {
    await this.copyWithFeedback(() => {
      const note = this.data.notes.find((item) => item.id === noteId);
      if (!note) throw new Error('找不到要复制的按');
      return formatNoteCopy(note);
    }, '已复制按（含日期与主题）');
  }

  /* ---------------------------- 事件分发 ---------------------------- */

  handleClick(event) {
    const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!target || !this.root || !this.root.contains(target)) return;
    if (target.disabled) return;
    const { action, ...dataset } = target.dataset;
    switch (action) {
      case 'open-add-passage':
        this.openAddPassage();
        break;
      case 'open-import':
        this.openImport();
        break;
      case 'open-add-commentary':
        this.openAddCommentary();
        break;
      case 'open-add-note':
        this.openAddNote();
        break;
      case 'open-export-db':
        this.openExportDatabase();
        break;
      case 'open-import-db':
        this.openImportDatabase();
        break;
      case 'set-scope':
        this.setScope(dataset.scope);
        break;
      case 'clear-query':
        this.clearQuery();
        break;
      case 'clear-filters':
        this.clearAll();
        break;
      case 'add-reading':
        this.openAddReading(dataset.passageId);
        break;
      case 'edit-reading':
        this.startEdit('reading', dataset.passageId, dataset.readingId);
        break;
      case 'delete-reading':
        this.confirmDeleteReading(dataset.passageId, dataset.readingId);
        break;
      case 'edit-passage-meta':
        this.openEditPassageMeta(dataset.passageId);
        break;
      case 'delete-passage':
        this.confirmDeletePassage(dataset.passageId);
        break;
      case 'add-commentary':
        this.openAddCommentary(dataset.passageId);
        break;
      case 'edit-commentary':
        {
          const commentary = this.data.commentaries.find((item) => item.id === dataset.commentaryId);
          if (commentary) this.startEdit('commentary', commentary.passageId, commentary.id);
        }
        break;
      case 'delete-commentary':
        this.confirmDeleteCommentary(dataset.commentaryId);
        break;
      case 'add-note':
        this.openAddNote(dataset.passageId);
        break;
      case 'edit-note':
        {
          const note = this.data.notes.find((item) => item.id === dataset.noteId);
          if (note) this.startEdit('note', note.passageId, note.id);
        }
        break;
      case 'delete-note':
        this.confirmDeleteNote(dataset.noteId);
        break;
      case 'copy-passage':
        void this.copyPassage(dataset.passageId);
        break;
      case 'copy-reading':
        void this.copyReading(dataset.passageId, dataset.readingId);
        break;
      case 'copy-commentary':
        void this.copyCommentary(dataset.commentaryId);
        break;
      case 'copy-note':
        void this.copyNote(dataset.noteId);
        break;
      default:
        break;
    }
  }
}
