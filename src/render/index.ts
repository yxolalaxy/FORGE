/**
 * Domaine rendu : affichage PixiJS. Lit l'état du monde, ne le modifie jamais.
 * F0.1 : canvas plein écran, fond uni, repère centré.
 */
import { Application, Graphics } from 'pixi.js';

/** Couleur de fond : identique au CSS de index.html (#14161b). */
const BACKGROUND = 0x14161b;
/** Au-delà de 2, coût GPU élevé sur mobile pour un gain invisible. */
const MAX_RESOLUTION = 2;
const MARKER_HALF = 16;
const MARKER_COLOR = 0xe8a33d;

export interface RendererHandle {
  destroy(): void;
}

export async function initRenderer(host: HTMLElement): Promise<RendererHandle> {
  const app = new Application();
  await app.init({
    resizeTo: window,
    background: BACKGROUND,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, MAX_RESOLUTION),
  });
  host.appendChild(app.canvas);

  // Repère créé une seule fois ; seule sa position change au redimensionnement.
  const marker = new Graphics()
    .moveTo(-MARKER_HALF, 0)
    .lineTo(MARKER_HALF, 0)
    .moveTo(0, -MARKER_HALF)
    .lineTo(0, MARKER_HALF)
    .stroke({ width: 3, color: MARKER_COLOR, cap: 'round' });
  app.stage.addChild(marker);

  const recenter = (): void => {
    marker.position.set(app.screen.width / 2, app.screen.height / 2);
  };
  recenter();
  app.renderer.on('resize', recenter);

  let destroyed = false;
  return {
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      app.renderer.off('resize', recenter);
      // removeView: retire le canvas du DOM ; children: libère le repère.
      app.destroy({ removeView: true }, { children: true });
    },
  };
}
