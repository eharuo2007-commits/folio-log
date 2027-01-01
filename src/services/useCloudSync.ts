import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearGoogleDriveSyncMeta,
  getDefaultGoogleClientId,
  getDefaultGoogleClientSecret,
  isTauriNativeRuntime,
  readGoogleDriveSyncMeta,
  readStoredGoogleSession,
  refreshGoogleDriveToken,
  requestGoogleDriveToken,
  revokeGoogleDriveToken,
  saveGoogleClientId,
  saveGoogleClientSecret,
  saveGoogleDriveSyncMeta,
  saveGoogleSession,
  syncLibraryWithGoogleDrive,
  type GoogleDriveSyncMeta,
  type GoogleDriveTokenSession,
} from './googleDriveSyncService';

export type CloudSyncStatus = 'disconnected' | 'synced' | 'syncing' | 'pending' | 'offline' | 'error';

export interface CloudSyncController {
  status: CloudSyncStatus;
  isConnected: boolean;
  isSyncing: boolean;
  isNativeApp: boolean;
  clientId: string;
  clientSecret: string;
  autoSyncEnabled: boolean;
  lastSyncedAt?: string;
  errorMessage: string | null;
  lastSummary: string | null;
  setClientId: (value: string) => void;
  setClientSecret: (value: string) => void;
  setAutoSyncEnabled: (enabled: boolean) => void;
  connectAndSync: () => Promise<void>;
  syncNow: (silent?: boolean) => Promise<void>;
  disconnect: () => void;
  scheduleAutoSync: () => void;
}

const AUTO_SYNC_DEBOUNCE_MS = 2500;
const VISIBILITY_RESYNC_MIN_GAP_MS = 30_000;

export function useCloudSync(
  isOnline: boolean,
  onNotify: (message: string) => void,
): CloudSyncController {
  const [clientId, setClientIdState] = useState<string>(() => getDefaultGoogleClientId());
  const [clientSecret, setClientSecretState] = useState<string>(() =>
    getDefaultGoogleClientSecret(),
  );
  const [meta, setMeta] = useState<GoogleDriveSyncMeta>(() => readGoogleDriveSyncMeta());
  const [session, setSession] = useState<GoogleDriveTokenSession | null>(() =>
    readStoredGoogleSession(),
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [hasPendingChanges, setHasPendingChanges] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<string | null>(null);

  const isSyncingRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<number | null>(null);
  const lastSyncTimestampRef = useRef<number>(
    meta.lastSyncedAt ? Date.parse(meta.lastSyncedAt) || 0 : 0,
  );
  const sessionRef = useRef<GoogleDriveTokenSession | null>(session);
  sessionRef.current = session;

  const isNativeApp = isTauriNativeRuntime();
  const hasUsableSession =
    session !== null &&
    (Date.now() < session.expiresAt || Boolean(session.refreshToken));

  const setClientId = useCallback((value: string) => {
    setClientIdState(value);
    saveGoogleClientId(value);
    setErrorMessage(null);
  }, []);

  const setClientSecret = useCallback((value: string) => {
    setClientSecretState(value);
    saveGoogleClientSecret(value);
    setErrorMessage(null);
  }, []);

  const setAutoSyncEnabled = useCallback((enabled: boolean) => {
    setMeta((prev) => {
      const next: GoogleDriveSyncMeta = { ...prev, autoSyncEnabled: enabled };
      saveGoogleDriveSyncMeta(next);
      return next;
    });
  }, []);

  const resolveValidAccessToken = useCallback(
    async (interactive: boolean): Promise<string | null> => {
      const current = sessionRef.current;
      if (current && Date.now() < current.expiresAt) {
        return current.accessToken;
      }

      if (current?.refreshToken && clientId.trim().length > 0) {
        try {
          const refreshed = await refreshGoogleDriveToken(
            clientId,
            clientSecret,
            current.refreshToken,
          );
          setSession(refreshed);
          sessionRef.current = refreshed;
          return refreshed.accessToken;
        } catch (err) {
          if (!interactive) {
            throw err;
          }
        }
      }

      if (!interactive) {
        return null;
      }

      const fresh = await requestGoogleDriveToken(clientId, clientSecret, 'select_account');
      setSession(fresh);
      sessionRef.current = fresh;
      return fresh.accessToken;
    },
    [clientId, clientSecret],
  );

  const runSync = useCallback(
    async (interactive: boolean, silent: boolean): Promise<void> => {
      if (!isOnline) {
        if (!silent) {
          setErrorMessage(
            'Sem conexão com a internet. Suas alterações estão salvas localmente e serão sincronizadas quando reconectar.',
          );
        }
        return;
      }

      if (isSyncingRef.current) {
        return;
      }

      isSyncingRef.current = true;
      setIsSyncing(true);
      if (!silent) {
        setErrorMessage(null);
      }

      try {
        const accessToken = await resolveValidAccessToken(interactive);
        if (!accessToken) {
          return;
        }

        const outcome = await syncLibraryWithGoogleDrive(accessToken);
        const updatedMeta = readGoogleDriveSyncMeta();
        setMeta(updatedMeta);
        setHasPendingChanges(false);
        setErrorMessage(null);
        lastSyncTimestampRef.current = Date.now();

        const { addedLocally, updatedLocally, deletedLocally, pushedToRemote } = outcome.stats;
        const parts: string[] = [];
        if (addedLocally > 0) parts.push(`${addedLocally} recebido(s)`);
        if (updatedLocally > 0) parts.push(`${updatedLocally} atualizado(s)`);
        if (deletedLocally > 0) parts.push(`${deletedLocally} removido(s)`);
        if (pushedToRemote > 0) parts.push(`${pushedToRemote} enviado(s)`);

        const summaryText =
          parts.length > 0
            ? `Nuvem sincronizada (${parts.join(' · ')}) — ${outcome.totalActiveBooks} livro(s).`
            : `Biblioteca na nuvem em dia (${outcome.totalActiveBooks} livro(s)).`;

        setLastSummary(summaryText);
        if (!silent || addedLocally > 0 || updatedLocally > 0 || deletedLocally > 0) {
          onNotify(summaryText);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Falha inesperada ao sincronizar com o Google Drive.';
        setErrorMessage(msg);
        if (msg.includes('expirada') || msg.includes('401') || msg.includes('invalid_grant')) {
          saveGoogleSession(null);
          setSession(null);
          sessionRef.current = null;
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [isOnline, onNotify, resolveValidAccessToken],
  );

  const connectAndSync = useCallback(async () => {
    await runSync(true, false);
  }, [runSync]);

  const syncNow = useCallback(
    async (silent: boolean = false) => {
      await runSync(!silent, silent);
    },
    [runSync],
  );

  const disconnect = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (sessionRef.current) {
      revokeGoogleDriveToken(sessionRef.current.accessToken);
    }
    saveGoogleSession(null);
    setSession(null);
    sessionRef.current = null;
    clearGoogleDriveSyncMeta();
    setMeta(readGoogleDriveSyncMeta());
    setHasPendingChanges(false);
    setLastSummary(null);
    setErrorMessage(null);
    onNotify('Google Drive desconectado. Seus livros locais continuam salvos neste dispositivo.');
  }, [onNotify]);

  const scheduleAutoSync = useCallback(() => {
    if (!hasUsableSession || !meta.autoSyncEnabled) {
      return;
    }
    setHasPendingChanges(true);
    if (!isOnline) {
      return;
    }
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void runSync(false, true);
    }, AUTO_SYNC_DEBOUNCE_MS);
  }, [hasUsableSession, isOnline, meta.autoSyncEnabled, runSync]);

  // Sincronização automática ao abrir o app ou reconectar à internet
  useEffect(() => {
    if (!isOnline || !hasUsableSession || !meta.autoSyncEnabled) {
      return;
    }
    void runSync(false, true);
  }, [isOnline, hasUsableSession, meta.autoSyncEnabled, runSync]);

  // Sincronização automática ao voltar para o app (celular/tablet/PC)
  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        isOnline &&
        hasUsableSession &&
        meta.autoSyncEnabled &&
        Date.now() - lastSyncTimestampRef.current >= VISIBILITY_RESYNC_MIN_GAP_MS
      ) {
        void runSync(false, true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [hasUsableSession, isOnline, meta.autoSyncEnabled, runSync]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  let status: CloudSyncStatus = 'disconnected';
  if (!hasUsableSession) {
    status = 'disconnected';
  } else if (isSyncing) {
    status = 'syncing';
  } else if (!isOnline) {
    status = 'offline';
  } else if (errorMessage) {
    status = 'error';
  } else if (hasPendingChanges) {
    status = 'pending';
  } else {
    status = 'synced';
  }

  return {
    status,
    isConnected: hasUsableSession,
    isSyncing,
    isNativeApp,
    clientId,
    clientSecret,
    autoSyncEnabled: meta.autoSyncEnabled,
    lastSyncedAt: meta.lastSyncedAt,
    errorMessage,
    lastSummary,
    setClientId,
    setClientSecret,
    setAutoSyncEnabled,
    connectAndSync,
    syncNow,
    disconnect,
    scheduleAutoSync,
  };
}
