/**
 * Domaine rendu : machines posées (F1.1).
 *
 * Chaque vue (une par MachineState.id) = un Container contenant :
 * - corps : Sprite Texture.WHITE teinté (MachineDef.color, sinon repli) ;
 * - flèche : Graphics partageant un GraphicsContext unique, tournée vers `dir` ;
 * - jauge de tampon : fond + remplissage (Sprites Texture.WHITE), largeur du
 *   remplissage = total / bufferCapacity ;
 * - machine à recette (F1.3) : jauge d'entrée sous la précédente, largeur =
 *   plus grande pile d'entrée / inputCapacity.
 * Tout est en Texture.WHITE ou petite géométrie partagée : Pixi regroupe le
 * tout en quelques appels de dessin.
 *
 * Deux rythmes :
 * - `syncStructure()` : seulement si `world.revision` a changé (pose,
 *   démolition) ; crée / recycle les vues (pool, jamais détruites en partie).
 * - `update()` : à chaque image, O(machines), AUCUNE allocation : relit les
 *   tampons, ne touche un objet Pixi que si la valeur a changé ; masque les
 *   machines hors du rectangle visible (culling).
 *
 * Lit `world` et `data`, ne les écrit jamais. N'importe que ../core/types et pixi.js.
 */
import { Container, Graphics, GraphicsContext, Sprite, Texture } from 'pixi.js';
import { TILE_SIZE, type GameData, type MachineState, type WorldState } from '../core/types';
import { parseColor } from './color';

/** Corps d'une machine dont la définition (ou la couleur) manque. */
export const MACHINE_FALLBACK_COLOR = 0xc9c2b0;
const ARROW_COLOR = 0x14161b;
const GAUGE_BACK_COLOR = 0x14161b;
const GAUGE_FILL_COLOR = 0x5fd068;
/** Tampon plein : couleur distincte (production arrêtée). */
const GAUGE_FULL_COLOR = 0xf2b134;

/** Géométrie en pixels monde, dans la tuile (0..TILE_SIZE). */
const BODY_INSET = 3;
const BODY_SIZE = TILE_SIZE - 2 * BODY_INSET;
const HALF = TILE_SIZE / 2;
/** Flèche dessinée vers le nord, autour du centre de la tuile. */
const ARROW_TIP = -15;
const ARROW_BASE = -8;
const ARROW_HALF_WIDTH = 7;
/** Jauge centrée, assez étroite pour ne jamais croiser la flèche (|x| < 8). */
const GAUGE_W = 14;
const GAUGE_H = 6;
const GAUGE_X = HALF - GAUGE_W / 2;
const GAUGE_Y = HALF - GAUGE_H / 2;
const GAUGE_FILL_INSET = 1;
const GAUGE_FILL_MAX_W = GAUGE_W - 2 * GAUGE_FILL_INSET;
const GAUGE_FILL_H = GAUGE_H - 2 * GAUGE_FILL_INSET;
/** Jauge d'entrée (F1.3) : sous la jauge de sortie, hors de la flèche (|y| < 8). */
const INPUT_GAUGE_H = 4;
const INPUT_GAUGE_Y = GAUGE_Y + GAUGE_H + 1;
const INPUT_GAUGE_FILL_H = INPUT_GAUGE_H - 2 * GAUGE_FILL_INSET;
const INPUT_FILL_COLOR = 0x5aa9e6;

interface MachineView {
  readonly root: Container;
  readonly body: Sprite;
  readonly arrow: Graphics;
  readonly gaugeBack: Sprite;
  readonly gaugeFill: Sprite;
  readonly inputBack: Sprite;
  readonly inputFill: Sprite;
  /** Id de la machine affichée (0 = libre). */
  id: number;
  x: number;
  y: number;
  capacity: number;
  /** Capacité d'une pile d'entrée (0 = pas de jauge d'entrée). */
  inputCapacity: number;
  /** Dernier total affiché (−1 = à recalculer). */
  shownTotal: number;
  /** Dernière plus grande pile d'entrée affichée (−1 = à recalculer). */
  shownInput: number;
  /** Marque de passage de la dernière resynchronisation. */
  stamp: number;
}

export interface MachinesView {
  readonly layer: Container;
  /** Crée / recycle les vues si `world.revision` a changé. */
  syncStructure(): void;
  /** Jauges + culling, à chaque image, sans allocation. */
  update(): void;
  /** Rectangle visible en tuiles (bornes incluses). */
  setVisibleTiles(minX: number, minY: number, maxX: number, maxY: number): void;
  destroy(): void;
}

interface MachineLook {
  color: number;
  capacity: number;
  inputCapacity: number;
  /** Faux pour le labo : ni flèche de sortie, ni jauge de tampon. */
  hasOutput: boolean;
}

export function createMachinesView(
  world: Readonly<WorldState>,
  data: Readonly<GameData>,
): MachinesView {
  const layer = new Container();
  layer.eventMode = 'none';
  layer.interactiveChildren = false;

  // Données statiques précalculées (GameData ne change pas en partie).
  const looks = new Map<string, MachineLook>();
  for (const def of data.machines) {
    looks.set(def.id, {
      color: parseColor(def.color, MACHINE_FALLBACK_COLOR),
      capacity: data.balance.machines[def.id]?.bufferCapacity ?? 0,
      inputCapacity: def.kind === 'crafter' ? (data.balance.machines[def.id]?.inputCapacity ?? 0) : 0,
      hasOutput: def.kind !== 'lab',
    });
  }

  const arrowContext = new GraphicsContext()
    .poly([0, ARROW_TIP, ARROW_HALF_WIDTH, ARROW_BASE, -ARROW_HALF_WIDTH, ARROW_BASE])
    .fill(ARROW_COLOR);

  const views = new Map<number, MachineView>();
  /** Vues dans l'ordre de world.machines (valide tant que revision ne change pas). */
  const ordered: (MachineView | undefined)[] = [];
  const free: MachineView[] = [];
  let lastRevision = -1;
  let stamp = 0;

  // Rectangle visible ; infini tant que la caméra n'est pas connue.
  let visMinX = -Infinity;
  let visMinY = -Infinity;
  let visMaxX = Infinity;
  let visMaxY = Infinity;

  const createView = (): MachineView => {
    const root = new Container();
    const body = new Sprite(Texture.WHITE);
    body.position.set(BODY_INSET, BODY_INSET);
    body.width = BODY_SIZE;
    body.height = BODY_SIZE;
    const arrow = new Graphics(arrowContext);
    arrow.position.set(HALF, HALF);
    const gaugeBack = new Sprite(Texture.WHITE);
    gaugeBack.tint = GAUGE_BACK_COLOR;
    gaugeBack.position.set(GAUGE_X, GAUGE_Y);
    gaugeBack.width = GAUGE_W;
    gaugeBack.height = GAUGE_H;
    const gaugeFill = new Sprite(Texture.WHITE);
    gaugeFill.tint = GAUGE_FILL_COLOR;
    gaugeFill.position.set(GAUGE_X + GAUGE_FILL_INSET, GAUGE_Y + GAUGE_FILL_INSET);
    gaugeFill.width = 0;
    gaugeFill.height = GAUGE_FILL_H;
    const inputBack = new Sprite(Texture.WHITE);
    inputBack.tint = GAUGE_BACK_COLOR;
    inputBack.position.set(GAUGE_X, INPUT_GAUGE_Y);
    inputBack.width = GAUGE_W;
    inputBack.height = INPUT_GAUGE_H;
    const inputFill = new Sprite(Texture.WHITE);
    inputFill.tint = INPUT_FILL_COLOR;
    inputFill.position.set(GAUGE_X + GAUGE_FILL_INSET, INPUT_GAUGE_Y + GAUGE_FILL_INSET);
    inputFill.width = 0;
    inputFill.height = INPUT_GAUGE_FILL_H;
    root.addChild(body, arrow, gaugeBack, gaugeFill, inputBack, inputFill);
    layer.addChild(root);
    return {
      root, body, arrow, gaugeBack, gaugeFill, inputBack, inputFill,
      id: 0, x: 0, y: 0, capacity: 0, inputCapacity: 0, shownTotal: -1, shownInput: -1, stamp: 0,
    };
  };

  const isVisible = (v: MachineView): boolean =>
    v.x >= visMinX && v.x <= visMaxX && v.y >= visMinY && v.y <= visMaxY;

  const configure = (v: MachineView, m: Readonly<MachineState>): void => {
    const look = looks.get(m.machine);
    v.id = m.id;
    v.x = m.x;
    v.y = m.y;
    v.capacity = look?.capacity ?? 0;
    v.inputCapacity = look?.inputCapacity ?? 0;
    v.shownTotal = -1;
    v.shownInput = -1;
    const hasOutput = look?.hasOutput ?? true;
    v.arrow.visible = hasOutput;
    v.gaugeBack.visible = hasOutput;
    v.gaugeFill.visible = hasOutput;
    v.inputBack.visible = v.inputCapacity > 0;
    v.inputFill.visible = v.inputCapacity > 0;
    v.root.position.set(m.x * TILE_SIZE, m.y * TILE_SIZE);
    v.body.tint = look?.color ?? MACHINE_FALLBACK_COLOR;
    v.arrow.rotation = (m.dir * Math.PI) / 2;
    v.root.visible = isVisible(v);
  };

  const syncStructure = (): void => {
    const revision = world.revision;
    if (revision === lastRevision) return;
    lastRevision = revision;
    stamp++;

    const machines = world.machines;
    ordered.length = machines.length;
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (!m) continue;
      let v = views.get(m.id);
      if (!v) {
        v = free.pop() ?? createView();
        views.set(m.id, v);
      }
      configure(v, m);
      v.stamp = stamp;
      ordered[i] = v;
    }
    // Vues de machines démolies → pool.
    for (const [id, v] of views) {
      if (v.stamp === stamp) continue;
      v.root.visible = false;
      v.id = 0;
      views.delete(id);
      free.push(v);
    }
  };

  const update = (): void => {
    const machines = world.machines;
    const n = machines.length;
    for (let i = 0; i < n; i++) {
      const m = machines[i];
      if (!m) continue;
      let v = ordered[i];
      if (!v || v.id !== m.id) {
        // Commande appliquée après la synchro de cette image : rattrapage à la suivante.
        v = views.get(m.id);
        if (!v) continue;
      }

      const visible = isVisible(v);
      if (v.root.visible !== visible) v.root.visible = visible;
      if (!visible) continue;

      if (v.inputCapacity > 0) {
        const input = m.input;
        let most = 0;
        for (let k = 0; k < input.length; k++) {
          const c = input[k]?.count ?? 0;
          if (c > most) most = c;
        }
        if (most !== v.shownInput) {
          v.shownInput = most;
          v.inputFill.width = GAUGE_FILL_MAX_W * (most >= v.inputCapacity ? 1 : most / v.inputCapacity);
        }
      }

      const buffer = m.buffer;
      let total = 0;
      for (let k = 0; k < buffer.length; k++) total += buffer[k]?.count ?? 0;
      if (total === v.shownTotal) continue;
      v.shownTotal = total;

      const cap = v.capacity > 0 ? v.capacity : Math.max(total, 1);
      const ratio = total >= cap ? 1 : total / cap;
      v.gaugeFill.width = GAUGE_FILL_MAX_W * ratio;
      v.gaugeFill.tint = ratio >= 1 ? GAUGE_FULL_COLOR : GAUGE_FILL_COLOR;
    }
  };

  const setVisibleTiles = (minX: number, minY: number, maxX: number, maxY: number): void => {
    visMinX = minX;
    visMinY = minY;
    visMaxX = maxX;
    visMaxY = maxY;
  };

  const destroy = (): void => {
    layer.destroy({ children: true });
    arrowContext.destroy();
    views.clear();
    free.length = 0;
    ordered.length = 0;
  };

  return { layer, syncStructure, update, setVisibleTiles, destroy };
}
