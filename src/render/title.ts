/**
 * Fond de l'écran titre : ciel, mer, silhouette de l'île et tour de lancement,
 * en formes simples. Application PixiJS à part, détruite à la fermeture du menu ;
 * dessinée une fois, puis à chaque changement de taille.
 */
import { Application, Graphics } from 'pixi.js';

const SKY = [0x1b2440, 0x2b3a5e, 0x4a5578, 0x8a6a70, 0xd98e5f] as const;
const SEA = 0x1f4f72;
const SHINE = 0x3f7da0;
const LAND = 0x18202b;
const BEACH = 0x33383f;
const LIGHT = 0xffd54a;
/** Hauteur de l'horizon (fraction de l'écran). */
const HORIZON = 0.4;

function draw(g: Graphics, width: number, height: number): void {
  const sea = height * HORIZON;
  const u = Math.min(width, height * 0.8) / 100;
  const cx = width / 2;
  g.clear();
  SKY.forEach((color, k) => g.rect(0, (sea * k) / SKY.length, width, sea / SKY.length + 1).fill(color));
  g.rect(0, sea, width, height - sea).fill(SEA);
  for (let k = 1; k <= 5; k += 1) g.rect(cx - u * (30 - k * 4), sea + u * k * 5, u * (60 - k * 8), u * 0.6).fill(SHINE);
  // Île : plage plate, puis collines.
  g.ellipse(cx, sea, u * 46, u * 3.5).fill(BEACH);
  const hills: Array<[number, number]> = [[-44, 0], [-34, -6], [-26, -5], [-16, -13], [-6, -8], [2, -7], [22, -7], [30, -11], [38, -4], [44, 0]];
  g.poly(hills.flatMap(([x, y]) => [cx + x * u, sea + y * u])).fill(LAND);
  // Tour de lancement : mât en treillis, bras, puis la fusée.
  const foot = sea - 7 * u;
  const top = foot - 30 * u;
  const mast = cx + 8 * u;
  g.moveTo(mast, foot).lineTo(mast, top).moveTo(mast + 5 * u, foot).lineTo(mast + 5 * u, top);
  for (let y = foot; y > top + u; y -= 5 * u) g.moveTo(mast, y).lineTo(mast + 5 * u, y - 5 * u).moveTo(mast, y - 5 * u).lineTo(mast + 5 * u, y - 5 * u);
  g.moveTo(mast, top + 8 * u).lineTo(mast - 4 * u, top + 8 * u).moveTo(mast, foot - 9 * u).lineTo(mast - 4 * u, foot - 9 * u);
  g.stroke({ width: Math.max(1.5, u * 0.7), color: LAND });
  const rocket = mast - 7 * u;
  g.roundRect(rocket - 3 * u, foot - 24 * u, 6 * u, 21 * u, u).fill(LAND);
  g.poly([rocket - 3 * u, foot - 23 * u, rocket, foot - 31 * u, rocket + 3 * u, foot - 23 * u]).fill(LAND);
  g.poly([rocket - 3 * u, foot - 10 * u, rocket - 6 * u, foot, rocket - 3 * u, foot - 3 * u]).fill(LAND);
  g.poly([rocket + 3 * u, foot - 10 * u, rocket + 6 * u, foot, rocket + 3 * u, foot - 3 * u]).fill(LAND);
  g.circle(rocket, foot - 19 * u, u).fill(LIGHT);
  g.circle(mast + 2.5 * u, top - u, u * 0.8).fill(LIGHT);
}

/** Ajoute le fond dans `parent` (plein écran) ; renvoie de quoi le retirer. */
export function createTitleBackdrop(parent: HTMLElement): () => void {
  const app = new Application();
  let ready = false;
  let gone = false;
  const g = new Graphics();
  const redraw = (): void => {
    draw(g, app.screen.width, app.screen.height);
    app.render();
  };
  const destroy = (): void => {
    app.renderer.off('resize', redraw);
    app.destroy({ removeView: true }, { children: true });
  };
  void app
    .init({ resizeTo: window, autoStart: false, antialias: true, autoDensity: true, resolution: Math.min(window.devicePixelRatio || 1, 2) })
    .then(() => {
      ready = true;
      if (gone) return destroy();
      Object.assign(app.canvas.style, { position: 'fixed', inset: '0', zIndex: '-1' });
      app.stage.addChild(g);
      parent.appendChild(app.canvas);
      app.renderer.on('resize', redraw);
      redraw();
    })
    .catch((err: unknown) => console.error(err));
  return () => {
    gone = true;
    if (ready) destroy();
  };
}
