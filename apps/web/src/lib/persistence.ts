import { upgradeProject, type Project } from '@studio/core';

const DB_NAME = 'ai-design-studio-db';
const DB_VERSION = 2;
const STORE_NAME = 'projects';
const ACTIVE_ID_KEY = '__active_project_id__';

export interface PersistenceResult<T = void> {
  ok: boolean;
  value?: T;
  error?: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable in this environment'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function projectKey(id: string): string {
  return `project:${id}`;
}

export async function saveAutosaveProject(project: Project): Promise<PersistenceResult> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(project, projectKey(project.id));
      store.put(project.id, ACTIVE_ID_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Local autosave failed',
    };
  } finally {
    db?.close();
  }
}

export async function loadAutosaveProject(): Promise<PersistenceResult<Project | null>> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const idReq = store.get(ACTIVE_ID_KEY);
      idReq.onsuccess = () => {
        const activeId = typeof idReq.result === 'string' ? idReq.result : null;
        const key = activeId ? projectKey(activeId) : 'current_project';
        const projReq = store.get(key);
        projReq.onsuccess = () => resolve(projReq.result ?? null);
        projReq.onerror = () => reject(projReq.error);
      };
      idReq.onerror = () => reject(idReq.error);
    });
    if (!raw) return { ok: true, value: null };
    return { ok: true, value: upgradeProject(raw) };
  } catch (err) {
    return {
      ok: false,
      value: null,
      error: err instanceof Error ? err.message : 'Failed to load local autosave',
    };
  } finally {
    db?.close();
  }
}
