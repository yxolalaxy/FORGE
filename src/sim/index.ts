/** Point d'entrée public du domaine simulation. */
export { buildGameData, findMachineDef, findResourceDef } from './data';
export { createWorld, step, generateDeposits } from './world';
export type { CreateWorldOptions } from './world';
export { applyCommand, tileIndex, validatePlaceMachine } from './commands';
export { createSimRunner, MAX_TICKS_PER_FRAME } from './runner';
export type { SimRunner } from './runner';
export { benchPlaceCommands, benchExtractorCommands } from './bench';
export { createRng } from './rng';
