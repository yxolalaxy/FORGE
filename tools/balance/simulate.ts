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
 *      de matières brutes est calculable ;
 *   5. les tapis (F1.2) : contraintes de belts.json, cases/s, objets/case, débit
 *      saturé par tier, et une mini-simulation par segments (algorithme figé de
 *      docs/handoff/f1.2-tapis.md) qui mesure le débit réel et le nombre
 *      d'extracteurs qu'une ligne absorbe.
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
import type { BeltBalance, MachineBalanceTable, WorldGenDef } from '../../src/core/types';

// Constantes recopiées du contrat (les importer à l'exécution exigerait un chargeur TS).
const TICK_RATE = 20;
const TICKS_PER_MINUTE = TICK_RATE * 60;
const GRID = { width: 64, height: 64 };
const TIER_MULT = [1, 2, 4];
const VALUE_STEP = 1.2;
const BELT_UNITS_PER_TILE = 120;
const TILE_SIZE = 32; // px monde par case
const BELT_SPEED_RANGE = [1, 2]; // cases/s lisibles au téléphone
const BELT_MIN_EXTRACTORS = 4; // une ligne saturée porte au moins 4 extracteurs (tier ×1)

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = <T>(rel: string): T => JSON.parse(readFileSync(join(ROOT, rel), 'utf8')) as T;

const machines = readJson<MachineBalanceTable>('data/balance/machines.json');
const worldgen = readJson<WorldGenDef>('data/balance/worldgen.json');
const belts = readJson<BeltBalance>('data/balance/belts.json');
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
// Tapis (F1.2)
const beltTicksPerItem = (speed: number, spacing: number): number => Math.ceil(spacing / speed);
const beltSaturatedPerMin = (speed: number, spacing: number): number =>
  TICKS_PER_MINUTE / beltTicksPerItem(speed, spacing);
const beltProblems = (b: BeltBalance, extractorRate: number): string[] => {
  const out: string[] = [];
  if (typeof b !== 'object' || b === null) return ['belts.json n’est pas un objet'];
  for (const k of ['speed', 'spacing'] as const)
    if (!isInt(b[k]) || b[k] < 1 || b[k] > BELT_UNITS_PER_TILE) out.push(`belts.${k} hors [1, ${BELT_UNITS_PER_TILE}]`);
  if (out.length) return out;
  for (const m of TIER_MULT) {
    if (b.spacing % (b.speed * m) !== 0) out.push(`belts.spacing non multiple de ${m}×speed (tier ×${m} perd du débit)`);
    if (b.speed * m > BELT_UNITS_PER_TILE) out.push(`belts tier ×${m} : speed > ${BELT_UNITS_PER_TILE}`);
  }
  const sat = beltSaturatedPerMin(b.speed, b.spacing);
  if (sat < BELT_MIN_EXTRACTORS * extractorRate)
    out.push(`tapis saturé ${sat}/min < ${BELT_MIN_EXTRACTORS} × ${extractorRate}/min`);
  const tps = (b.speed * TICK_RATE) / BELT_UNITS_PER_TILE;
  if (tps < BELT_SPEED_RANGE[0]! || tps > BELT_SPEED_RANGE[1]!)
    out.push(`vitesse ${tps.toFixed(2)} cases/s hors [${BELT_SPEED_RANGE.join(', ')}]`);
  return out;
};
const extractorRate = machines['extracteur']?.ratePerMin ?? 30;
problems.push(...beltProblems(belts, extractorRate));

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

// ---------------------------------------------------------------------------
// 5. Tapis (F1.2)
// ---------------------------------------------------------------------------
// Mini-simulation fidèle à l'ordre de tick figé (docs/handoff/f1.2-tapis.md) :
// production → mouvement → transferts de tête → sorties des machines.
// `next = SINK` modélise une machine consommatrice (F1.3) qui avale la tête
// dès qu'elle arrive : sert à mesurer un débit en régime permanent.
const SINK = -2;
interface Seg { len: number; gaps: number[]; tailGap: number; next: number }
interface Ext { seg: number; rate: number; progress: number; buffer: number; cap: number; entered: number }

function makeSeg(tiles: number, next: number): Seg {
  const len = tiles * BELT_UNITS_PER_TILE;
  return { len, gaps: [], tailGap: len, next };
}

function beltTick(segs: Seg[], exts: Ext[], b: BeltBalance): number {
  let sunk = 0;
  // 1. production (F1.1)
  for (const e of exts)
    if (e.buffer < e.cap) {
      e.progress += e.rate;
      if (e.progress >= TICKS_PER_MINUTE) {
        e.progress -= TICKS_PER_MINUTE;
        e.buffer++;
      }
    }
  // 2. mouvement (budget = speed, un écart à la fois)
  for (const s of segs) {
    let budget = b.speed;
    let k = 0;
    while (budget > 0 && k < s.gaps.length) {
      const min = k === 0 ? 0 : b.spacing;
      const slack = s.gaps[k]! - min;
      if (slack <= 0) { k++; continue; }
      const m = Math.min(slack, budget);
      s.gaps[k]! -= m;
      s.tailGap += m;
      budget -= m;
      if (s.gaps[k] === min) k++;
    }
  }
  // 3. transferts de tête
  for (const s of segs) {
    if (!s.gaps.length || s.gaps[0] !== 0) continue;
    if (s.next === SINK) { s.gaps.shift(); sunk++; continue; }
    if (s.next < 0) continue;
    const n = segs[s.next]!;
    if (n.tailGap < b.spacing) continue;
    s.gaps.shift();
    n.gaps.push(n.tailGap);
    n.tailGap = 0;
  }
  // 4. sorties des machines
  for (const e of exts) {
    const s = segs[e.seg]!;
    if (e.buffer > 0 && s.tailGap >= b.spacing) {
      e.buffer--;
      e.entered++;
      s.gaps.push(s.tailGap);
      s.tailGap = 0;
    }
  }
  return sunk;
}

/** Ligne de K tronçons de `tiles` cases ; l'extracteur i alimente la queue du tronçon i. */
function lineScenario(b: BeltBalance, k: number, rate: number, tiles: number, minutes: number) {
  const segs = Array.from({ length: k }, (_, i) => makeSeg(tiles, i === k - 1 ? SINK : i + 1));
  const exts: Ext[] = Array.from({ length: k }, (_, i) => ({ seg: i, rate, progress: 0, buffer: 0, cap: 10, entered: 0 }));
  let lastMinute = 0;
  for (let t = 1; t <= minutes * TICKS_PER_MINUTE; t++) {
    const n = beltTick(segs, exts, b);
    if (t > (minutes - 1) * TICKS_PER_MINUTE) lastMinute += n;
  }
  const fullBuffers = exts.filter((e) => e.buffer >= e.cap).length;
  return { perMin: lastMinute, fullBuffers };
}

function absorbedExtractors(b: BeltBalance, rate: number): number {
  let best = 0;
  for (let k = 1; k <= 40; k++) {
    const r = lineScenario(b, k, rate, 3, 6);
    if (r.perMin >= k * rate && r.fullBuffers === 0) best = k;
    else break;
  }
  return best;
}

function measuredSaturated(b: BeltBalance): number {
  // Source infinie (rate 1 200/min, tampon énorme) → 3 tronçons de 5 cases → puits.
  const segs = [makeSeg(5, 1), makeSeg(5, 2), makeSeg(5, SINK)];
  const exts: Ext[] = [{ seg: 0, rate: TICKS_PER_MINUTE, progress: 0, buffer: 0, cap: 1e9, entered: 0 }];
  let n = 0;
  for (let t = 1; t <= 3 * TICKS_PER_MINUTE; t++) {
    const s = beltTick(segs, exts, b);
    if (t > 2 * TICKS_PER_MINUTE) n += s;
  }
  return n;
}

function criterion3(b: BeltBalance, rate: number) {
  const segs = [makeSeg(20, -1)];
  const exts: Ext[] = [{ seg: 0, rate, progress: 0, buffer: 0, cap: 10, entered: 0 }];
  for (let t = 1; t <= TICKS_PER_MINUTE; t++) beltTick(segs, exts, b);
  const entered = exts[0]!.entered;
  const buffer = exts[0]!.buffer;
  for (let t = 1; t <= 30 * TICKS_PER_MINUTE; t++) beltTick(segs, exts, b);
  return { entered, buffer, stored: segs[0]!.gaps.length, gapsOk: segs[0]!.gaps.every((g, i) => g === (i === 0 ? 0 : b.spacing)) };
}

console.log(`\n== 5. Tapis (belts.json : speed ${belts.speed}, spacing ${belts.spacing})`);
const bp = beltProblems(belts, extractorRate);
console.log(bp.length ? bp.map((p) => '  ERREUR ' + p).join('\n') : '  contraintes OK');
console.log(`  tier | cases/s | objets/case saturé | pas saturé | débit formule | débit mesuré | extracteurs absorbés (tier ×1 / ×2 / ×4)`);
for (const m of TIER_MULT) {
  const b = { speed: belts.speed * m, spacing: belts.spacing };
  const tps = (b.speed * TICK_RATE) / BELT_UNITS_PER_TILE;
  const abs = TIER_MULT.map((em) => absorbedExtractors(b, extractorRate * em));
  console.log(
    `  ×${m}   | ${tps.toFixed(2).padStart(7)} | ${(BELT_UNITS_PER_TILE / b.spacing).toFixed(2).padStart(18)} | ` +
      `${((b.spacing * TILE_SIZE) / BELT_UNITS_PER_TILE).toFixed(1).padStart(6)} px | ` +
      `${String(beltSaturatedPerMin(b.speed, b.spacing)).padStart(7)} /min | ${String(measuredSaturated(b)).padStart(7)} /min | ` +
      abs.join(' / '),
  );
}
const c3 = criterion3(belts, extractorRate);
console.log(
  `  critère 3 (extracteur ${extractorRate}/min, ligne 20 cases bloquée) : ${c3.entered} objets entrés en 1 200 ticks, ` +
    `tampon ${c3.buffer} ; à l'arrêt ${c3.stored} objets stockés, écarts [0, ${belts.spacing}, …] ${c3.gapsOk ? 'OK' : 'FAUX'}`,
);
console.log(
  `  temps de trajet : 10 cases en ${((10 * BELT_UNITS_PER_TILE) / belts.speed / TICK_RATE).toFixed(1)} s ; ` +
    `écart entre objets d'un extracteur seul : ${((belts.speed * TICKS_PER_MINUTE) / extractorRate / BELT_UNITS_PER_TILE).toFixed(2)} cases`,
);

// Candidats : toutes les paires respectant les contraintes (pour justifier le choix).
console.log('  candidats valides (speed/spacing → cases/s, objets/case, pas px, débit ×1) :');
const cands: string[] = [];
for (let sp = 1; sp <= BELT_UNITS_PER_TILE / 4; sp++)
  for (let sg = 4 * sp; sg <= BELT_UNITS_PER_TILE; sg += 4 * sp)
    if (beltProblems({ speed: sp, spacing: sg }, extractorRate).length === 0)
      cands.push(
        `${sp}/${sg} → ${((sp * TICK_RATE) / BELT_UNITS_PER_TILE).toFixed(2)}, ${(BELT_UNITS_PER_TILE / sg).toFixed(2)}, ` +
          `${((sg * TILE_SIZE) / BELT_UNITS_PER_TILE).toFixed(1)} px, ${beltSaturatedPerMin(sp, sg)}/min` +
          (BELT_UNITS_PER_TILE % sg === 0 ? ' [objets/case entier]' : ''),
      );
for (const c of cands) console.log('    ' + c);

process.exitCode = problems.length ? 1 : 0;
