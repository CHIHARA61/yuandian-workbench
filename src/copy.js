// 原典注疏工作台 · 复制到剪贴板的文本格式（纯函数，不依赖 Obsidian / DOM）

function clean(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').trim();
}

function formatReadingBlock(reading) {
  const edition = reading?.edition || null;
  const editionName = clean(edition?.name) || '未知版本';
  const citation = clean(edition?.citation);
  const meta = `版本：${editionName}${citation ? `｜出处：${citation}` : ''}`;
  return `${meta}\n${clean(reading?.text)}`.trimEnd();
}

function formatCommentaryBlock(commentary) {
  const author = clean(commentary?.author);
  const book = clean(commentary?.book);
  const details = [];
  const bookAuthor = clean(commentary?.bookAuthor);
  const editor = clean(commentary?.editor);
  const publisher = clean(commentary?.publisher);
  const year = clean(commentary?.year);
  const page = clean(commentary?.page);
  if (bookAuthor) details.push(`作者：${bookAuthor}`);
  if (editor) details.push(`编者：${editor}`);
  if (publisher) details.push(`出版社：${publisher}`);
  if (year) details.push(`出版时间：${year}`);
  if (page) details.push(`页码：${page}`);
  let source = `${author}${book ? `《${book}》` : ''}`;
  if (details.length > 0) source += `${source ? '，' : ''}${details.join('，')}`;
  return `${source ? `${source}\n` : ''}${clean(commentary?.content)}`.trimEnd();
}

function formatNoteBlock(note) {
  const date = clean(note?.date) || '未注明';
  const theme = clean(note?.theme);
  const meta = `日期：${date}${theme ? `｜主题：${theme}` : ''}`;
  return `${meta}\n${clean(note?.content)}`.trimEnd();
}

function buildSection(title, blocks) {
  return `【${title}】\n${blocks.map((block, index) => `${index + 1}. ${block}`).join('\n\n')}`;
}

/** 原典单条读法：分区标题 + 版本名、出处（有则写）+ 原文。 */
export function formatReadingCopy(reading) {
  return `【原典】\n${formatReadingBlock(reading)}`;
}

/** 注：分区标题 + 注者/书名/作者/编者/出版社/出版时间/页码（已填的）+ 注文。 */
export function formatCommentaryCopy(commentary) {
  return `【注】\n${formatCommentaryBlock(commentary)}`.trimEnd();
}

/** 按：分区标题 + 日期/主题（有则写）+ 按文。 */
export function formatNoteCopy(note) {
  return `【按】\n${formatNoteBlock(note)}`;
}

/**
 * 句块复制：复制这张句卡里当前显示的全部内容。
 * 包含标题（原典、篇目、句号）、原典版本名与出处、原文、注（人名、书名、作者、编者、出版社、出版时间、页码、注文）、
 * 按（日期、主题、按文）。缺失的出处或主题字段直接省略，不写成“待补”之类的占位字。
 * 如果当前是按“注”或“按”检索的结果卡，原典部分显示的是上下文的“原句”。
 */
export function formatCardCopy(card = {}) {
  const { passage, readings = [], commentaries = [], notes = [], contextReading = null } = card;
  const header = passage
    ? `《${clean(passage.work)}》· ${clean(passage.chapter)} · 第 ${passage.sentenceNo} 句`
    : '原典句块';
  const sections = [];
  const readingList = Array.isArray(readings) ? readings.filter(Boolean) : [];
  if (readingList.length > 0) {
    sections.push(buildSection('原典', readingList.map(formatReadingBlock)));
  } else if (contextReading) {
    sections.push(buildSection('原句', [formatReadingBlock(contextReading)]));
  }
  const commentaryList = Array.isArray(commentaries) ? commentaries.filter(Boolean) : [];
  if (commentaryList.length > 0) {
    sections.push(buildSection('注', commentaryList.map(formatCommentaryBlock)));
  }
  const noteList = Array.isArray(notes) ? notes.filter(Boolean) : [];
  if (noteList.length > 0) {
    sections.push(buildSection('按', noteList.map(formatNoteBlock)));
  }
  return [header, ...sections].join('\n\n');
}
