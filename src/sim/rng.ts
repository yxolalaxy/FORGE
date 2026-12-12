/**
 * FORGE — générateur pseudo-aléatoire déterministe (mulberry32).
 *
 * Entiers 32 bits uniquement (Math.imul, décalages non signés) : même graine
 * → même suite, sur tout moteur JS. Aucun lien avec Math.random ni l'horloge.
 * L'état n'est pas sauvegardé : il ne sert qu'à `createWorld`.
 */

/** Renvoie un générateur d'entiers 32 bits non signés semé par `seed >>> 0`. */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** Entier uniforme (à un biais de modulo négligeable près) dans [0, n[, n ≥ 1. */
export function rngInt(rng: () => number, n: number): number {
  return n <= 1 ? 0 : rng() % n;
}
