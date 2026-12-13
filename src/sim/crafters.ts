/**
 * FORGE — machines à recette (F1.3) : entrée depuis un tapis et cycle de
 * fabrication. Règles : voir `MachineState` dans src/core/types/machines.ts.
 *
 * - N'importe que `../core/types` et `./x`.
 * - Arithmétique entière, aucune allocation en régime établi (une pile n'est
 *   créée que quand un nouvel objet entre dans un tampon).
 */
import type { GameData, ItemId, ItemStack, MachineBalance, MachineState, RecipeDef } from '../core/types';
import { findRecipeDef, recipeTicks } from './data';

/** Quantité de `item` dans un tampon (0 si absent). */
export function stackCount(buf: readonly ItemStack[], item: ItemId): number {
  for (let i = 0; i < buf.length; i += 1) {
    const s = buf[i];
    if (s !== undefined && s.item === item) return s.count;
  }
  return 0;
}

/** Somme des objets d'un tampon. */
export function totalCount(buf: readonly ItemStack[]): number {
  let t = 0;
  for (let i = 0; i < buf.length; i += 1) t += buf[i]?.count ?? 0;
  return t;
}

/** Ajoute `count` objets (forme canonique : une pile par objet, ordre d'arrivée). */
export function addToStacks(buf: ItemStack[], item: ItemId, count: number): void {
  for (let i = 0; i < buf.length; i += 1) {
    const s = buf[i];
    if (s !== undefined && s.item === item) {
      s.count += count;
      return;
    }
  }
  buf.push({ item, count });
}

/** Retire `count` objets (supposés présents) ; supprime la pile vidée. */
export function removeFromStacks(buf: ItemStack[], item: ItemId, count: number): void {
  for (let i = 0; i < buf.length; i += 1) {
    const s = buf[i];
    if (s !== undefined && s.item === item) {
      s.count -= count;
      if (s.count <= 0) {
        // Retrait sans allocation (splice renverrait un tableau).
        for (let j = i; j < buf.length - 1; j += 1) buf[j] = buf[j + 1] as ItemStack;
        buf.length -= 1;
      }
      return;
    }
  }
}

function consumes(r: Readonly<RecipeDef>, item: ItemId): boolean {
  const ins = r.inputs;
  for (let i = 0; i < ins.length; i += 1) if (ins[i]?.item === item) return true;
  return false;
}

/** Vrai si `r` consomme tout ce que contient le tampon d'entrée. */
function consumesAll(r: Readonly<RecipeDef>, input: readonly ItemStack[]): boolean {
  for (let i = 0; i < input.length; i += 1) if (!consumes(r, (input[i] as ItemStack).item)) return false;
  return true;
}

/**
 * Recette qui accepterait `item` dans la machine `m` : sa recette calée si elle
 * le consomme. Sinon, au repos, la 1re recette de la machine qui consomme
 * `item` et tout ce qui est déjà entré (deux recettes peuvent partager un
 * intrant : le charbon arrivé en premier ne condamne pas la machine).
 */
function recipeFor(m: Readonly<MachineState>, item: ItemId, data: Readonly<GameData>): RecipeDef | undefined {
  if (m.recipe !== null) {
    const r = findRecipeDef(data, m.recipe);
    if (r !== undefined && consumes(r, item)) return r;
    if (m.progress !== 0) return undefined;
  }
  const list = data.recipes;
  for (let i = 0; i < list.length; i += 1) {
    const r = list[i];
    if (r !== undefined && r.machine === m.machine && consumes(r, item) && consumesAll(r, m.input)) return r;
  }
  return undefined;
}

/**
 * Tente de faire entrer `item` dans la machine à recette `m` (mutation) ;
 * renvoie vrai si accepté. Cale la machine sur la recette si elle était libre.
 */
export function offerToCrafter(
  m: MachineState,
  item: ItemId,
  bal: Readonly<MachineBalance>,
  data: Readonly<GameData>,
): boolean {
  const r = recipeFor(m, item, data);
  if (r === undefined) return false;
  if (stackCount(m.input, item) >= (bal.inputCapacity ?? 0)) return false;
  m.recipe = r.id;
  addToStacks(m.input, item, 1);
  return true;
}

/**
 * F2.2 — vrai si `stepCrafter` ferait avancer la machine ce tick : cycle en
 * cours (pas bloqué sortie pleine), ou repos avec tous les intrants.
 */
export function crafterWantsWork(m: Readonly<MachineState>, bal: Readonly<MachineBalance>, data: Readonly<GameData>): boolean {
  if (m.recipe === null) return false;
  const r = findRecipeDef(data, m.recipe);
  if (r === undefined) return false;
  if (m.progress === 0) {
    const ins = r.inputs;
    for (let i = 0; i < ins.length; i += 1) {
      const s = ins[i] as ItemStack;
      if (stackCount(m.input, s.item) < s.count) return false;
    }
    return true;
  }
  if (m.progress < recipeTicks(r)) return true;
  let need = 0;
  const outs = r.outputs;
  for (let i = 0; i < outs.length; i += 1) need += outs[i]?.count ?? 0;
  return totalCount(m.buffer) + need <= bal.bufferCapacity;
}

/** Un tick d'une machine à recette (mutation en place) ; `speed` : multiplicateur du niveau (F2.3). */
export function stepCrafter(m: MachineState, bal: Readonly<MachineBalance>, data: Readonly<GameData>, speed = 1): void {
  if (m.recipe === null) return;
  const r = findRecipeDef(data, m.recipe);
  if (r === undefined) return;
  const ins = r.inputs;
  if (m.progress === 0) {
    // Repos : démarre si tous les intrants sont là.
    for (let i = 0; i < ins.length; i += 1) {
      const s = ins[i] as ItemStack;
      if (stackCount(m.input, s.item) < s.count) return;
    }
    for (let i = 0; i < ins.length; i += 1) {
      const s = ins[i] as ItemStack;
      removeFromStacks(m.input, s.item, s.count);
    }
  }
  const d = recipeTicks(r);
  if (m.progress < d) m.progress = m.progress + speed < d ? m.progress + speed : d;
  if (m.progress < d) return;
  const outs = r.outputs;
  let need = 0;
  for (let i = 0; i < outs.length; i += 1) need += outs[i]?.count ?? 0;
  if (totalCount(m.buffer) + need > bal.bufferCapacity) return; // sortie pleine : attend à D
  for (let i = 0; i < outs.length; i += 1) {
    const s = outs[i] as ItemStack;
    addToStacks(m.buffer, s.item, s.count);
  }
  m.progress = 0;
  if (m.input.length === 0) m.recipe = null;
}
