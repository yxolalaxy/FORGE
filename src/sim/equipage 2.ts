/**
 * FORGE — équipage (data/personnages.json, data/balance/equipage.json).
 *
 * Un personnage a un métier (usine, mine, port) et une rareté. À l'obtention,
 * des types de bonus de son métier sont tirés (nombre selon la rareté), puis
 * leurs valeurs dans les intervalles de la rareté. Un reroll retire les
 * valeurs (types inchangés), payé en pièces rares, prises du port et gemmes
 * de la mine ; un bonus peut être verrouillé (plus cher). Les bonus des
 * personnages équipés s'additionnent par type : `crewBonus` est le seul accès
 * des autres systèmes. Tirages déterministes par un générateur gardé dans le monde.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import { CREW_BONUS_METIER, CREW_BONUS_TYPES } from '../core/types';
import type {
  CharacterDef,
  CommandRejectReason,
  CrewBonusType,
  CrewCardView,
  CrewMember,
  CrewRerollCost,
  CrewState,
  CrewView,
  GameData,
  GemmesDef,
  WorldState,
} from '../core/types';
import { rngAdvance, rngValue } from './rng';

/** Sépare la suite de l'équipage des autres tirages. */
const CREW_SEED_SALT = 0x7c3e9b15;

/**
 * Somme (en %) des bonus `type` des personnages équipés ; 0 sans équipage.
 * Sans allocation : lu dans les boucles de la simulation.
 */
export function crewBonus(world: Readonly<WorldState>, type: CrewBonusType): number {
  const crew = world.crew;
  if (crew === undefined) return 0;
  let total = 0;
  const slots = crew.equipes;
  for (let i = 0; i < slots.length; i += 1) {
    const id = slots[i];
    if (id === null || id === undefined) continue;
    const m = crew.possedes[id];
    if (m === undefined) continue;
    const list = m.bonus;
    for (let k = 0; k < list.length; k += 1) if (list[k]!.type === type) total += list[k]!.valeur;
  }
  return total;
}

/** Coût en or réduit par le bonus `type` (plafonné par l'équilibrage), arrondi au-dessus. */
export function crewDiscount(world: Readonly<WorldState>, data: Readonly<GameData>, cost: number, type: CrewBonusType): number {
  const cap = data.equipage?.plafondReductionPct ?? 0;
  const pct = Math.min(crewBonus(world, type), cap);
  return pct <= 0 ? cost : Math.ceil((cost * (100 - pct)) / 100);
}

/** Valeur majorée de `pct` %, arrondie en dessous (identique à `value` à 0 %). */
export function withBonus(value: number, pct: number): number {
  return pct <= 0 ? value : Math.floor((value * (100 + pct)) / 100);
}

function ensureCrew(world: WorldState, data: Readonly<GameData>): CrewState {
  let crew = world.crew;
  if (crew === undefined) {
    crew = { possedes: {}, equipes: [], rng: (world.seed ^ CREW_SEED_SALT) >>> 0 };
    world.crew = crew;
  }
  const slots = data.equipage?.emplacements ?? 0;
  while (crew.equipes.length < slots) crew.equipes.push(null);
  return crew;
}

function nextInt(crew: CrewState): number {
  crew.rng = rngAdvance(crew.rng);
  return rngValue(crew.rng);
}

function characterDef(data: Readonly<GameData>, id: string): CharacterDef | undefined {
  return data.personnages?.find((c) => c.id === id);
}

/** Valeur tirée dans l'intervalle de la rareté du personnage. */
function rollValue(data: Readonly<GameData>, crew: CrewState, def: Readonly<CharacterDef>, type: CrewBonusType): number {
  const [min, max] = data.equipage!.raretes[def.rarete].intervalles[type];
  return min + (nextInt(crew) % (max - min + 1));
}

/**
 * Donne un personnage (boîtes, quêtes et mode admin) : types de bonus de son
 * métier tirés sans doublon, puis leurs valeurs. Refus : 'notAvailable', 'occupied'.
 */
export function grantCharacter(world: WorldState, data: Readonly<GameData>, id: string): CommandRejectReason | null {
  const def = characterDef(data, id);
  if (def === undefined || data.equipage === undefined) return 'notAvailable';
  if (world.crew?.possedes[id] !== undefined) return 'occupied';
  const crew = ensureCrew(world, data);
  const pool: CrewBonusType[] = CREW_BONUS_TYPES.filter((t) => CREW_BONUS_METIER[t] === def.metier);
  const n = Math.min(data.equipage.raretes[def.rarete].bonus, pool.length);
  // Fisher-Yates partiel : les n premiers types sont tirés.
  for (let i = 0; i < n; i += 1) {
    const j = i + (nextInt(crew) % (pool.length - i));
    const t = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = t;
  }
  const bonus = pool.slice(0, n).map((type) => ({ type, valeur: rollValue(data, crew, def, type) }));
  crew.possedes[id] = { bonus, rerolls: 0 };
  world.revision += 1;
  return null;
}

export function equipCharacter(world: WorldState, data: Readonly<GameData>, id: string, slot: number): CommandRejectReason | null {
  const slots = data.equipage?.emplacements ?? 0;
  if (!Number.isInteger(slot) || slot < 0 || slot >= slots) return 'invalidSlot';
  if (world.crew?.possedes[id] === undefined) return 'notAvailable';
  const crew = ensureCrew(world, data);
  if (crew.equipes[slot] === id) return 'occupied';
  for (let i = 0; i < crew.equipes.length; i += 1) if (crew.equipes[i] === id) crew.equipes[i] = null;
  crew.equipes[slot] = id;
  world.revision += 1;
  return null;
}

export function unequipCharacter(world: WorldState, data: Readonly<GameData>, slot: number): CommandRejectReason | null {
  const slots = data.equipage?.emplacements ?? 0;
  if (!Number.isInteger(slot) || slot < 0 || slot >= slots) return 'invalidSlot';
  const crew = world.crew;
  if (crew === undefined || (crew.equipes[slot] ?? null) === null) return 'empty';
  crew.equipes[slot] = null;
  world.revision += 1;
  return null;
}

/** Coût du prochain reroll : base de la rareté, + hausse par reroll fait, + supplément du verrou ; arrondi au-dessus. */
export function rerollCost(data: Readonly<GameData>, def: Readonly<CharacterDef>, member: Readonly<CrewMember>, locked: boolean): CrewRerollCost {
  const bal = data.equipage!.reroll;
  const base = bal.cout[def.rarete];
  const remise = 100 - (member.remise ?? 0);
  const scale = (n: number): number => Math.ceil((n * (100 + bal.haussePctParReroll * member.rerolls) * (100 + (locked ? bal.verrouPct : 0)) * remise) / 1_000_000);
  const pieces: Record<string, number> = {};
  for (const [p, n] of Object.entries(base.pieces)) if (n > 0) pieces[p] = scale(n);
  return { pieces, poissons: scale(base.poissons), gemmes: scale(base.gemmes) };
}

/** Prises (ou gemmes) en stock d'un site. */
function siteTotal(stock: Readonly<Record<string, number>> | undefined): number {
  let n = 0;
  for (const id in stock) n += stock[id] ?? 0;
  return n;
}

/** Retire `n` prises du stock, des plus communes (ordre du fichier) aux plus rares. */
function takeFromSite(stock: Record<string, number>, def: Readonly<GemmesDef> | undefined, n: number): void {
  const order = [...(def?.gemmes.map((g) => g.id) ?? []), ...Object.keys(stock)];
  let left = n;
  for (const id of order) {
    if (left === 0) return;
    const have = stock[id] ?? 0;
    const k = Math.min(have, left);
    if (k === 0) continue;
    left -= k;
    if (have === k) delete stock[id];
    else stock[id] = have - k;
  }
}

export function rerollCharacter(world: WorldState, data: Readonly<GameData>, id: string, verrou?: number): CommandRejectReason | null {
  const def = characterDef(data, id);
  const member = world.crew?.possedes[id];
  if (def === undefined || member === undefined || data.equipage === undefined) return 'notAvailable';
  if (verrou !== undefined && !(Number.isInteger(verrou) && verrou >= 0 && verrou < member.bonus.length)) return 'invalidAmount';
  const cost = rerollCost(data, def, member, verrou !== undefined);
  for (const [p, n] of Object.entries(cost.pieces)) if ((world.pieces?.[p] ?? 0) < n) return 'notEnoughPieces';
  if (siteTotal(world.peche?.stock) < cost.poissons || siteTotal(world.gemmes?.stock) < cost.gemmes) return 'notEnoughItems';
  for (const [p, n] of Object.entries(cost.pieces)) world.pieces![p]! -= n;
  if (cost.poissons > 0) takeFromSite(world.peche!.stock, data.peche, cost.poissons);
  if (cost.gemmes > 0) takeFromSite(world.gemmes!.stock, data.gemmes, cost.gemmes);
  const crew = ensureCrew(world, data);
  member.bonus.forEach((b, i) => {
    if (i !== verrou) b.valeur = rollValue(data, crew, def, b.type);
  });
  member.rerolls += 1;
  world.revision += 1;
  return null;
}

/** Ce que montre l'écran de l'équipage (lecture seule). */
export function crewView(world: Readonly<WorldState>, data: Readonly<GameData>): CrewView {
  const slots = data.equipage?.emplacements ?? 0;
  const equipes = Array.from({ length: slots }, (_, i) => world.crew?.equipes[i] ?? null);
  const cartes: CrewCardView[] = (data.personnages ?? []).map((def) => {
    const m = world.crew?.possedes[def.id];
    const slot = equipes.indexOf(def.id);
    const ranges = data.equipage?.raretes[def.rarete].intervalles;
    return {
      def,
      possede: m !== undefined,
      slot: slot < 0 ? null : slot,
      bonus: (m?.bonus ?? []).map((b) => ({ type: b.type, valeur: b.valeur, min: ranges?.[b.type][0] ?? 0, max: ranges?.[b.type][1] ?? 0 })),
      rerolls: m?.rerolls ?? 0,
      cout: m === undefined || data.equipage === undefined ? null : rerollCost(data, def, m, false),
      coutVerrou: m === undefined || data.equipage === undefined ? null : rerollCost(data, def, m, true),
    };
  });
  const totaux: Partial<Record<CrewBonusType, number>> = {};
  for (const t of CREW_BONUS_TYPES) {
    const v = crewBonus(world, t);
    if (v !== 0) totaux[t] = v;
  }
  return { equipes, cartes, pieces: { ...(world.pieces ?? {}) }, poissons: siteTotal(world.peche?.stock), gemmes: siteTotal(world.gemmes?.stock), totaux };
}
