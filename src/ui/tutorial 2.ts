/**
 * Tutoriel de l'îlot : bandeau d'étape (texte, bouton « Passer le tutoriel »),
 * prologue à la découverte de la bouteille, traversée. Ne modifie jamais le
 * monde : tout passe par `send` (commandes) ou `onLeave`.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { Command, GameData, WorldState } from '../core/types';
import { TOUCH_TARGET_PX, Z_SCREEN } from './layout';

export interface TutorialHandle {
  update(): void;
}

const FONT = '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

function button(label: string, background: string, onPress: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  Object.assign(b.style, {
    minHeight: `${TOUCH_TARGET_PX}px`, padding: '0 12px', border: '0', borderRadius: '10px', font: FONT,
    color: '#fff', background, touchAction: 'manipulation', cursor: 'pointer', pointerEvents: 'auto',
  } satisfies Partial<CSSStyleDeclaration>);
  b.addEventListener('click', onPress);
  return b;
}

/**
 * @param openRaft ouvre la fiche du projet de livraison du radeau
 * @param onSkip « Passer le tutoriel » (toujours visible)
 * @param onLeave traversée : le joueur part pour la grande île
 */
export function initTutorial(
  host: HTMLElement,
  world: WorldState,
  data: Readonly<GameData>,
  send: (cmd: Command) => void,
  openRaft: () => void,
  onSkip: () => void,
  onLeave: () => void,
): TutorialHandle {
  const def = data.tutoriel;
  const bar = document.createElement('div');
  bar.setAttribute('role', 'status');
  Object.assign(bar.style, {
    position: 'fixed', left: '8px', right: '8px', top: '64px', zIndex: Z_SCREEN, display: 'flex', gap: '8px',
    alignItems: 'center', padding: '8px 10px', borderRadius: '12px', background: 'rgba(40, 28, 16, 0.92)',
    color: '#f3e7d0', font: FONT, pointerEvents: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const text = document.createElement('span');
  text.style.flex = '1';
  const action = button('', '#3f7cac', () => undefined);
  const skip = button('Passer le tutoriel', '#8a5f36', onSkip);
  bar.append(text, action, skip);
  host.appendChild(bar);

  const story = document.createElement('div');
  Object.assign(story.style, {
    position: 'fixed', inset: '0', zIndex: Z_SCREEN, display: 'none', alignItems: 'center', justifyContent: 'center',
    background: 'rgba(10, 8, 6, 0.88)', color: '#f3e7d0', font: '600 18px/1.5 system-ui, sans-serif', textAlign: 'center', padding: '24px', cursor: 'pointer',
  } satisfies Partial<CSSStyleDeclaration>);
  host.appendChild(story);
  let line = 0;
  /** Lecture finie, la commande n'est pas encore appliquée. */
  let acking = false;
  story.addEventListener('click', () => {
    line += 1;
    if (line >= (def?.prologue.length ?? 0)) {
      story.style.display = 'none';
      acking = true;
      send({ type: 'ackPrologue' });
    }
  });

  let shown = '';
  const update = (): void => {
    const state = world.tutoriel;
    if (def === undefined || state === undefined) {
      bar.style.display = 'none';
      return;
    }
    const step = def.etapes[state.etape];
    const done = step === undefined || step.condition.type === 'fin';
    const label = done ? 'Cap sur la tour.' : step.texte;
    if (label !== shown) {
      shown = label;
      text.textContent = label;
      action.style.display = 'none';
      if (!done && step.condition.type === 'project') {
        action.textContent = 'Livrer le radeau';
        action.onclick = openRaft;
        action.style.display = '';
      } else if (done) {
        action.textContent = 'Partir en radeau';
        action.onclick = onLeave;
        action.style.display = '';
      }
    }
    if (state.prologue !== 1) acking = false;
    if (state.prologue === 1 && !acking && story.style.display === 'none') {
      line = 0;
      story.style.display = 'flex';
    }
    if (story.style.display !== 'none') story.textContent = def.prologue[line] ?? '';
  };
  return { update };
}
