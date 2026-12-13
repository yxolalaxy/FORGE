/**
 * Indicateur d'énergie (F2.2) : demande / production du réseau, affiché dès
 * qu'il y a au moins un générateur ou une machine électrique. Lit
 * `world.power` et `world.machines` sans jamais les écrire.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { GameData, PowerState, WorldState } from '../core/types';

export interface EnergyHandle {
  /** À chaque image : ne touche au DOM que si une valeur affichée change. */
  update(): void;
  destroy(): void;
}

/** Vrai si le monde contient un générateur ou une machine électrique. */
export function hasPowerGrid(world: Readonly<WorldState>, data: Readonly<GameData>): boolean {
  for (const m of world.machines) {
    if ((m.level ?? 1) > 1 || (data.balance.machines[m.machine]?.powerKw ?? 0) > 0) return true;
    if (data.machines.find((d) => d.id === m.machine)?.kind === 'generator') return true;
  }
  return false;
}

/** Texte de l'indicateur, ex. « ⚡ 45 / 60 kW » ou « ⚡ 90 / 60 kW · 66 % ». */
export function energyText(p: Readonly<PowerState>): string {
  const base = `⚡ ${p.demandKw} / ${p.capacityKw} kW`;
  if (p.demandKw <= p.capacityKw) return base;
  return `${base} · ${Math.floor((p.suppliedKw * 100) / p.demandKw)} %`;
}

export function initEnergyIndicator(
  parent: HTMLElement,
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
): EnergyHandle {
  const el = document.createElement('div');
  el.dataset.forgeEnergy = '';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', 'Énergie : demande sur production');
  Object.assign(el.style, {
    padding: '6px 12px',
    borderRadius: '10px',
    color: '#e8e8e8',
    background: 'rgba(20, 22, 27, 0.82)',
    pointerEvents: 'none',
    display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  parent.appendChild(el);

  let revision = -1;
  let visible = false;
  let demand = -1;
  let capacity = -1;
  let supplied = -1;
  const update = (): void => {
    if (world.revision !== revision) {
      revision = world.revision;
      visible = hasPowerGrid(world, data);
      el.style.display = visible ? 'block' : 'none';
    }
    if (!visible) return;
    const p = world.power;
    if (p.demandKw === demand && p.capacityKw === capacity && p.suppliedKw === supplied) return;
    demand = p.demandKw;
    capacity = p.capacityKw;
    supplied = p.suppliedKw;
    el.textContent = energyText(p);
    el.style.color = world.power.demandKw > world.power.capacityKw ? '#ff9b8a' : '#8fe388';
  };
  update();

  return { update, destroy: () => el.remove() };
}
