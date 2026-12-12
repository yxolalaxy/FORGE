/**
 * Racine de composition : branche les domaines, aucune logique de jeu ni de dessin.
 * Possédé par `sauvegarde` (voir docs/handoff/f0.2-grille-camera.md).
 */
import { initInput } from './input/index';
import { initRenderer } from './render/index';
import { createWorld } from './sim/index';

async function main(): Promise<void> {
  const host = document.getElementById('app');
  if (!host) {
    throw new Error('FORGE : élément #app introuvable dans index.html');
  }
  const world = createWorld();
  const renderer = await initRenderer(host, world);
  initInput(renderer.canvas, world, (camera) => renderer.setCamera(camera));
}

main().catch((err: unknown) => {
  console.error(err);
});
