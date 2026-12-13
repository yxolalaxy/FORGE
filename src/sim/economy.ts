/**
 * FORGE — or dépensé : niveaux des machines (F2.3). Toutes les valeurs viennent
 * de data/balance.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import type {
  CommandRejectReason,
  GameData,
  MachineBalance,
  MachineLevel,
  MachineState,
  WorldState,
} from '../core/types';
import { isLevelLocked } from './research';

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
    if (m !== undefined && m.x === x && m.y === y) return m;
  }
  return undefined;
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
  const next = bal === undefined ? undefined : nextLevel(bal, level);
  if (next === undefined) return 'noUpgrade';
  if (isLevelLocked(world, data, level + 1)) return 'locked';
  if (world.gold < next.cost) return 'notEnoughGold';
  world.gold -= next.cost;
  m.level = level + 1;
  m.paid = (m.paid ?? 0) + next.cost;
  world.revision += 1;
  return null;
}
