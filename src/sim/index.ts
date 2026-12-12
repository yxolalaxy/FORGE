/** Point d'entrée public du domaine simulation. */
export { createWorld, step } from './world';
export { applyCommand } from './commands';
export { createSimRunner, MAX_TICKS_PER_FRAME } from './runner';
export type { SimRunner } from './runner';
export { benchPlaceCommands } from './bench';
