/**
 * FORGE — ponts de l'archipel (archipel.md, étape 3). Un pont s'ouvre quand les
 * zones de son île sont toutes défrichées, ses maisons visitées et le projet du
 * passeur livré. Ouvert, il porte tapis et câbles (jamais de machine ni de
 * souterrain) ; la zone d'arrivée est défrichée et ses voisines repérées.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import type { BridgeDef, GameData, WorldState } from '../core/types';
import { islandLayout, openZone, parcelIndexAt } from './island';

export const bridgeKey = (b: Readonly<BridgeDef>): string => `${b.de}-${b.vers}`;

/** Pont que le projet ouvre, ou undefined. */
export function bridgeOfProject(data: Readonly<GameData>, projet: string): BridgeDef | undefined {
  return data.island?.ponts.find((b) => b.projet === projet);
}

/** Vrai si l'île d'arrivée n'a pas de contenu (emplacement réservé) : le pont ne s'ouvre pas. */
export function isBridgeBlocked(data: Readonly<GameData>, b: Readonly<BridgeDef>): boolean {
  return !data.island?.iles.some((i) => i.emplacement === b.vers);
}

export interface BridgeStatus {
  zones: { done: number; total: number };
  houses: { done: number; total: number };
  project: boolean;
  /** Île d'arrivée sans contenu : « La suite n'est pas encore construite ». */
  blocked: boolean;
  open: boolean;
}

/** Les trois conditions du pont et leur avancement (lecture seule). */
export function bridgeStatus(world: Readonly<WorldState>, data: Readonly<GameData>, b: Readonly<BridgeDef>): BridgeStatus {
  const layout = islandLayout(data);
  const parcels = layout?.parcels ?? [];
  let total = 0;
  let done = 0;
  for (let i = 0; i < parcels.length; i += 1) {
    const p = parcels[i]!;
    if (p.ile !== b.de || p.mer || p.rivage || p.reservee) continue;
    total += 1;
    if (world.island?.parcels[i] === 'defrichee') done += 1;
  }
  const placed = new Set<string>();
  for (const o of data.map?.objets ?? []) if (o.type === 'repere') placed.add(String(o.props.repere));
  let houses = 0;
  let visited = 0;
  for (const r of data.reperes ?? []) {
    if (r.ile !== b.de || r.debloque === undefined || (data.map !== undefined && !placed.has(r.id))) continue;
    houses += 1;
    if (world.reperes?.[r.id]) visited += 1;
  }
  return {
    zones: { done, total },
    houses: { done: visited, total: houses },
    project: b.projet !== undefined && Boolean(world.projets?.[b.projet]?.termine),
    blocked: isBridgeBlocked(data, b),
    open: world.ponts?.[bridgeKey(b)] === 1,
  };
}

/** Première zone ordinaire de l'île d'arrivée, en partant de l'extrémité du pont qui la touche. */
function arrivalZone(world: Readonly<WorldState>, data: Readonly<GameData>, b: Readonly<BridgeDef>): number {
  const def = data.island!;
  const layout = islandLayout(data)!;
  const e = def.emplacements.find((x) => x.id === b.vers)!;
  const t = def.tailleParcelle;
  const cx = e.coin[0] * t + (e.zones * t) / 2;
  const cy = e.coin[1] * t + (e.zones * t) / 2;
  const vertical = b.y[1] - b.y[0] > b.x[1] - b.x[0];
  const towards = vertical ? Math.abs(b.y[0] - cy) < Math.abs(b.y[1] - cy) : Math.abs(b.x[0] - cx) < Math.abs(b.x[1] - cx);
  const length = vertical ? b.y[1] - b.y[0] + 1 : b.x[1] - b.x[0] + 1;
  const island = world.island!;
  // Du bout du tablier vers l'autre, en commençant par la case de terre qui le touche.
  for (let k = -1; k <= length; k += 1) {
    const along = towards ? k : length - 1 - k;
    for (let w = 0; w < 2; w += 1) {
      const x = vertical ? b.x[0] + w : b.x[0] + along;
      const y = vertical ? b.y[0] + along : b.y[0] + w;
      const p = parcelIndexAt(layout, island, x, y);
      const zone = p >= 0 ? layout.parcels[p]! : undefined;
      if (zone !== undefined && zone.ile === b.vers && !zone.mer && !zone.rivage && !zone.reservee) return p;
    }
  }
  return -1;
}

const checked = new WeakMap<WorldState, number>();

/**
 * Ouvre les ponts dont les trois conditions sont réunies (mutation). Ne
 * réévalue que si le monde a changé (révision) : rien à faire à chaque tick.
 */
export function stepBridges(world: WorldState, data: Readonly<GameData>): void {
  const bridges = data.island?.ponts;
  if (bridges === undefined || world.island === undefined || checked.get(world) === world.revision) return;
  checked.set(world, world.revision);
  for (let i = 0; i < bridges.length; i += 1) {
    const b = bridges[i]!;
    if (b.projet === undefined || world.ponts?.[bridgeKey(b)] === 1 || !world.projets?.[b.projet]?.termine) continue;
    const s = bridgeStatus(world, data, b);
    if (s.blocked || (b.projetSeul !== true && (s.zones.done < s.zones.total || s.houses.done < s.houses.total))) continue;
    (world.ponts ??= {})[bridgeKey(b)] = 1;
    const arrival = arrivalZone(world, data, b);
    if (arrival >= 0) openZone(world, data, arrival);
    world.revision += 1;
  }
}
