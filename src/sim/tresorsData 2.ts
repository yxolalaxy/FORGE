/**
 * Validation de data/tresors.json (rumeurs, cartes au trésor, caches).
 * N'importe que `../core/types`.
 */
import type { RepereDef, TresorsDef } from '../core/types';

interface Sink {
  add(message: string): void;
}
type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const strings = (v: unknown): string[] => (Array.isArray(v) && v.every(isStr) ? (v as string[]) : []);

export function validateTresors(p: Sink, raw: unknown, refs: { reperes: readonly RepereDef[]; pieces: ReadonlySet<string>; pnj: ReadonlySet<string> }): TresorsDef | undefined {
  if (raw === undefined) return undefined;
  const f = 'tresors.json';
  if (!isRec(raw)) {
    p.add(`${f} : objet attendu`);
    return undefined;
  }
  const ids = new Set(refs.reperes.map((r) => r.id));
  const need = (key: string, known: ReadonlySet<string>, what: string): string => {
    const v = raw[key];
    if (!isStr(v) || !known.has(v)) p.add(`${f} : ${key} : ${what} inconnu`);
    return isStr(v) ? v : '';
  };
  const clig = raw.clignotementTicks;
  if (typeof clig !== 'number' || !Number.isInteger(clig) || clig < 1) p.add(`${f} : clignotementTicks entier ≥ 1 attendu`);
  const rumeurs = (Array.isArray(raw.rumeurs) ? raw.rumeurs : []).map((e: unknown, i) => {
    const r = isRec(e) ? e : {};
    if (!isStr(r.repere) || !isStr(r.texte)) p.add(`${f} : rumeurs[${i}] : repere et texte attendus`);
    return { repere: isStr(r.repere) ? r.repere : '', texte: isStr(r.texte) ? r.texte : '' };
  });
  const corvin = strings(raw.corvin);
  if (corvin.length === 0) p.add(`${f} : corvin : liste de répliques attendue`);
  const regions = (Array.isArray(raw.regions) ? raw.regions : []).map((e: unknown, i) => {
    const r = isRec(e) ? e : {};
    const where = `${f} : regions[${i}]`;
    const fragments = typeof r.fragments === 'number' && Number.isInteger(r.fragments) && r.fragments >= 1 ? r.fragments : 0;
    if (!isStr(r.region) || fragments === 0) p.add(`${where} : region et fragments (entier ≥ 1) attendus`);
    const sources = strings(r.sources);
    for (const s of sources) {
      const ok = s === 'epave' || s === 'ruine' || (s.startsWith('repere:') && ids.has(s.slice(7)));
      if (!ok) p.add(`${where} : source inconnue « ${s} »`);
    }
    if (sources.length === 0) p.add(`${where} : sources attendues`);
    const revelation = strings(r.revelation);
    if (revelation.length === 0) p.add(`${where} : revelation attendue`);
    const c = isRec(r.cache) ? r.cache : {};
    const pieces: Record<string, number> = {};
    for (const [id, n] of Object.entries(isRec(c.pieces) ? c.pieces : {})) {
      if (!refs.pieces.has(id) || typeof n !== 'number' || !Number.isInteger(n) || n < 1) p.add(`${where} : cache.pieces « ${id} » invalide`);
      else pieces[id] = n;
    }
    return { region: isStr(r.region) ? r.region : '', fragments, sources, revelation, cache: { pieces, trouvaille: c.trouvaille === true } };
  });
  if (regions.length === 0) p.add(`${f} : regions attendues`);
  const aubergiste = need('aubergiste', ids, 'repère');
  const cartographe = need('cartographe', ids, 'repère');
  const pnjAubergiste = need('pnjAubergiste', refs.pnj, 'PNJ');
  const pnjCartographe = need('pnjCartographe', refs.pnj, 'PNJ');
  return { aubergiste, pnjAubergiste, cartographe, pnjCartographe, clignotementTicks: typeof clig === 'number' ? clig : 1, rumeurs, corvin, regions };
}
