import {
  BOOK_FORMATS,
  BOOK_STATUSES,
  type Book,
  type BookDraft,
  type BookFilterCriteria,
  type BookFormat,
  type BookQuote,
  type BookRating,
  type BookStatus,
  type BookValidationErrors,
  type BookValidationResult,
} from '../types/book';
import { isValidCoverImageValue } from './coverImageService';

const ISO_DATE_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}(?:T.*)?$/;

export function isBookStatus(value: unknown): value is BookStatus {
  return typeof value === 'string' && (BOOK_STATUSES as readonly string[]).includes(value);
}

export function isBookFormat(value: unknown): value is BookFormat {
  return typeof value === 'string' && (BOOK_FORMATS as readonly string[]).includes(value);
}

export function isBookRating(value: unknown): value is BookRating {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
}

export function isValidIsoDateString(value: string): boolean {
  if (!ISO_DATE_PREFIX_REGEX.test(value)) {
    return false;
  }
  const datePart = value.slice(0, 10);
  const [yearStr, monthStr, dayStr] = datePart.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * Calcula a porcentagem inteira de progresso (0 a 100).
 * Retorna 0 caso totalPages seja inválido ou <= 0.
 */
export function calculateProgressPercent(currentPage: number, totalPages: number): number {
  if (!Number.isFinite(currentPage) || !Number.isFinite(totalPages) || totalPages <= 0) {
    return 0;
  }
  const clampedCurrent = Math.min(Math.max(0, currentPage), totalPages);
  return Math.round((clampedCurrent / totalPages) * 100);
}

/**
 * Valida todos os campos de entrada de um livro antes de persistir.
 */
export function validateBookInput(draft: BookDraft): BookValidationResult {
  const errors: BookValidationErrors = {};

  if (draft.title.trim().length === 0) {
    errors.title = 'Informe o título do livro.';
  }

  if (draft.author.trim().length === 0) {
    errors.author = 'Informe a pessoa autora.';
  }

  const totalValid = Number.isInteger(draft.totalPages) && draft.totalPages >= 1;
  if (!totalValid) {
    errors.totalPages = 'O total de páginas deve ser um número inteiro maior ou igual a 1.';
  }

  if (!Number.isInteger(draft.currentPage) || draft.currentPage < 0) {
    errors.currentPage = 'A página atual deve ser um número inteiro maior ou igual a 0.';
  } else if (totalValid && draft.currentPage > draft.totalPages) {
    errors.currentPage = 'A página atual não pode ultrapassar o total de páginas.';
  }

  if (!isBookStatus(draft.status)) {
    errors.status = 'Selecione um status de leitura válido.';
  }

  if (!isBookFormat(draft.format)) {
    errors.format = 'Selecione um formato válido.';
  }

  if (draft.rating !== undefined && !isBookRating(draft.rating)) {
    errors.rating = 'A avaliação deve ser um número inteiro entre 1 e 5.';
  }

  const startTrimmed = draft.startDate?.trim() ?? '';
  const endTrimmed = draft.endDate?.trim() ?? '';

  if (startTrimmed.length > 0 && !isValidIsoDateString(startTrimmed)) {
    errors.startDate = 'Data de início inválida (use AAAA-MM-DD).';
  }

  if (endTrimmed.length > 0 && !isValidIsoDateString(endTrimmed)) {
    errors.endDate = 'Data de término inválida (use AAAA-MM-DD).';
  }

  if (
    startTrimmed.length > 0 &&
    endTrimmed.length > 0 &&
    !errors.startDate &&
    !errors.endDate &&
    endTrimmed.slice(0, 10) < startTrimmed.slice(0, 10)
  ) {
    errors.endDate = 'A data de término não pode ser anterior à data de início.';
  }

  for (const quote of draft.quotes) {
    if (quote.text.trim().length === 0) {
      errors.quotes = 'Todas as citações devem possuir texto preenchido.';
      break;
    }
    if (quote.page !== undefined) {
      if (!Number.isInteger(quote.page) || quote.page < 1) {
        errors.quotes = 'A página da citação deve ser um inteiro maior ou igual a 1.';
        break;
      }
      if (totalValid && quote.page > draft.totalPages) {
        errors.quotes = 'A página da citação não pode ultrapassar o total de páginas do livro.';
        break;
      }
    }
  }

  const coverTrimmed = draft.coverImage?.trim() ?? '';
  if (coverTrimmed.length > 0 && !isValidCoverImageValue(coverTrimmed)) {
    errors.coverImage =
      'A capa deve ser uma imagem local válida (JPG/PNG/WebP até ~250 KB) ou uma URL https://.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function sanitizeQuote(quote: BookQuote): BookQuote {
  const cleaned: BookQuote = {
    id: quote.id.trim().length > 0 ? quote.id.trim() : createUuid(),
    text: quote.text.trim(),
  };
  if (quote.page !== undefined) {
    cleaned.page = quote.page;
  }
  if (quote.note !== undefined && quote.note.trim().length > 0) {
    cleaned.note = quote.note.trim();
  }
  return cleaned;
}

/**
 * Converte um BookDraft validado em entidade Book pronta para persistência.
 */
export function buildBookEntity(draft: BookDraft, nowIso: string = new Date().toISOString()): Book {
  const validation = validateBookInput(draft);
  if (!validation.valid) {
    const firstMessage = Object.values(validation.errors)[0] ?? 'Dados inválidos para o livro.';
    throw new Error(firstMessage);
  }

  const book: Book = {
    id: draft.id && draft.id.trim().length > 0 ? draft.id.trim() : createUuid(),
    title: draft.title.trim(),
    author: draft.author.trim(),
    totalPages: draft.totalPages,
    currentPage: draft.currentPage,
    status: draft.status,
    format: draft.format,
    review: draft.review.trim(),
    quotes: draft.quotes.map(sanitizeQuote),
    updatedAt: nowIso,
  };

  if (draft.rating !== undefined && isBookRating(draft.rating)) {
    book.rating = draft.rating;
  }

  const startTrimmed = draft.startDate?.trim() ?? '';
  if (startTrimmed.length > 0) {
    book.startDate = startTrimmed;
  }

  const endTrimmed = draft.endDate?.trim() ?? '';
  if (endTrimmed.length > 0) {
    book.endDate = endTrimmed;
  }

  const coverTrimmed = draft.coverImage?.trim() ?? '';
  if (coverTrimmed.length > 0) {
    book.coverImage = coverTrimmed;
  }

  return book;
}

function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Filtra e ordena livros por busca textual (título/autor), status e formato.
 */
export function filterBooks(books: readonly Book[], criteria: BookFilterCriteria): Book[] {
  const normalizedQuery = normalizeForSearch(criteria.query);

  return books
    .filter((book) => {
      if (criteria.status !== 'ALL' && book.status !== criteria.status) {
        return false;
      }
      if (criteria.format !== 'ALL' && book.format !== criteria.format) {
        return false;
      }
      if (normalizedQuery.length > 0) {
        const haystack = `${normalizeForSearch(book.title)} ${normalizeForSearch(book.author)}`;
        if (!haystack.includes(normalizedQuery)) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
