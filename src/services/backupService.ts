import type { Book, BookQuote, LibraryBackupEnvelope, ReadingMethod } from '../types/book';
import {
  calculateProgressRatio,
  isBookFormat,
  isBookRating,
  isBookStatus,
  normalizeBookEntity,
  validateBookInput,
} from './bookDomain';

export type BackupParseResult =
  | {
      ok: true;
      books: Book[];
      exportedAt?: string;
    }
  | {
      ok: false;
      error: string;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseReadingMethodItem(
  raw: unknown,
  index: number,
): { ok: true; method: ReadingMethod } | { ok: false; error: string } {
  if (!isRecord(raw)) {
    return { ok: false, error: `Método de leitura #${index + 1} inválido.` };
  }
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) {
    return { ok: false, error: `Método de leitura #${index + 1} sem id válido.` };
  }
  if (!isBookFormat(raw.format)) {
    return { ok: false, error: `Método de leitura #${index + 1} com formato inválido.` };
  }
  if (typeof raw.totalPages !== 'number' || !Number.isInteger(raw.totalPages) || raw.totalPages < 1) {
    return { ok: false, error: `Método de leitura #${index + 1} com totalPages inválido.` };
  }
  if (
    typeof raw.currentPage !== 'number' ||
    !Number.isInteger(raw.currentPage) ||
    raw.currentPage < 0 ||
    raw.currentPage > raw.totalPages
  ) {
    return { ok: false, error: `Método de leitura #${index + 1} com currentPage inválido.` };
  }
  const method: ReadingMethod = {
    id: raw.id.trim(),
    format: raw.format,
    totalPages: raw.totalPages,
    currentPage: raw.currentPage,
  };
  if (raw.label !== undefined && raw.label !== null) {
    if (typeof raw.label !== 'string') {
      return { ok: false, error: `Método de leitura #${index + 1} com label inválido.` };
    }
    if (raw.label.trim().length > 0) {
      method.label = raw.label.trim();
    }
  }
  return { ok: true, method };
}

function parseQuoteItem(raw: unknown, index: number): { ok: true; quote: BookQuote } | { ok: false; error: string } {
  if (!isRecord(raw)) {
    return { ok: false, error: `Citação #${index + 1} inválida: formato inesperado.` };
  }
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) {
    return { ok: false, error: `Citação #${index + 1} sem identificador (id) válido.` };
  }
  if (typeof raw.text !== 'string' || raw.text.trim().length === 0) {
    return { ok: false, error: `Citação #${index + 1} sem texto válido.` };
  }

  const quote: BookQuote = {
    id: raw.id.trim(),
    text: raw.text.trim(),
  };

  if (raw.page !== undefined && raw.page !== null) {
    if (typeof raw.page !== 'number' || !Number.isInteger(raw.page) || raw.page < 1) {
      return { ok: false, error: `Citação #${index + 1} possui número de página inválido.` };
    }
    quote.page = raw.page;
  }

  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== 'string') {
      return { ok: false, error: `Citação #${index + 1} possui nota inválida.` };
    }
    if (raw.note.trim().length > 0) {
      quote.note = raw.note.trim();
    }
  }

  return { ok: true, quote };
}

function parseBookItem(raw: unknown, index: number): { ok: true; book: Book } | { ok: false; error: string } {
  const label = `Item #${index + 1}`;
  if (!isRecord(raw)) {
    return { ok: false, error: `${label}: objeto de livro inválido.` };
  }

  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) {
    return { ok: false, error: `${label}: campo "id" obrigatório ausente ou inválido.` };
  }
  if (typeof raw.title !== 'string') {
    return { ok: false, error: `${label}: campo "title" deve ser texto.` };
  }
  if (typeof raw.author !== 'string') {
    return { ok: false, error: `${label}: campo "author" deve ser texto.` };
  }
  if (typeof raw.totalPages !== 'number') {
    return { ok: false, error: `${label}: campo "totalPages" deve ser numérico.` };
  }
  if (typeof raw.currentPage !== 'number') {
    return { ok: false, error: `${label}: campo "currentPage" deve ser numérico.` };
  }
  if (!isBookStatus(raw.status)) {
    return { ok: false, error: `${label}: campo "status" inválido.` };
  }
  if (!isBookFormat(raw.format)) {
    return { ok: false, error: `${label}: campo "format" inválido.` };
  }
  if (typeof raw.review !== 'string') {
    return { ok: false, error: `${label}: campo "review" deve ser texto.` };
  }
  if (!Array.isArray(raw.quotes)) {
    return { ok: false, error: `${label}: campo "quotes" deve ser uma lista.` };
  }
  if (typeof raw.updatedAt !== 'string' || Number.isNaN(Date.parse(raw.updatedAt))) {
    return { ok: false, error: `${label}: campo "updatedAt" deve ser um timestamp ISO válido.` };
  }

  const parsedQuotes: BookQuote[] = [];
  for (let i = 0; i < raw.quotes.length; i++) {
    const qResult = parseQuoteItem(raw.quotes[i], i);
    if (!qResult.ok) {
      return { ok: false, error: `${label} (${raw.title || 'sem título'}): ${qResult.error}` };
    }
    parsedQuotes.push(qResult.quote);
  }

  let rating: Book['rating'];
  if (raw.rating !== undefined && raw.rating !== null) {
    if (!isBookRating(raw.rating)) {
      return { ok: false, error: `${label}: campo "rating" deve ser um inteiro entre 1 e 5.` };
    }
    rating = raw.rating;
  }

  let startDate: string | undefined;
  if (raw.startDate !== undefined && raw.startDate !== null) {
    if (typeof raw.startDate !== 'string') {
      return { ok: false, error: `${label}: campo "startDate" deve ser string ISO.` };
    }
    if (raw.startDate.trim().length > 0) {
      startDate = raw.startDate.trim();
    }
  }

  let endDate: string | undefined;
  if (raw.endDate !== undefined && raw.endDate !== null) {
    if (typeof raw.endDate !== 'string') {
      return { ok: false, error: `${label}: campo "endDate" deve ser string ISO.` };
    }
    if (raw.endDate.trim().length > 0) {
      endDate = raw.endDate.trim();
    }
  }

  let coverImage: string | undefined;
  if (raw.coverImage !== undefined && raw.coverImage !== null) {
    if (typeof raw.coverImage !== 'string') {
      return { ok: false, error: `${label}: campo "coverImage" deve ser texto.` };
    }
    if (raw.coverImage.trim().length > 0) {
      coverImage = raw.coverImage.trim();
    }
  }

  let readingMethods: ReadingMethod[] | undefined;
  if (raw.readingMethods !== undefined && raw.readingMethods !== null) {
    if (!Array.isArray(raw.readingMethods) || raw.readingMethods.length === 0) {
      return { ok: false, error: `${label}: campo "readingMethods" deve ser uma lista não vazia.` };
    }
    const parsedMethods: ReadingMethod[] = [];
    for (let i = 0; i < raw.readingMethods.length; i++) {
      const mResult = parseReadingMethodItem(raw.readingMethods[i], i);
      if (!mResult.ok) {
        return { ok: false, error: `${label} (${raw.title || 'sem título'}): ${mResult.error}` };
      }
      parsedMethods.push(mResult.method);
    }
    readingMethods = parsedMethods;
  }

  let deletedAt: string | undefined;
  if (raw.deletedAt !== undefined && raw.deletedAt !== null) {
    if (typeof raw.deletedAt !== 'string' || Number.isNaN(Date.parse(raw.deletedAt))) {
      return { ok: false, error: `${label}: campo "deletedAt" deve ser um timestamp ISO válido.` };
    }
    deletedAt = raw.deletedAt;
  }

  let progressRatio: number | undefined;
  if (raw.progressRatio !== undefined && raw.progressRatio !== null) {
    if (typeof raw.progressRatio !== 'number' || !Number.isFinite(raw.progressRatio)) {
      return { ok: false, error: `${label}: campo "progressRatio" deve ser numérico.` };
    }
    progressRatio = Math.min(Math.max(0, raw.progressRatio), 1);
  }

  const validation = validateBookInput({
    id: raw.id,
    title: raw.title,
    author: raw.author,
    totalPages: raw.totalPages,
    currentPage: raw.currentPage,
    status: raw.status,
    format: raw.format,
    readingMethods,
    progressRatio,
    rating,
    startDate,
    endDate,
    review: raw.review,
    quotes: parsedQuotes,
    coverImage,
  });

  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] ?? 'Dados inconsistentes.';
    return { ok: false, error: `${label} (${raw.title || 'sem título'}): ${firstError}` };
  }

  const resolvedMethods: ReadingMethod[] = readingMethods ?? [
    {
      id: 'primary',
      format: raw.format,
      totalPages: raw.totalPages,
      currentPage: raw.currentPage,
    },
  ];
  const primary = resolvedMethods[0];

  const book: Book = normalizeBookEntity({
    id: raw.id.trim(),
    title: raw.title.trim(),
    author: raw.author.trim(),
    totalPages: primary.totalPages,
    currentPage: primary.currentPage,
    status: raw.status,
    format: primary.format,
    readingMethods: resolvedMethods,
    progressRatio:
      progressRatio ?? calculateProgressRatio(primary.currentPage, primary.totalPages),
    review: raw.review,
    quotes: parsedQuotes,
    updatedAt: raw.updatedAt,
    ...(rating !== undefined ? { rating } : {}),
    ...(startDate !== undefined ? { startDate } : {}),
    ...(endDate !== undefined ? { endDate } : {}),
    ...(coverImage !== undefined ? { coverImage } : {}),
    ...(deletedAt !== undefined ? { deletedAt } : {}),
  });

  return { ok: true, book };
}

export function serializeLibraryBackup(
  books: readonly Book[],
  exportedAt: string = new Date().toISOString(),
): string {
  const payload: LibraryBackupEnvelope = {
    app: 'folio-log',
    version: 2,
    exportedAt,
    books: books.map(normalizeBookEntity),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAndValidateLibraryBackup(rawJson: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'O arquivo selecionado não contém um JSON válido.' };
  }

  let rawBooks: unknown[];
  let exportedAt: string | undefined;

  if (Array.isArray(parsed)) {
    rawBooks = parsed;
  } else if (isRecord(parsed) && Array.isArray(parsed.books)) {
    rawBooks = parsed.books;
    if (typeof parsed.exportedAt === 'string') {
      exportedAt = parsed.exportedAt;
    }
  } else {
    return {
      ok: false,
      error: 'Estrutura JSON inválida: esperado um objeto de backup com a lista "books".',
    };
  }

  const seenIds = new Set<string>();
  const validatedBooks: Book[] = [];

  for (let i = 0; i < rawBooks.length; i++) {
    const itemResult = parseBookItem(rawBooks[i], i);
    if (!itemResult.ok) {
      return { ok: false, error: itemResult.error };
    }
    if (seenIds.has(itemResult.book.id)) {
      return {
        ok: false,
        error: `ID duplicado encontrado no arquivo de backup: "${itemResult.book.id}".`,
      };
    }
    seenIds.add(itemResult.book.id);
    validatedBooks.push(itemResult.book);
  }

  return {
    ok: true,
    books: validatedBooks,
    exportedAt,
  };
}
