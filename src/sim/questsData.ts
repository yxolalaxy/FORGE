/**
 * Validation de data/quetes.json (PNJ, quêtes, journal des Bâtisseurs).
 * N'importe que `../core/types`.
 */
import type { QuestDef, QuestStep, QuestsDef, ResearchDef, RepereDef, ProjectDef } from '../core/types';

interface Sink {
  add(message: string): void;
}
type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const MAX_LINE = 90;

function lines(p: Sink, where: string, raw: unknown, required: boolean): string[] | undefined {
  if (raw === undefined && !required) return undefined;
  if (!Array.isArray(raw) || raw.length === 0 || !raw.every(isStr)) {
    p.add(`quetes.json ${where} : liste de répliques attendue`);
    return [];
  }
  for (const l of raw as string[]) if (l.length > MAX_LINE) p.add(`quetes.json ${where} : réplique de plus de ${MAX_LINE} caractères`);
  return raw as string[];
}

export interface QuestRefs {
  reperes: readonly RepereDef[];
  projets: readonly ProjectDef[];
  items: ReadonlySet<string>;
  machines: ReadonlySet<string>;
  research: readonly ResearchDef[];
}

export function validateQuests(p: Sink, raw: unknown, refs: QuestRefs): QuestsDef | undefined {
  if (raw === undefined) return undefined;
  if (!isRec(raw) || !Array.isArray(raw.pnj) || !Array.isArray(raw.quetes) || !Array.isArray(raw.journal)) {
    p.add('quetes.json : pnj, quetes et journal attendus');
    return undefined;
  }
  const pnj = (raw.pnj as unknown[]).map((v, i) => {
    const r = isRec(v) ? v : {};
    if (!isStr(r.id) || !isStr(r.nom) || !isStr(r.role) || !isStr(r.repere)) p.add(`quetes.json pnj[${i}] : id, nom, role et repere attendus`);
    else if (!refs.reperes.some((x) => x.id === r.repere)) p.add(`quetes.json pnj « ${r.id} » : repère inconnu « ${r.repere} »`);
    return { id: String(r.id), nom: String(r.nom), role: String(r.role), repere: String(r.repere) };
  });
  const npcIds = new Set(pnj.map((n) => n.id));
  const questIds = new Set<string>();
  const regionOf = new Map<string, string>();
  const quetes = (raw.quetes as unknown[]).map((v, i): QuestDef => {
    const r = isRec(v) ? v : {};
    const id = isStr(r.id) ? r.id : `#${i}`;
    if (!isStr(r.id) || !isStr(r.region) || !isStr(r.titre) || !Array.isArray(r.etapes) || r.etapes.length === 0) p.add(`quetes.json quête ${id} : id, region, titre et etapes attendus`);
    if (questIds.has(id)) p.add(`quetes.json : quête « ${id} » en double`);
    questIds.add(id);
    regionOf.set(id, String(r.region));
    const etapes = ((Array.isArray(r.etapes) ? r.etapes : []) as unknown[]).map((sv, j): QuestStep => {
      const s = isRec(sv) ? sv : {};
      const where = `quête ${id} étape ${j + 1}`;
      const fin = lines(p, `${where} dialogueFin`, s.dialogueFin, false);
      const extra = fin ? { dialogueFin: fin } : {};
      switch (s.type) {
        case 'parler':
          if (!isStr(s.pnj) || !npcIds.has(s.pnj)) p.add(`quetes.json ${where} : PNJ inconnu`);
          return { type: 'parler', pnj: String(s.pnj), dialogue: lines(p, `${where} dialogue`, s.dialogue, true) ?? [], ...extra };
        case 'decouvrir':
          if (!isStr(s.repere) || !refs.reperes.some((x) => x.id === s.repere)) p.add(`quetes.json ${where} : repère inconnu`);
          return { type: 'decouvrir', repere: String(s.repere), ...extra };
        case 'livrer':
        case 'resoudre':
          if (!isStr(s.projet) || !refs.projets.some((x) => x.id === s.projet)) p.add(`quetes.json ${where} : projet inconnu`);
          return { type: s.type, projet: String(s.projet), ...extra };
        case 'construire':
          if (!isStr(s.machine) || !refs.machines.has(s.machine)) p.add(`quetes.json ${where} : machine inconnue`);
          return { type: 'construire', machine: String(s.machine), ...extra };
        case 'produire':
          if (!isStr(s.objet) || !refs.items.has(s.objet)) p.add(`quetes.json ${where} : objet inconnu`);
          if (typeof s.quantite !== 'number' || !(s.quantite > 0)) p.add(`quetes.json ${where} : quantité positive attendue`);
          return { type: 'produire', objet: String(s.objet), quantite: Number(s.quantite), ...extra };
        default:
          p.add(`quetes.json ${where} : type d'étape inconnu`);
          return { type: 'decouvrir', repere: '' };
      }
    });
    const rc = isRec(r.recompense) ? r.recompense : {};
    const journal = Array.isArray(rc.journal) && rc.journal.every((n) => Number.isInteger(n)) ? (rc.journal as number[]) : [];
    if (!isRec(r.recompense) || !Array.isArray(rc.journal)) p.add(`quetes.json quête ${id} : recompense.journal attendu`);
    if (rc.plan !== undefined && !refs.research.some((x) => x.id === rc.plan)) p.add(`quetes.json quête ${id} : plan : recherche inconnue « ${String(rc.plan)} »`);
    const dialogue = lines(p, `quête ${id} recompense.dialogue`, rc.dialogue, false);
    const def: QuestDef = { id, region: String(r.region), titre: String(r.titre), etapes, recompense: { journal, ...(dialogue ? { dialogue } : {}), ...(typeof rc.plan === 'string' ? { plan: rc.plan } : {}) } };
    if (isStr(r.apres)) def.apres = r.apres;
    return def;
  });
  const byRegion = new Set<string>();
  for (const q of quetes) {
    if (q.apres !== undefined && !questIds.has(q.apres)) p.add(`quetes.json quête ${q.id} : « apres » inconnu`);
    // Une seule quête active par région : deux quêtes d'une région s'enchaînent.
    if (byRegion.has(q.region) && q.apres === undefined) p.add(`quetes.json : région « ${q.region} » : deux quêtes sans ordre`);
    byRegion.add(q.region);
  }
  const journal = (raw.journal as unknown[]).map((v, i) => {
    const r = isRec(v) ? v : {};
    if (!Number.isInteger(r.n) || !isStr(r.texte)) p.add(`quetes.json journal[${i}] : n et texte attendus`);
    return { n: Number(r.n), texte: String(r.texte) };
  });
  for (const q of quetes) for (const n of q.recompense.journal) if (!journal.some((f) => f.n === n)) p.add(`quetes.json quête ${q.id} : fragment ${n} inconnu`);
  return { pnj, quetes, journal };
}
