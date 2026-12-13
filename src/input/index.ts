/**
 * Entrée : façade publique. Gestes DOM dans ./gestures, traduction en
 * commandes dans ./commands.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
export { commandForTap } from './commands';
export { initInput } from './gestures';
export type { InputHandle } from './gestures';
