/**
 * Garde-fou permanent : la simulation tourne sans écran.
 * - src/sim/** n'importe jamais render, ui, input ni pixi.js ;
 * - src/core/types/ n'importe rien hors de lui-même ;
 * - src/input/** n'importe jamais pixi.js, render ni sim ;
 * - src/input/camera.ts (logique pure) n'importe que ../core/types ;
 * - src/ui/** n'importe jamais pixi.js, render ni sim ;
 * - src/sim/** sans horloge, hasard ni DOM (déterminisme).
 *
 * Les sources sont lues via import.meta.glob (?raw) : pas besoin de @types/node.
 */
import { describe, expect, it } from 'vitest';

const simSources = import.meta.glob('../../src/sim/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const typesSource = import.meta.glob('../../src/core/types/*.ts', {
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

  it('src/core/types/ contient un index.ts', () => {
    expect(Object.keys(typesSource).map((p) => p.split('/').pop())).toContain('index.ts');
  });

  it.each(Object.entries(typesSource))('%s n’importe que des fichiers de src/core/types', (_path, source) => {
    for (const spec of specifiers(source)) expect(spec).toMatch(/^\.\/[\w-]+$/);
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

  it('src/input/beltPath.ts (F1.2, pur) n’importe que ../core/types, sans DOM ni horloge', () => {
    const entry = Object.entries(inputSources).find(([p]) => p.endsWith('/input/beltPath.ts'));
    expect(entry).toBeDefined();
    const source = entry?.[1] ?? '';
    expect([...new Set(specifiers(source))]).toEqual(['../core/types']);
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\b(document|window|requestAnimationFrame|performance|Date|Math\.random|HTMLElement|PointerEvent)\b/);
  });

  it('src/input/camera.ts ne touche ni au DOM ni à l’horloge', () => {
    const entry = Object.entries(inputSources).find(([p]) => p.endsWith('/input/camera.ts'));
    const code = (entry?.[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\b(document|window|requestAnimationFrame|performance|Date|Math\.random|HTMLElement|PointerEvent|WheelEvent)\b/);
  });
});

const uiSources = import.meta.glob('../../src/ui/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('architecture — l’interface (src/ui) ne dépend ni de Pixi, ni du rendu, ni de la simulation', () => {
  it('src/ui contient debug.ts', () => {
    const names = Object.keys(uiSources).map((p) => p.split('/').pop());
    expect(names).toEqual(expect.arrayContaining(['debug.ts']));
  });

  it.each(Object.entries(uiSources))('%s n’importe ni pixi.js, ni render, ni sim', (_path, source) => {
    expect(specifiers(source).filter(isForbiddenForInput)).toEqual([]);
  });
});

/** Retire commentaires bloc et ligne (approximation suffisante pour du code TS). */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('architecture — la simulation est déterministe (ni horloge, ni hasard, ni DOM)', () => {
  it('le détecteur repère horloge et hasard', () => {
    const forbidden = /\b(Date|performance|Math\.random|crypto|setTimeout|setInterval|requestAnimationFrame|window|document)\b/;
    expect('const t = performance.now();').toMatch(forbidden);
    expect('const r = Math.random();').toMatch(forbidden);
    expect('new Date()').toMatch(forbidden);
    expect('const acc = elapsedMs;').not.toMatch(forbidden);
  });

  it.each(Object.entries(simSources))('%s n’utilise ni Date, performance, Math.random, timers ni DOM', (_path, source) => {
    const code = stripComments(source);
    expect(code).not.toMatch(
      /\b(Date|performance|Math\.random|crypto|setTimeout|setInterval|requestAnimationFrame|window|document)\b/,
    );
  });

  it.each(Object.entries(simSources))('%s n’importe que ../core/types ou des fichiers de src/sim', (_path, source) => {
    for (const spec of specifiers(source)) {
      expect(spec === '../core/types' || /^\.\/[\w-]+$/.test(spec)).toBe(true);
    }
  });
});

const mainSource = import.meta.glob('../../src/main.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const renderSources = import.meta.glob('../../src/render/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Vrai si le spécificateur vise un fichier JSON ou le dossier data/ à la racine. */
function isDataFile(spec: string): boolean {
  return /\.json($|\?)/.test(spec) || /^(\.\.\/)+data(\/|$)/.test(spec) || /^\/data\//.test(spec);
}

describe('architecture — F1.1 : données injectées, domaines séparés', () => {
  it('le détecteur de données repère JSON et data/ (pas ./data de src/sim)', () => {
    expect(isDataFile('../../data/items.json')).toBe(true);
    expect(isDataFile('../../data/balance')).toBe(true);
    expect(isDataFile('./x.json?raw')).toBe(true);
    expect(isDataFile('./data')).toBe(false);
    expect(isDataFile('../core/types')).toBe(false);
  });

  it('src/sim contient data.ts et rng.ts', () => {
    const names = Object.keys(simSources).map((p) => p.split('/').pop());
    expect(names).toEqual(expect.arrayContaining(['data.ts', 'rng.ts', 'world.ts', 'commands.ts', 'belts.ts']));
  });

  it('F1.2 : src/sim/belts.ts sans valeur d’équilibrage en dur (speed/spacing lus dans data.balance.belts)', () => {
    const entry = Object.entries(simSources).find(([p]) => p.endsWith('/sim/belts.ts'));
    const code = stripComments(entry?.[1] ?? '');
    expect(code).toMatch(/data\.balance\.belts/);
    expect(code).not.toMatch(/\b(speed|spacing)\s*=\s*\d/);
    // pas d'unshift ni de splice dans le pas des tapis (format conçu pour push/shift)
    expect(code).not.toMatch(/\.unshift\(|\.splice\(/);
  });

  it('F1.2 : src/main.ts importe data/balance/belts.json et câble setAlpha / setBeltPreview', () => {
    const main = Object.values(mainSource)[0] ?? '';
    expect(specifiers(main)).toContain('../data/balance/belts.json');
    expect(main).toMatch(/setAlpha\(/);
    expect(main).toMatch(/setBeltPreview/);
    expect(main).toMatch(/benchb/);
  });

  it.each(Object.entries(simSources))('%s ne référence ni data/ ni un fichier .json', (_path, source) => {
    expect(specifiers(source).filter(isDataFile)).toEqual([]);
    expect(stripComments(source)).not.toMatch(/import\.meta\.glob|\bfetch\s*\(/);
  });

  it('src/render contient au moins un fichier', () => {
    expect(Object.keys(renderSources).length).toBeGreaterThan(0);
  });

  it.each(Object.entries(renderSources))('%s n’importe ni sim, ni input, ni ui, ni data/', (_path, source) => {
    for (const spec of specifiers(source)) {
      const segs = spec.split('/');
      for (const banned of ['sim', 'input', 'ui']) expect(segs).not.toContain(banned);
      expect(isDataFile(spec)).toBe(false);
    }
  });

  it.each(Object.entries({ ...inputSources, ...uiSources }))('%s n’importe aucun JSON de data/', (_path, source) => {
    expect(specifiers(source).filter(isDataFile)).toEqual([]);
  });

  it('src/ui contient toolbar.ts et feedback.ts', () => {
    const names = Object.keys(uiSources).map((p) => p.split('/').pop());
    expect(names).toEqual(expect.arrayContaining(['toolbar.ts', 'feedback.ts']));
  });

  it('aucun identifiant de ressource de l’ère 1 codé en dur dans src/sim, src/render, src/input, src/ui', () => {
    const all = { ...simSources, ...renderSources, ...inputSources, ...uiSources };
    for (const [path, source] of Object.entries(all)) {
      const code = stripComments(source);
      expect(code, path).not.toMatch(/['"](foret|roche|glaisiere|bois|pierre|argile|extracteur)['"]/);
    }
  });
});
