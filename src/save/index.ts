/**
 * Sauvegarde locale (F1.5) : chargement, écritures en série et remise à zéro.
 * Le stockage est injecté (IndexedDB en jeu, mémoire dans les tests).
 */
import type { SaveFile } from '../core/types';
import { decodeSave, isOutdatedSave } from './codec';

export { decodeSave, encodeSave, isOutdatedSave } from './codec';
export { fromSaveCode, toSaveCode } from './code';

export interface SaveStore {
  /** null si la clé n'existe pas. */
  read(key: string): Promise<string | null>;
  write(key: string, text: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export const SAVE_KEY = 'partie';
/** Partie du mode admin, séparée : la vraie partie n'est alors ni lue ni écrite. */
export const ADMIN_SAVE_KEY = 'partie-admin';
/** Préfixe des copies de sauvegardes illisibles. */
export const BACKUP_PREFIX = 'illisible-';

export type LoadResult =
  | { status: 'none' }
  | { status: 'loaded'; save: SaveFile }
  /** Illisible, mais mise de côté : on peut réécrire la clé principale. */
  | { status: 'corrupt' }
  /** Version d'avant la carte actuelle (« La carte a changé ») : mise de côté comme une illisible. */
  | { status: 'outdated' }
  /** Stockage en panne : ne rien écrire, pour ne pas écraser une partie existante. */
  | { status: 'unavailable' };

export async function loadGame(store: SaveStore, key: string = SAVE_KEY): Promise<LoadResult> {
  try {
    const text = await store.read(key);
    if (text === null) return { status: 'none' };
    const save = decodeSave(text);
    if (save !== null) return { status: 'loaded', save };
    await store.write(`${BACKUP_PREFIX}${key === SAVE_KEY ? '' : `${key}-`}${Date.now()}`, text);
    return { status: isOutdatedSave(text) ? 'outdated' : 'corrupt' };
  } catch {
    return { status: 'unavailable' };
  }
}

export interface Autosave {
  /** Écrit l'état courant ; ne rejette jamais (échec signalé par `onError`). */
  save(): Promise<void>;
  /** Efface la partie ; plus aucune écriture ensuite (le rechargement ne la recrée pas). */
  discard(): Promise<void>;
  /** Remplace la partie (import) ; plus aucune écriture ensuite, comme `discard`. */
  replace(text: string): Promise<void>;
}

export function createAutosave(
  store: SaveStore,
  snapshot: () => string,
  onError: () => void,
  key: string = SAVE_KEY,
): Autosave {
  let queue: Promise<void> = Promise.resolve();
  let discarded = false;
  /** Dernière écriture : les sauvegardes suivantes sont ignorées, sauf échec. */
  const last = (write: () => Promise<void>): Promise<void> => {
    discarded = true;
    const done = queue.then(write);
    queue = done.catch(() => {
      discarded = false;
    });
    return done;
  };
  return {
    save() {
      if (discarded) return queue;
      // Instantané pris tout de suite ; écritures dans l'ordre des appels.
      const text = snapshot();
      queue = queue.then(() => store.write(key, text)).catch(onError);
      return queue;
    },
    discard: () => last(() => store.remove(key)),
    replace: (text) => last(() => store.write(key, text)),
  };
}
