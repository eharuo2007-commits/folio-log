import Dexie, { type EntityTable } from 'dexie';
import type { Book } from '../types/book';
import { calculateProgressRatio } from '../services/bookDomain';

export class FolioLogDatabase extends Dexie {
  books!: EntityTable<Book, 'id'>;

  constructor() {
    super('FolioLogDB');

    this.version(1).stores({
      books: 'id, title, author, status, format, updatedAt',
    });

    this.version(2)
      .stores({
        books: 'id, title, author, status, format, updatedAt',
      })
      .upgrade((tx) => {
        return tx
          .table<Book, string>('books')
          .toCollection()
          .modify((book) => {
            if (!Array.isArray(book.readingMethods) || book.readingMethods.length === 0) {
              book.readingMethods = [
                {
                  id: 'primary',
                  format: book.format,
                  totalPages: book.totalPages,
                  currentPage: book.currentPage,
                },
              ];
            }
            if (typeof book.progressRatio !== 'number' || !Number.isFinite(book.progressRatio)) {
              const primary = book.readingMethods[0];
              book.progressRatio = calculateProgressRatio(primary.currentPage, primary.totalPages);
            }
          });
      });
  }
}

export const db = new FolioLogDatabase();
