/**
 * Annonce d'une trouvaille (ile.md, étape 11) : au centre de l'écran pendant
 * 1,5 s (icône, nom, couleur de rareté), puis elle file vers la maison. Suit
 * l'inventaire du monde, quelle que soit la source. Lit sans écrire.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { GameData, TrouvailleDef, Vec2, WorldState } from '../core/types';
import { Z_FEEDBACK } from './layout';
import { packIcon } from '../assets/packImages';

const SHOW_MS = 1500;
const FLIGHT_MS = 600;

export interface TrouvailleHandle {
  /** À chaque image. */
  update(): void;
  destroy(): void;
}

/** `home` : point écran de la maison (peut être hors écran). */
export function initTrouvailles(host: HTMLElement, world: Readonly<WorldState>, data: Readonly<GameData>, home: () => Vec2): TrouvailleHandle {
  const defs = data.trouvailles ?? [];
  const seen = defs.map((d) => world.trouvailles?.[d.id] ?? 0);
  const queue: TrouvailleDef[] = [];
  let card: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const next = (): void => {
    card?.remove();
    card = null;
    const def = queue.shift();
    if (def === undefined) return;
    const rarity = data.trouvaillesBalance?.raretes[def.rarete];
    const el = document.createElement('div');
    el.dataset.forgeFind = def.id;
    el.setAttribute('role', 'status');
    const label = document.createElement('div');
    label.textContent = `${def.nom}\n${rarity?.nom ?? ''}`;
    el.appendChild(packIcon('collection', def.id, def.icone, '96px'));
    el.appendChild(label);
    Object.assign(el.style, {
      position: 'fixed',
      left: '50%',
      top: '45%',
      transform: 'translate(-50%, -50%)',
      zIndex: Z_FEEDBACK,
      padding: '16px 24px',
      borderRadius: '16px',
      border: `4px solid ${rarity?.couleur ?? '#b8bcc2'}`,
      font: '700 20px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      whiteSpace: 'pre-line',
      textAlign: 'center',
      color: '#ffffff',
      background: 'rgba(29, 32, 39, 0.96)',
      pointerEvents: 'none',
    } satisfies Partial<CSSStyleDeclaration>);
    host.appendChild(el);
    card = el;
    timer = setTimeout(() => {
      const to = home();
      // Maison hors écran : la carte file vers le bord le plus proche.
      const x = Math.min(window.innerWidth, Math.max(0, to.x));
      const y = Math.min(window.innerHeight, Math.max(0, to.y));
      el.animate?.(
        [
          { left: '50%', top: '45%', transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
          { left: `${x}px`, top: `${y}px`, transform: 'translate(-50%, -50%) scale(0.15)', opacity: 0.2 },
        ],
        { duration: FLIGHT_MS, easing: 'ease-in', fill: 'forwards' },
      );
      timer = setTimeout(next, FLIGHT_MS);
    }, SHOW_MS);
  };

  return {
    update: () => {
      for (let i = 0; i < defs.length; i += 1) {
        const n = world.trouvailles?.[defs[i]!.id] ?? 0;
        if (n > seen[i]!) queue.push(defs[i]!);
        seen[i] = n;
      }
      if (card === null && queue.length > 0) next();
    },
    destroy: () => {
      if (timer !== null) clearTimeout(timer);
      card?.remove();
    },
  };
}
