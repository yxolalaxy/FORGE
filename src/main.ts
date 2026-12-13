/**
 * Racine de composition : branche les domaines, aucune logique de jeu ni de dessin.
 * Sauvegarde (F1.5) : chargée au démarrage, écrite périodiquement et à la sortie.
 */
import eras from '../data/eras.json';
import items from '../data/items.json';
import discovery from '../data/discovery.json';
import resources from '../data/resources.json';
import machines from '../data/machines.json';
import recipes from '../data/recipes.json';
import machineBalance from '../data/balance/machines.json';
import worldgen from '../data/balance/worldgen.json';
import beltBalance from '../data/balance/belts.json';
import research from '../data/research.json';
import researchBalance from '../data/balance/research.json';
import marketBalance from '../data/balance/market.json';
import energyBalance from '../data/balance/energy.json';
import economy from '../data/balance/economy.json';
import orders from '../data/balance/orders.json';
import news from '../data/balance/news.json';
import pieces from '../data/pieces.json';
import island from '../data/ile.json';
import spriteLooks from '../data/sprites.json';
import { BELT_PLAIN, BELT_SPLITTER, TILE_SIZE, DEFAULT_WORLD_SEED, NEW_GAME_GRID_SIZE, machineCovers, TICK_MS, TILE_BELT, TILE_MACHINE } from './core/types';
import type { Command, CommandResult, Direction } from './core/types';
import { worldToScreen } from './input/camera';
import { initInput, ISO_PROJECTION } from './input/index';
import { initRenderer } from './render/index';
import {
  addMissingResources,
  BENCH_BELT_PREWARM_TICKS,
  benchBeltCommands,
  benchExtractorCommands,
  benchPlaceCommands,
  buildGameData,
  canUndo,
  captureBlueprint,
  createPowerQuery,
  machinePrice,
  isBarrenExtractor,
  createSimRunner,
  createTerrain,
  createWorld,
  createIslandQuery,
} from './sim/index';
import { ADMIN_SAVE_KEY, createAutosave, encodeSave, loadGame, SAVE_KEY } from './save/index';
import { openIndexedDbStore } from './save/storage';
import { initAdminPanel } from './ui/admin';
import { initDebugOverlay } from './ui/debug';
import { initDiscovery } from './ui/discovery';
import { initFeedback } from './ui/feedback';
import { initFlowPanel } from './ui/flow';
import { initMachinePanel } from './ui/machinePanel';
import { initEnergyIndicator } from './ui/energy';
import { initEnergyView } from './ui/energyView';
import { initMarket } from './ui/market';
import { initNewGame } from './ui/newGame';
import { initOrders } from './ui/orders';
import { initParcelPanel } from './ui/parcelPanel';
import { initPieces } from './ui/pieces';
import { initUndoButton } from './ui/undo';
import { initResearchPanel, lockedMachines } from './ui/research';
import { initToolbar } from './ui/toolbar';

/** Période de la sauvegarde automatique (ms). */
const AUTOSAVE_INTERVAL_MS = 10_000;

/** Journal des commandes refusées (dev uniquement). */
function logRefusal(cmd: Command, result: CommandResult, tick: number): void {
  if (!result.ok) {
    console.debug(`FORGE : commande refusée au tick ${tick} (${result.reason})`, cmd);
  }
}

/** Images des boutons de la barre d'outils. */
function toolIcons(looks: typeof spriteLooks): Record<string, string> {
  const url = (file: string): string => `${import.meta.env.BASE_URL}assets/${file}.png`;
  const icons: Record<string, string> = {
    block: url('machines/crates'),
    belt: url('belts/belt_straight_W_f0'),
    demolish: url('nature/rocks_small'),
  };
  for (const [id, [idle]] of Object.entries(looks.machines)) icons[id] = url(`machines/${idle}`);
  return icons;
}

/** Paramètre d'URL entier ≥ `min`, sinon `fallback`. */
function readIntParam(params: URLSearchParams, name: string, min: number, fallback: number): number {
  const raw = params.get(name);
  if (raw === null || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min ? n : fallback;
}

async function main(): Promise<void> {
  const host = document.getElementById('app');
  if (!host) {
    throw new Error('FORGE : élément #app introuvable dans index.html');
  }
  const params = new URLSearchParams(location.search);

  const data = buildGameData({ eras, items, discovery, resources, machines, recipes, machineBalance, worldgen, beltBalance, research, researchBalance, marketBalance, energyBalance, economy, orders, news, pieces, island });
  const seed = readIntParam(params, 'seed', 0, DEFAULT_WORLD_SEED);
  const bench = readIntParam(params, 'bench', 1, 0);
  const benchx = readIntParam(params, 'benchx', 1, 0);
  const benchb = readIntParam(params, 'benchb', 1, 0);
  const benching = bench > 0 || benchx > 0 || benchb > 0;

  // `?admin` : partie à part, la vraie sauvegarde n'est ni lue ni écrite.
  const admin = params.has('admin');
  const saveKey = admin ? ADMIN_SAVE_KEY : SAVE_KEY;

  // Les bancs d'essai ne lisent ni n'écrivent la sauvegarde. `?seed=` ne vaut que pour une partie neuve.
  const store = benching ? null : openIndexedDbStore();
  const loaded = store ? await loadGame(store, saveKey) : null;
  const saved = loaded?.status === 'loaded' ? loaded.save : null;
  // Les bancs d'essai gardent toute la carte constructible : pas d'île.
  const world = saved ? saved.world : createWorld(data, { seed, size: NEW_GAME_GRID_SIZE, natural: true, admin, island: !benching, ...(benching ? { gold: Number.MAX_SAFE_INTEGER } : {}) });
  if (saved) addMissingResources(world, data);
  const terrain = createTerrain(world, data);
  const parcels = createIslandQuery(world, data);
  const islandSide = parcels ? parcels.layout.taille * parcels.layout.tailleParcelle : 0;

  const power = createPowerQuery(world, data);
  const renderer = await initRenderer(host, world, data, terrain, spriteLooks, power, parcels);
  const feedback = initFeedback(host);
  const runner = createSimRunner(world, data, (cmd, result, tick) => {
    if (result.ok) {
      if (cmd.type !== 'placeMachine') return;
      const placed = world.machines[world.machines.length - 1];
      if (placed && isBarrenExtractor(world, data, placed)) feedback.showMessage('Pas de gisement ici : cet extracteur ne produira rien.');
      return;
    }
    feedback.showRefusal(result.reason);
    if (import.meta.env.DEV) logRefusal(cmd, result, tick);
  }, (piece, m) => {
    const half = (m.size ?? 1) / 2;
    const center = { x: (m.x + half) * TILE_SIZE, y: (m.y + half) * TILE_SIZE };
    const view = { width: window.innerWidth, height: window.innerHeight };
    pieceCounter.fly(piece, worldToScreen(input.getCamera(), view, center, ISO_PROJECTION));
  });
  const machinePanel = initMachinePanel(host, world, data, (cmd) => runner.enqueue(cmd), (m) => isBarrenExtractor(world, data, m));
  const parcelPanel = initParcelPanel(host, world, data, parcels, (cmd) => runner.enqueue(cmd));
  const input = initInput(
    renderer.canvas,
    world,
    (camera) => renderer.setCamera(camera),
    (cmd) => runner.enqueue(cmd),
    (preview) => renderer.setBeltPreview(preview),
    saved?.camera,
    {
      projection: ISO_PROJECTION,
      natureAt: terrain.natureAt,
      ...(parcels
        ? { buildable: parcels.buildable, bounds: { x: parcels.originX, y: parcels.originY, width: islandSide, height: islandSide } }
        : {}),
      keepsDirection: (tile) => isStorage(tile.x, tile.y),
      onArea: (from, to) => {
        const plan = captureBlueprint(world, from, to);
        if (plan === null) {
          feedback.showMessage('Rien à copier dans cette zone.');
          return;
        }
        toolbar.startPaste(plan);
        feedback.showMessage('Zone copiée : tape la case du coin haut pour la poser.');
      },
      onTap: (tile, tool) => {
        if (energyView.isOpen()) {
          energyView.inspect(tile);
          return;
        }
        const i = tile.y * world.grid.width + tile.x;
        const kind = world.tiles[i];
        // Hors mode construction : fiche de la machine. En construction, le
        // tap a tourné la construction : l'outil reprend son nouveau sens.
        if (kind === TILE_MACHINE && (tool.kind === 'none' || (tool.kind !== 'demolish' && isStorage(tile.x, tile.y)))) machinePanel.open(tile.x, tile.y);
        else machinePanel.close();
        // Parcelle repérée : sa fiche, hors mode construction seulement.
        if (tool.kind === 'none') parcelPanel.open(tile.x, tile.y);
        else parcelPanel.close();
        // Ruine défrichée : un tap sur une case libre de sa parcelle la fouille.
        const ruin = tool.kind === 'none' && !kind ? parcels?.ruinAt(tile.x, tile.y) : null;
        if (ruin) {
          runner.enqueue({ type: 'searchRuin', ...tile });
          const gains = Object.entries(ruin.pieces).map(([id, n]) => `+${n} ${data.pieces?.find((p) => p.id === id)?.icone ?? id}`);
          const research = data.research.find((r) => r.id === ruin.fragmentPlan.recherche)?.name;
          feedback.showMessage(`Ruine fouillée : ${gains.join(' ')}\nFragment de plan : ${research} −${ruin.fragmentPlan.reduction} %`);
        }
        if (tool.kind === 'machine' || tool.kind === 'belt' || tool.kind === 'splitter' || tool.kind === 'block') {
          // Seulement si le tap a bien tourné quelque chose : un splitter posé
          // sur un tapis simple ou une machine sans sens ne tournent pas.
          const machine = kind === TILE_MACHINE ? world.machines.find((m) => machineCovers(m, tile.x, tile.y)) : undefined;
          const def = data.machines.find((d) => d.id === machine?.machine);
          const beltKind = world.beltKinds?.[i] ?? BELT_PLAIN;
          const turnedBelt = kind === TILE_BELT && (beltKind === BELT_SPLITTER || (beltKind === BELT_PLAIN && tool.kind !== 'splitter'));
          const dir = def?.kind === 'extractor' || def?.kind === 'crafter' ? machine?.dir : turnedBelt ? world.beltDirs[i] : undefined;
          if (dir !== undefined) toolbar.setDirection(((dir + 1) % 4) as Direction);
        }
      },
    },
  );
  function isStorage(x: number, y: number): boolean {
    const machine = world.machines.find((m) => machineCovers(m, x, y));
    return data.machines.find((d) => d.id === machine?.machine)?.kind === 'storage';
  }
  const toolbar = initToolbar(
    host,
    data,
    (tool) => input.setTool(tool),
    () => feedback.showRefusal('locked'),
    toolIcons(spriteLooks),
  );
  input.setTool(toolbar.getTool());
  const researchPanel = initResearchPanel(
    host,
    world,
    data,
    (done) => toolbar.setLocked(lockedMachines(data, done)),
    (cmd) => runner.enqueue(cmd),
  );
  const market = initMarket(host, world, data, (text) => feedback.showMessage(text));
  const energy = initEnergyIndicator(market.hud, world, data);
  const pieceCounter = initPieces(market.hud, world, data);
  const customers = initOrders(host, market.hud, world, data, (cmd) => runner.enqueue(cmd), (text) => feedback.showMessage(text));
  const undoButton = initUndoButton(market.hud, () => canUndo(world), () => runner.enqueue({ type: 'undo' }));
  const discoveryCards = initDiscovery(host, world, data);
  const flow = initFlowPanel(host, market.hud, world, data, (item) => discoveryCards.show(item));
  const energyView = initEnergyView(host, market.hud, world, data, power, (mode) => {
    machinePanel.close();
    parcelPanel.close();
    toolbar.setVisible(mode === null);
    renderer.setEnergyView(mode);
    input.setTool(mode === null ? toolbar.getTool() : { kind: mode });
  });
  const adminPanel = admin
    ? initAdminPanel(host, world, (cmd) => runner.enqueue(cmd), (speed) => runner.setSpeed(speed))
    : null;

  // Partie d'avant l'or payant : capital de départ, une seule fois.
  if (saved && !world.grantedStartingGold) {
    runner.enqueue({ type: 'claimStartingGold' });
    feedback.showMessage(`Les machines se paient désormais : +${data.balance.economy.startingGold} or de capital.`);
  }

  if (bench > 0) {
    for (const cmd of benchPlaceCommands(world.grid, bench)) runner.enqueue(cmd);
  }
  if (benchx > 0) {
    for (const cmd of benchExtractorCommands(world, data, benchx)) runner.enqueue(cmd);
  }
  if (benchb > 0) {
    for (const cmd of benchBeltCommands(world, data, benchb)) runner.enqueue(cmd);
    // Préchauffage par ticks : le 1er applique les commandes, les suivants remplissent les boucles.
    for (let i = 0; i < BENCH_BELT_PREWARM_TICKS + 1; i++) runner.advance(TICK_MS);
  }
  if (benching || params.get('debug') === '1') {
    initDebugOverlay(host, world);
  }

  if (loaded?.status === 'corrupt') {
    feedback.showMessage('Sauvegarde illisible : nouvelle partie. L’ancienne est conservée.');
  } else if (loaded?.status === 'unavailable') {
    feedback.showMessage('Sauvegarde indisponible : cette partie ne sera pas enregistrée.');
  }
  if (store && loaded && loaded.status !== 'unavailable') {
    const autosave = createAutosave(
      store,
      () => encodeSave(world, input.getCamera()),
      () => feedback.showMessage('Échec de la sauvegarde.'),
      saveKey,
    );
    // Onglet caché : on ne réécrit pas périodiquement (un autre onglet peut être plus récent).
    setInterval(() => {
      if (!document.hidden) void autosave.save();
    }, AUTOSAVE_INTERVAL_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void autosave.save();
    });
    window.addEventListener('pagehide', () => void autosave.save());
    initNewGame(host, () => {
      void autosave.discard().then(
        () => location.reload(),
        () => feedback.showMessage('Impossible d’effacer la sauvegarde.'),
      );
    });
  }

  // Prix de la barre d'outils : recalculés seulement quand l'or ou le monde change.
  let pricedGold = -1;
  let pricedRevision = -1;
  const updatePrices = (): void => {
    if (world.gold === pricedGold && world.revision === pricedRevision) return;
    pricedGold = world.gold;
    pricedRevision = world.revision;
    toolbar.setPrices(Object.fromEntries(data.machines.map((d) => [d.id, machinePrice(world, data, d.id)])), world.gold);
  };

  let last = performance.now();
  const frame = (now: number): void => {
    runner.advance(Math.max(0, now - last));
    last = now;
    renderer.setAlpha(runner.alpha());
    researchPanel.update();
    market.update();
    energy.update();
    pieceCounter.update();
    energyView.update();
    machinePanel.update();
    parcelPanel.update();
    discoveryCards.update();
    flow.update();
    customers.update();
    undoButton.update();
    updatePrices();
    adminPanel?.update();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

main().catch((err: unknown) => {
  console.error(err);
});
