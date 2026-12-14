/**
 * Fiche d'un socle (ile.md, étape 15) : la trouvaille exposée et le bouton
 * « Ranger » (démolit le socle). N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { Command, GameData, WorldState } from '../core/types';
import { createSheet } from './sheet';
import { packIcon } from '../assets/packImages';

export interface StandPanelHandle {
  /** Ouvre la fiche du socle de la case (x, y) ; la ferme s'il n'y en a pas. */
  open(x: number, y: number): void;
  close(): void;
  destroy(): void;
}

export function initStandPanel(host: HTMLElement, world: Readonly<WorldState>, data: Readonly<GameData>, emit: (cmd: Command) => void): StandPanelHandle {
  const { panel, button, destroyButtons } = createSheet('Socle');
  panel.dataset.forgeStand = '';
  const info = document.createElement('div');
  info.style.whiteSpace = 'pre-line';
  let cell = { x: 0, y: 0 };
  const close = (): void => {
    panel.style.display = 'none';
  };
  const store = button(() => {
    emit({ type: 'removeTile', ...cell });
    close();
  });
  store.textContent = 'Ranger';
  const closeButton = button(close);
  closeButton.textContent = 'Fermer';
  panel.appendChild(info);
  panel.appendChild(store);
  panel.appendChild(closeButton);
  host.appendChild(panel);

  return {
    open: (x, y) => {
      close();
      const id = world.socles?.[y * world.grid.width + x];
      const def = data.trouvailles?.find((t) => t.id === id);
      if (def === undefined) return;
      cell = { x, y };
      const label = document.createElement('div');
      label.textContent = `${def.nom}\n${data.trouvaillesBalance?.raretes[def.rarete].nom ?? ''}`;
      info.replaceChildren(packIcon('collection', def.id, def.icone, '96px'), label);
      panel.style.display = 'block';
    },
    close,
    destroy: () => {
      destroyButtons();
      panel.remove();
    },
  };
}
