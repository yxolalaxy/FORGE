/**
 * Bulle d'un repère (ile.md, étape 10) : nom, PNJ, trois lignes au plus, et un
 * bouton « Compris » ou celui de son action. La visite elle-même est la
 * commande `visitRepere` émise par le tap.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { RepereDef } from '../core/types';
import { createSheet } from './sheet';

/** Registre extensible des actions de repère (`action.type` → effet). */
export type RepereActions = Readonly<Record<string, (def: Readonly<RepereDef>) => void>>;

export interface RepereBubbleHandle {
  open(def: Readonly<RepereDef>): void;
  close(): void;
  destroy(): void;
}

export function repereText(def: Readonly<RepereDef>): string {
  const speaker = def.pnj ? [`${def.pnj.icone} ${def.pnj.nom}`] : [];
  return [`${def.bloc.icone} ${def.nom}`, ...speaker, ...def.texte].join('\n');
}

export function initRepereBubble(host: HTMLElement, actions: RepereActions = {}): RepereBubbleHandle {
  const { panel, button, destroyButtons } = createSheet('Repère');
  panel.dataset.forgeRepere = '';
  const info = document.createElement('div');
  info.style.whiteSpace = 'pre-line';
  let action: (() => void) | undefined;
  const close = (): void => {
    panel.style.display = 'none';
  };
  const ok = button(() => {
    close();
    action?.();
  });
  panel.appendChild(info);
  panel.appendChild(ok);
  host.appendChild(panel);

  return {
    open: (def) => {
      const run = def.action ? actions[def.action.type] : undefined;
      action = run && (() => run(def));
      info.textContent = repereText(def);
      ok.textContent = action && def.action ? def.action.libelle : 'Compris';
      panel.style.display = 'block';
    },
    close,
    destroy: () => {
      destroyButtons();
      panel.remove();
    },
  };
}
