/**
 * Fiche d'une machine posée (F2.3) : niveau, débit, énergie et bouton
 * d'amélioration. Lit le monde sans l'écrire : émet `upgradeMachine`.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { capacityOf, expandCost, expandPieces, refundPieces, machineCovers, finiteStockAt, unlockedRecipes } from '../core/types';
import type { Command, GameData, MachineState, PieceCost, WorldState } from '../core/types';
import { formatGold } from './market';
import { iconText } from './artwork';
import { TOUCH_TARGET_PX } from './layout';
import { packIcon } from '../assets/packImages';
import { createSheet } from './sheet';

export interface MachinePanelHandle {
  /** Ouvre la fiche de la machine en (x, y) ; la ferme s'il n'y en a pas. */
  open(x: number, y: number): void;
  close(): void;
  /** À chaque image : ne touche au DOM que si la fiche change. */
  update(): void;
  destroy(): void;
}

/** Contenu de la fiche d'une machine. */
export interface MachineSheet {
  text: string;
  /** Libellé du bouton d'amélioration ; null : pas de bouton. */
  upgrade: string | null;
  /** Vrai si l'amélioration serait acceptée. */
  ready: boolean;
  /** Vrai si la machine a un sens (bouton « Tourner »). */
  rotatable: boolean;
  /** Recettes débloquées (machine à recette) : une icône chacune. */
  recipes: Array<{ id: string; name: string; emoji: string; color: string; active: boolean }>;
}

/** Vrai si un câble passe sous l'une des cases de la machine. */
function isWired(world: Readonly<WorldState>, m: Readonly<MachineState>): boolean {
  const size = m.size ?? 1;
  for (let dy = 0; dy < size; dy += 1) {
    for (let dx = 0; dx < size; dx += 1) if (world.cables[(m.y + dy) * world.grid.width + m.x + dx]) return true;
  }
  return false;
}

/** « 100 or · 2 🔩 » et ce qui manque (chaîne vide : rien). */
function costText(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  gold: number,
  pieces: Readonly<PieceCost> = {},
): { price: string; missing: string } {
  const icon = (id: string): string => data.pieces?.find((p) => p.id === id)?.icone ?? id;
  const price = [formatGold(gold)];
  const missing = gold > world.gold ? [formatGold(gold - world.gold)] : [];
  for (const [id, n] of Object.entries(pieces)) {
    price.push(`${n} ${icon(id)}`);
    const lack = n - (world.pieces?.[id] ?? 0);
    if (lack > 0) missing.push(`${lack} ${icon(id)}`);
  }
  return { price: price.join(' · '), missing: missing.length > 0 ? `\nManque : ${missing.join(' · ')}` : '' };
}

export function machineSheet(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  m: Readonly<MachineState>,
  /** Extracteur sans gisement compatible. */
  barren = false,
): MachineSheet {
  const def = data.machines.find((d) => d.id === m.machine);
  const bal = data.balance.machines[m.machine];
  const level = m.level ?? 1;
  const current = level > 1 ? bal?.levels?.[level - 2] : undefined;
  const next = bal?.levels?.[level - 1];
  const speed = current?.speed ?? 1;
  const power = current?.powerKw ?? bal?.powerKw ?? 0;
  const lines = [`${def?.name ?? m.machine}${bal?.levels || bal?.expand ? ` — niveau ${level}` : ''}`];
  if (def?.kind === 'extractor') lines.push(`Débit : ${(bal?.ratePerMin ?? 0) * speed} / min`);
  else if (def?.kind === 'crafter') lines.push(`Vitesse : ×${speed}`);
  const stock = def?.kind === 'extractor' ? finiteStockAt(world, data, m.x, m.y) : null;
  if (stock) lines.push(stock.left > 0 ? `Reste dans le sol : ${stock.left} / ${stock.total}` : 'Sol épuisé : démolis pour construire ici');
  if (barren) lines.push('⚠ Aucun gisement compatible : ne produit rien');
  if (def?.kind === 'extractor' || def?.kind === 'crafter') {
    lines.push(power > 0 ? `Énergie : ${power} kW` : 'Sans énergie');
    if (power > 0 && !isWired(world, m)) lines.push('⚠ Non reliée : aucun câble');
  }
  if (def?.kind === 'crafter') {
    const names = (stacks: readonly { item: string; count: number }[]): string =>
      stacks.map((s) => `${s.count} ${data.items.find((i) => i.id === s.item)?.name ?? s.item}`).join(' + ');
    const active = data.recipes.find((r) => r.id === m.recetteId);
    if (active) lines.push(`• ${names(active.inputs)} → ${names(active.outputs)}`);
  }
  if (def?.kind === 'storage') {
    const total = m.buffer.reduce((n, s) => n + s.count, 0);
    lines.push(`Contenu : ${total} / ${bal ? capacityOf(bal, level) : 0}`);
    if (total === 0) lines.push('• vide');
    const name = (id: string): string => data.items.find((i) => i.id === id)?.name ?? id;
    for (const s of m.buffer) lines.push(`• ${name(s.item)} × ${s.count}`);
    const spare = Object.entries(world.reserve ?? {}).filter(([, n]) => n > 0);
    if (spare.length > 0) lines.push(`Réserve : ${spare.map(([id, n]) => `${n} ${name(id)}`).join(', ')}`);
  }
  if (def?.kind === 'generator') {
    const fuels = def.fuels?.map((f) => data.items.find((i) => i.id === f)?.name ?? f).join(', ');
    lines.push(`Produit ${bal?.outputKw ?? 0} kW`);
    lines.push(def.renewable ? 'En continu, sans combustible' : `Combustible : ${fuels ?? 'bois ou charbon de bois'}`);
  }
  const refund = Math.floor((m.paid ?? 0) / 2);
  const back = Object.entries(bal ? refundPieces(bal, level) : {})
    .map(([id, n]) => ` · ${n} ${data.pieces?.find((p) => p.id === id)?.icone ?? id}`)
    .join('');
  lines.push(`Démolir rend ${formatGold(refund)}${back}`);
  const recipes = def?.kind !== 'crafter' ? [] : unlockedRecipes(world, data, m.machine).map((r) => {
    const item = data.items.find((i) => i.id === r.outputs[0]?.item);
    return { id: r.id, name: item?.name ?? r.id, emoji: item?.emoji ?? '?', color: item?.color ?? '#c9c2b0', active: r.id === m.recetteId };
  });
  const rotatable = def?.kind === 'extractor' || def?.kind === 'crafter' || def?.kind === 'storage';
  if (bal?.expand) {
    const cost = expandCost(bal.expand, level);
    const { price, missing } = costText(world, data, cost, expandPieces(bal.expand, level));
    const upgrade = `Agrandir (+${bal.expand.capacity}) — ${price}${missing}`;
    return { text: lines.join('\n'), upgrade, ready: missing === '', rotatable, recipes };
  }
  if (next === undefined) return { text: lines.join('\n'), upgrade: null, ready: false, rotatable, recipes };
  const locked = data.research.some((r) => r.unlocksLevel === level + 1 && !world.research.done.includes(r.id));
  const gain = `×${next.speed}, ${next.powerKw} kW`;
  const { price, missing } = costText(world, data, next.cost, next.pieces);
  return {
    text: lines.join('\n'),
    upgrade: locked
      ? `🔒 Niveau ${level + 1} (${gain}) — à rechercher`
      : `Niveau ${level + 1} (${gain}) — ${price}${missing}`,
    ready: !locked && missing === '',
    rotatable,
    recipes,
  };
}

export function initMachinePanel(
  host: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
  emit: (cmd: Command) => void,
  isBarren: (m: Readonly<MachineState>) => boolean = () => false,
  notify: (text: string) => void = () => {},
): MachinePanelHandle {
  const { panel, button, destroyButtons } = createSheet('Machine');
  panel.dataset.forgeMachine = '';

  const info = document.createElement('div');
  info.dataset.forgeMachineInfo = '';
  info.style.whiteSpace = 'pre-line';
  let cell: { x: number; y: number } | null = null;
  const upgrade = button(() => {
    if (cell !== null) emit({ type: 'upgradeMachine', x: cell.x, y: cell.y });
  });
  upgrade.dataset.forgeUpgrade = '';
  const rotate = button(() => {
    if (cell !== null) emit({ type: 'rotate', x: cell.x, y: cell.y });
  });
  rotate.dataset.forgeRotate = '';
  iconText(rotate, 'rotate', 'Tourner', '⟳ ');
  const closeButton = button(() => close());
  closeButton.textContent = 'Fermer';
  const choices = document.createElement('div');
  choices.dataset.forgeRecipes = '';
  Object.assign(choices.style, { display: 'flex', flexWrap: 'wrap', gap: '8px', margin: '8px 0' } satisfies Partial<CSSStyleDeclaration>);
  const chooseRecipe = (id: string): void => {
    if (cell === null) return;
    const { x, y } = cell;
    const m = world.machines.find((o) => machineCovers(o, x, y));
    if (m === undefined || m.recetteId === id) return;
    const back = [...m.input, ...m.buffer].map((s) => `${s.count} ${data.items.find((i) => i.id === s.item)?.name ?? s.item}`);
    emit({ type: 'setRecipe', x, y, recipe: id });
    if (back.length > 0) notify(`Rendu : ${back.join(', ')}`);
  };
  panel.appendChild(info);
  panel.appendChild(choices);
  panel.appendChild(upgrade);
  panel.appendChild(rotate);
  panel.appendChild(closeButton);
  host.appendChild(panel);

  let shown = '';
  function close(): void {
    cell = null;
    shown = '';
    panel.style.display = 'none';
  }
  const update = (): void => {
    if (cell === null) return;
    const { x, y } = cell;
    const m = world.machines.find((o) => machineCovers(o, x, y));
    if (m === undefined) {
      close();
      return;
    }
    const sheet = machineSheet(world, data, m, isBarren(m));
    const key = `${sheet.text}|${sheet.upgrade}|${sheet.ready}|${sheet.recipes.map((r) => `${r.id}${r.active ? '*' : ''}`).join()}`;
    if (key === shown) return;
    shown = key;
    info.textContent = sheet.text;
    choices.replaceChildren(
      ...sheet.recipes.map((r) => {
        const icon = document.createElement('button');
        icon.type = 'button';
        const item = data.recipes.find((o) => o.id === r.id)?.outputs[0]?.item ?? r.id;
        icon.replaceChildren(packIcon('items', item, r.emoji, '32px'));
        icon.title = r.name;
        icon.setAttribute('aria-label', r.name);
        icon.setAttribute('aria-pressed', String(r.active));
        Object.assign(icon.style, {
          width: `${TOUCH_TARGET_PX}px`,
          height: `${TOUCH_TARGET_PX}px`,
          borderRadius: '50%',
          border: '2px solid #3d2a14',
          outline: r.active ? '4px solid #ffd54a' : 'none',
          background: r.color,
          fontSize: '24px',
          cursor: 'pointer',
          touchAction: 'manipulation',
        } satisfies Partial<CSSStyleDeclaration>);
        icon.onclick = () => chooseRecipe(r.id);
        return icon;
      }),
    );
    upgrade.textContent = sheet.upgrade ?? '';
    upgrade.style.display = sheet.upgrade === null ? 'none' : 'block';
    upgrade.disabled = !sheet.ready;
    upgrade.style.opacity = sheet.ready ? '1' : '0.55';
    rotate.style.display = sheet.rotatable ? 'block' : 'none';
  };

  return {
    open: (x, y) => {
      cell = { x, y };
      shown = '';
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
