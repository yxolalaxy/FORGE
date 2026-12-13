/**
 * Pièces rares : compteur discret sous le solde et pièce qui s'envole de la
 * machine vers lui. Lit `world.pieces` sans l'écrire.
 */
import type { GameData, PieceId, Vec2, WorldState } from '../core/types';
import { Z_FEEDBACK } from './layout';

/** Pièces en vol en même temps au plus (vitesse admin, nombreux extracteurs). */
const MAX_FLYING = 6;
const FLIGHT_MS = 800;

/** « 🔩 3  ⚙️ 1 », ou chaîne vide sans aucune pièce. */
export function piecesText(world: Readonly<WorldState>, data: Readonly<GameData>): string {
  return (data.pieces ?? [])
    .filter((p) => (world.pieces?.[p.id] ?? 0) > 0)
    .map((p) => `${p.icone} ${world.pieces?.[p.id]}`)
    .join('  ');
}

export function initPieces(hud: HTMLElement, world: Readonly<WorldState>, data: Readonly<GameData>) {
  const counter = document.createElement('div');
  counter.dataset.forgePieces = '';
  counter.setAttribute('role', 'status');
  counter.setAttribute('aria-label', 'Pièces rares');
  Object.assign(counter.style, {
    display: 'none',
    padding: '2px 10px',
    borderRadius: '8px',
    color: '#e8e8e8',
    background: 'rgba(20, 22, 27, 0.82)',
    pointerEvents: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  // Juste sous le solde.
  hud.insertBefore(counter, hud.children[1] ?? null);

  let shown = '';
  let flying = 0;
  const update = (): void => {
    const text = piecesText(world, data);
    if (text === shown) return;
    shown = text;
    counter.textContent = text;
    counter.style.display = text === '' ? 'none' : 'block';
  };
  update();

  return {
    update,
    /** Fait voler la pièce depuis le point écran `from` jusqu'au compteur. */
    fly(piece: PieceId, from: Vec2): void {
      const def = data.pieces?.find((p) => p.id === piece);
      if (!def || document.hidden || flying >= MAX_FLYING) return;
      if (from.x < 0 || from.y < 0 || from.x > window.innerWidth || from.y > window.innerHeight) return;
      update();
      const to = counter.getBoundingClientRect();
      const coin = document.createElement('div');
      coin.textContent = def.icone;
      coin.setAttribute('aria-hidden', 'true');
      Object.assign(coin.style, {
        position: 'fixed',
        left: '0',
        top: '0',
        zIndex: Z_FEEDBACK,
        fontSize: '24px',
        pointerEvents: 'none',
      } satisfies Partial<CSSStyleDeclaration>);
      document.body.appendChild(coin);
      flying += 1;
      const done = (): void => {
        coin.remove();
        flying -= 1;
      };
      coin.animate(
        [{ transform: `translate(${from.x}px, ${from.y}px)` }, { transform: `translate(${to.left}px, ${to.top}px)` }],
        { duration: FLIGHT_MS, easing: 'ease-in' },
      ).finished.then(done, done);
    },
  };
}
