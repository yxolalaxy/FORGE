/**
 * Images des portraits d'équipage et des boîtes dans les écrans HTML.
 * Sans configuration (tests, image absente) : les fonctions rendent `null`
 * et l'écran garde l'emoji des données.
 */
export interface Artwork {
  /** Personnage → URL du portrait. */
  crew: Readonly<Record<string, string>>;
  /** Palier de boîte → URL fermée et ouverte. */
  boxes: Readonly<Record<string, { closed: string; open: string }>>;
  /** Cadre de rareté → URL. */
  frames?: Readonly<Record<string, string>>;
  /** Icône d'interface (nom court) → URL. */
  ui?: Readonly<Record<string, string>>;
}

let current: Readonly<Artwork> | null = null;

export function configureArtwork(artwork: Readonly<Artwork> | null): void {
  current = artwork;
}

function image(url: string | undefined, px: number): HTMLImageElement | null {
  if (url === undefined || typeof document === 'undefined') return null;
  const img = document.createElement('img');
  img.src = url;
  img.alt = '';
  img.draggable = false;
  Object.assign(img.style, { width: `${px}px`, height: `${px}px`, objectFit: 'contain', flex: 'none', verticalAlign: 'middle', imageRendering: 'auto' });
  return img;
}

export function crewImg(id: string, px: number): HTMLImageElement | null {
  return image(current?.crew[id], px);
}

export function boxImg(id: string, open: boolean, px: number): HTMLImageElement | null {
  const box = current?.boxes[id];
  return image(box === undefined ? undefined : open ? box.open : box.closed, px);
}

export function uiImg(name: string, px: number): HTMLImageElement | null {
  return image(current?.ui?.[name], px);
}

export function frameImg(rarity: string, px: number): HTMLImageElement | null {
  return image(current?.frames?.[rarity], px);
}

/** Portrait entouré de son cadre de rareté (cadre par-dessus, même taille). */
export function framedCrew(id: string, rarity: string, px: number): HTMLElement | null {
  const portrait = crewImg(id, px);
  if (portrait === null) return null;
  const frame = frameImg(rarity, px);
  if (frame === null) return portrait;
  const holder = document.createElement('span');
  Object.assign(holder.style, { position: 'relative', display: 'inline-block', width: `${px}px`, height: `${px}px`, flex: 'none' });
  Object.assign(frame.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none' });
  holder.append(portrait, frame);
  if (rarity === 'legendaire') {
    const glint = glintImg(Math.round(px / 3));
    if (glint !== null) holder.appendChild(glint);
  }
  return holder;
}

/** Habille un panneau d'une image 9-slice (bord de 16 px à 1x) ; sans image, rien ne change. */
export function skin(node: HTMLElement, name: string, edge = 12): boolean {
  const url = current?.ui?.[name];
  if (url === undefined) return false;
  Object.assign(node.style, { border: `${edge}px solid transparent`, borderImage: `url("${url}") 32 fill / ${edge}px stretch`, background: 'none', borderRadius: '0' });
  return true;
}

/** Bouton 9-slice : image « enfoncée » le temps de l'appui. */
export function skinButton(b: HTMLElement): void {
  if (!skin(b, 'button')) return;
  const url = current?.ui?.button_pressed;
  const down = (): void => void (url !== undefined && (b.style.borderImageSource = `url("${url}")`));
  const up = (): void => void (b.style.borderImageSource = `url("${current?.ui?.button}")`);
  b.addEventListener('pointerdown', down);
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(type, up);
}

/** Halo qui tourne lentement derrière une boîte (l'appelant le place en dessous). */
export function glowImg(px: number): HTMLImageElement | null {
  const img = image(current?.ui?.box_glow, px);
  if (img === null) return null;
  Object.assign(img.style, { position: 'absolute', left: '50%', top: '50%', marginLeft: `${-px / 2}px`, marginTop: `${-px / 2}px`, pointerEvents: 'none' });
  if (typeof img.animate === 'function') img.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 14000, iterations: Infinity });
  return img;
}

/** Éclat doré animé (4 images), à poser sur un objet légendaire. S'arrête quand il quitte la page. */
export function glintImg(px: number): HTMLImageElement | null {
  const urls = [0, 1, 2, 3].map((i) => current?.ui?.[`glint_${i}`]).filter((u): u is string => u !== undefined);
  const img = urls.length === 0 ? null : image(urls[0], px);
  if (img === null) return null;
  Object.assign(img.style, { position: 'absolute', right: '-4px', top: '-4px', pointerEvents: 'none' });
  let frame = 0;
  const timer = setInterval(() => {
    if (!img.isConnected && frame > 0) {
      clearInterval(timer);
      return;
    }
    frame += 1;
    img.src = urls[frame % urls.length] as string;
  }, 160);
  return img;
}

/** Texte d'un bouton précédé de son icône ; sans image, le préfixe emoji d'origine. */
export function iconText(node: HTMLElement, name: string, text: string, fallbackPrefix: string, px = 22): void {
  const img = uiImg(name, px);
  node.textContent = img === null ? `${fallbackPrefix}${text}` : text;
  withImage(node, img);
  if (img !== null) node.style.justifyContent = 'center';
}

/** Place l'image (si elle existe) devant le texte d'un élément. */
export function withImage(node: HTMLElement, img: HTMLElement | null): HTMLElement {
  if (img === null) return node;
  Object.assign(node.style, { display: 'flex', alignItems: 'center', gap: '8px' });
  node.prepend(img);
  return node;
}
