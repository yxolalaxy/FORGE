/**
 * FORGE — générateur pseudo-aléatoire déterministe (mulberry32).
 *
 * Entiers 32 bits uniquement (Math.imul, décalages non signés) : même graine
 * → même suite, sur tout moteur JS. Aucun lien avec Math.random ni l'horloge.
 * `createRng` garde son état en fermeture (création du monde) ; `rngAdvance`
 * et `rngValue` exposent le même calcul sur un état entier explicite, que le
 * monde peut sauvegarder (marché, F2.1).
 */

/** État suivant (entier 32 bits non signé). */
export function rngAdvance(state: number): number {
  return (state + 0x6d2b79f5) >>> 0;
}

/** Valeur tirée d'un état déjà avancé (entier 32 bits non signé). */
export function rngValue(state: number): number {
  let t = state >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** Renvoie un générateur d'entiers 32 bits non signés semé par `seed >>> 0`. */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return function next(): number {
    state = rngAdvance(state);
    return rngValue(state);
  };
}

/** Entier uniforme (à un biais de modulo négligeable près) dans [0, n[, n ≥ 1. */
export function rngInt(rng: () => number, n: number): number {
  return n <= 1 ? 0 : rng() % n;
}
