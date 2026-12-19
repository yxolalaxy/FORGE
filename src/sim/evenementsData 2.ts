/**
 * Validation de data/evenements.json (événements régionaux).
 * N'importe que `../core/types`.
 */
import type { EvenementDef, EvenementsDef } from '../core/types';

interface Sink {
  add(message: string): void;
}
type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNat = (v: unknown, min = 1): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;

export function validateEvenements(p: Sink, raw: unknown, refs: { regions: ReadonlySet<string>; pieces: ReadonlySet<string>; resources: ReadonlySet<string> }): EvenementsDef | undefined {
  if (raw === undefined) return undefined;
  const f = 'evenements.json';
  if (!isRec(raw)) {
    p.add(`${f} : objet attendu`);
    return undefined;
  }
  const seen = new Set<string>();
  const evenements: EvenementDef[] = [];
  (Array.isArray(raw.evenements) ? raw.evenements : []).forEach((e: unknown, i) => {
    const r = isRec(e) ? e : {};
    const where = `${f} : evenements[${i}]`;
    if (!isStr(r.region) || !isStr(r.nom) || !isStr(r.icone) || !isStr(r.texte)) return void p.add(`${where} : region, nom, icone et texte attendus`);
    if (refs.regions.size > 0 && !refs.regions.has(r.region)) p.add(`${where} : région inconnue « ${r.region} »`);
    if (seen.has(r.region)) p.add(`${where} : un seul événement par région (« ${r.region} »)`);
    seen.add(r.region);
    const iv = r.intervalleMin;
    if (!Array.isArray(iv) || iv.length !== 2 || !isNat(iv[0]) || !isNat(iv[1]) || iv[0] > iv[1]) p.add(`${where} : intervalleMin [min, max] entiers attendu`);
    if (!isNat(r.dureeMin)) p.add(`${where} : dureeMin entier ≥ 1 attendu`);
    const base = {
      region: r.region,
      nom: r.nom,
      icone: r.icone,
      texte: r.texte,
      intervalleMin: (Array.isArray(iv) && isNat(iv[0]) && isNat(iv[1]) ? [iv[0], iv[1]] : [1, 1]) as [number, number],
      dureeMin: isNat(r.dureeMin) ? r.dureeMin : 1,
    };
    if (r.effet === 'epave') {
      const l = isRec(r.epave) ? r.epave : {};
      const pieces: Record<string, number> = {};
      for (const [id, n] of Object.entries(isRec(l.pieces) ? l.pieces : {})) {
        if (!refs.pieces.has(id) || !isNat(n)) p.add(`${where} : epave.pieces « ${id} » invalide`);
        else pieces[id] = n;
      }
      if (!isNat(l.or, 0) || !isNat(l.fragmentPct, 0) || (l.fragmentPct as number) > 100) p.add(`${where} : epave.or et epave.fragmentPct (0-100) attendus`);
      evenements.push({ ...base, effet: 'epave', epave: { or: isNat(l.or, 0) ? l.or : 0, pieces, trouvaille: l.trouvaille === true, fragmentPct: isNat(l.fragmentPct, 0) ? l.fragmentPct : 0 } });
    } else if (r.effet === 'filon') {
      const l = isRec(r.filon) ? r.filon : {};
      if (!isStr(l.ressource) || !refs.resources.has(l.ressource)) p.add(`${where} : filon.ressource inconnue`);
      if (!isNat(l.cote)) p.add(`${where} : filon.cote entier ≥ 1 attendu`);
      evenements.push({ ...base, effet: 'filon', filon: { ressource: isStr(l.ressource) ? l.ressource : '', cote: isNat(l.cote) ? l.cote : 1 } });
    } else p.add(`${where} : effet « epave » ou « filon » attendu`);
  });
  if (evenements.length === 0) p.add(`${f} : evenements attendus`);
  return { evenements };
}
