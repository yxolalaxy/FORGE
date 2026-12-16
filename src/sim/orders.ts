/**
 * FORGE — commandes clients : « N objets en T minutes » contre une prime. Les
 * objets vendus au comptoir comptent pour la commande acceptée (et restent payés
 * au cours). Déterministe : générateur propre dans le monde.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import { TICK_RATE } from '../core/types';
import type { CommandRejectReason, CustomerOrder, GameData, ItemId, OrderState, WorldState } from '../core/types';
import { awardBox } from './boites';
import { earn } from './market';
import { tierFor } from './progress';
import { rngAdvance, rngValue } from './rng';

/** Mélange de la graine du monde pour les commandes. */
const ORDER_SEED_SALT = 0x2545f491;
/** Attente avant de revérifier (pas de comptoir, ou rien à demander). */
const RETRY_TICKS = 5 * TICK_RATE;

function hasSeller(world: Readonly<WorldState>, data: Readonly<GameData>): boolean {
  return world.machines.some((m) => data.machines.find((d) => d.id === m.machine)?.kind === 'seller');
}

function draw(orders: OrderState, n: number): number {
  orders.rng = rngAdvance(orders.rng);
  return rngValue(orders.rng) % n;
}

/** Une offre par taille, avec des clients et des objets différents tant qu'il y en a. */
function propose(world: WorldState, data: Readonly<GameData>, orders: OrderState, needSeller = true): CustomerOrder[] {
  const bal = data.balance.orders;
  const tier = bal && tierFor(world, data, bal.tiers);
  if (!bal || !tier || (needSeller && !hasSeller(world, data))) return [];
  // Sans comptoir exigé (admin), les objets pas encore découverts comptent aussi.
  const items = data.items.filter((i) => bal.quantities[i.id] !== undefined && (!needSeller || world.market.quotes[i.id] !== undefined));
  if (items.length === 0) return [];
  const bonus = 100 + bal.streakPct * Math.min(orders.streak, bal.maxStreak);
  let itemPool: ItemId[] = [];
  const clients = [...bal.clients];
  return bal.choices.map((choice) => {
    if (itemPool.length === 0) itemPool = items.map((i) => i.id);
    const item = itemPool.splice(draw(orders, itemPool.length), 1)[0]!;
    const client = clients.length > 0 ? clients.splice(draw(orders, clients.length), 1)[0]! : bal.clients[0]!;
    const count = Math.max(1, Math.round((bal.quantities[item]! * tier.quantityPct * choice.quantityPct) / 10_000));
    const base = count * (data.itemValues[item] ?? 1) * bal.rewardPct;
    const reward = Math.max(1, Math.round((base * tier.rewardPct * choice.rewardPct * bonus) / 100_000_000));
    return { client, size: choice.name, item, count, reward, delivered: 0, deadline: 0 };
  });
}

function createOrderState(world: Readonly<WorldState>, firstDelayTicks: number): OrderState {
  return {
    rng: (world.seed ^ ORDER_SEED_SALT) >>> 0,
    nextTick: world.tick + firstDelayTicks,
    offers: [],
    active: null,
    completed: 0,
    streak: 0,
  };
}

/** Paie la prime, allonge la série et programme les offres suivantes. */
function pay(world: WorldState, data: Readonly<GameData>, orders: OrderState, order: Readonly<CustomerOrder>, cooldownS: number): void {
  earn(world, order.reward);
  orders.completed += 1;
  orders.streak += 1;
  const src = data.boitesBalance?.sources?.commandes;
  if (src !== undefined) {
    if (orders.completed % src.tous === 0) awardBox(world, data, src.palier);
    awardBox(world, data, src.serie[String(orders.streak)]);
  }
  orders.nextTick = world.tick + cooldownS * TICK_RATE;
}

/** Un tick (mutation) : échéance de la commande en cours, nouvelles offres. */
export function stepOrders(world: WorldState, data: Readonly<GameData>): void {
  const bal = data.balance.orders;
  if (bal === undefined) return;
  let orders = world.orders;
  if (orders === undefined) {
    if (world.tick % RETRY_TICKS !== 0 || !hasSeller(world, data)) return;
    orders = world.orders = createOrderState(world, bal.firstDelayS * TICK_RATE);
  }
  if (orders.active !== null) {
    if (world.tick < orders.active.deadline) return;
    orders.active = null;
    orders.streak = 0;
    orders.nextTick = world.tick + bal.cooldownS * TICK_RATE;
  }
  if (orders.offers.length > 0 || world.tick < orders.nextTick) return;
  orders.offers = propose(world, data, orders);
  if (orders.offers.length === 0) orders.nextTick = world.tick + RETRY_TICKS;
}

/** Un objet vient d'être vendu au comptoir (mutation). */
export function deliverToOrder(world: WorldState, data: Readonly<GameData>, item: ItemId): void {
  const orders = world.orders;
  const active = orders?.active;
  const bal = data.balance.orders;
  if (!orders || !active || !bal || active.item !== item) return;
  active.delivered += 1;
  if (active.delivered < active.count) return;
  pay(world, data, orders, active, bal.cooldownS);
  orders.active = null;
}

export function acceptOrder(world: WorldState, data: Readonly<GameData>, index: number): CommandRejectReason | null {
  const orders = world.orders;
  const bal = data.balance.orders;
  const offer = orders?.offers[index];
  if (!orders || !offer || !bal) return 'noOrder';
  orders.active = { ...offer, deadline: world.tick + bal.durationS * TICK_RATE };
  orders.offers = [];
  world.revision += 1;
  return null;
}

/** Abandonne la commande en cours (la série retombe) ou écarte les offres. */
export function declineOrder(world: WorldState, data: Readonly<GameData>): CommandRejectReason | null {
  const orders = world.orders;
  const bal = data.balance.orders;
  if (!orders || !bal || (orders.offers.length === 0 && orders.active === null)) return 'noOrder';
  if (orders.active !== null) orders.streak = 0;
  orders.offers = [];
  orders.active = null;
  orders.nextTick = world.tick + bal.cooldownS * TICK_RATE;
  world.revision += 1;
  return null;
}

/** Admin : propose de nouvelles offres tout de suite, même sans comptoir. */
export function forceOrder(world: WorldState, data: Readonly<GameData>): CommandRejectReason | null {
  if (data.balance.orders === undefined) return 'noOrder';
  const orders = (world.orders ??= createOrderState(world, 0));
  const offers = propose(world, data, orders, false);
  if (offers.length === 0) return 'noOrder';
  orders.offers = offers;
  orders.active = null;
  world.revision += 1;
  return null;
}

/** Admin : honore la commande en cours (ou la première offre) et encaisse la prime. */
export function completeOrder(world: WorldState, data: Readonly<GameData>): CommandRejectReason | null {
  const orders = world.orders;
  const bal = data.balance.orders;
  const order = orders?.active ?? orders?.offers[0];
  if (!orders || !order || !bal) return 'noOrder';
  pay(world, data, orders, order, bal.cooldownS);
  orders.offers = [];
  orders.active = null;
  world.revision += 1;
  return null;
}
