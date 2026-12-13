/**
 * Vue énergie : carte grisée, câbles (visibles seulement ici), sources et
 * machines à la couleur de la source de leur réseau, machines électriques non
 * alimentées en rouge avec un « ! ». Ne lit que le monde et les réseaux ; la
 * géométrie n'est reconstruite que quand le monde change.
 */
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import {
  TILE_SIZE,
  type BeltCell,
  type GameData,
  type MachineId,
  type MachineState,
  type PowerQuery,
  type WorldState,
} from '../core/types';
import { parseColor } from './color';
import { isoX, isoY } from './iso';
import { drawCube } from './tiles';

/** Mode de la vue : consultation, pose ou retrait de câbles ; null : vue fermée. */
export type EnergyMode = 'inspect' | 'cable' | 'cableErase' | null;

const DIM_COLOR = 0x3d4047;
const DIM_ALPHA = 0.78;
/** Câble d'un réseau sans source. */
const NO_SOURCE_COLOR = 0xe8e8e8;
/** Machine qui ne consomme rien. */
const IDLE_COLOR = 0x8a8d94;
const ALERT_COLOR = 0xff2a2a;
const ERASE_COLOR = 0xff5555;
const TRACE_COLOR = 0xffffff;
const OUTLINE = 0xffffff;
const CABLE_WIDTH = 5;

export interface EnergyView {
  readonly layer: Container;
  setMode(mode: EnergyMode): void;
  active(): boolean;
  /** Rectangle visible, en pixels monde projetés (fond grisé). */
  setView(minX: number, minY: number, maxX: number, maxY: number): void;
  setPreview(cells: readonly BeltCell[] | null): void;
  sync(): void;
  destroy(): void;
}

export function createEnergyView(world: Readonly<WorldState>, data: Readonly<GameData>, power: PowerQuery): EnergyView {
  const { width } = world.grid;
  const layer = new Container();
  layer.eventMode = 'none';
  layer.interactiveChildren = false;
  layer.visible = false;
  const dim = new Sprite(Texture.WHITE);
  dim.tint = DIM_COLOR;
  dim.alpha = DIM_ALPHA;
  const cables = new Graphics();
  const marks = new Container();
  const preview = new Graphics();
  layer.addChild(dim, cables, marks, preview);

  let mode: EnergyMode = null;
  let drawn = -1;

  const centerX = (x: number, y: number): number => isoX((x + 0.5) * TILE_SIZE, (y + 0.5) * TILE_SIZE);
  const centerY = (x: number, y: number): number => isoY((x + 0.5) * TILE_SIZE, (y + 0.5) * TILE_SIZE);
  const colorOf = (source: MachineId | null): number =>
    source === null ? NO_SOURCE_COLOR : parseColor(data.machines.find((d) => d.id === source)?.color, NO_SOURCE_COLOR);
  /** Petit losange au centre d'une case (nœud de câble, aperçu). */
  const node = (g: Graphics, x: number, y: number, color: number, size: number): void => {
    const cx = centerX(x, y);
    const cy = centerY(x, y);
    g.poly([cx, cy - size / 2, cx + size, cy, cx, cy + size / 2, cx - size, cy]).fill(color);
  };

  const drawCables = (): void => {
    cables.clear();
    for (const net of power.networks()) {
      const color = colorOf(net.source);
      let linked = false;
      for (const i of net.cells) {
        const x = i % width;
        const y = (i - x) / width;
        if (x < width - 1 && world.cables[i + 1]) {
          linked = true;
          cables.moveTo(centerX(x, y), centerY(x, y)).lineTo(centerX(x + 1, y), centerY(x + 1, y));
        }
        if (world.cables[i + width]) {
          linked = true;
          cables.moveTo(centerX(x, y), centerY(x, y)).lineTo(centerX(x, y + 1), centerY(x, y + 1));
        }
      }
      // Sans ligne nouvelle, `stroke` repasserait sur la forme précédente.
      if (linked) cables.stroke({ width: CABLE_WIDTH, color });
      for (const i of net.cells) node(cables, i % width, Math.floor(i / width), color, 8);
    }
  };

  const electric = (m: Readonly<MachineState>): boolean => {
    const bal = data.balance.machines[m.machine];
    const level = m.level ?? 1;
    return ((level > 1 ? bal?.levels?.[level - 2]?.powerKw : bal?.powerKw) ?? 0) > 0;
  };

  const drawMachines = (): void => {
    for (const c of marks.removeChildren()) c.destroy();
    // Du fond vers l'avant, pour que les volumes se recouvrent correctement.
    const sorted = [...world.machines].sort((a, b) => a.x + a.y - (b.x + b.y));
    for (const m of sorted) {
      const def = data.machines.find((d) => d.id === m.machine);
      const size = m.size ?? 1;
      let source: MachineId | null = null;
      for (let c = 0; c < size * size && source === null; c += 1) {
        source = power.networkAt(m.x + (c % size), m.y + Math.floor(c / size))?.source ?? null;
      }
      const g = new Graphics();
      let alert = false;
      if (def?.kind === 'generator') {
        drawCube(g, colorOf(m.machine), 22);
        g.poly([0, -22, TILE_SIZE, TILE_SIZE / 2 - 22, 0, TILE_SIZE - 22, -TILE_SIZE, TILE_SIZE / 2 - 22]).stroke({
          width: 3,
          color: OUTLINE,
        });
        g.circle(0, TILE_SIZE / 2 - 22, 5).fill(OUTLINE);
      } else if (!electric(m)) {
        drawCube(g, IDLE_COLOR, 6);
      } else if (source !== null) {
        drawCube(g, colorOf(source), 14);
      } else {
        alert = true;
        drawCube(g, ALERT_COLOR, 14);
        // « ! » au-dessus de la machine.
        g.roundRect(-4, -46, 8, 20, 3).fill(ALERT_COLOR).stroke({ width: 2, color: OUTLINE });
        g.circle(0, -18, 5).fill(ALERT_COLOR).stroke({ width: 2, color: OUTLINE });
      }
      if (alert) {
        g.poly([0, -14, TILE_SIZE, TILE_SIZE / 2 - 14, 0, TILE_SIZE - 14, -TILE_SIZE, TILE_SIZE / 2 - 14]).stroke({
          width: 2,
          color: OUTLINE,
        });
      }
      g.position.set(isoX(m.x * TILE_SIZE, m.y * TILE_SIZE), isoY(m.x * TILE_SIZE, m.y * TILE_SIZE));
      g.scale.set(size);
      marks.addChild(g);
    }
  };

  const sync = (): void => {
    if (mode === null || world.revision === drawn) return;
    drawn = world.revision;
    drawCables();
    drawMachines();
  };

  return {
    layer,
    setMode(next) {
      mode = next;
      layer.visible = next !== null;
      preview.clear();
      drawn = -1;
      sync();
    },
    active: () => mode !== null,
    setView(minX, minY, maxX, maxY) {
      dim.position.set(minX, minY);
      dim.width = maxX - minX;
      dim.height = maxY - minY;
    },
    setPreview(cells) {
      preview.clear();
      for (const c of cells ?? []) node(preview, c.x, c.y, mode === 'cableErase' ? ERASE_COLOR : TRACE_COLOR, 16);
    },
    sync,
    destroy() {
      layer.destroy({ children: true });
    },
  };
}
