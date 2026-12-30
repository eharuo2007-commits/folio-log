export const BOOK_STATUSES = ['WANT_TO_READ', 'READING', 'FINISHED', 'PAUSED'] as const;
export type BookStatus = (typeof BOOK_STATUSES)[number];

export const BOOK_FORMATS = ['KINDLE', 'XTEINK', 'PHYSICAL', 'OTHER'] as const;
export type BookFormat = (typeof BOOK_FORMATS)[number];

export type BookRating = 1 | 2 | 3 | 4 | 5;

export interface BookQuote {
  id: string;
  text: string;
  page?: number;
  note?: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  totalPages: number;
  currentPage: number;
  status: BookStatus;
  format: BookFormat;
  rating?: BookRating;
  startDate?: string;
  endDate?: string;
  review: string;
  quotes: BookQuote[];
  coverImage?: string;
  updatedAt: string;
}

export interface BookDraft {
  id?: string;
  title: string;
  author: string;
  totalPages: number;
  currentPage: number;
  status: BookStatus;
  format: BookFormat;
  rating?: number;
  startDate?: string;
  endDate?: string;
  review: string;
  quotes: BookQuote[];
  coverImage?: string;
}

export type BookFieldKey =
  | 'title'
  | 'author'
  | 'totalPages'
  | 'currentPage'
  | 'status'
  | 'format'
  | 'rating'
  | 'startDate'
  | 'endDate'
  | 'quotes'
  | 'coverImage';

export type BookValidationErrors = Partial<Record<BookFieldKey, string>>;

export interface BookValidationResult {
  valid: boolean;
  errors: BookValidationErrors;
}

export interface BookFilterCriteria {
  query: string;
  status: BookStatus | 'ALL';
  format: BookFormat | 'ALL';
}

export interface LibraryBackupEnvelope {
  app: 'folio-log';
  version: 1;
  exportedAt: string;
  books: Book[];
}

export const STATUS_LABELS: Record<BookStatus, string> = {
  WANT_TO_READ: 'Quero ler',
  READING: 'Lendo',
  FINISHED: 'Concluído',
  PAUSED: 'Pausado',
};

export const FORMAT_LABELS: Record<BookFormat, string> = {
  KINDLE: 'Kindle',
  XTEINK: 'Xteink',
  PHYSICAL: 'Físico',
  OTHER: 'Outro',
};
