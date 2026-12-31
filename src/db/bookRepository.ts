import { liveQuery } from 'dexie';
import type { Book, BookDraft, BookFormat } from '../types/book';
import { buildBookEntity, validateBookInput } from '../services/bookDomain';
import {
  createBookFromClippingsGroup,
  mergeClippingsIntoBook,
  type ParsedClippingsBookGroup,
} from '../services/clippingsService';
import { db } from './database';
import { SAMPLE_BOOKS } from './sampleBooks';

export type ImportMode = 'MERGE' | 'OVERWRITE';

export interface ClippingsImportPlanItem {
  group: ParsedClippingsBookGroup;
  targetBookId: string | null;
  newBookFormat: BookFormat;
}

export interface ClippingsImportSummary {
  updatedBooks: number;
  createdBooks: number;
  addedQuotes: number;
  skippedDuplicates: number;
  preservedPagesInNote: number;
}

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

export async function importClippingsGroups(
  items: readonly ClippingsImportPlanItem[],
  options: { expandTotalPages?: boolean } = {},
): Promise<ClippingsImportSummary> {
  return db.transaction('rw', db.books, async () => {
    const nowIso = new Date().toISOString();
    let updatedBooks = 0;
    let createdBooks = 0;
    let addedQuotes = 0;
    let skippedDuplicates = 0;
    let preservedPagesInNote = 0;

    for (const item of items) {
      if (item.targetBookId !== null) {
        const existing = await db.books.get(item.targetBookId);
        if (existing) {
          const result = mergeClippingsIntoBook(existing, item.group.entries, {
            expandTotalPages: options.expandTotalPages ?? false,
            nowIso,
          });
          await db.books.put(result.book);
          updatedBooks += 1;
          addedQuotes += result.addedCount;
          skippedDuplicates += result.skippedDuplicates;
          preservedPagesInNote += result.preservedPageInNoteCount;
          continue;
        }
      }

      const created = createBookFromClippingsGroup(item.group, item.newBookFormat, nowIso);
      await db.books.put(created);
      createdBooks += 1;
      addedQuotes += created.quotes.length;
    }

    return {
      updatedBooks,
      createdBooks,
      addedQuotes,
      skippedDuplicates,
      preservedPagesInNote,
    };
  });
}
