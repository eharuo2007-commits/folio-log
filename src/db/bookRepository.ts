import { liveQuery } from 'dexie';
import type { Book, BookDraft } from '../types/book';
import { buildBookEntity, validateBookInput } from '../services/bookDomain';
import { db } from './database';
import { SAMPLE_BOOKS } from './sampleBooks';

export type ImportMode = 'MERGE' | 'OVERWRITE';

export function subscribeToBooks(
  onData: (books: Book[]) => void,
  onError?: (error: Error) => void,
): () => void {
  const observable = liveQuery(() => db.books.orderBy('updatedAt').reverse().toArray());
  const subscription = observable.subscribe({
    next: onData,
    error: (err: unknown) => {
      if (onError) {
        onError(err instanceof Error ? err : new Error('Falha ao ler banco local IndexedDB.'));
      }
    },
  });
  return () => subscription.unsubscribe();
}

export async function saveBook(draft: BookDraft): Promise<Book> {
  const entity = buildBookEntity(draft);
  await db.books.put(entity);
  return entity;
}

export async function updateBookProgress(bookId: string, nextPage: number): Promise<Book> {
  return db.transaction('rw', db.books, async () => {
    const existing = await db.books.get(bookId);
    if (!existing) {
      throw new Error('Livro não encontrado na biblioteca local.');
    }

    const updatedDraft: BookDraft = {
      ...existing,
      currentPage: nextPage,
    };

    const validation = validateBookInput(updatedDraft);
    if (!validation.valid) {
      throw new Error(
        validation.errors.currentPage ?? 'Valor de página inválido para este livro.',
      );
    }

    const updated: Book = {
      ...existing,
      currentPage: nextPage,
      updatedAt: new Date().toISOString(),
    };

    await db.books.put(updated);
    return updated;
  });
}

export async function deleteBookById(bookId: string): Promise<void> {
  await db.books.delete(bookId);
}

export async function loadSampleBooks(): Promise<number> {
  return db.transaction('rw', db.books, async () => {
    let addedCount = 0;
    for (const sample of SAMPLE_BOOKS) {
      const exists = await db.books.get(sample.id);
      if (!exists) {
        await db.books.put({
          ...sample,
          quotes: sample.quotes.map((q) => ({ ...q })),
        });
        addedCount += 1;
      }
    }
    return addedCount;
  });
}

export async function importBooksToLibrary(
  incomingBooks: readonly Book[],
  mode: ImportMode,
): Promise<{ imported: number; total: number }> {
  return db.transaction('rw', db.books, async () => {
    if (mode === 'OVERWRITE') {
      await db.books.clear();
      await db.books.bulkPut(incomingBooks.map((b) => ({ ...b, quotes: b.quotes.map((q) => ({ ...q })) })));
      const total = await db.books.count();
      return { imported: incomingBooks.length, total };
    }

    let imported = 0;
    for (const incoming of incomingBooks) {
      const existing = await db.books.get(incoming.id);
      if (!existing || incoming.updatedAt >= existing.updatedAt) {
        await db.books.put({
          ...incoming,
          quotes: incoming.quotes.map((q) => ({ ...q })),
        });
        imported += 1;
      }
    }

    const total = await db.books.count();
    return { imported, total };
  });
}
