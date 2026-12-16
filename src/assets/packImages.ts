/**
 * Images du pack pour les panneaux HTML, d'après data/sprites.json. Sans
 * entrée : `undefined`, le panneau garde alors le symbole.
 */
import looks from '../../data/sprites.json';

type Kind = 'items' | 'collection' | 'pieces' | 'wrecks' | 'blocks' | 'pnj' | 'symbols' | 'sites';

export function packImageUrl(kind: Kind, id: string): string | undefined {
  const key = (looks[kind] as Readonly<Record<string, string>>)[id];
  return key === undefined ? undefined : `${import.meta.env.BASE_URL}assets/forge_assets/png/${key}.png`;
}

/** Image d'un côté `size` (CSS), sinon le texte `symbol` (aussi si l'image manque encore dans public/assets). */
export function packIcon(kind: Kind, id: string, symbol: string, size: string): HTMLElement {
  const url = packImageUrl(kind, id);
  const el = document.createElement(url === undefined ? 'span' : 'img');
  if (url === undefined) el.textContent = symbol;
  else {
    // Image déclarée mais pas encore livrée : on retombe sur le symbole.
    el.addEventListener('error', () => {
      const span = document.createElement('span');
      span.textContent = symbol;
      span.setAttribute('aria-hidden', 'true');
      el.replaceWith(span);
    }, { once: true });
    el.setAttribute('src', url);
    el.setAttribute('alt', '');
    Object.assign(el.style, { width: size, height: size, objectFit: 'contain', verticalAlign: 'middle' } satisfies Partial<CSSStyleDeclaration>);
  }
  el.setAttribute('aria-hidden', 'true');
  return el;
}
