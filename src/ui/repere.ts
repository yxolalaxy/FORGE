/**
 * Bulle d'un repère (ile.md, étape 10) : nom, PNJ, trois lignes au plus, et un
 * bouton « Compris » ou celui de son action. La visite elle-même est la
 * commande `visitRepere` émise par le tap.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { GameData, RepereDef } from '../core/types';
import { createSheet } from './sheet';
import { packIcon } from '../assets/packImages';

/** Registre extensible des actions de repère (`action.type` → effet). */
export type RepereActions = Readonly<Record<string, (def: Readonly<RepereDef>) => void>>;

export interface RepereBubbleHandle {
  open(def: Readonly<RepereDef>): void;
  close(): void;
  destroy(): void;
}

/** Libellés des fonctions d'une maison (data/reperes.json, `debloque.fonctions`). */
const FONCTION_NAMES: Readonly<Record<string, string>> = {
  collection: 'collection',
  marche: 'marché',
  commandes: 'commandes clients',
  nouvelles: 'nouvelles du marché',
  plans: 'plans (copier-coller)',
  convois: 'convois',
  cables: 'câbles',
  marchand: 'marchand itinérant',
  recherche: 'recherche',
};

/**
 * Ce que la maison débloque (dès la première visite) : machines, recettes et
 * fonctions, une ligne chacune ; [] si elle ne débloque rien.
 */
export function unlockLines(def: Readonly<RepereDef>, data: Readonly<GameData>): string[] {
  const d = def.debloque;
  if (d === undefined) return [];
  const machine = (id: string): string => data.machines.find((m) => m.id === id)?.name ?? (id === 'splitter' ? 'Splitter' : id === 'tunnel' ? 'Tapis souterrain' : id);
  const recipe = (id: string): string => {
    const r = data.recipes.find((x) => x.id === id);
    const item = r?.outputs[0]?.item;
    return data.items.find((i) => i.id === item)?.name ?? id;
  };
  const fonction = (id: string): string => FONCTION_NAMES[id] ?? `recherche « ${data.research.find((r) => r.id === id)?.name ?? id} » au labo`;
  return [
    ...(d.machines.length > 0 ? [`Machines : ${d.machines.map(machine).join(', ')}`] : []),
    ...(d.recettes.length > 0 ? [`Recettes : ${d.recettes.map(recipe).join(', ')}`] : []),
    ...(d.fonctions.length > 0 ? [`Débloque : ${d.fonctions.map(fonction).join(', ')}`] : []),
  ];
}

/** `symbols` faux : sans les emojis, quand les images les remplacent. */
export function repereText(def: Readonly<RepereDef>, symbols = true): string {
  const titled = (icon: string, name: string): string => (symbols ? `${icon} ${name}` : name);
  const speaker = def.pnj ? [titled(def.pnj.icone, def.pnj.nom)] : [];
  return [titled(def.bloc.icone, def.nom), ...speaker, ...def.texte].join('\n');
}

export function initRepereBubble(host: HTMLElement, actions: RepereActions = {}, data?: Readonly<GameData>): RepereBubbleHandle {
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
  // Second bouton (`action2`), caché sans action enregistrée.
  let action2: (() => void) | undefined;
  const second = button(() => {
    close();
    action2?.();
  });
  second.style.display = 'none';
  panel.appendChild(pictures);
  panel.appendChild(info);
  panel.appendChild(ok);
  panel.appendChild(second);
  host.appendChild(panel);

  return {
    open: (def) => {
      const run = def.action ? actions[def.action.type] : undefined;
      action = run && (() => run(def));
      pictures.replaceChildren(packIcon('blocks', def.bloc.sprite, def.bloc.icone, '96px'), ...(def.pnj ? [packIcon('pnj', def.pnj.sprite, def.pnj.icone, '64px')] : []));
      info.textContent = [repereText(def, false), ...(data ? unlockLines(def, data) : [])].join('\n');
      ok.textContent = action && def.action ? def.action.libelle : 'Compris';
      const run2 = def.action2 ? actions[def.action2.type] : undefined;
      action2 = run2 && (() => run2(def));
      second.textContent = def.action2?.libelle ?? '';
      second.style.display = action2 ? 'block' : 'none';
      panel.style.display = 'block';
    },
    close,
    destroy: () => {
      destroyButtons();
      panel.remove();
    },
  };
}
