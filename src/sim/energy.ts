/**
 * FORGE — énergie (F2.2) : générateurs à combustible, réseau global, machines
 * électriques ralenties en sous-production. Règles : `POWER_SCALE` et
 * `MachineState` (src/core/types/machines.ts), `EnergyBalance` (data.ts).
 *
 * - N'importe que `../core/types` et `./x`.
 * - Arithmétique entière, aucune allocation en régime établi : l'index des
 *   machines concernées (hors monde) n'est recalculé que si `revision`, le
 *   nombre de machines ou les données changent.
 */
import { POWER_SCALE, TICK_RATE } from '../core/types';
import type { GameData, ItemId, MachineBalance, MachineDef, MachineState, WorldState } from '../core/types';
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

/** Machines concernées par l'énergie, index dans `world.machines` (hors monde). */
interface PowerIndex {
  revision: number;
  count: number;
  data: Readonly<GameData>;
  consumers: number[];
  generators: number[];
}
const indexes = new WeakMap<WorldState, PowerIndex>();

function powerIndex(world: Readonly<WorldState>, data: Readonly<GameData>): PowerIndex {
  const ms = world.machines;
  let idx = indexes.get(world);
  if (idx !== undefined && idx.revision === world.revision && idx.count === ms.length && idx.data === data) return idx;
  const consumers: number[] = [];
  const generators: number[] = [];
  for (let j = 0; j < ms.length; j += 1) {
    const m = ms[j];
    if (m === undefined) continue;
    const def = findMachineDef(data, m.machine);
    const bal = data.balance.machines[m.machine];
    if (def === undefined || bal === undefined) continue;
    if (def.kind === 'generator') generators.push(j);
    else if (isElectric(bal, levelOf(m)) && (def.kind === 'extractor' || def.kind === 'crafter')) consumers.push(j);
  }
  idx = { revision: world.revision, count: ms.length, data, consumers, generators };
  indexes.set(world, idx);
  return idx;
}

/** Vrai si la machine travaillerait ce tick (sans tenir compte de l'énergie). */
export type WantsWork = (
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  m: Readonly<MachineState>,
  def: Readonly<MachineDef>,
  bal: Readonly<MachineBalance>,
) => boolean;

/**
 * Bilan électrique du tick (mutation : `world.power`, réserves et entrées des
 * générateurs) ; renvoie la satisfaction q ∈ [0, POWER_SCALE].
 */
export function stepPower(world: WorldState, data: Readonly<GameData>, wantsWork: WantsWork): number {
  const power = world.power;
  const ms = world.machines;
  const idx = powerIndex(world, data);
  let demand = 0;
  const cs = idx.consumers;
  for (let k = 0; k < cs.length; k += 1) {
    const m = ms[cs[k] as number] as MachineState;
    const def = findMachineDef(data, m.machine) as MachineDef;
    const bal = data.balance.machines[m.machine] as MachineBalance;
    if (wantsWork(world, data, m, def, bal)) demand += powerOf(bal, levelOf(m));
  }
  let capacity = 0;
  const gs = idx.generators;
  for (let k = 0; k < gs.length; k += 1) {
    const m = ms[gs[k] as number] as MachineState;
    capacity += generatorAvailable(m, data.balance.machines[m.machine] as MachineBalance);
  }
  if (world.admin?.unlimitedPower) {
    // Admin : tout est alimenté, les générateurs ne brûlent rien.
    power.capacityKw = capacity > demand ? capacity : demand;
    power.demandKw = demand;
    power.suppliedKw = demand;
    return POWER_SCALE;
  }
  const supplied = demand < capacity ? demand : capacity;
  power.capacityKw = capacity;
  power.demandKw = demand;
  power.suppliedKw = supplied;
  if (supplied > 0) {
    // Prorata du disponible, puis le reste entier, un kW par générateur dans l'ordre.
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
  return demand === 0 ? POWER_SCALE : Math.floor((supplied * POWER_SCALE) / demand);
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
