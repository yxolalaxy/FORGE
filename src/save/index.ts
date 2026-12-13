/**
 * Sauvegarde locale (F1.5) : chargement, écritures en série et remise à zéro.
 * Le stockage est injecté (IndexedDB en jeu, mémoire dans les tests).
 */
import type { SaveFile } from '../core/types';
import { decodeSave } from './codec';

export { decodeSave, encodeSave } from './codec';

export interface SaveStore {
  /** null si la clé n'existe pas. */
  read(key: string): Promise<string | null>;
  write(key: string, text: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export const SAVE_KEY = 'partie';
/** Préfixe des copies de sauvegardes illisibles. */
export const BACKUP_PREFIX = 'illisible-';

export type LoadResult =
  | { status: 'none' }
  | { status: 'loaded'; save: SaveFile }
  /** Illisible, mais mise de côté : on peut réécrire la clé principale. */
  | { status: 'corrupt' }
  /** Stockage en panne : ne rien écrire, pour ne pas écraser une partie existante. */
  | { status: 'unavailable' };

export async function loadGame(store: SaveStore): Promise<LoadResult> {
  try {
    const text = await store.read(SAVE_KEY);
    if (text === null) return { status: 'none' };
    const save = decodeSave(text);
    if (save !== null) return { status: 'loaded', save };
    await store.write(`${BACKUP_PREFIX}${Date.now()}`, text);
    return { status: 'corrupt' };
  } catch {
    return { status: 'unavailable' };
  }
}

export interface Autosave {
  /** Écrit l'état courant ; ne rejette jamais (échec signalé par `onError`). */
  save(): Promise<void>;
  /** Efface la partie ; plus aucune écriture ensuite (le rechargement ne la recrée pas). */
  discard(): Promise<void>;
}

export function createAutosave(store: SaveStore, snapshot: () => string, onError: () => void): Autosave {
  let queue: Promise<void> = Promise.resolve();
  let discarded = false;
  return {
    save() {
      if (discarded) return queue;
      // Instantané pris tout de suite ; écritures dans l'ordre des appels.
      const text = snapshot();
      queue = queue.then(() => store.write(SAVE_KEY, text)).catch(onError);
      return queue;
    },
    discard() {
      discarded = true;
      const done = queue.then(() => store.remove(SAVE_KEY));
      queue = done.catch(() => {
        discarded = false;
      });
      return done;
    },
  };
}
