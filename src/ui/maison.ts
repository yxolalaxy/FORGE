/**
 * La maison du naufragé (ile.md, étape 12) : écran plein des trouvailles, un
 * onglet « Journal » puis un par ère (ou glisser), vitrines sur 4 colonnes triées par rareté.
 * Onglets et fermeture en bas, à portée du pouce. Lit le monde sans l'écrire.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { exposedCount, RARETES, showcaseComplete, TICK_RATE } from '../core/types';
import type { Command, GameData, SiteLegendDef, TrouvailleDef, WorldState } from '../core/types';
import { TOUCH_TARGET_PX, Z_SCREEN } from './layout';
import { packIcon } from '../assets/packImages';

/** Glissement horizontal minimal pour changer d'onglet (px CSS). */
const SWIPE_PX = 50;
const ACTION_STYLE: Partial<CSSStyleDeclaration> = {
  width: 'min(280px, 100%)',
  marginTop: '12px',
  border: 'none',
  borderRadius: '10px',
  font: 'inherit',
  color: '#14161b',
  background: '#e8a33d',
  touchAction: 'manipulation',
  cursor: 'pointer',
};
const FONT = '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export interface MaisonHandle {
  open(): void;
  close(): void;
  /** À chaque image : rafraîchit l'écran ouvert si une trouvaille arrive. */
  update(): void;
  destroy(): void;
}

/** Les vitrines d'une ère (objets seulement), de la plus commune à la plus rare. */
export function showcases(data: Readonly<GameData>, era: string): TrouvailleDef[] {
  return (data.trouvailles ?? [])
    .filter((t) => t.type === 'objet' && t.ere === era)
    .sort((a, b) => RARETES.indexOf(a.rarete) - RARETES.indexOf(b.rarete));
}

/** Prises légendaires de la mine et du port, et celles déjà trouvées. */
export function legendShowcase(world: Readonly<WorldState>, data: Readonly<GameData>): Array<{ def: SiteLegendDef; found: boolean }> {
  const found = new Set([...(world.gemmes?.legendes ?? []), ...(world.peche?.legendes ?? [])]);
  return [...(data.gemmes?.legendaires ?? []), ...(data.peche?.legendaires ?? [])].map((def) => ({ def, found: found.has(def.id) }));
}

/** Les pages du journal, dans l'ordre des données. */
export function journalPages(data: Readonly<GameData>): TrouvailleDef[] {
  return (data.trouvailles ?? []).filter((t) => t.type === 'page');
}

export function collectionCount(world: Readonly<WorldState>, data: Readonly<GameData>): { found: number; total: number } {
  const all = (data.trouvailles ?? []).filter((t) => t.type === 'objet');
  return { found: all.filter((t) => (world.trouvailles?.[t.id] ?? 0) > 0).length, total: all.length };
}

/** « ✅ Vitrine complète : … » ou ce que rapportera la vitrine de l'ère ; '' sans bonus. */
export function bonusText(world: Readonly<WorldState>, data: Readonly<GameData>, era: string): string {
  const bonus = data.trouvaillesBalance?.bonusVitrine[era];
  if (bonus === undefined) return '';
  return showcaseComplete(world, data, era) ? `✅ Vitrine complète : ${bonus.libelle}` : `🔒 Vitrine complète → ${bonus.libelle}`;
}

/** « Ruine · parcelle 1-10, après 12 min de jeu » (carte Tiled : « … · La Côte, zone 12, … »). */
export function discoveryText(world: Readonly<WorldState>, data: Readonly<GameData>, id: string): string {
  const d = world.decouvertes?.[id];
  const island = data.island;
  // Parcelle −1 : donnée par le mode admin.
  if (d === undefined || island === undefined || d.parcelle < 0) return '';
  const minutes = Math.floor(d.date / TICK_RATE / 60);
  const time = minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
  if (data.map !== undefined) {
    const type = data.map.speciales.find((s) => s.zone === d.parcelle)?.type;
    const name = type ? island.noms?.[type] : undefined;
    const region = data.map.regions[data.map.zoneRegion[d.parcelle] ?? -1]?.nom ?? 'au large';
    return `${name ? `${name} · ` : ''}${region}, zone ${d.parcelle + 1}, après ${time} de jeu`;
  }
  return `zone ${d.parcelle + 1}, après ${time} de jeu`;
}

function el(tag: string, style: Partial<CSSStyleDeclaration> = {}, text = ''): HTMLElement {
  const node = document.createElement(tag);
  Object.assign(node.style, style);
  node.textContent = text;
  return node;
}

function clear(node: HTMLElement): void {
  for (const child of Array.from(node.children)) child.remove();
}

export function initMaison(
  host: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  emit: (cmd: Command) => void = () => {},
  /** « Exposer » : l'appelant ferme l'écran et attend le tap qui pose le socle. */
  expose: (id: string) => void = () => {},
): MaisonHandle {
  const colorOf = (t: TrouvailleDef): string => data.trouvaillesBalance?.raretes[t.rarete].couleur ?? '#b8bcc2';
  // Onglet 0 : le journal ; puis les ères. On ouvre sur la première ère.
  let tab = 2;
  let visible = false;
  let signature = 0;
  let swipeFrom: number | null = null;

  const screen = el('div', {
    position: 'fixed',
    inset: '0',
    zIndex: Z_SCREEN,
    display: 'none',
    flexDirection: 'column',
    boxSizing: 'border-box',
    paddingTop: 'env(safe-area-inset-top, 0px)',
    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
    font: FONT,
    color: '#e8e8e8',
    background: '#1d2027',
    userSelect: 'none',
  });
  screen.dataset.forgeHouse = '';
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-label', 'La maison');

  const header = el('div', { padding: '10px 12px', textAlign: 'center', fontSize: '18px' });
  // pan-y : le navigateur garde le défilement vertical, le glissement horizontal nous revient.
  const content = el('div', { flex: '1', overflowY: 'auto', touchAction: 'pan-y', padding: '0 12px' });
  const grid = el('div', { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' });
  content.appendChild(grid);
  const bonus = el('div', { padding: '8px 12px 0', textAlign: 'center' });
  bonus.dataset.forgeHouseBonus = '';
  const tabs = el('div', { display: 'flex', gap: '6px', padding: '8px 12px 0' });
  const footer = el('div', { padding: '8px 12px' });
  const listeners: Array<() => void> = [];
  const listen = (node: HTMLElement, type: string, fn: (e: PointerEvent) => void): void => {
    node.addEventListener(type, fn as EventListener);
    listeners.push(() => node.removeEventListener(type, fn as EventListener));
  };
  const button = (label: string, style: Partial<CSSStyleDeclaration>, onPress: () => void): HTMLElement => {
    const b = el('button', {
      minHeight: `${TOUCH_TARGET_PX}px`,
      border: 'none',
      borderRadius: '10px',
      font: 'inherit',
      color: '#e8e8e8',
      background: '#2c303a',
      touchAction: 'manipulation',
      cursor: 'pointer',
      ...style,
    }, label);
    b.setAttribute('type', 'button');
    b.addEventListener('click', onPress);
    return b;
  };

  const detail = el('div', {
    position: 'absolute',
    inset: '0',
    display: 'none',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    boxSizing: 'border-box',
    textAlign: 'center',
    whiteSpace: 'pre-line',
    background: 'rgba(20, 22, 27, 0.97)',
  });
  detail.dataset.forgeHouseDetail = '';
  const closeDetail = (): void => {
    detail.style.display = 'none';
  };
  listen(detail, 'click', closeDetail);

  const showDetail = (t: TrouvailleDef): void => {
    clear(detail);
    const rarity = data.trouvaillesBalance?.raretes[t.rarete].nom ?? t.rarete;
    const picture = el('div', { fontSize: '96px', lineHeight: '1.2' });
    picture.appendChild(packIcon('collection', t.id, t.icone, '128px'));
    detail.appendChild(picture);
    detail.appendChild(el('div', { fontSize: '22px', margin: '8px 0' }, t.nom));
    detail.appendChild(el('div', { color: colorOf(t) }, rarity));
    detail.appendChild(el('div', { margin: '16px 0', fontWeight: '400', fontSize: '16px' }, t.anecdote));
    detail.appendChild(el('div', { color: '#9aa0ab' }, discoveryText(world, data, t.id)));
    const n = world.trouvailles?.[t.id] ?? 0;
    const shown = exposedCount(world, t.id);
    const action = (label: string, key: string, onPress: () => void): void => {
      const b = el('button', { ...ACTION_STYLE, minHeight: `${TOUCH_TARGET_PX}px` }, label);
      b.setAttribute('type', 'button');
      b.dataset.forgeHouseAction = key;
      // Recréés à chaque fiche : l'écouteur part avec le bouton.
      b.addEventListener('click', onPress);
      detail.appendChild(b);
    };
    if (t.type === 'objet' && n > shown) action('Exposer', 'expose', () => expose(t.id));
    else if (shown > 0) detail.appendChild(el('div', { marginTop: '16px', color: '#9aa0ab' }, 'Exposée sur la carte'));
    const gift = data.trouvaillesBalance?.raretes[t.rarete].don;
    if (gift !== undefined && n > 1 && n - 1 >= shown) {
      const gain = Object.entries(gift).map(([id, k]) => `+${k} ${data.pieces?.find((p) => p.id === id)?.icone ?? id}`).join(' ');
      action(`Donner un doublon (${gain})`, 'gift', () => emit({ type: 'giveDuplicate', id: t.id }));
    }
    detail.style.display = 'flex';
  };

  const cell = (t: TrouvailleDef): HTMLElement => {
    const n = world.trouvailles?.[t.id] ?? 0;
    const b = button('', { aspectRatio: '1', padding: '0', fontSize: '36px', border: `3px solid ${n > 0 ? colorOf(t) : '#3a3f4b'}` }, () => {
      if (n > 0) showDetail(t);
    });
    b.dataset.forgeShowcase = t.id;
    b.setAttribute('aria-label', n > 0 ? t.nom : 'Trouvaille inconnue');
    const icon = packIcon('collection', t.id, t.icone, '80%');
    if (n === 0) icon.style.filter = 'brightness(0)';
    b.appendChild(icon);
    if (n > 1) b.appendChild(el('span', { fontSize: '14px' }, `×${n}`));
    return b;
  };

  const page = (t: TrouvailleDef): HTMLElement => {
    const found = (world.trouvailles?.[t.id] ?? 0) > 0;
    const node = el('div', {
      padding: '14px 16px',
      borderRadius: '4px',
      font: '400 16px/1.6 Georgia, "Times New Roman", serif',
      textAlign: found ? 'left' : 'center',
      color: '#3b2f1e',
      background: '#efe3c4',
    }, found ? t.anecdote : '…');
    node.dataset.forgePage = t.id;
    return node;
  };

  /** Fragment du journal des Bâtisseurs : grisé tant qu'il n'est pas trouvé. */
  const fragment = (n: number, texte: string): HTMLElement => {
    const found = world.journal?.includes(n) === true;
    const node = el('div', {
      padding: '14px 16px',
      borderRadius: '4px',
      font: '400 16px/1.6 Georgia, "Times New Roman", serif',
      textAlign: found ? 'left' : 'center',
      color: found ? '#3b2f1e' : '#6b6f7a',
      background: found ? '#efe3c4' : '#2c303a',
    }, found ? texte : '…');
    node.dataset.forgeFragment = String(n);
    return node;
  };

  /** Vitrine des légendes (mine et port), après les ères, si les données en ont. */
  const hasLegends = legendShowcase(world, data).length > 0;
  const legendTab = data.eras.length + 2;
  const legendCell = (l: SiteLegendDef, found: boolean): HTMLElement => {
    const b = button('', { aspectRatio: '1', padding: '0', fontSize: '36px', border: `3px solid ${found ? '#ffb627' : '#3a3f4b'}` }, () => {
      if (!found) return;
      clear(detail);
      const picture = el('div', { fontSize: '96px', lineHeight: '1.2' });
      picture.appendChild(packIcon('sites', l.id, l.icone, '128px'));
      detail.appendChild(picture);
      detail.appendChild(el('div', { fontSize: '22px', margin: '8px 0' }, l.nom));
      detail.appendChild(el('div', { color: '#ffb627' }, 'Légendaire'));
      detail.appendChild(el('div', { margin: '16px 0', fontWeight: '400', fontSize: '16px' }, l.anecdote));
      detail.style.display = 'flex';
    });
    b.dataset.forgeLegend = l.id;
    b.setAttribute('aria-label', found ? l.nom : 'Légende inconnue');
    const icon = packIcon('sites', l.id, l.icone, '80%');
    if (!found) icon.style.filter = 'brightness(0)';
    b.appendChild(icon);
    return b;
  };

  const tabIds = ['journal', 'batisseurs', ...data.eras.map((e) => e.id), ...(hasLegends ? ['legendes'] : [])];
  const tabButtons = ['Journal', 'Bâtisseurs', ...data.eras.map((e) => e.name), ...(hasLegends ? ['Légendes'] : [])].map((name, i) => {
    const b = button(name, { flex: '1' }, () => show(i));
    b.dataset.forgeHouseTab = tabIds[i]!;
    tabs.appendChild(b);
    return b;
  });

  function show(next: number): void {
    tab = Math.min(data.eras.length + (hasLegends ? 2 : 1), Math.max(0, next));
    const { found, total } = collectionCount(world, data);
    header.textContent = `${found} / ${total} trouvailles`;
    tabButtons.forEach((b, i) => {
      b.style.background = i === tab ? '#e8a33d' : '#2c303a';
      b.style.color = i === tab ? '#14161b' : '#e8e8e8';
    });
    clear(grid);
    const era = tab === legendTab ? undefined : data.eras[tab - 2];
    bonus.textContent = era ? bonusText(world, data, era.id) : '';
    grid.style.gridTemplateColumns = era ? 'repeat(4, 1fr)' : '1fr';
    if (tab === legendTab) {
      const all = legendShowcase(world, data);
      header.textContent = `${all.filter((l) => l.found).length} / ${all.length} légendes de la mine et du port`;
      grid.style.gridTemplateColumns = 'repeat(4, 1fr)';
      for (const l of all) grid.appendChild(legendCell(l.def, l.found));
    } else if (tab === 1) {
      const all = data.quetes?.journal ?? [];
      header.textContent = `${all.filter((f) => world.journal?.includes(f.n)).length} / ${all.length} fragments des Bâtisseurs`;
      for (const f of all) grid.appendChild(fragment(f.n, f.texte));
    } else if (!era) for (const t of journalPages(data)) grid.appendChild(page(t));
    else for (const t of showcases(data, era.id)) grid.appendChild(cell(t));
  }

  const close = (): void => {
    visible = false;
    screen.style.display = 'none';
    closeDetail();
  };
  footer.appendChild(button('Fermer', { width: '100%', background: '#e8a33d', color: '#14161b' }, close));
  listen(content, 'pointerdown', (e) => {
    swipeFrom = e.clientX;
  });
  listen(content, 'pointerup', (e) => {
    const dx = swipeFrom === null ? 0 : e.clientX - swipeFrom;
    swipeFrom = null;
    if (Math.abs(dx) >= SWIPE_PX) show(tab + (dx < 0 ? 1 : -1));
  });

  for (const node of [header, content, bonus, tabs, footer, detail]) screen.appendChild(node);
  host.appendChild(screen);

  const total = (): number => Object.values(world.trouvailles ?? {}).reduce((sum, n) => sum + n, 0) + (world.gemmes?.legendes?.length ?? 0) + (world.peche?.legendes?.length ?? 0);

  return {
    open: () => {
      visible = true;
      signature = total();
      screen.style.display = 'flex';
      show(tab);
    },
    close,
    update: () => {
      if (!visible) return;
      const now = total();
      if (now === signature) return;
      signature = now;
      show(tab);
    },
    destroy: () => {
      for (const off of listeners) off();
      screen.remove();
    },
  };
}
