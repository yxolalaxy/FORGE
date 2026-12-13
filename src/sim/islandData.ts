/** Validation de data/pieces.json et data/ile.json, appelée par buildGameData. */
import { SPECIAL_PARCEL_TYPES } from '../core/types';
import type { IslandDef, ObstacleDef, PieceDef, RingDef, SpecialParcelDef, SpecialParcelType } from '../core/types';

interface Sink {
  add(msg: string): void;
}

/** Identifiants connus, pour les références croisées. */
export interface IslandRefs {
  eras: ReadonlySet<string>;
  items: ReadonlySet<string>;
  resources: ReadonlySet<string>;
  research: ReadonlySet<string>;
}

type Rec = Record<string, unknown>;

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const rec = (v: unknown): Rec => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Rec) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const int = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) ? v : NaN);

export function validatePieces(p: Sink, raw: unknown, eras: ReadonlySet<string>): PieceDef[] | undefined {
  if (raw === undefined) return undefined;
  const file = 'pieces.json';
  if (!Array.isArray(raw)) p.add(`${file} : liste de pièces attendue`);
  const seen = new Set<string>();
  return list(raw).map((entry, i) => {
    const e = rec(entry);
    const out: PieceDef = { id: text(e.id), nom: text(e.nom), ere: text(e.ere), icone: text(e.icone) };
    const where = `${file} : [${i}]`;
    if (!ID_RE.test(out.id) || seen.has(out.id)) p.add(`${where} : id absent, mal formé ou en double`);
    seen.add(out.id);
    if (out.nom === '' || out.icone === '') p.add(`${where} : nom et icone attendus`);
    if (!eras.has(out.ere)) p.add(`${where} : ère inconnue « ${out.ere} »`);
    return out;
  });
}

/** Quantités entières ≥ 1, clés prises dans `known`. */
function amounts(p: Sink, where: string, raw: unknown, known: ReadonlySet<string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, v] of Object.entries(rec(raw))) {
    if (!known.has(id)) p.add(`${where} : « ${id} » inconnu`);
    else if (!(int(v) >= 1)) p.add(`${where} : « ${id} » : entier ≥ 1 attendu`);
    else out[id] = int(v);
  }
  return out;
}

function weighted(p: Sink, where: string, raw: unknown, key: string, valid: (id: string) => boolean): Array<{ id: string; poids: number }> {
  if (!Array.isArray(raw)) p.add(`${where} : liste attendue`);
  return list(raw).map((entry) => {
    const e = rec(entry);
    const out = { id: text(e[key]), poids: int(e.poids) };
    if (!valid(out.id)) p.add(`${where} : ${key} inconnu ou mal formé « ${out.id} »`);
    if (!(out.poids >= 1)) p.add(`${where} : poids entier ≥ 1 attendu`);
    return out;
  });
}

function range(p: Sink, where: string, raw: unknown, floor: number): { min: number; max: number } {
  const e = rec(raw);
  const out = { min: int(e.min), max: int(e.max) };
  if (!(out.min >= floor && out.max >= out.min)) p.add(`${where} : min et max entiers attendus (${floor} ≤ min ≤ max)`);
  return out;
}

function obstacle(p: Sink, where: string, raw: unknown, refs: IslandRefs, pieces: ReadonlySet<string>): ObstacleDef {
  const e = rec(raw);
  const out: ObstacleDef = { outil: text(e.outil), image: text(e.image), pieces: range(p, `${where} : pieces`, e.pieces, 1) };
  if (!refs.items.has(out.outil)) p.add(`${where} : outil absent ou inconnu`);
  if (out.image === '') p.add(`${where} : image attendue`);
  if (e.cout !== undefined) {
    const cost = rec(e.cout);
    out.cout = {
      objets: amounts(p, `${where} : objets`, cost.objets, refs.items),
      pieces: amounts(p, `${where} : pieces`, cost.pieces, pieces),
    };
  }
  return out;
}

/** Vérifie `donnees` des types de parcelle qui en ont. */
function specialData(p: Sink, where: string, s: SpecialParcelDef, side: number, refs: IslandRefs, pieces: ReadonlySet<string>): void {
  const d = s.donnees;
  if (s.type === 'gisement') {
    if (!refs.resources.has(text(d.ressource))) p.add(`${where} : ressource inconnue`);
    if (!(int(d.cote) >= 1 && int(d.cote) <= side)) p.add(`${where} : cote : entier entre 1 et tailleParcelle attendu`);
    if (d.riche !== undefined && typeof d.riche !== 'boolean') p.add(`${where} : riche : booléen attendu`);
    if (d.recherche !== undefined && !refs.research.has(text(d.recherche))) p.add(`${where} : recherche inconnue`);
  } else if (s.type === 'ruine') {
    amounts(p, `${where} : pieces`, d.pieces, pieces);
    const plan = rec(d.fragmentPlan);
    if (!refs.research.has(text(plan.recherche))) p.add(`${where} : fragmentPlan : recherche inconnue`);
    if (!(int(plan.reduction) >= 1 && int(plan.reduction) < 100)) p.add(`${where} : fragmentPlan : reduction entre 1 et 99 attendue`);
  }
}

function ring(p: Sink, where: string, raw: unknown, refs: IslandRefs, pieces: ReadonlySet<string>): RingDef {
  const e = rec(raw);
  const cost = rec(e.coutDefrichage);
  const out: RingDef = {
    anneau: int(e.anneau),
    ere: text(e.ere),
    nombreObstacles: range(p, `${where} : nombreObstacles`, e.nombreObstacles, 0),
    obstacles: weighted(p, `${where} : obstacles`, e.obstacles, 'type', (id) => ID_RE.test(id)).map(({ id, poids }) => ({ type: id, poids })),
    gisements: weighted(p, `${where} : gisements`, e.gisements, 'ressource', (id) => refs.resources.has(id)).map(({ id, poids }) => ({ ressource: id, poids })),
    coutDefrichage: {
      objets: amounts(p, `${where} : objets`, cost.objets, refs.items),
      pieces: amounts(p, `${where} : pieces`, cost.pieces, pieces),
      outil: text(cost.outil),
    },
  };
  if (!refs.eras.has(out.ere)) p.add(`${where} : ère inconnue « ${out.ere} »`);
  if (!refs.items.has(out.coutDefrichage.outil)) p.add(`${where} : outil absent ou inconnu`);
  if (cost.consomme !== undefined) {
    if (typeof cost.consomme !== 'boolean') p.add(`${where} : consomme : booléen attendu`);
    else out.coutDefrichage.consomme = cost.consomme;
  }
  return out;
}

export function validateIsland(p: Sink, raw: unknown, refs: IslandRefs, pieces: readonly PieceDef[]): IslandDef | undefined {
  if (raw === undefined) return undefined;
  const file = 'ile.json';
  const e = rec(raw);
  const taille = int(e.taille);
  const sea = rec(e.mer);
  const out: IslandDef = {
    graine: int(e.graine),
    taille,
    tailleParcelle: int(e.tailleParcelle),
    mer: { chance: typeof sea.chance === 'number' ? sea.chance : NaN },
    debitRichePct: int(e.debitRichePct),
    icones: {},
    noms: {},
    obstacles: {},
    anneaux: [],
    speciales: [],
  };
  if (Number.isNaN(out.graine)) p.add(`${file} : graine entière attendue`);
  if (!(taille >= 3 && taille % 2 === 1)) p.add(`${file} : taille : entier impair ≥ 3 attendu`);
  if (!(out.debitRichePct >= 100)) p.add(`${file} : debitRichePct : entier ≥ 100 attendu`);
  if (!(out.tailleParcelle >= 1)) p.add(`${file} : tailleParcelle : entier ≥ 1 attendu`);
  if (!Array.isArray(e.anneaux) || !Array.isArray(e.speciales)) p.add(`${file} : listes anneaux et speciales attendues`);
  if (!(out.mer.chance >= 0 && out.mer.chance < 1)) p.add(`${file} : mer.chance : nombre entre 0 (inclus) et 1 (exclu) attendu`);
  for (const [key, icon] of Object.entries(rec(e.icones))) {
    const known = key === 'defaut' || (SPECIAL_PARCEL_TYPES as readonly string[]).includes(key) || refs.resources.has(key);
    if (!known) p.add(`${file} : icones : clé inconnue « ${key} »`);
    else if (typeof icon !== 'string' || icon === '') p.add(`${file} : icones : « ${key} » : texte attendu`);
    else out.icones[key] = icon;
  }
  if (out.icones.defaut === undefined) p.add(`${file} : icones : « defaut » attendu`);

  for (const [key, name] of Object.entries(rec(e.noms))) {
    if (!ID_RE.test(key) && !(SPECIAL_PARCEL_TYPES as readonly string[]).includes(key)) p.add(`${file} : noms : clé mal formée « ${key} »`);
    else if (typeof name !== 'string' || name === '') p.add(`${file} : noms : « ${key} » : texte attendu`);
    else out.noms[key] = name;
  }

  const pieceIds = new Set(pieces.map((x) => x.id));
  for (const [key, def] of Object.entries(rec(e.obstacles))) {
    if (!ID_RE.test(key)) p.add(`${file} : obstacles : clé mal formée « ${key} »`);
    else out.obstacles[key] = obstacle(p, `${file} : obstacles.${key}`, def, refs, pieceIds);
  }
  const rings = new Set<number>();
  out.anneaux = list(e.anneaux).map((entry, i) => {
    const r = ring(p, `${file} : anneaux[${i}]`, entry, refs, pieceIds);
    if (!(r.anneau >= 0 && r.anneau <= (taille - 1) / 2) || rings.has(r.anneau)) p.add(`${file} : anneaux[${i}] : anneau hors grille ou en double`);
    rings.add(r.anneau);
    for (const o of r.obstacles) if (out.obstacles[o.type] === undefined) p.add(`${file} : anneaux[${i}] : obstacle non décrit « ${o.type} »`);
    if (r.nombreObstacles.max > out.tailleParcelle ** 2) p.add(`${file} : anneaux[${i}] : trop d'obstacles pour une parcelle`);
    if (!pieces.some((x) => x.ere === r.ere)) p.add(`${file} : anneaux[${i}] : aucune pièce pour l'ère « ${r.ere} »`);
    return r;
  });

  const cells = new Set<string>();
  out.speciales = list(e.speciales).map((entry, i) => {
    const s = rec(entry);
    const where = `${file} : speciales[${i}]`;
    const x = int(s.x);
    const y = int(s.y);
    const type = text(s.type) as SpecialParcelType;
    if (!(x >= 0 && x < taille && y >= 0 && y < taille) || cells.has(`${x},${y}`)) p.add(`${where} : case hors grille ou en double`);
    cells.add(`${x},${y}`);
    if (!SPECIAL_PARCEL_TYPES.includes(type)) p.add(`${where} : type inconnu « ${type} »`);
    if (typeof s.indice !== 'string') p.add(`${where} : indice attendu`);
    const special: SpecialParcelDef = { x, y, type, donnees: structuredClone(rec(s.donnees)), indice: text(s.indice) };
    specialData(p, where, special, out.tailleParcelle, refs, pieceIds);
    return special;
  });
  for (const type of ['depart', 'pasDeTir'] as const) {
    if (out.speciales.filter((s) => s.type === type).length !== 1) p.add(`${file} : il faut exactement une parcelle « ${type} »`);
  }
  return out;
}
