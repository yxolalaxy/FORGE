/**
 * Validation de data/gemmes.json (gemmes, raretés, carte de la mine) et de
 * data/balance/gemmes.json (foreuses, récolte, série) ; même format pour le
 * port de pêche (data/peche.json, data/balance/peche.json).
 * N'importe que `../core/types`.
 */
import type { DrillTierDef, GemBalance, GemDef, GemmesDef, GemRarityDef, MineMapDef, RepereDef, SiteLegendDef } from '../core/types';

interface Sink {
  add(message: string): void;
}
type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isInt = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const COLOR = /^#[0-9a-fA-F]{6}$/;

function cell(v: unknown, w: number, h: number): [number, number] | null {
  return Array.isArray(v) && v.length === 2 && isInt(v[0], 0, w - 1) && isInt(v[1], 0, h - 1) ? [v[0], v[1]] : null;
}

function validateMap(p: Sink, raw: unknown, f: string): MineMapDef {
  const r = isRec(raw) ? raw : {};
  const largeur = isInt(r.largeur, 3, 64) ? r.largeur : 0;
  const hauteur = isInt(r.hauteur, 3, 64) ? r.hauteur : 0;
  if (largeur === 0 || hauteur === 0) p.add(`${f} : carte : largeur et hauteur (3 à 64) attendues`);
  const cells = (key: string): Array<[number, number]> =>
    list(r[key]).map((c, i) => {
      const ok = cell(c, largeur, hauteur);
      if (ok === null) p.add(`${f} : carte.${key}[${i}] : case hors de la carte`);
      return ok ?? [0, 0];
    });
  const entree = cell(r.entree, largeur, hauteur);
  if (entree === null) p.add(`${f} : carte.entree : case attendue`);
  const emplacements = cells('emplacements');
  if (emplacements.length === 0) p.add(`${f} : carte.emplacements : au moins un emplacement attendu`);
  const roches = cells('roches');
  const rock = new Set(roches.map(([x, y]) => y * largeur + x));
  emplacements.forEach(([x, y], i) => {
    if (rock.has(y * largeur + x)) p.add(`${f} : carte.emplacements[${i}] : sur une roche`);
  });
  return { largeur, hauteur, entree: entree ?? [0, 0], emplacements, torches: cells('torches'), lampes: cells('lampes'), roches };
}

/** undefined si les deux fichiers manquent ; tous deux sont requis sinon. */
export function validateGemmes(
  p: Sink,
  raw: unknown,
  rawBalance: unknown,
  refs: { reperes: readonly RepereDef[]; items: ReadonlySet<string> },
  { f, fb } = { f: 'gemmes.json', fb: 'balance/gemmes.json' },
): GemmesDef | undefined {
  if (raw === undefined && rawBalance === undefined) return undefined;
  const r = isRec(raw) ? raw : {};
  if (!isRec(raw)) p.add(`${f} : objet attendu`);
  const tx = isRec(r.textes) ? r.textes : {};
  const keys = ['titre', 'icone', 'engins', 'prises', 'libre', 'libreIcone'] as const;
  if (keys.some((k) => !isStr(tx[k]))) p.add(`${f} : textes : ${keys.join(', ')} attendus`);
  const textes = Object.fromEntries(keys.map((k) => [k, isStr(tx[k]) ? tx[k] : ''])) as Record<(typeof keys)[number], string>;
  const b = isRec(rawBalance) ? rawBalance : {};
  if (!isRec(rawBalance)) p.add(`${fb} : objet attendu`);

  const raretes: GemRarityDef[] = list(r.raretes).map((e, i) => {
    const x = isRec(e) ? e : {};
    if (!isStr(x.id) || !isStr(x.nom) || !(typeof x.couleur === 'string' && COLOR.test(x.couleur))) p.add(`${f} : raretes[${i}] : id, nom et couleur (#rrggbb) attendus`);
    return { id: isStr(x.id) ? x.id : '', nom: isStr(x.nom) ? x.nom : '', couleur: typeof x.couleur === 'string' ? x.couleur : '#ffffff' };
  });
  if (raretes.length === 0) p.add(`${f} : raretes attendues`);
  const rarityIds = new Set(raretes.map((x) => x.id));

  const seen = new Set<string>();
  const gemmes: GemDef[] = list(r.gemmes).map((e, i) => {
    const x = isRec(e) ? e : {};
    const where = `${f} : gemmes[${i}]`;
    const id = isStr(x.id) ? x.id : '';
    if (id === '' || !isStr(x.nom) || !isStr(x.icone)) p.add(`${where} : id, nom et icone attendus`);
    if (seen.has(id)) p.add(`${where} : id en double « ${id} »`);
    if (refs.items.has(id)) p.add(`${where} : « ${id} » est déjà un objet`);
    seen.add(id);
    if (!isStr(x.rarete) || !rarityIds.has(x.rarete)) p.add(`${where} : rareté inconnue`);
    if (!isInt(x.valeurBase, 1)) p.add(`${where} : valeurBase entière ≥ 1 attendue`);
    return { id, nom: isStr(x.nom) ? x.nom : id, icone: isStr(x.icone) ? x.icone : '💎', rarete: isStr(x.rarete) ? x.rarete : '', valeurBase: isInt(x.valeurBase, 1) ? x.valeurBase : 1 };
  });
  if (gemmes.length === 0) p.add(`${f} : gemmes attendues`);

  const carte = validateMap(p, r.carte, f);

  const repere = isStr(b.repere) ? b.repere : '';
  if (!refs.reperes.some((x) => x.id === repere)) p.add(`${fb} : repere inconnu « ${repere} »`);
  const achat = list(b.achat).map((n, i) => {
    if (!isInt(n, 0)) p.add(`${fb} : achat[${i}] : entier ≥ 0 attendu`);
    return isInt(n, 0) ? n : 0;
  });
  if (achat.length !== carte.emplacements.length) p.add(`${fb} : achat : un prix par emplacement de la carte (${carte.emplacements.length}) attendu`);
  const tiers: DrillTierDef[] = list(b.tiers).map((e, i) => {
    const x = isRec(e) ? e : {};
    const where = `${fb} : tiers[${i}]`;
    if (!isStr(x.nom) || !isStr(x.icone)) p.add(`${where} : nom et icone attendus`);
    const cout = isInt(x.cout, 0) ? x.cout : 0;
    if (!isInt(x.cout, 0) || (i === 0 && cout !== 0) || (i > 0 && cout < 1)) p.add(`${where} : cout attendu (0 pour le tier 1, ≥ 1 ensuite)`);
    const cycle = typeof x.cycleHeures === 'number' && Number.isFinite(x.cycleHeures) && x.cycleHeures > 0 ? x.cycleHeures : 1;
    if (cycle !== x.cycleHeures) p.add(`${where} : cycleHeures > 0 attendu`);
    if (!isInt(x.quantite, 1)) p.add(`${where} : quantite entière ≥ 1 attendue`);
    if (!isInt(x.capacite, 1) || (isInt(x.quantite, 1) && x.capacite < x.quantite)) p.add(`${where} : capacite entière ≥ quantite attendue`);
    const poids: Record<string, number> = {};
    for (const [id, w] of Object.entries(isRec(x.gemmes) ? x.gemmes : {})) {
      if (!seen.has(id) || !isInt(w, 1)) p.add(`${where} : gemmes « ${id} » : gemme connue et poids entier ≥ 1 attendus`);
      else poids[id] = w;
    }
    if (Object.keys(poids).length === 0) p.add(`${where} : gemmes (poids) attendues`);
    return { nom: isStr(x.nom) ? x.nom : '', icone: isStr(x.icone) ? x.icone : '⛏️', cout, cycleHeures: cycle, quantite: isInt(x.quantite, 1) ? x.quantite : 1, capacite: isInt(x.capacite, 1) ? x.capacite : 1, gemmes: poids };
  });
  if (tiers.length === 0) p.add(`${fb} : tiers attendus`);
  const rc = isRec(b.recolte) ? b.recolte : {};
  if (!isInt(rc.heure, 0, 23) || !isInt(rc.minute, 0, 59)) p.add(`${fb} : recolte : heure (0 à 23) et minute (0 à 59) attendues`);
  if (!isInt(rc.fenetreMinutes, 1, 24 * 60)) p.add(`${fb} : recolte.fenetreMinutes : entier de 1 à 1440 attendu`);
  const legendaires: SiteLegendDef[] = list(r.legendaires).map((e, i) => {
    const x = isRec(e) ? e : {};
    if (!isStr(x.id) || !isStr(x.nom) || !isStr(x.icone) || !isStr(x.anecdote)) p.add(`${f} : legendaires[${i}] : id, nom, icone et anecdote attendus`);
    return { id: isStr(x.id) ? x.id : '', nom: isStr(x.nom) ? x.nom : '', icone: isStr(x.icone) ? x.icone : '✨', anecdote: isStr(x.anecdote) ? x.anecdote : '' };
  });
  const extras = validateExtras(p, b, fb, seen);
  const se = isRec(b.serie) ? b.serie : {};
  if (!isInt(se.bonusPctParJour, 0) || !isInt(se.bonusMaxPct, 0)) p.add(`${fb} : serie : bonusPctParJour et bonusMaxPct entiers ≥ 0 attendus`);
  return {
    textes,
    raretes,
    gemmes,
    ...(legendaires.length > 0 ? { legendaires } : {}),
    carte,
    balance: {
      ...extras,
      repere,
      achat,
      tiers,
      recolte: { heure: isInt(rc.heure, 0, 23) ? rc.heure : 0, minute: isInt(rc.minute, 0, 59) ? rc.minute : 0, fenetreMinutes: isInt(rc.fenetreMinutes, 1, 1440) ? rc.fenetreMinutes : 60 },
      serie: { bonusPctParJour: isInt(se.bonusPctParJour, 0) ? se.bonusPctParJour : 0, bonusMaxPct: isInt(se.bonusMaxPct, 0) ? se.bonusMaxPct : 0 },
    },
  };
}

type Extras = Pick<GemBalance, 'rythme' | 'consommables' | 'legendaire' | 'carnet' | 'evenements' | 'clients'>;

/** Sections facultatives de l'équilibrage : rythme, consommables, légendaires, carnet, événements, client. */
function validateExtras(p: Sink, b: Rec, fb: string, gems: ReadonlySet<string>): Extras {
  const out: Extras = {};
  const gemWeights = (v: unknown, where: string): Record<string, number> => {
    const w: Record<string, number> = {};
    for (const [id, n] of Object.entries(isRec(v) ? v : {})) {
      if (!gems.has(id) || !isInt(n, 1)) p.add(`${where} : « ${id} » : prise connue et entier ≥ 1 attendus`);
      else w[id] = n;
    }
    return w;
  };
  if (b.rythme !== undefined) {
    const r = isRec(b.rythme) ? b.rythme : {};
    const period = isInt(r.periodeMinutes, 1, 7 * 24 * 60) ? r.periodeMinutes : 0;
    if (!isStr(r.nom) || period === 0 || !isInt(r.decalageMinutes, 0, 7 * 24 * 60)) p.add(`${fb} : rythme : nom, periodeMinutes et decalageMinutes attendus`);
    const phases = list(r.phases).map((e, i) => {
      const x = isRec(e) ? e : {};
      if (!isInt(x.debut, 0, Math.max(0, period - 1)) || !isStr(x.nom) || !isInt(x.multPct, 0, 1000)) p.add(`${fb} : rythme.phases[${i}] : debut (dans la période), nom et multPct attendus`);
      return { debut: isInt(x.debut, 0) ? x.debut : 0, nom: isStr(x.nom) ? x.nom : '', multPct: isInt(x.multPct, 0) ? x.multPct : 100 };
    });
    if (phases.length === 0 || phases[0]!.debut !== 0 || phases.some((ph, i) => i > 0 && ph.debut <= phases[i - 1]!.debut)) p.add(`${fb} : rythme.phases : croissantes, la première à 0`);
    out.rythme = { nom: isStr(r.nom) ? r.nom : '', periodeMinutes: period || 1, decalageMinutes: isInt(r.decalageMinutes, 0) ? r.decalageMinutes : 0, phases };
  }
  if (b.consommables !== undefined) {
    const ids = new Set<string>();
    out.consommables = list(b.consommables).map((e, i) => {
      const x = isRec(e) ? e : {};
      const where = `${fb} : consommables[${i}]`;
      if (!isStr(x.id) || ids.has(x.id) || !isStr(x.nom) || !isStr(x.icone) || !isInt(x.prix, 1)) p.add(`${where} : id unique, nom, icone et prix ≥ 1 attendus`);
      if (isStr(x.id)) ids.add(x.id);
      const poids = gemWeights(x.poids, `${where}.poids`);
      if (Object.keys(poids).length === 0) p.add(`${where} : poids attendus`);
      return { id: isStr(x.id) ? x.id : '', nom: isStr(x.nom) ? x.nom : '', icone: isStr(x.icone) ? x.icone : '', prix: isInt(x.prix, 1) ? x.prix : 1, poids };
    });
  }
  if (b.legendaire !== undefined) {
    const l = isRec(b.legendaire) ? b.legendaire : {};
    if (!isInt(l.chancePermille, 0, 1000)) p.add(`${fb} : legendaire.chancePermille : entier de 0 à 1000 attendu`);
    out.legendaire = { chancePermille: isInt(l.chancePermille, 0, 1000) ? l.chancePermille : 0 };
  }
  if (b.carnet !== undefined) {
    const c = isRec(b.carnet) ? b.carnet : {};
    const paliers = list(c.paliers).map((e, i) => {
      const x = isRec(e) ? e : {};
      if (!isInt(x.especes, 1, gems.size) || !isInt(x.or, 1)) p.add(`${fb} : carnet.paliers[${i}] : especes (1 à ${gems.size}) et or ≥ 1 attendus`);
      return { especes: isInt(x.especes, 1) ? x.especes : 1, or: isInt(x.or, 1) ? x.or : 1 };
    });
    if (paliers.some((x, i) => i > 0 && x.especes <= paliers[i - 1]!.especes)) p.add(`${fb} : carnet.paliers : especes croissantes attendues`);
    if (!isInt(c.completion, 1)) p.add(`${fb} : carnet.completion : or ≥ 1 attendu`);
    out.carnet = { paliers, completion: isInt(c.completion, 1) ? c.completion : 1 };
  }
  if (b.evenements !== undefined) {
    const ev = isRec(b.evenements) ? b.evenements : {};
    if (!isInt(ev.chancePct, 0, 100)) p.add(`${fb} : evenements.chancePct : entier de 0 à 100 attendu`);
    const liste = list(ev.liste).map((e, i) => {
      const x = isRec(e) ? e : {};
      const where = `${fb} : evenements.liste[${i}]`;
      if (!isStr(x.id) || !isStr(x.titre) || !isInt(x.multPct, 0, 1000)) p.add(`${where} : id, titre et multPct attendus`);
      if (x.gemme !== undefined && (!isStr(x.gemme) || !gems.has(x.gemme) || !isInt(x.poidsPct, 1, 10_000))) p.add(`${where} : gemme connue et poidsPct attendus`);
      return {
        id: isStr(x.id) ? x.id : '',
        titre: isStr(x.titre) ? x.titre : '',
        multPct: isInt(x.multPct, 0) ? x.multPct : 100,
        ...(isStr(x.gemme) ? { gemme: x.gemme, poidsPct: isInt(x.poidsPct, 1) ? x.poidsPct : 100 } : {}),
      };
    });
    if (liste.length === 0) p.add(`${fb} : evenements.liste attendue`);
    out.evenements = { chancePct: isInt(ev.chancePct, 0, 100) ? ev.chancePct : 0, liste };
  }
  if (b.clients !== undefined) {
    const c = isRec(b.clients) ? b.clients : {};
    const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
    if (!isStr(c.nom) || !isStr(c.icone) || !isInt(c.primePct, 1, 1000) || !positive(c.dureeHeures) || !(c.delaiHeures === 0 || positive(c.delaiHeures))) p.add(`${fb} : clients : nom, icone, primePct ≥ 1, dureeHeures > 0 et delaiHeures ≥ 0 attendus`);
    const quantites: Record<string, [number, number]> = {};
    for (const [id, q] of Object.entries(isRec(c.quantites) ? c.quantites : {})) {
      if (!gems.has(id) || !Array.isArray(q) || q.length !== 2 || !isInt(q[0], 1) || !isInt(q[1], 1) || q[1] < q[0]) p.add(`${fb} : clients.quantites « ${id} » : prise connue et [min, max] attendus`);
      else quantites[id] = [q[0], q[1]];
    }
    if (Object.keys(quantites).length === 0) p.add(`${fb} : clients.quantites attendues`);
    out.clients = {
      nom: isStr(c.nom) ? c.nom : '',
      icone: isStr(c.icone) ? c.icone : '',
      primePct: isInt(c.primePct, 1) ? c.primePct : 1,
      dureeHeures: positive(c.dureeHeures) ? c.dureeHeures : 1,
      delaiHeures: positive(c.delaiHeures) ? c.delaiHeures : 0,
      quantites,
    };
  }
  return out;
}
