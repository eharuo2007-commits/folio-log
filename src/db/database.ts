import Dexie, { type EntityTable } from 'dexie';
import type { Book } from '../types/book';

export class FolioLogDatabase extends Dexie {
  books!: EntityTable<Book, 'id'>;

  constructor() {
    super('FolioLogDB');

    this.version(1).stores({
      books: 'id, title, author, status, format, updatedAt',
    });
  }
}

export const db = new FolioLogDatabase();
