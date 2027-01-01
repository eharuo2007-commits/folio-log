import type { Book, BookFormat, BookQuote } from '../types/book';
import { createUuid } from './bookDomain';

export type ClippingsFormat = 'CLIPPINGS_TXT' | 'MARKDOWN_NOTES';

export interface ParsedClippingEntry {
  text: string;
  page?: number;
  chapter?: string;
  readerNote?: string;
  timestamp?: string;
}

export interface ParsedClippingsBookGroup {
  key: string;
  title: string;
  author: string;
  entries: ParsedClippingEntry[];
  maxPage: number;
}

export interface ClippingsParseResult {
  ok: true;
  format: ClippingsFormat;
  groups: ParsedClippingsBookGroup[];
  totalEntries: number;
}

export interface ClippingsParseError {
  ok: false;
  error: string;
}

export interface MergeClippingsResult {
  book: Book;
  addedCount: number;
  skippedDuplicates: number;
  preservedPageInNoteCount: number;
}

const CLIPPINGS_SEPARATOR_REGEX = /^={5,}\s*$/m;
const MARKDOWN_H1_REGEX = /^#\s+.+/m;
const MARKDOWN_PAGE_HEADER_REGEX = /^###\s+(?:Page|P[áa]gina)\s+(\d+)(?:\s*@\s*(.+))?$/i;
const TITLE_AUTHOR_REGEX = /^(.*)\s+\(([^()]+)\)\s*$/;
const META_PAGE_REGEX = /(?:on\s+page|na\s+p[áa]gina|p[áa]gina|page)\s+(\d+)/i;
const BOOKMARK_REGEX = /\b(?:bookmark|marcador)\b/i;
const GENERATED_AT_REGEX = /^_Generated at:\s*.+_$/i;
const LOCATION_OR_DATE_SEGMENT_REGEX =
  /^(?:Location|Posi[çc][ãa]o|Added on|Adicionado em)\b/i;
const ADDED_ON_SEGMENT_REGEX = /^(?:Added on|Adicionado em)\s+(.+)$/i;

function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function stripBom(raw: string): string {
  return raw.replace(/^\uFEFF/, '');
}

function stripOuterItalic(raw: string): string {
  const trimmed = raw.trim();
  if (
    trimmed.length > 2 &&
    trimmed.startsWith('*') &&
    trimmed.endsWith('*') &&
    !trimmed.startsWith('**')
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function getOrCreateGroup(
  map: Map<string, ParsedClippingsBookGroup>,
  title: string,
  author: string,
): ParsedClippingsBookGroup {
  const cleanTitle = title.trim() || 'Sem título';
  const cleanAuthor = author.trim() || 'Autor desconhecido';
  const key = `${normalizeKey(cleanTitle)}|${normalizeKey(cleanAuthor)}`;
  const existing = map.get(key);
  if (existing) {
    return existing;
  }
  const group: ParsedClippingsBookGroup = {
    key,
    title: cleanTitle,
    author: cleanAuthor,
    entries: [],
    maxPage: 0,
  };
  map.set(key, group);
  return group;
}

/**
 * Detecta automaticamente qual padrão de arquivo de destaques foi fornecido.
 */
export function detectClippingsFormat(rawContent: string): ClippingsFormat | null {
  const content = stripBom(rawContent).replace(/\r\n/g, '\n');
  if (content.trim().length === 0) {
    return null;
  }

  if (CLIPPINGS_SEPARATOR_REGEX.test(content)) {
    return 'CLIPPINGS_TXT';
  }

  const hasH1 = MARKDOWN_H1_REGEX.test(content);
  const hasPageHeader = /^###\s+(?:Page|P[áa]gina)\s+\d+/im.test(content);
  if (hasH1 && hasPageHeader) {
    return 'MARKDOWN_NOTES';
  }

  return null;
}

/**
 * Faz o parse do formato My Clippings.txt (delimitado por `==========`),
 * compatível tanto com saída de e-readers compactos (`Page 13 | Capítulo ...`)
 * quanto com o formato clássico do Kindle (`Location ... | Added on ...`).
 */
export function parseClippingsTxt(rawContent: string): ParsedClippingsBookGroup[] {
  const normalized = stripBom(rawContent).replace(/\r\n/g, '\n');
  const blocks = normalized.split(CLIPPINGS_SEPARATOR_REGEX);
  const groupsMap = new Map<string, ParsedClippingsBookGroup>();

  for (const rawBlock of blocks) {
    const lines = rawBlock.split('\n');
    while (lines.length > 0 && lines[0].trim().length === 0) {
      lines.shift();
    }
    while (lines.length > 0 && lines[lines.length - 1].trim().length === 0) {
      lines.pop();
    }

    if (lines.length < 2) {
      continue;
    }

    const headerLine = lines[0].trim();
    const titleAuthorMatch = TITLE_AUTHOR_REGEX.exec(headerLine);
    const title = titleAuthorMatch ? titleAuthorMatch[1].trim() : headerLine;
    const author = titleAuthorMatch ? titleAuthorMatch[2].trim() : 'Autor desconhecido';

    let bodyStartIndex = 1;
    let page: number | undefined;
    let chapter: string | undefined;
    let timestamp: string | undefined;

    const possibleMetaLine = lines[1].trim();
    if (possibleMetaLine.startsWith('-')) {
      bodyStartIndex = 2;
      if (BOOKMARK_REGEX.test(possibleMetaLine)) {
        continue;
      }

      const pageMatch = META_PAGE_REGEX.exec(possibleMetaLine);
      if (pageMatch) {
        const parsedPage = Number.parseInt(pageMatch[1], 10);
        if (Number.isInteger(parsedPage) && parsedPage >= 1) {
          page = parsedPage;
        }
      }

      const segments = possibleMetaLine
        .split('|')
        .map((segment) => segment.trim())
        .slice(1);

      const chapterParts: string[] = [];
      for (const segment of segments) {
        const addedMatch = ADDED_ON_SEGMENT_REGEX.exec(segment);
        if (addedMatch) {
          timestamp = addedMatch[1].trim();
          continue;
        }
        if (LOCATION_OR_DATE_SEGMENT_REGEX.test(segment)) {
          continue;
        }
        if (segment.length > 0) {
          chapterParts.push(segment);
        }
      }

      if (chapterParts.length > 0) {
        chapter = chapterParts.join(' · ');
      }
    }

    while (bodyStartIndex < lines.length && lines[bodyStartIndex].trim().length === 0) {
      bodyStartIndex += 1;
    }

    const text = lines
      .slice(bodyStartIndex)
      .map((line) => line.trimEnd())
      .join('\n')
      .trim();

    if (text.length === 0) {
      continue;
    }

    const group = getOrCreateGroup(groupsMap, title, author);
    const entry: ParsedClippingEntry = { text };
    if (page !== undefined) {
      entry.page = page;
      if (page > group.maxPage) {
        group.maxPage = page;
      }
    }
    if (chapter) {
      entry.chapter = chapter;
    }
    if (timestamp) {
      entry.timestamp = timestamp;
    }
    group.entries.push(entry);
  }

  return Array.from(groupsMap.values());
}

/**
 * Faz o parse de exportação Markdown de destaques (`# Título`, `##### Autor`,
 * `## Capítulo`, `### Page N @ data`, texto em `*itálico*` e nota após `---`).
 */
export function parseMarkdownNotes(rawContent: string): ParsedClippingsBookGroup[] {
  const lines = stripBom(rawContent).replace(/\r\n/g, '\n').split('\n');

  let title = '';
  let author = '';
  let currentChapter: string | undefined;

  let activePage: number | undefined;
  let activeTimestamp: string | undefined;
  let activeChapter: string | undefined;
  let inReaderNote = false;
  let bodyLines: string[] = [];
  let noteLines: string[] = [];
  let hasActiveEntry = false;

  const entries: ParsedClippingEntry[] = [];
  let maxPage = 0;

  const flushEntry = () => {
    if (!hasActiveEntry) {
      return;
    }

    const rawBody = bodyLines.join('\n').trim();
    const cleanedText = stripOuterItalic(rawBody);
    const cleanedNote = noteLines.join('\n').trim();

    if (cleanedText.length > 0) {
      const entry: ParsedClippingEntry = { text: cleanedText };
      if (activePage !== undefined) {
        entry.page = activePage;
        if (activePage > maxPage) {
          maxPage = activePage;
        }
      }
      if (activeChapter) {
        entry.chapter = activeChapter;
      }
      if (cleanedNote.length > 0) {
        entry.readerNote = cleanedNote;
      }
      if (activeTimestamp) {
        entry.timestamp = activeTimestamp;
      }
      entries.push(entry);
    }

    hasActiveEntry = false;
    activePage = undefined;
    activeTimestamp = undefined;
    activeChapter = undefined;
    inReaderNote = false;
    bodyLines = [];
    noteLines = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (GENERATED_AT_REGEX.test(trimmed)) {
      flushEntry();
      continue;
    }

    const pageMatch = MARKDOWN_PAGE_HEADER_REGEX.exec(trimmed);
    if (pageMatch) {
      flushEntry();
      const parsedPage = Number.parseInt(pageMatch[1], 10);
      hasActiveEntry = true;
      activePage = Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : undefined;
      activeTimestamp = pageMatch[2]?.trim() || undefined;
      activeChapter = currentChapter;
      continue;
    }

    if (trimmed.startsWith('##### ')) {
      flushEntry();
      if (author.length === 0) {
        author = trimmed.slice(6).trim();
      }
      continue;
    }

    if (/^##(?:\s|$)/.test(trimmed) && !trimmed.startsWith('###')) {
      flushEntry();
      const chapterText = trimmed.slice(2).trim();
      currentChapter = chapterText.length > 0 ? chapterText : undefined;
      continue;
    }

    if (trimmed.startsWith('# ') && !trimmed.startsWith('##')) {
      flushEntry();
      if (title.length === 0) {
        title = trimmed.slice(2).trim();
      }
      continue;
    }

    if (!hasActiveEntry) {
      continue;
    }

    if (!inReaderNote && /^-{3,}$/.test(trimmed)) {
      inReaderNote = true;
      continue;
    }

    if (inReaderNote) {
      noteLines.push(rawLine.trimEnd());
    } else {
      bodyLines.push(rawLine.trimEnd());
    }
  }

  flushEntry();

  if (entries.length === 0) {
    return [];
  }

  const groupTitle = title || 'Sem título';
  const groupAuthor = author || 'Autor desconhecido';

  return [
    {
      key: `${normalizeKey(groupTitle)}|${normalizeKey(groupAuthor)}`,
      title: groupTitle,
      author: groupAuthor,
      entries,
      maxPage,
    },
  ];
}

/**
 * Detecta o formato automaticamente e extrai todos os livros e destaques encontrados.
 */
export function parseClippingsFile(
  rawContent: string,
): ClippingsParseResult | ClippingsParseError {
  const format = detectClippingsFormat(rawContent);
  if (!format) {
    return {
      ok: false,
      error:
        'Formato não reconhecido. Envie um arquivo My Clippings (.txt com "==========") ou exportação Markdown (.md com "# Título" e "### Page N").',
    };
  }

  const groups =
    format === 'CLIPPINGS_TXT'
      ? parseClippingsTxt(rawContent)
      : parseMarkdownNotes(rawContent);

  const totalEntries = groups.reduce((acc, group) => acc + group.entries.length, 0);
  if (groups.length === 0 || totalEntries === 0) {
    return {
      ok: false,
      error: 'Nenhum destaque válido foi encontrado dentro do arquivo selecionado.',
    };
  }

  return {
    ok: true,
    format,
    groups,
    totalEntries,
  };
}

/**
 * Tenta localizar na biblioteca local um livro correspondente ao título (e autor, se houver desempate).
 */
export function findMatchingBook(
  group: Pick<ParsedClippingsBookGroup, 'title' | 'author'>,
  books: readonly Book[],
): Book | undefined {
  const targetTitle = normalizeKey(group.title);
  const targetAuthor = normalizeKey(group.author);

  const exactMatch = books.find(
    (book) => normalizeKey(book.title) === targetTitle && normalizeKey(book.author) === targetAuthor,
  );
  if (exactMatch) {
    return exactMatch;
  }

  return books.find((book) => normalizeKey(book.title) === targetTitle);
}

/**
 * Converte um destaque em BookQuote respeitando o invariante `quote.page <= targetTotalPages`.
 * Caso a página original exceda `targetTotalPages`, ela é preservada no campo `note`.
 */
export function buildQuoteFromClipping(
  entry: ParsedClippingEntry,
  targetTotalPages: number,
  id: string = createUuid(),
): { quote: BookQuote; preservedPageInNote: boolean } {
  const noteParts: string[] = [];
  if (entry.chapter && entry.chapter.trim().length > 0) {
    noteParts.push(entry.chapter.trim());
  }
  if (entry.readerNote && entry.readerNote.trim().length > 0) {
    noteParts.push(entry.readerNote.trim());
  }

  let page: number | undefined;
  let preservedPageInNote = false;

  if (entry.page !== undefined) {
    if (Number.isInteger(targetTotalPages) && entry.page <= targetTotalPages) {
      page = entry.page;
    } else {
      noteParts.push(`p. orig. ${entry.page}`);
      preservedPageInNote = true;
    }
  }

  const quote: BookQuote = {
    id,
    text: entry.text.trim(),
  };
  if (page !== undefined) {
    quote.page = page;
  }
  if (noteParts.length > 0) {
    quote.note = noteParts.join(' — ');
  }

  return { quote, preservedPageInNote };
}

/**
 * Mescla destaques em um livro existente evitando duplicatas por texto normalizado.
 */
export function mergeClippingsIntoBook(
  existingBook: Book,
  entries: readonly ParsedClippingEntry[],
  options: { expandTotalPages?: boolean; nowIso?: string } = {},
): MergeClippingsResult {
  const expandTotalPages = options.expandTotalPages ?? false;
  const maxIncomingPage = entries.reduce((max, entry) => Math.max(max, entry.page ?? 0), 0);
  const nextTotalPages = expandTotalPages
    ? Math.max(existingBook.totalPages, maxIncomingPage)
    : existingBook.totalPages;

  const seenTexts = new Set<string>(existingBook.quotes.map((q) => normalizeKey(q.text)));
  const newQuotes: BookQuote[] = [];
  let skippedDuplicates = 0;
  let preservedPageInNoteCount = 0;

  for (const entry of entries) {
    const normalizedText = normalizeKey(entry.text);
    if (normalizedText.length === 0 || seenTexts.has(normalizedText)) {
      skippedDuplicates += 1;
      continue;
    }
    seenTexts.add(normalizedText);

    const { quote, preservedPageInNote } = buildQuoteFromClipping(entry, nextTotalPages);
    if (preservedPageInNote) {
      preservedPageInNoteCount += 1;
    }
    newQuotes.push(quote);
  }

  const updatedBook: Book = {
    ...existingBook,
    totalPages: nextTotalPages,
    quotes: [...existingBook.quotes.map((q) => ({ ...q })), ...newQuotes],
    updatedAt: options.nowIso ?? new Date().toISOString(),
  };

  return {
    book: updatedBook,
    addedCount: newQuotes.length,
    skippedDuplicates,
    preservedPageInNoteCount,
  };
}

/**
 * Cria um novo livro a partir de um grupo de destaques importados.
 */
export function createBookFromClippingsGroup(
  group: ParsedClippingsBookGroup,
  format: BookFormat,
  nowIso: string = new Date().toISOString(),
): Book {
  const totalPages = Math.max(1, group.maxPage);
  const quotes: BookQuote[] = [];
  const seenTexts = new Set<string>();

  for (const entry of group.entries) {
    const normalizedText = normalizeKey(entry.text);
    if (normalizedText.length === 0 || seenTexts.has(normalizedText)) {
      continue;
    }
    seenTexts.add(normalizedText);
    const { quote } = buildQuoteFromClipping(entry, totalPages);
    quotes.push(quote);
  }

  return {
    id: createUuid(),
    title: group.title,
    author: group.author,
    totalPages,
    currentPage: 0,
    status: 'READING',
    format,
    readingMethods: [
      {
        id: 'primary',
        format,
        totalPages,
        currentPage: 0,
      },
    ],
    progressRatio: 0,
    review: '',
    quotes,
    updatedAt: nowIso,
  };
}
