/**
 * FORGE — énergie (F2.2) : générateurs, réseaux de câbles indépendants,
 * machines électriques ralenties en sous-production. Règles : `POWER_SCALE` et
 * `MachineState` (src/core/types/machines.ts), `EnergyBalance` (data.ts).
 *
 * - N'importe que `../core/types` et `./x`.
 * - Arithmétique entière, aucune allocation en régime établi : les réseaux
 *   (hors monde) ne sont recalculés que si `revision`, le nombre de machines ou
 *   les données changent.
 */
import { POWER_SCALE, TICK_RATE } from '../core/types';
import type {
  GameData,
  ItemId,
  MachineBalance,
  MachineDef,
  MachineState,
  PowerNetwork,
  PowerQuery,
  WorldState,
} from '../core/types';
import { forEachNeighbor } from './cables';
import { addToStacks, stackCount } from './crafters';
import { findMachineDef } from './data';
import { levelOf, powerOf } from './economy';

/** Vrai si la machine consomme de l'énergie (machine électrique). */
export function isElectric(bal: Readonly<MachineBalance>, level = 1): boolean {
  return powerOf(bal, level) > 0;
}

/** Énergie (kW·tick) d'un combustible dans un générateur ; 0 si ce n'est pas un combustible. */
export function fuelEnergy(data: Readonly<GameData>, bal: Readonly<MachineBalance>, item: ItemId): number {
  const s = data.balance.energy.fuels[item];
  if (s === undefined) return 0;
  return Math.round(s * TICK_RATE) * (bal.outputKw ?? 0);
}

/** Vrai si le générateur produit sans combustible (renouvelable : pas d'entrée). */
function isContinuous(bal: Readonly<MachineBalance>): boolean {
  return bal.inputCapacity === undefined;
}

/**
 * Tente de faire entrer `item` dans le générateur `m` (mutation) : accepté si
 * c'est un de ses combustibles et que sa pile d'entrée a moins de
 * `inputCapacity` objets.
 */
export function offerToGenerator(
  m: MachineState,
  item: ItemId,
  bal: Readonly<MachineBalance>,
  data: Readonly<GameData>,
): boolean {
  if (data.balance.energy.fuels[item] === undefined) return false;
  const fuels = findMachineDef(data, m.machine)?.fuels;
  if (fuels !== undefined && !fuels.includes(item)) return false;
  if (stackCount(m.input, item) >= (bal.inputCapacity ?? 0)) return false;
  addToStacks(m.input, item, 1);
  return true;
}

/** Puissance que le générateur peut fournir ce tick (voir POWER_SCALE). */
export function generatorAvailable(m: Readonly<MachineState>, bal: Readonly<MachineBalance>): number {
  const out = bal.outputKw ?? 0;
  if (isContinuous(bal) || m.progress >= out) return out;
  return m.input.length > 0 ? out : m.progress;
}

/** Prélève `kw` sur le générateur (≤ son disponible), en brûlant un combustible si besoin. */
function draw(m: MachineState, bal: Readonly<MachineBalance>, data: Readonly<GameData>, kw: number): void {
  if (isContinuous(bal)) return;
  while (m.progress < kw && m.input.length > 0) {
    const s = m.input[0];
    if (s === undefined) break;
    m.progress += fuelEnergy(data, bal, s.item);
    s.count -= 1;
    if (s.count <= 0) {
      // Retrait sans allocation (shift ne renvoie qu'une référence).
      m.input.shift();
    }
  }
  m.progress = m.progress > kw ? m.progress - kw : 0;
}

/** Réseau et ce qu'il relie (index dans `world.machines`). */
interface Net extends PowerNetwork {
  cells: number[];
  consumers: number[];
  generators: number[];
}

/** Réseaux et machines électriques (hors monde). */
interface PowerIndex {
  revision: number;
  count: number;
  data: Readonly<GameData>;
  nets: Net[];
  netOfCell: Map<number, number>;
  /** Machines électriques sans câble. */
  unlinked: number[];
  /** Satisfaction de chaque machine électrique au tick, par index de machine. */
  q: number[];
}
const indexes = new WeakMap<WorldState, PowerIndex>();

/** Recalculé seulement quand le monde change (`revision`, machines, données). */
function powerIndex(world: Readonly<WorldState>, data: Readonly<GameData>): PowerIndex {
  const ms = world.machines;
  const old = indexes.get(world);
  if (old !== undefined && old.revision === world.revision && old.count === ms.length && old.data === data) return old;
  const { width, height } = world.grid;
  const nets: Net[] = [];
  const netOfCell = new Map<number, number>();
  // Clés entières : parcourues en ordre croissant.
  for (const key in world.cables) {
    const start = Number(key);
    if (!world.cables[start] || netOfCell.has(start)) continue;
    const net: Net = { source: null, cells: [start], capacityKw: 0, demandKw: 0, suppliedKw: 0, consumers: [], generators: [] };
    netOfCell.set(start, nets.length);
    for (let k = 0; k < net.cells.length; k += 1) {
      forEachNeighbor(net.cells[k] as number, width, height, (n) => {
        if (!world.cables[n] || netOfCell.has(n)) return;
        netOfCell.set(n, nets.length);
        net.cells.push(n);
      });
    }
    nets.push(net);
  }
  const unlinked: number[] = [];
  for (let j = 0; j < ms.length; j += 1) {
    const m = ms[j] as MachineState;
    const def = findMachineDef(data, m.machine);
    const bal = data.balance.machines[m.machine];
    if (def === undefined || bal === undefined) continue;
    const net = nets[netOfMachine(m, width, netOfCell)];
    if (def.kind === 'generator') {
      if (net === undefined) continue;
      net.source ??= m.machine;
      // Une autre sorte est refusée à la pose : ignorée par prudence.
      if (net.source === m.machine) net.generators.push(j);
    } else if (isElectric(bal, levelOf(m)) && (def.kind === 'extractor' || def.kind === 'crafter')) {
      (net === undefined ? unlinked : net.consumers).push(j);
    }
  }
  const idx = { revision: world.revision, count: ms.length, data, nets, netOfCell, unlinked, q: new Array<number>(ms.length).fill(0) };
  indexes.set(world, idx);
  return idx;
}

/** Réseau de la machine : celui de la première case câblée de son emprise, ou −1. */
function netOfMachine(m: Readonly<MachineState>, width: number, netOfCell: ReadonlyMap<number, number>): number {
  const size = m.size ?? 1;
  for (let dy = 0; dy < size; dy += 1) {
    for (let dx = 0; dx < size; dx += 1) {
      const n = netOfCell.get((m.y + dy) * width + m.x + dx);
      if (n !== undefined) return n;
    }
  }
  return -1;
}

export function createPowerQuery(world: Readonly<WorldState>, data: Readonly<GameData>): PowerQuery {
  return {
    networks: () => powerIndex(world, data).nets,
    networkAt: (x, y) => {
      if (x < 0 || y < 0 || x >= world.grid.width || y >= world.grid.height) return null;
      const idx = powerIndex(world, data);
      return idx.nets[idx.netOfCell.get(y * world.grid.width + x) ?? -1] ?? null;
    },
  };
}

/** Vrai si la machine travaillerait ce tick (sans tenir compte de l'énergie). */
export type WantsWork = (
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  m: Readonly<MachineState>,
  def: Readonly<MachineDef>,
  bal: Readonly<MachineBalance>,
) => boolean;

/** Demande (kW) des machines `list` qui travailleraient ce tick. */
function demandOf(world: Readonly<WorldState>, data: Readonly<GameData>, list: readonly number[], wantsWork: WantsWork): number {
  let demand = 0;
  for (let k = 0; k < list.length; k += 1) {
    const m = world.machines[list[k] as number] as MachineState;
    const def = findMachineDef(data, m.machine) as MachineDef;
    const bal = data.balance.machines[m.machine] as MachineBalance;
    if (wantsWork(world, data, m, def, bal)) demand += powerOf(bal, levelOf(m));
  }
  return demand;
}

/** Prélève `supplied` kW : prorata du disponible, puis le reste entier, un kW par générateur dans l'ordre. */
function drawFrom(world: WorldState, data: Readonly<GameData>, gs: readonly number[], supplied: number, capacity: number): void {
  const ms = world.machines;
  let rest = supplied;
  for (let k = 0; k < gs.length; k += 1) {
    const m = ms[gs[k] as number] as MachineState;
    const bal = data.balance.machines[m.machine] as MachineBalance;
    const share = Math.floor((supplied * generatorAvailable(m, bal)) / capacity);
    rest -= share;
    if (share > 0) draw(m, bal, data, share);
  }
  for (let k = 0; k < gs.length && rest > 0; k += 1) {
    const m = ms[gs[k] as number] as MachineState;
    const bal = data.balance.machines[m.machine] as MachineBalance;
    if (generatorAvailable(m, bal) > 0) {
      draw(m, bal, data, 1);
      rest -= 1;
    }
  }
}

/**
 * Bilan électrique du tick, réseau par réseau (mutation : `world.power`,
 * réserves et entrées des générateurs) ; renvoie la satisfaction
 * q ∈ [0, POWER_SCALE] de chaque machine électrique, par index dans
 * `world.machines` (tableau réutilisé d'un tick à l'autre).
 */
export function stepPower(world: WorldState, data: Readonly<GameData>, wantsWork: WantsWork): readonly number[] {
  const idx = powerIndex(world, data);
  const unlimited = world.admin?.unlimitedPower === true;
  const q = idx.q;
  let totalDemand = demandOf(world, data, idx.unlinked, wantsWork);
  let totalCapacity = 0;
  let totalSupplied = unlimited ? totalDemand : 0;
  for (let k = 0; k < idx.unlinked.length; k += 1) q[idx.unlinked[k] as number] = unlimited ? POWER_SCALE : 0;
  for (let n = 0; n < idx.nets.length; n += 1) {
    const net = idx.nets[n] as Net;
    const demand = demandOf(world, data, net.consumers, wantsWork);
    let capacity = 0;
    const gs = net.generators;
    for (let k = 0; k < gs.length; k += 1) {
      const m = world.machines[gs[k] as number] as MachineState;
      capacity += generatorAvailable(m, data.balance.machines[m.machine] as MachineBalance);
    }
    // Admin : tout est alimenté, les générateurs ne brûlent rien.
    if (unlimited && capacity < demand) capacity = demand;
    const supplied = demand < capacity ? demand : capacity;
    if (supplied > 0 && !unlimited) drawFrom(world, data, gs, supplied, capacity);
    net.capacityKw = capacity;
    net.demandKw = demand;
    net.suppliedKw = supplied;
    const share = unlimited || demand === 0 ? POWER_SCALE : Math.floor((supplied * POWER_SCALE) / demand);
    for (let k = 0; k < net.consumers.length; k += 1) q[net.consumers[k] as number] = share;
    totalDemand += demand;
    totalCapacity += capacity;
    totalSupplied += supplied;
  }
  const power = world.power;
  power.capacityKw = unlimited && totalCapacity < totalDemand ? totalDemand : totalCapacity;
  power.demandKw = totalDemand;
  power.suppliedKw = totalSupplied;
  return q;
}

/**
 * Machine électrique qui veut travailler : ajoute la satisfaction `q` à son
 * crédit ; renvoie vrai (et débite POWER_SCALE) si elle travaille ce tick.
 */
export function chargeAndRun(m: MachineState, q: number): boolean {
  const c = (m.charge ?? 0) + q;
  if (c >= POWER_SCALE) {
    m.charge = c - POWER_SCALE;
    return true;
  }
  m.charge = c;
  return false;
}
