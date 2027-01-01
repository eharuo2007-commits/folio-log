import { useId } from 'react';
import type { CloudSyncController } from '../services/useCloudSync';
import styles from './GoogleDriveSyncCard.module.css';

export interface GoogleDriveSyncCardProps {
  isOnline: boolean;
  cloudSync: CloudSyncController;
}

export function GoogleDriveSyncCard({ isOnline, cloudSync }: GoogleDriveSyncCardProps) {
  const clientIdInputId = useId();
  const clientSecretInputId = useId();
  const autoSyncInputId = useId();

  const {
    isConnected,
    isSyncing,
    isNativeApp,
    clientId,
    clientSecret,
    autoSyncEnabled,
    lastSyncedAt,
    errorMessage,
    lastSummary,
    setClientId,
    setClientSecret,
    setAutoSyncEnabled,
    connectAndSync,
    syncNow,
    disconnect,
  } = cloudSync;

  return (
    <section className={styles.card} aria-labelledby="gdrive-sync-heading">
      <div className={styles.header}>
        <div>
          <div className={styles.titleRow}>
            <h2 id="gdrive-sync-heading" className={styles.title}>
              Biblioteca na Nuvem — Google Drive
            </h2>
            <span className={isConnected ? styles.badgeConnected : styles.badgeIdle}>
              {isConnected ? 'Vinculado (Auto-sync)' : 'Local-First'}
            </span>
          </div>
          <p className={styles.subtitle}>
            Mantenha sua biblioteca sincronizada automaticamente entre Desktop Windows, celular e
            tablet Android usando o seu próprio Google Drive (<code>appDataFolder</code>). Toda
            alteração de página, livro, resenha ou exclusão é sincronizada em segundo plano.
          </p>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            disabled={isSyncing || !isOnline || clientId.trim().length === 0}
            onClick={() => void (isConnected ? syncNow(false) : connectAndSync())}
            className={styles.primaryBtn}
          >
            {isSyncing
              ? 'Sincronizando...'
              : isConnected
                ? 'Sincronizar agora'
                : 'Vincular Google Drive'}
          </button>

          {isConnected && (
            <button type="button" onClick={disconnect} className={styles.secondaryBtn}>
              Desvincular
            </button>
          )}
        </div>
      </div>

      <div className={styles.configBox}>
        <div className={styles.fieldRow}>
          <div className={styles.field}>
            <label htmlFor={clientIdInputId} className={styles.label}>
              Google OAuth Client ID {isNativeApp ? '(Aplicativo para computador)' : '(Web)'}
            </label>
            <input
              id={clientIdInputId}
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="1234567890-xxxxxxxx.apps.googleusercontent.com"
              spellCheck={false}
              autoComplete="off"
              className={styles.input}
            />
          </div>

          {isNativeApp && (
            <div className={styles.field}>
              <label htmlFor={clientSecretInputId} className={styles.label}>
                Client Secret (chave do cliente Desktop)
              </label>
              <input
                id={clientSecretInputId}
                type="password"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder="GOCSPX-..."
                spellCheck={false}
                autoComplete="off"
                className={styles.input}
              />
            </div>
          )}
        </div>

        <label htmlFor={autoSyncInputId} className={styles.checkboxRow}>
          <input
            id={autoSyncInputId}
            type="checkbox"
            checked={autoSyncEnabled}
            onChange={(e) => setAutoSyncEnabled(e.target.checked)}
          />
          <span>
            Sincronizar automaticamente ao abrir o app, alterar páginas ou editar livros
          </span>
        </label>

        <p className={styles.hint}>
          {lastSyncedAt
            ? `Última sincronização: ${new Date(lastSyncedAt).toLocaleString('pt-BR')}`
            : 'Nenhuma sincronização realizada neste dispositivo ainda.'}
          {!isOnline && ' · Você está offline — as alterações serão enviadas ao reconectar.'}
        </p>
      </div>

      {errorMessage && (
        <div role="alert" className={styles.errorBox}>
          {errorMessage}
        </div>
      )}

      {lastSummary && !errorMessage && (
        <div role="status" className={styles.successBox}>
          {lastSummary}
        </div>
      )}

      <details className={styles.guideDetails}>
        <summary className={styles.guideSummary}>
          Como configurar o Google Drive uma única vez para PC + Android (3 passos)
        </summary>
        <ol className={styles.guideSteps}>
          <li>
            No <strong>Google Cloud Console</strong>, crie um projeto gratuito e ative a{' '}
            <strong>Google Drive API</strong>.
          </li>
          <li>
            Em <strong>Tela de permissão OAuth (Audience)</strong>, selecione uso{' '}
            <em>Externo</em> (modo <em>Testing</em>) e adicione o seu e-mail Google em{' '}
            <em>Test users</em>.
          </li>
          <li>
            Em <strong>Credenciais → Criar ID do cliente OAuth</strong>, escolha{' '}
            <strong>Aplicativo para computador (Desktop app)</strong>. Copie o{' '}
            <strong>Client ID</strong> e o <strong>Client Secret</strong> nos campos acima (ou
            defina <code>VITE_GOOGLE_CLIENT_ID</code> e <code>VITE_GOOGLE_CLIENT_SECRET</code> no
            arquivo <code>.env</code> antes de gerar o build para já vir pronto em todos os seus
            dispositivos).
          </li>
        </ol>
      </details>
    </section>
  );
}
