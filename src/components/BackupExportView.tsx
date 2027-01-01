import { useId, useState, type ChangeEvent } from 'react';
import {
  BOOK_FORMATS,
  FORMAT_LABELS,
  STATUS_LABELS,
  type Book,
  type BookFormat,
} from '../types/book';
import type { ClippingsImportPlanItem, ImportMode } from '../db/bookRepository';
import type { CloudSyncController } from '../services/useCloudSync';
import { parseAndValidateLibraryBackup } from '../services/backupService';
import {
  findMatchingBook,
  parseClippingsFile,
  type ClippingsFormat,
  type ParsedClippingsBookGroup,
} from '../services/clippingsService';
import { generateBookMarkdown, toMarkdownFilename } from '../services/markdownExport';
import { ConfirmDialog } from './ConfirmDialog';
import { GoogleDriveSyncCard } from './GoogleDriveSyncCard';
import styles from './BackupExportView.module.css';

export interface BackupExportViewProps {
  books: readonly Book[];
  isOnline: boolean;
  cloudSync: CloudSyncController;
  onExportJsonBackup: () => void;
  onImportBooks: (books: readonly Book[], mode: ImportMode) => Promise<void>;
  onImportClippings: (
    items: readonly ClippingsImportPlanItem[],
    expandTotalPages: boolean,
  ) => Promise<void>;
  onExportBookMarkdown: (book: Book) => void;
  onLoadSamples: () => Promise<void>;
}

interface StagedBackup {
  filename: string;
  books: Book[];
  exportedAt?: string;
}

interface StagedClippingRow {
  group: ParsedClippingsBookGroup;
  selected: boolean;
  targetBookId: string; // '__NEW__' ou id existente
  newBookFormat: BookFormat;
}

interface StagedClippings {
  filename: string;
  format: ClippingsFormat;
  rows: StagedClippingRow[];
}

export function BackupExportView({
  books,
  isOnline,
  cloudSync,
  onExportJsonBackup,
  onImportBooks,
  onImportClippings,
  onExportBookMarkdown,
  onLoadSamples,
}: BackupExportViewProps) {
  const fileInputId = useId();
  const clippingsInputId = useId();
  const [stagedBackup, setStagedBackup] = useState<StagedBackup | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState<boolean>(false);

  const [stagedClippings, setStagedClippings] = useState<StagedClippings | null>(null);
  const [clippingsError, setClippingsError] = useState<string | null>(null);
  const [isImportingClippings, setIsImportingClippings] = useState<boolean>(false);
  const [expandTotalPages, setExpandTotalPages] = useState<boolean>(false);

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

  const handleClippingsFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setClippingsError(null);
    setStagedClippings(null);

    try {
      const rawText = await file.text();
      const parsed = parseClippingsFile(rawText);
      if (!parsed.ok) {
        setClippingsError(parsed.error);
        return;
      }

      const defaultFormat: BookFormat =
        parsed.format === 'MARKDOWN_NOTES' ? 'XTEINK' : 'KINDLE';

      const rows: StagedClippingRow[] = parsed.groups.map((group) => {
        const matched = findMatchingBook(group, books);
        return {
          group,
          selected: true,
          targetBookId: matched ? matched.id : '__NEW__',
          newBookFormat: defaultFormat,
        };
      });

      setStagedClippings({
        filename: file.name,
        format: parsed.format,
        rows,
      });
    } catch {
      setClippingsError('Não foi possível ler o arquivo de destaques selecionado.');
    }
  };

  const updateClippingsRow = (
    groupKey: string,
    patch: Partial<Pick<StagedClippingRow, 'selected' | 'targetBookId' | 'newBookFormat'>>,
  ) => {
    setStagedClippings((prev) => {
      if (!prev) {
        return null;
      }
      return {
        ...prev,
        rows: prev.rows.map((row) =>
          row.group.key === groupKey ? { ...row, ...patch } : row,
        ),
      };
    });
  };

  const handleConfirmClippingsImport = async () => {
    if (!stagedClippings || isImportingClippings) {
      return;
    }
    const selectedRows = stagedClippings.rows.filter((row) => row.selected);
    if (selectedRows.length === 0) {
      return;
    }

    const plan: ClippingsImportPlanItem[] = selectedRows.map((row) => ({
      group: row.group,
      targetBookId: row.targetBookId === '__NEW__' ? null : row.targetBookId,
      newBookFormat: row.newBookFormat,
    }));

    setIsImportingClippings(true);
    try {
      await onImportClippings(plan, expandTotalPages);
      setStagedClippings(null);
      setExpandTotalPages(false);
    } finally {
      setIsImportingClippings(false);
    }
  };

  const selectedClippingsCount =
    stagedClippings?.rows.filter((row) => row.selected).length ?? 0;

  const previewBook = books.find((b) => b.id === previewBookId) ?? null;

  return (
    <div className={styles.container}>
      <GoogleDriveSyncCard isOnline={isOnline} cloudSync={cloudSync} />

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

      <section className={styles.card} aria-labelledby="clippings-import-heading">
        <div className={styles.cardHeader}>
          <div>
            <h2 id="clippings-import-heading" className={styles.cardTitle}>
              Importar Destaques do E-reader (My Clippings / Markdown)
            </h2>
            <p className={styles.cardSubtitle}>
              Aceita arquivos <code>My Clippings.txt</code> (blocos com <code>==========</code>,
              múltiplos livros e capítulos) e exportações <code>.md</code> (
              <code># Título</code>, <code>## Capítulo</code>, <code>### Page N @ data</code> e
              notas após <code>---</code>). Citações duplicadas são ignoradas automaticamente.
            </p>
          </div>
        </div>

        <div className={styles.importBox}>
          <label htmlFor={clippingsInputId} className={styles.fileLabel}>
            Selecionar arquivo de destaques (.txt ou .md)
          </label>
          <input
            id={clippingsInputId}
            name="clippingsFile"
            type="file"
            accept=".txt,.md,text/plain,text/markdown"
            onChange={(e) => void handleClippingsFileChange(e)}
            className={styles.fileInput}
          />
          <p className={styles.hint}>
            Os livros encontrados serão agrupados para você revisar o destino antes de salvar.
          </p>

          {clippingsError && (
            <div role="alert" className={styles.alertError}>
              <strong>Não foi possível importar:</strong> {clippingsError}
            </div>
          )}

          {stagedClippings && (
            <div
              className={styles.stagedBox}
              role="region"
              aria-label="Destaques detectados prontos para importar"
            >
              <div className={styles.stagedHeader}>
                <strong>{stagedClippings.filename}</strong>
                <span className={styles.stagedBadge}>
                  {stagedClippings.format === 'CLIPPINGS_TXT'
                    ? 'My Clippings (.txt)'
                    : 'Markdown de e-reader (.md)'}{' '}
                  · {stagedClippings.rows.length} livro(s)
                </span>
              </div>

              <ul className={styles.clippingsList}>
                {stagedClippings.rows.map((row) => (
                  <li key={row.group.key} className={styles.clippingsRow}>
                    <label className={styles.clippingsCheck}>
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) =>
                          updateClippingsRow(row.group.key, { selected: e.target.checked })
                        }
                      />
                      <span className={styles.clippingsInfo}>
                        <strong>{row.group.title}</strong>
                        <span>
                          {row.group.author} · {row.group.entries.length}{' '}
                          {row.group.entries.length === 1 ? 'destaque' : 'destaques'}
                          {row.group.maxPage > 0 ? ` · máx. pág. ${row.group.maxPage}` : ''}
                        </span>
                      </span>
                    </label>

                    <div className={styles.clippingsControls}>
                      <select
                        aria-label={`Destino para ${row.group.title}`}
                        value={row.targetBookId}
                        disabled={!row.selected}
                        onChange={(e) =>
                          updateClippingsRow(row.group.key, { targetBookId: e.target.value })
                        }
                        className={styles.compactSelect}
                      >
                        <option value="__NEW__">+ Criar novo livro na estante</option>
                        {books.map((book) => (
                          <option key={book.id} value={book.id}>
                            Mesclar em: {book.title}
                          </option>
                        ))}
                      </select>

                      {row.targetBookId === '__NEW__' && (
                        <select
                          aria-label={`Formato do novo livro ${row.group.title}`}
                          value={row.newBookFormat}
                          disabled={!row.selected}
                          onChange={(e) =>
                            updateClippingsRow(row.group.key, {
                              newBookFormat: e.target.value as BookFormat,
                            })
                          }
                          className={styles.compactSelect}
                        >
                          {BOOK_FORMATS.map((fmt) => (
                            <option key={fmt} value={fmt}>
                              {FORMAT_LABELS[fmt]}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              <label className={styles.optionCheckbox}>
                <input
                  type="checkbox"
                  checked={expandTotalPages}
                  onChange={(e) => setExpandTotalPages(e.target.checked)}
                />
                <span>
                  Ajustar total de páginas automaticamente se alguma citação ultrapassar o limite
                  do livro existente (caso contrário, a página original é preservada na nota).
                </span>
              </label>

              <div className={styles.stagedActions}>
                <button
                  type="button"
                  disabled={isImportingClippings || selectedClippingsCount === 0}
                  onClick={() => void handleConfirmClippingsImport()}
                  className={styles.primaryBtn}
                >
                  {isImportingClippings
                    ? 'Importando...'
                    : `Importar destaques (${selectedClippingsCount})`}
                </button>
                <button
                  type="button"
                  disabled={isImportingClippings}
                  onClick={() => setStagedClippings(null)}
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
