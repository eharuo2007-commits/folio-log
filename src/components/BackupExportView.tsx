import { useId, useState, type ChangeEvent } from 'react';
import { FORMAT_LABELS, STATUS_LABELS, type Book } from '../types/book';
import type { ImportMode } from '../db/bookRepository';
import { parseAndValidateLibraryBackup } from '../services/backupService';
import { generateBookMarkdown, toMarkdownFilename } from '../services/markdownExport';
import { ConfirmDialog } from './ConfirmDialog';
import styles from './BackupExportView.module.css';

export interface BackupExportViewProps {
  books: readonly Book[];
  onExportJsonBackup: () => void;
  onImportBooks: (books: readonly Book[], mode: ImportMode) => Promise<void>;
  onExportBookMarkdown: (book: Book) => void;
  onLoadSamples: () => Promise<void>;
}

interface StagedBackup {
  filename: string;
  books: Book[];
  exportedAt?: string;
}

export function BackupExportView({
  books,
  onExportJsonBackup,
  onImportBooks,
  onExportBookMarkdown,
  onLoadSamples,
}: BackupExportViewProps) {
  const fileInputId = useId();
  const [stagedBackup, setStagedBackup] = useState<StagedBackup | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState<boolean>(false);
  const [previewBookId, setPreviewBookId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const totalQuotes = books.reduce((acc, b) => acc + b.quotes.length, 0);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setImportError(null);
    setStagedBackup(null);

    try {
      const rawText = await file.text();
      const validation = parseAndValidateLibraryBackup(rawText);
      if (!validation.ok) {
        setImportError(validation.error);
        return;
      }

      setStagedBackup({
        filename: file.name,
        books: validation.books,
        exportedAt: validation.exportedAt,
      });
    } catch {
      setImportError('Não foi possível ler o arquivo selecionado.');
    }
  };

  const executeImport = async (mode: ImportMode) => {
    if (!stagedBackup || isImporting) {
      return;
    }
    setIsImporting(true);
    try {
      await onImportBooks(stagedBackup.books, mode);
      setStagedBackup(null);
    } finally {
      setIsImporting(false);
      setConfirmOverwriteOpen(false);
    }
  };

  const handleCopyMarkdown = async (book: Book) => {
    const md = generateBookMarkdown(book);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(md);
      setCopiedId(book.id);
      setTimeout(() => {
        setCopiedId((current) => (current === book.id ? null : current));
      }, 2000);
    }
  };

  const previewBook = books.find((b) => b.id === previewBookId) ?? null;

  return (
    <div className={styles.container}>
      <section className={styles.card} aria-labelledby="backup-json-heading">
        <div className={styles.cardHeader}>
          <div>
            <h2 id="backup-json-heading" className={styles.cardTitle}>
              Backup Completo da Biblioteca (.json)
            </h2>
            <p className={styles.cardSubtitle}>
              Exporte ou restaure todos os seus livros, resenhas e citações entre Android e Windows.
              Atualmente há <strong>{books.length}</strong> livro(s) e{' '}
              <strong>{totalQuotes}</strong> citação(ões) salvos neste navegador.
            </p>
          </div>
          <button
            type="button"
            onClick={onExportJsonBackup}
            disabled={books.length === 0}
            className={styles.primaryBtn}
          >
            Baixar backup .json
          </button>
        </div>

        <div className={styles.importBox}>
          <label htmlFor={fileInputId} className={styles.fileLabel}>
            Validar e importar arquivo de backup (.json)
          </label>
          <input
            id={fileInputId}
            name="backupFile"
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleFileChange(e)}
            className={styles.fileInput}
          />
          <p className={styles.hint}>
            O arquivo será validado integralmente antes de qualquer alteração no banco local.
          </p>

          {importError && (
            <div role="alert" className={styles.alertError}>
              <strong>Arquivo recusado na validação:</strong> {importError}
            </div>
          )}

          {stagedBackup && (
            <div className={styles.stagedBox} role="region" aria-label="Backup validado pronto para importar">
              <div className={styles.stagedHeader}>
                <strong>Backup válido: {stagedBackup.filename}</strong>
                <span className={styles.stagedBadge}>
                  {stagedBackup.books.length} livro(s) verificado(s)
                </span>
              </div>
              {stagedBackup.exportedAt && (
                <p className={styles.stagedMeta}>
                  Exportado em: {new Date(stagedBackup.exportedAt).toLocaleString('pt-BR')}
                </p>
              )}
              {stagedBackup.books.length > 0 && (
                <ul className={styles.stagedList}>
                  {stagedBackup.books.slice(0, 5).map((b) => (
                    <li key={b.id}>
                      {b.title} — <span>{b.author}</span>
                    </li>
                  ))}
                  {stagedBackup.books.length > 5 && (
                    <li>...e mais {stagedBackup.books.length - 5} livro(s).</li>
                  )}
                </ul>
              )}
              <div className={styles.stagedActions}>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => void executeImport('MERGE')}
                  className={styles.primaryBtn}
                >
                  Mesclar com biblioteca atual
                </button>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => setConfirmOverwriteOpen(true)}
                  className={styles.dangerBtn}
                >
                  Sobrescrever biblioteca atual
                </button>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => setStagedBackup(null)}
                  className={styles.ghostBtn}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className={styles.card} aria-labelledby="obsidian-export-heading">
        <div className={styles.cardHeader}>
          <div>
            <h2 id="obsidian-export-heading" className={styles.cardTitle}>
              Exportar Ficha Individual para Obsidian (.md)
            </h2>
            <p className={styles.cardSubtitle}>
              Gera notas Markdown com frontmatter YAML limpo (`title`, `author`, `status`, `format`,
              `progress`, `rating`, `tags`), callout de resumo, resenha e blocos de citação.
            </p>
          </div>
        </div>

        {books.length === 0 ? (
          <p className={styles.emptyNotice}>
            Nenhum livro cadastrado ainda para exportar em Markdown.
          </p>
        ) : (
          <ul className={styles.bookExportList}>
            {books.map((book) => {
              const isPreviewing = previewBook?.id === book.id;
              return (
                <li key={book.id} className={styles.bookExportRow}>
                  <div className={styles.bookExportMain}>
                    <div className={styles.bookInfo}>
                      <strong className={styles.bookTitle}>{book.title}</strong>
                      <span className={styles.bookMeta}>
                        {book.author} · {STATUS_LABELS[book.status]} · {FORMAT_LABELS[book.format]} ·{' '}
                        <code>{toMarkdownFilename(book)}</code>
                      </span>
                    </div>
                    <div className={styles.rowActions}>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewBookId((prev) => (prev === book.id ? null : book.id))
                        }
                        aria-expanded={isPreviewing}
                        className={styles.secondaryBtn}
                      >
                        {isPreviewing ? 'Ocultar YAML/MD' : 'Ver YAML/MD'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyMarkdown(book)}
                        className={styles.secondaryBtn}
                      >
                        {copiedId === book.id ? 'Copiado!' : 'Copiar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onExportBookMarkdown(book)}
                        className={styles.primaryBtn}
                      >
                        Baixar .md
                      </button>
                    </div>
                  </div>

                  {isPreviewing && (
                    <pre className={styles.markdownCode}>
                      <code>{generateBookMarkdown(book)}</code>
                    </pre>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={styles.card} aria-labelledby="demo-data-heading">
        <div className={styles.cardHeader}>
          <div>
            <h2 id="demo-data-heading" className={styles.cardTitle}>
              Dados de Exemplo
            </h2>
            <p className={styles.cardSubtitle}>
              Adiciona 3 livros de demonstração (Xteink, Físico e Kindle) com resenhas e citações,
              preservando qualquer livro que você já tenha cadastrado.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onLoadSamples()}
            className={styles.secondaryBtn}
          >
            Carregar dados de exemplo
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmOverwriteOpen}
        title="Sobrescrever toda a biblioteca local?"
        description={`Isso apagará os ${books.length} livro(s) atualmente salvos neste navegador e os substituirá pelos ${stagedBackup?.books.length ?? 0} livro(s) do arquivo "${stagedBackup?.filename ?? ''}".`}
        confirmLabel="Sim, sobrescrever tudo"
        variant="danger"
        onConfirm={() => void executeImport('OVERWRITE')}
        onCancel={() => setConfirmOverwriteOpen(false)}
      />
    </div>
  );
}
