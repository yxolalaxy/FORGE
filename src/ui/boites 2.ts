/**
 * Écran des boîtes : inventaire par palier, boîte gratuite, bouton « Taux de drop »
 * (taux calculés par la simulation + pitié) et écran d'ouverture (attente, roulette
 * dessinée par src/render/ avec son bouton « Passer », puis butin révélé). Le butin
 * est décidé par la simulation avant l'animation : l'écran ne fait que le montrer. Lit une vue (`BoxView`) ; émet des commandes.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { BOX_CATEGORIES } from '../core/types';
import type { BoxCategory, BoxDrop, BoxView, Command, GameData } from '../core/types';
import { boxImg, glowImg, iconText, skinButton, withImage } from './artwork';
import { TOUCH_TARGET_PX, Z_SCREEN } from './layout';

export interface BoitesHandle {
  open(): void;
  close(): void;
  isOpen(): boolean;
  /** À chaque image : rafraîchit le bouton et l'écran ouvert. */
  update(): void;
  destroy(): void;
}

export const CATEGORY_LABELS: Readonly<Record<BoxCategory, string>> = {
  or: '💰 Or',
  objets: '📦 Objets',
  pieces: '🔩 Pièces rares',
  consommables: '🧪 Consommables',
  fragments: '📜 Fragments de plan',
  personnage: '🧑‍✈️ Fragments de personnage',
};

const FONT = '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** « 55 % », « 0,01 % » : deux décimales sous 1 %, une sous 10 %, sinon entier. */
export function ratePct(rate: number): string {
  const pct = rate * 100;
  const digits = pct === 0 || pct >= 10 ? 0 : pct < 1 ? 2 : 1;
  return `${pct.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: digits })} %`;
}

/** « 59:03 » ou « 1:02:03 » (arrondi au-dessus). */
export function countdownText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number): string => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** Délai d'ouverture lisible : « immédiat », « 10 s », « 5 min », « 2 h ». */
export function delayText(seconds: number): string {
  if (seconds <= 0) return 'immédiat';
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  return `${Math.round((seconds / 3600) * 10) / 10} h`.replace('.', ',');
}

/** Une ligne de butin, avec les noms des données. */
export function dropText(d: Readonly<BoxDrop>, data: Readonly<GameData>): string {
  switch (d.categorie) {
    case 'or':
      return `💰 +${d.quantite.toLocaleString('fr-FR')} or`;
    case 'objets': {
      const i = data.items.find((x) => x.id === d.id);
      return `${i?.emoji ?? '📦'} ${d.quantite} × ${i?.name ?? d.id}`;
    }
    case 'pieces': {
      const p = data.pieces?.find((x) => x.id === d.id);
      return `${p?.icone ?? '🔩'} ${d.quantite} × ${p?.nom ?? d.id}`;
    }
    case 'consommables': {
      const site = d.site === 'mine' ? data.gemmes : data.peche;
      const c = site?.balance.consommables?.find((x) => x.id === d.id);
      return `${c?.icone ?? '🧪'} ${d.quantite} × ${c?.nom ?? d.id}`;
    }
    case 'fragments':
      return `📜 Fragment de plan : −${d.pct} % (${data.research.find((r) => r.id === d.recherche)?.name ?? d.recherche})`;
    case 'personnage': {
      const c = data.personnages?.find((x) => x.id === d.id);
      return `${c?.emoji ?? '🧑‍✈️'} ${d.fragments} fragment${d.fragments > 1 ? 's' : ''} · ${c?.nom ?? d.id}`;
    }
  }
}

function el(tag: string, style: Partial<CSSStyleDeclaration> = {}, text = ''): HTMLElement {
  const node = document.createElement(tag);
  Object.assign(node.style, style);
  node.textContent = text;
  return node;
}

export function initBoites(
  host: HTMLElement,
  hud: HTMLElement,
  view: () => BoxView,
  data: Readonly<GameData>,
  emit: (cmd: Command) => void,
  revision: () => number,
  now: () => number = Date.now,
  /** Joue la roulette du butin (rendu) ; renvoie « Passer ». Absent : le butin s'affiche tout de suite. */
  play?: (palier: string, drops: BoxDrop[], done: () => void) => () => void,
): BoitesHandle {
  let visible = false;
  let shown = -1;
  /** Palier dont on affiche les taux (null : fermé). */
  let ratesFor: string | null = null;
  /** Butin déjà montré (clé du « dernier » vu) ; le butin décidé pendant la session s'affiche une fois. */
  let seen = JSON.stringify(view().dernier);
  let reveal: { palier: string; drops: BoxDrop[]; key: string } | null = null;
  /** Roulette en cours : l'écran est masqué (la roulette est dessinée sur le canvas), seul « Passer » reste. */
  let rolling = false;
  let skipRoulette: () => void = () => {};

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
  screen.dataset.forgeBoxes = '';
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-label', 'Les boîtes');
  const header = el('div', { padding: '10px 12px', textAlign: 'center', fontSize: '18px' }, '🎁 Les boîtes');
  const content = el('div', { flex: '1', overflowY: 'auto', touchAction: 'pan-y', padding: '0 12px', display: 'flex', flexDirection: 'column', gap: '10px' });
  const footer = el('div', { padding: '8px 12px' });
  screen.append(header, content, footer);

  const button = (label: string, style: Partial<CSSStyleDeclaration>, onPress: () => void, enabled = true): HTMLButtonElement => {
    const b = el('button', {
      minHeight: `${TOUCH_TARGET_PX}px`,
      border: 'none',
      borderRadius: '10px',
      font: 'inherit',
      color: '#14161b',
      background: enabled ? '#e8a33d' : '#4a4f5c',
      touchAction: 'manipulation',
      cursor: enabled ? 'pointer' : 'default',
      padding: '0 10px',
      ...style,
    }, label) as HTMLButtonElement;
    b.type = 'button';
    b.disabled = !enabled;
    b.addEventListener('click', onPress);
    if (enabled && style.background === undefined) skinButton(b);
    return b;
  };
  const close = (): void => {
    visible = false;
    ratesFor = null;
    screen.style.display = 'none';
  };
  footer.appendChild(button('Fermer', { width: '100%' }, close));
  host.appendChild(screen);

  // Pendant la roulette : un voile transparent avec « Passer » en bas.
  const rollBar = el('div', { position: 'fixed', left: '0', right: '0', bottom: '0', zIndex: String(Number(Z_SCREEN) + 1), display: 'none', padding: '12px', paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box' });
  rollBar.dataset.forgeBoxRoll = '';
  host.appendChild(rollBar);

  // Bouton dans la colonne d'indicateurs.
  const hudButton = button('', { padding: '0 14px', border: '2px solid #3d2a14', background: '#f3e3c3' }, () => handle.open());
  hudButton.dataset.forgeBoxesButton = '';
  const hudLabel = (n: number): void => iconText(hudButton, 'box', `Boîtes${n > 0 ? ` (${n})` : ''}`, '🎁 ', 24);
  hudLabel(0);
  hud.appendChild(hudButton);
  let badge = '';

  /** Zone vivante : compte à rebours et animation (mise à jour à chaque image sans tout redessiner). */
  const timer = el('div', { textAlign: 'center', fontSize: '16px' });
  const chest = el('div', { fontSize: '72px', textAlign: 'center' });

  const tierOf = (v: BoxView, id: string) => v.paliers.find((t) => t.id === id);

  const ratesPanel = (v: BoxView, id: string): HTMLElement => {
    const t = tierOf(v, id)!;
    const box = el('div', { border: `3px solid ${t.couleur}`, borderRadius: '12px', padding: '10px', background: '#262a33' });
    box.dataset.forgeBoxRates = id;
    box.appendChild(withImage(el('div', { fontSize: '16px', marginBottom: '4px' }, `${boxImg(id, false, 1) ? '' : `${t.icone} `}${t.nom} : taux de drop`), boxImg(id, false, 40)));
    box.appendChild(el('div', { fontWeight: '400', color: '#9aa0ab', marginBottom: '6px' }, `${t.tirages[0] === t.tirages[1] ? t.tirages[0] : `${t.tirages[0]} à ${t.tirages[1]}`} tirages par boîte`));
    for (const k of BOX_CATEGORIES) {
      const row = el('div', { display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontWeight: '400' });
      row.append(el('span', {}, CATEGORY_LABELS[k]), el('span', { color: t.taux[k] === 0 ? '#6b7080' : '#e8e8e8' }, ratePct(t.taux[k])));
      row.dataset.forgeBoxRate = k;
      box.appendChild(row);
    }
    const p = v.pitie;
    const left = Math.max(0, p.garantie - p.actuelle);
    box.appendChild(el('div', { marginTop: '8px' }, `Pitié : ${p.actuelle} / ${p.garantie} ouvertures sans personnage`));
    const bar = el('div', { height: '8px', borderRadius: '4px', background: '#3a3f4b', overflow: 'hidden', margin: '4px 0' });
    bar.appendChild(el('div', { height: '100%', width: `${p.garantie === 0 ? 0 : Math.min(100, (100 * p.actuelle) / p.garantie)}%`, background: t.couleur }));
    box.appendChild(bar);
    box.appendChild(el('div', { fontWeight: '400', color: '#9aa0ab' }, `Au-delà de ${p.seuil} ouvertures, les fragments de personnage deviennent plus fréquents ; garantis dans ${left} ouverture${left > 1 ? 's' : ''}.`));
    box.appendChild(button('Fermer les taux', { width: '100%', marginTop: '8px', background: '#4a4f5c', color: '#e8e8e8' }, () => {
      ratesFor = null;
      render();
    }));
    return box;
  };

  const revealPanel = (r: NonNullable<typeof reveal>, v: BoxView): HTMLElement => {
    const t = tierOf(v, r.palier);
    const box = el('div', { border: `3px solid ${t?.couleur ?? '#e8a33d'}`, borderRadius: '12px', padding: '14px', background: '#262a33', textAlign: 'center' });
    box.dataset.forgeBoxReveal = '';
    const openImg = boxImg(r.palier, true, 112);
    if (openImg) {
      const holder = el('div', { textAlign: 'center', position: 'relative', height: '112px' });
      const glow = glowImg(200);
      if (glow) holder.appendChild(glow);
      openImg.style.position = 'relative';
      holder.appendChild(openImg);
      box.appendChild(holder);
    }
    else box.appendChild(el('div', { fontSize: '48px' }, t?.icone ?? '🎁'));
    box.appendChild(el('div', { fontSize: '17px', marginBottom: '8px' }, `${t?.nom ?? 'Boîte'} ouverte !`));
    r.drops.forEach((d, i) => {
      // Les lots apparaissent l'un après l'autre.
      const line = el('div', { padding: '6px', margin: '4px 0', borderRadius: '8px', background: '#2c303a', opacity: '0', transition: 'opacity 0.4s', transitionDelay: `${0.35 * (i + 1)}s` }, dropText(d, data));
      line.dataset.forgeBoxDrop = d.categorie;
      box.appendChild(line);
      requestAnimationFrame(() => requestAnimationFrame(() => (line.style.opacity = '1')));
    });
    box.appendChild(button('Super !', { width: '100%', marginTop: '10px' }, () => {
      seen = r.key;
      reveal = null;
      render();
    }));
    return box;
  };

  const opening = (v: BoxView): HTMLElement => {
    const o = v.ouverture!;
    const t = tierOf(v, o.palier);
    const box = el('div', { border: `3px solid ${t?.couleur ?? '#e8a33d'}`, borderRadius: '12px', padding: '14px', background: '#262a33' });
    box.dataset.forgeBoxOpening = '';
    box.appendChild(el('div', { textAlign: 'center', fontSize: '16px' }, `${t?.nom ?? 'Boîte'} : ouverture en cours`));
    box.append(chest, timer);
    const chestImg = boxImg(o.palier, false, 128);
    if (chestImg) {
      const glow = glowImg(220);
      const holder = el('div', { position: 'relative', display: 'inline-block', width: '128px', height: '128px' });
      if (glow) holder.appendChild(glow);
      holder.appendChild(chestImg);
      chestImg.style.position = 'relative';
      chest.replaceChildren(holder);
    }
    else chest.textContent = t?.icone ?? '🎁';
    box.appendChild(el('div', { textAlign: 'center', fontWeight: '400', color: '#9aa0ab', marginTop: '6px' }, 'Le contenu est déjà décidé. Tu peux fermer le jeu : il sera donné à la fin.'));
    return box;
  };

  const startRoulette = (r: NonNullable<typeof reveal>): void => {
    rolling = true;
    screen.style.display = 'none';
    rollBar.style.display = 'block';
    rollBar.replaceChildren(button('Passer', { width: '100%', background: '#4a4f5c', color: '#e8e8e8' }, () => skipRoulette()));
    let finished = false;
    skipRoulette = play!(r.palier, r.drops, () => {
      if (finished) return;
      finished = true;
      rolling = false;
      skipRoulette = () => {};
      rollBar.style.display = 'none';
      if (visible) {
        screen.style.display = 'flex';
        refresh();
      }
    });
  };

  const render = (): void => {
    const v = view();
    const key = JSON.stringify(v.dernier);
    if (v.dernier !== null && key !== seen && reveal === null && v.ouverture === null) {
      reveal = { palier: v.dernier.palier, drops: v.dernier.drops, key };
      if (play !== undefined && !rolling) startRoulette(reveal);
    }
    const nodes: HTMLElement[] = [];
    if (reveal !== null) nodes.push(revealPanel(reveal, v));
    if (v.ouverture !== null) nodes.push(opening(v));
    // Boîte gratuite.
    const g = v.gratuit;
    const free = el('div', { border: '2px solid #3a3f4b', borderRadius: '12px', padding: '10px', background: '#262a33' });
    free.dataset.forgeBoxFree = '';
    const gt = tierOf(v, g.palier);
    free.appendChild(withImage(el('div', {}, `${boxImg(g.palier, false, 1) ? '' : `${gt?.icone ?? '🎁'} `}Boîte gratuite : ${g.disponibles} / ${g.plafond} en attente`), boxImg(g.palier, false, 40)));
    free.appendChild(button(g.disponibles > 0 ? `Prendre ${g.disponibles} boîte${g.disponibles > 1 ? 's' : ''}` : 'Rien à prendre', { width: '100%', marginTop: '6px' }, () => emit({ type: 'claimFreeBox' }), g.disponibles > 0));
    nodes.push(free);
    // Inventaire.
    for (const t of v.paliers) {
      const row = el('div', { border: `3px solid ${t.couleur}`, borderRadius: '12px', padding: '10px', background: '#262a33', opacity: t.possedees > 0 ? '1' : '0.6' });
      row.dataset.forgeBoxTier = t.id;
      row.appendChild(withImage(el('div', { fontSize: '17px' }, `${boxImg(t.id, false, 1) ? '' : `${t.icone} `}${t.nom} × ${t.possedees}`), boxImg(t.id, false, 48)));
      row.appendChild(el('div', { fontWeight: '400', color: '#9aa0ab' }, `Ouverture : ${delayText(t.delai)}`));
      const actions = el('div', { display: 'flex', gap: '6px', marginTop: '6px' });
      const openBtn = button('Ouvrir', { flex: '1 1 0' }, () => emit({ type: 'openBox', palier: t.id, now: now() }), t.possedees > 0 && v.ouverture === null);
      openBtn.dataset.forgeBoxOpen = t.id;
      const ratesBtn = button('Taux de drop', { flex: '1 1 0', background: '#4a4f5c', color: '#e8e8e8' }, () => {
        ratesFor = ratesFor === t.id ? null : t.id;
        render();
      });
      ratesBtn.dataset.forgeBoxRatesButton = t.id;
      actions.append(openBtn, ratesBtn);
      row.appendChild(actions);
      nodes.push(row);
      if (ratesFor === t.id) nodes.push(ratesPanel(v, t.id));
    }
    content.replaceChildren(...nodes);
    live(v);
  };

  /** Compte à rebours, animation de la boîte et pastille du bouton (appelé à chaque image). */
  const live = (v: BoxView): void => {
    const t = now();
    if (v.ouverture !== null) {
      timer.textContent = countdownText(v.ouverture.fin - t);
      const phase = (t % 700) / 700;
      chest.style.transform = `rotate(${Math.sin(phase * Math.PI * 2) * 10}deg) scale(${1 + 0.05 * Math.sin(phase * Math.PI * 4)})`;
    }
  };

  const refresh = (): void => {
    shown = revision();
    render();
  };

  const handle: BoitesHandle = {
    open: () => {
      visible = true;
      screen.style.display = 'flex';
      refresh();
    },
    close,
    isOpen: () => visible,
    update: () => {
      const v = view();
      const n = v.paliers.reduce((s, p) => s + p.possedees, 0) + v.gratuit.disponibles;
      const next = `Boîtes${n > 0 ? ` (${n})` : ''}`;
      if (next !== badge) {
        badge = next;
        hudLabel(n);
      }
      if (!visible || rolling) return;
      if (revision() !== shown || (v.ouverture === null && reveal === null && JSON.stringify(v.dernier) !== seen)) refresh();
      else live(v);
      // Fin d'ouverture : la boîte attend la prochaine horloge, rien à faire ici.
    },
    destroy: () => {
      screen.remove();
      rollBar.remove();
      hudButton.remove();
    },
  };
  return handle;
}
