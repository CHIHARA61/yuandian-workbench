# Classics Workbench

A local-first Obsidian plugin for reading, annotating, and comparing classical Chinese texts. It organizes originals sentence by sentence: multiple editions of the same sentence sit side by side, sourced commentary stays attached to the line it explains, and your own reading notes can be filtered by project theme.

The plugin interface is currently in Simplified Chinese.

![Exporting a selected part of the database](assets/screenshots/export-database.png)

## Features

- **Sentence-level cards** — every card carries its work, chapter, sentence number, edition and source information.
- **Multiple editions** — store several readings of the same sentence together. Import a whole chapter once, then merge another edition against the same sentence numbers.
- **Batch import with preview** — add sentences by line or split them automatically at sentence-ending punctuation; preview the numbering before writing.
- **Sourced commentary** — attach any number of commentaries by different scholars to the same sentence. Each commentary records the author, book title, publisher, publication year, page and text. Missing source fields are shown as “to be filled” rather than invented.
- **Personal notes** — write your own notes with a date and a project theme, and filter the workbench by theme.
- **One-click copying** — every sentence card, reading, commentary and note has a copy button next to its edit button. Every copy includes the item's heading or attributes together with its text: a reading carries its version and citation, a commentary carries its author, book, publisher, year and page, a note carries its date and theme, and a whole card carries everything in the block. The text of the original, commentary and note itself also supports native drag-selection and copying.
- **Scoped search and filters** — search only the originals, only commentaries (including author, book, publisher, year and page), only personal notes, or everything. Combine with filters for work, chapter, edition and theme.
- **Portable database export and import** — export the whole database, one work, one chapter, or any selected sentences as a JSON file. Original readings are always included; a secondary-content option lets you also include both commentaries and notes, commentaries only, notes only, or neither. Another Classics Workbench can import that file by merging it into the current data or replacing the current database.

![Importing a database export](assets/screenshots/import-database.png)

## Installation

### From the Obsidian Community directory

Once the plugin is listed: open **Settings → Community plugins → Browse**, search for **Classics Workbench**, and install it.

### Manual installation

1. Download `main.js`, `manifest.json` and `styles.css` from the latest GitHub release.
2. Put them in `<your-vault>/.obsidian/plugins/yuandian-workbench/`.
3. Reload Obsidian and enable **Classics Workbench** under **Settings → Community plugins**. If the plugin is not listed, restart Obsidian.

Requires Obsidian 1.16.2 or newer.

## Usage

Open the workbench from the ribbon icon or the command **打开原典注疏工作台** (listed under the plugin name Classics Workbench in the command palette).

- **＋ 原典** adds a sentence manually. The sentence number is prefilled with the next number in the chapter.
- **批量导入** imports a chapter with a live numbering preview. Choose **每行一句** when every line is already a unit, or **自动按句末标点分句** to split at `。！？…`. Choose **合并到已有句** to align a new edition against existing sentences.
- **＋ 版本** on a card adds another edition's reading of that sentence.
- **注** on a card adds a commentary. The source fields are **注者（人名）**, **书名**, **出版社**, **出版时间（年）**, **页码**, followed by **注文**. Only the author and commentary text are required; other fields can be completed later.
- **按** on a card adds a personal note with a date and project theme.
- **Copy buttons** sit just before the pencil button on every card, reading, commentary and note. Copying a single reading, commentary or note puts its section heading (`【原典】`, `【注】` or `【按】`), its attributes and its text on the clipboard; missing attributes are omitted rather than shown as “to be filled”. Copying a card puts the whole visible block on the clipboard as readable text (sentence title, all editions with names and citations, original text, commentaries with author / book / publisher / year / page, and notes with date / theme), numbered within each section. A notice confirms each copy. Content is written only to your local system clipboard when you click a copy button; nothing is sent over the network.
- **Text selection** is enabled throughout the workbench content — drag across an original reading, citation, commentary, source line or note to select it and use the normal copy shortcut; toolbar and action buttons remain unselectable so their labels are not dragged into a selection.
- **导出数据库** opens a scope chooser: whole database, one work, one chapter, or selected sentences. A **次级内容** selector then controls what is exported under the passages: **全部导出** (originals + commentaries + notes), **只导出注** (originals + commentaries), **只导出按** (originals + notes), or **都不导出** (originals/editions only). The preview updates counts, included sections and filename (`-仅注`, `-仅按`, `-仅原典` suffixes for filtered exports) and shows where the file will be saved (`原典注疏导出/` inside the vault).
- **导入数据库** reads a JSON file exported by another Classics Workbench. It previews the incoming scope and the result before writing. **Merge** keeps existing content and fills in missing readings, commentaries and notes; **Replace** clears the current database after an explicit confirmation.

Text is stored as plain text; the interface does not interpret HTML or Markdown inside stored content.

### Database export format

Exports are plain JSON with a format marker and version:

```json
{
  "format": "yuandian-workbench-database",
  "formatVersion": 1,
  "includes": { "commentaries": true, "notes": false },
  "scope": { "type": "chapter", "work": "论语", "chapter": "学而" },
  "data": {
    "editions": [],
    "passages": [],
    "commentaries": [],
    "notes": []
  }
}
```

A selected sentence always includes every stored edition reading. Commentaries and personal notes are included according to the chosen secondary-content option; the `includes` flags record the choice. The import preview reads these flags and shows the incoming counts, so replacing the database with an originals-only export makes clear that existing commentaries and notes will be cleared, while merging never deletes existing annotations. Files exported before `includes` existed are treated as containing both sections; files from version 0.2.0 without `publisher` and `year` remain importable with those fields treated as empty.

## Data and privacy

- **No network access, no telemetry, no accounts.** The plugin is entirely offline.
- All data is stored in the plugin's local `data.json` inside your vault (`.obsidian/plugins/yuandian-workbench/data.json`).
- **Database export** writes JSON files into the vault folder `原典注疏导出/`. Nothing leaves your computer.
- **Database import** reads only the JSON file you explicitly select through the system file picker. That file may be located outside your vault; it is read locally and is never uploaded anywhere.
- The plugin does not modify your Markdown notes or other files in the vault.

## Development

```bash
npm install
npm test
npm run build
```

`npm run build` bundles `src/` into `main.js` and copies `src/styles.css` to the repository root. Source layout:

- `src/model.js` — data model, validation, scoped search
- `src/database.js` — export format, validation, merge/replace import logic
- `src/modals.js`, `src/database-modals.js` — entry and export/import dialogs
- `src/view.js` — workbench view
- `test/` — unit tests for the model and database layer

Releases are built and attached to GitHub releases by `.github/workflows/release.yml`. The tag must exactly match the `version` in `manifest.json`.

## License

[MIT](LICENSE) © 2026 CHIHARA61
