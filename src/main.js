import { Plugin } from 'obsidian';
import {
  VIEW_TYPE,
  createEmptyData,
  normalizeData,
} from './model.js';
import { WorkbenchView } from './view.js';
import { EXPORT_FOLDER, exportFileBaseName } from './database.js';

export default class YuandianWorkbenchPlugin extends Plugin {
  async onload() {
    const raw = await this.loadData();
    this.data = normalizeData(raw || createEmptyData());
    if (!raw) await this.saveData(this.data);

    this.registerView(VIEW_TYPE, (leaf) => new WorkbenchView(leaf, this));

    this.addRibbonIcon('library-big', '打开原典注疏工作台', () => {
      this.activateView();
    });

    this.addCommand({
      id: 'open-workbench',
      name: '打开原典注疏工作台',
      callback: () => this.activateView(),
    });
    this.addCommand({
      id: 'add-passage',
      name: '添加原典句',
      callback: () => this.runAction((view) => view.openAddPassage()),
    });
    this.addCommand({
      id: 'batch-import',
      name: '批量导入原典',
      callback: () => this.runAction((view) => view.openImport()),
    });
    this.addCommand({
      id: 'add-commentary',
      name: '添加注',
      callback: () => this.runAction((view) => view.openAddCommentary()),
    });
    this.addCommand({
      id: 'add-note',
      name: '添加自己的按',
      callback: () => this.runAction((view) => view.openAddNote()),
    });
    this.addCommand({
      id: 'export-database',
      name: '导出数据库',
      callback: () => this.runAction((view) => view.openExportDatabase()),
    });
    this.addCommand({
      id: 'import-database',
      name: '导入数据库',
      callback: () => this.runAction((view) => view.openImportDatabase()),
    });

    this.app.workspace.onLayoutReady(async () => {
      const existing = this.getView();
      if (existing) {
        existing.syncAndRender();
        return;
      }
      // 首次启用时自动打开一次；以后由工作区记住的标签页恢复，用户关掉后不再强行弹出。
      if (this.data.settings.autoOpen !== false) {
        this.data.settings.autoOpen = false;
        try {
          await this.saveData(this.data);
        } catch (error) {
          console.error('[原典注疏] 保存 autoOpen 设置失败', error);
        }
        await this.activateView();
      }
    });
  }

  onunload() {
    // 不主动 detach 视图：重载插件时尽量保留已打开的工作台标签页与滚动位置。
  }

  getView() {
    const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) return null;
    const view = leaf.view;
    return view && typeof view.syncAndRender === 'function' ? view : null;
  }

  async activateView() {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = this.app.workspace.getLeaf('tab');
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    await this.app.workspace.revealLeaf(leaf);
    const view = leaf.view;
    if (view && typeof view.syncAndRender === 'function') view.syncAndRender();
    return leaf;
  }

  async runAction(fn) {
    let view = this.getView();
    if (!view) {
      await this.activateView();
      view = this.getView();
    }
    if (view) await fn(view);
  }

  /**
   * 把导出文件写进当前仓库的“原典注疏导出”目录，返回创建的 TFile。
   * 用 vault.create 而不是 adapter.write，Obsidian 文件列表和链接索引会立即看到新文件。
   */
  async writeDatabaseExport(payload, now = new Date()) {
    const vault = this.app.vault;
    const existingFolder = vault.getAbstractFileByPath(EXPORT_FOLDER);
    if (!existingFolder) {
      try {
        await vault.createFolder(EXPORT_FOLDER);
      } catch (error) {
        if (!vault.getAbstractFileByPath(EXPORT_FOLDER)) throw error;
      }
    }
    const base = exportFileBaseName(payload, now);
    let filePath = `${EXPORT_FOLDER}/${base}.json`;
    let suffix = 2;
    while (await vault.adapter.exists(filePath)) {
      filePath = `${EXPORT_FOLDER}/${base}-${suffix}.json`;
      suffix += 1;
    }
    return await vault.create(filePath, `${JSON.stringify(payload, null, 2)}\n`);
  }

  /**
   * 所有写操作都经这里：先快照，再改内存，再保存到 data.json；失败时回滚内存并通知所有打开的视图。
   * 弹窗的 trySubmit 会接住抛出的错误，显示在表单内。
   */
  async commit(mutator) {
    const snapshot = JSON.parse(JSON.stringify(this.data));
    try {
      const result = mutator(this.data);
      await this.saveData(this.data);
      this.refreshViews();
      return result;
    } catch (error) {
      this.data = normalizeData(snapshot);
      this.refreshViews();
      throw error;
    }
  }

  refreshViews() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      const view = leaf.view;
      if (view && typeof view.syncAndRender === 'function') view.syncAndRender();
    }
  }
}
