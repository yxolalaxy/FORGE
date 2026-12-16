/**
 * FORGE — marchand itinérant (data/marchand.json) : présent puis absent en
 * temps réel (l'heure arrive par commande), offres tirées à chaque passage,
 * rachat des doublons.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import { capacityOf, exposedCount, reachedEra } from '../core/types';
import type { CommandRejectReason, GameData, MerchantOffer, WorldState } from '../core/types';
import { awardBox } from './boites';
import { addToStacks } from './crafters';
import { isMachineLocked } from './research';
import { createRng, rngInt } from './rng';
import { grantTrouvaille } from './trouvailles';
import { giveHint, hintable } from './tresors';

export const CAMP_ID = 'camp-nomade';

const MINUTE_MS = 60_000;
const SALT = 0x6a09e667;

/** Trouvailles rares pas encore obtenues. */
function rareFinds(world: Readonly<WorldState>, data: Readonly<GameData>) {
  return data.trouvailles?.filter((t) => t.type === 'objet' && t.rarete === 'rare' && !world.trouvailles?.[t.id]) ?? [];
}

/** Vrai si l'offre a un intérêt aujourd'hui. */
function eligible(world: Readonly<WorldState>, data: Readonly<GameData>, offer: MerchantOffer): boolean {
  switch (offer.type) {
    case 'plan':
      return !world.research.done.includes(offer.recherche) && (world.fragments?.[offer.recherche] ?? 0) < offer.reduction;
    case 'rabais':
      return !isMachineLocked(world, data, offer.machine) && !world.rabais?.[offer.machine];
    case 'ressource': {
      // D'une ère future tant qu'il en reste une, sinon de la dernière.
      const era = data.eras.findIndex((e) => e.id === data.items.find((i) => i.id === offer.objet)?.era);
      return era >= Math.min(reachedEra(world, data) + 1, data.eras.length - 1);
    }
    case 'trouvaille':
      return rareFinds(world, data).length > 0;
    case 'indice':
      return hintable(world, data).length > 0;
    case 'boite':
      return true;
  }
}

/** Offres d'un passage, différentes de celles d'avant tant qu'il en reste assez. */
function drawOffers(world: Readonly<WorldState>, data: Readonly<GameData>, passage: number, previous: readonly string[]): string[] {
  const def = data.marchand!;
  const rng = createRng((world.seed ^ SALT ^ Math.imul(passage + 1, 0x85ebca6b)) >>> 0);
  const all = def.offres.filter((o) => eligible(world, data, o)).map((o) => o.id);
  const fresh = all.filter((id) => !previous.includes(id));
  const old = all.filter((id) => previous.includes(id));
  const out: string[] = [];
  for (const pool of [fresh, old]) {
    while (out.length < def.offresParPassage && pool.length > 0) out.push(...pool.splice(rngInt(rng, pool.length), 1));
  }
  return out;
}

export function merchantClock(world: WorldState, data: Readonly<GameData>, now: number): void {
  const def = data.marchand;
  if (def === undefined || !Number.isSafeInteger(now) || now < 0 || !world.reperes?.[CAMP_ID]) return;
  const stay = def.dureePresenceMinutes * MINUTE_MS;
  const cycle = stay + def.dureeAbsenceMinutes * MINUTE_MS;
  const state = world.marchand;
  if (state === undefined) {
    world.marchand = { origine: now, passage: 0, present: true, offres: drawOffers(world, data, 0, []), prises: [] };
    world.revision += 1;
    return;
  }
  const elapsed = now - state.origine;
  if (elapsed < 0) return;
  const passage = Math.floor(elapsed / cycle);
  const present = elapsed % cycle < stay;
  if (passage === state.passage && present === state.present) return;
  if (passage !== state.passage) {
    state.offres = drawOffers(world, data, passage, state.offres);
    state.prises = [];
    state.passage = passage;
  }
  state.present = present;
  world.revision += 1;
}

/** Admin : le passage suivant commence maintenant. */
export function nextPassage(world: WorldState, data: Readonly<GameData>, now: number): CommandRejectReason | null {
  const def = data.marchand;
  const state = world.marchand;
  if (def === undefined || state === undefined) return 'noMerchant';
  const cycle = (def.dureePresenceMinutes + def.dureeAbsenceMinutes) * MINUTE_MS;
  state.origine = Math.max(0, now - (state.passage + 1) * cycle);
  merchantClock(world, data, now);
  return null;
}

/** Range `qte` objets dans les entrepôts, tout ou rien ; faux faute de place. */
function store(world: WorldState, data: Readonly<GameData>, item: string, qte: number): boolean {
  const rooms = world.machines.flatMap((m) => {
    const bal = data.balance.machines[m.machine];
    if (bal === undefined || data.machines.find((d) => d.id === m.machine)?.kind !== 'storage') return [];
    const free = capacityOf(bal, m.level) - m.buffer.reduce((n, s) => n + s.count, 0);
    return free > 0 ? [{ m, free }] : [];
  });
  if (rooms.reduce((n, r) => n + r.free, 0) < qte) return false;
  let left = qte;
  for (const { m, free } of rooms) {
    const n = Math.min(free, left);
    if (n > 0) addToStacks(m.buffer, item, n);
    left -= n;
  }
  return true;
}

export function buyOffer(world: WorldState, data: Readonly<GameData>, id: string): CommandRejectReason | null {
  const state = world.marchand;
  if (!state?.present) return 'noMerchant';
  const offer = data.marchand?.offres.find((o) => o.id === id);
  if (offer === undefined || !state.offres.includes(id) || state.prises.includes(id) || !eligible(world, data, offer)) return 'empty';
  if (world.gold < offer.prix) return 'notEnoughGold';
  switch (offer.type) {
    case 'plan':
      (world.fragments ??= {})[offer.recherche] = offer.reduction;
      break;
    case 'rabais':
      (world.rabais ??= {})[offer.machine] = offer.pct;
      break;
    case 'ressource':
      if (!store(world, data, offer.objet, offer.qte)) return 'noRoom';
      break;
    case 'trouvaille': {
      const list = rareFinds(world, data);
      const rng = createRng((world.seed ^ SALT ^ state.passage) >>> 0);
      grantTrouvaille(world, list[rngInt(rng, list.length)]!.id, -1, data);
      break;
    }
    case 'boite':
      if (!awardBox(world, data, offer.palier)) return 'notAvailable';
      break;
    case 'indice':
      if (!giveHint(world, data, createRng((world.seed ^ SALT ^ Math.imul(state.passage + 7, 0x9e3779b1)) >>> 0)())) return 'empty';
      break;
  }
  world.gold -= offer.prix;
  state.prises.push(id);
  return null;
}

/** Vend un exemplaire en trop (jamais celui de la collection ni un exposé). */
export function sellDuplicate(world: WorldState, data: Readonly<GameData>, id: string): CommandRejectReason | null {
  if (!world.marchand?.present) return 'noMerchant';
  const def = data.trouvailles?.find((t) => t.id === id);
  const n = world.trouvailles?.[id] ?? 0;
  const price = def && data.marchand?.rachat[def.rarete];
  if (price === undefined || n < 2 || n - 1 < exposedCount(world, id)) return 'noDuplicate';
  world.trouvailles![id] = n - 1;
  world.gold += price.or;
  for (const [piece, count] of Object.entries(price.pieces ?? {})) {
    const inventory = (world.pieces ??= {});
    inventory[piece] = (inventory[piece] ?? 0) + count;
  }
  return null;
}
