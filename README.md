# Classics Workbench

A local-first Obsidian plugin for reading, annotating, and comparing classical Chinese texts. It organizes originals sentence by sentence: multiple editions of the same sentence sit side by side, sourced commentary stays attached to the line it explains, and your own reading notes can be filtered by project theme.

The plugin interface is currently in Simplified Chinese.

![Exporting a selected part of the database](assets/screenshots/export-database.png)

## Features

- **Sentence-level cards** — every card carries its work, chapter, sentence number, edition and source information.
- **Multiple editions** — store several readings of the same sentence together. Import a whole chapter once, then merge another edition against the same sentence numbers.
- **Batch import with preview** — add sentences by line or split them automatically at sentence-ending punctuation; preview the numbering before writing.
- **Sourced commentary** — attach any number of commentaries by different scholars to the same sentence. Each commentary records the commentator, book title, publisher, publication year, page and text, plus optional **作者** (book author) and **编者** (editor) fields for the work the commentary is taken from. Missing core source fields are shown as “to be filled” rather than invented; empty optional author/editor fields are omitted and never marked as missing.
- **Citation autocomplete** — while adding or editing a commentary, the six source fields — commentator (注者), book (书名), book author (作者), editor (编者), publisher (出版社) and publication year (出版时间) — suggest complete source combinations already present in the vault. A complete combination requires the four core fields (commentator, book, publisher, year); book author and editor are optional extras that travel with a combination when recorded and are filled in together with it when a candidate is picked. Candidates narrow as more fields are filled and are only written into the form when you pick one; nothing is prefilled or saved automatically. Focusing an empty commentator or book field suggests the five most recently used names, deduplicated and newest first; book author, editor, publisher and year are not suggested on an empty focus. Choosing one fills only that field and, when complete source records exist for it, immediately switches the panel to the matching combinations — an author's books and editions, or a book's authors and editions — to choose from next; combinations also show the recorded book author and editor alongside publisher and year. Half-complete older commentaries only offer single-field candidates, a combination whose record has no book author or editor never clears what you already typed in those fields, and several editions of the same book are kept side by side instead of assuming a single one.
- **Unified suggestion popovers when adding originals** — work and chapter fields in the add-original dialogs suggest existing values in the same popover style as citation autocomplete instead of using the browser datalist, showing sentence counts. The edition picker and the batch-import mode and split-mode selectors are custom popovers in the same style, with check marks for the selected option and disabled options for editions already used by a sentence. Changing them still refreshes the edition/chapter choices, new-edition fields, merge options and the numbering preview.
- **One consistent style for every dropdown and suggestion** — the workbench filters (work, chapter, edition and theme), the sentence picker and project-theme suggestions in note dialogs, and the export/import selectors in the database dialogs all use the same custom popovers as citation autocomplete: check marks on the current option, disabled states, keyboard navigation and `Esc` closing only the popover. Inputs, dropdown triggers, file pickers and suggestion panels share one set of radius, border, background and focus-ring tokens; all styles stay inside the plugin's `.yd-` namespace and avoid `!important` and partially supported text-decoration properties.
- **Personal notes** — write your own notes with a date and a project theme, and filter the workbench by theme.
- **In-place editing** — click the pencil on a reading, commentary or note and edit it right where it is displayed, without a dialog. For a reading, the same inline form also edits the edition name and citation; because an edition is shared by a whole work, those changes propagate to every sentence that uses it. The commentary editor includes the optional **作者** and **编者** fields and uses the same citation autocomplete as the add dialog. Validation errors appear inside the editor, and `Esc` cancels while `Ctrl+Enter` saves.
- **Light text styles** — while editing a reading, commentary or note, select text and apply one of eight styles from the small inline toolbar: underline, wavy underline, dots under the characters (emphasis marks / 底部圈点), a box, bold, italic, yellow highlight or green highlight. Underline, wavy underline and bottom dots form one mutually exclusive group; the two highlight colours replace each other; the box, bold and italic are independent and can be combined with anything else. Clicking the same style again removes it from the selection. Styles are stored as ranges beside the plain text, follow insertions and deletions, survive plugin reloads and travel with database export and import; search and copy still work on the plain text.
- **One-click copying** — every sentence card, reading, commentary and note has a copy button next to its edit button. Every copy includes the item's heading or attributes together with its text: a reading carries its version and citation, a commentary carries its commentator, book, book author, editor, publisher, year and page, a note carries its date and theme, and a whole card carries everything in the block. The text of the original, commentary and note itself also supports native drag-selection and copying.
- **Scoped search and filters** — search only the originals, only commentaries (including commentator, book, book author, editor, publisher, year and page), only personal notes, or everything. Combine with filters for work, chapter, edition and theme (all four are custom dropdown popovers in the style described above).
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

- **＋ 原典** adds a sentence manually. The sentence number is prefilled with the next number in the chapter. Focusing or typing in **原典** or **篇目** opens a suggestion popover of existing works (with sentence counts) or the chapters of the selected work; the **原典版本** picker is a custom dropdown in the same style. Picking a suggestion still refreshes the chapter and edition choices and the automatic sentence number.
- **批量导入** imports a chapter with a live numbering preview. Choose **每行一句** when every line is already a unit, or **自动按句末标点分句** to split at `。！？…`. Choose **合并到已有句** to align a new edition against existing sentences. The work and chapter fields and the version, import-mode and split-mode selectors use the same custom suggestion popovers.
- **＋ 版本** on a card adds another edition's reading of that sentence.
- **注** on a card adds a commentary. The source fields are **注者（人名）**, **书名**, **作者** and **编者** (both optional, for the book the commentary is taken from), **出版社**, **出版时间（年）** and **页码**, followed by **注文**. Only the commentator and commentary text are required; other fields can be completed later. Empty 作者/编者 are omitted from the display and never marked “待补”. While filling the source fields, candidates from existing commentaries appear below the active field; choose one with the mouse or with `↑`/`↓` and `Enter` (only then are the fields filled — see Citation autocomplete above). `Esc` dismisses the suggestions first and closes the dialog on a second press.
- **按** on a card adds a personal note with a date and project theme. The theme field suggests themes already used by notes in the same popover style; when adding a note from the top action, **系于哪一句** is a grouped custom dropdown by work. The in-place note editor uses the same theme suggestions.
- **Editing** a reading, commentary or note with its pencil button happens in place, inside that item's card; no modal window is opened. The reading editor includes **版本名称** and **版本出处** fields next to the text. Select text in the editor and use the **下划线 / 波浪线 / 底部圈点 / 方框 / 加粗 / 斜体 / 黄色高亮 / 绿色高亮** buttons to style the selection; select again and press the same button to remove that style. Bottom dots are classic emphasis marks drawn under each character; bold thickens the glyphs without shifting line breaks, and italic slants them without changing advances, so the editor's caret stays aligned with the styled preview. **保存修改** (or `Ctrl+Enter`) saves text, styles and attributes together, **取消** (or `Esc`) discards them, and any validation error is shown in the editor while your input is kept.
- **Copy buttons** sit just before the pencil button on every card, reading, commentary and note. Copying a single reading, commentary or note puts its section heading (`【原典】`, `【注】` or `【按】`), its attributes and its text on the clipboard; missing attributes are omitted rather than shown as “to be filled”. Copying a card puts the whole visible block on the clipboard as readable text (sentence title, all editions with names and citations, original text, commentaries with author / book / publisher / year / page, and notes with date / theme), numbered within each section. A notice confirms each copy. Content is written only to your local system clipboard when you click a copy button; nothing is sent over the network.
- **Text selection** is enabled throughout the workbench content — drag across an original reading, citation, commentary, source line or note to select it and use the normal copy shortcut; toolbar and action buttons remain unselectable so their labels are not dragged into a selection.
- **导出数据库** opens a scope chooser: whole database, one work, one chapter, or selected sentences. A **次级内容** selector then controls what is exported under the passages: **全部导出** (originals + commentaries + notes), **只导出注** (originals + commentaries), **只导出按** (originals + notes), or **都不导出** (originals/editions only). The preview updates counts, included sections and filename (`-仅注`, `-仅按`, `-仅原典` suffixes for filtered exports) and shows where the file will be saved (`原典注疏导出/` inside the vault). The scope, content, work and chapter selectors are custom dropdowns in the same style, as is **导入方式** in the import dialog (disabled until a file is loaded); the file picker is a self-drawn control in the same visual language.
- **导入数据库** reads a JSON file exported by another Classics Workbench. It previews the incoming scope and the result before writing. **Merge** keeps existing content and fills in missing readings, commentaries and notes; **Replace** clears the current database after an explicit confirmation.

The text itself is stored as plain text and the interface never interprets HTML or Markdown inside stored content. Light styles are stored separately as character ranges (`marks`), so copying always yields clean plain text without markup, and existing data without `marks` remains valid.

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

A selected sentence always includes every stored edition reading. Commentaries and personal notes are included according to the chosen secondary-content option; the `includes` flags record the choice. The import preview reads these flags and shows the incoming counts, so replacing the database with an originals-only export makes clear that existing commentaries and notes will be cleared, while merging never deletes existing annotations. Files exported before `includes` existed are treated as containing both sections; files from version 0.2.0 without `publisher` and `year` remain importable with those fields treated as empty. Commentary sources may also carry the optional `bookAuthor` (作者) and `editor` (编者) fields; older files without them remain importable with those fields treated as empty, and duplicate detection on merge compares them together with the other source fields. Readings, commentaries and notes may each carry an optional `marks` array such as `[{ "start": 2, "end": 5, "style": "underline" }]` (offsets are UTF-16 positions into the plain text, styles are `underline`, `wavy`, `emphasis`, `box`, `bold`, `italic`, `highlight-yellow`, `highlight-green`); files without `marks` still import normally and the styled ranges round-trip through export and import.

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
- `src/marks.js` — light text-style ranges, normalisation, selection toggling and edit tracking
- `src/rich-editor.js` — in-place editor with style toolbar and preview layer
- `src/database.js` — export format, validation, merge/replace import logic
- `src/modals.js`, `src/database-modals.js` — entry and export/import dialogs
- `src/view.js` — workbench view
- `src/source-suggest.js`, `src/source-suggest-ui.js` — citation suggestion rules, recent-use ordering and the candidate panel
- `src/value-suggest.js`, `src/value-suggest-ui.js` — work/chapter suggestion rules and panel
- `src/custom-select.js`, `src/suggest-overlay.js` — custom dropdown control and shared overlay coordination
- `test/` — unit tests for the model, database layer and suggestion rules

Releases are built and attached to GitHub releases by `.github/workflows/release.yml`. The tag must exactly match the `version` in `manifest.json`.

All plugin styles live in `src/styles.css` under `.yd-`-prefixed selectors (plus theme-dark variants) and use Obsidian's theme variables. The shared control tokens (`--yd-control-*`) at the top keep inputs, custom dropdown triggers, filters and popovers visually aligned. The stylesheet contains no `!important` declarations and avoids partially supported `text-decoration` features (`text-decoration-line`/`thickness`/`color` and `text-underline-offset`).

## License

[MIT](LICENSE) © 2026 CHIHARA61
