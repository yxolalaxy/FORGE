/**
 * FORGE — or dépensé : prix et remboursement des machines, capital de départ,
 * niveaux (F2.3). Toutes les valeurs viennent de data/balance.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import { expandCost, expandPieces, machineCovers } from '../core/types';
import type {
  CommandRejectReason,
  GameData,
  MachineBalance,
  MachineId,
  MachineLevel,
  MachineState,
  PieceCost,
  WorldState,
} from '../core/types';
import { findMachineDef } from './data';
import { isLevelLocked } from './research';
import { extractableResource } from './terrain';
import { crewDiscount } from './equipage';

/** Niveau d'une machine posée (≥ 1). */
export function levelOf(m: Readonly<MachineState>): number {
  return m.level ?? 1;
}

/** Réglages du niveau `level` ≥ 2 ; borné au dernier niveau connu des données. */
function levelDef(bal: Readonly<MachineBalance>, level: number): MachineLevel | undefined {
  const list = bal.levels;
  if (list === undefined || level < 2) return undefined;
  return list[level - 2 < list.length ? level - 2 : list.length - 1];
}

/** Multiplicateur de débit au niveau `level`. */
export function speedOf(bal: Readonly<MachineBalance>, level: number): number {
  return levelDef(bal, level)?.speed ?? 1;
}

/** Puissance demandée (kW) au niveau `level` ; 0 : sans énergie. */
export function powerOf(bal: Readonly<MachineBalance>, level: number): number {
  return levelDef(bal, level)?.powerKw ?? bal.powerKw ?? 0;
}

/** Niveau suivant de la machine, undefined si elle est au dernier. */
export function nextLevel(bal: Readonly<MachineBalance>, level: number): MachineLevel | undefined {
  return bal.levels?.[level - 1];
}

/** Machine posée en (x, y), ou undefined. */
export function machineAt(world: Readonly<WorldState>, x: number, y: number): MachineState | undefined {
  const ms = world.machines;
  for (let i = 0; i < ms.length; i += 1) {
    const m = ms[i];
    if (m !== undefined && machineCovers(m, x, y)) return m;
  }
  return undefined;
}

/** Vrai si la machine est un extracteur sans gisement compatible : elle ne produira rien. */
export function isBarrenExtractor(world: Readonly<WorldState>, data: Readonly<GameData>, m: Readonly<MachineState>): boolean {
  const def = findMachineDef(data, m.machine);
  return def?.kind === 'extractor' && extractableResource(world, data, def, m.x, m.y, m.size ?? 1) === undefined;
}

/** Vrai si un extracteur qui produit sans énergie est déjà posé. */
function hasFreeRunningExtractor(world: Readonly<WorldState>, data: Readonly<GameData>): boolean {
  const ms = world.machines;
  for (let i = 0; i < ms.length; i += 1) {
    const m = ms[i] as MachineState;
    const bal = data.balance.machines[m.machine];
    if (bal?.ratePerMin === undefined || isBarrenExtractor(world, data, m)) continue;
    if (powerOf(bal, levelOf(m)) === 0) return true;
  }
  return false;
}

/**
 * Prix demandé pour poser `machine` maintenant : celui des données, sauf
 * l'extracteur de secours (voir `PlaceMachineCommand`).
 */
export function machinePrice(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  machine: MachineId,
  /** Faux pour une pose hors gisement : l'extracteur de secours n'est alors pas offert. */
  productive = true,
): number {
  const bal = data.balance.machines[machine];
  const cost = Math.floor(((bal?.cost ?? 0) * (100 - (world.rabais?.[machine] ?? 0))) / 100);
  if (bal === undefined || cost <= world.gold || !productive) return cost;
  const rescue = bal.ratePerMin !== undefined && (bal.powerKw ?? 0) === 0 && !hasFreeRunningExtractor(world, data);
  return rescue ? 0 : cost;
}

/** Or rendu à la démolition : la moitié de ce qui a été payé. */
export function refundOf(m: Readonly<MachineState>): number {
  return Math.floor((m.paid ?? 0) / 2);
}

/** Verse le capital de départ une seule fois (mutation) ; renvoie la raison du refus, ou null. */
export function claimStartingGold(world: WorldState, data: Readonly<GameData>): CommandRejectReason | null {
  if (world.grantedStartingGold) return 'alreadyGranted';
  world.gold += data.balance.economy.startingGold;
  world.grantedStartingGold = true;
  world.revision += 1;
  return null;
}

/** Débite l'or et les pièces, tout ou rien (mutation). */
function pay(world: WorldState, gold: number, pieces: Readonly<PieceCost> = {}): CommandRejectReason | null {
  if (world.gold < gold) return 'notEnoughGold';
  const cost = Object.entries(pieces);
  if (cost.some(([id, n]) => (world.pieces?.[id] ?? 0) < n)) return 'notEnoughPieces';
  world.gold -= gold;
  for (const [id, n] of cost) world.pieces![id]! -= n;
  return null;
}

/** Améliore la machine en (x, y) (mutation) ; renvoie la raison du refus, ou null. */
export function upgradeMachine(
  world: WorldState,
  data: Readonly<GameData>,
  x: number,
  y: number,
): CommandRejectReason | null {
  const m = machineAt(world, x, y);
  if (m === undefined) return 'empty';
  const bal = data.balance.machines[m.machine];
  const level = levelOf(m);
  if (bal?.expand !== undefined) {
    const cost = crewDiscount(world, data, expandCost(bal.expand, level), 'coutAmelioration');
    const refused = pay(world, cost, expandPieces(bal.expand, level));
    if (refused !== null) return refused;
    m.level = level + 1;
    m.paid = (m.paid ?? 0) + cost;
    world.revision += 1;
    return null;
  }
  const next = bal === undefined ? undefined : nextLevel(bal, level);
  if (next === undefined) return 'noUpgrade';
  if (isLevelLocked(world, data, level + 1)) return 'locked';
  // Équipage : or réduit (les pièces rares restent dues).
  const cost = crewDiscount(world, data, next.cost, 'coutAmelioration');
  const refused = pay(world, cost, next.pieces);
  if (refused !== null) return refused;
  m.level = level + 1;
  m.paid = (m.paid ?? 0) + cost;
  world.revision += 1;
  return null;
}
