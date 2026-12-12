/**
 * FORGE — simulateur d'équilibrage (agent economie).
 *
 * Lancer (Node >= 22.12, cf. package.json "engines") :
 *   node --experimental-strip-types tools/balance/simulate.ts [nbGraines]
 *
 * Lit data/balance/*.json et sort :
 *   1. la validation des valeurs contre les contraintes de src/core/types.ts ;
 *   2. la production exacte de chaque extracteur (même arithmétique entière que la sim) ;
 *   3. des statistiques de génération des gisements sur N graines (modèle approché :
 *      l'algorithme réel est dans src/sim/world.ts, ce script ne l'importe pas) ;
 *   4. le temps pour atteindre chaque ère (cibles DESIGN.md : ère 2 ~15 min,
 *      ordinateur ~5 h). Tant qu'aucune recette n'existe (F1.3), seul le budget
 *      de matières brutes est calculable.
 *
 * Règles d'équilibrage permanentes (DESIGN.md) :
 *   - valeur d'un objet = somme des valeurs des intrants × 1,2 par étape ;
 *   - 3 tiers d'upgrade par machine : débit ×1, ×2, ×4.
 *
 * Syntaxe limitée au TypeScript « effaçable » (pas d'enum, pas de namespace).
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MachineBalanceTable, WorldGenDef } from '../../src/core/types';

// Constantes recopiées du contrat (les importer à l'exécution exigerait un chargeur TS).
const TICK_RATE = 20;
const TICKS_PER_MINUTE = TICK_RATE * 60;
const GRID = { width: 64, height: 64 };
const TIER_MULT = [1, 2, 4];
const VALUE_STEP = 1.2;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = <T>(rel: string): T => JSON.parse(readFileSync(join(ROOT, rel), 'utf8')) as T;

const machines = readJson<MachineBalanceTable>('data/balance/machines.json');
const worldgen = readJson<WorldGenDef>('data/balance/worldgen.json');
const seeds = Number(process.argv[2] ?? 500);

const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

// ---------------------------------------------------------------------------
// 1. Validation
// ---------------------------------------------------------------------------
const problems: string[] = [];
for (const [id, b] of Object.entries(machines)) {
  if (!isInt(b.ratePerMin) || b.ratePerMin < 1 || b.ratePerMin > TICKS_PER_MINUTE)
    problems.push(`${id}.ratePerMin hors [1, ${TICKS_PER_MINUTE}]`);
  if (!isInt(b.bufferCapacity) || b.bufferCapacity < 1) problems.push(`${id}.bufferCapacity < 1`);
  for (const m of TIER_MULT)
    if (b.ratePerMin * m > TICKS_PER_MINUTE) problems.push(`${id} tier ×${m} dépasse 1 objet/tick`);
}
if (!isInt(worldgen.startRadius) || worldgen.startRadius < 0) problems.push('startRadius invalide');
const seen = new Set<string>();
for (const d of worldgen.deposits) {
  if (seen.has(d.resource)) problems.push(`ressource ${d.resource} en double`);
  seen.add(d.resource);
  if (!isInt(d.clusters) || d.clusters < 1) problems.push(`${d.resource}.clusters < 1`);
  if (!isInt(d.minSize) || !isInt(d.maxSize) || d.minSize < 1 || d.minSize > d.maxSize)
    problems.push(`${d.resource} : 1 ≤ minSize ≤ maxSize non respecté`);
}
const contentResources = join(ROOT, 'data/resources.json');
if (existsSync(contentResources)) {
  const ids = (JSON.parse(readFileSync(contentResources, 'utf8')) as { id: string }[]).map((r) => r.id);
  for (const id of ids) if (!seen.has(id)) problems.push(`ressource ${id} sans règle de génération`);
  for (const id of seen) if (!ids.includes(id)) problems.push(`règle pour ressource inconnue ${id}`);
}
console.log('== 1. Validation');
console.log(problems.length ? problems.map((p) => '  ERREUR ' + p).join('\n') : '  OK');

// ---------------------------------------------------------------------------
// 2. Extracteurs (arithmétique entière identique à la sim)
// ---------------------------------------------------------------------------
console.log('\n== 2. Extracteurs');
for (const [id, b] of Object.entries(machines)) {
  for (const mult of TIER_MULT) {
    const rate = b.ratePerMin * mult;
    let progress = 0;
    let buffer = 0;
    let produced = 0;
    let fullAt = -1;
    for (let t = 1; t <= 10 * TICKS_PER_MINUTE; t++) {
      if (buffer < b.bufferCapacity) {
        progress += rate;
        if (progress >= TICKS_PER_MINUTE) {
          progress -= TICKS_PER_MINUTE;
          buffer++;
          produced++;
          if (buffer === b.bufferCapacity && fullAt < 0) fullAt = t;
        }
      }
    }
    // Débit sans saturation sur 1 200 ticks (tampon vidé en continu).
    let p = 0;
    let perMinute = 0;
    for (let t = 0; t < TICKS_PER_MINUTE; t++) {
      p += rate;
      if (p >= TICKS_PER_MINUTE) {
        p -= TICKS_PER_MINUTE;
        perMinute++;
      }
    }
    console.log(
      `  ${id} tier ×${mult} : ${perMinute} objets / 1 200 ticks, ` +
        `1 objet / ${(60 / rate).toFixed(2)} s, tampon ${b.bufferCapacity} plein après ` +
        `${(fullAt / TICK_RATE).toFixed(1)} s (sans tapis)`,
    );
  }
}

// ---------------------------------------------------------------------------
// 3. Gisements (modèle approché, Monte Carlo)
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

interface GenStats {
  cells: number[]; // par ressource
  startCells: number[]; // cases effectives du 1er amas par ressource
  startDist: number[]; // distance de Chebyshev au centre de la case la plus proche
  minStartGap: number; // plus petite distance entre deux amas de départ
}

function generate(seed: number): GenStats {
  const rnd = mulberry32(seed);
  const int = (lo: number, hi: number): number => lo + (rnd() % (hi - lo + 1));
  const { width: w, height: h } = GRID;
  const grid = new Int8Array(w * h); // 0 = vide, k = ressource k
  const cx = w >> 1;
  const cy = h >> 1;
  const R = worldgen.startRadius;
  const stats: GenStats = { cells: [], startCells: [], startDist: [], minStartGap: Infinity };
  const startCenters: [number, number][] = [];
  worldgen.deposits.forEach((d, k) => {
    let total = 0;
    for (let c = 0; c < d.clusters; c++) {
      const first = c === 0;
      const x0 = first ? cx + int(-R, R) : int(0, w - 1);
      const y0 = first ? cy + int(-R, R) : int(0, h - 1);
      const size = int(d.minSize, d.maxSize);
      const placed: number[] = [];
      const frontier: number[] = [y0 * w + x0];
      while (placed.length < size && frontier.length) {
        const i = frontier.splice(rnd() % frontier.length, 1)[0]!;
        if (grid[i] !== 0) continue;
        grid[i] = k + 1;
        placed.push(i);
        const x = i % w;
        const y = (i / w) | 0;
        if (x > 0) frontier.push(i - 1);
        if (x < w - 1) frontier.push(i + 1);
        if (y > 0) frontier.push(i - w);
        if (y < h - 1) frontier.push(i + w);
      }
      total += placed.length;
      if (first) {
        stats.startCells.push(placed.length);
        let best = Infinity;
        for (const i of placed) best = Math.min(best, Math.max(Math.abs((i % w) - cx), Math.abs(((i / w) | 0) - cy)));
        stats.startDist.push(best);
        for (const [sx, sy] of startCenters)
          stats.minStartGap = Math.min(stats.minStartGap, Math.max(Math.abs(sx - x0), Math.abs(sy - y0)));
        startCenters.push([x0, y0]);
      }
    }
    stats.cells.push(total);
  });
  return stats;
}

console.log(`\n== 3. Gisements (grille ${GRID.width}×${GRID.height}, ${seeds} graines, modèle approché)`);
const all = Array.from({ length: seeds }, (_, s) => generate(s + 1));
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const pct = (p: number, xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
};
let totalMean = 0;
worldgen.deposits.forEach((d, k) => {
  const cells = all.map((g) => g.cells[k]!);
  const start = all.map((g) => g.startCells[k]!);
  const dist = all.map((g) => g.startDist[k]!);
  totalMean += mean(cells);
  console.log(
    `  ${d.resource.padEnd(10)} cases moy ${mean(cells).toFixed(1)} | amas de départ : ` +
      `moy ${mean(start).toFixed(1)}, p5 ${pct(0.05, start)}, min ${Math.min(...start)} cases ; ` +
      `distance au centre max ${Math.max(...dist.filter(Number.isFinite))} ; ` +
      `amas de départ < minSize : ${((100 * start.filter((n) => n < d.minSize).length) / start.length).toFixed(1)} % des graines`,
  );
});
const cover = (100 * totalMean) / (GRID.width * GRID.height);
const gaps = all.map((g) => g.minStartGap);
console.log(`  couverture moyenne ${cover.toFixed(1)} % de la grille`);
console.log(
  `  écart minimal entre deux amas de départ : p5 ${pct(0.05, gaps)}, médiane ${pct(0.5, gaps)} ` +
    `(${((100 * gaps.filter((x) => x <= 2).length) / gaps.length).toFixed(0)} % des graines ≤ 2 cases)`,
);

// ---------------------------------------------------------------------------
// 4. Temps par ère
// ---------------------------------------------------------------------------
console.log('\n== 4. Temps pour atteindre chaque ère (cibles : ère 2 ≈ 15 min, ordinateur ≈ 5 h)');
const recipesPath = join(ROOT, 'data/recipes.json');
if (!existsSync(recipesPath)) {
  console.log('  ère 2 : non calculable (aucune recette, F1.3)');
  console.log('  ordinateur : non calculable (ères 3-5 absentes)');
}
const ex = machines['extracteur'];
if (ex) {
  const startMin = worldgen.deposits.map((_, k) => Math.min(...all.map((g) => g.startCells[k]!)));
  const slots = startMin.reduce((a, b) => a + b, 0);
  // Montée en charge linéaire : 0 extracteur à t=0, `slots` extracteurs à 15 min.
  const raw15 = ex.ratePerMin * (slots / 2) * 15;
  console.log(
    `  budget brut ère 1 : ${slots} cases d'extraction garanties près du centre (pire graine) ` +
      `→ ${slots * ex.ratePerMin} objets/min au plein ; ≈ ${Math.round(raw15)} objets bruts en 15 min ` +
      `avec une montée linéaire.`,
  );
}

process.exitCode = problems.length ? 1 : 0;
