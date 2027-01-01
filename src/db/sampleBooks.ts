import type { Book } from '../types/book';

export const SAMPLE_BOOKS: readonly Book[] = [
  {
    id: 'sample-book-left-hand-of-darkness',
    title: 'A Mão Esquerda da Escuridão',
    author: 'Ursula K. Le Guin',
    totalPages: 336,
    currentPage: 218,
    status: 'READING',
    format: 'XTEINK',
    readingMethods: [
      {
        id: 'method-xteink',
        format: 'XTEINK',
        label: 'E-reader portátil',
        totalPages: 336,
        currentPage: 218,
      },
      {
        id: 'method-physical',
        format: 'PHYSICAL',
        label: 'Edição Aleph',
        totalPages: 288,
        currentPage: 187,
      },
    ],
    progressRatio: 218 / 336,
    rating: 5,
    startDate: '2026-12-12',
    review:
      'Leitura hipnotizante no e-reader compacto. A construção antropológica de **Gethen** evita clichês de ficção científica militar e transforma uma travessia no gelo em um estudo profundo sobre amizade e alteridade.\n\n- Ritmo contemplativo na primeira metade\n- A travessia do Gobrin é inesquecível',
    quotes: [
      {
        id: 'quote-leguin-1',
        text: 'A luz é a mão esquerda da escuridão e a escuridão é a mão direita da luz.',
        page: 214,
        note: 'Canção de Tormer — tema central da dualidade em Gethen.',
      },
      {
        id: 'quote-leguin-2',
        text: 'É bom ter um fim para a jornada, mas é a jornada que importa, no fim.',
        page: 201,
      },
    ],
    updatedAt: '2026-12-29T21:15:00.000Z',
  },
  {
    id: 'sample-book-ficcoes-borges',
    title: 'Ficções',
    author: 'Jorge Luis Borges',
    totalPages: 176,
    currentPage: 176,
    status: 'FINISHED',
    format: 'PHYSICAL',
    rating: 5,
    startDate: '2026-11-03',
    endDate: '2026-11-19',
    review:
      'Cada conto funciona como um ensaio sobre um livro imaginário ou um paradoxo metafísico. *A Biblioteca de Babel* e *Tlön, Uqbar, Orbis Tertius* continuam surpreendentemente atuais na era de sistemas generativos e arquivos infinitos.',
    quotes: [
      {
        id: 'quote-borges-1',
        text: 'O universo (que outros chamam a Biblioteca) compõe-se de um número indefinido, e talvez infinito, de galerias hexagonais.',
        page: 69,
        note: 'Abertura de A Biblioteca de Babel.',
      },
    ],
    updatedAt: '2026-12-20T18:40:00.000Z',
  },
  {
    id: 'sample-book-designing-data-intensive',
    title: 'Designing Data-Intensive Applications',
    author: 'Martin Kleppmann',
    totalPages: 616,
    currentPage: 145,
    status: 'PAUSED',
    format: 'KINDLE',
    rating: 5,
    startDate: '2026-10-08',
    review:
      'Excelente base sobre modelos de dados, índices `B-Tree` vs `LSM-Tree` e replicação. Pausado após a Parte I para consolidar anotações no Obsidian antes de entrar em sistemas distribuídos.',
    quotes: [
      {
        id: 'quote-ddia-1',
        text: 'Data models are perhaps the most important part of developing software, because they have such a profound effect: not only on how the software is written, but also on how we think about the problem that we are solving.',
        page: 27,
        note: 'Capítulo 2 — Data Models and Query Languages.',
      },
    ],
    updatedAt: '2026-12-10T11:20:00.000Z',
  },
];
