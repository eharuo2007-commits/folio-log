# Folio Log

Aplicativo **Local-First** multiplataforma (**Web/PWA**, **Windows Desktop** e **Android** para celular e tablet via **Tauri v2**) escrito em **TypeScript estrito** para registro pessoal de leituras, sincronização proporcional de páginas entre dispositivos, resenhas em Markdown, citações favoritas e sincronização automática na nuvem via **Google Drive**.

---

## Problema Resolvido

Quem lê em múltiplos suportes — como **Kindle**, e-readers portáteis (**Xteink**) e **livros físicos** — costuma sofrer com a fragmentação de progresso (o mesmo livro tem contagens de páginas diferentes em cada formato), anotações espalhadas e dificuldade para exportar trechos limpos para o **Obsidian**. Ao mesmo tempo, plataformas sociais de leitura exigem conta online permanente e não oferecem propriedade real dos dados.

O **Folio Log** resolve essa lacuna combinando:
- **Experiência 100% offline-first** (IndexedDB local instantâneo);
- **Leitura simultânea multimétodo** com cálculo automático da página equivalente em cada dispositivo;
- **Sincronização multidispositivo gratuita na nuvem** usando o próprio Google Drive do usuário (sem backend pago);
- **Exportação direta para Obsidian** (`.md` com frontmatter YAML limpo) e **importação de destaques** (`My Clippings.txt` e Markdown).

---

## Principais Funcionalidades (v1.1.0)

- **Leitura multimétodo com sincronização de páginas:** vincule 2 ou mais dispositivos/edições ao mesmo livro (ex.: *Xteink 336 pág.* + *Físico 288 pág.* + *Kindle 310 pág.*). Ao atualizar a página em qualquer um deles, o app recalcula automaticamente a página equivalente nos demais usando um `progressRatio` de alta precisão (`0..1`).
- **Sincronização automática na nuvem (Google Drive):** mantém PC, celular e tablet sincronizados via pasta privada `appDataFolder`, com login **OAuth 2.0 + PKCE** nativo, `refresh_token` persistente, auto-sync com *debounce* e propagação de exclusões via *tombstones* (`deletedAt`).
- **8 temas editoriais (Claro e Escuro):** suporte a modo **Sistema**, **Claro** e **Escuro** com 4 paletas cuidadosamente calibradas em cada modo:
  - *Escuro:* Editorial Noturno, Sépia Noturno, Bosque Profundo e Ametista.
  - *Claro:* Papel Editorial, Pergaminho, Folha de Sálvia e Névoa Lavanda.
- **Capas offline e Markdown seguro:** compressão automática de capas para armazenamento offline, editor/preview de resenhas em Markdown (sem `dangerouslySetInnerHTML`) e exportação `.md` com frontmatter YAML compatível com Obsidian Properties.
- **Importador de destaques:** leitura automática de `My Clippings.txt` (Kindle/e-readers) e notas Markdown com deduplicação por trecho.
- **Multiplataforma real:** instalável como **PWA**, executável nativo **Windows** (`.exe`/`.msi`) e **APK Android** com tela cheia imersiva, ícones adaptativos, exportação via **Web Share API** e layout responsivo para celular e tablet (retrato e paisagem).

---

## Decisões de Arquitetura

### 1. Local-First + Nuvem Zero-Backend (Google Drive)
- **IndexedDB como fonte imediata:** toda leitura, filtro ou atualização de página ocorre localmente com latência zero, mesmo sem internet.
- **Motor de merge bidirecional (`syncMergeService.ts`):** mescla snapshots locais e remotos por livro usando *Last-Write-Wins* (`updatedAt`) combinado com exclusão lógica (*tombstones* `deletedAt`), evitando que livros apagados em um aparelho reapareçam vindos de outro.
- **OAuth 2.0 + PKCE nativo sem bloqueio de WebView:** no Desktop (Windows) e no Android (Tauri v2), um servidor local efêmero em Rust (`TcpListener` em `127.0.0.1:0`) recebe o retorno do navegador do sistema (Edge/Chrome), evitando o bloqueio `disallowed_useragent` de WebViews e obtendo `refresh_token` sem necessidade de servidor intermediário.

### 2. Persistência com IndexedDB + Dexie.js (Migração v1 → v2)
- O **Dexie.js** encapsula o IndexedDB com tipagem estrita (`EntityTable<Book, 'id'>`), transações atômicas e consultas reativas (`liveQuery`).
- A versão 2 do schema realiza migração automática (`.upgrade()`) de livros antigos para o modelo multimétodo (`readingMethods` + `progressRatio`), mantendo retrocompatibilidade total com backups JSON `version: 1` e `version: 2`.

### 3. Sistema de Temas Moderno (Sem FOUC)
- Baseado em `color-scheme`, função CSS `light-dark()` (com fallback para `prefers-color-scheme`), tokens semânticos em `@layer theme` e script inline síncrono em `index.html` para aplicar modo e paleta antes do primeiro *paint*, sincronizando alterações entre abas via evento `storage`.

### 4. Separação de Camadas e TypeScript `strict: true` (Sem `any`)
```text
src/
├── types/        # Contratos de domínio (Book, ReadingMethod, envelopes de backup/sync)
├── services/     # Regras puras (domínio, sync multimétodo, merge bidirecional, Google Drive OAuth, temas, Markdown, clippings) + testes Vitest
├── db/           # Instância Dexie (v1/v2), repositório transacional e dados de exemplo
├── components/   # Componentes React + CSS Modules (Estante, Editor, Backup, GoogleDriveSyncCard, ThemeSwitcher, Dialog nativo)
└── styles/       # Design tokens (8 paletas claro/escuro) e camadas CSS (@layer)

src-tauri/
├── src/lib.rs    # Entry point Desktop/Mobile + comandos Rust de OAuth loopback (TcpListener)
└── gen/android/  # Projeto Android (Tauri v2), tela cheia imersiva e ponte Kotlin para navegador externo
```

---

## Como Rodar Localmente

Pré-requisito: **Node.js 20+** e **npm**.

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar servidor de desenvolvimento web
npm run dev

# 3. Gerar build de produção (inclui checagem tsc -b + Service Worker PWA)
npm run build

# 4. Testar a versão de produção e o PWA localmente
npm run preview
```

### Versão Desktop no Windows (Tauri v2 / `.exe` e `.msi`)

Pré-requisitos: **Rust** (`rustup`), **Microsoft C++ Build Tools** (Visual Studio Build Tools com carga "Desktop development with C++") e **WebView2**.

```powershell
# Rodar em janela desktop durante desenvolvimento
npm run desktop:dev

# Gerar executável (.exe) e instaladores Windows (.exe NSIS / .msi)
npm run desktop:build
```

Saída gerada em:
- `src-tauri/target/release/folio-log.exe`
- `src-tauri/target/release/bundle/nsis/` e `src-tauri/target/release/bundle/msi/`

### Versão Android (Celular e Tablet via Tauri v2)

Pré-requisitos: **Android SDK** (`platform-tools`, `platforms;android-35`, `build-tools;35.0.0`), **NDK**, variáveis `ANDROID_HOME` / `NDK_HOME` configuradas e targets Rust para Android:

```powershell
# Instalar targets Rust para Android (apenas 1 vez)
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android

# Rodar direto no aparelho conectado via USB
npm run android:dev

# Gerar APK assinável de teste pronto para instalação em celular/tablet
npx tauri android build --apk --debug

# Ou gerar APK de release
npm run android:build
```

### Sincronização com Google Drive (Opcional)

Você pode colar seu **Client ID** e **Client Secret** (tipo *Aplicativo para computador* do Google Cloud Console, com **Google Drive API** ativada) diretamente na aba **Backup & Obsidian → Biblioteca na Nuvem**, ou pré-configurar via `.env` antes do build:

```env
VITE_GOOGLE_CLIENT_ID=seu-client-id.apps.googleusercontent.com
VITE_GOOGLE_CLIENT_SECRET=seu-client-secret
```

*(O arquivo `.env` está protegido no `.gitignore` para nunca expor credenciais no repositório.)*

---

## Testes Unitários e Qualidade

```bash
# Executar suíte unitária completa (Vitest — 23 testes)
npm test

# Executar testes em modo observação (watch)
npm run test:watch

# Validar tipagem estrita TypeScript sem emitir arquivos
npm run typecheck
```

Os testes em `src/services/bookDomain.test.ts` e `src/services/clippingsService.test.ts` cobrem:
- Cálculo de progresso, validação estrita de invariantes e filtragem sem acentos (incluindo formatos secundários);
- Sincronização proporcional de páginas entre múltiplos dispositivos (`syncReadingMethodsFromMethod` e `syncReadingMethodsFromRatio`);
- Motor de merge bidirecional da nuvem com resolução *Last-Write-Wins* e propagação de exclusões (`mergeLibrarySnapshots`);
- Validação de temas claro/escuro (`themeService`), capas offline/HTTPS (`coverImageService`), backups JSON v1/v2 e exportação Markdown para Obsidian;
- Parsing multi-livro e deduplicação de destaques (`My Clippings.txt` e Markdown).

### Integração Contínua (GitHub Actions)

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml): executa `npm ci`, `npm run typecheck`, `npm test` e `npm run build` a cada `push` ou `pull_request` na branch `main`.
- [`.github/workflows/release-windows.yml`](.github/workflows/release-windows.yml): gera automaticamente os instaladores Windows (`.exe` NSIS e `.msi` via Tauri) em rascunho de Release ao enviar uma tag `v*` (ou disparo manual via `workflow_dispatch`).
