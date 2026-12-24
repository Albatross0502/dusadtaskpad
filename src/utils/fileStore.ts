/**
 * DUSAD TASKPAD — Browser IndexedDB File Store
 * Stores larger task attachment blobs (> 350 KB, up to 5 MB demo cap) locally
 * inside the user's browser. Not a shared company drive or cloud backup.
 */

const DB_NAME = 'dusad_taskpad_files_v1';
const DB_VERSION = 1;
const STORE_NAME = 'attachments';

export const MAX_INDEXEDDB_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB per file demo cap

interface StoredBlobEntry {
  id: string;
  blob: Blob;
  name: string;
  mimeType: string;
  sizeBytes: number;
  savedAt: string;
}

export function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openFileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbSupported()) {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };
    request.onblocked = () =>
      reject(new Error('IndexedDB upgrade is blocked by another open browser tab.'));
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

export async function saveFileBlob(
  id: string,
  file: Blob,
  meta: { name: string; mimeType: string; sizeBytes: number }
): Promise<{ ok: boolean; error?: string }> {
  let db: IDBDatabase | null = null;
  try {
    db = await openFileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const entry: StoredBlobEntry = {
        id,
        blob: file,
        name: meta.name,
        mimeType: meta.mimeType,
        sizeBytes: meta.sizeBytes,
        savedAt: new Date().toISOString(),
      };
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write file to IndexedDB.'));
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Browser IndexedDB write failed.',
    };
  } finally {
    db?.close();
  }
}

export async function getFileBlob(id: string): Promise<Blob | null> {
  if (!isIndexedDbSupported()) {
    return null;
  }
  let db: IDBDatabase | null = null;
  try {
    db = await openFileDb();
    const entry = await new Promise<StoredBlobEntry | undefined>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result as StoredBlobEntry | undefined);
      req.onerror = () => reject(req.error ?? new Error('Failed to read file from IndexedDB.'));
    });
    return entry?.blob ?? null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function deleteFileBlob(id: string): Promise<void> {
  if (!isIndexedDbSupported()) {
    return;
  }
  let db: IDBDatabase | null = null;
  try {
    db = await openFileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete file from IndexedDB.'));
    });
  } catch {
    // Ignore cleanup errors in demo mode
  } finally {
    db?.close();
  }
}

export interface IndexedDbStats {
  supported: boolean;
  count: number;
  totalBytes: number;
}

export async function getIndexedDbStats(): Promise<IndexedDbStats> {
  if (!isIndexedDbSupported()) {
    return { supported: false, count: 0, totalBytes: 0 };
  }
  let db: IDBDatabase | null = null;
  try {
    db = await openFileDb();
    const entries = await new Promise<StoredBlobEntry[]>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as StoredBlobEntry[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Failed to inspect IndexedDB.'));
    });
    const totalBytes = entries.reduce((sum, item) => {
      const bytes = item.sizeBytes;
      return sum + (Number.isFinite(bytes) && bytes > 0 ? bytes : 0);
    }, 0);
    return { supported: true, count: entries.length, totalBytes };
  } catch {
    return { supported: false, count: 0, totalBytes: 0 };
  } finally {
    db?.close();
  }
}

export async function clearAllFileBlobs(): Promise<{ ok: boolean; error?: string }> {
  if (!isIndexedDbSupported()) {
    return { ok: true };
  }
  let db: IDBDatabase | null = null;
  try {
    db = await openFileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear IndexedDB store.'));
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to clear browser IndexedDB attachments.',
    };
  } finally {
    db?.close();
  }
}

