import { useEffect, useState } from 'react';
import type { Book, BookDraft } from './types/book';
import {
  deleteBookById,
  importBooksToLibrary,
  importClippingsGroups,
  loadSampleBooks,
  saveBook,
  updateBookProgress,
  type ClippingsImportPlanItem,
  type ImportMode,
} from './db/bookRepository';
import { serializeLibraryBackup } from './services/backupService';
import { downloadTextFile } from './services/fileDownload';
import { generateBookMarkdown, toMarkdownFilename } from './services/markdownExport';
import { useBooks } from './services/useBooks';
import { ShelfView } from './components/ShelfView';
import { BookEditorView } from './components/BookEditorView';
import { BackupExportView } from './components/BackupExportView';
import styles from './App.module.css';

type ActiveTab = 'shelf' | 'editor' | 'backup';

export function App() {
  const { books, loading, error } = useBooks();
  const [activeTab, setActiveTab] = useState<ActiveTab>('shelf');
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const notify = (message: string) => {
    setStatusMessage(message);
  };

  useEffect(() => {
    if (!statusMessage) {
      return;
    }
    const timer = window.setTimeout(() => {
      setStatusMessage(null);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  const selectedBook: Book | null =
    selectedBookId !== null ? (books.find((b) => b.id === selectedBookId) ?? null) : null;

  const handleOpenBook = (bookId: string) => {
    setSelectedBookId(bookId);
    setActiveTab('editor');
  };

  const handleCreateNew = () => {
    setSelectedBookId(null);
    setActiveTab('editor');
  };

  const handleSaveBook = async (draft: BookDraft): Promise<Book> => {
    const saved = await saveBook(draft);
    notify(`"${saved.title}" salvo no banco local.`);
    return saved;
  };

  const handleQuickProgress = async (book: Book, delta: number): Promise<void> => {
    const nextPage = Math.min(book.totalPages, Math.max(0, book.currentPage + delta));
    const updated = await updateBookProgress(book.id, nextPage);
    notify(`${updated.title}: página ${updated.currentPage}/${updated.totalPages}.`);
  };

  const handleQuickSetPage = async (bookId: string, nextPage: number): Promise<void> => {
    const updated = await updateBookProgress(bookId, nextPage);
    notify(`${updated.title}: página ${updated.currentPage}/${updated.totalPages}.`);
  };

  const handleDeleteBook = async (bookId: string): Promise<void> => {
    const target = books.find((b) => b.id === bookId);
    await deleteBookById(bookId);
    setSelectedBookId(null);
    setActiveTab('shelf');
    notify(target ? `"${target.title}" removido da biblioteca.` : 'Livro removido.');
  };

  const handleExportBookMarkdown = (book: Book) => {
    const markdown = generateBookMarkdown(book);
    const filename = toMarkdownFilename(book);
    downloadTextFile(filename, markdown, 'text/markdown');
    notify(`Nota "${filename}" exportada para o Obsidian.`);
  };

  const handleExportJsonBackup = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `folio-log-backup-${dateStamp}.json`;
    const jsonContent = serializeLibraryBackup(books);
    downloadTextFile(filename, jsonContent, 'application/json');
    notify(`Backup "${filename}" gerado com ${books.length} livro(s).`);
  };

  const handleImportBooks = async (
    incomingBooks: readonly Book[],
    mode: ImportMode,
  ): Promise<void> => {
    const summary = await importBooksToLibrary(incomingBooks, mode);
    notify(
      mode === 'OVERWRITE'
        ? `Biblioteca substituída por ${summary.imported} livro(s).`
        : `Mesclagem concluída (${summary.imported} atualizado(s), ${summary.total} no total).`,
    );
    setActiveTab('shelf');
  };

  const handleImportClippings = async (
    items: readonly ClippingsImportPlanItem[],
    expandTotalPages: boolean,
  ): Promise<void> => {
    const summary = await importClippingsGroups(items, { expandTotalPages });
    const parts: string[] = [`${summary.addedQuotes} citação(ões) importada(s)`];
    if (summary.createdBooks > 0) {
      parts.push(`${summary.createdBooks} livro(s) criado(s)`);
    }
    if (summary.updatedBooks > 0) {
      parts.push(`${summary.updatedBooks} livro(s) atualizado(s)`);
    }
    if (summary.skippedDuplicates > 0) {
      parts.push(`${summary.skippedDuplicates} duplicata(s) ignorada(s)`);
    }
    if (summary.preservedPagesInNote > 0) {
      parts.push(`${summary.preservedPagesInNote} pág. salva(s) na nota`);
    }
    notify(`${parts.join(' · ')}.`);
    setActiveTab('shelf');
  };

  const handleLoadSamples = async (): Promise<void> => {
    const added = await loadSampleBooks();
    if (added > 0) {
      notify(`${added} livro(s) de exemplo adicionado(s) à estante.`);
    } else {
      notify('Os livros de exemplo já estão presentes na estante.');
    }
  };

  return (
    <div className={styles.appShell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.brandBlock}>
            <span className={styles.brandMark} aria-hidden="true">
              FL
            </span>
            <div>
              <h1 className={styles.brandTitle}>Folio Log</h1>
              <p className={styles.brandTagline}>
                Diário de leituras Local-First ·{' '}
                <span className={isOnline ? styles.onlineDot : styles.offlineDot}>
                  {isOnline ? 'Local + Offline pronto' : 'Modo Offline ativo'}
                </span>
              </p>
            </div>
          </div>

          <div className={styles.headerActions}>
            <button type="button" onClick={handleCreateNew} className={styles.newBookCta}>
              + Novo livro
            </button>
          </div>
        </div>

        <nav className={styles.desktopNav} aria-label="Navegação principal">
          <div className={styles.desktopNavInner}>
            <button
              type="button"
              onClick={() => setActiveTab('shelf')}
              aria-current={activeTab === 'shelf' ? 'page' : undefined}
              className={activeTab === 'shelf' ? styles.tabActive : styles.tab}
            >
              Estante ({books.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('editor')}
              aria-current={activeTab === 'editor' ? 'page' : undefined}
              className={activeTab === 'editor' ? styles.tabActive : styles.tab}
            >
              {selectedBook ? 'Ficha do Livro' : 'Novo Livro'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('backup')}
              aria-current={activeTab === 'backup' ? 'page' : undefined}
              className={activeTab === 'backup' ? styles.tabActive : styles.tab}
            >
              Backup & Obsidian
            </button>
          </div>
        </nav>
      </header>

      <main className={styles.main}>
        {error && (
          <div role="alert" className={styles.errorBanner}>
            Erro no armazenamento local: {error}
          </div>
        )}

        {statusMessage && (
          <div role="status" aria-live="polite" className={styles.toastBanner}>
            <span>{statusMessage}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label="Fechar aviso"
              className={styles.toastDismiss}
            >
              ×
            </button>
          </div>
        )}

        {activeTab === 'shelf' && (
          <ShelfView
            books={books}
            loading={loading}
            onSelectBook={handleOpenBook}
            onCreateNew={handleCreateNew}
            onQuickProgress={handleQuickProgress}
            onExportMarkdown={handleExportBookMarkdown}
            onLoadSamples={handleLoadSamples}
          />
        )}

        {activeTab === 'editor' && (
          <BookEditorView
            book={selectedBook}
            allBooks={books}
            onSelectBookId={setSelectedBookId}
            onSave={handleSaveBook}
            onQuickSetPage={handleQuickSetPage}
            onDelete={handleDeleteBook}
            onExportMarkdown={handleExportBookMarkdown}
          />
        )}

        {activeTab === 'backup' && (
          <BackupExportView
            books={books}
            onExportJsonBackup={handleExportJsonBackup}
            onImportBooks={handleImportBooks}
            onImportClippings={handleImportClippings}
            onExportBookMarkdown={handleExportBookMarkdown}
            onLoadSamples={handleLoadSamples}
          />
        )}
      </main>

      <nav className={styles.mobileNav} aria-label="Navegação inferior">
        <button
          type="button"
          onClick={() => setActiveTab('shelf')}
          aria-current={activeTab === 'shelf' ? 'page' : undefined}
          className={activeTab === 'shelf' ? styles.mobileTabActive : styles.mobileTab}
        >
          <span>Estante</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('editor')}
          aria-current={activeTab === 'editor' ? 'page' : undefined}
          className={activeTab === 'editor' ? styles.mobileTabActive : styles.mobileTab}
        >
          <span>{selectedBook ? 'Ficha' : 'Editor'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('backup')}
          aria-current={activeTab === 'backup' ? 'page' : undefined}
          className={activeTab === 'backup' ? styles.mobileTabActive : styles.mobileTab}
        >
          <span>Backup / MD</span>
        </button>
      </nav>
    </div>
  );
}
