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
import islandBalance from '../data/balance/ile.json';
import carte from '../data/carte.json';
import type { PlacedWreck, Vec2 } from './core/types';
import epaves from '../data/epaves.json';
import reperes from '../data/reperes.json';
import quetes from '../data/quetes.json';
import trouvailles from '../data/trouvailles.json';
import trouvaillesBalance from '../data/balance/trouvailles.json';
import projets from '../data/projets.json';
import tutoriel from '../data/tutoriel.json';
import passages from '../data/passages.json';
import convois from '../data/convois.json';
import marchand from '../data/marchand.json';
import tresors from '../data/tresors.json';
import evenements from '../data/evenements.json';
import gemmes from '../data/gemmes.json';
import gemmesBalance from '../data/balance/gemmes.json';
import peche from '../data/peche.json';
import pecheBalance from '../data/balance/peche.json';
import personnages from '../data/personnages.json';
import equipageBalance from '../data/balance/equipage.json';
import boites from '../data/boites.json';
import boitesBalance from '../data/balance/boites.json';
import spriteLooks from '../data/sprites.json';
import { skinEmojis } from './assets/emojiSkin';
import { packIcon } from './assets/packImages';
import { toolIconFiles } from './assets/toolIcons';
import { BELT_PLAIN, BELT_SPLITTER, TILE_SIZE, DEFAULT_WORLD_SEED, NEW_GAME_GRID_SIZE, machineCovers, TICK_MS, TILE_BELT, TILE_MACHINE, hasFunction } from './core/types';
import type { Command, CommandResult, Direction } from './core/types';
import { worldToScreen } from './input/camera';
import { initInput, ISO_PROJECTION } from './input/index';
import { initRenderer } from './render/index';
import { createTitleBackdrop } from './render/title';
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
  createIslandQuery, missingTools,
  carryOver,
  withTutorial,
  canTalk,
  cacheAt,
  eventSpotAt,
  eventBanner,
  canOpenCache,
  canTell,
  fragmentsText,
  trackerText,
  bridgeOfProject,
  bridgeStatus,
  mineOpen,
  mineView,
  boxView,
  crewView,
} from './sim/index';
import { ADMIN_SAVE_KEY, createAutosave, encodeSave, fromSaveCode, loadGame, SAVE_KEY, toSaveCode, type Autosave } from './save/index';
import { openIndexedDbStore } from './save/storage';
import { initAdminPanel } from './ui/admin';
import { initDebugOverlay } from './ui/debug';
import { initDiscovery } from './ui/discovery';
import { initFeedback } from './ui/feedback';
import { initFlowPanel } from './ui/flow';
import { initMachinePanel } from './ui/machinePanel';
import { initSplitterPanel } from './ui/splitterPanel';
import { initEnergyIndicator } from './ui/energy';
import { initEnergyView } from './ui/energyView';
import { initMarket } from './ui/market';
import { initNewGame } from './ui/newGame';
import { initRecentre } from './ui/recentre';
import { initStartMenu } from './ui/startMenu';
import { initMerchantPanel } from './ui/marchand';
import { initMineScreen, localFuseau } from './ui/mine';
import { initOrders } from './ui/orders';
import { initTrouvailles } from './ui/trouvaille';
import { initRepereBubble } from './ui/repere';
import { initMaison } from './ui/maison';
import { configureArtwork } from './ui/artwork';
import { initEquipage } from './ui/equipage';
import { initBoites } from './ui/boites';
import { initBoxPopups } from './ui/boxPopups';
import { buildSpins } from './render/rouletteMath';
import { initQuests } from './ui/quetes';
import { CONVOY_SHEET, initProjectPanel } from './ui/projet';
import { initStandPanel } from './ui/stand';
import { initParcelPanel } from './ui/parcelPanel';
import { initPieces } from './ui/pieces';
import { initUndoButton } from './ui/undo';
import { initEventBanner } from './ui/evenements';
import { initTutorial } from './ui/tutorial';
import { initResearchPanel, lockedMachines } from './ui/research';
import { initToolbar } from './ui/toolbar';

/** Sauvegarde de l'îlot du naufrage (`?ilot`), séparée de la vraie partie. */
const TUTORIAL_SAVE_KEY = 'partie-ilot';

/** Période de la sauvegarde automatique (ms). */
const AUTOSAVE_INTERVAL_MS = 10_000;

/** Posé avant un rechargement voulu : on reprend sans repasser par le menu. */
const SKIP_MENU_KEY = 'forge.sansMenu';

/** Journal des commandes refusées (dev uniquement). */
function logRefusal(cmd: Command, result: CommandResult, tick: number): void {
  if (!result.ok) {
    console.debug(`FORGE : commande refusée au tick ${tick} (${result.reason})`, cmd);
  }
}

/** Images des boutons de la barre d'outils. */
function toolIcons(looks: typeof spriteLooks): Record<string, string> {
  const files = Object.entries(toolIconFiles(looks.machines));
  return Object.fromEntries(files.map(([key, file]) => [key, `${import.meta.env.BASE_URL}assets/${file}.png`]));
}

/** Paramètre d'URL entier ≥ `min`, sinon `fallback`. */
function readIntParam(params: URLSearchParams, name: string, min: number, fallback: number): number {
  const raw = params.get(name);
  if (raw === null || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min ? n : fallback;
}

/** Sauvegarde d'avant l'archipel : mise de côté, jamais effacée. */
const OUTDATED_MESSAGE = 'La carte a changé : ton ancienne partie ne peut pas être reprise. Elle est conservée de côté ; lance une nouvelle partie.';

async function main(): Promise<void> {
  const host = document.getElementById('app');
  if (!host) {
    throw new Error('FORGE : élément #app introuvable dans index.html');
  }
  const params = new URLSearchParams(location.search);
  const png = (key: string): string => `${import.meta.env.BASE_URL}assets/forge_assets/png/${key}.png`;
  configureArtwork({
    crew: Object.fromEntries(Object.entries(spriteLooks.crew).map(([id, key]) => [id, png(key)])),
    ui: Object.fromEntries(Object.entries(spriteLooks.ui).map(([name, key]) => [name, png(key)])),
    frames: Object.fromEntries(Object.entries(spriteLooks.frames).map(([name, key]) => [name, png(key)])),
    boxes: Object.fromEntries(Object.entries(spriteLooks.boxes).map(([id, files]) => [id, { closed: png(files[0] ?? ''), open: png(files[1] ?? files[0] ?? '') }])),
  });

  const files = { eras, items, discovery, resources, machines, recipes, machineBalance, worldgen, beltBalance, research, researchBalance, marketBalance, energyBalance, economy, orders, news, pieces, island, islandBalance, epaves, reperes, trouvailles, trouvaillesBalance, quetes };
  // Archipel : généré de data/ile.json (terrains de data/carte.json).
  const mainData = buildGameData({ ...files, carte, projets, passages, convois, marchand, tresors, evenements, gemmes, gemmesBalance, peche, pecheBalance, personnages, equipageBalance, boites, boitesBalance });
  // Îlot du naufrage (E6) : sa carte, ni projets, ni passages, ni convois, ni marchand.
  const isletResponse = await fetch(`${import.meta.env.BASE_URL}maps/ilot.tmj`);
  if (!isletResponse.ok) throw new Error(`FORGE : carte de l'îlot introuvable (${isletResponse.status})`);
  const isletMap = { tmj: (await isletResponse.json()) as unknown, def: { ...carte, depart: tutoriel.carte.depart, rive2: '' }, silhouettes: tutoriel.carte.silhouettes };
  const { quetes: _quetes, ...isletFiles } = files;
  const tutorialData = withTutorial(buildGameData({ ...isletFiles, map: isletMap }), tutoriel);
  const seed = readIntParam(params, 'seed', 0, DEFAULT_WORLD_SEED);
  const bench = readIntParam(params, 'bench', 1, 0);
  const benchx = readIntParam(params, 'benchx', 1, 0);
  const benchb = readIntParam(params, 'benchb', 1, 0);
  const benching = bench > 0 || benchx > 0 || benchb > 0;

  // `?admin` : partie à part, la vraie sauvegarde n'est ni lue ni écrite.
  const admin = params.has('admin');
  // `?ilot` : essai du tutoriel dans une sauvegarde à part, la vraie partie n'est pas touchée.
  const saveKey = admin ? ADMIN_SAVE_KEY : params.has('ilot') ? TUTORIAL_SAVE_KEY : SAVE_KEY;

  // Les bancs d'essai ne lisent ni n'écrivent la sauvegarde. `?seed=` ne vaut que pour une partie neuve.
  const store = benching ? null : openIndexedDbStore();
  const loaded = store ? await loadGame(store, saveKey) : null;
  const saved = loaded?.status === 'loaded' ? loaded.save : null;
  // Partie neuve : l'îlot du naufrage (sauf admin, bancs d'essai et `?sansTuto`) ; une sauvegarde garde son monde.
  const inTutorial = saved ? saved.world.tutoriel !== undefined : !benching && !admin && !params.has('sansTuto');
  const data = inTutorial ? tutorialData : mainData;
  // Les bancs d'essai gardent toute la carte constructible : pas d'île.
  const world = saved ? saved.world : createWorld(data, { seed, size: NEW_GAME_GRID_SIZE, natural: true, admin, island: !benching, ...(benching ? { gold: Number.MAX_SAFE_INTEGER } : {}) });
  if (saved) addMissingResources(world, data);
  const terrain = createTerrain(world, data);
  const parcels = createIslandQuery(world, data);

  skinEmojis(document.body);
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
    const tools =
      result.reason === 'missingTool' && (cmd.type === 'clearParcel' || cmd.type === 'removeTile')
        ? missingTools(world, data, cmd.x, cmd.y, cmd.type === 'clearParcel').map((id) => data.items.find((i) => i.id === id)?.name ?? id)
        : [];
    feedback.showRefusal(result.reason, tools);
    if (import.meta.env.DEV) logRefusal(cmd, result, tick);
  }, (piece, m) => {
    const half = (m.size ?? 1) / 2;
    const center = { x: (m.x + half) * TILE_SIZE, y: (m.y + half) * TILE_SIZE };
    const view = { width: window.innerWidth, height: window.innerHeight };
    pieceCounter.fly(piece, worldToScreen(input.getCamera(), view, center, ISO_PROJECTION));
  });
  const splitterPanel = initSplitterPanel(host, world, data, (cmd) => runner.enqueue(cmd));
  const machinePanel = initMachinePanel(host, world, data, (cmd) => runner.enqueue(cmd), (m) => isBarrenExtractor(world, data, m), (text) => feedback.showMessage(text));
  /** Épave tapée, en attente de la commande : disparue = démontée. */
  let dismantling: { wreck: PlacedWreck; from: Vec2 } | null = null;
  const celebrateWreck = (): void => {
    if (dismantling === null) return;
    const { wreck, from } = dismantling;
    if (parcels?.wreckAt(wreck.x, wreck.y)) return;
    dismantling = null;
    const { butin, icone, nom } = wreck.def;
    const gains: string[] = [];
    const icons: HTMLElement[] = [];
    for (const [id, n] of Object.entries(butin.pieces)) {
      const symbol = data.pieces?.find((p) => p.id === id)?.icone ?? id;
      gains.push(`+${n} ${symbol}`);
      icons.push(packIcon('pieces', id, symbol, '28px'));
    }
    pieceCounter.burst(packIcon('wrecks', wreck.def.id, icone, '128px'), from);
    icons.forEach((symbol, i) => pieceCounter.flyIcon(symbol, from, i * 120));
    feedback.showMessage(`${nom} : ${gains.join(' · ')}`);
  };
  const parcelPanel = initParcelPanel(host, world, data, parcels, (cmd) => runner.enqueue(cmd));
  /** Trouvaille à exposer : le prochain tap pose son socle. */
  let placing: string | null = null;
  const house = initMaison(host, world, data, (cmd) => runner.enqueue(cmd), (id) => {
    house.close();
    placing = id;
    machinePanel.close();
    parcelPanel.close();
    toolbar.setVisible(false);
    input.setTool({ kind: 'none' });
    feedback.showMessage('Tape une case libre pour poser le socle.');
  });
  const projectPanel = initProjectPanel(host, world, data, (cmd) => runner.enqueue(cmd), (projet) => {
    const bridge = bridgeOfProject(data, projet);
    return bridge === undefined ? null : bridgeStatus(world, data, bridge);
  });
  const standPanel = initStandPanel(host, world, data, (cmd) => runner.enqueue(cmd));
  const merchantPanel = initMerchantPanel(host, world, data, (cmd) => runner.enqueue(cmd));
  // Mine de gemmes : monde à part sous la grotte (rendu et outils admin suivent l'écran).
  const fuseau = localFuseau();
  const mineScreen = initMineScreen(host, () => mineView(world, data, Date.now(), fuseau), (cmd) => runner.enqueue(cmd), (inMine) => {
    renderer.setSiteView(inMine ? 'mine' : null);
    adminPanel?.setMine(inMine);
  });
  // Port de pêche du mini port : même moteur que la mine, ses propres données.
  const portScreen = data.peche
    ? initMineScreen(host, () => mineView(world, data, Date.now(), fuseau, 'port'), (cmd) => runner.enqueue(cmd), (inPort) => {
        renderer.setSiteView(inPort ? 'port' : null);
        adminPanel?.setPort(inPort);
      }, { site: 'port', textes: data.peche.textes })
    : null;
  // Équipage : écran de la taverne des matelots (île 1).
  const crewScreen = initEquipage(host, () => crewView(world, data), data, (cmd) => runner.enqueue(cmd), () => world.revision);
  /** La maison : encaisse les visiteurs s'il y a de quoi, sinon ouvre la collection. */
  const openHouse = (): void => {
    const gold = world.visiteurs?.or ?? 0;
    if (gold < (data.trouvaillesBalance?.seuilCollecte ?? Infinity)) {
      house.open();
      return;
    }
    runner.enqueue({ type: 'collectVisitors' });
    feedback.showMessage(`Visiteurs : +${gold} or`);
    const from = homePoint();
    for (let i = 0; i < 5; i += 1) pieceCounter.flyIcon('🪙', from, i * 100, market.box);
  };
  const repereActions: Record<string, (def: { action?: { projet?: string } }) => void> = {
    ouvrirMaison: openHouse,
    ouvrirProjet: (def) => projectPanel.open(def.action?.projet ?? ''),
    ouvrirConvoi: () => projectPanel.open(CONVOY_SHEET),
    ouvrirMine: () => {
      runner.enqueue({ type: 'gemClock', now: Date.now(), fuseau });
      mineScreen.open();
    },
    ouvrirPort: () => {
      runner.enqueue({ type: 'gemClock', now: Date.now(), fuseau, site: 'port' });
      portScreen?.open();
    },
    ouvrirEquipage: () => crewScreen.open(),
    ouvrirMarchand: () => {
      runner.enqueue({ type: 'merchantClock', now: Date.now() });
      merchantPanel.open();
    },
  };
  const repereBubble = initRepereBubble(host, repereActions, data);
  const input = initInput(
    renderer.canvas,
    world,
    (camera) => renderer.setCamera(camera),
    (cmd) => runner.enqueue(cmd),
    (preview) => renderer.setBeltPreview(preview),
    // Grande île, partie neuve : la vue s'ouvre sur le point de départ.
    saved?.camera ?? (parcels && data.map ? { x: (data.map.depart.x + 0.5) * TILE_SIZE, y: (data.map.depart.y + 0.5) * TILE_SIZE, zoom: 1 } : undefined),
    {
      projection: ISO_PROJECTION,
      natureAt: terrain.natureAt,
      ...(parcels
        ? { buildable: parcels.buildable, bounds: { x: parcels.originX, y: parcels.originY, width: parcels.layout.zones.largeur, height: parcels.layout.zones.hauteur } }
        : {}),
      keepsDirection: (tile) => isStorage(tile.x, tile.y),
      repereAt: (x, y) => Boolean(parcels?.repereAt(x, y)) || cacheAt(world, x, y) !== null || eventSpotAt(world, data, x, y) !== null,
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
        standPanel.close();
        projectPanel.close();
        merchantPanel.close();
        if (placing !== null) {
          runner.enqueue({ type: 'placeStand', id: placing, ...tile });
          placing = null;
          toolbar.setVisible(true);
          input.setTool(toolbar.getTool());
          return;
        }
        if (energyView.isOpen()) {
          energyView.inspect(tile);
          return;
        }
        const i = tile.y * world.grid.width + tile.x;
        const kind = world.tiles[i];
        if (tool.kind === 'none') standPanel.open(tile.x, tile.y);
        // Hors mode construction : fiche de la machine. En construction, le
        // tap a tourné la construction : l'outil reprend son nouveau sens.
        if (kind === TILE_MACHINE && (tool.kind === 'none' || (tool.kind !== 'demolish' && isStorage(tile.x, tile.y)))) machinePanel.open(tile.x, tile.y);
        else machinePanel.close();
        if (tool.kind === 'none' && kind === TILE_BELT && world.beltKinds?.[i] === BELT_SPLITTER) splitterPanel.open(tile.x, tile.y);
        else splitterPanel.close();
        // Parcelle repérée : sa fiche, hors mode construction seulement.
        if (tool.kind === 'none') parcelPanel.open(tile.x, tile.y);
        else parcelPanel.close();
        const repere = parcels?.repereAt(tile.x, tile.y);
        // Déjà visité : un tap lance son action sans repasser par la bulle, sauf
        // une maison qui débloque (archipel) : sa fiche revient, son bouton ouvre le panneau lié.
        // Un PNJ de quête qui a quelque chose à dire : son dialogue prime (file de la simulation).
        const talks = repere !== undefined && repere !== null && (canTalk(world, data, repere.def.id) || canTell(world, data, repere.def.id));
        if (canOpenCache(world, data, tile.x, tile.y)) feedback.showMessage('Cache ouverte : pièces rares et trouvaille !');
        else if (eventSpotAt(world, data, tile.x, tile.y) !== null) feedback.showMessage('Épave fouillée : butin ramassé !');
        const action = repere && !talks && world.reperes?.[repere.def.id] && repere.def.debloque === undefined ? repereActions[repere.def.action?.type ?? ''] : undefined;
        if (repere && !action && !talks) repereBubble.open(repere.def);
        else repereBubble.close();
        action?.(repere!.def);
        const wreck = parcels?.wreckAt(tile.x, tile.y);
        if (wreck) {
          const center = { x: (tile.x + 0.5) * TILE_SIZE, y: (tile.y + 0.5) * TILE_SIZE };
          const view = { width: window.innerWidth, height: window.innerHeight };
          dismantling = { wreck, from: worldToScreen(input.getCamera(), view, center, ISO_PROJECTION) };
        }
        // Ruine défrichée : un tap sur une case libre de sa parcelle la fouille.
        const ruin = tool.kind === 'none' && !kind && !repere ? parcels?.ruinAt(tile.x, tile.y) : null;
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
    (done) => toolbar.setLocked(lockedMachines(data, done, world)),
    (cmd) => runner.enqueue(cmd),
  );
  const market = initMarket(host, world, data, (text) => feedback.showMessage(text));
  const energy = initEnergyIndicator(market.hud, world, data);
  const pieceCounter = initPieces(market.hud, world, data);
  // Sur l'îlot, les commandes clients se découvrent sur la Côte.
  const customers = inTutorial ? null : initOrders(host, market.hud, world, data, (cmd) => runner.enqueue(cmd), (text) => feedback.showMessage(text));
  const eventsBanner = initEventBanner(market.hud, () => eventBanner(world, data, Date.now()));
  const boxScreen = data.boites === undefined ? null : initBoites(host, market.hud, () => boxView(world, data), data, (cmd) => runner.enqueue(cmd), () => world.revision, Date.now, (palier, drops, done) => renderer.playRoulette(buildSpins(drops, palier, data), done));
  const boxPopups = boxScreen === null ? null : initBoxPopups(host, () => boxView(world, data), () => boxScreen.open());
  const undoButton = initUndoButton(market.hud, () => canUndo(world), () => runner.enqueue({ type: 'undo' }));
  const discoveryCards = initDiscovery(host, world, data);
  const flow = initFlowPanel(host, market.hud, world, data, (item) => discoveryCards.show(item));
  /** La maison : son bloc sur la parcelle de départ (pixels monde), ou null sans île. */
  function homeWorld(): Vec2 | null {
    return parcels && data.map ? { x: (data.map.depart.x + 0.5) * TILE_SIZE, y: (data.map.depart.y + 0.5) * TILE_SIZE } : null;
  }
  function homePoint(): Vec2 {
    return worldToScreen(input.getCamera(), { width: window.innerWidth, height: window.innerHeight }, homeWorld() ?? { x: 0, y: 0 }, ISO_PROJECTION);
  }
  const finds = initTrouvailles(host, world, data, homePoint);
  const energyView = initEnergyView(host, market.hud, world, data, power, (mode) => {
    machinePanel.close();
    parcelPanel.close();
    toolbar.setVisible(mode === null);
    renderer.setEnergyView(mode);
    input.setTool(mode === null ? toolbar.getTool() : { kind: mode });
  });
  const adminPanel = admin
    ? initAdminPanel(host, world, (cmd) => runner.enqueue(cmd), (speed) => runner.setSpeed(speed), data)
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

  if (loaded?.status === 'outdated') {
    feedback.showMessage(OUTDATED_MESSAGE);
  } else if (loaded?.status === 'corrupt') {
    feedback.showMessage('Ancienne sauvegarde non reprise : nouvelle partie. Elle est conservée.');
  } else if (loaded?.status === 'unavailable') {
    feedback.showMessage('Sauvegarde indisponible : cette partie ne sera pas enregistrée.');
  }
  let autosave: Autosave | null = null;
  const restart = (): void => {
    sessionStorage.setItem(SKIP_MENU_KEY, '1');
    location.reload();
  };
  const newGame = (): void => {
    void autosave?.discard().then(restart, () => feedback.showMessage('Impossible d’effacer la sauvegarde.'));
  };
  const skipMenu = sessionStorage.getItem(SKIP_MENU_KEY) !== null;
  sessionStorage.removeItem(SKIP_MENU_KEY);
  // Tant que le menu est ouvert : jeu en pause, rien n'est écrit.
  const menu = benching || skipMenu
    ? null
    : initStartMenu(host, {
        hasSave: saved !== null,
        notice: loaded?.status === 'outdated'
          ? OUTDATED_MESSAGE
          : loaded?.status === 'corrupt'
            ? 'La sauvegarde est illisible. L’ancienne partie est conservée : lance une nouvelle partie.'
            : loaded?.status === 'unavailable' ? 'Sauvegarde indisponible : rien ne sera enregistré.' : '',
        onNewGame: newGame,
        onTutorial: () => {
          // Sauvegarde de l'îlot repartie de zéro ; la vraie partie reste intacte.
          void (store?.remove(TUTORIAL_SAVE_KEY) ?? Promise.resolve()).then(() => {
            sessionStorage.setItem(SKIP_MENU_KEY, '1');
            location.href = `${location.pathname}?ilot`;
          });
        },
        backdrop: createTitleBackdrop,
        exportCode: () => toSaveCode(encodeSave(world, input.getCamera())),
        importCode: async (code) => {
          const text = await fromSaveCode(code);
          if (text === null) return 'Code illisible.';
          if (!autosave) return 'Sauvegarde indisponible.';
          try {
            await autosave.replace(text);
          } catch {
            return 'Échec de la sauvegarde.';
          }
          restart();
          return null;
        },
      });
  const paused = (): boolean => menu?.isOpen() ?? false;

  // Fin de l'îlot : on bâtit la grande île, on y garde l'or et les recherches, puis on recharge.
  let leaving = false;
  const leaveIslet = (skipped: boolean): void => {
    const def = data.tutoriel;
    if (leaving || def === undefined) return;
    if (!autosave) {
      feedback.showMessage('Sauvegarde indisponible : impossible de quitter l’îlot.');
      return;
    }
    leaving = true;
    const next = createWorld(mainData, { seed, size: NEW_GAME_GRID_SIZE, natural: true, island: true });
    carryOver(world, next, def, skipped);
    const at = mainData.map!.depart;
    const text = encodeSave(next, { x: (at.x + 0.5) * TILE_SIZE, y: (at.y + 0.5) * TILE_SIZE, zoom: 1 });
    const veil = document.createElement('div');
    veil.textContent = skipped ? '' : 'Cap sur la tour…';
    Object.assign(veil.style, { position: 'fixed', inset: '0', zIndex: '40', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#10202e', color: '#f3e7d0', font: '600 20px system-ui, sans-serif', opacity: '0', transition: 'opacity 1.2s' } satisfies Partial<CSSStyleDeclaration>);
    host.appendChild(veil);
    requestAnimationFrame(() => { veil.style.opacity = '1'; });
    setTimeout(() => {
      autosave!.replace(text).then(restart, () => {
        leaving = false;
        veil.remove();
        feedback.showMessage('Échec de la sauvegarde.');
      });
    }, skipped ? 0 : 1800);
  };
  const quests = data.quetes ? initQuests(host, world, data, (cmd) => runner.enqueue(cmd), (w) => [trackerText(w, data), fragmentsText(w, data)].filter((t) => t !== null).join('\n') || null) : null;
  const tutorial = inTutorial ? initTutorial(host, world, data, (cmd) => runner.enqueue(cmd), () => projectPanel.open(data.tutoriel!.radeau.id), () => leaveIslet(true), () => leaveIslet(false)) : null;

  if (store && loaded && loaded.status !== 'unavailable') {
    const saver = createAutosave(
      store,
      () => encodeSave(world, input.getCamera()),
      () => feedback.showMessage('Échec de la sauvegarde.'),
      saveKey,
    );
    autosave = saver;
    const save = (): void => {
      if (!paused() && !leaving) void saver.save();
    };
    // Onglet caché : on ne réécrit pas périodiquement (un autre onglet peut être plus récent).
    setInterval(() => {
      if (!document.hidden) save();
    }, AUTOSAVE_INTERVAL_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) save();
    });
    window.addEventListener('pagehide', save);
    initNewGame(host, newGame);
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

  initRecentre(host, () => {
    const home = homeWorld();
    if (home) input.centerOn(home);
  });

  // Convois, marchand et mine suivent l'heure réelle : elle entre dans le monde par commande.
  const tickConvoy = (): void => {
    if (hasFunction(world, data, 'convois')) runner.enqueue({ type: 'convoyClock', now: Date.now() });
    runner.enqueue({ type: 'eventClock', now: Date.now() });
    runner.enqueue({ type: 'boxClock', now: Date.now() });
    if (world.reperes?.['camp-nomade']) runner.enqueue({ type: 'merchantClock', now: Date.now() });
    if (mineOpen(world, data)) runner.enqueue({ type: 'gemClock', now: Date.now(), fuseau });
    if (mineOpen(world, data, 'port')) runner.enqueue({ type: 'gemClock', now: Date.now(), fuseau, site: 'port' });
  };
  tickConvoy();
  setInterval(tickConvoy, 1000);

  let last = performance.now();
  // Maisons visitées (archipel) : leurs machines quittent le verrou de la barre.
  let visits = -1;
  const frame = (now: number): void => {
    if (!paused()) runner.advance(Math.max(0, now - last));
    last = now;
    renderer.setAlpha(runner.alpha());
    researchPanel.update();
    let seen = 0;
    for (const _id in world.reperes) seen += 1;
    if (seen !== visits) {
      visits = seen;
      toolbar.setLocked(lockedMachines(data, world.research.done, world));
    }
    market.update();
    energy.update();
    pieceCounter.update();
    celebrateWreck();
    energyView.update();
    machinePanel.update();
    splitterPanel.update();
    parcelPanel.update();
    discoveryCards.update();
    finds.update();
    house.update();
    projectPanel.update();
    merchantPanel.update();
    mineScreen.update();
    portScreen?.update();
    crewScreen.update();
    boxScreen?.update();
    boxPopups?.update(paused() || (boxScreen?.isOpen() ?? false));
    flow.update();
    customers?.update();
    tutorial?.update();
    quests?.update();
    undoButton.update();
    eventsBanner.update();
    updatePrices();
    adminPanel?.update();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

main().catch((err: unknown) => {
  console.error(err);
});
