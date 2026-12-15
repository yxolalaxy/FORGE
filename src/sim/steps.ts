/**
 * FORGE — moteur d'étapes générique (texte, cible, condition) : sert au
 * tutoriel de l'îlot (data/tutoriel.json) et servira aux quêtes (E7).
 * Fonctions pures sur le monde ; aucune valeur d'équilibrage en dur.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import type { GameData, TutorialCondition, TutorialDef, TutorialStep, WorldState } from '../core/types';
import { islandLayout } from './island';

/** Ticks entre deux évaluations de la condition (pas d'allocation, lecture seule). */
const CHECK_EVERY_TICKS = 10;

/** Étape en cours, ou null (hors tutoriel, ou terminé). */
export function currentStep(world: Readonly<WorldState>, data: Readonly<GameData>): TutorialStep | null {
  const state = world.tutoriel;
  return state === undefined ? null : (data.tutoriel?.etapes[state.etape] ?? null);
}

/** Vrai si la condition est remplie dans ce monde. */
export function conditionMet(world: Readonly<WorldState>, data: Readonly<GameData>, c: Readonly<TutorialCondition>): boolean {
  switch (c.type) {
    case 'machine':
      return world.machines.some((m) => m.machine === c.machine);
    case 'made':
      return (world.stats?.made[c.item] ?? 0) >= c.count;
    case 'earned':
      return (world.stats?.earned ?? 0) > 0;
    case 'research':
      return world.research.done.length > (world.tutoriel?.base ?? 0);
    case 'parcel': {
      const layout = islandLayout(data);
      const states = world.island?.parcels;
      return layout !== undefined && states !== undefined && layout.parcels.some((p, i) => p.ferme === true && states[i] === 'defrichee');
    }
    case 'project':
      return world.projets?.[c.id]?.termine === 1;
    case 'fin':
      return false;
  }
}

/** Joue l'événement d'une étape validée (mutation). */
function play(world: WorldState, data: Readonly<GameData>, def: Readonly<TutorialDef>, step: Readonly<TutorialStep>): void {
  if (step.evenement !== 'epave') return;
  const reserve = (world.reserve ??= {});
  reserve.cagette = (reserve.cagette ?? 0) + def.cagettesEpave;
  world.tutoriel!.prologue = 1;
  const journal = (world.journal ??= []);
  if (!journal.includes(1)) journal.push(1);
}

/** Passe à l'étape suivante dès que la condition est remplie (mutation). */
export function stepTutorial(world: WorldState, data: Readonly<GameData>): void {
  const state = world.tutoriel;
  const def = data.tutoriel;
  if (state === undefined || def === undefined || world.tick % CHECK_EVERY_TICKS !== 0) return;
  const step = def.etapes[state.etape];
  if (step === undefined || !conditionMet(world, data, step.condition)) return;
  play(world, data, def, step);
  state.etape += 1;
  state.depuis = world.tick;
}

/** Le joueur a lu le prologue. */
export function ackPrologue(world: WorldState): void {
  if (world.tutoriel !== undefined) delete world.tutoriel.prologue;
}

/**
 * Monde de la grande île qui prolonge l'îlot : on garde l'or et les recherches
 * (mutation de `next`). `skipped` : or de fin donné d'un coup, journal 1 inclus.
 */
export function carryOver(from: Readonly<WorldState>, next: WorldState, def: Readonly<TutorialDef>, skipped: boolean): void {
  next.gold = skipped ? def.orFin : from.gold;
  next.research.done = [...new Set([...def.recherchesDepart, ...(skipped ? [] : from.research.done)])];
  next.journal = skipped ? [1] : [...(from.journal ?? [])];
}
