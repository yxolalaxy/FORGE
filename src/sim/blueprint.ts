/**
 * FORGE — plans d'usine : copie d'une zone rectangulaire (lecture seule).
 * La pose est la commande `pasteBlueprint` (commands.ts).
 *
 * - N'importe que `../core/types`.
 */
import { BELT_SPLITTER, BELT_TUNNEL_IN, BELT_TUNNEL_OUT, TILE_BELT, TILE_BLOCK } from '../core/types';
import type { Blueprint, Direction, TileCoord, WorldState } from '../core/types';

/**
 * Plan de ce qui touche le rectangle de coins `from` et `to` (machines entières,
 * souterrains seulement si leurs deux bouts y sont) ; null si rien. Niveaux,
 * contenus et câbles ne sont pas copiés.
 */
export function captureBlueprint(world: Readonly<WorldState>, from: TileCoord, to: TileCoord): Blueprint | null {
  const { width } = world.grid;
  const x0 = Math.min(from.x, to.x);
  const x1 = Math.max(from.x, to.x);
  const y0 = Math.min(from.y, to.y);
  const y1 = Math.max(from.y, to.y);
  const inside = (x: number, y: number): boolean => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const plan: Blueprint = { blocks: [], belts: [], splitters: [], tunnels: [], machines: [] };
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const i = y * width + x;
      if (world.tiles[i] === TILE_BLOCK && world.socles?.[i] === undefined) plan.blocks.push({ x, y });
      if (world.tiles[i] !== TILE_BELT) continue;
      const dir = (world.beltDirs[i] ?? 0) as Direction;
      const kind = world.beltKinds?.[i];
      if (kind === BELT_SPLITTER) plan.splitters.push({ x, y, dir });
      else if (kind === BELT_TUNNEL_IN) {
        const out = world.tunnels?.[i];
        if (out === undefined) continue;
        const end = { x: out % width, y: Math.floor(out / width) };
        if (inside(end.x, end.y)) plan.tunnels.push({ from: { x, y }, to: end });
      } else if (kind !== BELT_TUNNEL_OUT) plan.belts.push({ x, y, dir });
    }
  }
  for (const m of world.machines) {
    const size = m.size ?? 1;
    if (m.x > x1 || m.y > y1 || m.x + size <= x0 || m.y + size <= y0) continue;
    plan.machines.push({ machine: m.machine, x: m.x, y: m.y, dir: m.dir, ...(m.recetteId !== null ? { recetteId: m.recetteId } : {}) });
  }
  const all = [...plan.blocks, ...plan.belts, ...plan.splitters, ...plan.tunnels.flatMap((t) => [t.from, t.to]), ...plan.machines];
  if (all.length === 0) return null;
  const left = Math.min(...all.map((p) => p.x));
  const top = Math.min(...all.map((p) => p.y));
  const shift = <T extends TileCoord>(p: T): T => ({ ...p, x: p.x - left, y: p.y - top });
  return {
    blocks: plan.blocks.map(shift),
    belts: plan.belts.map(shift),
    splitters: plan.splitters.map(shift),
    tunnels: plan.tunnels.map((t) => ({ from: shift(t.from), to: shift(t.to) })),
    machines: plan.machines.map(shift),
  };
}
