/**
 * Pièces rares : compteur discret sous le solde et pièce qui s'envole de la
 * machine vers lui. Lit `world.pieces` sans l'écrire.
 */
import type { GameData, PieceId, Vec2, WorldState } from '../core/types';
import { Z_FEEDBACK } from './layout';
import { packIcon } from '../assets/packImages';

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
    whiteSpace: 'pre',
  } satisfies Partial<CSSStyleDeclaration>);
  // En tête du menu.
  hud.insertBefore(counter, hud.children[0] ?? null);

  let shown = '';
  let flying = 0;
  const update = (): void => {
    const text = piecesText(world, data);
    if (text === shown) return;
    shown = text;
    counter.replaceChildren(
      ...(data.pieces ?? [])
        .filter((p) => (world.pieces?.[p.id] ?? 0) > 0)
        .flatMap((p) => [packIcon('pieces', p.id, p.icone, '20px'), document.createTextNode(` ${world.pieces?.[p.id]}  `)]),
    );
    counter.style.display = text === '' ? 'none' : 'block';
  };
  update();

  /** Fait voler l'icône depuis le point écran `from` jusqu'au compteur. */
  const flyIcon = (icon: string | Node, from: Vec2, delay = 0, target: HTMLElement = counter): void => {
    if (document.hidden || flying >= MAX_FLYING) return;
    if (from.x < 0 || from.y < 0 || from.x > window.innerWidth || from.y > window.innerHeight) return;
    update();
    let to = target.getBoundingClientRect();
    // Menu fermé : la pièce vole vers la petite case.
    if (to.width === 0 && hud.parentElement) to = hud.parentElement.getBoundingClientRect();
    const coin = document.createElement('div');
    coin.append(icon);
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
      { duration: FLIGHT_MS, delay, easing: 'ease-in', fill: 'both' },
    ).finished.then(done, done);
  };

  return {
    update,
    flyIcon,
    fly(piece: PieceId, from: Vec2): void {
      const def = data.pieces?.find((p) => p.id === piece);
      if (def) flyIcon(packIcon('pieces', piece, def.icone, '28px'), from);
    },
    /** Démontage : l'image grossit, tremble et disparaît au point `at`. */
    burst(icon: string | Node, at: Vec2): void {
      if (document.hidden) return;
      const el = document.createElement('div');
      el.append(icon);
      el.setAttribute('aria-hidden', 'true');
      Object.assign(el.style, {
        position: 'fixed',
        left: '0',
        top: '0',
        zIndex: Z_FEEDBACK,
        fontSize: '64px',
        pointerEvents: 'none',
      } satisfies Partial<CSSStyleDeclaration>);
      document.body.appendChild(el);
      const pose = (turn: number, scale: number): string => `translate(${at.x}px, ${at.y}px) translate(-50%, -50%) rotate(${turn}deg) scale(${scale})`;
      const done = (): void => el.remove();
      el.animate(
        [
          { transform: pose(0, 1), opacity: 1 },
          { transform: pose(-12, 1.2), opacity: 1 },
          { transform: pose(12, 1.2), opacity: 1 },
          { transform: pose(0, 0.2), opacity: 0 },
        ],
        { duration: FLIGHT_MS, easing: 'ease-out' },
      ).finished.then(done, done);
    },
  };
}
