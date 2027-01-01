import type { Book, LibrarySyncEnvelope } from '../types/book';
import { applyMergedSyncBooks, getAllBooksIncludingDeleted } from '../db/bookRepository';
import { parseAndValidateLibraryBackup } from './backupService';
import { createUuid, normalizeBookEntity } from './bookDomain';
import { mergeLibrarySnapshots, type SyncMergeStats } from './syncMergeService';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_SYNC_FILENAME = 'folio-log-sync.json';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

const STORAGE_KEY_CLIENT_ID = 'folio-log-gdrive-client-id';
const STORAGE_KEY_CLIENT_SECRET = 'folio-log-gdrive-client-secret';
const STORAGE_KEY_META = 'folio-log-gdrive-meta';
const STORAGE_KEY_SESSION = 'folio-log-gdrive-session';

export interface GoogleDriveSyncMeta {
  deviceId: string;
  lastSyncedAt?: string;
  fileId?: string;
  autoSyncEnabled: boolean;
}

export interface GoogleDriveTokenSession {
  accessToken: string;
  expiresAt: number;
  refreshToken?: string;
}

export interface GoogleDriveSyncOutcome {
  syncedAt: string;
  stats: SyncMergeStats;
  totalActiveBooks: number;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: '' | 'consent' | 'select_account' }) => void;
}

interface GisNamespace {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (response: GisTokenResponse) => void;
        error_callback?: (error: { type?: string; message?: string }) => void;
      }) => GisTokenClient;
      revoke: (accessToken: string, done?: () => void) => void;
    };
  };
}

interface TauriInternals {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface FolioAndroidBridge {
  openExternalUrl: (url: string) => void;
}

declare global {
  interface Window {
    google?: GisNamespace;
    __TAURI_INTERNALS__?: TauriInternals;
    FolioAndroid?: FolioAndroidBridge;
  }
}

export function isTauriNativeRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.__TAURI_INTERNALS__?.invoke === 'function'
  );
}

export function getDefaultGoogleClientId(): string {
  const fromEnv = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';
  if (typeof window === 'undefined') {
    return fromEnv;
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY_CLIENT_ID)?.trim();
    if (stored) {
      return stored;
    }
  } catch {
    // ignore
  }
  return fromEnv;
}

export function saveGoogleClientId(clientId: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const trimmed = clientId.trim();
    if (trimmed.length === 0) {
      window.localStorage.removeItem(STORAGE_KEY_CLIENT_ID);
    } else {
      window.localStorage.setItem(STORAGE_KEY_CLIENT_ID, trimmed);
    }
  } catch {
    // ignore
  }
}

export function getDefaultGoogleClientSecret(): string {
  const fromEnv = (import.meta.env.VITE_GOOGLE_CLIENT_SECRET as string | undefined)?.trim() ?? '';
  if (typeof window === 'undefined') {
    return fromEnv;
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY_CLIENT_SECRET)?.trim();
    if (stored) {
      return stored;
    }
  } catch {
    // ignore
  }
  return fromEnv;
}

export function saveGoogleClientSecret(clientSecret: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const trimmed = clientSecret.trim();
    if (trimmed.length === 0) {
      window.localStorage.removeItem(STORAGE_KEY_CLIENT_SECRET);
    } else {
      window.localStorage.setItem(STORAGE_KEY_CLIENT_SECRET, trimmed);
    }
  } catch {
    // ignore
  }
}

export function readStoredGoogleSession(): GoogleDriveTokenSession | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SESSION);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<GoogleDriveTokenSession>;
    if (
      typeof parsed.accessToken === 'string' &&
      parsed.accessToken.length > 0 &&
      typeof parsed.expiresAt === 'number'
    ) {
      return {
        accessToken: parsed.accessToken,
        expiresAt: parsed.expiresAt,
        refreshToken:
          typeof parsed.refreshToken === 'string' && parsed.refreshToken.length > 0
            ? parsed.refreshToken
            : undefined,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveGoogleSession(session: GoogleDriveTokenSession | null): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    if (!session) {
      window.localStorage.removeItem(STORAGE_KEY_SESSION);
    } else {
      window.localStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(session));
    }
  } catch {
    // ignore
  }
}

export function readGoogleDriveSyncMeta(): GoogleDriveSyncMeta {
  if (typeof window === 'undefined') {
    return { deviceId: 'server', autoSyncEnabled: true };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_META);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GoogleDriveSyncMeta>;
      if (typeof parsed.deviceId === 'string' && parsed.deviceId.trim().length > 0) {
        return {
          deviceId: parsed.deviceId,
          lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : undefined,
          fileId: typeof parsed.fileId === 'string' ? parsed.fileId : undefined,
          autoSyncEnabled:
            typeof parsed.autoSyncEnabled === 'boolean' ? parsed.autoSyncEnabled : true,
        };
      }
    }
  } catch {
    // ignore
  }

  const fresh: GoogleDriveSyncMeta = { deviceId: createUuid(), autoSyncEnabled: true };
  saveGoogleDriveSyncMeta(fresh);
  return fresh;
}

export function saveGoogleDriveSyncMeta(meta: GoogleDriveSyncMeta): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY_META, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

export function clearGoogleDriveSyncMeta(): void {
  const current = readGoogleDriveSyncMeta();
  saveGoogleDriveSyncMeta({
    deviceId: current.deviceId,
    autoSyncEnabled: current.autoSyncEnabled,
  });
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const verifier = toBase64Url(randomBytes);
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

async function openExternalBrowser(url: string): Promise<void> {
  if (typeof window !== 'undefined' && typeof window.FolioAndroid?.openExternalUrl === 'function') {
    window.FolioAndroid.openExternalUrl(url);
    return;
  }
  if (isTauriNativeRuntime()) {
    await window.__TAURI_INTERNALS__!.invoke('open_external_url', { url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

async function authenticateWithTauriPkce(
  clientId: string,
  clientSecret: string,
): Promise<GoogleDriveTokenSession> {
  const tauriInvoke = window.__TAURI_INTERNALS__!.invoke;
  const port = await tauriInvoke<number>('prepare_oauth_loopback');
  const redirectUri = `http://127.0.0.1:${port}/callback`;
  const { verifier, challenge } = await createPkcePair();

  const params = new URLSearchParams({
    client_id: clientId.trim(),
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: DRIVE_SCOPE,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent',
  });

  const authUrl = `${GOOGLE_AUTH_URL}?${params.toString()}`;
  const callbackPromise = tauriInvoke<string>('wait_oauth_callback');
  await openExternalBrowser(authUrl);
  const code = await callbackPromise;

  const tokenParams = new URLSearchParams({
    client_id: clientId.trim(),
    code,
    code_verifier: verifier,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  });

  if (clientSecret.trim().length > 0) {
    tokenParams.set('client_secret', clientSecret.trim());
  }

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenParams.toString(),
  });

  const payload = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !payload.access_token) {
    throw new Error(
      payload.error_description ||
        payload.error ||
        `Falha ao trocar código OAuth (HTTP ${response.status}). Verifique Client ID e Client Secret.`,
    );
  }

  const expiresInSec = typeof payload.expires_in === 'number' ? payload.expires_in : 3500;
  const session: GoogleDriveTokenSession = {
    accessToken: payload.access_token,
    expiresAt: Date.now() + Math.max(60, expiresInSec - 60) * 1000,
    ...(payload.refresh_token ? { refreshToken: payload.refresh_token } : {}),
  };

  saveGoogleSession(session);
  return session;
}

export async function refreshGoogleDriveToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string,
): Promise<GoogleDriveTokenSession> {
  const params = new URLSearchParams({
    client_id: clientId.trim(),
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  if (clientSecret.trim().length > 0) {
    params.set('client_secret', clientSecret.trim());
  }

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  const payload = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !payload.access_token) {
    throw new Error(
      payload.error_description ||
        payload.error ||
        'Sessão do Google Drive expirada. Conecte novamente.',
    );
  }

  const expiresInSec = typeof payload.expires_in === 'number' ? payload.expires_in : 3500;
  const updated: GoogleDriveTokenSession = {
    accessToken: payload.access_token,
    expiresAt: Date.now() + Math.max(60, expiresInSec - 60) * 1000,
    refreshToken,
  };
  saveGoogleSession(updated);
  return updated;
}

let gisLoadPromise: Promise<void> | null = null;

function ensureGoogleIdentityScriptLoaded(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Identity Services requer ambiente de navegador.'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) {
    return gisLoadPromise;
  }

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('Não foi possível carregar o script de login do Google (verifique a internet).'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Não foi possível carregar o script de login do Google (verifique a internet).'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export async function requestGoogleDriveToken(
  clientId: string,
  clientSecret: string = '',
  prompt: '' | 'consent' | 'select_account' = 'select_account',
): Promise<GoogleDriveTokenSession> {
  const trimmedId = clientId.trim();
  if (trimmedId.length === 0) {
    throw new Error('Informe o Client ID OAuth do Google Cloud antes de conectar.');
  }

  if (isTauriNativeRuntime()) {
    return authenticateWithTauriPkce(trimmedId, clientSecret);
  }

  await ensureGoogleIdentityScriptLoaded();

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Biblioteca Google Identity Services indisponível neste ambiente.');
  }

  return new Promise<GoogleDriveTokenSession>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: trimmedId,
      scope: DRIVE_SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(
            new Error(
              response.error_description ||
                response.error ||
                'Autorização com o Google Drive cancelada ou recusada.',
            ),
          );
          return;
        }
        const expiresInSec = typeof response.expires_in === 'number' ? response.expires_in : 3500;
        const session: GoogleDriveTokenSession = {
          accessToken: response.access_token,
          expiresAt: Date.now() + Math.max(60, expiresInSec - 60) * 1000,
        };
        saveGoogleSession(session);
        resolve(session);
      },
      error_callback: (err) => {
        reject(
          new Error(
            err.message ||
              'Não foi possível abrir o pop-up de login do Google. Verifique se pop-ups estão permitidos.',
          ),
        );
      },
    });

    client.requestAccessToken({ prompt });
  });
}

export function revokeGoogleDriveToken(accessToken: string): void {
  try {
    window.google?.accounts?.oauth2?.revoke(accessToken);
  } catch {
    // ignore
  }
}

async function findRemoteSyncFileId(accessToken: string): Promise<string | null> {
  const query = encodeURIComponent(`name='${DRIVE_SYNC_FILENAME}' and trashed=false`);
  const url = `${DRIVE_FILES_API}?spaces=appDataFolder&fields=files(id,name,modifiedTime)&q=${query}`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('Sessão do Google Drive expirada. Conecte novamente para sincronizar.');
    }
    throw new Error(`Falha ao consultar Google Drive (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as { files?: Array<{ id?: string }> };
  return data.files?.[0]?.id ?? null;
}

async function downloadRemoteSyncBooks(accessToken: string, fileId: string): Promise<Book[]> {
  const url = `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error(`Falha ao baixar biblioteca do Google Drive (HTTP ${response.status}).`);
  }

  const rawText = await response.text();
  if (rawText.trim().length === 0) {
    return [];
  }

  const parsed = parseAndValidateLibraryBackup(rawText);
  if (!parsed.ok) {
    throw new Error(`Arquivo remoto do Google Drive inválido: ${parsed.error}`);
  }
  return parsed.books;
}

async function uploadRemoteSyncEnvelope(
  accessToken: string,
  envelope: LibrarySyncEnvelope,
  existingFileId: string | null,
): Promise<string> {
  const boundary = `folio_log_sync_${Date.now()}`;
  const metadata = existingFileId
    ? { name: DRIVE_SYNC_FILENAME, mimeType: 'application/json' }
    : { name: DRIVE_SYNC_FILENAME, parents: ['appDataFolder'], mimeType: 'application/json' };

  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(envelope),
    `--${boundary}--`,
  ].join('\r\n');

  const url = existingFileId
    ? `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id`
    : `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id`;

  const response = await fetch(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!response.ok) {
    throw new Error(`Falha ao enviar dados para o Google Drive (HTTP ${response.status}).`);
  }

  const result = (await response.json()) as { id?: string };
  return result.id ?? existingFileId ?? '';
}

export async function syncLibraryWithGoogleDrive(
  accessToken: string,
): Promise<GoogleDriveSyncOutcome> {
  const meta = readGoogleDriveSyncMeta();

  let fileId = meta.fileId ?? null;
  let remoteBooks: Book[] = [];

  if (fileId) {
    try {
      remoteBooks = await downloadRemoteSyncBooks(accessToken, fileId);
    } catch {
      fileId = await findRemoteSyncFileId(accessToken);
      remoteBooks = fileId ? await downloadRemoteSyncBooks(accessToken, fileId) : [];
    }
  } else {
    fileId = await findRemoteSyncFileId(accessToken);
    if (fileId) {
      remoteBooks = await downloadRemoteSyncBooks(accessToken, fileId);
    }
  }

  const localBooks = await getAllBooksIncludingDeleted();
  const mergeResult = mergeLibrarySnapshots(localBooks, remoteBooks);

  await applyMergedSyncBooks(mergeResult.mergedBooks);

  const syncedAt = new Date().toISOString();
  let resolvedFileId = fileId;

  if (!fileId || mergeResult.needsRemoteUpload) {
    const envelope: LibrarySyncEnvelope = {
      app: 'folio-log',
      version: 2,
      syncedAt,
      deviceId: meta.deviceId,
      books: mergeResult.mergedBooks.map(normalizeBookEntity),
    };
    resolvedFileId = await uploadRemoteSyncEnvelope(accessToken, envelope, fileId);
  }

  saveGoogleDriveSyncMeta({
    deviceId: meta.deviceId,
    lastSyncedAt: syncedAt,
    fileId: resolvedFileId || undefined,
    autoSyncEnabled: meta.autoSyncEnabled,
  });

  const totalActiveBooks = mergeResult.mergedBooks.filter((b) => !b.deletedAt).length;

  return {
    syncedAt,
    stats: mergeResult.stats,
    totalActiveBooks,
  };
}
