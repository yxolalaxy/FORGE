/**
 * Bandeau de recherche (F1.4) : objectif en cours en haut d'écran (un appui
 * ouvre l'arbre des compétences), puis écran « Prototype terminé ». Lit
 * `world.research` sans jamais l'écrire.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { houseLocked } from '../core/types';
import type { Command, GameData, MachineId, ResearchId, WorldState } from '../core/types';
import { TOUCH_TARGET_PX, Z_FEEDBACK, Z_TOOLBAR } from './layout';
import { costLines, initResearchTree } from './researchTree';

export interface ResearchPanelHandle {
  /** À chaque image : ne touche au DOM que si la recherche a changé. */
  update(): void;
  destroy(): void;
}

/**
 * Machines encore verrouillées avec les recherches `done` acquises ; avec
 * `world`, aussi celles des maisons pas encore visitées (archipel).
 */
export function lockedMachines(data: Readonly<GameData>, done: readonly ResearchId[], world?: Readonly<WorldState>): MachineId[] {
  const locked = data.research.filter((r) => !done.includes(r.id)).flatMap((r) => r.unlocks);
  if (world === undefined) return locked;
  const houses = (data.reperes ?? []).flatMap((r) => r.debloque?.machines ?? []).filter((id) => houseLocked(world, data, 'machines', id));
  return [...new Set([...locked, ...houses])];
}

/** Texte du bandeau ; '' s'il n'y a aucune recherche dans les données. */
export function researchText(world: Readonly<WorldState>, data: Readonly<GameData>): string {
  const { done, active } = world.research;
  const total = data.research.length;
  if (total === 0) return '';
  const count = data.research.filter((r) => done.includes(r.id)).length;
  const def = data.research.find((r) => r.id === active);
  if (def === undefined) {
    return count >= total ? `🌳 Compétences ${count}/${total}` : `🌳 Compétences ${count}/${total}\nTouche pour choisir une recherche`;
  }
  const parts = costLines(world, data, def.id).map((c) => `${c.name} ${c.got}/${c.need}`);
  return `${def.symbol} ${def.name} (${count}/${total} acquises)\nÀ livrer au labo : ${parts.join(' · ')}`;
}

const FONT = '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function initResearchPanel(
  host: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  onDoneChange: (done: readonly ResearchId[]) => void,
  emit: (cmd: Command) => void,
): ResearchPanelHandle {
  const banner = document.createElement('button');
  banner.type = 'button';
  banner.dataset.forgeResearch = '';
  banner.setAttribute('aria-label', 'Ouvrir l’arbre des compétences');
  Object.assign(banner.style, {
    position: 'fixed',
    left: '50%',
    top: 'calc(8px + env(safe-area-inset-top, 0px))',
    transform: 'translateX(-50%)',
    zIndex: Z_TOOLBAR,
    width: 'max-content',
    maxWidth: 'calc(100vw - 32px)',
    minHeight: `${TOUCH_TARGET_PX}px`,
    padding: '8px 14px',
    border: '0',
    borderRadius: '10px',
    font: FONT,
    whiteSpace: 'pre-line',
    textAlign: 'center',
    color: '#e8e8e8',
    background: 'rgba(95, 63, 34, 0.94)',
    touchAction: 'manipulation',
    cursor: 'pointer',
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
  title.textContent = 'Prototype terminé ! Toutes les compétences sont acquises.';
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

  const tree = initResearchTree(host, world, data, emit);
  const openTree = (): void => tree.open();
  banner.addEventListener('click', openTree);

  let shownDone = -1;
  let shownActive: ResearchId | null = null;
  let shownTotal = -1;

  const update = (): void => {
    const { done, active, progress } = world.research;
    const delivered = active === null ? undefined : progress[active];
    let total = 0;
    if (delivered !== undefined) {
      for (let i = 0; i < delivered.length; i += 1) total += delivered[i]?.count ?? 0;
    }
    if (done.length === shownDone && active === shownActive && total === shownTotal) return;
    const doneChanged = done.length !== shownDone;
    // Partie chargée déjà terminée (F1.5) : pas de nouvel écran de fin.
    const justFinished =
      doneChanged && shownDone >= 0 && data.research.length > 0 && done.length >= data.research.length;
    shownDone = done.length;
    shownActive = active;
    shownTotal = total;
    const text = researchText(world, data);
    banner.textContent = text;
    banner.style.visibility = text === '' ? 'hidden' : 'visible';
    tree.refresh();
    if (justFinished) end.style.display = 'block';
    if (doneChanged) onDoneChange(done);
  };
  update();

  return {
    update,
    destroy: () => {
      close.removeEventListener('click', onClose);
      banner.removeEventListener('click', openTree);
      tree.destroy();
      banner.remove();
      end.remove();
    },
  };
}
