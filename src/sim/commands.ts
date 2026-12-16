/**
 * FORGE — application des commandes (seul point d'écriture du monde hors `step`).
 *
 * Ordre de validation : voir les commentaires des commandes dans
 * src/core/types/commands.ts. Une commande refusée n'a aucun effet (validation complète
 * avant toute écriture). `applyCommand` ne touche jamais `tick`.
 */
import { BELT_PLAIN, BELT_SPLITTER, BELT_TUNNEL_IN, BELT_TUNNEL_OUT, SPLITTER_ID, TUNNEL_ID, DIRECTION_DX, DIRECTION_DY, NATURE_NONE, NATURE_OBSTACLE, NATURE_WATER, TILE_BELT, TILE_BLOCK, TILE_EMPTY, TILE_MACHINE, hasFunction, refundPieces, unlockedRecipes } from '../core/types';
import type {
  Command,
  CommandRejectReason,
  CommandResult,
  Direction,
  GameData,
  PlaceBeltsCommand,
  PasteBlueprintCommand,
  PlaceMachineCommand,
  TileCoord,
  WorldState,
} from '../core/types';
import { rebuildBelts } from './belts';
import { mixesSources, placeCables, removeCables } from './cables';
import { findMachineDef } from './data';
import { changeSince, remember, revert, takeSnapshot, undo } from './history';
import { acceptOrder, completeOrder, declineOrder, forceOrder } from './orders';
import { claimStartingGold, machineAt, machinePrice, refundOf, upgradeMachine } from './economy';
import { completeAllResearch, isMachineLocked, selectResearch, settleResearch } from './research';
import { extractableResource, natureAt } from './terrain';
import { wreckAt } from './island';
import { applyReveals, clearParcel, isBridge, clearWholeIsland, exploreAllIslets, isFixedTunnel, isGeyser, islandRefusal, syncIsland, removeObstacle, repereAt, searchRuin } from './island';
import { convoyClock, fillConvoy } from './convoys';
import { buyOffer, merchantClock, nextPassage, sellDuplicate } from './merchant';
import { equipCharacter, grantCharacter, rerollCharacter, unequipCharacter } from './equipage';
import { boxClock, claimFreeBox, grantBox, openBox } from './boites';
import { adminGems, buyDrill, deliverGemOrder, gemClock, harvestGems, loadConsumable, sellGems, upgradeDrill } from './gemmes';
import { ackPrologue } from './steps';
import { ackDialogue, talkAt } from './quests';
import { completeAllProjects, deliverProject } from './projects';
import { collectEvent, eventClock, forceEvents, eventSpotAt } from './evenements';
import { cacheAt, findFragment, onSourceUsed, openCache, tellAt } from './tresors';
import { addAllFinds, canExpose, collectVisitors, giveDuplicate } from './trouvailles';

/** Résultat de succès partagé, gelé pour qu'aucun appelant ne puisse le muter. */
const OK: CommandResult = Object.freeze({ ok: true } as const);

function reject(reason: CommandRejectReason): CommandResult {
  return { ok: false, reason };
}

/** Refus (raison) ou succès d'une règle qui a déjà écrit le monde. */
function result(reason: CommandRejectReason | null): CommandResult {
  return reason === null ? OK : reject(reason);
}

/** Index de la case (x, y) si valide, sinon la raison du refus. */
export function tileIndex(
  world: Readonly<WorldState>,
  x: number,
  y: number,
): number | CommandRejectReason {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return 'invalidCoord';
  const { width, height } = world.grid;
  if (x < 0 || y < 0 || x >= width || y >= height) return 'outOfBounds';
  return y * width + x;
}

/** Vrai si `dir` est une Direction valide (0..3), y compris pour une entrée non typée. */
function isDirection(dir: unknown): boolean {
  return dir === 0 || dir === 1 || dir === 2 || dir === 3;
}

/** Vrai si une case voisine (côté) de (x, y) est de l'eau. */
function touchesWater(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): boolean {
  for (let d = 0; d < 4; d += 1) {
    if (natureAt(world, data, x + (DIRECTION_DX[d] as number), y + (DIRECTION_DY[d] as number)) === NATURE_WATER) return true;
  }
  return false;
}

/**
 * Valide une pose de machine sans rien modifier ; renvoie l'index de la case
 * ou la raison du refus (ordre de types.ts).
 */
export function validatePlaceMachine(
  world: Readonly<WorldState>,
  cmd: Readonly<PlaceMachineCommand>,
  data: Readonly<GameData>,
): number | CommandRejectReason {
  const def = typeof cmd.machine === 'string' ? findMachineDef(data, cmd.machine) : undefined;
  if (def === undefined) return 'unknownMachine';
  if (isMachineLocked(world, data, def.id)) return 'locked';
  if (!isDirection(cmd.dir)) return 'invalidDirection';
  const i = tileIndex(world, cmd.x, cmd.y);
  if (typeof i === 'string') return i;
  const size = def.size ?? 1;
  const cells = footprint(world, cmd.x, cmd.y, size);
  if (cells === null) return 'outOfBounds';
  const { width } = world.grid;
  // Toute l'emprise doit être sur des parcelles défrichées.
  for (const c of cells) {
    const outside = islandRefusal(world, data, c % width, Math.floor(c / width));
    if (outside !== null) return outside;
    // Un pont porte des tapis et des câbles, jamais de machine.
    if (isBridge(world, data, c % width, Math.floor(c / width))) return 'sea';
  }
  for (const c of cells) {
    if ((world.tiles[c] ?? TILE_EMPTY) !== TILE_EMPTY) return 'occupied';
    if (natureAt(world, data, c % width, Math.floor(c / width)) !== NATURE_NONE) return 'occupied';
  }
  if (def.onGeyser && !isGeyser(world, data, cmd.x, cmd.y)) return 'noGeyser';
  if (def.nearWater && !cells.some((c) => touchesWater(world, data, c % width, Math.floor(c / width)))) return 'noWater';
  switch (def.kind) {
    case 'extractor': {
      // Posable partout ; hors d'un gisement compatible, il reste à l'arrêt.
      const productive = extractableResource(world, data, def, cmd.x, cmd.y, size) !== undefined;
      return machinePrice(world, data, def.id, productive) > world.gold ? 'notEnoughGold' : i;
    }
    case 'crafter':
    case 'lab':
    case 'seller':
    case 'storage':
      return affordable(world, data, def.id, i);
    case 'generator': {
      for (const c of cells) {
        if (world.cables[c] && mixesSources(world, data, [c], new Set(), { cells, machine: def.id })) return 'mixedSources';
      }
      return affordable(world, data, def.id, i);
    }
    default: {
      const unreachable: never = def.kind;
      return unreachable;
    }
  }
}

/** Index des cases d'une emprise carrée de coin (x, y), ou null si elle sort de la grille. */
function footprint(world: Readonly<WorldState>, x: number, y: number, size: number): number[] | null {
  const { width, height } = world.grid;
  if (x + size > width || y + size > height) return null;
  const out: number[] = [];
  for (let dy = 0; dy < size; dy += 1) {
    for (let dx = 0; dx < size; dx += 1) out.push((y + dy) * width + x + dx);
  }
  return out;
}

/** Refus faute d'or, vérifié après tous les autres. */
function affordable(world: Readonly<WorldState>, data: Readonly<GameData>, machine: string, i: number): number | CommandRejectReason {
  return machinePrice(world, data, machine) > world.gold ? 'notEnoughGold' : i;
}

/**
 * Valide une pose de tapis sans rien modifier (ordre de types.ts, première
 * faute gagnante) ; renvoie les index des cases (ordre de `cells`) ou la
 * raison du refus.
 */
export function validatePlaceBelts(
  world: Readonly<WorldState>,
  cmd: Readonly<PlaceBeltsCommand>,
  data?: Readonly<GameData>,
): number[] | CommandRejectReason {
  const cells: unknown = cmd.cells;
  if (!Array.isArray(cells) || cells.length === 0) return 'emptyPath';
  const out: number[] = [];
  const seen = new Set<number>();
  for (let c = 0; c < cells.length; c += 1) {
    const cell: unknown = cells[c];
    const rec = typeof cell === 'object' && cell !== null ? (cell as Record<string, unknown>) : {};
    if (!isDirection(rec.dir)) return 'invalidDirection';
    const i = tileIndex(world, rec.x as number, rec.y as number);
    if (typeof i === 'string') return i;
    const outside = data ? islandRefusal(world, data, rec.x as number, rec.y as number) : null;
    if (outside !== null) return outside;
    if (seen.has(i)) return 'duplicateCell';
    seen.add(i);
    const t = world.tiles[i] ?? TILE_EMPTY;
    if (t !== TILE_EMPTY && t !== TILE_BELT) return 'occupied';
    // Le souterrain d'une mine reste tel quel ; un tracé peut le traverser dans son sens.
    if (data && isFixedTunnel(world, data, rec.x as number, rec.y as number)) {
      if (world.beltDirs[i] !== rec.dir) return 'occupied';
      continue;
    }
    if (data && natureAt(world, data, rec.x as number, rec.y as number) !== NATURE_NONE) return 'occupied';
    out.push(i);
  }
  return out;
}

/** Index de la case si elle peut recevoir un splitter ou un bout de souterrain. */
function beltEnd(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number, tunnel = false): number | CommandRejectReason {
  const i = tileIndex(world, x, y);
  if (typeof i === 'string') return i;
  const outside = islandRefusal(world, data, x, y);
  if (outside !== null) return outside;
  // Un souterrain ne s'ouvre pas sur un pont.
  if (tunnel && isBridge(world, data, x, y)) return 'sea';
  const t = world.tiles[i] ?? TILE_EMPTY;
  if ((t !== TILE_EMPTY && t !== TILE_BELT) || isFixedTunnel(world, data, x, y)) return 'occupied';
  return natureAt(world, data, x, y) === NATURE_NONE ? i : 'occupied';
}

/** Oublie la marque spéciale du tapis démoli ; un souterrain part en entier. */
function removeSpecial(world: WorldState, i: number): void {
  const kind = world.beltKinds?.[i];
  if (kind === undefined || world.beltKinds === undefined) return;
  delete world.beltKinds[i];
  if (world.splitFilters !== undefined) delete world.splitFilters[i];
  if (kind !== BELT_TUNNEL_IN && kind !== BELT_TUNNEL_OUT) return;
  const tunnels = world.tunnels ?? {};
  for (const key in tunnels) {
    const from = Number(key);
    const to = tunnels[key] as number;
    if (from !== i && to !== i) continue;
    const other = from === i ? to : from;
    delete tunnels[from];
    delete world.beltKinds[other];
    world.tiles[other] = TILE_EMPTY;
    world.beltDirs[other] = 0;
  }
}

/**
 * Retire ce qui occupe la case (dans la grille) : machine entière, bloc, tapis
 * ou décor hors eau. Faux si rien. Ne touche ni `revision` ni `belts`.
 */
function demolish(world: WorldState, data: Readonly<GameData>, x: number, y: number): boolean {
  const i = y * world.grid.width + x;
  const t = world.tiles[i] ?? TILE_EMPTY;
  if (isFixedTunnel(world, data, x, y)) return false;
  if (t === TILE_EMPTY) {
    const nature = natureAt(world, data, x, y);
    if (nature === NATURE_NONE || nature === NATURE_WATER || nature === NATURE_OBSTACLE) return false;
    (world.cleared ??= {})[i] = 1;
    return true;
  }
  if (t === TILE_MACHINE) {
    const m = machineAt(world, x, y);
    if (m !== undefined) {
      world.gold += refundOf(m);
      const bal = data.balance.machines[m.machine];
      for (const [id, n] of Object.entries(bal ? refundPieces(bal, m.level) : {})) {
        const inventory = (world.pieces ??= {});
        inventory[id] = (inventory[id] ?? 0) + n;
      }
      for (const c of footprint(world, m.x, m.y, m.size ?? 1) ?? []) world.tiles[c] = TILE_EMPTY;
      world.machines.splice(world.machines.indexOf(m), 1);
    }
  }
  world.tiles[i] = TILE_EMPTY;
  world.beltDirs[i] = 0;
  // Un socle démoli rend la trouvaille à la collection.
  delete world.socles?.[i];
  if (t === TILE_BELT) removeSpecial(world, i);
  return true;
}

/** Recette `wanted` si elle est débloquée, sinon la 1re débloquée. */
function pickRecipe(world: Readonly<WorldState>, data: Readonly<GameData>, machine: string, wanted?: string): string | null {
  const list = unlockedRecipes(world, data, machine);
  return (list.find((r) => r.id === wanted) ?? list[0])?.id ?? null;
}

/** Commandes de construction, que `undo` sait défaire. */
const UNDOABLE: ReadonlySet<Command['type']> = new Set([
  'placeTile', 'removeTile', 'removeArea', 'placeMachine', 'placeBelts', 'placeSplitter', 'placeTunnel',
  'rotate', 'setSplitterFilter', 'upgradeMachine', 'placeCables', 'removeCables', 'pasteBlueprint',
]);

function targetsObstacle(world: Readonly<WorldState>, cmd: Command, data: Readonly<GameData>): boolean {
  return cmd.type === 'removeTile' && typeof tileIndex(world, cmd.x, cmd.y) === 'number' && natureAt(world, data, cmd.x, cmd.y) === NATURE_OBSTACLE;
}

/** Ranger un socle ne s'annule pas : on l'expose de nouveau depuis la maison. */
function targetsStand(world: Readonly<WorldState>, cmd: Command): boolean {
  if (cmd.type !== 'removeTile') return false;
  const i = tileIndex(world, cmd.x, cmd.y);
  return typeof i === 'number' && world.socles?.[i] !== undefined;
}

/** Raison du refus si la case (déjà dans la grille) est hors des parcelles défrichées. */
function outsideReason(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): CommandResult | null {
  const reason = islandRefusal(world, data, x, y);
  return reason === null ? null : reject(reason);
}

/** Applique une commande au monde (mutation en place) et renvoie un résultat explicite. */
export function applyCommand(world: WorldState, cmd: Command, data: Readonly<GameData>): CommandResult {
  // Retirer un obstacle paie des pièces : non annulable, comme le défrichage.
  if (!UNDOABLE.has(cmd.type) || targetsObstacle(world, cmd, data) || targetsStand(world, cmd)) return run(world, cmd, data);
  const before = takeSnapshot(world);
  const revision = world.revision;
  const result = run(world, cmd, data);
  if (result.ok && world.revision !== revision) remember(world, changeSince(before, world));
  return result;
}

/** Pose un plan, ou rien du tout. */
function paste(world: WorldState, data: Readonly<GameData>, cmd: Readonly<PasteBlueprintCommand>): CommandResult {
  const { blueprint: plan, x, y } = cmd;
  const at = <T extends TileCoord>(p: T): T => ({ ...p, x: p.x + x, y: p.y + y });
  // Les tapis s'écrasent en temps normal : un plan, lui, exige des cases libres.
  for (const p of [...plan.belts, ...plan.splitters, ...plan.tunnels.flatMap((t) => [t.from, t.to])].map(at)) {
    const i = tileIndex(world, p.x, p.y);
    if (typeof i === 'string') return reject(i);
    const outside = outsideReason(world, data, p.x, p.y);
    if (outside !== null) return outside;
    if ((world.tiles[i] ?? TILE_EMPTY) !== TILE_EMPTY) return reject('occupied');
  }
  const belts = plan.belts.map(at);
  const steps: Command[] = [
    ...plan.machines.map((m): Command => ({ type: 'placeMachine', ...at(m) })),
    ...plan.blocks.map((b): Command => ({ type: 'placeTile', ...at(b) })),
    ...(belts.length > 0 ? [{ type: 'placeBelts', cells: belts } as const] : []),
    ...plan.splitters.map((s): Command => ({ type: 'placeSplitter', ...at(s) })),
    ...plan.tunnels.map((t): Command => ({ type: 'placeTunnel', from: at(t.from), to: at(t.to) })),
  ];
  if (steps.length === 0) return reject('empty');
  const before = takeSnapshot(world);
  const { revision, nextEntityId } = world;
  for (const step of steps) {
    const result = run(world, step, data);
    if (result.ok) continue;
    revert(world, changeSince(before, world));
    world.revision = revision;
    world.nextEntityId = nextEntityId;
    return result;
  }
  return OK;
}

function run(world: WorldState, cmd: Command, data: Readonly<GameData>): CommandResult {
  switch (cmd.type) {
    case 'undo': {
      const reason = undo(world);
      return reason === null ? OK : reject(reason);
    }
    case 'pasteBlueprint':
      return paste(world, data, cmd);
    case 'acceptOrder': {
      const reason = acceptOrder(world, data, cmd.index);
      return reason === null ? OK : reject(reason);
    }
    case 'declineOrder': {
      const reason = declineOrder(world, data);
      return reason === null ? OK : reject(reason);
    }
    case 'noop':
      return OK;
    case 'placeTile': {
      const i = tileIndex(world, cmd.x, cmd.y);
      if (typeof i === 'string') return reject(i);
      const outside = outsideReason(world, data, cmd.x, cmd.y);
      if (outside !== null) return outside;
      if ((world.tiles[i] ?? TILE_EMPTY) !== TILE_EMPTY) return reject('occupied');
      if (natureAt(world, data, cmd.x, cmd.y) !== NATURE_NONE) return reject('occupied');
      world.tiles[i] = TILE_BLOCK;
      world.revision += 1;
      return OK;
    }
    case 'removeTile': {
      const i = tileIndex(world, cmd.x, cmd.y);
      if (typeof i === 'string') return reject(i);
      const outside = outsideReason(world, data, cmd.x, cmd.y);
      if (outside !== null) return outside;
      const t = world.tiles[i] ?? TILE_EMPTY;
      if (t === TILE_EMPTY) {
        const nature = natureAt(world, data, cmd.x, cmd.y);
        if (nature === NATURE_NONE) return reject('empty');
        if (nature === NATURE_WATER) return reject('water');
        if (nature === NATURE_OBSTACLE) {
          const wreck = wreckAt(world, data, cmd.x, cmd.y);
          const reason = removeObstacle(world, data, cmd.x, cmd.y);
          if (reason !== null) return reject(reason);
          if (wreck !== null) onSourceUsed(world, data, 'epave', wreck.x, wreck.y);
          // Un fragment de plan peut achever la recherche en cours.
          settleResearch(world, data);
          world.revision += 1;
          return OK;
        }
      }
      if (isFixedTunnel(world, data, cmd.x, cmd.y)) return reject('fixed');
      demolish(world, data, cmd.x, cmd.y);
      world.revision += 1;
      // Objets de la case démolie perdus par la migration (case plus tapis).
      if (t === TILE_MACHINE || t === TILE_BELT) rebuildBelts(world);
      return OK;
    }
    case 'removeArea': {
      for (const c of [cmd.from, cmd.to]) {
        const i = tileIndex(world, c.x, c.y);
        if (typeof i === 'string') return reject(i);
      }
      let removed = false;
      let outside: 'sea' | 'notCleared' | null = null;
      for (let y = Math.min(cmd.from.y, cmd.to.y); y <= Math.max(cmd.from.y, cmd.to.y); y += 1) {
        for (let x = Math.min(cmd.from.x, cmd.to.x); x <= Math.max(cmd.from.x, cmd.to.x); x += 1) {
          // Hors des parcelles défrichées, la zone ne touche à rien.
          const reason = islandRefusal(world, data, x, y);
          if (reason !== null) {
            outside ??= reason;
            continue;
          }
          // Les socles se rangent un par un (un tap), pas par zone.
          if (world.socles?.[y * world.grid.width + x] !== undefined) continue;
          if (demolish(world, data, x, y)) removed = true;
        }
      }
      if (!removed) return reject(outside ?? 'empty');
      world.revision += 1;
      rebuildBelts(world);
      return OK;
    }
    case 'placeMachine': {
      const i = validatePlaceMachine(world, cmd, data);
      if (typeof i === 'string') return reject(i);
      const def = findMachineDef(data, cmd.machine);
      const size = def?.size ?? 1;
      const productive = def?.kind !== 'extractor' || extractableResource(world, data, def, cmd.x, cmd.y, size) !== undefined;
      const price = machinePrice(world, data, cmd.machine, productive);
      world.gold -= price;
      delete world.rabais?.[cmd.machine];
      for (const c of footprint(world, cmd.x, cmd.y, size) ?? []) world.tiles[c] = TILE_MACHINE;
      world.machines.push({
        id: world.nextEntityId,
        machine: cmd.machine,
        x: cmd.x,
        y: cmd.y,
        dir: cmd.dir,
        ...(size > 1 ? { size } : {}),
        progress: 0,
        buffer: [],
        input: [],
        recetteId: def?.kind === 'crafter' ? pickRecipe(world, data, cmd.machine, cmd.recetteId) : null,
        ...(price > 0 ? { paid: price } : {}),
      });
      world.nextEntityId += 1;
      world.revision += 1;
      rebuildBelts(world);
      return OK;
    }
    case 'setRecipe': {
      const m = machineAt(world, cmd.x, cmd.y);
      if (m === undefined) return reject('empty');
      if (!unlockedRecipes(world, data, m.machine).some((r) => r.id === cmd.recipe)) return reject('locked');
      if (m.recetteId === cmd.recipe) return OK;
      const reserve = (world.reserve ??= {});
      for (const s of [...m.input, ...m.buffer]) reserve[s.item] = (reserve[s.item] ?? 0) + s.count;
      m.input = [];
      m.buffer = [];
      m.progress = 0;
      m.recetteId = cmd.recipe;
      world.revision += 1;
      return OK;
    }
    case 'placeBelts': {
      const idx = validatePlaceBelts(world, cmd, data);
      if (typeof idx === 'string') return reject(idx);
      let changed = false;
      for (let c = 0; c < idx.length; c += 1) {
        const i = idx[c] as number;
        const dir = (cmd.cells[c] as { dir: number }).dir;
        // Un tracé qui passe sur un splitter ou un souterrain ne les change pas.
        if (world.beltKinds?.[i]) continue;
        if (world.tiles[i] === TILE_BELT && world.beltDirs[i] === dir) continue;
        world.tiles[i] = TILE_BELT;
        world.beltDirs[i] = dir;
        changed = true;
      }
      if (changed) {
        world.revision += 1;
        rebuildBelts(world);
      }
      return OK;
    }
    case 'placeSplitter': {
      if (isMachineLocked(world, data, SPLITTER_ID)) return reject('locked');
      if (!isDirection(cmd.dir)) return reject('invalidDirection');
      const i = beltEnd(world, data, cmd.x, cmd.y);
      if (typeof i === 'string') return reject(i);
      const kind = world.beltKinds?.[i] ?? BELT_PLAIN;
      if (kind !== BELT_PLAIN && kind !== BELT_SPLITTER) return reject('occupied');
      if (kind === BELT_SPLITTER && world.beltDirs[i] === cmd.dir) return OK;
      world.tiles[i] = TILE_BELT;
      world.beltDirs[i] = cmd.dir;
      (world.beltKinds ??= {})[i] = BELT_SPLITTER;
      world.revision += 1;
      rebuildBelts(world);
      return OK;
    }
    case 'setSplitterFilter': {
      const i = tileIndex(world, cmd.x, cmd.y);
      if (typeof i === 'string') return reject(i);
      if (world.tiles[i] !== TILE_BELT || world.beltKinds?.[i] !== BELT_SPLITTER) return reject('empty');
      if (!Number.isInteger(cmd.slot) || cmd.slot < 0 || cmd.slot > 2) return reject('invalidSlot');
      if (cmd.item !== null && !data.items.some((o) => o.id === cmd.item)) return reject('unknownItem');
      const cur = world.splitFilters?.[i] ?? [null, null, null];
      if ((cur[cmd.slot] ?? null) === cmd.item) return OK;
      const next = [cur[0] ?? null, cur[1] ?? null, cur[2] ?? null];
      next[cmd.slot] = cmd.item;
      if (next.every((f) => f === null)) delete (world.splitFilters as Record<number, Array<string | null>>)[i];
      else (world.splitFilters ??= {})[i] = next;
      world.revision += 1;
      rebuildBelts(world);
      return OK;
    }
    case 'placeTunnel': {
      if (isMachineLocked(world, data, TUNNEL_ID)) return reject('locked');
      for (const c of [cmd.from, cmd.to]) {
        const i = tileIndex(world, c.x, c.y);
        if (typeof i === 'string') return reject(i);
      }
      const dx = cmd.to.x - cmd.from.x;
      const dy = cmd.to.y - cmd.from.y;
      const length = Math.abs(dx) + Math.abs(dy);
      if ((dx !== 0 && dy !== 0) || length < 2) return reject('tunnelShape');
      if (length - 1 > data.balance.belts.tunnelMaxHidden) return reject('tunnelTooLong');
      const from = beltEnd(world, data, cmd.from.x, cmd.from.y, true);
      const to = beltEnd(world, data, cmd.to.x, cmd.to.y, true);
      if (typeof from === 'string') return reject(from);
      if (typeof to === 'string') return reject(to);
      if (world.beltKinds?.[from] || world.beltKinds?.[to]) return reject('occupied');
      const dir = dx > 0 ? 1 : dx < 0 ? 3 : dy > 0 ? 2 : 0;
      // Cases cachées comprises : un souterrain ne passe pas sous le brouillard.
      for (let k = 1; k < length; k += 1) {
        const mx = cmd.from.x + Math.sign(dx) * k;
        const my = cmd.from.y + Math.sign(dy) * k;
        const outside = outsideReason(world, data, mx, my);
        if (outside !== null) return outside;
        // Un souterrain ne traverse jamais la mer, pont compris.
        if (isBridge(world, data, mx, my)) return reject('sea');
      }
      const kinds = (world.beltKinds ??= {});
      for (const i of [from, to]) {
        world.tiles[i] = TILE_BELT;
        world.beltDirs[i] = dir;
      }
      kinds[from] = BELT_TUNNEL_IN;
      kinds[to] = BELT_TUNNEL_OUT;
      (world.tunnels ??= {})[from] = to;
      world.revision += 1;
      rebuildBelts(world);
      return OK;
    }
    case 'rotate': {
      const i = tileIndex(world, cmd.x, cmd.y);
      if (typeof i === 'string') return reject(i);
      const t = world.tiles[i] ?? TILE_EMPTY;
      if (t === TILE_MACHINE) {
        const m = machineAt(world, cmd.x, cmd.y);
        if (m === undefined) return reject('empty');
        const kind = findMachineDef(data, m.machine)?.kind;
        if (kind !== 'extractor' && kind !== 'crafter' && kind !== 'storage') return reject('noRotation');
        m.dir = ((m.dir + 1) % 4) as Direction;
      } else if (t === TILE_BELT) {
        const special = world.beltKinds?.[i];
        if (special === BELT_TUNNEL_IN || special === BELT_TUNNEL_OUT) return reject('noRotation');
        world.beltDirs[i] = ((world.beltDirs[i] ?? 0) + 1) % 4;
      } else return reject('empty');
      world.revision += 1;
      rebuildBelts(world);
      return OK;
    }
    case 'upgradeMachine': {
      const i = tileIndex(world, cmd.x, cmd.y);
      if (typeof i === 'string') return reject(i);
      const reason = upgradeMachine(world, data, cmd.x, cmd.y);
      return reason === null ? OK : reject(reason);
    }
    case 'placeCables': {
      if (!hasFunction(world, data, 'cables')) return reject('locked');
      const reason = placeCables(world, data, cmd.cells);
      return reason === null ? OK : reject(reason);
    }
    case 'removeCables': {
      const reason = removeCables(world, data, cmd.cells);
      return reason === null ? OK : reject(reason);
    }
    case 'claimStartingGold': {
      const reason = claimStartingGold(world, data);
      return reason === null ? OK : reject(reason);
    }
    case 'clearParcel': {
      if (!Number.isInteger(cmd.x) || !Number.isInteger(cmd.y)) return reject('invalidCoord');
      if (cmd.x < 0 || cmd.y < 0 || cmd.x >= world.grid.width || cmd.y >= world.grid.height) return reject('outOfBounds');
      const reason = clearParcel(world, data, cmd.x, cmd.y);
      if (reason !== null) return reject(reason);
      world.revision += 1;
      return OK;
    }
    case 'searchRuin': {
      if (!Number.isInteger(cmd.x) || !Number.isInteger(cmd.y)) return reject('invalidCoord');
      if (cmd.x < 0 || cmd.y < 0 || cmd.x >= world.grid.width || cmd.y >= world.grid.height) return reject('outOfBounds');
      const reason = searchRuin(world, data, cmd.x, cmd.y);
      if (reason !== null) return reject(reason);
      onSourceUsed(world, data, 'ruine', cmd.x, cmd.y);
      settleResearch(world, data);
      world.revision += 1;
      return OK;
    }
    case 'selectResearch': {
      const reason = selectResearch(world, data, cmd.research);
      return reason === null ? OK : reject(reason);
    }
    case 'adminAddGold': {
      if (world.admin === undefined) return reject('adminDisabled');
      if (!Number.isInteger(cmd.amount) || cmd.amount < 1) return reject('invalidAmount');
      world.gold = Math.min(Number.MAX_SAFE_INTEGER, world.gold + cmd.amount);
      world.revision += 1;
      return OK;
    }
    case 'adminUnlockResearch': {
      if (world.admin === undefined) return reject('adminDisabled');
      completeAllResearch(world, data);
      // Archipel : les déblocages des maisons aussi (comme si chacune était visitée).
      for (const r of data.reperes ?? []) if (r.debloque !== undefined) (world.reperes ??= {})[r.id] = 1;
      world.revision += 1;
      return OK;
    }
    case 'adminOrder': {
      if (world.admin === undefined) return reject('adminDisabled');
      const reason = cmd.action === 'complete' ? completeOrder(world, data) : forceOrder(world, data);
      return reason === null ? OK : reject(reason);
    }
    case 'adminClearIsland': {
      if (world.admin === undefined) return reject('adminDisabled');
      if (!clearWholeIsland(world, data)) return reject('empty');
      world.revision += 1;
      return OK;
    }
    case 'adminSetTools': {
      if (world.admin === undefined) return reject('adminDisabled');
      world.admin.tools = cmd.enabled === true;
      world.revision += 1;
      return OK;
    }
    case 'visitRepere': {
      if (!Number.isInteger(cmd.x) || !Number.isInteger(cmd.y)) return reject('invalidCoord');
      if (cmd.x < 0 || cmd.y < 0 || cmd.x >= world.grid.width || cmd.y >= world.grid.height) return reject('outOfBounds');
      const found = repereAt(world, data, cmd.x, cmd.y);
      if (found === null) {
        const spot = cacheAt(world, cmd.x, cmd.y) === null && eventSpotAt(world, data, cmd.x, cmd.y) !== null;
        if (cacheAt(world, cmd.x, cmd.y) === null && !spot) return reject('empty');
        const reason = spot ? collectEvent(world, data, cmd.x, cmd.y) : openCache(world, data, cmd.x, cmd.y);
        if (reason !== null) return reject(reason);
        world.revision += 1;
        return OK;
      }
      const visited = (world.reperes ??= {});
      if (!visited[found.def.id]) {
        visited[found.def.id] = 1;
        applyReveals(world, data);
        world.revision += 1;
      }
      // Hors du « première visite » : un repère déjà visité avant E8 donne aussi son fragment.
      findFragment(world, data, null, `repere:${found.def.id}`);
      // Dialogue de quête d'abord ; sinon rumeur de l'auberge ou révélation d'une cache.
      if (talkAt(world, data, found.def.id) || tellAt(world, data, found.def.id)) world.revision += 1;
      return OK;
    }
    case 'ackDialogue':
      ackDialogue(world);
      world.revision += 1;
      return OK;
    case 'ackPrologue':
      ackPrologue(world);
      return OK;
    case 'collectVisitors': {
      const reason = collectVisitors(world);
      return reason === null ? OK : reject(reason);
    }
    case 'giveDuplicate': {
      const reason = giveDuplicate(world, data, cmd.id);
      if (reason !== null) return reject(reason);
      world.revision += 1;
      return OK;
    }
    case 'placeStand': {
      if (!canExpose(world, data, cmd.id)) return reject('notAvailable');
      const result = run(world, { type: 'placeTile', x: cmd.x, y: cmd.y }, data);
      if (result.ok) (world.socles ??= {})[cmd.y * world.grid.width + cmd.x] = cmd.id;
      return result;
    }
    case 'deliverProject': {
      const reason = deliverProject(world, data, cmd.projet);
      if (reason !== null) return reject(reason);
      world.revision += 1;
      return OK;
    }
    case 'adminAddFinds': {
      if (world.admin === undefined) return reject('adminDisabled');
      addAllFinds(world, data);
      world.revision += 1;
      return OK;
    }
    case 'adminAddPieces': {
      if (world.admin === undefined) return reject('adminDisabled');
      const inventory = (world.pieces ??= {});
      for (const piece of data.pieces ?? []) inventory[piece.id] = (inventory[piece.id] ?? 0) + Math.max(0, Math.floor(cmd.amount));
      world.revision += 1;
      return OK;
    }
    case 'grantBox':
      return result(grantBox(world, data, cmd.palier, cmd.count));
    case 'openBox':
      return result(openBox(world, data, cmd.palier, cmd.now));
    case 'boxClock':
      boxClock(world, data, cmd.now);
      return OK;
    case 'claimFreeBox':
      return result(claimFreeBox(world, data));
    case 'adminCompleteProjects': {
      if (world.admin === undefined) return reject('adminDisabled');
      if (!completeAllProjects(world, data)) return reject('empty');
      world.revision += 1;
      return OK;
    }
    case 'convoyClock':
      convoyClock(world, data, cmd.now);
      return OK;
    case 'fillConvoy': {
      const reason = fillConvoy(world, data, cmd.now);
      if (reason !== null) return reject(reason);
      world.revision += 1;
      return OK;
    }
    case 'eventClock':
      eventClock(world, data, cmd.now);
      return OK;
    case 'merchantClock':
      merchantClock(world, data, cmd.now);
      return OK;
    case 'buyOffer': {
      const reason = buyOffer(world, data, cmd.offre);
      if (reason !== null) return reject(reason);
      world.revision += 1;
      return OK;
    }
    case 'sellDuplicate': {
      const reason = sellDuplicate(world, data, cmd.id);
      if (reason !== null) return reject(reason);
      world.revision += 1;
      return OK;
    }
    case 'adminEvent': {
      if (world.admin === undefined) return reject('adminDisabled');
      return forceEvents(world, data, cmd.now) ? OK : reject('empty');
    }
    case 'adminMerchant': {
      if (world.admin === undefined) return reject('adminDisabled');
      const reason = nextPassage(world, data, cmd.now);
      return reason === null ? OK : reject(reason);
    }
    case 'adminUnlockAll': {
      if (world.admin === undefined) return reject('adminDisabled');
      completeAllResearch(world, data);
      world.admin.tools = true;
      completeAllProjects(world, data);
      for (const r of data.reperes ?? []) (world.reperes ??= {})[r.id] = 1;
      // Les projets d'abord : l'autre rive se défriche avec le reste.
      clearWholeIsland(world, data);
      exploreAllIslets(world, data);
      addAllFinds(world, data);
      syncIsland(world, data);
      world.revision += 1;
      return OK;
    }
    case 'adminSetUnlimitedPower': {
      if (world.admin === undefined) return reject('adminDisabled');
      world.admin.unlimitedPower = cmd.enabled === true;
      world.revision += 1;
      return OK;
    }
    case 'gemClock':
      gemClock(world, data, cmd.now, cmd.fuseau, cmd.site);
      return OK;
    case 'buyDrill':
      return result(buyDrill(world, data, cmd.slot, cmd.now, cmd.site));
    case 'upgradeDrill':
      return result(upgradeDrill(world, data, cmd.slot, cmd.now, cmd.site));
    case 'harvestGems':
      return result(harvestGems(world, data, cmd.now, cmd.fuseau, cmd.site));
    case 'sellGems':
      return result(sellGems(world, data, cmd.gemme, cmd.qte, cmd.site));
    case 'adminGems':
      if (world.admin === undefined) return reject('adminDisabled');
      return result(adminGems(world, data, cmd.now, cmd.action, cmd.fuseau, cmd.site));
    case 'loadConsumable':
      return result(loadConsumable(world, data, cmd.slot, cmd.consommable, cmd.now, cmd.site));
    case 'deliverGemOrder':
      return result(deliverGemOrder(world, data, cmd.now, cmd.site));
    case 'grantCharacter':
      if (world.admin === undefined) return reject('adminDisabled');
      return result(grantCharacter(world, data, cmd.id));
    case 'equipCharacter':
      return result(equipCharacter(world, data, cmd.id, cmd.slot));
    case 'unequipCharacter':
      return result(unequipCharacter(world, data, cmd.slot));
    case 'rerollCharacter':
      return result(rerollCharacter(world, data, cmd.id, cmd.verrou));
    default: {
      const unreachable: never = cmd;
      return unreachable;
    }
  }
}
