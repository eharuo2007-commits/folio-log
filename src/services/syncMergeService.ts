import type { Book } from '../types/book';
import { normalizeBookEntity } from './bookDomain';

export interface SyncMergeStats {
  addedLocally: number;
  updatedLocally: number;
  deletedLocally: number;
  pushedToRemote: number;
  unchanged: number;
}

export interface SyncMergeResult {
  mergedBooks: Book[];
  stats: SyncMergeStats;
  needsRemoteUpload: boolean;
}

/**
 * Mescla bidirecionalmente a biblioteca local e a remota (Google Drive)
 * usando Last-Write-Wins por `updatedAt` com suporte a tombstones (`deletedAt`).
 */
export function mergeLibrarySnapshots(
  localBooks: readonly Book[],
  remoteBooks: readonly Book[],
): SyncMergeResult {
  const localMap = new Map<string, Book>();
  for (const book of localBooks) {
    localMap.set(book.id, normalizeBookEntity(book));
  }

  const remoteMap = new Map<string, Book>();
  for (const book of remoteBooks) {
    remoteMap.set(book.id, normalizeBookEntity(book));
  }

  const allIds = new Set<string>([...localMap.keys(), ...remoteMap.keys()]);
  const mergedBooks: Book[] = [];

  const stats: SyncMergeStats = {
    addedLocally: 0,
    updatedLocally: 0,
    deletedLocally: 0,
    pushedToRemote: 0,
    unchanged: 0,
  };

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);

    if (local && !remote) {
      mergedBooks.push(local);
      stats.pushedToRemote += 1;
      continue;
    }

    if (!local && remote) {
      mergedBooks.push(remote);
      if (remote.deletedAt) {
        stats.deletedLocally += 1;
      } else {
        stats.addedLocally += 1;
      }
      continue;
    }

    if (local && remote) {
      if (remote.updatedAt > local.updatedAt) {
        mergedBooks.push(remote);
        if (remote.deletedAt && !local.deletedAt) {
          stats.deletedLocally += 1;
        } else {
          stats.updatedLocally += 1;
        }
      } else if (local.updatedAt > remote.updatedAt) {
        mergedBooks.push(local);
        stats.pushedToRemote += 1;
      } else if (remote.deletedAt && !local.deletedAt) {
        mergedBooks.push(remote);
        stats.deletedLocally += 1;
      } else if (local.deletedAt && !remote.deletedAt) {
        mergedBooks.push(local);
        stats.pushedToRemote += 1;
      } else {
        mergedBooks.push(local);
        stats.unchanged += 1;
      }
    }
  }

  mergedBooks.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return {
    mergedBooks,
    stats,
    needsRemoteUpload: stats.pushedToRemote > 0 || remoteBooks.length === 0,
  };
}
