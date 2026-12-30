import { useEffect, useState } from 'react';
import type { Book } from '../types/book';
import { subscribeToBooks } from '../db/bookRepository';

export interface UseBooksState {
  books: Book[];
  loading: boolean;
  error: string | null;
}

export function useBooks(): UseBooksState {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToBooks(
      (nextBooks) => {
        setBooks(nextBooks);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      },
    );

    return unsubscribe;
  }, []);

  return { books, loading, error };
}
