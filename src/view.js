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
  searchPassages,
} from './model.js';
import {
  AddCommentaryModal,
  AddNoteModal,
  AddPassageModal,
  AddReadingModal,
  BatchImportModal,
  EditCommentaryModal,
  EditNoteModal,
  EditPassageMetaModal,
  EditReadingModal,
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
  clear,
  copyTextToClipboard,
  excerpt,
  h,
  icon,
  iconButton,
} from './ui.js';

const SCOPE_TITLES = {
  all: '检索全部：原典 + 注（含出处：人名、书名、出版社、出版时间、页码）+ 按（含日期、主题）；结果保留整张句卡',
  original: '只检索原典原文；结果中收起注与按',
  commentary: '只检索注文与出处（人名、书名、出版社、出版时间、页码）；结果只列命中的注',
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
    this.filtersEl.addEventListener('change', (event) => {
      const target = event.target instanceof Element ? event.target.closest('select[data-filter]') : null;
      if (!target) return;
      this.onFilterChange(target.dataset.filter, target.value);
    });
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
    const select = h('select', {
      cls: 'yd-filter-select',
      attrs: {
        'aria-label': label,
        'data-filter': name,
        disabled: disabled || undefined,
      },
    });
    for (const option of options) {
      select.appendChild(h('option', {
        text: option.label,
        attrs: { value: option.value, disabled: option.disabled || undefined },
      }));
    }
    select.value = value;
    return h('label', { cls: ['yd-filter', disabled && 'is-disabled'] }, h('span', { cls: 'yd-filter-label', text: label }), select);
  }

  renderFilters() {
    if (!this.filtersEl) return;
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
        title: '为这一句添加注（人名、书名、出版社、出版时间、页码）',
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
      ctx.appendChild(h('p', { cls: 'yd-context-text', text: contextReading.text }));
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
    appendHighlighted(textEl, reading.text, terms);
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
      appendHighlighted(body, commentary.content, terms);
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
      appendHighlighted(body, note.content, terms);
      section.appendChild(h('div', { cls: 'yd-note', dataset: { noteId: note.id } }, head, body));
    }
    return section;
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

  openEditReading(passageId, readingId) {
    new EditReadingModal(this.app, this.plugin, {
      passageId,
      readingId,
      onSaved: (payload) => this.afterSaved(payload),
    }).open();
  }

  openEditPassageMeta(passageId) {
    new EditPassageMetaModal(this.app, this.plugin, {
      passageId,
      onSaved: (payload) => this.afterSaved(payload),
    }).open();
  }

  openEditCommentary(commentaryId) {
    new EditCommentaryModal(this.app, this.plugin, {
      commentaryId,
      onSaved: (payload) => this.afterSaved(payload),
    }).open();
  }

  openEditNote(noteId) {
    new EditNoteModal(this.app, this.plugin, {
      noteId,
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
      message: `将删除 ${commentary.author} 的注及出处信息（书名、出版社、出版时间、页码）。`,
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
        this.openEditReading(dataset.passageId, dataset.readingId);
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
        this.openEditCommentary(dataset.commentaryId);
        break;
      case 'delete-commentary':
        this.confirmDeleteCommentary(dataset.commentaryId);
        break;
      case 'add-note':
        this.openAddNote(dataset.passageId);
        break;
      case 'edit-note':
        this.openEditNote(dataset.noteId);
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
