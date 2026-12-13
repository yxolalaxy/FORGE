/**
 * Bandeau de recherche (F1.4) : objectif en cours en haut d'écran, puis écran
 * « Prototype terminé ». Lit `world.research` sans jamais l'écrire.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { GameData, MachineId, WorldState } from '../core/types';
import { TOUCH_TARGET_PX, Z_FEEDBACK, Z_TOOLBAR } from './layout';

export interface ResearchPanelHandle {
  /** À chaque image : ne touche au DOM que si la recherche a avancé. */
  update(): void;
  destroy(): void;
}

/** Machines encore verrouillées après `done` recherches terminées. */
export function lockedMachines(data: Readonly<GameData>, done: number): MachineId[] {
  return data.research.slice(done).flatMap((r) => r.unlocks);
}

/** Texte du bandeau pour la recherche en cours ; '' si tout est terminé. */
export function researchText(world: Readonly<WorldState>, data: Readonly<GameData>): string {
  const { done, delivered } = world.research;
  const def = data.research[done];
  if (def === undefined) return '';
  const parts = (data.balance.research[def.id] ?? []).map((s) => {
    const name = data.items.find((i) => i.id === s.item)?.name ?? s.item;
    const got = delivered.find((d) => d.item === s.item)?.count ?? 0;
    return `${name} ${got}/${s.count}`;
  });
  return `Recherche ${done + 1}/${data.research.length} : ${def.name}\nÀ livrer au labo : ${parts.join(' · ')}`;
}

const FONT = '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function initResearchPanel(
  host: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  onDoneChange: (done: number) => void,
): ResearchPanelHandle {
  const banner = document.createElement('div');
  banner.dataset.forgeResearch = '';
  banner.setAttribute('role', 'status');
  Object.assign(banner.style, {
    position: 'fixed',
    left: '50%',
    top: 'calc(8px + env(safe-area-inset-top, 0px))',
    transform: 'translateX(-50%)',
    zIndex: Z_TOOLBAR,
    width: 'max-content',
    maxWidth: 'calc(100vw - 32px)',
    padding: '8px 14px',
    borderRadius: '10px',
    font: FONT,
    whiteSpace: 'pre-line',
    textAlign: 'center',
    color: '#e8e8e8',
    background: 'rgba(95, 63, 34, 0.94)',
    pointerEvents: 'none',
    userSelect: 'none',
  } satisfies Partial<CSSStyleDeclaration>);

  const end = document.createElement('div');
  end.dataset.forgeEnd = '';
  end.setAttribute('role', 'dialog');
  end.setAttribute('aria-label', 'Prototype terminé');
  Object.assign(end.style, {
    position: 'fixed',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: Z_FEEDBACK,
    width: 'min(300px, calc(100vw - 32px))',
    padding: '20px',
    borderRadius: '14px',
    border: '2px solid #3d2a14',
    font: FONT,
    textAlign: 'center',
    color: '#e8e8e8',
    background: 'rgba(95, 63, 34, 0.97)',
    display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  const title = document.createElement('p');
  title.textContent = 'Prototype terminé ! Les recherches sont toutes faites.';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Continuer';
  Object.assign(close.style, {
    minHeight: `${TOUCH_TARGET_PX}px`,
    padding: '0 20px',
    border: '0',
    borderRadius: '10px',
    font: FONT,
    color: '#14161b',
    background: '#e8a33d',
    cursor: 'pointer',
  } satisfies Partial<CSSStyleDeclaration>);
  const onClose = (): void => {
    end.style.display = 'none';
  };
  close.addEventListener('click', onClose);
  end.appendChild(title);
  end.appendChild(close);
  host.appendChild(banner);
  host.appendChild(end);

  let shownDone = -1;
  let shownTotal = -1;

  const update = (): void => {
    const { done, delivered } = world.research;
    let total = 0;
    for (let i = 0; i < delivered.length; i += 1) total += delivered[i]?.count ?? 0;
    if (done === shownDone && total === shownTotal) return;
    shownTotal = total;
    const text = researchText(world, data);
    banner.textContent = text;
    banner.style.visibility = text === '' ? 'hidden' : 'visible';
    if (done === shownDone) return;
    // Partie chargée déjà terminée (F1.5) : pas de nouvel écran de fin.
    const justFinished = shownDone >= 0 && data.research.length > 0 && done >= data.research.length;
    shownDone = done;
    if (justFinished) end.style.display = 'block';
    onDoneChange(done);
  };
  update();

  return {
    update,
    destroy: () => {
      close.removeEventListener('click', onClose);
      banner.remove();
      end.remove();
    },
  };
}
