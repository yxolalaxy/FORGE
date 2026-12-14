/**
 * Bulle d'un repère (ile.md, étape 10) : nom, PNJ, trois lignes au plus, et un
 * bouton « Compris » ou celui de son action. La visite elle-même est la
 * commande `visitRepere` émise par le tap.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { RepereDef } from '../core/types';
import { createSheet } from './sheet';
import { packIcon } from '../assets/packImages';

/** Registre extensible des actions de repère (`action.type` → effet). */
export type RepereActions = Readonly<Record<string, (def: Readonly<RepereDef>) => void>>;

export interface RepereBubbleHandle {
  open(def: Readonly<RepereDef>): void;
  close(): void;
  destroy(): void;
}

/** `symbols` faux : sans les emojis, quand les images les remplacent. */
export function repereText(def: Readonly<RepereDef>, symbols = true): string {
  const titled = (icon: string, name: string): string => (symbols ? `${icon} ${name}` : name);
  const speaker = def.pnj ? [titled(def.pnj.icone, def.pnj.nom)] : [];
  return [titled(def.bloc.icone, def.nom), ...speaker, ...def.texte].join('\n');
}

export function initRepereBubble(host: HTMLElement, actions: RepereActions = {}): RepereBubbleHandle {
  const { panel, button, destroyButtons } = createSheet('Repère');
  panel.dataset.forgeRepere = '';
  const info = document.createElement('div');
  info.style.whiteSpace = 'pre-line';
  const pictures = document.createElement('div');
  let action: (() => void) | undefined;
  const close = (): void => {
    panel.style.display = 'none';
  };
  const ok = button(() => {
    close();
    action?.();
  });
  panel.appendChild(pictures);
  panel.appendChild(info);
  panel.appendChild(ok);
  host.appendChild(panel);

  return {
    open: (def) => {
      const run = def.action ? actions[def.action.type] : undefined;
      action = run && (() => run(def));
      pictures.replaceChildren(packIcon('blocks', def.bloc.sprite, def.bloc.icone, '96px'), ...(def.pnj ? [packIcon('pnj', def.pnj.sprite, def.pnj.icone, '64px')] : []));
      info.textContent = repereText(def, false);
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
