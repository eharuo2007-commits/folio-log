import { useId, useState } from 'react';
import {
  BOOK_FORMATS,
  BOOK_STATUSES,
  FORMAT_LABELS,
  STATUS_LABELS,
  type Book,
  type BookFormat,
  type BookStatus,
} from '../types/book';
import {
  calculateProgressPercentFromRatio,
  filterBooks,
  getBookProgressRatio,
  getBookReadingMethods,
} from '../services/bookDomain';
import { BookCover } from './BookCover';
import styles from './ShelfView.module.css';

export interface ShelfViewProps {
  books: readonly Book[];
  loading: boolean;
  onSelectBook: (bookId: string) => void;
  onCreateNew: () => void;
  onQuickProgress: (book: Book, delta: number, methodId?: string) => Promise<void>;
  onExportMarkdown: (book: Book) => void;
  onLoadSamples: () => Promise<void>;
}

const STATUS_BADGE_CLASS: Record<BookStatus, string> = {
  READING: styles.statusReading,
  WANT_TO_READ: styles.statusWant,
  FINISHED: styles.statusFinished,
  PAUSED: styles.statusPaused,
};

export function ShelfView({
  books,
  loading,
  onSelectBook,
  onCreateNew,
  onQuickProgress,
  onExportMarkdown,
  onLoadSamples,
}: ShelfViewProps) {
  const searchId = useId();
  const [query, setQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<BookStatus | 'ALL'>('ALL');
  const [formatFilter, setFormatFilter] = useState<BookFormat | 'ALL'>('ALL');

  const filteredBooks = filterBooks(books, {
    query,
    status: statusFilter,
    format: formatFilter,
  });

  const readingCount = books.filter((b) => b.status === 'READING').length;
  const finishedCount = books.filter((b) => b.status === 'FINISHED').length;
  const totalPagesRead = books.reduce((sum, b) => sum + b.currentPage, 0);
  const hasActiveFilters = query.trim().length > 0 || statusFilter !== 'ALL' || formatFilter !== 'ALL';

  const resetFilters = () => {
    setQuery('');
    setStatusFilter('ALL');
    setFormatFilter('ALL');
  };

  if (loading) {
    return (
      <section className={styles.emptyCard} aria-busy="true">
        <p className={styles.emptySubtitle}>Carregando biblioteca local do IndexedDB...</p>
      </section>
    );
  }

  return (
    <div className={styles.container}>
      <section className={styles.statsGrid} aria-label="Resumo da estante">
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Na estante</span>
          <strong className={styles.statValue}>{books.length}</strong>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Lendo agora</span>
          <strong className={styles.statValue}>{readingCount}</strong>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Concluídos</span>
          <strong className={styles.statValue}>{finishedCount}</strong>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Páginas lidas</span>
          <strong className={styles.statValue}>{totalPagesRead.toLocaleString('pt-BR')}</strong>
        </div>
      </section>

      <search className={styles.filterPanel} aria-label="Buscar e filtrar livros">
        <div className={styles.searchField}>
          <label htmlFor={searchId} className={styles.fieldLabel}>
            Buscar por título ou autoria
          </label>
          <input
            id={searchId}
            name="query"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ex.: Ursula Le Guin, Ficções..."
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            className={styles.searchInput}
          />
        </div>

        <div className={styles.filterGroups}>
          <fieldset className={styles.chipFieldset}>
            <legend className={styles.fieldLabel}>Status</legend>
            <div className={styles.chipRow}>
              <button
                type="button"
                aria-pressed={statusFilter === 'ALL'}
                onClick={() => setStatusFilter('ALL')}
                className={statusFilter === 'ALL' ? styles.chipActive : styles.chip}
              >
                Todos
              </button>
              {BOOK_STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={statusFilter === st}
                  onClick={() => setStatusFilter(st)}
                  className={statusFilter === st ? styles.chipActive : styles.chip}
                >
                  {STATUS_LABELS[st]}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className={styles.chipFieldset}>
            <legend className={styles.fieldLabel}>Formato</legend>
            <div className={styles.chipRow}>
              <button
                type="button"
                aria-pressed={formatFilter === 'ALL'}
                onClick={() => setFormatFilter('ALL')}
                className={formatFilter === 'ALL' ? styles.chipActive : styles.chip}
              >
                Todos
              </button>
              {BOOK_FORMATS.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  aria-pressed={formatFilter === fmt}
                  onClick={() => setFormatFilter(fmt)}
                  className={formatFilter === fmt ? styles.chipActive : styles.chip}
                >
                  {FORMAT_LABELS[fmt]}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        {hasActiveFilters && (
          <div className={styles.filterFooter}>
            <span className={styles.resultCount}>
              Exibindo {filteredBooks.length} de {books.length} livros
            </span>
            <button type="button" onClick={resetFilters} className={styles.clearBtn}>
              Limpar filtros
            </button>
          </div>
        )}
      </search>

      {books.length === 0 ? (
        <section className={styles.emptyCard} aria-label="Estante vazia">
          <h2 className={styles.emptyTitle}>Sua estante local está pronta</h2>
          <p className={styles.emptySubtitle}>
            Todos os livros, resenhas em Markdown e citações ficam salvos offline no IndexedDB do seu
            dispositivo, sem depender de nuvem paga ou login.
          </p>
          <div className={styles.emptyActions}>
            <button type="button" onClick={onCreateNew} className={styles.primaryBtn}>
              + Cadastrar primeiro livro
            </button>
            <button type="button" onClick={() => void onLoadSamples()} className={styles.secondaryBtn}>
              Carregar dados de exemplo
            </button>
          </div>
        </section>
      ) : filteredBooks.length === 0 ? (
        <section className={styles.emptyCard}>
          <h2 className={styles.emptyTitle}>Nenhum livro corresponde aos filtros</h2>
          <p className={styles.emptySubtitle}>
            Tente ajustar o termo pesquisado ou limpar os filtros de status e formato.
          </p>
          <div className={styles.emptyActions}>
            <button type="button" onClick={resetFilters} className={styles.secondaryBtn}>
              Limpar filtros
            </button>
          </div>
        </section>
      ) : (
        <section className={styles.cardsGrid} aria-label="Livros na estante">
          {filteredBooks.map((book) => {
            const methods = getBookReadingMethods(book);
            const ratio = getBookProgressRatio(book);
            const percent = calculateProgressPercentFromRatio(ratio);
            const canAdvance = book.currentPage < book.totalPages;
            const uniqueFormats = Array.from(new Set(methods.map((m) => m.format)));

            return (
              <article key={book.id} className={styles.bookCard}>
                <div className={styles.cardMain}>
                  <button
                    type="button"
                    onClick={() => onSelectBook(book.id)}
                    className={styles.coverButton}
                    aria-label={`Abrir ficha de ${book.title}`}
                  >
                    <BookCover src={book.coverImage} title={book.title} variant="shelf" />
                  </button>

                  <div className={styles.cardDetails}>
                    <div className={styles.cardTop}>
                      <div className={styles.badges}>
                        <span className={`${styles.statusBadge} ${STATUS_BADGE_CLASS[book.status]}`}>
                          {STATUS_LABELS[book.status]}
                        </span>
                        {uniqueFormats.map((fmt) => (
                          <span key={fmt} className={styles.formatBadge}>
                            {FORMAT_LABELS[fmt]}
                          </span>
                        ))}
                      </div>
                      {book.rating !== undefined && (
                        <span className={styles.ratingBadge} aria-label={`Nota ${book.rating} de 5`}>
                          ★ {book.rating}/5
                        </span>
                      )}
                    </div>

                    <div className={styles.cardHeading}>
                      <h2 className={styles.bookTitle}>
                        <button
                          type="button"
                          onClick={() => onSelectBook(book.id)}
                          className={styles.titleLink}
                        >
                          {book.title}
                        </button>
                      </h2>
                      <p className={styles.bookAuthor}>{book.author}</p>
                    </div>
                  </div>
                </div>

                <div className={styles.progressBlock}>
                  <div className={styles.progressMeta}>
                    <span>
                      {book.currentPage} / {book.totalPages} pág.
                    </span>
                    <strong>{percent}%</strong>
                  </div>
                  <progress
                    className={styles.progressBar}
                    max={100}
                    value={percent}
                    aria-label={`Progresso de ${book.title}: ${percent}%`}
                  >
                    {percent}%
                  </progress>
                  {methods.length > 1 && (
                    <div className={styles.syncedMethodsRow} aria-label="Páginas sincronizadas">
                      {methods.map((method) => (
                        <span key={method.id} className={styles.syncedPill}>
                          {method.label || FORMAT_LABELS[method.format]}: {method.currentPage}/
                          {method.totalPages}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className={styles.cardMetaRow}>
                  <span>
                    {book.quotes.length}{' '}
                    {book.quotes.length === 1 ? 'citação' : 'citações'}
                  </span>
                  {book.review.trim().length > 0 && <span>Resenha MD</span>}
                </div>

                <div className={styles.cardActions}>
                  <button
                    type="button"
                    onClick={() => onSelectBook(book.id)}
                    className={styles.cardActionPrimary}
                  >
                    Abrir ficha
                  </button>
                  <button
                    type="button"
                    disabled={!canAdvance}
                    onClick={() => void onQuickProgress(book, 10)}
                    className={styles.cardActionBtn}
                    title="Avançar 10 páginas"
                  >
                    +10 pág.
                  </button>
                  <button
                    type="button"
                    onClick={() => onExportMarkdown(book)}
                    className={styles.cardActionBtn}
                    title="Exportar nota Markdown para Obsidian"
                  >
                    .md
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
