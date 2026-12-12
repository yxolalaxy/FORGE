/**
 * Domaine rendu : tuiles posées (F0.3), mises à jour de façon incrémentale.
 * F1.1 : seules les cases TILE_BLOCK sont dessinées ici ; TILE_MACHINE est
 * laissé à la couche machines (machines.ts). Le passage bloc ↔ machine sur une
 * même case libère ou reprend le sprite.
 *
 * - Rien n'est fait tant que `world.revision` ne change pas (aucune allocation).
 * - Sinon, on compare `world.tiles` à une copie fantôme locale et on ne touche
 *   qu'aux cases différentes.
 * - Un Sprite par tuile occupée, texture partagée Texture.WHITE teintée :
 *   Pixi regroupe tout en quelques appels de dessin. Les sprites libérés sont
 *   cachés et réutilisés (pool), jamais détruits en cours de partie.
 *
 * Lit `world`, ne l'écrit jamais. N'importe que ../core/types et pixi.js.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { TILE_BLOCK, TILE_EMPTY, TILE_SIZE, type WorldState } from '../core/types';

/** Couleur de la tuile générique (TILE_BLOCK). */
const TILE_COLOR = 0xc8873a;
/** Marge intérieure en pixels monde : laisse voir les lignes de grille. */
const TILE_INSET = 1;
const TILE_DRAW_SIZE = TILE_SIZE - 2 * TILE_INSET;

export interface TilesView {
  /** Conteneur à insérer dans la couche monde (entre fond et lignes). */
  readonly layer: Container;
  /** Resynchronise les sprites si `world.revision` a changé. */
  sync(): void;
}

export function createTilesView(world: Readonly<WorldState>): TilesView {
  const { width, height } = world.grid;
  const count = width * height;

  const layer = new Container();
  // Pas d'interaction : l'entrée passe par le DOM.
  layer.eventMode = 'none';
  layer.interactiveChildren = false;

  /** Copie fantôme de world.tiles (dernière valeur vue par case). */
  const shadow = new Int32Array(count).fill(TILE_EMPTY);
  /** Sprite affiché par case (null si vide). */
  const sprites: (Sprite | null)[] = new Array<Sprite | null>(count).fill(null);
  /** Sprites cachés, prêts à être réutilisés. */
  const free: Sprite[] = [];
  let lastRevision = -1;

  const acquire = (): Sprite => {
    const reused = free.pop();
    if (reused) return reused;
    const s = new Sprite(Texture.WHITE);
    s.tint = TILE_COLOR;
    s.width = TILE_DRAW_SIZE;
    s.height = TILE_DRAW_SIZE;
    layer.addChild(s);
    return s;
  };

  const sync = (): void => {
    const revision = world.revision;
    if (revision === lastRevision) return;

    const tiles = world.tiles;
    for (let i = 0; i < count; i++) {
      const kind = tiles[i] ?? TILE_EMPTY;
      if (kind === shadow[i]) continue;

      const current = sprites[i] ?? null;
      if (kind === TILE_BLOCK) {
        if (!current) {
          const s = acquire();
          s.position.set(
            (i % width) * TILE_SIZE + TILE_INSET,
            Math.floor(i / width) * TILE_SIZE + TILE_INSET,
          );
          s.visible = true;
          sprites[i] = s;
        }
      } else if (current) {
        current.visible = false;
        free.push(current);
        sprites[i] = null;
      }
      shadow[i] = kind;
    }
    lastRevision = revision;
  };

  return { layer, sync };
}
