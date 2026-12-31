import { describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import {
  buildQuoteFromClipping,
  createBookFromClippingsGroup,
  detectClippingsFormat,
  findMatchingBook,
  mergeClippingsIntoBook,
  parseClippingsFile,
} from './clippingsService';

const SAMPLE_CLIPPINGS_TXT = `Quarta Asa (Rebecca Yarros)
- Your Highlight on Page 13 | Capítulo Vinte e Nove

— Pare. De. Mimar. Ela. Porra. —
==========
Chama de Ferro (Rebecca Yarros)
- Your Highlight on Page 17 | Capítulo Treze

— Agora! — grita alguém atrás de nós.
Antes que eu consiga reagir, alguém joga um saco sobre a minha cabeça.
==========
Chama de Ferro (Rebecca Yarros)
- Your Bookmark on Page 20 | Capítulo Treze

==========
Confissões (Santo Agostinho)
- Your Highlight on Page 1 | Livro I

porque o fizeste rumo a ti e nosso coração é inquieto, até repousar em ti.
==========
Duna (Frank Herbert)
- Your Highlight on page 42 | Location 612-615 | Added on Sunday, 30 November 2026 21:10:00

O medo é o assassino da mente.
==========`;

const SAMPLE_MARKDOWN_NOTES = `# Chama de Ferro
##### Rebecca Yarros

## Capítulo Dois
### Page 59 @ 31 October 2026 10:39:54 PM
*Em algum lugar do passado, uma geração de navarrianos destruiu os livros de história.*
## Capítulo Doze
### Page 409 @ 14 November 2026 04:40:15 AM
*Um cavaleiro precisa jorrar o próprio poder no objeto, e essa habilidade não é muito comum. —*

---
É o que esta acontecendo na ala médica de Basgiath?
## Capítulo Vinte E Nove
### Page 893 @ 26 November 2026 03:06:51 PM
*, coronel Kaori?*

---
superior em patente eu diria...
### Page 1195 @ 30 November 2026 01:07:42 AM
*— Então vamos precisar procurar outra lucerna.*
## 
_Generated at: 2026-11-30-14-11-12_`;

describe('clippingsService', () => {
  it('detecta automaticamente formato My Clippings (.txt) e Markdown (.md)', () => {
    expect(detectClippingsFormat(SAMPLE_CLIPPINGS_TXT)).toBe('CLIPPINGS_TXT');
    expect(detectClippingsFormat(SAMPLE_MARKDOWN_NOTES)).toBe('MARKDOWN_NOTES');
    expect(detectClippingsFormat('texto aleatório sem cabeçalhos')).toBeNull();
    expect(detectClippingsFormat('   ')).toBeNull();
  });

  it('faz parse de My Clippings.txt agrupando múltiplos livros e ignorando bookmarks', () => {
    const result = parseClippingsFile(SAMPLE_CLIPPINGS_TXT);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.format).toBe('CLIPPINGS_TXT');
    expect(result.groups).toHaveLength(4);
    expect(result.totalEntries).toBe(4);

    const quartaAsa = result.groups.find((g) => g.title === 'Quarta Asa');
    expect(quartaAsa?.author).toBe('Rebecca Yarros');
    expect(quartaAsa?.entries[0]).toMatchObject({
      page: 13,
      chapter: 'Capítulo Vinte e Nove',
      text: '— Pare. De. Mimar. Ela. Porra. —',
    });

    const chama = result.groups.find((g) => g.title === 'Chama de Ferro');
    expect(chama?.entries).toHaveLength(1);
    expect(chama?.entries[0].text).toContain('— Agora! — grita alguém atrás de nós.');
    expect(chama?.entries[0].text).toContain('alguém joga um saco');

    const duna = result.groups.find((g) => g.title === 'Duna');
    expect(duna?.entries[0]).toMatchObject({
      page: 42,
      text: 'O medo é o assassino da mente.',
      timestamp: 'Sunday, 30 November 2026 21:10:00',
    });
    expect(duna?.entries[0].chapter).toBeUndefined();
  });

  it('faz parse de exportação Markdown com capítulos, itálico, notas após --- e ignora rodapé', () => {
    const result = parseClippingsFile(SAMPLE_MARKDOWN_NOTES);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.format).toBe('MARKDOWN_NOTES');
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].title).toBe('Chama de Ferro');
    expect(result.groups[0].author).toBe('Rebecca Yarros');
    expect(result.groups[0].maxPage).toBe(1195);
    expect(result.groups[0].entries).toHaveLength(4);

    const [first, second, third, fourth] = result.groups[0].entries;
    expect(first.text).toBe(
      'Em algum lugar do passado, uma geração de navarrianos destruiu os livros de história.',
    );
    expect(first.chapter).toBe('Capítulo Dois');
    expect(first.page).toBe(59);
    expect(first.readerNote).toBeUndefined();

    expect(second.chapter).toBe('Capítulo Doze');
    expect(second.page).toBe(409);
    expect(second.readerNote).toBe('É o que esta acontecendo na ala médica de Basgiath?');

    expect(third.text).toBe(', coronel Kaori?');
    expect(third.readerNote).toBe('superior em patente eu diria...');

    expect(fourth.text).toBe('— Então vamos precisar procurar outra lucerna.');
    expect(fourth.page).toBe(1195);
    expect(fourth.readerNote).toBeUndefined();
  });

  it('preserva página original na nota quando excede totalPages e deduplica citações ao mesclar', () => {
    const { quote, preservedPageInNote } = buildQuoteFromClipping(
      {
        text: 'Uma frase marcante.',
        page: 1195,
        chapter: 'Capítulo Trinta E Nove',
        readerNote: 'nota pessoal',
      },
      528,
      'q-fixed',
    );
    expect(preservedPageInNote).toBe(true);
    expect(quote.page).toBeUndefined();
    expect(quote.note).toBe('Capítulo Trinta E Nove — nota pessoal — p. orig. 1195');

    const existingBook: Book = {
      id: 'book-1',
      title: 'Chama de Ferro',
      author: 'Rebecca Yarros',
      totalPages: 528,
      currentPage: 100,
      status: 'READING',
      format: 'XTEINK',
      review: '',
      quotes: [
        {
          id: 'existing-q1',
          text: 'Em algum lugar do passado, uma geração de navarrianos destruiu os livros de história.',
          page: 59,
        },
      ],
      updatedAt: '2026-12-30T10:00:00.000Z',
    };

    const parsed = parseClippingsFile(SAMPLE_MARKDOWN_NOTES);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }

    const matched = findMatchingBook(parsed.groups[0], [existingBook]);
    expect(matched?.id).toBe('book-1');

    const merged = mergeClippingsIntoBook(existingBook, parsed.groups[0].entries, {
      expandTotalPages: false,
      nowIso: '2026-12-31T18:00:00.000Z',
    });
    expect(merged.addedCount).toBe(3);
    expect(merged.skippedDuplicates).toBe(1);
    expect(merged.preservedPageInNoteCount).toBe(2); // páginas 893 e 1195 > 528
    expect(merged.book.totalPages).toBe(528);

    const expanded = mergeClippingsIntoBook(existingBook, parsed.groups[0].entries, {
      expandTotalPages: true,
      nowIso: '2026-12-31T18:00:00.000Z',
    });
    expect(expanded.book.totalPages).toBe(1195);
    expect(expanded.preservedPageInNoteCount).toBe(0);

    const created = createBookFromClippingsGroup(parsed.groups[0], 'XTEINK');
    expect(created.title).toBe('Chama de Ferro');
    expect(created.totalPages).toBe(1195);
    expect(created.quotes).toHaveLength(4);
  });
});
