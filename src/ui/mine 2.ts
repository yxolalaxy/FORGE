/**
 * Écran de la mine de gemmes (grotte de l'île 2) ou du port de pêche (mini
 * port de l'île 1) : un monde à part. Tant qu'il
 * est ouvert, le reste de l'interface est masqué (sauf retours et admin) et
 * le rendu montre la carte souterraine. En bas : prochaine récolte, série,
 * « Tout récolter », foreuses (achat, amélioration, minuteurs), stock et vente.
 * Lit une vue calculée par la simulation (`MineView`) ; émet des commandes.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { Command, MineView, SiteId, SiteTexts } from '../core/types';
import { TOUCH_TARGET_PX, Z_SCREEN } from './layout';
import { packIcon } from '../assets/packImages';

export interface MineScreenHandle {
  open(): void;
  close(): void;
  isOpen(): boolean;
  /** À chaque image : rafraîchit l'écran ouvert (au plus quatre fois par seconde). */
  update(): void;
  destroy(): void;
}

/** Textes de la mine, par défaut (le port passe les siens, data/peche.json). */
const MINE_TEXTS: SiteTexts = { titre: 'Mine de gemmes', icone: '⛏️', engins: 'Foreuses', prises: 'gemmes', libre: 'Emplacement libre', libreIcone: '🪨' };

/** Période de rafraîchissement des minuteurs (ms). */
const REFRESH_MS = 250;
const FONT = '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
/** Attribut posé sur l'hôte : masque l'interface de l'île pendant la visite. */
const IN_MINE_ATTR = 'data-forge-in-mine';
const HIDE_RULE = `[${IN_MINE_ATTR}] > :not([data-forge-mine]):not([data-forge-admin]):not([data-forge-feedback]):not(canvas) { display: none !important; }`;

/** Décalage horaire du joueur (minutes à l'est d'UTC). */
export function localFuseau(): number {
  return -new Date().getTimezoneOffset();
}

/** « 2 h 05 », « 12 min », « 40 s ». */
export function durationText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

const gold = (n: number): string => `${n.toLocaleString('fr-FR')} or`;

/** Lignes d'en-tête : fenêtre de récolte et série. */
export function harvestLines(v: Readonly<MineView>): string[] {
  const when = v.dansFenetre
    ? `🕕 Récolte de ${v.heure} : fenêtre ouverte (encore ${durationText(v.finFenetreMs)})`
    : `🕕 Prochaine récolte à ${v.heure} (dans ${durationText(v.avantFenetreMs)})`;
  const streak = v.serie > 0 ? `🔥 Série : ${v.serie} jour${v.serie > 1 ? 's' : ''}` : '🔥 Pas de série en cours';
  const bonus = v.dansFenetre ? ` · prime de série +${v.bonusPct} %` : ' · prime seulement dans la fenêtre';
  return [when, streak + bonus];
}

/** Lignes du site : rythme (marée, filon), événement du jour, carnet et légendes. */
export function siteLines(v: Readonly<MineView>): string[] {
  const out: string[] = [];
  if (v.rythme) out.push(`🌀 ${v.rythme.phase} (×${(v.rythme.multPct / 100).toLocaleString('fr-FR')}) · ${v.rythme.suivante.toLowerCase()} dans ${durationText(v.rythme.dansMs)}`);
  if (v.evenement) out.push(`📰 ${v.evenement.titre} (production ×${(v.evenement.multPct / 100).toLocaleString('fr-FR')})`);
  if (v.carnet.total > 0) {
    const next = v.carnet.prochain;
    out.push(`📖 Carnet : ${v.carnet.trouvees}/${v.carnet.total} espèces${next ? ` · à ${next.especes} : +${gold(next.or)}` : ' · complet'}`);
  }
  if (v.legendes.total > 0) out.push(`✨ Légendes : ${v.legendes.trouvees}/${v.legendes.total} (dans la maison)`);
  return out;
}

/** Commande du client dédié, ou '' sans commande. */
export function orderText(v: Readonly<MineView>): string {
  const c = v.commande;
  if (c === null) return '';
  return `${c.icone} ${c.client} : ${c.qte} ${c.gemmeIcone} ${c.nom} à ${gold(c.prix)} pièce (cours ${gold(c.cours)})
En stock : ${c.stock}/${c.qte} · encore ${durationText(c.restantMs)}`;
}

/**
 * Faut-il montrer les commandes de la mine (écran, admin) ? Seulement dans
 * la grotte : écran ouvert et mine accessible.
 */
export function mineControlsShown(inMine: boolean, view: Readonly<MineView> | null): boolean {
  return inMine && view !== null && view.ouverte;
}

export function initMineScreen(
  host: HTMLElement,
  getView: () => MineView,
  emit: (cmd: Command) => void,
  onToggle: (inMine: boolean) => void = () => {},
  /** Site affiché (mine ou port de pêche) et ses textes. */
  { site, textes }: { site: SiteId; textes: SiteTexts } = { site: 'mine', textes: MINE_TEXTS },
): MineScreenHandle {
  const listeners: Array<{ el: HTMLElement; fn: () => void }> = [];
  const el = (tag: string, style: Partial<CSSStyleDeclaration> = {}): HTMLElement => {
    const node = document.createElement(tag);
    Object.assign(node.style, style);
    return node;
  };
  const button = (label: string, onPress: () => void, style: Partial<CSSStyleDeclaration> = {}): HTMLButtonElement => {
    const b = el('button', {
      minHeight: `${TOUCH_TARGET_PX}px`,
      padding: '0 10px',
      border: '2px solid #3d2a14',
      borderRadius: '10px',
      font: 'inherit',
      color: '#14161b',
      background: '#e8a33d',
      touchAction: 'manipulation',
      cursor: 'pointer',
      whiteSpace: 'pre-line',
      ...style,
    }) as HTMLButtonElement;
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', onPress);
    listeners.push({ el: b, fn: onPress });
    return b;
  };
  const enable = (b: HTMLButtonElement, on: boolean): void => {
    b.disabled = !on;
    b.style.opacity = on ? '1' : '0.5';
  };

  const style = document.createElement('style');
  style.textContent = HIDE_RULE;
  document.head?.appendChild(style);

  const root = el('div', {
    position: 'fixed',
    inset: '0',
    zIndex: Z_SCREEN,
    display: 'none',
    flexDirection: 'column',
    justifyContent: 'space-between',
    font: FONT,
    color: '#f1e7d0',
    pointerEvents: 'auto',
    userSelect: 'none',
  });
  root.dataset.forgeMine = '';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', textes.titre);
  root.dataset.forgeSite = site;

  let open = false;
  let last = -Infinity;
  const fuseau = localFuseau();
  const refresh = (): void => {
    last = -Infinity;
  };
  const send = (cmd: Command): void => {
    emit(cmd);
    refresh();
  };

  const top = el('div', { display: 'flex', alignItems: 'center', gap: '8px', padding: 'calc(8px + env(safe-area-inset-top, 0px)) 8px 0' });
  const exit = button('⬅ Sortir', () => close());
  const title = el('div', { fontSize: '17px', textShadow: '0 1px 3px #000' });
  title.textContent = `${textes.icone} ${textes.titre}`;
  top.appendChild(exit);
  top.appendChild(title);

  const panel = el('div', {
    maxHeight: '45vh',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    touchAction: 'pan-y',
    padding: '10px 10px calc(10px + env(safe-area-inset-bottom, 0px))',
    background: 'rgba(22, 18, 26, 0.94)',
    borderTop: '2px solid #5a4632',
    borderRadius: '14px 14px 0 0',
  });
  const header = el('div', { whiteSpace: 'pre-line' });
  const harvest = button('', () => send({ type: 'harvestGems', now: Date.now(), fuseau, site }), { width: '100%', marginTop: '8px' });
  const slotsTitle = el('div', { marginTop: '10px', opacity: '0.8' });
  slotsTitle.textContent = textes.engins;
  const slotsBox = el('div', { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '6px', marginTop: '4px' });
  const stockTitle = el('div', { marginTop: '10px', opacity: '0.8' });
  stockTitle.textContent = 'Stock (vendu au cours du marché)';
  const stockBox = el('div', { display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '4px' });
  const orderBox = el('div', { marginTop: '10px', padding: '6px', borderRadius: '10px', background: 'rgba(232, 163, 61, 0.15)', display: 'none' });
  const orderInfo = el('div', { whiteSpace: 'pre-line' });
  const deliver = button('Livrer', () => send({ type: 'deliverGemOrder', now: Date.now(), site }), { width: '100%', marginTop: '4px' });
  orderBox.appendChild(orderInfo);
  orderBox.appendChild(deliver);
  for (const n of [header, harvest, orderBox, slotsTitle, slotsBox, stockTitle, stockBox]) panel.appendChild(n);
  root.appendChild(top);
  root.appendChild(panel);
  host.appendChild(root);

  // Lignes créées à la première vue (le nombre d'emplacements et de gemmes ne change pas).
  const slotRows: Array<{ text: HTMLElement; action: HTMLButtonElement; picture: HTMLElement; tier: number; cons: HTMLElement; consButtons: HTMLButtonElement[] }> = [];
  const stockRows: Array<{ row: HTMLElement; text: HTMLElement; one: HTMLButtonElement; all: HTMLButtonElement }> = [];
  let current: MineView | null = null;
  const build = (v: Readonly<MineView>): void => {
    while (slotRows.length < v.slots.length) {
      const i = slotRows.length;
      const card = el('div', { padding: '6px', borderRadius: '10px', background: 'rgba(255,255,255,0.06)' });
      const text = el('div', { whiteSpace: 'pre-line', minHeight: '40px' });
      const action = button('', () => {
        const s = current?.slots[i];
        if (!s) return;
        send(s.tier === 0 ? { type: 'buyDrill', slot: i, now: Date.now(), site } : { type: 'upgradeDrill', slot: i, now: Date.now(), site });
      }, { width: '100%', marginTop: '4px' });
      // Consommables : un bouton chacun, cachés sur un emplacement libre.
      const cons = el('div', { display: 'flex', gap: '4px', marginTop: '4px', flexWrap: 'wrap' });
      const consButtons = v.consommables.map((c) => {
        const b = button(`${c.icone} ${c.prix}`, () => send({ type: 'loadConsumable', slot: i, consommable: c.id, now: Date.now(), site }), { flex: '1 1 0', padding: '0 4px' });
        b.setAttribute('aria-label', `${c.nom} (${gold(c.prix)})`);
        cons.appendChild(b);
        return b;
      });
      const picture = el('div', { float: 'right' });
      card.appendChild(picture);
      card.appendChild(text);
      card.appendChild(action);
      card.appendChild(cons);
      slotsBox.appendChild(card);
      slotRows.push({ text, action, picture, tier: -1, cons, consButtons });
    }
    while (stockRows.length < v.stock.length) {
      const i = stockRows.length;
      const row = el('div', { display: 'flex', alignItems: 'center', gap: '6px', padding: '2px 6px', borderLeft: '4px solid #888', borderRadius: '6px', background: 'rgba(255,255,255,0.04)' });
      const text = el('div', { flex: '1 1 auto' });
      const g0 = v.stock[i]!;
      row.appendChild(packIcon('sites', g0.id, g0.icone, '28px'));
      const sell = (all: boolean) => (): void => {
        const g = current?.stock[i];
        if (g && g.n > 0) send({ type: 'sellGems', gemme: g.id, qte: all ? g.n : 1, site });
      };
      const one = button('Vendre 1', sell(false), { minWidth: `${TOUCH_TARGET_PX}px` });
      const all = button('Tout', sell(true), { minWidth: `${TOUCH_TARGET_PX}px` });
      row.appendChild(text);
      row.appendChild(one);
      row.appendChild(all);
      stockBox.appendChild(row);
      stockRows.push({ row, text, one, all });
    }
  };

  const render = (v: Readonly<MineView>): void => {
    build(v);
    header.textContent = [...harvestLines(v), ...siteLines(v)].join('\n');
    const order = orderText(v);
    orderBox.style.display = order === '' ? 'none' : 'block';
    orderInfo.textContent = order;
    enable(deliver, v.commande !== null && v.commande.stock >= v.commande.qte);
    harvest.textContent = v.aRecolter > 0 ? `${textes.icone} Tout récolter (${v.aRecolter})${v.dansFenetre && v.bonusPct > 0 ? ` · +${v.bonusPct} %` : ''}` : `${textes.icone} Rien à récolter`;
    enable(harvest, v.aRecolter > 0);
    v.slots.forEach((s, i) => {
      const row = slotRows[i]!;
      if (row.tier !== s.tier) {
        // Image de l'engin (data/sprites.json « sites » : `<site>-tier-<n>`), sinon son symbole.
        row.tier = s.tier;
        for (const c of Array.from(row.picture.children)) c.remove();
        if (s.tier > 0) row.picture.appendChild(packIcon('sites', `${site}-tier-${s.tier}`, '', '36px'));
      }
      row.cons.style.display = s.tier === 0 || row.consButtons.length === 0 ? 'none' : 'flex';
      for (const b of row.consButtons) enable(b, s.tier > 0 && s.consommable === null);
      if (s.tier === 0) {
        row.text.textContent = `${s.icone} ${s.nom}`;
        row.action.textContent = s.prix === null ? 'Plus d’emplacement' : `Acheter · ${gold(s.prix)}`;
        enable(row.action, s.prix !== null);
        return;
      }
      const timer = s.restantMs === null ? '⛔ Pleine : récolte-la' : `⏳ ${durationText(s.restantMs)}`;
      row.text.textContent = `${s.icone} ${s.nom} (tier ${s.tier})\n${s.stock}/${s.capacite} · ${timer}${s.consommable ? `\n🎒 ${s.consommable} (jusqu’à la récolte)` : ''}`;
      row.action.textContent = s.prix === null ? 'Tier maximal' : `Améliorer · ${gold(s.prix)}`;
      enable(row.action, s.prix !== null);
    });
    v.stock.forEach((g, i) => {
      const row = stockRows[i]!;
      row.row.style.borderLeftColor = g.couleur;
      row.text.textContent = `${g.nom} ×${g.n} · ${gold(g.prix)}`;
      enable(row.one, g.n > 0);
      enable(row.all, g.n > 0);
    });
  };

  const setInMine = (on: boolean): void => {
    open = on;
    root.style.display = on ? 'flex' : 'none';
    if (on) host.setAttribute(IN_MINE_ATTR, '');
    else host.removeAttribute?.(IN_MINE_ATTR);
    refresh();
    onToggle(on);
  };
  const close = (): void => {
    if (open) setInMine(false);
  };

  const update = (): void => {
    if (!open) return;
    const now = Date.now();
    if (now - last < REFRESH_MS) return;
    last = now;
    const v = getView();
    // La grotte n'est plus accessible (nouvelle partie) : on ressort.
    if (!mineControlsShown(open, v)) {
      close();
      return;
    }
    current = v;
    render(v);
  };

  return {
    open: (): void => {
      if (!mineControlsShown(true, getView())) return;
      if (!open) setInMine(true);
      update();
    },
    close,
    isOpen: () => open,
    update,
    destroy: (): void => {
      for (const { el: node, fn } of listeners) node.removeEventListener('click', fn);
      listeners.length = 0;
      close();
      root.remove();
      style.remove();
    },
  };
}
