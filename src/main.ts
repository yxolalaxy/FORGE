/**
 * Racine de composition : branche les domaines, aucune logique de jeu ni de dessin.
 * Possédé par `sauvegarde` (voir docs/handoff/f0.1-socle.md).
 */
import { initRenderer } from './render/index';

async function main(): Promise<void> {
  const host = document.getElementById('app');
  if (!host) {
    throw new Error('FORGE : élément #app introuvable dans index.html');
  }
  await initRenderer(host);
}

main().catch((err: unknown) => {
  console.error(err);
});
