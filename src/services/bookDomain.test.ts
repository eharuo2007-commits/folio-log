import { describe, expect, it } from 'vitest';
import type { Book, BookDraft } from '../types/book';
import {
  buildBookEntity,
  calculateProgressPercent,
  filterBooks,
  validateBookInput,
} from './bookDomain';
import { generateBookMarkdown, toMarkdownFilename } from './markdownExport';
import { parseAndValidateLibraryBackup, serializeLibraryBackup } from './backupService';
import { isValidCoverImageValue, MAX_COVER_DATA_URL_LENGTH } from './coverImageService';

const baseValidDraft: BookDraft = {
  id: '8a1c0204-8b10-4b4e-b922-1c29f9d60001',
  title: 'A Mão Esquerda da Escuridão',
  author: 'Ursula K. Le Guin',
  totalPages: 336,
  currentPage: 168,
  status: 'READING',
  format: 'XTEINK',
  rating: 5,
  startDate: '2026-12-01',
  review: 'Uma reflexão extraordinária sobre **alteridade**, diplomacia e inverno.',
  quotes: [
    {
      id: 'q-1',
      text: 'A luz é a mão esquerda da escuridão e a escuridão é a mão direita da luz.',
      page: 214,
      note: 'Canção de Tormer',
    },
  ],
};

describe('calculateProgressPercent', () => {
  it('calcula porcentagens inteiras exatas e arredondadas', () => {
    expect(calculateProgressPercent(0, 300)).toBe(0);
    expect(calculateProgressPercent(150, 300)).toBe(50);
    expect(calculateProgressPercent(300, 300)).toBe(100);
    expect(calculateProgressPercent(100, 300)).toBe(33);
    expect(calculateProgressPercent(200, 300)).toBe(67);
  });

  it('protege contra totalPages zero, negativo ou valores fora dos limites', () => {
    expect(calculateProgressPercent(50, 0)).toBe(0);
    expect(calculateProgressPercent(50, -10)).toBe(0);
    expect(calculateProgressPercent(-15, 200)).toBe(0);
    expect(calculateProgressPercent(450, 300)).toBe(100);
    expect(calculateProgressPercent(Number.NaN, 300)).toBe(0);
  });
});

describe('validateBookInput', () => {
  it('aprova um rascunho válido completo', () => {
    const result = validateBookInput(baseValidDraft);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual({});
  });

  it('rejeita quando currentPage é maior que totalPages', () => {
    const result = validateBookInput({
      ...baseValidDraft,
      totalPages: 250,
      currentPage: 251,
    });
    expect(result.valid).toBe(false);
    expect(result.errors.currentPage).toBeDefined();
  });

  it('rejeita totalPages menor que 1 ou currentPage negativo', () => {
    const zeroTotal = validateBookInput({
      ...baseValidDraft,
      totalPages: 0,
      currentPage: 0,
    });
    expect(zeroTotal.valid).toBe(false);
    expect(zeroTotal.errors.totalPages).toBeDefined();

    const negativeCurrent = validateBookInput({
      ...baseValidDraft,
      currentPage: -1,
    });
    expect(negativeCurrent.valid).toBe(false);
    expect(negativeCurrent.errors.currentPage).toBeDefined();
  });

  it('rejeita título/autor vazios, nota fora de 1..5 e endDate anterior a startDate', () => {
    const result = validateBookInput({
      ...baseValidDraft,
      title: '   ',
      author: '',
      rating: 6,
      startDate: '2026-12-20',
      endDate: '2026-12-10',
    });
    expect(result.valid).toBe(false);
    expect(result.errors.title).toBeDefined();
    expect(result.errors.author).toBeDefined();
    expect(result.errors.rating).toBeDefined();
    expect(result.errors.endDate).toBeDefined();
  });

  it('rejeita citação com página acima do total de páginas do livro', () => {
    const result = validateBookInput({
      ...baseValidDraft,
      totalPages: 200,
      currentPage: 100,
      quotes: [{ id: 'q-invalid', text: 'Trecho válido', page: 205 }],
    });
    expect(result.valid).toBe(false);
    expect(result.errors.quotes).toBeDefined();
  });
});

describe('generateBookMarkdown & toMarkdownFilename', () => {
  it('gera frontmatter YAML limpo para o Obsidian com resenha e citações', () => {
    const book: Book = buildBookEntity(
      {
        ...baseValidDraft,
        title: 'Ficções: Edição Especial',
        author: 'Jorge Luis Borges',
        totalPages: 240,
        currentPage: 240,
        status: 'FINISHED',
        format: 'PHYSICAL',
        rating: 5,
        startDate: '2026-11-01',
        endDate: '2026-11-18',
      },
      '2026-12-30T14:00:00.000Z',
    );

    const markdown = generateBookMarkdown(book);

    expect(markdown.startsWith('---\n')).toBe(true);
    expect(markdown).toContain('title: "Ficções: Edição Especial"');
    expect(markdown).toContain('author: "Jorge Luis Borges"');
    expect(markdown).toContain('status: FINISHED');
    expect(markdown).toContain('format: PHYSICAL');
    expect(markdown).toContain('total_pages: 240');
    expect(markdown).toContain('current_page: 240');
    expect(markdown).toContain('progress: 100%');
    expect(markdown).toContain('rating: 5');
    expect(markdown).toContain('start_date: 2026-11-01');
    expect(markdown).toContain('end_date: 2026-11-18');
    expect(markdown).toContain('  - status/finished');
    expect(markdown).toContain('  - format/physical');
    expect(markdown).toContain('# Ficções: Edição Especial');
    expect(markdown).toContain('## Resenha');
    expect(markdown).toContain('## Citações');
    expect(markdown).toContain('> — *p. 214 · Canção de Tormer*');
    expect(toMarkdownFilename(book)).toBe('ficcoes-edicao-especial.md');
  });

  it('omite propriedades opcionais ausentes do frontmatter YAML sem emitir undefined', () => {
    const minimalBook = buildBookEntity(
      {
        title: 'Projeto Hail Mary',
        author: 'Andy Weir',
        totalPages: 496,
        currentPage: 0,
        status: 'WANT_TO_READ',
        format: 'KINDLE',
        review: '',
        quotes: [],
      },
      '2026-12-30T15:00:00.000Z',
    );

    const markdown = generateBookMarkdown(minimalBook);
    expect(markdown).not.toContain('undefined');
    expect(markdown).not.toContain('rating:');
    expect(markdown).not.toContain('start_date:');
    expect(markdown).not.toContain('end_date:');
    expect(markdown).toContain('_Sem resenha registrada._');
    expect(markdown).toContain('_Nenhuma citação registrada._');
  });
});

describe('filterBooks & backupService', () => {
  it('filtra por título/autor ignorando acentos e combina status/format', () => {
    const b1 = buildBookEntity(baseValidDraft, '2026-12-29T10:00:00.000Z');
    const b2 = buildBookEntity(
      {
        title: 'Ficções',
        author: 'Jorge Luis Borges',
        totalPages: 180,
        currentPage: 180,
        status: 'FINISHED',
        format: 'KINDLE',
        review: 'Labirintos e espelhos.',
        quotes: [],
      },
      '2026-12-30T10:00:00.000Z',
    );

    expect(filterBooks([b1, b2], { query: 'ficcoes', status: 'ALL', format: 'ALL' })).toHaveLength(1);
    expect(filterBooks([b1, b2], { query: '', status: 'READING', format: 'XTEINK' })).toEqual([b1]);
  });

  it('serializa e valida backup JSON rejeitando dados corrompidos', () => {
    const book = buildBookEntity(baseValidDraft, '2026-12-30T12:00:00.000Z');
    const json = serializeLibraryBackup([book], '2026-12-30T12:05:00.000Z');
    const parsed = parseAndValidateLibraryBackup(json);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.books).toHaveLength(1);
      expect(parsed.books[0].title).toBe(book.title);
    }

    const corrupted = JSON.stringify({
      books: [{ ...book, currentPage: 999, totalPages: 100 }],
    });
    const invalidResult = parseAndValidateLibraryBackup(corrupted);
    expect(invalidResult.ok).toBe(false);
  });
});

describe('coverImageService & integração', () => {
  const sampleWebpDataUrl = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const sampleHttpsUrl = 'https://exemplo.com/capas/mao-esquerda.jpg';

  it('valida Data URLs seguras, URLs https e rejeita svg, javascript, http e excesso de tamanho', () => {
    expect(isValidCoverImageValue(sampleWebpDataUrl)).toBe(true);
    expect(isValidCoverImageValue('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(true);
    expect(isValidCoverImageValue('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isValidCoverImageValue(sampleHttpsUrl)).toBe(true);

    expect(isValidCoverImageValue('')).toBe(false);
    expect(isValidCoverImageValue('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
    expect(isValidCoverImageValue('data:image/webp;base64,')).toBe(false);
    expect(isValidCoverImageValue('javascript:alert(1)')).toBe(false);
    expect(isValidCoverImageValue('http://exemplo.com/capa.jpg')).toBe(false);

    const oversized = `data:image/jpeg;base64,${'A'.repeat(MAX_COVER_DATA_URL_LENGTH)}`;
    expect(isValidCoverImageValue(oversized)).toBe(false);
  });

  it('valida coverImage no rascunho e mantém retrocompatibilidade no backup JSON', () => {
    const invalidDraft = validateBookInput({
      ...baseValidDraft,
      coverImage: 'javascript:alert(1)',
    });
    expect(invalidDraft.valid).toBe(false);
    expect(invalidDraft.errors.coverImage).toBeDefined();

    const withCover = buildBookEntity(
      { ...baseValidDraft, coverImage: sampleWebpDataUrl },
      '2026-12-30T17:30:00.000Z',
    );
    const parsedWithCover = parseAndValidateLibraryBackup(serializeLibraryBackup([withCover]));
    expect(parsedWithCover.ok).toBe(true);
    if (parsedWithCover.ok) {
      expect(parsedWithCover.books[0].coverImage).toBe(sampleWebpDataUrl);
    }

    const legacyBook = buildBookEntity(baseValidDraft, '2026-12-30T17:30:00.000Z');
    const parsedLegacy = parseAndValidateLibraryBackup(serializeLibraryBackup([legacyBook]));
    expect(parsedLegacy.ok).toBe(true);
    if (parsedLegacy.ok) {
      expect(parsedLegacy.books[0].coverImage).toBeUndefined();
    }

    const invalidBackup = parseAndValidateLibraryBackup(
      JSON.stringify({
        books: [{ ...legacyBook, coverImage: 'data:image/svg+xml;base64,PHN2Zz4=' }],
      }),
    );
    expect(invalidBackup.ok).toBe(false);
  });

  it('exporta cover no frontmatter YAML apenas para URL externa https:// e omite Data URL base64', () => {
    const bookWithUrl = buildBookEntity(
      { ...baseValidDraft, coverImage: sampleHttpsUrl },
      '2026-12-30T17:35:00.000Z',
    );
    const mdWithUrl = generateBookMarkdown(bookWithUrl);
    expect(mdWithUrl).toContain(`cover: "${sampleHttpsUrl}"`);

    const bookWithDataUrl = buildBookEntity(
      { ...baseValidDraft, coverImage: sampleWebpDataUrl },
      '2026-12-30T17:35:00.000Z',
    );
    const mdWithDataUrl = generateBookMarkdown(bookWithDataUrl);
    expect(mdWithDataUrl).not.toContain('cover:');
    expect(mdWithDataUrl).not.toContain('data:image/');
  });
});
