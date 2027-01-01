import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BOOK_FORMATS,
  BOOK_STATUSES,
  FORMAT_LABELS,
  STATUS_LABELS,
  type Book,
  type BookDraft,
  type BookFieldKey,
  type BookFormat,
  type BookQuote,
  type BookStatus,
  type BookValidationErrors,
  type ReadingMethod,
} from '../types/book';
import {
  calculateProgressPercentFromRatio,
  calculateProgressRatio,
  createUuid,
  getBookProgressRatio,
  getBookReadingMethods,
  pageFromProgressRatio,
  validateBookInput,
} from '../services/bookDomain';
import {
  isValidCoverImageValue,
  processCoverImageFile,
} from '../services/coverImageService';
import { BookCover } from './BookCover';
import { ConfirmDialog } from './ConfirmDialog';
import { MarkdownView } from './MarkdownView';
import styles from './BookEditorView.module.css';

export interface BookEditorViewProps {
  book: Book | null;
  allBooks: readonly Book[];
  onSelectBookId: (bookId: string | null) => void;
  onSave: (draft: BookDraft) => Promise<Book>;
  onQuickSetPage: (bookId: string, nextPage: number, methodId?: string) => Promise<void>;
  onDelete: (bookId: string) => Promise<void>;
  onExportMarkdown: (book: Book) => void;
}

interface ReadingMethodFormItem {
  id: string;
  format: BookFormat;
  label: string;
  totalPages: string;
  currentPage: string;
}

interface FormState {
  title: string;
  author: string;
  status: BookStatus;
  readingMethods: ReadingMethodFormItem[];
  progressRatio: number;
  rating: string;
  startDate: string;
  endDate: string;
  review: string;
  quotes: BookQuote[];
  coverImage: string;
}

function bookToFormState(book: Book | null): FormState {
  if (!book) {
    return {
      title: '',
      author: '',
      status: 'WANT_TO_READ',
      readingMethods: [
        {
          id: 'primary',
          format: 'KINDLE',
          label: '',
          totalPages: '300',
          currentPage: '0',
        },
      ],
      progressRatio: 0,
      rating: '',
      startDate: '',
      endDate: '',
      review: '',
      quotes: [],
      coverImage: '',
    };
  }

  const methods = getBookReadingMethods(book);
  return {
    title: book.title,
    author: book.author,
    status: book.status,
    readingMethods: methods.map((m) => ({
      id: m.id,
      format: m.format,
      label: m.label ?? '',
      totalPages: String(m.totalPages),
      currentPage: String(m.currentPage),
    })),
    progressRatio: getBookProgressRatio(book),
    rating: book.rating !== undefined ? String(book.rating) : '',
    startDate: book.startDate ?? '',
    endDate: book.endDate ?? '',
    review: book.review,
    quotes: book.quotes.map((q) => ({ ...q })),
    coverImage: book.coverImage ?? '',
  };
}

function parseIntStrict(raw: string): number {
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    return Number.NaN;
  }
  return Number.parseInt(trimmed, 10);
}

export function BookEditorView({
  book,
  allBooks,
  onSelectBookId,
  onSave,
  onQuickSetPage,
  onDelete,
  onExportMarkdown,
}: BookEditorViewProps) {
  const baseId = useId();
  const formRef = useRef<HTMLFormElement | null>(null);

  const [form, setForm] = useState<FormState>(() => bookToFormState(book));
  const [errors, setErrors] = useState<BookValidationErrors>({});
  const [reviewTab, setReviewTab] = useState<'edit' | 'preview'>('edit');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState<boolean>(false);

  const [quoteText, setQuoteText] = useState<string>('');
  const [quotePage, setQuotePage] = useState<string>('');
  const [quoteNote, setQuoteNote] = useState<string>('');
  const [quoteFormError, setQuoteFormError] = useState<string | null>(null);

  const [isProcessingCover, setIsProcessingCover] = useState<boolean>(false);
  const [coverFeedback, setCoverFeedback] = useState<string | null>(null);
  const [activeQuickMethodId, setActiveQuickMethodId] = useState<string>('primary');

  useEffect(() => {
    setForm(bookToFormState(book));
    setErrors({});
    setQuoteText('');
    setQuotePage('');
    setQuoteNote('');
    setQuoteFormError(null);
    setIsProcessingCover(false);
    setCoverFeedback(null);
    const methods = book ? getBookReadingMethods(book) : [];
    setActiveQuickMethodId(methods[0]?.id ?? 'primary');
  }, [book]);

  const toDraft = (state: FormState): BookDraft => {
    const ratingVal = state.rating === '' ? undefined : parseIntStrict(state.rating);
    const parsedMethods: ReadingMethod[] = state.readingMethods.map((m) => ({
      id: m.id,
      format: m.format,
      ...(m.label.trim().length > 0 ? { label: m.label.trim() } : {}),
      totalPages: parseIntStrict(m.totalPages),
      currentPage: parseIntStrict(m.currentPage),
    }));
    const primary = parsedMethods[0] ?? {
      id: 'primary',
      format: 'KINDLE' as BookFormat,
      totalPages: Number.NaN,
      currentPage: Number.NaN,
    };

    return {
      id: book?.id,
      title: state.title,
      author: state.author,
      totalPages: primary.totalPages,
      currentPage: primary.currentPage,
      status: state.status,
      format: primary.format,
      readingMethods: parsedMethods,
      progressRatio: state.progressRatio,
      rating: ratingVal,
      startDate: state.startDate,
      endDate: state.endDate,
      review: state.review,
      quotes: state.quotes,
      coverImage: state.coverImage,
    };
  };

  const clearFieldError = (field: BookFieldKey) => {
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleFieldBlur = (field: BookFieldKey) => {
    const validation = validateBookInput(toDraft(form));
    const fieldMessage = validation.errors[field];
    setErrors((prev) => {
      const next = { ...prev };
      if (fieldMessage) {
        next[field] = fieldMessage;
      } else {
        delete next[field];
      }
      return next;
    });
  };

  const maxTotalPagesNum = form.readingMethods.reduce((max, method) => {
    const total = parseIntStrict(method.totalPages);
    return Number.isInteger(total) && total > max ? total : max;
  }, 0);
  const livePercent = calculateProgressPercentFromRatio(form.progressRatio);

  const savedMethods = book ? getBookReadingMethods(book) : [];
  const activeSavedMethod =
    savedMethods.find((m) => m.id === activeQuickMethodId) ?? savedMethods[0];

  const handleQuickStep = async (delta: number) => {
    if (!book || !activeSavedMethod) {
      return;
    }
    const nextPage = Math.min(
      activeSavedMethod.totalPages,
      Math.max(0, activeSavedMethod.currentPage + delta),
    );
    if (nextPage === activeSavedMethod.currentPage) {
      return;
    }
    await onQuickSetPage(book.id, nextPage, activeSavedMethod.id);
  };

  const handleMarkFinishedToday = () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    setForm((prev) => ({
      ...prev,
      progressRatio: 1,
      readingMethods: prev.readingMethods.map((m) => ({
        ...m,
        currentPage: m.totalPages,
      })),
      status: 'FINISHED',
      endDate: prev.endDate.trim().length > 0 ? prev.endDate : todayIso,
    }));
    clearFieldError('readingMethods');
    clearFieldError('currentPage');
  };

  const handleMethodCurrentPageChange = (methodId: string, rawValue: string) => {
    setForm((prev) => {
      const target = prev.readingMethods.find((m) => m.id === methodId);
      if (!target) {
        return prev;
      }
      const parsedPage = parseIntStrict(rawValue);
      const parsedTotal = parseIntStrict(target.totalPages);

      if (
        Number.isInteger(parsedPage) &&
        Number.isInteger(parsedTotal) &&
        parsedTotal >= 1 &&
        parsedPage >= 0 &&
        parsedPage <= parsedTotal
      ) {
        const nextRatio = calculateProgressRatio(parsedPage, parsedTotal);
        return {
          ...prev,
          progressRatio: nextRatio,
          readingMethods: prev.readingMethods.map((m) => {
            if (m.id === methodId) {
              return { ...m, currentPage: rawValue };
            }
            const otherTotal = parseIntStrict(m.totalPages);
            if (Number.isInteger(otherTotal) && otherTotal >= 1) {
              return {
                ...m,
                currentPage: String(pageFromProgressRatio(nextRatio, otherTotal)),
              };
            }
            return m;
          }),
        };
      }

      return {
        ...prev,
        readingMethods: prev.readingMethods.map((m) =>
          m.id === methodId ? { ...m, currentPage: rawValue } : m,
        ),
      };
    });
    clearFieldError('readingMethods');
    clearFieldError('currentPage');
  };

  const handleMethodTotalPagesChange = (methodId: string, rawValue: string) => {
    setForm((prev) => {
      const parsedTotal = parseIntStrict(rawValue);
      const isMulti = prev.readingMethods.length > 1;
      const updatedMethods = prev.readingMethods.map((m) => {
        if (m.id !== methodId) {
          return m;
        }
        if (Number.isInteger(parsedTotal) && parsedTotal >= 1 && isMulti) {
          return {
            ...m,
            totalPages: rawValue,
            currentPage: String(pageFromProgressRatio(prev.progressRatio, parsedTotal)),
          };
        }
        return { ...m, totalPages: rawValue };
      });

      let nextRatio = prev.progressRatio;
      if (!isMulti && updatedMethods[0]) {
        const cur = parseIntStrict(updatedMethods[0].currentPage);
        if (Number.isInteger(cur) && Number.isInteger(parsedTotal) && parsedTotal >= 1) {
          nextRatio = calculateProgressRatio(cur, parsedTotal);
        }
      }

      return {
        ...prev,
        progressRatio: nextRatio,
        readingMethods: updatedMethods,
      };
    });
    clearFieldError('readingMethods');
    clearFieldError('totalPages');
    clearFieldError('currentPage');
  };

  const handleAddReadingMethod = () => {
    setForm((prev) => {
      const usedFormats = new Set(prev.readingMethods.map((m) => m.format));
      const nextFormat =
        BOOK_FORMATS.find((fmt) => !usedFormats.has(fmt)) ?? 'OTHER';
      const baseTotal = parseIntStrict(prev.readingMethods[0]?.totalPages ?? '300');
      const safeTotal = Number.isInteger(baseTotal) && baseTotal >= 1 ? baseTotal : 300;
      const syncedCurrent = pageFromProgressRatio(prev.progressRatio, safeTotal);

      return {
        ...prev,
        readingMethods: [
          ...prev.readingMethods,
          {
            id: createUuid(),
            format: nextFormat,
            label: '',
            totalPages: String(safeTotal),
            currentPage: String(syncedCurrent),
          },
        ],
      };
    });
    clearFieldError('readingMethods');
  };

  const handleRemoveReadingMethod = (methodId: string) => {
    setForm((prev) => {
      if (prev.readingMethods.length <= 1) {
        return prev;
      }
      return {
        ...prev,
        readingMethods: prev.readingMethods.filter((m) => m.id !== methodId),
      };
    });
    clearFieldError('readingMethods');
  };

  const handleMakePrimaryMethod = (methodId: string) => {
    setForm((prev) => {
      const target = prev.readingMethods.find((m) => m.id === methodId);
      if (!target) {
        return prev;
      }
      return {
        ...prev,
        readingMethods: [target, ...prev.readingMethods.filter((m) => m.id !== methodId)],
      };
    });
  };

  const handleAddQuote = () => {
    const textTrimmed = quoteText.trim();
    if (textTrimmed.length === 0) {
      setQuoteFormError('Digite o trecho da citação antes de adicionar.');
      return;
    }

    let parsedPage: number | undefined;
    if (quotePage.trim().length > 0) {
      const pageVal = parseIntStrict(quotePage);
      if (!Number.isInteger(pageVal) || pageVal < 1) {
        setQuoteFormError('A página da citação deve ser um inteiro maior ou igual a 1.');
        return;
      }
      if (maxTotalPagesNum >= 1 && pageVal > maxTotalPagesNum) {
        setQuoteFormError(`A página da citação não pode ultrapassar ${maxTotalPagesNum}.`);
        return;
      }
      parsedPage = pageVal;
    }

    const newQuote: BookQuote = {
      id: createUuid(),
      text: textTrimmed,
      ...(parsedPage !== undefined ? { page: parsedPage } : {}),
      ...(quoteNote.trim().length > 0 ? { note: quoteNote.trim() } : {}),
    };

    setForm((prev) => ({
      ...prev,
      quotes: [...prev.quotes, newQuote],
    }));
    setQuoteText('');
    setQuotePage('');
    setQuoteNote('');
    setQuoteFormError(null);
    clearFieldError('quotes');
  };

  const handleRemoveQuote = (quoteId: string) => {
    setForm((prev) => ({
      ...prev,
      quotes: prev.quotes.filter((q) => q.id !== quoteId),
    }));
  };

  const handleCoverFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setIsProcessingCover(true);
    setCoverFeedback(null);
    clearFieldError('coverImage');

    try {
      const dataUrl = await processCoverImageFile(file);
      setForm((prev) => ({ ...prev, coverImage: dataUrl }));
      setCoverFeedback('Imagem comprimida e pronta para salvar offline.');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Não foi possível processar a imagem.';
      setErrors((prev) => ({ ...prev, coverImage: message }));
    } finally {
      setIsProcessingCover(false);
    }
  };

  const handleRemoveCover = () => {
    setForm((prev) => ({ ...prev, coverImage: '' }));
    setCoverFeedback(null);
    clearFieldError('coverImage');
  };

  const isLocalCoverDataUrl =
    form.coverImage.startsWith('data:image/') && isValidCoverImageValue(form.coverImage);
  const coverUrlInputValue = isLocalCoverDataUrl ? '' : form.coverImage;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) {
      return;
    }

    const draft = toDraft(form);
    const validation = validateBookInput(draft);

    if (!validation.valid) {
      setErrors(validation.errors);
      const firstInvalidField = Object.keys(validation.errors)[0] as BookFieldKey | undefined;
      if (firstInvalidField && formRef.current) {
        const target = formRef.current.querySelector<HTMLElement>(`[name="${firstInvalidField}"]`);
        target?.focus();
      }
      return;
    }

    setIsSaving(true);
    try {
      const saved = await onSave(draft);
      onSelectBookId(saved.id);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    setConfirmDeleteOpen(false);
    if (!book) {
      return;
    }
    await onDelete(book.id);
  };

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <div className={styles.switcherGroup}>
          <label htmlFor={`${baseId}-switcher`} className={styles.switcherLabel}>
            Ficha selecionada
          </label>
          <select
            id={`${baseId}-switcher`}
            value={book?.id ?? '__NEW__'}
            onChange={(e) => onSelectBookId(e.target.value === '__NEW__' ? null : e.target.value)}
            className={styles.selectControl}
          >
            <option value="__NEW__">+ Novo livro (em branco)</option>
            {allBooks.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title} — {item.author}
              </option>
            ))}
          </select>
        </div>

        {book !== null && (
          <button
            type="button"
            onClick={() => onSelectBookId(null)}
            className={styles.newDraftBtn}
          >
            + Novo livro
          </button>
        )}
      </div>

      {book !== null && activeSavedMethod && (
        <section className={styles.quickProgressCard} aria-label="Atualização rápida de progresso">
          <div className={styles.quickHeader}>
            <div>
              <h2 className={styles.quickTitle}>Progresso rápido salvo</h2>
              <p className={styles.quickMeta}>
                {activeSavedMethod.label || FORMAT_LABELS[activeSavedMethod.format]}: página{' '}
                {activeSavedMethod.currentPage} de {activeSavedMethod.totalPages} (
                {calculateProgressPercentFromRatio(getBookProgressRatio(book))}%)
              </p>
            </div>
            <button
              type="button"
              onClick={handleMarkFinishedToday}
              className={styles.finishHelperBtn}
            >
              Preencher como concluído
            </button>
          </div>

          {savedMethods.length > 1 && (
            <div className={styles.quickMethodTabs} role="group" aria-label="Escolher dispositivo para atualizar">
              {savedMethods.map((method) => (
                <button
                  key={method.id}
                  type="button"
                  aria-pressed={method.id === activeSavedMethod.id}
                  onClick={() => setActiveQuickMethodId(method.id)}
                  className={
                    method.id === activeSavedMethod.id
                      ? styles.quickMethodTabActive
                      : styles.quickMethodTab
                  }
                >
                  {method.label || FORMAT_LABELS[method.format]} · {method.currentPage}/
                  {method.totalPages}
                </button>
              ))}
            </div>
          )}

          <div className={styles.stepButtons}>
            <button
              type="button"
              disabled={activeSavedMethod.currentPage <= 0}
              onClick={() => void handleQuickStep(-10)}
              className={styles.stepBtn}
            >
              -10 pág.
            </button>
            <button
              type="button"
              disabled={activeSavedMethod.currentPage <= 0}
              onClick={() => void handleQuickStep(-1)}
              className={styles.stepBtn}
            >
              -1 pág.
            </button>
            <button
              type="button"
              disabled={activeSavedMethod.currentPage >= activeSavedMethod.totalPages}
              onClick={() => void handleQuickStep(1)}
              className={styles.stepBtn}
            >
              +1 pág.
            </button>
            <button
              type="button"
              disabled={activeSavedMethod.currentPage >= activeSavedMethod.totalPages}
              onClick={() => void handleQuickStep(10)}
              className={styles.stepBtn}
            >
              +10 pág.
            </button>
            <button
              type="button"
              disabled={activeSavedMethod.currentPage >= activeSavedMethod.totalPages}
              onClick={() => void handleQuickStep(25)}
              className={styles.stepBtn}
            >
              +25 pág.
            </button>
          </div>
        </section>
      )}

      <form
        ref={formRef}
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        aria-labelledby={`${baseId}-form-heading`}
        className={styles.formCard}
      >
        <div className={styles.formHeader}>
          <h2 id={`${baseId}-form-heading`} className={styles.formHeading}>
            {book ? `Editando: ${book.title}` : 'Cadastrar novo livro'}
          </h2>
          {book && (
            <span className={styles.timestamp}>
              Atualizado em {new Date(book.updatedAt).toLocaleString('pt-BR')}
            </span>
          )}
        </div>

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Identificação e formato</legend>
          <div className={styles.twoCols}>
            <div className={styles.field}>
              <label htmlFor={`${baseId}-title`} className={styles.label}>
                Título <span aria-hidden="true">*</span>
              </label>
              <input
                id={`${baseId}-title`}
                name="title"
                type="text"
                required
                value={form.title}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, title: e.target.value }));
                  clearFieldError('title');
                }}
                onBlur={() => handleFieldBlur('title')}
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? `${baseId}-title-err` : undefined}
                placeholder="Ex.: A Mão Esquerda da Escuridão"
                className={styles.input}
              />
              {errors.title && (
                <span id={`${baseId}-title-err`} className={styles.errorText}>
                  {errors.title}
                </span>
              )}
            </div>

            <div className={styles.field}>
              <label htmlFor={`${baseId}-author`} className={styles.label}>
                Autoria <span aria-hidden="true">*</span>
              </label>
              <input
                id={`${baseId}-author`}
                name="author"
                type="text"
                required
                value={form.author}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, author: e.target.value }));
                  clearFieldError('author');
                }}
                onBlur={() => handleFieldBlur('author')}
                aria-invalid={Boolean(errors.author)}
                aria-describedby={errors.author ? `${baseId}-author-err` : undefined}
                placeholder="Ex.: Ursula K. Le Guin"
                className={styles.input}
              />
              {errors.author && (
                <span id={`${baseId}-author-err`} className={styles.errorText}>
                  {errors.author}
                </span>
              )}
            </div>
          </div>

          <div className={styles.twoCols}>
            <div className={styles.field}>
              <label htmlFor={`${baseId}-status`} className={styles.label}>
                Status de leitura
              </label>
              <select
                id={`${baseId}-status`}
                name="status"
                value={form.status}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, status: e.target.value as BookStatus }))
                }
                className={styles.selectControl}
              >
                {BOOK_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label htmlFor={`${baseId}-rating`} className={styles.label}>
                Nota (1 a 5)
              </label>
              <select
                id={`${baseId}-rating`}
                name="rating"
                value={form.rating}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, rating: e.target.value }));
                  clearFieldError('rating');
                }}
                className={styles.selectControl}
              >
                <option value="">Sem avaliação</option>
                <option value="5">★★★★★ (5 — Favorito)</option>
                <option value="4">★★★★☆ (4 — Muito bom)</option>
                <option value="3">★★★☆☆ (3 — Bom)</option>
                <option value="2">★★☆☆☆ (2 — Regular)</option>
                <option value="1">★☆☆☆☆ (1 — Fraco)</option>
              </select>
            </div>
          </div>
        </fieldset>

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Capa do livro (opcional)</legend>
          <div className={styles.coverLayout}>
            <BookCover src={form.coverImage} title={form.title} variant="preview" />

            <div className={styles.coverControls}>
              <div className={styles.field}>
                <label htmlFor={`${baseId}-coverFile`} className={styles.label}>
                  Enviar imagem local (JPG, PNG ou WebP)
                </label>
                <input
                  id={`${baseId}-coverFile`}
                  name="coverFile"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={isProcessingCover}
                  onChange={(e) => void handleCoverFileChange(e)}
                  className={styles.fileInput}
                />
                <span className={styles.hint}>
                  Redimensionada automaticamente (máx. 360×540 px) para funcionar offline e caber
                  no backup JSON.
                </span>
              </div>

              <div className={styles.field}>
                <label htmlFor={`${baseId}-coverUrl`} className={styles.label}>
                  Ou colar URL externa (https://)
                </label>
                <input
                  id={`${baseId}-coverUrl`}
                  name="coverImage"
                  type="url"
                  value={coverUrlInputValue}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, coverImage: e.target.value }));
                    setCoverFeedback(null);
                    clearFieldError('coverImage');
                  }}
                  onBlur={() => {
                    if (!isLocalCoverDataUrl) {
                      handleFieldBlur('coverImage');
                    }
                  }}
                  aria-invalid={Boolean(errors.coverImage)}
                  aria-describedby={errors.coverImage ? `${baseId}-cover-err` : undefined}
                  placeholder={
                    isLocalCoverDataUrl
                      ? 'Imagem local salva offline (cole um link para substituir)'
                      : 'https://exemplo.com/capa.jpg'
                  }
                  className={styles.input}
                />
              </div>

              {isProcessingCover && (
                <p role="status" className={styles.hint}>
                  Processando e comprimindo imagem...
                </p>
              )}

              {coverFeedback && !errors.coverImage && (
                <p role="status" className={styles.coverSuccess}>
                  {coverFeedback}
                </p>
              )}

              {isLocalCoverDataUrl && !coverFeedback && !errors.coverImage && (
                <p className={styles.hint}>Imagem local carregada (salva offline no dispositivo).</p>
              )}

              {errors.coverImage && (
                <span id={`${baseId}-cover-err`} className={styles.errorText}>
                  {errors.coverImage}
                </span>
              )}

              {form.coverImage.trim().length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={handleRemoveCover}
                    className={styles.removeCoverBtn}
                  >
                    Remover capa
                  </button>
                </div>
              )}
            </div>
          </div>
        </fieldset>

        <fieldset className={styles.fieldset}>
          <div className={styles.methodsHeader}>
            <legend className={styles.legend}>
              Métodos de leitura e sincronização de páginas ({livePercent}%)
            </legend>
            <button
              type="button"
              onClick={handleAddReadingMethod}
              className={styles.addMethodBtn}
            >
              + Adicionar dispositivo/método
            </button>
          </div>

          <p className={styles.hint}>
            Informe o total de páginas em cada dispositivo onde você lê este livro. Ao atualizar a
            página em qualquer um deles, os demais são recalculados automaticamente pela
            porcentagem de leitura.
          </p>

          {errors.readingMethods && (
            <span className={styles.errorText}>{errors.readingMethods}</span>
          )}

          <div className={styles.methodsList}>
            {form.readingMethods.map((method, index) => (
              <div key={method.id} className={styles.methodCard}>
                <div className={styles.methodCardHeader}>
                  <span className={styles.methodBadge}>
                    {index === 0 ? 'Principal' : `Método #${index + 1}`} ·{' '}
                    {method.label.trim() || FORMAT_LABELS[method.format]}
                  </span>
                  {index > 0 && (
                    <div className={styles.methodCardActions}>
                      <button
                        type="button"
                        onClick={() => handleMakePrimaryMethod(method.id)}
                        className={styles.methodActionBtn}
                      >
                        Tornar principal
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveReadingMethod(method.id)}
                        className={styles.removeQuoteBtn}
                      >
                        Remover
                      </button>
                    </div>
                  )}
                </div>

                <div className={styles.methodGrid}>
                  <div className={styles.field}>
                    <label htmlFor={`${baseId}-m-fmt-${method.id}`} className={styles.label}>
                      Formato
                    </label>
                    <select
                      id={`${baseId}-m-fmt-${method.id}`}
                      value={method.format}
                      onChange={(e) => {
                        const nextFmt = e.target.value as BookFormat;
                        setForm((prev) => ({
                          ...prev,
                          readingMethods: prev.readingMethods.map((m) =>
                            m.id === method.id ? { ...m, format: nextFmt } : m,
                          ),
                        }));
                      }}
                      className={styles.selectControl}
                    >
                      {BOOK_FORMATS.map((fmt) => (
                        <option key={fmt} value={fmt}>
                          {FORMAT_LABELS[fmt]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.field}>
                    <label htmlFor={`${baseId}-m-lbl-${method.id}`} className={styles.label}>
                      Rótulo (opcional)
                    </label>
                    <input
                      id={`${baseId}-m-lbl-${method.id}`}
                      type="text"
                      value={method.label}
                      onChange={(e) => {
                        const nextLabel = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          readingMethods: prev.readingMethods.map((m) =>
                            m.id === method.id ? { ...m, label: nextLabel } : m,
                          ),
                        }));
                      }}
                      placeholder="Ex.: Paperwhite, Edição bolso"
                      className={styles.input}
                    />
                  </div>

                  <div className={styles.field}>
                    <label htmlFor={`${baseId}-m-cur-${method.id}`} className={styles.label}>
                      Página atual <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id={`${baseId}-m-cur-${method.id}`}
                      name={index === 0 ? 'currentPage' : undefined}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      required
                      value={method.currentPage}
                      onChange={(e) => handleMethodCurrentPageChange(method.id, e.target.value)}
                      onBlur={() => handleFieldBlur('readingMethods')}
                      className={styles.input}
                    />
                  </div>

                  <div className={styles.field}>
                    <label htmlFor={`${baseId}-m-tot-${method.id}`} className={styles.label}>
                      Total de páginas <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id={`${baseId}-m-tot-${method.id}`}
                      name={index === 0 ? 'totalPages' : undefined}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      required
                      value={method.totalPages}
                      onChange={(e) => handleMethodTotalPagesChange(method.id, e.target.value)}
                      onBlur={() => handleFieldBlur('readingMethods')}
                      className={styles.input}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className={styles.twoCols}>
            <div className={styles.field}>
              <label htmlFor={`${baseId}-startDate`} className={styles.label}>
                Data de início
              </label>
              <input
                id={`${baseId}-startDate`}
                name="startDate"
                type="date"
                value={form.startDate}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, startDate: e.target.value }));
                  clearFieldError('startDate');
                  clearFieldError('endDate');
                }}
                onBlur={() => handleFieldBlur('startDate')}
                aria-invalid={Boolean(errors.startDate)}
                aria-describedby={errors.startDate ? `${baseId}-startDate-err` : undefined}
                className={styles.input}
              />
              {errors.startDate && (
                <span id={`${baseId}-startDate-err`} className={styles.errorText}>
                  {errors.startDate}
                </span>
              )}
            </div>

            <div className={styles.field}>
              <label htmlFor={`${baseId}-endDate`} className={styles.label}>
                Data de término
              </label>
              <input
                id={`${baseId}-endDate`}
                name="endDate"
                type="date"
                value={form.endDate}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, endDate: e.target.value }));
                  clearFieldError('endDate');
                }}
                onBlur={() => handleFieldBlur('endDate')}
                aria-invalid={Boolean(errors.endDate)}
                aria-describedby={errors.endDate ? `${baseId}-endDate-err` : undefined}
                className={styles.input}
              />
              {errors.endDate && (
                <span id={`${baseId}-endDate-err`} className={styles.errorText}>
                  {errors.endDate}
                </span>
              )}
            </div>
          </div>
        </fieldset>

        <fieldset className={styles.fieldset}>
          <div className={styles.reviewHeader}>
            <legend className={styles.legend}>Resenha e anotações (Markdown)</legend>
            <div className={styles.segmentedControl}>
              <button
                type="button"
                aria-pressed={reviewTab === 'edit'}
                onClick={() => setReviewTab('edit')}
                className={reviewTab === 'edit' ? styles.segmentActive : styles.segmentBtn}
              >
                Editar
              </button>
              <button
                type="button"
                aria-pressed={reviewTab === 'preview'}
                onClick={() => setReviewTab('preview')}
                className={reviewTab === 'preview' ? styles.segmentActive : styles.segmentBtn}
              >
                Pré-visualizar
              </button>
            </div>
          </div>

          {reviewTab === 'edit' ? (
            <div className={styles.field}>
              <label htmlFor={`${baseId}-review`} className={styles.hint}>
                Suporta títulos (`##`), listas (`- item`), citações (`&gt;`), `**negrito**`, `*itálico*` e
                `` `código` ``.
              </label>
              <textarea
                id={`${baseId}-review`}
                name="review"
                rows={7}
                value={form.review}
                onChange={(e) => setForm((prev) => ({ ...prev, review: e.target.value }))}
                placeholder="Registre suas impressões, conexões com outras obras e síntese dos capítulos..."
                className={styles.textarea}
              />
            </div>
          ) : (
            <div className={styles.previewBox}>
              <MarkdownView content={form.review} />
            </div>
          )}
        </fieldset>

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>
            Citações favoritas ({form.quotes.length})
          </legend>

          {errors.quotes && <p className={styles.errorText}>{errors.quotes}</p>}

          {form.quotes.length > 0 && (
            <ul className={styles.quoteList}>
              {form.quotes.map((quote) => (
                <li key={quote.id} className={styles.quoteItem}>
                  <blockquote className={styles.quoteText}>“{quote.text}”</blockquote>
                  <div className={styles.quoteFooter}>
                    <span className={styles.quoteMeta}>
                      {quote.page !== undefined ? `Página ${quote.page}` : 'Sem página'}
                      {quote.note ? ` · ${quote.note}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveQuote(quote.id)}
                      className={styles.removeQuoteBtn}
                    >
                      Remover
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className={styles.quoteComposer}>
            <div className={styles.field}>
              <label htmlFor={`${baseId}-quoteText`} className={styles.label}>
                Nova citação
              </label>
              <textarea
                id={`${baseId}-quoteText`}
                name="quoteText"
                rows={3}
                value={quoteText}
                onChange={(e) => {
                  setQuoteText(e.target.value);
                  if (quoteFormError) setQuoteFormError(null);
                }}
                placeholder="Transcreva o trecho destacado no livro..."
                className={styles.textarea}
              />
            </div>

            <div className={styles.twoCols}>
              <div className={styles.field}>
                <label htmlFor={`${baseId}-quotePage`} className={styles.label}>
                  Página (opcional)
                </label>
                <input
                  id={`${baseId}-quotePage`}
                  name="quotePage"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={quotePage}
                  onChange={(e) => {
                    setQuotePage(e.target.value);
                    if (quoteFormError) setQuoteFormError(null);
                  }}
                  placeholder="Ex.: 142"
                  className={styles.input}
                />
              </div>

              <div className={styles.field}>
                <label htmlFor={`${baseId}-quoteNote`} className={styles.label}>
                  Nota / contexto (opcional)
                </label>
                <input
                  id={`${baseId}-quoteNote`}
                  name="quoteNote"
                  type="text"
                  value={quoteNote}
                  onChange={(e) => setQuoteNote(e.target.value)}
                  placeholder="Ex.: Capítulo 4 — diálogo principal"
                  className={styles.input}
                />
              </div>
            </div>

            {quoteFormError && <p className={styles.errorText}>{quoteFormError}</p>}

            <div>
              <button type="button" onClick={handleAddQuote} className={styles.addQuoteBtn}>
                + Adicionar citação à ficha
              </button>
            </div>
          </div>
        </fieldset>

        <div className={styles.formActions}>
          <button type="submit" disabled={isSaving} className={styles.saveBtn}>
            {isSaving ? 'Salvando...' : book ? 'Salvar alterações' : 'Cadastrar livro'}
          </button>

          {book !== null && (
            <>
              <button
                type="button"
                onClick={() => onExportMarkdown(book)}
                className={styles.exportBtn}
              >
                Exportar .md (Obsidian)
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className={styles.deleteBtn}
              >
                Excluir livro
              </button>
            </>
          )}
        </div>
      </form>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Excluir livro da biblioteca?"
        description={
          book
            ? `Esta ação removerá permanentemente "${book.title}", incluindo sua resenha e ${book.quotes.length} citação(ões) salvas neste dispositivo.`
            : ''
        }
        confirmLabel="Sim, excluir livro"
        variant="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
