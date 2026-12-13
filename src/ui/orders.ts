/**
 * Commandes clients : bouton d'état dans la colonne d'indicateurs (objet,
 * avancement, temps restant) et fiche pour choisir une offre ou abandonner.
 * Lit `world.orders` sans l'écrire : émet acceptOrder / declineOrder.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { TICK_RATE } from '../core/types';
import type { Command, CustomerOrder, GameData, OrderState, WorldState } from '../core/types';
import { TOUCH_TARGET_PX, Z_FEEDBACK } from './layout';
import { formatGold } from './market';

export interface OrdersHandle {
  update(): void;
  destroy(): void;
}

/** « 3:05 » à partir d'un nombre de ticks. */
export function formatDelay(ticks: number): string {
  const s = Math.max(0, Math.ceil(ticks / TICK_RATE));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Texte d'une commande ; `tick` sert au temps restant. */
export function orderText(order: Readonly<CustomerOrder>, data: Readonly<GameData>, tick: number): string {
  const name = data.items.find((i) => i.id === order.item)?.name ?? order.item;
  const lines = [`${order.client} — ${order.size.toLowerCase()} commande`, `${order.count} × ${name}`, `Prime : ${formatGold(order.reward)}`];
  if (order.deadline !== 0) {
    lines.push(`Livré : ${order.delivered} / ${order.count}`, `Temps restant : ${formatDelay(order.deadline - tick)}`);
  }
  return lines.join('\n');
}

/** En-tête de la fiche : délai et série en cours. */
export function ordersHeader(orders: Readonly<OrderState>, data: Readonly<GameData>): string {
  const bal = data.balance.orders;
  const lines = [`Se livre au comptoir, en ${formatDelay((bal?.durationS ?? 0) * TICK_RATE)} (ventes payées en plus).`];
  const bonus = (bal?.streakPct ?? 0) * Math.min(orders.streak, bal?.maxStreak ?? 0);
  if (bonus > 0) lines.push(`🔥 Série de ${orders.streak} : primes +${bonus} %`);
  return lines.join('\n');
}

export function initOrders(
  host: HTMLElement,
  hud: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  emit: (cmd: Command) => void,
  notify: (text: string) => void,
): OrdersHandle {
  const listeners: Array<{ el: HTMLElement; fn: () => void }> = [];
  const button = (onPress: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    Object.assign(b.style, {
      minWidth: `${TOUCH_TARGET_PX}px`,
      minHeight: `${TOUCH_TARGET_PX}px`,
      padding: '4px 14px',
      border: '2px solid #3d2a14',
      borderRadius: '10px',
      font: 'inherit',
      color: '#14161b',
      background: '#e8a33d',
      touchAction: 'manipulation',
      cursor: 'pointer',
    } satisfies Partial<CSSStyleDeclaration>);
    b.addEventListener('click', onPress);
    listeners.push({ el: b, fn: onPress });
    return b;
  };

  const panel = document.createElement('div');
  panel.dataset.forgeOrder = '';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Commandes clients');
  Object.assign(panel.style, {
    position: 'fixed',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: Z_FEEDBACK,
    width: 'min(320px, calc(100vw - 32px))',
    maxHeight: '75vh',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    padding: '16px',
    boxSizing: 'border-box',
    borderRadius: '14px',
    border: '2px solid #3d2a14',
    font: '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    color: '#e8e8e8',
    background: 'rgba(95, 63, 34, 0.97)',
    display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const info = document.createElement('div');
  info.style.whiteSpace = 'pre-line';
  info.style.marginBottom = '8px';

  let open = false;
  const setOpen = (next: boolean): void => {
    open = next;
    panel.style.display = open ? 'block' : 'none';
  };
  // Une case par offre : un appui l'accepte.
  const offers = Array.from({ length: data.balance.orders?.choices.length ?? 0 }, (_, index) => {
    const b = button(() => {
      emit({ type: 'acceptOrder', index });
      setOpen(false);
    });
    Object.assign(b.style, { width: '100%', marginBottom: '8px', whiteSpace: 'pre-line', textAlign: 'left' } satisfies Partial<CSSStyleDeclaration>);
    return b;
  });
  const decline = button(() => {
    emit({ type: 'declineOrder' });
    setOpen(false);
  });
  const close = button(() => setOpen(false));
  close.textContent = 'Fermer';
  panel.appendChild(info);
  for (const b of offers) panel.appendChild(b);
  panel.appendChild(decline);
  panel.appendChild(close);

  const badge = button(() => setOpen(!open));
  badge.dataset.forgeOrderButton = '';
  badge.style.display = 'none';
  hud.appendChild(badge);
  host.appendChild(panel);

  let shown = '';
  let completed = world.orders?.completed ?? 0;
  let activeDeadline = world.orders?.active?.deadline ?? 0;
  const update = (): void => {
    const orders = world.orders;
    if (!orders) return;
    if (orders.completed > completed) notify(`Commande honorée : prime encaissée ! Série : ${orders.streak}.`);
    else if (orders.active === null && activeDeadline > 0 && world.tick >= activeDeadline) notify('Délai dépassé : commande perdue, série remise à zéro.');
    completed = orders.completed;
    activeDeadline = orders.active?.deadline ?? 0;

    const active = orders.active;
    if (active === null && orders.offers.length === 0) {
      if (shown !== '') {
        shown = '';
        badge.style.display = 'none';
        setOpen(false);
      }
      return;
    }
    const name = data.items.find((i) => i.id === active?.item)?.name ?? active?.item;
    const label = active
      ? `📋 ${name} ${active.delivered}/${active.count} · ${formatDelay(active.deadline - world.tick)}`
      : `📋 ${orders.offers.length} commandes au choix`;
    const head = active ? orderText(active, data, world.tick) : ordersHeader(orders, data);
    const texts = orders.offers.map((o) => orderText(o, data, world.tick));
    const key = [label, head, ...texts].join('|');
    if (key === shown) return;
    shown = key;
    badge.textContent = label;
    badge.style.display = 'block';
    info.textContent = head;
    offers.forEach((b, i) => {
      b.textContent = texts[i] ?? '';
      b.style.display = texts[i] === undefined ? 'none' : 'block';
    });
    decline.textContent = active ? 'Abandonner' : 'Refuser tout';
  };

  return {
    update,
    destroy: () => {
      for (const { el, fn } of listeners) el.removeEventListener('click', fn);
      listeners.length = 0;
      badge.remove();
      panel.remove();
    },
  };
}
