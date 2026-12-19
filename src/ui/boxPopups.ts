/**
 * FORGE — pop-ups des boîtes : « boîte gagnée » (commandes, convois, trouvailles,
 * marchand, boîtes gratuites) et accueil à la connexion (« des boîtes t'attendent »).
 * La logique (qui décide quoi dire) est pure ; le DOM ne fait qu'afficher une file.
 */
import type { BoxView } from '../core/types';
import { boxImg, skin, skinButton, withImage } from './artwork';
import { Z_SCREEN } from './layout';

export interface BoxPopup {
  title: string;
  lines: string[];
  /** Libellé du bouton qui mène à l'écran des boîtes. */
  action: string;
}

/** Ce que l'on possède : boîtes par palier et boîtes gratuites prêtes. */
export interface BoxSnapshot {
  owned: Record<string, number>;
  free: number;
}

export function snapshotOf(v: Readonly<BoxView>): BoxSnapshot {
  return { owned: Object.fromEntries(v.paliers.map((p) => [p.id, p.possedees])), free: v.gratuit.disponibles };
}

const label = (v: Readonly<BoxView>, id: string, n: number): string => {
  const t = v.paliers.find((p) => p.id === id);
  return `${t?.icone ?? '📦'} ${n} × ${t?.nom ?? id}`;
};

/** Accueil à la connexion : null si rien ne attend. */
export function welcomePopup(v: Readonly<BoxView>): BoxPopup | null {
  const lines = v.paliers.filter((p) => p.possedees > 0).map((p) => label(v, p.id, p.possedees));
  if (v.gratuit.disponibles > 0) lines.push(`🎁 ${v.gratuit.disponibles} boîte${v.gratuit.disponibles > 1 ? 's' : ''} gratuite${v.gratuit.disponibles > 1 ? 's' : ''} à récupérer`);
  return lines.length === 0 ? null : { title: '🎁 Des boîtes t’attendent !', lines, action: 'Aller au magasin' };
}

/** Pop-up des gains depuis `prev` (plusieurs boîtes de la même image sont réunies) ; null s'il n'y en a pas. */
export function gainPopup(prev: Readonly<BoxSnapshot>, v: Readonly<BoxView>): BoxPopup | null {
  const lines = v.paliers.flatMap((p) => {
    const gain = p.possedees - (prev.owned[p.id] ?? 0);
    return gain > 0 ? [label(v, p.id, gain)] : [];
  });
  const free = v.gratuit.disponibles - prev.free;
  if (free > 0) lines.push(`🎁 ${free} boîte${free > 1 ? 's' : ''} gratuite${free > 1 ? 's' : ''} prête${free > 1 ? 's' : ''}`);
  if (lines.length === 0) return null;
  return { title: lines.length === 1 && lines[0]!.startsWith('🎁') ? '🎁 Boîte gratuite !' : '🎁 Boîte gagnée !', lines, action: 'Ouvrir au magasin' };
}

export interface BoxPopupsHandle {
  /** À chaque image. `blocked` : menu de démarrage ouvert ou écran des boîtes déjà ouvert. */
  update(blocked: boolean): void;
  destroy(): void;
}

/** Attente avant l'accueil : laisse passer la première horloge (boîtes gratuites cumulées hors ligne). */
const WELCOME_DELAY_MS = 1500;

export function initBoxPopups(
  host: HTMLElement,
  view: () => BoxView,
  openShop: () => void,
  now: () => number = Date.now,
): BoxPopupsHandle {
  /** Début de l'attente : premier tick sans menu ouvert. */
  let started: number | null = null;
  let welcomed = false;
  let prev = snapshotOf(view());
  const queue: BoxPopup[] = [];

  const card = document.createElement('div');
  Object.assign(card.style, {
    position: 'fixed', left: '50%', top: '40%', transform: 'translate(-50%, -50%)', zIndex: String(Number(Z_SCREEN) + 1),
    display: 'none', flexDirection: 'column', gap: '8px', minWidth: '240px', maxWidth: 'calc(100vw - 32px)', padding: '14px 16px',
    boxSizing: 'border-box', borderRadius: '12px', border: '2px solid #3d2a14', background: '#f3e3c3', color: '#3d2a14',
    font: '600 15px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', boxShadow: '0 6px 24px rgba(0,0,0,0.5)', textAlign: 'center',
  } as Partial<CSSStyleDeclaration>);
  if (skin(card, 'panel_parchment', 16)) card.style.padding = '8px 10px';
  card.dataset.forgeBoxPopup = '';
  card.setAttribute('role', 'dialog');
  host.appendChild(card);

  const button = (text: string, primary: boolean, onPress: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.textContent = text;
    Object.assign(b.style, {
      minHeight: '44px', padding: '0 14px', borderRadius: '8px', border: '2px solid #3d2a14', font: 'inherit',
      background: primary ? '#e8a33d' : '#f3e3c3', color: '#3d2a14', cursor: 'pointer',
    } as Partial<CSSStyleDeclaration>);
    b.addEventListener('click', onPress);
    if (primary) skinButton(b);
    return b;
  };

  const showNext = (): void => {
    const popup = queue.shift();
    if (popup === undefined) {
      card.style.display = 'none';
      return;
    }
    card.replaceChildren();
    const title = document.createElement('div');
    title.textContent = popup.title;
    title.style.fontSize = '17px';
    const body = popup.lines.map((l) => {
      const row = document.createElement('div');
      const tier = view().paliers.find((p) => l.startsWith(`${p.icone} `));
      const img = tier === undefined ? null : boxImg(tier.id, false, 36);
      row.textContent = tier !== undefined && img !== null ? l.slice(tier.icone.length + 1) : l;
      return withImage(row, img);
    });
    card.append(
      title,
      ...body,
      button(popup.action, true, () => {
        queue.length = 0;
        card.style.display = 'none';
        openShop();
      }),
      button('Plus tard', false, showNext),
    );
    card.style.display = 'flex';
  };

  return {
    update(blocked) {
      const v = view();
      if (blocked) {
        // Ouvert ou en pause : rien n'est montré, mais ce qui est vu n'est pas redit ensuite.
        if (welcomed) prev = snapshotOf(v);
        return;
      }
      if (!welcomed) {
        started ??= now();
        if (now() - started < WELCOME_DELAY_MS) return;
        welcomed = true;
        const hello = welcomePopup(v);
        prev = snapshotOf(v);
        if (hello !== null) queue.push(hello);
      } else {
        const gain = gainPopup(prev, v);
        prev = snapshotOf(v);
        if (gain !== null) queue.push(gain);
      }
      if (queue.length > 0 && card.style.display === 'none') showNext();
    },
    destroy() {
      card.remove();
    },
  };
}
