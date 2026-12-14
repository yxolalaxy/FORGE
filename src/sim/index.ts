/** Point d'entrée public du domaine simulation. */
export { buildGameData, findMachineDef, findResourceDef } from './data';
export { createWorld, step, generateDeposits } from './world';
export type { CreateWorldOptions } from './world';
export { applyCommand, tileIndex, validatePlaceMachine, validatePlaceBelts } from './commands';
export { rebuildBelts, stepBelts, findSegmentStartingAt, checkBelts, machineOutputTile } from './belts';
export { createSimRunner, MAX_SPEED, MAX_TICKS_PER_FRAME } from './runner';
export type { SimRunner } from './runner';
export { benchPlaceCommands, benchExtractorCommands, benchBeltCommands, BENCH_BELT_PREWARM_TICKS } from './bench';
export { createRng } from './rng';
export { canExpose, drawTrouvaille, grantTrouvaille, nextPage } from './trouvailles';
export { addMissingResources, createTerrain, depositAt, natureAt } from './terrain';
export { findResearch, isLevelLocked, isMachineLocked, offerToLab, selectResearch } from './research';
export { levelOf, speedOf, powerOf, nextLevel, upgradeMachine, machinePrice, refundOf, isBarrenExtractor } from './economy';
export { createMarket, computeItemValues, quotePrice, quoteTicks, sellItem, discoverItem, stepMarket } from './market';
export { isElectric, fuelEnergy, generatorAvailable, offerToGenerator, stepPower, createPowerQuery } from './energy';
export { canUndo } from './history';
export { captureBlueprint } from './blueprint';
export { buildIsland, createIslandQuery, islandLayout, missingTools } from './island';
