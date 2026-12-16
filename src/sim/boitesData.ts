/**
 * Validation de data/boites.json (paliers) et de data/balance/boites.json
 * (poids, quantités, pitié). N'importe que `../core/types`.
 */
import { BOX_CATEGORIES } from '../core/types';
import { CREW_RARETES } from '../core/types';
import type { BoxBalance, BoxCategory, BoxCharacterBalance, BoxFreeBalance, BoxPityBalance, BoxTierBalance, BoxTierDef } from '../core/types';

interface Sink {
  add(message: string): void;
}
type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isInt = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isNum = (v: unknown, min: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min;
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const F = 'boites.json';
const FB = 'balance/boites.json';
/** Garde-fous de validation (pas de l'équilibrage). */
const MAX_DRAWS = 10;

function range(p: Sink, raw: unknown, where: string, min = 1): [number, number] {
  if (!Array.isArray(raw) || raw.length !== 2 || !isInt(raw[0], min) || !isInt(raw[1], min) || (raw[0] as number) > (raw[1] as number)) {
    p.add(`${where} : [min, max] entiers (≥ ${min}, min ≤ max) attendus`);
    return [min, min];
  }
  return [raw[0], raw[1]];
}

function validateTiers(p: Sink, raw: unknown): BoxTierDef[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    p.add(`${F} : tableau non vide attendu`);
    return [];
  }
  const seen = new Set<string>();
  const out: BoxTierDef[] = [];
  raw.forEach((e, i) => {
    const r = isRec(e) ? e : {};
    const where = `${F}[${i}]`;
    if (!isStr(r.id) || !ID_RE.test(r.id) || seen.has(r.id)) p.add(`${where} : id absent, mal formé ou en double`);
    if (isStr(r.id)) seen.add(r.id);
    if (!isStr(r.nom) || !isStr(r.icone)) p.add(`${where} : nom et icone attendus`);
    if (!isStr(r.couleur) || !COLOR.test(r.couleur)) p.add(`${where} : couleur « #rrggbb » attendue`);
    if (!isNum(r.poids, 0)) p.add(`${where} : poids : nombre ≥ 0 attendu`);
    if (!isInt(r.delai, 0)) p.add(`${where} : delai : entier de secondes ≥ 0 attendu`);
    const tirages = Array.isArray(r.tirages) ? range(p, r.tirages, `${where} : tirages`) : range(p, undefined, `${where} : tirages`);
    if (tirages[1] > MAX_DRAWS) p.add(`${where} : tirages : ${MAX_DRAWS} au plus`);
    out.push({
      id: isStr(r.id) ? r.id : '',
      nom: isStr(r.nom) ? r.nom : '',
      icone: isStr(r.icone) ? r.icone : '',
      couleur: isStr(r.couleur) ? r.couleur : '#000000',
      poids: isNum(r.poids, 0) ? r.poids : 0,
      tirages,
      delai: isInt(r.delai, 0) ? r.delai : 0,
    });
  });
  if (out.length > 0 && !out.some((t) => t.poids > 0)) p.add(`${F} : au moins un palier de poids > 0 attendu`);
  return out;
}

function validateTierBalance(p: Sink, raw: unknown, id: string): BoxTierBalance {
  const where = `${FB} : paliers.${id}`;
  const r = isRec(raw) ? raw : {};
  if (!isRec(raw)) p.add(`${where} : objet attendu`);
  const c = isRec(r.categories) ? r.categories : {};
  const categories = {} as Record<BoxCategory, number>;
  let total = 0;
  for (const k of BOX_CATEGORIES) {
    const w = c[k];
    if (!isNum(w, 0)) p.add(`${where}.categories.${k} : nombre ≥ 0 attendu`);
    categories[k] = isNum(w, 0) ? w : 0;
    total += categories[k];
  }
  if (total <= 0) p.add(`${where}.categories : au moins un poids > 0 attendu`);
  const objets = isRec(r.objets) ? r.objets : {};
  if (!isNum(objets.valeurMax, 1)) p.add(`${where}.objets.valeurMax : nombre ≥ 1 attendu`);
  const pieces = isRec(r.pieces) ? r.pieces : {};
  const consommables = isRec(r.consommables) ? r.consommables : {};
  const fragments = isRec(r.fragments) ? r.fragments : {};
  const reduction = range(p, fragments.reduction, `${where}.fragments.reduction`);
  if (reduction[1] > 99) p.add(`${where}.fragments.reduction : 99 % au plus`);
  return {
    categories,
    or: range(p, r.or, `${where}.or`),
    objets: { valeurMax: isNum(objets.valeurMax, 1) ? objets.valeurMax : 1, quantite: range(p, objets.quantite, `${where}.objets.quantite`) },
    pieces: { quantite: range(p, pieces.quantite, `${where}.pieces.quantite`) },
    consommables: { quantite: range(p, consommables.quantite, `${where}.consommables.quantite`) },
    fragments: { reduction },
    personnage: { fragments: range(p, isRec(r.personnage) ? r.personnage.fragments : undefined, `${where}.personnage.fragments`) },
  };
}

/** undefined si les deux fichiers manquent ; tous deux sont requis sinon. */
export function validateBoites(p: Sink, raw: unknown, rawBalance: unknown): { boites: BoxTierDef[]; balance: BoxBalance } | undefined {
  if (raw === undefined && rawBalance === undefined) return undefined;
  const boites = validateTiers(p, raw);
  const b = isRec(rawBalance) ? rawBalance : {};
  if (!isRec(rawBalance)) p.add(`${FB} : objet attendu`);
  const pl = isRec(b.paliers) ? b.paliers : {};
  const paliers: Record<string, BoxTierBalance> = {};
  for (const t of boites) paliers[t.id] = validateTierBalance(p, pl[t.id], t.id);
  for (const k of Object.keys(pl)) if (!boites.some((t) => t.id === k)) p.add(`${FB} : paliers.${k} : palier inconnu`);
  const pi = isRec(b.pitie) ? b.pitie : {};
  if (!isInt(pi.seuil, 0) || !isNum(pi.hausse, 0) || !isInt(pi.garantie, 1)) p.add(`${FB} : pitie : seuil (entier ≥ 0), hausse (≥ 0) et garantie (entier ≥ 1) attendus`);
  else if (pi.garantie <= pi.seuil) p.add(`${FB} : pitie : garantie doit dépasser seuil`);
  const pitie: BoxPityBalance = {
    seuil: isInt(pi.seuil, 0) ? pi.seuil : 0,
    hausse: isNum(pi.hausse, 0) ? pi.hausse : 0,
    garantie: isInt(pi.garantie, 1) ? pi.garantie : 1,
  };
  const g = isRec(b.gratuite) ? b.gratuite : {};
  if (!isNum(g.heures, 0.01) || !isInt(g.plafond, 1) || !isStr(g.palier)) p.add(`${FB} : gratuite : heures (> 0), plafond (entier ≥ 1) et palier attendus`);
  else if (!boites.some((t) => t.id === g.palier)) p.add(`${FB} : gratuite.palier : palier inconnu « ${g.palier} »`);
  const gratuite: BoxFreeBalance = { heures: isNum(g.heures, 0.01) ? g.heures : 4, plafond: isInt(g.plafond, 1) ? g.plafond : 1, palier: isStr(g.palier) ? g.palier : '' };
  const pe = isRec(b.personnages) ? b.personnages : {};
  const requisRaw = isRec(pe.requis) ? pe.requis : {};
  const poidsRaw = isRec(pe.poidsRarete) ? pe.poidsRarete : {};
  const requis: Record<string, number> = {};
  const poidsRarete: Record<string, number> = {};
  for (const k of CREW_RARETES) {
    if (!isInt(requisRaw[k], 1)) p.add(`${FB} : personnages.requis.${k} : entier ≥ 1 attendu`);
    if (!isNum(poidsRaw[k], 0)) p.add(`${FB} : personnages.poidsRarete.${k} : nombre ≥ 0 attendu`);
    requis[k] = isInt(requisRaw[k], 1) ? requisRaw[k] : 1;
    poidsRarete[k] = isNum(poidsRaw[k], 0) ? poidsRaw[k] : 0;
  }
  if (!CREW_RARETES.some((k) => (poidsRarete[k] ?? 0) > 0)) p.add(`${FB} : personnages.poidsRarete : au moins un poids > 0 attendu`);
  if (!isInt(pe.remisePctParFragment, 0, 100) || !isInt(pe.plafondRemisePct, 0, 95)) p.add(`${FB} : personnages : remisePctParFragment (0–100) et plafondRemisePct (0–95) attendus`);
  const personnages: BoxCharacterBalance = {
    requis,
    poidsRarete,
    remisePctParFragment: isInt(pe.remisePctParFragment, 0, 100) ? pe.remisePctParFragment : 0,
    plafondRemisePct: isInt(pe.plafondRemisePct, 0, 95) ? pe.plafondRemisePct : 0,
  };
  return { boites, balance: { paliers, pitie, gratuite, personnages } };
}
