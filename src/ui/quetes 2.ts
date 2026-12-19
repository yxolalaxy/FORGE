/**
 * Quêtes : suivi compact à l'écran et dialogue des PNJ (bulle en bas d'écran,
 * une réplique par toucher). Ne modifie jamais le monde : `send` (commandes).
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { Command, GameData, WorldState } from '../core/types';
import { TOOLBAR_HEIGHT_PX, Z_FEEDBACK } from './layout';

export interface QuestsHandle {
  update(): void;
  /** Vrai tant qu'un dialogue est affiché. */
  isTalking(): boolean;
}

const FONT = '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Texte du suivi : « Titre — étape ». Fourni par la simulation (`trackerText`). */
export function initQuests(
  host: HTMLElement,
  world: WorldState,
  data: Readonly<GameData>,
  send: (cmd: Command) => void,
  trackerText: (world: Readonly<WorldState>) => string | null,
): QuestsHandle {
  const tracker = document.createElement('div');
  tracker.setAttribute('role', 'status');
  tracker.dataset.forgeQuest = '';
  Object.assign(tracker.style, {
    position: 'fixed', left: '8px', top: '112px', maxWidth: '70vw', zIndex: Z_FEEDBACK, padding: '4px 10px', borderRadius: '10px',
    background: 'rgba(40, 28, 16, 0.85)', color: '#f3e7d0', font: FONT, pointerEvents: 'none', display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  tracker.style.whiteSpace = 'pre-line';
  host.appendChild(tracker);

  const bubble = document.createElement('div');
  bubble.dataset.forgeDialogue = '';
  bubble.setAttribute('role', 'dialog');
  Object.assign(bubble.style, {
    position: 'fixed', left: '8px', right: '8px', bottom: `${TOOLBAR_HEIGHT_PX + 8}px`, zIndex: Z_FEEDBACK, padding: '12px 14px', borderRadius: '14px',
    background: 'rgba(40, 28, 16, 0.96)', color: '#f3e7d0', font: FONT, display: 'none', cursor: 'pointer', touchAction: 'manipulation',
  } satisfies Partial<CSSStyleDeclaration>);
  const who = document.createElement('div');
  who.style.cssText = 'color:#e8a33d;margin-bottom:4px';
  const line = document.createElement('div');
  const hint = document.createElement('div');
  hint.style.cssText = 'text-align:right;opacity:.6;font-size:12px';
  bubble.append(who, line, hint);
  host.appendChild(bubble);

  let index = 0;
  let head: object | undefined;
  /** Dernier toucher envoyé, pas encore appliqué. */
  let acking = false;
  bubble.addEventListener('click', () => {
    const talk = world.quetes?.file[0];
    if (talk === undefined || acking) return;
    index += 1;
    if (index >= talk.lignes.length) {
      acking = true;
      send({ type: 'ackDialogue' });
    } else render();
  });

  const render = (): void => {
    const talk = world.quetes?.file[0];
    if (talk === undefined) return;
    const npc = data.quetes?.pnj.find((n) => n.id === talk.pnj);
    who.textContent = npc ? `${npc.nom} · ${npc.role}` : '';
    who.style.display = npc ? '' : 'none';
    line.textContent = talk.lignes[index] ?? '';
    hint.textContent = index + 1 < talk.lignes.length ? '▸' : 'OK';
  };

  const update = (): void => {
    const talk = world.quetes?.file[0];
    if (talk !== head) {
      head = talk;
      index = 0;
      acking = false;
    }
    bubble.style.display = talk === undefined ? 'none' : 'block';
    if (talk !== undefined) render();
    const text = trackerText(world);
    tracker.textContent = text ?? '';
    tracker.style.display = text === null || world.tutoriel !== undefined ? 'none' : 'block';
  };
  return { update, isTalking: () => world.quetes?.file[0] !== undefined };
}
