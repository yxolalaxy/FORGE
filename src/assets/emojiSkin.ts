/**
 * Remplace à l'affichage les emojis des panneaux HTML par les images du pack
 * (`symbols` de data/sprites.json), sans toucher aux textes du jeu. L'arbre des
 * compétences garde ses emojis.
 */
import { packImageUrl } from './packImages';
import looks from '../../data/sprites.json';

const KEPT = '[data-forge-tree], option, textarea';
const bare = (s: string): string => s.replace(/\uFE0F/g, '');
const symbols = new Map(Object.keys(looks.symbols).map((s) => [bare(s), s]));
const PATTERN = new RegExp(`(${[...symbols.keys()].join('|')})\\uFE0F?`, 'gu');

/** Morceaux d'un texte : chaînes, et symboles à remplacer (indices impairs). */
export function splitSymbols(text: string): string[] {
  return text.split(PATTERN).map((part, i) => (i % 2 === 1 ? (symbols.get(part) as string) : part));
}

function skin(node: Text): void {
  const parts = splitSymbols(node.data);
  if (parts.length === 1 || node.parentElement === null || node.parentElement.closest(KEPT)) return;
  // Un seul élément : la mise en page des boutons « flex » ne change pas.
  const out = document.createElement('span');
  parts.forEach((part, i) => {
    if (i % 2 === 0) {
      if (part !== '') out.append(part);
      return;
    }
    const img = document.createElement('img');
    img.src = packImageUrl('symbols', part) as string;
    img.alt = part;
    Object.assign(img.style, { width: '1.4em', height: '1.4em', objectFit: 'contain', verticalAlign: 'middle' } satisfies Partial<CSSStyleDeclaration>);
    out.append(img);
  });
  node.replaceWith(out);
}

function walk(root: Node): void {
  if (root instanceof Text) return skin(root);
  for (const child of [...root.childNodes]) walk(child);
}

export function skinEmojis(root: HTMLElement): void {
  walk(root);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') walk(r.target);
      else for (const added of r.addedNodes) if (added.isConnected) walk(added);
    }
  }).observe(root, { childList: true, characterData: true, subtree: true });
}
