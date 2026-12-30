import { FORMAT_LABELS, STATUS_LABELS, type Book } from '../types/book';
import { calculateProgressPercent } from './bookDomain';
import { isExternalHttpsUrl } from './coverImageService';

function escapeYamlDoubleQuoted(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, '\\n');
  return `"${escaped}"`;
}

function renderStars(rating: number): string {
  return `${'★'.repeat(rating)}${'☆'.repeat(5 - rating)} (${rating}/5)`;
}

/**
 * Gera um nome de arquivo seguro em kebab-case para exportação Markdown.
 */
export function toMarkdownFilename(book: Pick<Book, 'title'>): string {
  const slug = book.title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return `${slug.length > 0 ? slug : 'livro'}.md`;
}

/**
 * Gera arquivo Markdown com frontmatter YAML limpo compatível com Obsidian Properties.
 */
export function generateBookMarkdown(book: Book): string {
  const progress = calculateProgressPercent(book.currentPage, book.totalPages);
  const statusTag = `status/${book.status.toLowerCase().replace(/_/g, '-')}`;
  const formatTag = `format/${book.format.toLowerCase()}`;

  const frontmatterLines: string[] = [
    '---',
    `title: ${escapeYamlDoubleQuoted(book.title)}`,
    `author: ${escapeYamlDoubleQuoted(book.author)}`,
    `status: ${book.status}`,
    `format: ${book.format}`,
    `total_pages: ${book.totalPages}`,
    `current_page: ${book.currentPage}`,
    `progress: ${progress}%`,
  ];

  if (book.rating !== undefined) {
    frontmatterLines.push(`rating: ${book.rating}`);
  }
  if (book.startDate !== undefined && book.startDate.trim().length > 0) {
    frontmatterLines.push(`start_date: ${book.startDate.trim()}`);
  }
  if (book.endDate !== undefined && book.endDate.trim().length > 0) {
    frontmatterLines.push(`end_date: ${book.endDate.trim()}`);
  }
  if (book.coverImage !== undefined && isExternalHttpsUrl(book.coverImage)) {
    frontmatterLines.push(`cover: ${escapeYamlDoubleQuoted(book.coverImage.trim())}`);
  }

  frontmatterLines.push(
    `updated_at: ${book.updatedAt}`,
    'tags:',
    '  - folio-log',
    '  - leitura',
    `  - ${statusTag}`,
    `  - ${formatTag}`,
    '---',
  );

  const summaryLines: string[] = [
    '> [!abstract] Ficha de Leitura',
    `> - **Autoria:** ${book.author}`,
    `> - **Status:** ${STATUS_LABELS[book.status]}`,
    `> - **Formato:** ${FORMAT_LABELS[book.format]}`,
    `> - **Progresso:** ${book.currentPage} / ${book.totalPages} páginas (${progress}%)`,
  ];

  if (book.rating !== undefined) {
    summaryLines.push(`> - **Avaliação:** ${renderStars(book.rating)}`);
  }
  if (book.startDate) {
    summaryLines.push(`> - **Início:** ${book.startDate}`);
  }
  if (book.endDate) {
    summaryLines.push(`> - **Término:** ${book.endDate}`);
  }

  const reviewContent =
    book.review.trim().length > 0 ? book.review.trim() : '_Sem resenha registrada._';

  const quotesSection: string[] = ['## Citações', ''];
  if (book.quotes.length === 0) {
    quotesSection.push('_Nenhuma citação registrada._');
  } else {
    book.quotes.forEach((quote, index) => {
      const quoteLines = quote.text
        .trim()
        .split(/\r?\n/)
        .map((line) => `> ${line}`);
      quotesSection.push(...quoteLines);

      const metaParts: string[] = [];
      if (quote.page !== undefined) {
        metaParts.push(`p. ${quote.page}`);
      }
      if (quote.note && quote.note.trim().length > 0) {
        metaParts.push(quote.note.trim());
      }
      if (metaParts.length > 0) {
        quotesSection.push(`> — *${metaParts.join(' · ')}*`);
      }
      if (index < book.quotes.length - 1) {
        quotesSection.push('');
      }
    });
  }

  return [
    ...frontmatterLines,
    '',
    `# ${book.title}`,
    '',
    ...summaryLines,
    '',
    '## Resenha',
    '',
    reviewContent,
    '',
    ...quotesSection,
    '',
  ].join('\n');
}
