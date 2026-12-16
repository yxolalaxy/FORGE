/**
 * Traduction d'un tap ou d'un tracé en commande selon l'outil courant.
 * Fonctions pures : ni DOM, ni caméra ; `world` est seulement lu.
 */
import { BELT_PLAIN, BELT_SPLITTER, NATURE_NONE, TILE_BELT, TILE_BLOCK, TILE_EMPTY, TILE_MACHINE } from '../core/types';
import type { BuildTool, Command, Direction, TileCoord, TileKind, WorldState } from '../core/types';
import { beltCellsFromPath, type NatureAt } from './beltPath';

/**
 * Matrice outil × case (règle de `BuildTool`, src/core/types/view.ts) :
 * - none     : tapis → rotate ; sinon rien (hors mode construction) ;
 * - block    : vide → placeTile ; TILE_BLOCK → removeTile ; machine / tapis → rotate ;
 * - machine  : vide → placeMachine(machine, dir) ; machine / tapis → rotate ;
 * - belt     : vide → placeBelts([{x, y, tool.dir}]) ; TILE_BELT →
 *              placeBelts([{x, y, (beltDir + 1) % 4}]) (rotation horaire d'un
 *              quart ; beltDir absent ou invalide → 0) ; machine → rotate ;
 * - demolish : occupée (bloc, machine ou tapis) → removeTile ; vide → rien ;
 * - cable / cableErase : quel que soit le contenu de la case (les câbles sont
 *   dessous) → placeCables / removeCables d'une case ; inspect → rien.
 * Pure : renvoie la commande à émettre, ou null.
 */
export function commandForTap(
  tool: Readonly<BuildTool>,
  kind: TileKind,
  x: number,
  y: number,
  beltDir?: number,
  /** Marque spéciale de la case tapis (BELT_*). */
  beltKind: number = BELT_PLAIN,
): Command | null {
  const rotate: Command | null = kind === TILE_MACHINE || kind === TILE_BELT ? { type: 'rotate', x, y } : null;
  switch (tool.kind) {
    case 'none':
      // Un splitter ouvre sa fiche (filtre, rotation) au lieu de tourner.
      return kind === TILE_BELT && beltKind !== BELT_SPLITTER ? rotate : null;
    case 'block':
      if (kind === TILE_EMPTY) return { type: 'placeTile', x, y };
      if (kind === TILE_BLOCK) return { type: 'removeTile', x, y };
      return rotate;
    case 'machine':
      if (kind !== TILE_EMPTY) return rotate;
      return { type: 'placeMachine', machine: tool.machine, x, y, dir: tool.dir };
    case 'belt': {
      if (kind === TILE_EMPTY) return { type: 'placeBelts', cells: [{ x, y, dir: tool.dir }] };
      if (kind !== TILE_BELT || beltKind !== BELT_PLAIN) return rotate;
      const current = toDirection(beltDir);
      return { type: 'placeBelts', cells: [{ x, y, dir: ((current + 1) % 4) as Direction }] };
    }
    case 'splitter':
      return kind === TILE_EMPTY || (kind === TILE_BELT && beltKind === BELT_PLAIN) ? { type: 'placeSplitter', x, y, dir: tool.dir } : rotate;
    case 'tunnel':
      // Se pose en glissant (`commandForTrace`) ; un tap ne fait que tourner.
      return rotate;
    case 'demolish':
      return kind !== TILE_EMPTY ? { type: 'removeTile', x, y } : null;
    case 'cable':
      return { type: 'placeCables', cells: [{ x, y }] };
    case 'cableErase':
      return { type: 'removeCables', cells: [{ x, y }] };
    case 'inspect':
    case 'copy':
      return null;
    case 'paste':
      return { type: 'pasteBlueprint', blueprint: tool.blueprint, x, y };
    default: {
      const never: never = tool;
      return never;
    }
  }
}

/** Sens valide (0..3) ou 0 par défaut. */
function toDirection(v: number | undefined): Direction {
  return v === 0 || v === 1 || v === 2 || v === 3 ? v : 0;
}

/**
 * Commande d'un tap court sur `tile` (`commandForTap`). Lit `world.tiles` /
 * `world.beltDirs` sans les modifier (pas de prédiction : l'effet arrive au
 * tick suivant).
 */
export function commandForTile(
  tool: Readonly<BuildTool>,
  world: Readonly<WorldState>,
  tile: TileCoord,
  natureAt?: NatureAt,
): Command | null {
  const i = tile.y * world.grid.width + tile.x;
  // Vue énergie : le décor et les constructions ne comptent pas.
  if (tool.kind === 'inspect') return null;
  // Plans : un tap ne retire pas le décor.
  if (tool.kind === 'copy' || tool.kind === 'paste') return commandForTap(tool, TILE_EMPTY, tile.x, tile.y);
  if (tool.kind === 'cable' || tool.kind === 'cableErase') {
    const wired = Boolean(world.cables[i]);
    return wired === (tool.kind === 'cable') ? null : commandForTap(tool, TILE_EMPTY, tile.x, tile.y);
  }
  const kind = world.tiles[i] ?? TILE_EMPTY;
  // Un tap sur un décor (buisson, lac…) le retire, quel que soit l'outil.
  if (kind === TILE_EMPTY && natureAt && natureAt(tile.x, tile.y) !== NATURE_NONE) {
    return { type: 'removeTile', x: tile.x, y: tile.y };
  }
  const dir = kind === TILE_BELT ? world.beltDirs[i] : undefined;
  return commandForTap(tool, kind, tile.x, tile.y, dir, world.beltKinds?.[i]);
}

/**
 * Commande qu'émettrait le relâcher d'un tracé MAINTENANT : source unique pour
 * l'aperçu et pour le relâcher (l'aperçu montre exactement ce qui sera posé).
 * ≥ 2 cases → placeBelts du tracé ; 1 case → même effet qu'un tap
 * (case vide : sens de l'outil ; tapis existant : rotation d'un quart).
 */
export function commandForTrace(
  tool: Readonly<BuildTool>,
  world: Readonly<WorldState>,
  path: TileCoord[],
  natureAt?: NatureAt,
): Command | null {
  if (tool.kind === 'copy') return null;
  if (path.length >= 2) {
    if (tool.kind === 'demolish') return { type: 'removeArea', from: path[0]!, to: path[path.length - 1]! };
    if (tool.kind === 'tunnel') return { type: 'placeTunnel', from: path[0]!, to: path[path.length - 1]! };
    if (tool.kind === 'cable' || tool.kind === 'cableErase') {
      const cells = path.map((p) => ({ x: p.x, y: p.y }));
      return { type: tool.kind === 'cable' ? 'placeCables' : 'removeCables', cells };
    }
    return { type: 'placeBelts', cells: beltCellsFromPath(path, tool.kind === 'belt' ? tool.dir : 0) };
  }
  const only = path[0];
  return only ? commandForTile(tool, world, only, natureAt) : null;
}
