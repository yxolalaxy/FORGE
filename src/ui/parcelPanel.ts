/**
 * Fiche d'une parcelle repérée (ile.md, étape 5) : indice, contenu probable,
 * obstacle, coût de défrichage et outil requis. Lit le monde sans l'écrire.
 * Le bouton « Défricher » émet `clearParcel`.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { clearingCostOf, hasTool, storedCount } from '../core/types';
import type { Command, DepositParcelData, IsletParcelData, GameData, IslandQuery, WorldState } from '../core/types';
import { createSheet } from './sheet';

export interface ParcelPanelHandle {
  /** Ouvre la fiche de la parcelle sous la case (x, y) si elle est repérée ; la ferme sinon. */
  open(x: number, y: number): void;
  close(): void;
  /** À chaque image : ne touche au DOM que si la fiche change. */
  update(): void;
  destroy(): void;
}

/** Contenu de la fiche d'une parcelle. */
export interface ParcelSheet {
  text: string;
  /** Libellé du bouton « Défricher », avec ce qui manque. */
  clear: string;
  /** Vrai si rien ne manque. */
  ready: boolean;
}

export function parcelSheet(world: Readonly<WorldState>, data: Readonly<GameData>, island: IslandQuery, index: number): ParcelSheet {
  const p = island.layout.parcels[index]!;
  const def = data.island;
  const name = (id: string): string => def?.noms[id] ?? data.items.find((i) => i.id === id)?.name ?? id;
  if (p.speciale === 'ilot') {
    const islet = p.donnees as unknown as IsletParcelData;
    const ready = world.research.done.includes(islet.recherche);
    const research = data.research.find((r) => r.id === islet.recherche)?.name ?? islet.recherche;
    return {
      text: [`${p.icone} ${name('ilot')}`, p.indice, `${islet.nom} : un butin qui n'attend que toi.`].join('\n'),
      clear: ready ? 'Explorer' : `Explorer\nRecherche requise : ${research}`,
      ready,
    };
  }
  const deposit = p.speciale === 'gisement' ? (p.donnees as unknown as DepositParcelData | undefined) : undefined;
  // Carte Tiled : gisement de la zone qui attend une recherche (étain…).
  const locked = deposit?.recherche ?? data.map?.gisements.find((g) => g.ressource === p.gisement)?.recherche;
  const resource = data.resources.find((r) => r.id === (deposit?.ressource ?? p.gisement));
  const content = deposit ? `${resource?.name}${deposit.riche ? ' (riche)' : ''}` : p.speciale !== null ? name(p.speciale) : (resource?.name ?? 'rien de particulier');
  const lines = [`${p.icone} ${p.rivage ? (def?.noms.rivage ?? 'Rivage') : 'Zone repérée'}${p.region ? ` · ${data.map?.regions.find((r) => r.id === p.region)?.nom ?? ''}` : ''}`];
  if (p.indice !== '') lines.push(p.indice);
  lines.push(`Contenu probable : ${content}`);
  const wreck = island.wreckOf(index);
  if (wreck !== null) lines.push(`${wreck.def.icone} ${wreck.def.indice}`);
  if (island.findAt(index)) lines.push('? Trouvaille possible');
  if (locked !== undefined && !world.research.done.includes(locked)) {
    lines.push(`🔒 Recherche requise : ${data.research.find((r) => r.id === locked)?.name ?? locked}`);
  }
  const obstacles = [...new Set(p.obstacles.map((o) => name(o.type)))].join(', ');
  lines.push(`Obstacles : ${obstacles || 'aucun'}`);

  const cost = clearingCostOf(data, p);
  if (cost === undefined) return { text: lines.join('\n'), clear: 'Défricher — pas encore possible', ready: false };
  const price: string[] = [];
  const missing: string[] = [];
  for (const [id, n] of Object.entries(cost.objets)) {
    price.push(`${n} ${name(id)}`);
    const lack = n - storedCount(world, data, id);
    if (lack > 0) missing.push(`${lack} ${name(id)}`);
  }
  for (const [id, n] of Object.entries(cost.pieces)) {
    const icon = data.pieces?.find((d) => d.id === id)?.icone ?? id;
    price.push(`${n} ${icon}`);
    const lack = n - (world.pieces?.[id] ?? 0);
    if (lack > 0) missing.push(`${lack} ${icon}`);
  }
  if (cost.outil === '') {
    lines.push(price.length > 0 ? `Coût : ${price.join(' · ')}` : 'Défrichage gratuit');
    return { text: lines.join('\n'), clear: missing.length === 0 ? 'Défricher' : `Défricher\nManque : ${missing.join(' · ')}`, ready: missing.length === 0 };
  }
  const tool = name(cost.outil);
  // Un outil consommé s'ajoute au même objet s'il figure aussi dans le coût.
  const needed = 1 + (cost.consomme ? (cost.objets[cost.outil] ?? 0) : 0);
  if (!hasTool(world, data, cost.outil) || (!world.admin?.tools && storedCount(world, data, cost.outil) < needed)) missing.push(tool);
  lines.push(`Coût : ${price.join(' · ')}`, `Outil requis : ${tool}${cost.consomme ? ' (consommé)' : ''}`, '(pris dans les entrepôts)');
  return {
    text: lines.join('\n'),
    clear: missing.length === 0 ? 'Défricher' : `Défricher\nManque : ${missing.join(' · ')}`,
    ready: missing.length === 0,
  };
}

/** Fiche d'un emplacement réservé (ère pas encore faite). */
export function unknownLandText(data: Readonly<GameData>): string {
  return data.island?.noms.inconnue ?? 'Terre inconnue';
}

export function initParcelPanel(
  host: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  island: IslandQuery | null,
  emit: (cmd: Command) => void = () => {},
): ParcelPanelHandle {
  const { panel, button, destroyButtons } = createSheet('Parcelle');
  panel.dataset.forgeParcel = '';
  const info = document.createElement('div');
  info.style.whiteSpace = 'pre-line';
  let cell = { x: 0, y: 0 };
  const clear = button(() => {
    if (parcel >= 0) emit({ type: 'clearParcel', ...cell });
  });
  clear.dataset.forgeClear = '';
  const closeButton = button(() => close());
  closeButton.textContent = 'Fermer';
  panel.appendChild(info);
  panel.appendChild(clear);
  panel.appendChild(closeButton);
  host.appendChild(panel);

  let parcel = -1;
  let shown = '';
  /** Emplacement réservé : « Terre inconnue », sans bouton. */
  let unknown = false;
  function close(): void {
    parcel = -1;
    shown = '';
    unknown = false;
    clear.style.display = '';
    panel.style.display = 'none';
  }
  const update = (): void => {
    if (parcel < 0 || island === null || unknown) return;
    if (island.stateOf(parcel) !== 'reperee') {
      close();
      return;
    }
    const sheet = parcelSheet(world, data, island, parcel);
    const key = `${sheet.text}|${sheet.clear}`;
    if (key === shown) return;
    shown = key;
    info.textContent = sheet.text;
    clear.textContent = sheet.clear;
    clear.disabled = !sheet.ready;
    clear.style.opacity = sheet.ready ? '1' : '0.55';
  };

  return {
    open: (x, y) => {
      close();
      const index = island?.parcelAt(x, y) ?? -1;
      if (island !== null && index >= 0 && island.layout.parcels[index]!.reservee) {
        unknown = true;
        info.textContent = unknownLandText(data);
        clear.style.display = 'none';
        panel.style.display = 'block';
        return;
      }
      if (island === null || index < 0 || island.stateOf(index) !== 'reperee') return;
      parcel = index;
      cell = { x, y };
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
