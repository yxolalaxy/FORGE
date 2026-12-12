/**
 * Garde-fou permanent : la simulation tourne sans écran.
 * - src/sim/** n'importe jamais render, ui, input ni pixi.js ;
 * - src/core/types.ts n'importe rien ;
 * - src/input/** n'importe jamais pixi.js, render ni sim ;
 * - src/input/camera.ts (logique pure) n'importe que ../core/types.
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

const inputSources = import.meta.glob('../../src/input/**/*.ts', {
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

/** Vrai si le spécificateur vise un domaine interdit à l'entrée (pixi.js, render, sim). */
function isForbiddenForInput(spec: string): boolean {
  if (/^pixi\.js(\/|$)/.test(spec) || /^@pixi\//.test(spec)) return true;
  return spec.split('/').some((segment) => segment === 'render' || segment === 'sim');
}

describe('architecture — l’entrée ne dépend ni de Pixi, ni du rendu, ni de la simulation', () => {
  it('le détecteur d’imports de l’entrée repère pixi.js, render et sim', () => {
    const sample = [
      "import { Container } from 'pixi.js';",
      "import type { RendererHandle } from '../render/index';",
      "import { step } from '../sim';",
      "import type { Camera } from '../core/types';",
      "import { panCamera } from './camera';",
    ].join('\n');
    expect(specifiers(sample).filter(isForbiddenForInput)).toEqual(['pixi.js', '../render/index', '../sim']);
  });

  it('src/input contient camera.ts et index.ts', () => {
    const names = Object.keys(inputSources).map((p) => p.split('/').pop());
    expect(names).toEqual(expect.arrayContaining(['camera.ts', 'index.ts']));
  });

  it.each(Object.entries(inputSources))('%s n’importe ni pixi.js, ni render, ni sim', (_path, source) => {
    expect(specifiers(source).filter(isForbiddenForInput)).toEqual([]);
  });

  it('src/input/camera.ts n’importe que ../core/types', () => {
    const entry = Object.entries(inputSources).find(([p]) => p.endsWith('/input/camera.ts'));
    expect(entry).toBeDefined();
    const source = entry?.[1] ?? '';
    expect([...new Set(specifiers(source))]).toEqual(['../core/types']);
  });

  it('src/input/camera.ts ne touche ni au DOM ni à l’horloge', () => {
    const entry = Object.entries(inputSources).find(([p]) => p.endsWith('/input/camera.ts'));
    const code = (entry?.[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\b(document|window|requestAnimationFrame|performance|Date|Math\.random|HTMLElement|PointerEvent|WheelEvent)\b/);
  });
});
