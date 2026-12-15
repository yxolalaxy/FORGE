/**
 * Argent et marché (F2.1) : solde toujours visible au-dessus de la barre
 * d'outils (à gauche), bouton « Marché » qui ouvre la liste des objets
 * découverts avec leur prix, leur tendance et une petite courbe.
 * Lit `world.gold` et `world.market` sans jamais les écrire.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { TICKS_PER_MINUTE, TICK_RATE } from '../core/types';
import type { GameData, ItemId, WorldState } from '../core/types';
import { STRIP_VAR, TOOLBAR_HEIGHT_PX, TOUCH_TARGET_PX, Z_FEEDBACK, Z_TOOLBAR } from './layout';
import { formatDelay } from './orders';

export interface MarketHandle {
  /** Menu ouvert par la case du solde : on y ajoute les indicateurs (énergie F2.2…). */
  readonly hud: HTMLElement;
  /** La petite case toujours visible (cible des pièces qui volent). */
  readonly box: HTMLElement;
  /** À chaque image : ne touche au DOM que si le solde ou les cours ont changé. */
  update(): void;
  destroy(): void;
}

/** Une ligne du panneau Marché. */
export interface MarketRow {
  item: ItemId;
  name: string;
  /** Prix de vente actuel, or. */
  price: number;
  /** Tendance depuis la cotation précédente. */
  arrow: '▲' | '▼' | '=';
  /** Variation en % (entier signé) depuis la cotation précédente. */
  pct: number;
  /** Courbe en caractères blocs, du plus ancien au plus récent. */
  spark: string;
}

/** Entier avec espaces fines comme séparateurs de milliers (indépendant de la locale). */
export function formatGold(n: number): string {
  const digits = String(Math.trunc(Math.abs(n)));
  let out = '';
  for (let i = 0; i < digits.length; i += 1) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ' ';
    out += digits[i];
  }
  return `${n < 0 ? '−' : ''}${out} or`;
}

const BARS = '▁▂▃▄▅▆▇█';

/** Courbe en caractères blocs (min → ▁, max → █ ; série plate → ▄). */
export function sparkline(values: readonly number[]): string {
  if (values.length === 0) return '';
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  let out = '';
  for (const v of values) {
    out += hi === lo ? BARS[3] : BARS[Math.round(((v - lo) / (hi - lo)) * (BARS.length - 1))];
  }
  return out;
}

/** Lignes du panneau : objets découverts, dans l'ordre des données. */
export function marketRows(world: Readonly<WorldState>, data: Readonly<GameData>): MarketRow[] {
  const rows: MarketRow[] = [];
  for (const it of data.items) {
    const q = world.market.quotes[it.id];
    if (q === undefined) continue;
    const h = q.history;
    const prev = h.length >= 2 ? (h[h.length - 2] as number) : q.price;
    const last = h.length >= 1 ? (h[h.length - 1] as number) : q.price;
    const pct = prev > 0 ? Math.round(((q.price - prev) * 100) / prev) : 0;
    const arrow = q.price > prev ? '▲' : q.price < prev ? '▼' : '=';
    rows.push({ item: it.id, name: it.name, price: q.price, arrow, pct, spark: sparkline(last === q.price ? h : [...h, q.price]) });
  }
  return rows;
}

const FONT = '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const PANEL_BG = 'rgba(95, 63, 34, 0.97)';
/** Ticks entre deux rafraîchissements du panneau ouvert (½ s). */
const PANEL_REFRESH_TICKS = 10;

/** Relevé de l'or gagné à un instant. */
export interface IncomeSample {
  tick: number;
  earned: number;
}

/** Or gagné par minute entre deux relevés ; les 10 premières secondes ne sont pas extrapolées. */
export function incomePerMinute(first: Readonly<IncomeSample>, last: Readonly<IncomeSample>): number {
  const span = Math.max(last.tick - first.tick, 10 * TICK_RATE);
  return Math.round(((last.earned - first.earned) * TICKS_PER_MINUTE) / span);
}

/** « 📰 Chantier en ville · Planche +50 % · 1:30 », ou null sans nouvelle. */
export function newsText(world: Readonly<WorldState>, data: Readonly<GameData>): string | null {
  const news = world.news?.current;
  if (!news) return null;
  const name = data.items.find((i) => i.id === news.item)?.name ?? news.item;
  return `📰 ${news.title} · ${name} +${news.bonusPct} % · ${formatDelay(news.endTick - world.tick)}`;
}

export function initMarket(
  host: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  notify: (text: string) => void = () => {},
): MarketHandle {
  const listeners: Array<{ el: HTMLElement; fn: () => void }> = [];
  const button = (label: string, onPress: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    Object.assign(b.style, {
      minWidth: `${TOUCH_TARGET_PX}px`,
      minHeight: `${TOUCH_TARGET_PX}px`,
      padding: '0 14px',
      border: '2px solid #3d2a14',
      borderRadius: '10px',
      font: FONT,
      color: '#14161b',
      background: '#e8a33d',
      touchAction: 'manipulation',
      cursor: 'pointer',
    } satisfies Partial<CSSStyleDeclaration>);
    b.addEventListener('click', onPress);
    listeners.push({ el: b, fn: onPress });
    return b;
  };

  // Une petite case (solde) ouvre le menu où vont tous les indicateurs.
  const box = document.createElement('div');
  box.dataset.forgeHud = '';
  Object.assign(box.style, {
    position: 'fixed',
    left: 'calc(4px + env(safe-area-inset-left, 0px))',
    bottom: `calc(${TOOLBAR_HEIGHT_PX + 8}px + var(${STRIP_VAR}, 0px) + env(safe-area-inset-bottom, 0px))`,
    zIndex: Z_TOOLBAR,
    display: 'flex',
    flexDirection: 'column-reverse',
    alignItems: 'flex-start',
    gap: '4px',
    font: FONT,
    userSelect: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const hud = document.createElement('div');
  hud.dataset.forgeHudMenu = '';
  Object.assign(hud.style, {
    display: 'none',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: '6px',
    width: 'min(230px, calc(100vw - 24px))',
    maxHeight: '45vh',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    touchAction: 'pan-y',
    padding: '8px',
    boxSizing: 'border-box',
    borderRadius: '12px',
    border: '2px solid #3d2a14',
    background: PANEL_BG,
  } satisfies Partial<CSSStyleDeclaration>);

  const gold = document.createElement('div');
  gold.dataset.forgeGold = '';
  gold.setAttribute('role', 'status');
  gold.setAttribute('aria-label', 'Solde');
  Object.assign(gold.style, {
    padding: '6px 12px',
    borderRadius: '10px',
    color: '#ffd54a',
    pointerEvents: 'none',
  } satisfies Partial<CSSStyleDeclaration>);

  const panel = document.createElement('div');
  panel.dataset.forgeMarket = '';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Marché');
  Object.assign(panel.style, {
    position: 'fixed',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: Z_FEEDBACK,
    width: 'min(340px, calc(100vw - 32px))',
    maxHeight: '70vh',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    padding: '16px',
    borderRadius: '14px',
    border: '2px solid #3d2a14',
    boxSizing: 'border-box',
    font: FONT,
    color: '#e8e8e8',
    background: PANEL_BG,
    display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const title = document.createElement('p');
  title.textContent = 'Marché — prix de vente au comptoir';
  title.style.margin = '0 0 8px';
  const list = document.createElement('div');
  list.dataset.forgeMarketList = '';

  let open = false;
  let refreshedAt = -1;
  const refreshPanel = (): void => {
    refreshedAt = world.tick;
    const rows = marketRows(world, data);
    for (const c of [...list.children]) c.remove();
    if (rows.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'Aucun objet découvert. Produisez, puis vendez au comptoir de vente.';
      list.appendChild(empty);
      return;
    }
    for (const r of rows) {
      const row = document.createElement('div');
      row.dataset.forgeMarketRow = r.item;
      Object.assign(row.style, {
        display: 'grid',
        gridTemplateColumns: '1fr auto',
        gap: '0 8px',
        minHeight: `${TOUCH_TARGET_PX}px`,
        alignItems: 'center',
        borderTop: '1px solid rgba(255, 255, 255, 0.15)',
      } satisfies Partial<CSSStyleDeclaration>);
      const name = document.createElement('span');
      name.textContent = r.name;
      const price = document.createElement('span');
      price.textContent = `${formatGold(r.price)} ${r.arrow} ${r.pct > 0 ? '+' : ''}${r.pct} %`;
      price.style.color = r.arrow === '▲' ? '#8fe388' : r.arrow === '▼' ? '#ff9b8a' : '#e8e8e8';
      const spark = document.createElement('span');
      spark.textContent = r.spark;
      spark.setAttribute('aria-hidden', 'true');
      Object.assign(spark.style, { gridColumn: '1 / 3', letterSpacing: '1px', color: '#ffd54a' } satisfies Partial<CSSStyleDeclaration>);
      row.appendChild(name);
      row.appendChild(price);
      row.appendChild(spark);
      list.appendChild(row);
    }
  };
  const setOpen = (next: boolean): void => {
    open = next;
    panel.style.display = open ? 'block' : 'none';
    if (open) refreshPanel();
  };
  const close = button('Fermer', () => setOpen(false));
  close.style.marginTop = '8px';
  panel.appendChild(title);
  panel.appendChild(list);
  panel.appendChild(close);

  const marketButton = button('Marché', () => setOpen(!open));
  marketButton.setAttribute('aria-label', 'Ouvrir le marché');
  const income = document.createElement('div');
  income.dataset.forgeIncome = '';
  Object.assign(income.style, {
    display: 'none',
    padding: '2px 10px',
    borderRadius: '8px',
    color: '#8fe388',
    background: 'rgba(20, 22, 27, 0.82)',
    pointerEvents: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const newsButton = button('', () => setOpen(!open));
  newsButton.dataset.forgeNews = '';
  Object.assign(newsButton.style, { display: 'none', background: '#ffd54a', maxWidth: 'min(70vw, 320px)' } satisfies Partial<CSSStyleDeclaration>);

  let menuOpen = false;
  const setMenu = (next: boolean): void => {
    menuOpen = next;
    hud.style.display = next ? 'flex' : 'none';
    toggle.setAttribute('aria-expanded', String(next));
  };
  const toggle = button('', () => setMenu(!menuOpen));
  toggle.dataset.forgeHudToggle = '';
  toggle.setAttribute('aria-label', 'Menu');
  Object.assign(toggle.style, { display: 'flex', alignItems: 'center', gap: '2px', padding: '0 10px', background: 'rgba(20, 22, 27, 0.85)' } satisfies Partial<CSSStyleDeclaration>);
  const burger = document.createElement('span');
  burger.textContent = '☰';
  burger.style.color = '#f3e3c3';
  toggle.appendChild(burger);
  toggle.appendChild(gold);
  // Choisir une entrée referme le menu ; « Annuler » le garde ouvert (répétable).
  const closeOnChoice = (e?: Event): void => {
    const picked = (e?.target as Element | null | undefined)?.closest?.('button');
    if (picked && !picked.hasAttribute('data-forge-undo')) setMenu(false);
  };
  hud.addEventListener('click', closeOnChoice);
  listeners.push({ el: hud, fn: closeOnChoice });

  hud.appendChild(income);
  hud.appendChild(marketButton);
  hud.appendChild(newsButton);
  box.appendChild(toggle);
  box.appendChild(hud);
  host.appendChild(box);
  host.appendChild(panel);

  let shownGold = -1;
  let shownIncome = 0;
  let shownNews: string | null = null;
  let newsEnd = world.news?.current?.endTick ?? 0;
  // Un relevé par seconde sur la dernière minute.
  const samples: IncomeSample[] = [];
  const update = (): void => {
    const last = samples[samples.length - 1];
    if (last === undefined || world.tick - last.tick >= TICK_RATE) {
      const now = { tick: world.tick, earned: world.stats?.earned ?? 0 };
      samples.push(now);
      while (samples.length > 1 && now.tick - samples[0]!.tick > TICKS_PER_MINUTE) samples.shift();
      const rate = incomePerMinute(samples[0]!, now);
      if (rate !== shownIncome) {
        shownIncome = rate;
        income.textContent = `+${formatGold(rate)} / min`;
        income.style.display = rate > 0 ? 'block' : 'none';
      }
    }
    const news = newsText(world, data);
    if (news !== shownNews) {
      shownNews = news;
      newsButton.textContent = news ?? '';
      newsButton.style.display = news === null ? 'none' : 'block';
      const end = world.news?.current?.endTick ?? 0;
      if (news !== null && end !== newsEnd) notify(news);
      newsEnd = end || newsEnd;
    }
    if (world.gold !== shownGold) {
      shownGold = world.gold;
      gold.textContent = formatGold(world.gold);
    }
    if (open && (world.tick - refreshedAt >= PANEL_REFRESH_TICKS || world.tick < refreshedAt)) refreshPanel();
  };
  update();

  return {
    hud,
    box: toggle,
    update,
    destroy: () => {
      for (const { el, fn } of listeners) el.removeEventListener('click', fn);
      listeners.length = 0;
      box.remove();
      panel.remove();
    },
  };
}
