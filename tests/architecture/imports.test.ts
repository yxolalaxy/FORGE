/**
 * Garde-fou permanent : la simulation tourne sans écran.
 * - src/sim/** n'importe jamais render, ui, input ni pixi.js ;
 * - src/core/types.ts n'importe rien.
 *
 * Les sources sont lues via import.meta.glob (?raw) : pas besoin de @types/node.
 */
import { describe, expect, it } from 'vitest';

const simSources = import.meta.glob('../../src/sim/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const typesSource = import.meta.glob('../../src/core/types.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Extrait les spécificateurs de modules (import/export from, import(), require()). */
function specifiers(source: string): string[] {
  const out: string[] = [];
  const patterns = [
    /\bimport\s+(?:type\s+)?[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bexport\s+(?:type\s+)?[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) {
    for (const m of source.matchAll(re)) {
      if (m[1] !== undefined) out.push(m[1]);
    }
  }
  return out;
}

/** Vrai si le spécificateur vise un domaine interdit à la simulation. */
function isForbidden(spec: string): boolean {
  if (/^pixi\.js(\/|$)/.test(spec) || /^@pixi\//.test(spec)) return true;
  return spec
    .split('/')
    .some((segment) => segment === 'render' || segment === 'ui' || segment === 'input');
}

describe('architecture — détecteur d’imports (auto-contrôle)', () => {
  it('repère les imports interdits', () => {
    const sample = [
      "import { Application } from 'pixi.js';",
      "import type { X } from '../render/index';",
      "export { y } from '../ui';",
      "import '../input/gestes';",
      "const m = await import('../render');",
    ].join('\n');
    expect(specifiers(sample).filter(isForbidden)).toHaveLength(5);
  });

  it('laisse passer les imports autorisés', () => {
    const sample = "import type { WorldState } from '../core/types';\nexport { step } from './world';";
    expect(specifiers(sample).filter(isForbidden)).toEqual([]);
  });
});

describe('architecture — la simulation tourne sans écran', () => {
  it('src/sim contient au moins un fichier .ts', () => {
    expect(Object.keys(simSources).length).toBeGreaterThan(0);
  });

  it.each(Object.entries(simSources))('%s n’importe ni render, ui, input ni pixi.js', (_path, source) => {
    expect(specifiers(source).filter(isForbidden)).toEqual([]);
  });

  it('src/core/types.ts ne contient aucun import', () => {
    const sources = Object.values(typesSource);
    expect(sources).toHaveLength(1);
    const source = sources[0] ?? '';
    expect(specifiers(source)).toEqual([]);
    expect(source).not.toMatch(/^\s*import\b/m);
  });
});
