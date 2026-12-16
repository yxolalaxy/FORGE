/**
 * Validation de data/personnages.json (personnages) et de
 * data/balance/equipage.json (emplacements, raretés, intervalles, reroll).
 * N'importe que `../core/types`.
 */
import { CREW_BONUS_METIER, CREW_BONUS_TYPES, CREW_METIERS, CREW_RARETES } from '../core/types';
import type { CharacterDef, CrewBalance, CrewBonusType, CrewMetier, CrewRarete, CrewRarityBalance, CrewRerollCost } from '../core/types';

interface Sink {
  add(message: string): void;
}
type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isInt = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const F = 'personnages.json';
const FB = 'balance/equipage.json';
/** Bornes de validation (garde-fous, pas de l'équilibrage). */
const MAX_PCT = 1000;
const MAX_SLOTS = 8;

const isMetier = (v: unknown): v is CrewMetier => (CREW_METIERS as readonly unknown[]).includes(v);
const isRarete = (v: unknown): v is CrewRarete => (CREW_RARETES as readonly unknown[]).includes(v);

function validateCharacters(p: Sink, raw: unknown): CharacterDef[] {
  if (!Array.isArray(raw)) {
    p.add(`${F} : tableau attendu`);
    return [];
  }
  const seen = new Set<string>();
  const out: CharacterDef[] = [];
  raw.forEach((e, i) => {
    const r = isRec(e) ? e : {};
    const where = `${F}[${i}]`;
    if (!isStr(r.id) || !ID_RE.test(r.id) || seen.has(r.id)) p.add(`${where} : id absent, mal formé ou en double`);
    if (isStr(r.id)) seen.add(r.id);
    if (!isStr(r.nom) || !isStr(r.emoji) || !isStr(r.histoire)) p.add(`${where} : nom, emoji et histoire attendus`);
    if (!isMetier(r.metier)) p.add(`${where} : métier inconnu (${CREW_METIERS.join(', ')})`);
    if (!isRarete(r.rarete)) p.add(`${where} : rareté inconnue (${CREW_RARETES.join(', ')})`);
    const sources = Array.isArray(r.sources) ? r.sources : [];
    if (sources.length === 0 || !sources.every(isStr)) p.add(`${where} : sources : liste de textes attendue`);
    out.push({
      id: isStr(r.id) ? r.id : '',
      nom: isStr(r.nom) ? r.nom : '',
      metier: isMetier(r.metier) ? r.metier : 'usine',
      rarete: isRarete(r.rarete) ? r.rarete : 'commun',
      emoji: isStr(r.emoji) ? r.emoji : '',
      histoire: isStr(r.histoire) ? r.histoire : '',
      sources: sources.filter(isStr),
    });
  });
  return out;
}

function validateCost(p: Sink, raw: unknown, where: string, pieceIds: ReadonlySet<string>): CrewRerollCost {
  const r = isRec(raw) ? raw : {};
  if (!isRec(raw)) p.add(`${where} : objet attendu`);
  const pieces: Record<string, number> = {};
  for (const [id, n] of Object.entries(isRec(r.pieces) ? r.pieces : {})) {
    if (!pieceIds.has(id) || !isInt(n, 0)) p.add(`${where} : pièce inconnue ou quantité invalide « ${id} »`);
    else pieces[id] = n;
  }
  if (!isInt(r.poissons, 0) || !isInt(r.gemmes, 0)) p.add(`${where} : poissons et gemmes (entiers ≥ 0) attendus`);
  return { pieces, poissons: isInt(r.poissons, 0) ? r.poissons : 0, gemmes: isInt(r.gemmes, 0) ? r.gemmes : 0 };
}

function validateRarity(p: Sink, raw: unknown, rarete: CrewRarete): CrewRarityBalance {
  const r = isRec(raw) ? raw : {};
  const where = `${FB} : raretes.${rarete}`;
  if (!isRec(raw)) p.add(`${where} : objet attendu`);
  if (!isStr(r.nom) || !isStr(r.couleur) || !COLOR.test(r.couleur)) p.add(`${where} : nom et couleur (#rrggbb) attendus`);
  const perMetier = Math.min(...CREW_METIERS.map((m) => CREW_BONUS_TYPES.filter((t) => CREW_BONUS_METIER[t] === m).length));
  if (!isInt(r.bonus, 1, perMetier)) p.add(`${where} : bonus : entier de 1 à ${perMetier} attendu`);
  const iv = isRec(r.intervalles) ? r.intervalles : {};
  const intervalles = {} as Record<CrewBonusType, [number, number]>;
  for (const t of CREW_BONUS_TYPES) {
    const pair = iv[t];
    const ok = Array.isArray(pair) && pair.length === 2 && isInt(pair[0], 0, MAX_PCT) && isInt(pair[1], 0, MAX_PCT) && pair[0] <= pair[1];
    if (!ok) p.add(`${where} : intervalles.${t} : [min, max] (entiers, min ≤ max) attendu`);
    intervalles[t] = ok ? [pair[0] as number, pair[1] as number] : [0, 0];
  }
  return { nom: isStr(r.nom) ? r.nom : '', couleur: isStr(r.couleur) ? r.couleur : '#ffffff', bonus: isInt(r.bonus, 1, perMetier) ? r.bonus : 1, intervalles };
}

/** undefined si les deux fichiers manquent ; tous deux sont requis sinon. */
export function validateEquipage(p: Sink, raw: unknown, rawBalance: unknown, pieceIds: ReadonlySet<string>): { personnages: CharacterDef[]; balance: CrewBalance } | undefined {
  if (raw === undefined && rawBalance === undefined) return undefined;
  const personnages = validateCharacters(p, raw);
  const b = isRec(rawBalance) ? rawBalance : {};
  if (!isRec(rawBalance)) p.add(`${FB} : objet attendu`);
  if (!isInt(b.emplacements, 1, MAX_SLOTS)) p.add(`${FB} : emplacements : entier de 1 à ${MAX_SLOTS} attendu`);
  if (!isInt(b.plafondReductionPct, 0, 95)) p.add(`${FB} : plafondReductionPct : entier de 0 à 95 attendu`);
  const rr = isRec(b.raretes) ? b.raretes : {};
  const raretes = Object.fromEntries(CREW_RARETES.map((k) => [k, validateRarity(p, rr[k], k)])) as Record<CrewRarete, CrewRarityBalance>;
  const re = isRec(b.reroll) ? b.reroll : {};
  const rc = isRec(re.cout) ? re.cout : {};
  const cout = Object.fromEntries(CREW_RARETES.map((k) => [k, validateCost(p, rc[k], `${FB} : reroll.cout.${k}`, pieceIds)])) as Record<CrewRarete, CrewRerollCost>;
  if (!isInt(re.haussePctParReroll, 0, MAX_PCT) || !isInt(re.verrouPct, 0, MAX_PCT)) p.add(`${FB} : reroll : haussePctParReroll et verrouPct (entiers ≥ 0) attendus`);
  return {
    personnages,
    balance: {
      emplacements: isInt(b.emplacements, 1, MAX_SLOTS) ? b.emplacements : 1,
      plafondReductionPct: isInt(b.plafondReductionPct, 0, 95) ? b.plafondReductionPct : 0,
      raretes,
      reroll: { cout, haussePctParReroll: isInt(re.haussePctParReroll, 0) ? re.haussePctParReroll : 0, verrouPct: isInt(re.verrouPct, 0) ? re.verrouPct : 0 },
    },
  };
}
