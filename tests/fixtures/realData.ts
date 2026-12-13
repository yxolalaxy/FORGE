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
import type { GameDataFiles } from '../../src/core/types';
import { clone } from './gameData';

export function realFiles(): GameDataFiles {
  return clone({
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
  }) as GameDataFiles;
}
