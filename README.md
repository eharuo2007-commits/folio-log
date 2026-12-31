# Folio Log

PWA (**Progressive Web App**) **Local-First** escrito em TypeScript estrito para registro pessoal de leituras, resenhas em Markdown e citações favoritas — projetado para uso diário fluido e offline tanto no **Android** quanto no **Windows**.

---

## Problema Resolvido

Quem lê em múltiplos suportes — como **Kindle**, e-readers portáteis dedicados (**Xteink**) e **livros físicos** — costuma sofrer com a fragmentação de progresso, notas e trechos grifados. Ao mesmo tempo, plataformas sociais de leitura exigem conta online permanente, conexão ativa e dificultam a extração limpa das próprias anotações para ferramentas de gestão de conhecimento pessoal (**Obsidian** / arquivos Markdown locais).

O **Folio Log** resolve essa lacuna mantendo um catálogo pessoal rápido, privado, instalável e 100% funcional offline, com exportação direta para `.md` (com frontmatter YAML padronizado) e backups completos portáteis em `.json`.

---

## Decisões de Arquitetura

### 1. Abordagem Local-First (Zero Backend Pago)
- **Propriedade dos dados e privacidade:** todos os registros permanecem no dispositivo da pessoa usuária, sem necessidade de autenticação, APIs externas ou custos recorrentes de infraestrutura.
- **Latência zero:** listagens, filtros e atualizações de página respondem instantaneamente, independentemente da qualidade da rede móvel.

### 2. Persistência com IndexedDB + Dexie.js
- Diferente do `localStorage` (síncrono, bloqueante e limitado a poucos megabytes de strings), o **IndexedDB** oferece armazenamento assíncrono estruturado, suporte a transações atômicas e índices secundários (`status`, `format`, `updatedAt`).
- O **Dexie.js** encapsula a API nativa de baixo nível com tipagem forte (`EntityTable<Book, 'id'>`) e consultas reativas (`liveQuery`), mantendo a interface React sincronizada automaticamente após cada escrita ou importação.

### 3. PWA Instalável e Offline-First (`vite-plugin-pwa`)
- O build gera automaticamente o `manifest.webmanifest` (com ícones dedicados e `maskable` para Android e desktop) e um **Service Worker** (Workbox) que faz o precache dos bundles JS, CSS, HTML e ícones.
- Após o primeiro acesso no Chrome ou Edge (Windows/Android), o aplicativo pode ser instalado na tela inicial/barra de tarefas e aberto integralmente sem conexão à internet.

### 4. Separação de Camadas e TypeScript `strict: true` (Sem `any`)
```text
src/
├── types/        # Contratos de domínio, unions literais e metadados de rótulos
├── services/     # Regras puras (progresso, validação, filtro, YAML/Markdown, backup JSON) + testes Vitest
├── db/           # Instância Dexie, transações IndexedDB e dados de exemplo
├── components/   # Componentes React + CSS Modules (Estante, Editor, Backup, Dialog nativo, Preview MD)
└── styles/       # Design tokens em dark mode sóbrio e camadas CSS (@layer)
```
As regras críticas de domínio vivem em funções puras em `src/services/`, desacopladas do React e do IndexedDB, o que permite testes unitários rápidos e determinísticos no **Vitest**.

---

## Como Rodar Localmente

Pré-requisito: **Node.js 20+** e **npm**.

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar servidor de desenvolvimento
npm run dev

# 3. Gerar build de produção (inclui checagem tsc -b + Service Worker PWA)
npm run build

# 4. Testar a versão de produção e o PWA localmente
npm run preview
```

### Versão Desktop no Windows (Tauri / `.exe`)

Pré-requisitos (além do Node.js): **Rust** (`rustup`), **Microsoft C++ Build Tools** (Visual Studio Build Tools com carga "Desktop development with C++") e **WebView2** (já presente no Windows 10/11).

```powershell
# Rodar em janela desktop durante desenvolvimento
npm run desktop:dev

# Gerar executável (.exe) e instaladores Windows (.exe NSIS / .msi)
npm run desktop:build
```

Saída gerada após o build:
- Executável direto: `src-tauri/target/release/folio-log.exe`
- Instaladores: `src-tauri/target/release/bundle/nsis/` e `src-tauri/target/release/bundle/msi/`

> **Nota:** o IndexedDB do app desktop é separado do navegador. Use **Backup & Obsidian → Baixar backup `.json`** para migrar seus livros.

---

## Como Rodar os Testes e Checagem de Tipos

```bash
# Executar suíte unitária completa (Vitest)
npm test

# Executar testes em modo observação (watch)
npm run test:watch

# Validar tipagem estrita TypeScript sem emitir arquivos
npm run typecheck
```

Os testes unitários em `src/services/bookDomain.test.ts` e `src/services/clippingsService.test.ts` cobrem:
- Cálculo e proteção de limites da porcentagem de progresso (`calculateProgressPercent`);
- Validação de invariantes de domínio (`currentPage <= totalPages`, obrigatoriedade de título/autoria, nota entre 1 e 5, coerência cronológica entre `startDate` e `endDate` e limite de página nas citações);
- Geração de arquivos Markdown com frontmatter YAML limpo e omissão segura de campos opcionais ausentes para o Obsidian (`generateBookMarkdown` e `toMarkdownFilename`);
- Filtragem textual insensível a acentos e validação estrita de pacotes de backup `.json`;
- Detecção automática, parsing multi-livro e deduplicação de destaques (`My Clippings.txt` delimitado por `==========` e exportações Markdown com `### Page N @ data` e notas após `---`).

### Integração Contínua (GitHub Actions)

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml): executa `npm ci`, `npm run typecheck`, `npm test` e `npm run build` a cada `push` ou `pull_request` na branch `main`.
- [`.github/workflows/release-windows.yml`](.github/workflows/release-windows.yml): gera automaticamente os instaladores Windows (`.exe` NSIS e `.msi` via Tauri) em rascunho de Release ao enviar uma tag `v*` (ou disparo manual via `workflow_dispatch`).

---

## Revisão Técnica / Próximos Passos

> **Nota de Revisão Manual:** A base de código foi revisada manualmente para garantir ausência total de `any` sob `strict: true`, validação consistente das invariantes (`currentPage <= totalPages`) nas três fronteiras de entrada (formulário, atualização rápida no banco e importação de JSON), escape seguro de strings no frontmatter YAML (evitando quebra por dois-pontos ou aspas em títulos) e renderização segura de Markdown via árvore React (sem `dangerouslySetInnerHTML`, prevenindo XSS ao importar backups externos).

**Próximos passos planejados para evoluções futuras:**
1. **Tags personalizadas por livro:** permitir categorização livre (ex.: `ficcao-cientifica`, `arquitetura-software`) refletida diretamente na lista `tags` do frontmatter YAML exportado ao Obsidian.
2. **Integração opcional com File System Access API (Desktop):** salvar notas `.md` diretamente em uma pasta do cofre Obsidian no Windows sem passar pela pasta de Downloads.
3. **Estatísticas de ritmo de leitura:** histórico opcional de sessões para estimar páginas por dia e previsão de término.
