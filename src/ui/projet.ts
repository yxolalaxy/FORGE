/**
 * Panneau d'un projet de livraison (ile.md, étape 16) : une barre par lot et un
 * bouton « Livrer » qui prend dans les entrepôts. Réutilisable pour tout projet
 * de data/projets.json et pour le convoi du port (id « convoi », étape 17).
 * Lit le monde sans l'écrire : émet `deliverProject` ou `fillConvoy`.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { storedCount } from '../core/types';
import type { Command, GameData, ProjectDef, WorldState } from '../core/types';
import { createSheet } from './sheet';

export interface ProjectPanelHandle {
  open(id: string): void;
  close(): void;
  /** À chaque image : ne touche au DOM que si l'avancement change. */
  update(): void;
  destroy(): void;
}

export interface LotRow {
  name: string;
  done: number;
  total: number;
  /** Quantité que la prochaine livraison prendrait. */
  available: number;
}

export function projectRows(world: Readonly<WorldState>, data: Readonly<GameData>, def: Readonly<ProjectDef>): LotRow[] {
  return def.lots.map((l) => {
    const done = world.projets?.[def.id]?.livre[l.objet] ?? 0;
    const name = data.items.find((i) => i.id === l.objet)?.name ?? l.objet;
    return { name, done, total: l.qte, available: Math.max(0, Math.min(l.qte - done, storedCount(world, data, l.objet))) };
  });
}

/** Ce que le panneau affiche : un projet ou le convoi à quai. */
export interface DeliverySheet {
  title: string;
  done: boolean;
  lots: LotRow[];
  /** Faux : pas de bouton « Livrer » (bateau absent, recherche manquante). */
  open: boolean;
}

/** Conditions d'un pont (archipel, étape 3) : fournies par main (la simulation reste hors de l'interface). */
export interface BridgeSheetInfo {
  zones: { done: number; total: number };
  houses: { done: number; total: number };
  project: boolean;
  blocked: boolean;
}

export const CONVOY_SHEET = 'convoi';

export function convoySheet(world: Readonly<WorldState>, data: Readonly<GameData>, now: number): DeliverySheet {
  const state = world.convoi;
  const def = data.convois?.find((c) => c.ere === state?.ere);
  const minutes = (to: number): number => Math.max(0, Math.ceil((to - now) / 60_000));
  if (!state || !def) return { title: '⛵ Convois\nRecherche « Convois » requise.', done: false, lots: [], open: false };
  if (state.retour !== undefined) return { title: `⛵ Le bateau est parti.\nProchain convoi dans ${minutes(state.retour)} min.`, done: false, lots: [], open: false };
  const lots = def.caisses.map((c, i) => {
    const filled = state.remplies.includes(i);
    const name = data.items.find((it) => it.id === c.objet)?.name ?? c.objet;
    return { name: `Caisse ${i + 1} · ${name}`, done: filled ? c.qte : 0, total: c.qte, available: !filled && storedCount(world, data, c.objet) >= c.qte ? c.qte : 0 };
  });
  const each = def.recompenseParCaisse.or ?? 0;
  const bonus = def.recompenseFinale.or ?? 0;
  return { title: `⛵ Convoi (${def.transport}) : départ dans ${minutes(state.echeance)} min\n${each} or par caisse, +${bonus} or si complet`, done: false, lots, open: true };
}

export function initProjectPanel(host: HTMLElement, world: Readonly<WorldState>, data: Readonly<GameData>, emit: (cmd: Command) => void, bridgeOf: (projet: string) => BridgeSheetInfo | null = () => null): ProjectPanelHandle {
  const { panel, button, destroyButtons } = createSheet('Projet');
  panel.dataset.forgeProject = '';
  const title = document.createElement('div');
  title.style.whiteSpace = 'pre-line';
  const bars = Math.max(0, ...(data.projets ?? []).map((p) => p.lots.length), ...(data.convois ?? []).map((c) => c.caisses.length));
  const rows = Array.from({ length: bars }, () => {
    const row = document.createElement('div');
    const label = document.createElement('div');
    const track = document.createElement('div');
    const fill = document.createElement('div');
    Object.assign(row.style, { marginTop: '8px' } satisfies Partial<CSSStyleDeclaration>);
    Object.assign(track.style, { height: '8px', borderRadius: '4px', overflow: 'hidden', background: '#3d2a14' } satisfies Partial<CSSStyleDeclaration>);
    Object.assign(fill.style, { height: '100%', width: '0%', background: '#7fbf5a' } satisfies Partial<CSSStyleDeclaration>);
    track.appendChild(fill);
    row.appendChild(label);
    row.appendChild(track);
    return { row, label, fill };
  });
  let current: string | null = null;
  let shown = '';
  const close = (): void => {
    current = null;
    shown = '';
    panel.style.display = 'none';
  };
  const deliver = button(() => {
    if (current === CONVOY_SHEET) emit({ type: 'fillConvoy', now: Date.now() });
    else if (current !== null) emit({ type: 'deliverProject', projet: current });
  });
  deliver.dataset.forgeDeliver = '';
  const closeButton = button(close);
  closeButton.textContent = 'Fermer';
  panel.appendChild(title);
  for (const r of rows) panel.appendChild(r.row);
  panel.appendChild(deliver);
  panel.appendChild(closeButton);
  host.appendChild(panel);

  const sheetOf = (id: string): DeliverySheet | null => {
    if (id === CONVOY_SHEET) return convoySheet(world, data, Date.now());
    const def = data.projets?.find((p) => p.id === id);
    if (def === undefined) return null;
    const done = Boolean(world.projets?.[id]?.termine);
    const bridge = bridgeOf(id);
    if (bridge?.blocked) return { title: `${def.titre}\nLa suite n'est pas encore construite.`, done: false, lots: [], open: false };
    const mark = (ok: boolean): string => (ok ? '✅' : '▫️');
    const conditions = bridge === null ? '' : `\n${mark(bridge.zones.done >= bridge.zones.total)} Zones ${bridge.zones.done} / ${bridge.zones.total}\n${mark(bridge.houses.done >= bridge.houses.total)} Maisons ${bridge.houses.done} / ${bridge.houses.total}\n${mark(bridge.project)} Livraison`;
    return { title: (done ? `✅ ${def.titre} : terminé` : def.titre) + conditions, done, lots: projectRows(world, data, def), open: !done };
  };

  const update = (): void => {
    if (current === null) return;
    const sheet = sheetOf(current);
    if (sheet === null) return;
    const { done, lots } = sheet;
    const key = `${sheet.title}|${sheet.open}|${lots.map((l) => `${l.done}:${l.available}`).join(',')}`;
    if (key === shown) return;
    shown = key;
    title.textContent = sheet.title;
    rows.forEach((r, i) => {
      const lot = lots[i];
      r.row.style.display = lot ? 'block' : 'none';
      if (!lot) return;
      const have = done ? lot.total : lot.done;
      r.label.textContent = `${lot.name} : ${have} / ${lot.total}`;
      r.fill.style.width = `${Math.round((100 * have) / lot.total)}%`;
    });
    const ready = sheet.open && lots.some((l) => l.available > 0);
    deliver.style.display = sheet.open ? 'block' : 'none';
    deliver.textContent = ready ? 'Livrer' : 'Livrer\n(rien à prendre dans les entrepôts)';
    deliver.disabled = !ready;
    deliver.style.opacity = ready ? '1' : '0.55';
  };

  return {
    open: (id) => {
      close();
      if (sheetOf(id) === null) return;
      current = id;
      panel.style.display = 'block';
      update();
    },
    close,
    update,
    destroy: () => {
      destroyButtons();
      panel.remove();
    },
  };
}
