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
  type ReadingMethod,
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
 * Calcula a razão de progresso (0 a 1) com alta precisão.
 */
export function calculateProgressRatio(currentPage: number, totalPages: number): number {
  if (!Number.isFinite(currentPage) || !Number.isFinite(totalPages) || totalPages <= 0) {
    return 0;
  }
  const clampedCurrent = Math.min(Math.max(0, currentPage), totalPages);
  return clampedCurrent / totalPages;
}

/**
 * Calcula a porcentagem inteira de progresso (0 a 100) a partir de progressRatio (0 a 1).
 */
export function calculateProgressPercentFromRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) {
    return 0;
  }
  const clamped = Math.min(Math.max(0, ratio), 1);
  return Math.round(clamped * 100);
}

/**
 * Calcula a porcentagem inteira de progresso (0 a 100).
 * Retorna 0 caso totalPages seja inválido ou <= 0.
 */
export function calculateProgressPercent(currentPage: number, totalPages: number): number {
  return calculateProgressPercentFromRatio(calculateProgressRatio(currentPage, totalPages));
}

/**
 * Retorna a lista normalizada de métodos de leitura de um livro (sempre >= 1 item).
 */
export function getBookReadingMethods(
  book: Pick<Book, 'format' | 'totalPages' | 'currentPage' | 'readingMethods'>,
): ReadingMethod[] {
  if (book.readingMethods && book.readingMethods.length > 0) {
    return book.readingMethods.map((m) => ({ ...m }));
  }
  return [
    {
      id: 'primary',
      format: book.format,
      totalPages: book.totalPages,
      currentPage: book.currentPage,
    },
  ];
}

/**
 * Retorna o progressRatio canônico de um livro (0..1).
 */
export function getBookProgressRatio(
  book: Pick<Book, 'totalPages' | 'currentPage' | 'readingMethods' | 'progressRatio'>,
): number {
  if (typeof book.progressRatio === 'number' && Number.isFinite(book.progressRatio)) {
    return Math.min(Math.max(0, book.progressRatio), 1);
  }
  const primary = book.readingMethods?.[0];
  if (primary) {
    return calculateProgressRatio(primary.currentPage, primary.totalPages);
  }
  return calculateProgressRatio(book.currentPage, book.totalPages);
}

/**
 * Calcula a página equivalente para um totalPages a partir de uma razão (0..1).
 */
export function pageFromProgressRatio(ratio: number, totalPages: number): number {
  if (!Number.isFinite(ratio) || !Number.isFinite(totalPages) || totalPages <= 0) {
    return 0;
  }
  const clampedRatio = Math.min(Math.max(0, ratio), 1);
  return Math.min(totalPages, Math.max(0, Math.round(clampedRatio * totalPages)));
}

/**
 * Sincroniza todos os métodos de leitura quando o leitor atualiza a página em um método específico.
 */
export function syncReadingMethodsFromMethod(
  methods: readonly ReadingMethod[],
  sourceMethodId: string,
  nextCurrentPage: number,
): { readingMethods: ReadingMethod[]; progressRatio: number } {
  const source = methods.find((m) => m.id === sourceMethodId) ?? methods[0];
  if (!source) {
    return { readingMethods: [], progressRatio: 0 };
  }

  const clampedSourcePage = Math.min(Math.max(0, Math.round(nextCurrentPage)), source.totalPages);
  const progressRatio = calculateProgressRatio(clampedSourcePage, source.totalPages);

  const synced = methods.map((method) => {
    if (method.id === source.id) {
      return {
        ...method,
        currentPage: clampedSourcePage,
      };
    }
    return {
      ...method,
      currentPage: pageFromProgressRatio(progressRatio, method.totalPages),
    };
  });

  return { readingMethods: synced, progressRatio };
}

/**
 * Recalcula a página atual de todos os métodos a partir de um progressRatio (0..1).
 */
export function syncReadingMethodsFromRatio(
  methods: readonly ReadingMethod[],
  progressRatio: number,
): ReadingMethod[] {
  const clamped = Number.isFinite(progressRatio) ? Math.min(Math.max(0, progressRatio), 1) : 0;
  return methods.map((method) => ({
    ...method,
    currentPage: pageFromProgressRatio(clamped, method.totalPages),
  }));
}

/**
 * Normaliza um Book garantindo que `readingMethods`, `progressRatio` e campos espelho
 * (`format`, `totalPages`, `currentPage`) estejam sempre consistentes.
 */
export function normalizeBookEntity(book: Book): Book {
  const methods = getBookReadingMethods(book);
  const primary = methods[0];
  const progressRatio = getBookProgressRatio(book);

  return {
    ...book,
    format: primary.format,
    totalPages: primary.totalPages,
    currentPage: primary.currentPage,
    readingMethods: methods,
    progressRatio,
    quotes: book.quotes.map((q) => ({ ...q })),
  };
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

  const topTotalValid = Number.isInteger(draft.totalPages) && draft.totalPages >= 1;
  if (!topTotalValid) {
    errors.totalPages = 'O total de páginas deve ser um número inteiro maior ou igual a 1.';
  }

  if (!Number.isInteger(draft.currentPage) || draft.currentPage < 0) {
    errors.currentPage = 'A página atual deve ser um número inteiro maior ou igual a 0.';
  } else if (topTotalValid && draft.currentPage > draft.totalPages) {
    errors.currentPage = 'A página atual não pode ultrapassar o total de páginas.';
  }

  if (!isBookFormat(draft.format)) {
    errors.format = 'Selecione um formato válido.';
  }

  const hasMethods = Array.isArray(draft.readingMethods) && draft.readingMethods.length > 0;

  let maxAllowedTotalPages = topTotalValid ? draft.totalPages : 0;
  let totalValid = topTotalValid;

  if (hasMethods) {
    let allMethodsValid = true;
    for (let i = 0; i < draft.readingMethods!.length; i++) {
      const m = draft.readingMethods![i];
      if (!isBookFormat(m.format)) {
        errors.readingMethods = `Método #${i + 1}: selecione um formato válido.`;
        allMethodsValid = false;
        break;
      }
      if (!Number.isInteger(m.totalPages) || m.totalPages < 1) {
        errors.readingMethods = `Método #${i + 1}: o total de páginas deve ser um número inteiro maior ou igual a 1.`;
        allMethodsValid = false;
        break;
      }
      if (!Number.isInteger(m.currentPage) || m.currentPage < 0) {
        errors.readingMethods = `Método #${i + 1}: a página atual deve ser um inteiro maior ou igual a 0.`;
        allMethodsValid = false;
        break;
      }
      if (m.currentPage > m.totalPages) {
        errors.readingMethods = `Método #${i + 1}: a página atual não pode ultrapassar o total de páginas.`;
        allMethodsValid = false;
        break;
      }
      if (m.totalPages > maxAllowedTotalPages) {
        maxAllowedTotalPages = m.totalPages;
      }
    }
    totalValid = allMethodsValid && maxAllowedTotalPages >= 1;
  }

  if (!isBookStatus(draft.status)) {
    errors.status = 'Selecione um status de leitura válido.';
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
      if (totalValid && quote.page > maxAllowedTotalPages) {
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

function sanitizeReadingMethod(method: ReadingMethod): ReadingMethod {
  const cleaned: ReadingMethod = {
    id: method.id.trim().length > 0 ? method.id.trim() : createUuid(),
    format: method.format,
    totalPages: method.totalPages,
    currentPage: method.currentPage,
  };
  if (method.label !== undefined && method.label.trim().length > 0) {
    cleaned.label = method.label.trim();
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

  const readingMethods: ReadingMethod[] =
    draft.readingMethods && draft.readingMethods.length > 0
      ? draft.readingMethods.map(sanitizeReadingMethod)
      : [
          {
            id: 'primary',
            format: draft.format,
            totalPages: draft.totalPages,
            currentPage: draft.currentPage,
          },
        ];

  const primary = readingMethods[0];
  const progressRatio =
    typeof draft.progressRatio === 'number' && Number.isFinite(draft.progressRatio)
      ? Math.min(Math.max(0, draft.progressRatio), 1)
      : calculateProgressRatio(primary.currentPage, primary.totalPages);

  const book: Book = {
    id: draft.id && draft.id.trim().length > 0 ? draft.id.trim() : createUuid(),
    title: draft.title.trim(),
    author: draft.author.trim(),
    totalPages: primary.totalPages,
    currentPage: primary.currentPage,
    status: draft.status,
    format: primary.format,
    readingMethods,
    progressRatio,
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
 * Filtra e ordena livros por busca textual (título/autor), status e formato
 * (considerando todos os métodos de leitura vinculados ao livro).
 */
export function filterBooks(books: readonly Book[], criteria: BookFilterCriteria): Book[] {
  const normalizedQuery = normalizeForSearch(criteria.query);

  return books
    .filter((book) => {
      if (criteria.status !== 'ALL' && book.status !== criteria.status) {
        return false;
      }
      if (criteria.format !== 'ALL') {
        const methods = getBookReadingMethods(book);
        const matchesFormat =
          book.format === criteria.format || methods.some((m) => m.format === criteria.format);
        if (!matchesFormat) {
          return false;
        }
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
