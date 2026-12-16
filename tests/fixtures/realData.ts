/**
 * Fixture : fichiers bruts des vraies données (data/), copiés à chaque appel.
 * Un seul endroit à compléter quand un fichier de données s'ajoute.
 */
import eras from '../../data/eras.json';
import items from '../../data/items.json';
import discovery from '../../data/discovery.json';
import resources from '../../data/resources.json';
import machines from '../../data/machines.json';
import recipes from '../../data/recipes.json';
import machineBalance from '../../data/balance/machines.json';
import worldgen from '../../data/balance/worldgen.json';
import beltBalance from '../../data/balance/belts.json';
import research from '../../data/research.json';
import researchBalance from '../../data/balance/research.json';
import marketBalance from '../../data/balance/market.json';
import energyBalance from '../../data/balance/energy.json';
import economy from '../../data/balance/economy.json';
import orders from '../../data/balance/orders.json';
import news from '../../data/balance/news.json';
import pieces from '../../data/pieces.json';
import island from '../../data/ile.json';
import islandBalance from '../../data/balance/ile.json';
import carte from '../../data/carte.json';
import epaves from '../../data/epaves.json';
import reperes from '../../data/reperes.json';
import quetes from '../../data/quetes.json';
import trouvailles from '../../data/trouvailles.json';
import trouvaillesBalance from '../../data/balance/trouvailles.json';
import projets from '../../data/projets.json';
import passages from '../../data/passages.json';
import convois from '../../data/convois.json';
import marchand from '../../data/marchand.json';
import tresors from '../../data/tresors.json';
import evenements from '../../data/evenements.json';
import gemmes from '../../data/gemmes.json';
import gemmesBalance from '../../data/balance/gemmes.json';
import peche from '../../data/peche.json';
import pecheBalance from '../../data/balance/peche.json';
import personnages from '../../data/personnages.json';
import equipageBalance from '../../data/balance/equipage.json';
import boites from '../../data/boites.json';
import boitesBalance from '../../data/balance/boites.json';
import type { GameDataFiles } from '../../src/core/types';
import { clone } from './gameData';

/**
 * Sans `keepSizes`, les emprises sont retirées (machines d'une case) : les
 * scénarios de débit et de réseaux gardent leurs plans compacts. Les emprises
 * ont leurs propres tests (tests/sim/footprint.test.ts).
 */
export function realFiles(keepSizes = false): GameDataFiles {
  const files = clone({
    eras,
    items,
    discovery,
    resources,
    machines,
    recipes,
    machineBalance,
    worldgen,
    beltBalance,
    research,
    researchBalance,
    marketBalance,
    energyBalance,
    economy,
    orders,
    news,
    pieces,
    epaves,
    reperes,
    trouvailles,
    quetes,
    trouvaillesBalance,
    projets,
    passages,
    convois,
    marchand,
    tresors,
    evenements,
    gemmes,
    gemmesBalance,
    peche,
    pecheBalance,
    personnages,
    equipageBalance,
    boites,
    boitesBalance,
    island,
    islandBalance,
    carte,
  }) as GameDataFiles;
  if (!keepSizes) for (const m of files.machines as Array<{ size?: number }>) delete m.size;
  return files;
}

/** Sections facultatives des sites (mine, port) : modificateurs testés à part. */
const SITE_EXTRAS = ['rythme', 'evenements', 'carnet', 'legendaire', 'clients', 'consommables'] as const;

/**
 * Vraies données, mine et port réduits à leurs règles de base (production,
 * capacité, série) : sans rythme, événements, carnet, légendaires ni client.
 */
export function realFilesBaseSites(): GameDataFiles {
  const files = realFiles();
  for (const balance of [files.gemmesBalance, files.pecheBalance] as Array<Record<string, unknown>>) {
    for (const key of SITE_EXTRAS) delete balance[key];
  }
  return files;
}
