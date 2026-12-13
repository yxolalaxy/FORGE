/** Accès IndexedDB (F1.5) : un magasin clé → texte. Seul fichier de src/save/ qui touche au navigateur. */
import type { SaveStore } from './index';

const DB_NAME = 'forge';
const STORE_NAME = 'saves';
/** Au-delà, IndexedDB est jugé indisponible (certains navigateurs ne répondent jamais). */
const OPEN_TIMEOUT_MS = 3000;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('IndexedDB ne répond pas')), OPEN_TIMEOUT_MS);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE_NAME);
    req.onsuccess = () => {
      clearTimeout(timer);
      resolve(req.result);
    };
    req.onerror = () => {
      clearTimeout(timer);
      reject(req.error);
    };
  });
}

export function openIndexedDbStore(): SaveStore {
  let db: Promise<IDBDatabase> | null = null;

  async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    db ??= openDb();
    const tx = (await db).transaction(STORE_NAME, mode);
    const req = op(tx.objectStore(STORE_NAME));
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  return {
    async read(key) {
      const v: unknown = await run('readonly', (s) => s.get(key));
      return v === undefined ? null : String(v);
    },
    async write(key, text) {
      await run('readwrite', (s) => s.put(text, key));
    },
    async remove(key) {
      await run('readwrite', (s) => s.delete(key));
    },
  };
}
