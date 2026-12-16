/**
 * FORGE — convois du port (data/convois.json) : caisses à remplir avant une
 * échéance en temps réel (l'heure arrive par commande : la simulation reste
 * déterministe). Une caisse n'est prise qu'entière : un départ ne fait rien perdre.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import { hasFunction, reachedEra, storedCount } from '../core/types';
import type { CommandRejectReason, ConvoyDef, GameData, ProjectDef, WorldState } from '../core/types';
import { awardBox } from './boites';
import { takeStored } from './island';

/** Recherche qui fait venir les convois. */
/** Fonction donnée par le mini port (data/reperes.json). */
export const CONVOY_FUNCTION = 'convois';

const MINUTE_MS = 60_000;

function reward(world: WorldState, { or = 0, pieces = {} }: ProjectDef['recompense']): void {
  world.gold += or;
  for (const [id, n] of Object.entries(pieces)) {
    const inventory = (world.pieces ??= {});
    inventory[id] = (inventory[id] ?? 0) + n;
  }
}

/** Convoi de l'ère atteinte, sinon le dernier d'une ère antérieure. */
function defFor(world: Readonly<WorldState>, data: Readonly<GameData>): ConvoyDef | undefined {
  for (let era = reachedEra(world, data); era >= 0; era -= 1) {
    const found = data.convois?.find((c) => c.ere === data.eras[era]?.id);
    if (found) return found;
  }
  return undefined;
}

export function convoyClock(world: WorldState, data: Readonly<GameData>, now: number): void {
  if (!Number.isSafeInteger(now) || now < 0 || !hasFunction(world, data, CONVOY_FUNCTION)) return;
  const state = world.convoi;
  if (state !== undefined && state.retour === undefined) {
    if (now < state.echeance) return;
    // Parti à l'échéance, même si le jeu était fermé.
    const def = data.convois?.find((c) => c.ere === state.ere);
    state.retour = state.echeance + (def?.delaiMinutes ?? 0) * MINUTE_MS;
    world.revision += 1;
  }
  if (world.convoi?.retour !== undefined && now < world.convoi.retour) return;
  const def = defFor(world, data);
  if (def === undefined) return;
  world.convoi = { ere: def.ere, echeance: now + def.dureeMinutes * MINUTE_MS, remplies: [] };
  world.revision += 1;
}

/** Remplit les caisses possibles (mutation) ; raison du refus, ou null. */
export function fillConvoy(world: WorldState, data: Readonly<GameData>, now: number): CommandRejectReason | null {
  const state = world.convoi;
  const def = data.convois?.find((c) => c.ere === state?.ere);
  if (state === undefined || def === undefined || state.retour !== undefined || !(now < state.echeance)) return 'empty';
  let filled = 0;
  def.caisses.forEach((c, i) => {
    if (state.remplies.includes(i) || storedCount(world, data, c.objet) < c.qte) return;
    takeStored(world, data, c.objet, c.qte);
    state.remplies.push(i);
    reward(world, def.recompenseParCaisse);
    filled += 1;
  });
  if (filled === 0) return 'notEnoughItems';
  if (state.remplies.length === def.caisses.length) {
    reward(world, def.recompenseFinale);
    awardBox(world, data, data.boitesBalance?.sources?.convois?.final);
    state.retour = now + def.delaiMinutes * MINUTE_MS;
  }
  return null;
}
