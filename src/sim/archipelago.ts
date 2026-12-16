/**
 * FORGE — archipel (archipel.md, étape 1) : carte en zones générée depuis
 * data/ile.json, pure et déterministe (même graine = même carte).
 *
 * - Grille rectangulaire de zones de `tailleParcelle` cases ; une île = bloc
 *   de zones, sa terre = disque de `rayon` autour du centre du bloc.
 * - Côte irrégulière : 0 à `retraitMax` cases retirées au bord, jamais près
 *   d'une tête de pont.
 * - Produit une `MapData` (même forme qu'une carte Tiled) : le rendu et les
 *   règles des zones s'en servent tels quels.
 *
 * N'importe que `../core/types` et `./rng` : aucun DOM ni rendu.
 */
import type {
  EmplacementDef,
  EraId,
  IleDef,
  IslandDef,
  MapData,
  MapDepositDef,
  MapObject,
  MapRegion,
  MapSpecial,
  MapTerrainDef,
  RepereDef,
  WreckDef,
} from '../core/types';
import { createRng, rngInt } from './rng';

/** Échantillons du retrait de côte sur le tour d'une île. */
const COAST_SAMPLES = 48;
/** Largeur de la plage et du haut-fond, en cases. */
const SHORE = 2;
/** Demi-côté du carré où pousse l'amas d'un gisement. */
const DEPOSIT_REACH = 3;
/** Rayon de l'îlot au large (zone en mer). */
const ISLET_RADIUS = 2;
/** Coins des amas garantis de la zone de départ (cases relatives). */
const START_SPOTS: ReadonlyArray<readonly [number, number]> = [[4, 4], [15, 4], [4, 15], [15, 15]];
/** Types de zone qui ont leur propre contenu : pas de gisement tiré. */
const OWN_CONTENT = new Set(['gisement', 'mine', 'grotte', 'tourbiere', 'geyser', 'ilot', 'depart']);

const seedOf = (seed: number, salt: number, k: number): number => (Math.imul(seed ^ salt, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b)) >>> 0;
const COAST_SALT = 0x3c0a57;
const ZONE_SALT = 0x51ed27;

/** Vrai si la case (relative à la zone de côté t) est dans la rivière : paliers de 3 cases. */
export function riverCell(t: number, lx: number, ly: number): boolean {
  const mid = Math.floor(t / 2);
  // La case de raccord garde la rivière continue.
  const row = (col: number): number => mid + (Math.floor(col / 3) % 2);
  return ly === row(lx) || (lx > 0 && ly === row(lx - 1));
}

/** Centre (cases) du bloc d'un emplacement. */
export function centreOf(def: Readonly<IslandDef>, e: Readonly<EmplacementDef>): { x: number; y: number } {
  const t = def.tailleParcelle;
  return { x: e.coin[0] * t + (e.zones * t) / 2, y: e.coin[1] * t + (e.zones * t) / 2 };
}

/** Vrai si la zone (relative au bloc) est un coin d'une île de 5 × 5 zones. */
export function isRivage(e: Readonly<EmplacementDef>, zx: number, zy: number): boolean {
  const last = e.zones - 1;
  return e.zones >= 5 && (zx === 0 || zx === last) && (zy === 0 || zy === last);
}

/** Géométrie pure : île (index d'emplacement) de chaque case, −1 en mer. */
export interface ArchipelagoLand {
  largeur: number;
  hauteur: number;
  owner: Int16Array;
}

/** Terre de chaque case, côte irrégulière comprise. */
export function archipelagoLand(def: Readonly<IslandDef>): ArchipelagoLand {
  const t = def.tailleParcelle;
  const largeur = def.grille.largeur * t;
  const hauteur = def.grille.hauteur * t;
  const owner = new Int16Array(largeur * hauteur).fill(-1);
  const guard = def.cote.protectionPont;
  const nearBridge = (x: number, y: number): boolean =>
    def.ponts.some((b) => Math.max(b.x[0] - x, 0, x - b.x[1]) <= guard && Math.max(b.y[0] - y, 0, y - b.y[1]) <= guard);
  def.emplacements.forEach((e, k) => {
    const c = centreOf(def, e);
    const rng = createRng(seedOf(def.graine, COAST_SALT, k));
    const bites = Array.from({ length: COAST_SAMPLES }, () => rngInt(rng, def.cote.retraitMax + 1));
    const x0 = e.coin[0] * t;
    const y0 = e.coin[1] * t;
    for (let y = y0; y < Math.min(hauteur, y0 + e.zones * t); y += 1) {
      for (let x = x0; x < Math.min(largeur, x0 + e.zones * t); x += 1) {
        const dx = x + 0.5 - c.x;
        const dy = y + 0.5 - c.y;
        const d = Math.hypot(dx, dy);
        if (d > e.rayon) continue;
        // Retrait interpolé entre deux échantillons voisins : une côte qui ondule.
        const a = ((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1) * COAST_SAMPLES;
        const i = Math.floor(a) % COAST_SAMPLES;
        const f = a - Math.floor(a);
        const bite = bites[i]! * (1 - f) + bites[(i + 1) % COAST_SAMPLES]! * f;
        if (e.rayon - d < bite && !nearBridge(x, y)) continue;
        owner[y * largeur + x] = k;
      }
    }
  });
  return { largeur, hauteur, owner };
}

/** Tirage pondéré dans une table ; undefined si vide. */
function pick<T extends { poids: number }>(rng: () => number, table: readonly T[]): T | undefined {
  let total = 0;
  for (const e of table) total += e.poids;
  if (total <= 0) return undefined;
  let r = rngInt(rng, total);
  return table.find((e) => (r -= e.poids) < 0);
}

/**
 * Carte de l'archipel. `terrainDefs` : terrains de data/carte.json. Les îles
 * sans contenu (emplacements réservés) n'ont que leur forme : ni repère, ni
 * gisement, ni obstacle.
 */
export function buildArchipelago(
  def: Readonly<IslandDef>,
  terrainDefs: Readonly<Record<string, Omit<MapTerrainDef, 'nom'>>>,
  eras: ReadonlyArray<{ id: EraId }>,
  reperes: readonly RepereDef[] = [],
  wrecks: readonly WreckDef[] = [],
  recif = '',
): MapData {
  const t = def.tailleParcelle;
  const { largeur, hauteur, owner } = archipelagoLand(def);
  const size = largeur * hauteur;
  const land = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < largeur && y < hauteur && owner[y * largeur + x]! >= 0;
  const contentOf = (k: number): IleDef | undefined => def.iles.find((i) => i.emplacement === def.emplacements[k]!.id);

  // --- Terrains utilisés, dans l'ordre d'apparition. ---
  const terrains: MapTerrainDef[] = [];
  const terrainIndex = new Map<string, number>();
  const terrainOf = (name: string): number => {
    let k = terrainIndex.get(name);
    if (k === undefined) {
      const found = terrainDefs[name];
      if (found === undefined) throw new Error(`Carte invalide : terrain « ${name} » absent de carte.json`);
      k = terrains.push({ ...found, nom: name }) - 1;
      terrainIndex.set(name, k);
    }
    return k;
  };

  // --- Régions : une par emplacement. ---
  const regions: MapRegion[] = def.emplacements.map((e) => {
    const c = def.iles.find((i) => i.emplacement === e.id);
    if (c === undefined) return { id: `emplacement-${e.id}`, nom: def.noms.inconnue ?? e.id, ere: 0, ile: e.id, reservee: true as const };
    return { id: c.region, nom: c.nom, ere: eras.findIndex((x) => x.id === c.ere) + 1, ile: e.id };
  });
  const region = new Array<number>(size);
  for (let i = 0; i < size; i += 1) region[i] = owner[i]!;

  // --- Zones : une par zone de la grille qui porte de la terre. ---
  const zone = new Array<number>(size).fill(-1);
  const zoneRegion: number[] = [];
  const rivages: number[] = [];
  const zoneAt = new Map<number, number>();
  const zoneKey = (zx: number, zy: number): number => zy * def.grille.largeur + zx;
  for (let zy = 0; zy < def.grille.hauteur; zy += 1) {
    for (let zx = 0; zx < def.grille.largeur; zx += 1) {
      let k = -1;
      for (let y = zy * t; k < 0 && y < (zy + 1) * t; y += 1) {
        for (let x = zx * t; k < 0 && x < (zx + 1) * t; x += 1) k = owner[y * largeur + x]!;
      }
      if (k < 0) continue;
      const z = zoneRegion.push(k) - 1;
      zoneAt.set(zoneKey(zx, zy), z);
      const e = def.emplacements[k]!;
      if (isRivage(e, zx - e.coin[0], zy - e.coin[1])) rivages.push(z);
      for (let y = zy * t; y < (zy + 1) * t; y += 1) {
        for (let x = zx * t; x < (zx + 1) * t; x += 1) if (owner[y * largeur + x]! >= 0) zone[y * largeur + x] = z;
      }
    }
  }

  // --- Zones spéciales (coordonnées de zone dans le bloc de l'île). ---
  const blocked = new Uint8Array(size);
  const river = new Uint8Array(size);
  const block = (x: number, y: number, w: number, h: number): void => {
    for (let dy = 0; dy < h; dy += 1) for (let dx = 0; dx < w; dx += 1) if (x + dx < largeur && y + dy < hauteur) blocked[(y + dy) * largeur + x + dx] = 1;
  };
  const emplacementOf = (id: string): EmplacementDef | undefined => def.emplacements.find((e) => e.id === id);
  const speciales: MapSpecial[] = [];
  const objets: MapObject[] = [];
  const specialOf = new Map<number, string>();
  for (const s of def.speciales) {
    const e = emplacementOf(s.ile);
    if (e === undefined) continue;
    const zx = e.coin[0] + s.x;
    const zy = e.coin[1] + s.y;
    const ox = zx * t;
    const oy = zy * t;
    let z = zoneAt.get(zoneKey(zx, zy));
    if (s.type === 'ilot' && z === undefined) {
      // Îlot au large : une zone de quelques cases de mer au centre de sa zone.
      z = zoneRegion.push(-1) - 1;
      zoneAt.set(zoneKey(zx, zy), z);
      const cx = ox + Math.floor(t / 2);
      const cy = oy + Math.floor(t / 2);
      for (let y = cy - ISLET_RADIUS; y <= cy + ISLET_RADIUS; y += 1) {
        for (let x = cx - ISLET_RADIUS; x <= cx + ISLET_RADIUS; x += 1) if (!land(x, y)) zone[y * largeur + x] = z;
      }
    }
    if (z === undefined) continue;
    specialOf.set(z, s.type);
    speciales.push({ type: s.type, zone: z, x: ox, y: oy, donnees: s.donnees, indice: s.indice });
    const d = s.donnees;
    if (s.type === 'riviere') {
      for (let ly = 0; ly < t; ly += 1) {
        for (let lx = 0; lx < t; lx += 1) {
          const i = (oy + ly) * largeur + ox + lx;
          if (zone[i] === z && riverCell(t, lx, ly)) river[i] = 1;
        }
      }
    }
    if (s.type === 'mine') {
      const h = d.colline as { x: number; y: number; largeur: number; hauteur: number };
      block(ox + h.x, oy + h.y, h.largeur, h.hauteur);
      for (const key of ['entree', 'sortie']) {
        const at = d[key] as { x: number; y: number };
        block(ox + at.x, oy + at.y, 1, 1);
      }
    }
    if (s.type === 'geyser') for (const g of d.geysers as Array<{ x: number; y: number }>) block(ox + g.x, oy + g.y, 1, 1);
    if (typeof d.cote === 'number') {
      // Amas de la zone spéciale, centré (ou à sa place pour une mine).
      const centered = Math.floor((t - d.cote) / 2);
      const fixed = s.type === 'mine';
      const ax = fixed && typeof d.x === 'number' ? d.x : centered;
      const ay = fixed && typeof d.y === 'number' ? d.y : centered;
      block(ox + ax, oy + ay, d.cote, d.cote);
    }
  }

  const free = (x: number, y: number, z: number): boolean => land(x, y) && zone[y * largeur + x] === z && !blocked[y * largeur + x] && !river[y * largeur + x];
  /** Premier coin libre pour un bloc w × h dans la zone, en partant de (x, y). */
  const spot = (z: number, ox: number, oy: number, w: number, h: number, x: number, y: number): { x: number; y: number } | null => {
    for (let k = 0; k < t * t; k += 1) {
      const i = (y * t + x + k) % (t * t);
      const px = ox + (i % t);
      const py = oy + Math.floor(i / t);
      let ok = true;
      for (let dy = 0; ok && dy < h; dy += 1) for (let dx = 0; ok && dx < w; dx += 1) ok = free(px + dx, py + dy, z);
      if (ok) return { x: px, y: py };
    }
    return null;
  };

  // --- Départ. ---
  const startIsle = def.iles.find((i) => i.depart !== undefined);
  const startEmpl = startIsle && emplacementOf(startIsle.emplacement);
  const startZone = startIsle?.depart && startEmpl ? (zoneAt.get(zoneKey(startEmpl.coin[0] + startIsle.depart.zone[0], startEmpl.coin[1] + startIsle.depart.zone[1])) ?? -1) : -1;
  const depart = startIsle?.depart && startEmpl
    ? { x: (startEmpl.coin[0] + startIsle.depart.zone[0]) * t + startIsle.depart.case[0], y: (startEmpl.coin[1] + startIsle.depart.zone[1]) * t + startIsle.depart.case[1] }
    : { x: 0, y: 0 };
  if (startZone >= 0 && !specialOf.has(startZone)) specialOf.set(startZone, 'depart');
  block(depart.x, depart.y, 1, 1);

  // --- Épaves des zones « epave », puis repères. ---
  for (const s of speciales) {
    if (s.type !== 'epave') continue;
    const w = wrecks.find((x) => x.id === s.donnees.epave);
    const at = w && spot(s.zone, s.x, s.y, w.taille[0], w.taille[1], 3, 3);
    if (!w || !at) continue;
    objets.push({ nom: w.nom, type: 'epave', x: at.x, y: at.y, props: { epave: w.id } });
    block(at.x, at.y, w.taille[0], w.taille[1]);
  }
  for (const r of reperes) {
    const e = r.ile === undefined ? undefined : emplacementOf(r.ile);
    if (e === undefined) continue;
    const zx = e.coin[0] + r.parcelle[0];
    const zy = e.coin[1] + r.parcelle[1];
    const z = zoneAt.get(zoneKey(zx, zy));
    if (z === undefined) continue;
    const [w, h] = r.bloc.taille;
    const at = spot(z, zx * t, zy * t, w, h, r.case[0], r.case[1]);
    if (at === null) continue;
    objets.push({ nom: r.nom, type: 'repere', x: at.x, y: at.y, props: { repere: r.id } });
    block(at.x, at.y, w, h);
  }

  // --- Gisements : amas garantis du départ, puis un tiré par zone ordinaire. ---
  const gisements: MapDepositDef[] = [];
  const gisement = new Array<number>(size).fill(-1);
  const grow = (z: number, sx: number, sy: number, entry: { ressource: string; cases: number; recherche?: string }, rng: () => number): void => {
    let g = gisements.findIndex((d) => d.ressource === entry.ressource);
    if (g < 0) g = gisements.push({ ressource: entry.ressource, cases: entry.cases, ...(entry.recherche !== undefined ? { recherche: entry.recherche } : {}) }) - 1;
    const ok = (x: number, y: number): boolean => Math.abs(x - sx) <= DEPOSIT_REACH && Math.abs(y - sy) <= DEPOSIT_REACH && free(x, y, z) && gisement[y * largeur + x] === -1;
    if (!ok(sx, sy)) return;
    const frontier = [sy * largeur + sx];
    for (let placed = 0; placed < entry.cases && frontier.length > 0;) {
      const j = rngInt(rng, frontier.length);
      const i = frontier[j]!;
      frontier[j] = frontier[frontier.length - 1]!;
      frontier.pop();
      const x = i % largeur;
      const y = Math.floor(i / largeur);
      if (!ok(x, y)) continue;
      gisement[i] = g;
      placed += 1;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (ok(x + dx, y + dy)) frontier.push((y + dy) * largeur + x + dx);
    }
  };
  const rivageSet = new Set(rivages);
  for (let zy = 0; zy < def.grille.hauteur; zy += 1) {
    for (let zx = 0; zx < def.grille.largeur; zx += 1) {
      const z = zoneAt.get(zoneKey(zx, zy));
      if (z === undefined || zoneRegion[z]! < 0 || rivageSet.has(z)) continue;
      const content = contentOf(zoneRegion[z]!);
      if (content === undefined) continue;
      const rng = createRng(seedOf(def.graine, ZONE_SALT, zoneKey(zx, zy)));
      const ox = zx * t;
      const oy = zy * t;
      if (z === startZone) {
        content.depart!.gisements.forEach((id, k) => {
          const entry = content.gisements.find((g) => g.ressource === id) ?? { ressource: id, cases: 9 };
          const [sx, sy] = START_SPOTS[k % START_SPOTS.length]!;
          const at = spot(z, ox, oy, 1, 1, sx, sy);
          if (at !== null) grow(z, at.x, at.y, entry, rng);
        });
        continue;
      }
      if (OWN_CONTENT.has(specialOf.get(z) ?? '')) continue;
      const entry = pick(rng, content.gisements);
      const at = entry && spot(z, ox, oy, 1, 1, 5 + rngInt(rng, t - 10), 5 + rngInt(rng, t - 10));
      if (entry && at) grow(z, at.x, at.y, entry, rng);
      // Un second amas, parfois, ailleurs dans la zone.
      if (rngInt(rng, 100) < (content.amasSupplementairesPct ?? 0)) {
        const more = pick(rng, content.gisements);
        const spot2 = more && spot(z, ox, oy, 1, 1, 5 + rngInt(rng, t - 10), 5 + rngInt(rng, t - 10));
        if (more && spot2) grow(z, spot2.x, spot2.y, more, rng);
      }
    }
  }

  // --- Sol de chaque case. ---
  const near = (x: number, y: number, wantLand: boolean): boolean => {
    for (let dy = -SHORE; dy <= SHORE; dy += 1) for (let dx = -SHORE; dx <= SHORE; dx += 1) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= largeur || yy >= hauteur) continue;
      if (land(xx, yy) === wantLand) return true;
    }
    return false;
  };
  const terrain = new Array<number>(size);
  for (let y = 0; y < hauteur; y += 1) {
    for (let x = 0; x < largeur; x += 1) {
      const i = y * largeur + x;
      const k = owner[i]!;
      if (k < 0) {
        terrain[i] = terrainOf(near(x, y, true) ? def.terrains.hautFond : def.terrains.large);
        continue;
      }
      const content = contentOf(k);
      const g = gisement[i]!;
      terrain[i] = terrainOf(
        river[i] ? def.terrains.riviere
          : g >= 0 ? (def.terrainGisements[gisements[g]!.ressource] ?? content?.sol ?? def.terrains.inconnu)
          : near(x, y, false) ? def.terrains.plage
          : content?.sol ?? def.terrains.inconnu,
      );
    }
  }

  const regionDepart = startEmpl ? def.emplacements.indexOf(startEmpl) : -1;
  return {
    largeur,
    hauteur,
    graine: def.graine,
    terrains,
    terrain,
    regions,
    region,
    objets,
    zone,
    zoneRegion,
    gisement,
    gisements,
    speciales,
    depart,
    regionDepart,
    regionRive2: -1,
    degagement: def.degagement,
    recif,
    silhouettes: [],
    rivages,
    archipel: true,
  };
}
