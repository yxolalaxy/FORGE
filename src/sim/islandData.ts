/** Validation de data/pieces.json et data/ile.json, appelée par buildGameData. */
import { RARETES, REPERE_FONCTIONS, SPECIAL_PARCEL_TYPES } from '../core/types';
import type { BridgeDef, ClearingCost, EmplacementDef, IleDef, IslandDef, ObstacleDef, PieceDef, SpecialParcelDef, SpecialParcelType, WreckDef, RepereDef, ResearchDef, TrouvailleBalance, TrouvailleDef, ProjectDef, ShowcaseBonus, ConvoyDef, MapData, MerchantDef, MerchantOffer, PassageDef } from '../core/types';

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

export function validateWrecks(p: Sink, raw: unknown, refs: IslandRefs, pieces: readonly PieceDef[]): WreckDef[] | undefined {
  if (raw === undefined) return undefined;
  const file = 'epaves.json';
  if (!Array.isArray(raw)) p.add(`${file} : liste d'épaves attendue`);
  const pieceIds = new Set(pieces.map((x) => x.id));
  const seen = new Set<string>();
  return list(raw).map((entry, i) => {
    const e = rec(entry);
    const where = `${file} : [${i}]`;
    const size = list(e.taille);
    const loot = rec(e.butin);
    const out: WreckDef = {
      id: text(e.id),
      nom: text(e.nom),
      ere: text(e.ere),
      icone: text(e.icone),
      taille: [int(size[0]), int(size[1])],
      outil: (Array.isArray(e.outil) ? e.outil : [e.outil]).map(text),
      indice: text(e.indice),
      butin: {
        pieces: amounts(p, `${where} : pieces`, loot.pieces, pieceIds),
      },
    };
    if (!ID_RE.test(out.id) || seen.has(out.id)) p.add(`${where} : id absent, mal formé ou en double`);
    seen.add(out.id);
    if (out.nom === '' || out.icone === '') p.add(`${where} : nom et icone attendus`);
    if (!refs.eras.has(out.ere)) p.add(`${where} : ère inconnue « ${out.ere} »`);
    if (!(size.length === 2 && out.taille[0] >= 1 && out.taille[1] >= 1)) p.add(`${where} : taille : [largeur, hauteur] attendue`);
    if (out.outil.length === 0 || out.outil.some((id) => !refs.items.has(id))) p.add(`${where} : outil absent ou inconnu`);
    if (loot.ressources !== undefined) p.add(`${where} : butin : aucun objet produisible, des pièces rares ou une trouvaille`);
    if (loot.trouvaille !== undefined) {
      if (typeof loot.trouvaille === 'boolean') out.butin.trouvaille = loot.trouvaille;
      else p.add(`${where} : trouvaille : true ou false attendu`);
    }
    if (loot.fragmentPlan !== undefined) {
      const plan = rec(loot.fragmentPlan);
      out.butin.fragmentPlan = { recherche: text(plan.recherche), reduction: int(plan.reduction) };
      if (!refs.research.has(text(plan.recherche))) p.add(`${where} : fragmentPlan : recherche inconnue`);
      if (!(int(plan.reduction) >= 1 && int(plan.reduction) < 100)) p.add(`${where} : fragmentPlan : reduction entre 1 et 99 attendue`);
    }
    return out;
  });
}

export function validateReperes(
  p: Sink,
  raw: unknown,
  refs: IslandRefs,
  island: IslandDef | undefined,
  research: readonly ResearchDef[],
  unlockable: { machines: ReadonlySet<string>; recipes: ReadonlySet<string> } = { machines: new Set(), recipes: new Set() },
): RepereDef[] | undefined {
  if (raw === undefined) return undefined;
  const file = 'reperes.json';
  if (!Array.isArray(raw)) p.add(`${file} : liste de repères attendue`);
  const side = island?.tailleParcelle ?? 0;
  const ids = new Set<string>();
  /** Machine ou recette → maison qui la donne (une seule). */
  const givenBy = new Map<string, string>();
  const revealable = new Set(research.filter((r) => r.requiertRepere).map((r) => r.id));
  const fonctions = new Set<string>(REPERE_FONCTIONS);
  const out = list(raw).map((entry, i) => {
    const e = rec(entry);
    const where = `${file} : [${i}]`;
    const at = list(e.parcelle);
    const cell = list(e.case);
    const bloc = rec(e.bloc);
    const size = list(bloc.taille);
    const def: RepereDef = {
      id: text(e.id),
      nom: text(e.nom),
      parcelle: at.length === 0 ? [0, 0] : [int(at[0]), int(at[1])],
      case: cell.length === 0 ? [0, 0] : [int(cell[0]), int(cell[1])],
      bloc: { sprite: text(bloc.sprite), taille: [int(size[0]), int(size[1])], icone: text(bloc.icone), couleur: text(bloc.couleur) },
      mecanique: text(e.mecanique),
      texte: list(e.texte).map(text),
    };
    if (bloc.stades !== undefined) {
      def.bloc.stades = list(bloc.stades).map((raw) => {
        const s = rec(raw);
        return { sprite: text(s.sprite), icone: text(s.icone), couleur: text(s.couleur) };
      });
      if (def.bloc.stades.length === 0 || def.bloc.stades.some((s) => s.icone === '' || s.couleur === '')) p.add(`${where} : bloc.stades : icone et couleur attendus`);
    }
    if (!ID_RE.test(def.id) || ids.has(def.id)) p.add(`${where} : id absent, mal formé ou en double`);
    ids.add(def.id);
    if (def.nom === '' || def.bloc.icone === '') p.add(`${where} : nom et bloc.icone attendus`);
    if (e.ile !== undefined) {
      def.ile = text(e.ile);
      const em = island?.emplacements.find((m) => m.id === def.ile);
      const [x, y] = def.parcelle;
      // Plusieurs maisons par zone (5 dans celle du départ) : le générateur les écarte.
      if (em === undefined || !(x >= 0 && y >= 0 && x < em.zones && y < em.zones)) p.add(`${where} : île inconnue ou zone hors de l’île`);
    }
    const [w, h] = def.bloc.taille;
    if (!(w >= 1 && h >= 1 && w <= side && h <= side)) p.add(`${where} : bloc.taille invalide`);
    if (!(def.case[0] >= 0 && def.case[1] >= 0 && def.case[0] < side && def.case[1] < side)) p.add(`${where} : case hors de la parcelle`);
    if (def.texte.length < 1 || def.texte.length > 3 || def.texte.includes('')) p.add(`${where} : texte : 1 à 3 lignes attendues`);
    if (e.pnj !== undefined) {
      const n = rec(e.pnj);
      def.pnj = { nom: text(n.nom), sprite: text(n.sprite), icone: text(n.icone) };
    }
    if (e.debloque !== undefined) {
      const d = rec(e.debloque);
      if (d.recherche !== undefined) p.add(`${where} : debloque.recherche remplacé par { machines, recettes, fonctions }`);
      def.debloque = { machines: list(d.machines).map(text), recettes: list(d.recettes).map(text), fonctions: list(d.fonctions).map(text) };
      for (const [kind, ids_, known] of [['machine', def.debloque.machines, unlockable.machines], ['recette', def.debloque.recettes, unlockable.recipes]] as const) {
        for (const id of ids_) {
          if (!known.has(id)) p.add(`${where} : debloque : ${kind} inconnue « ${id} »`);
          const other = givenBy.get(`${kind}:${id}`);
          if (other !== undefined) p.add(`${where} : debloque : ${kind} « ${id} » déjà donnée par « ${other} »`);
          givenBy.set(`${kind}:${id}`, def.id);
        }
      }
      for (const f of def.debloque.fonctions) if (!fonctions.has(f) && !revealable.has(f)) p.add(`${where} : debloque : fonction inconnue « ${f} »`);
    }
    if (e.action !== undefined) {
      const a = rec(e.action);
      def.action = { libelle: text(a.libelle), type: text(a.type) };
      if (a.projet !== undefined) def.action.projet = text(a.projet);
      if (def.action.libelle === '' || def.action.type === '') p.add(`${where} : action : libelle et type attendus`);
    }
    if (e.action2 !== undefined) {
      const a = rec(e.action2);
      def.action2 = { libelle: text(a.libelle), type: text(a.type) };
      if (def.action2.libelle === '' || def.action2.type === '') p.add(`${where} : action2 : libelle et type attendus`);
    }
    if (e.effet !== undefined) {
      if (e.effet !== 'revelerCote') p.add(`${where} : effet inconnu`);
      else def.effet = e.effet;
    }
    if (e.absent !== undefined) {
      const a = rec(e.absent);
      def.absent = { icone: text(a.icone), couleur: text(a.couleur) };
    }
    if (e.fumee === true) def.fumee = true;
    if (e.repare !== undefined) {
      const s = rec(e.repare);
      def.repare = { sprite: text(s.sprite), icone: text(s.icone), couleur: text(s.couleur) };
      if (def.repare.icone === '' || def.repare.couleur === '') p.add(`${where} : repare : icone et couleur attendus`);
    }
    return def;
  });
  for (const r of research) {
    if (r.requiertRepere && !out.some((d) => d.debloque?.fonctions.includes(r.id))) p.add(`${file} : aucun repère pour « ${r.id} » (requiertRepere)`);
  }
  return out;
}

export function validateTrouvailles(p: Sink, raw: unknown, refs: IslandRefs): TrouvailleDef[] | undefined {
  if (raw === undefined) return undefined;
  const file = 'trouvailles.json';
  if (!Array.isArray(raw)) p.add(`${file} : liste de trouvailles attendue`);
  const ids = new Set<string>();
  return list(raw).map((entry, i) => {
    const e = rec(entry);
    const where = `${file} : [${i}]`;
    const rarete = RARETES.find((r) => r === e.rarete);
    const def: TrouvailleDef = {
      id: text(e.id),
      nom: text(e.nom),
      ere: text(e.ere),
      rarete: rarete ?? 'commun',
      type: e.type === 'page' ? 'page' : 'objet',
      sources: list(e.sources).map(text),
      icone: text(e.icone),
      anecdote: text(e.anecdote),
    };
    if (e.region !== undefined) def.region = text(e.region);
    if (!/^[a-z0-9]+([-_][a-z0-9]+)*$/.test(def.id) || ids.has(def.id)) p.add(`${where} : id absent, mal formé ou en double`);
    ids.add(def.id);
    if (def.nom === '' || def.icone === '' || def.anecdote === '') p.add(`${where} : nom, icone et anecdote attendus`);
    if (!refs.eras.has(def.ere)) p.add(`${where} : ère inconnue « ${def.ere} »`);
    if (rarete === undefined) p.add(`${where} : rarete : ${RARETES.join(', ')}`);
    if (e.type !== 'objet' && e.type !== 'page') p.add(`${where} : type : objet ou page`);
    for (const s of def.sources) {
      const item = s.startsWith('extracteur:') ? s.slice(11) : null;
      if (item === null ? !['obstacle', 'ruine', 'epave'].includes(s) : !refs.items.has(item)) p.add(`${where} : source inconnue « ${s} »`);
    }
    return def;
  });
}

export function validateProjects(p: Sink, raw: unknown, refs: IslandRefs, pieces: ReadonlySet<string>, reperes: readonly RepereDef[]): ProjectDef[] | undefined {
  if (raw === undefined) return undefined;
  const file = 'projets.json';
  if (!Array.isArray(raw)) p.add(`${file} : liste de projets attendue`);
  const ids = new Set<string>();
  const out = list(raw).map((entry, i) => {
    const e = rec(entry);
    const where = `${file} : [${i}]`;
    const reward = rec(e.recompense);
    const def: ProjectDef = {
      id: text(e.id),
      titre: text(e.titre),
      lots: list(e.lots).map((raw) => {
        const lot = rec(raw);
        const out = { objet: text(lot.objet), qte: int(lot.qte) };
        if (!refs.items.has(out.objet) || !(out.qte >= 1)) p.add(`${where} : lots : objet connu et qte ≥ 1 attendus`);
        return out;
      }),
      recompense: {},
    };
    if (!ID_RE.test(def.id) || ids.has(def.id)) p.add(`${where} : id absent, mal formé ou en double`);
    ids.add(def.id);
    if (def.titre === '' || def.lots.length === 0 || new Set(def.lots.map((l) => l.objet)).size !== def.lots.length) p.add(`${where} : titre et lots (un par objet) attendus`);
    if (e.echeance !== undefined) {
      def.echeance = int(e.echeance);
      if (!(def.echeance >= 1)) p.add(`${where} : echeance : minutes entières ≥ 1 attendues`);
    }
    if (e.quete !== undefined) {
      const q = rec(e.quete);
      def.quete = { id: text(q.id), etape: int(q.etape) };
      if (def.quete.id === '' || !(def.quete.etape >= 0)) p.add(`${where} : quete : id et etape ≥ 0 attendus`);
    }
    if (reward.rive !== undefined) def.recompense.rive = int(reward.rive);
    if (reward.or !== undefined) def.recompense.or = int(reward.or);
    if (reward.pieces !== undefined) def.recompense.pieces = amounts(p, `${where} : recompense.pieces`, reward.pieces, pieces);
    return def;
  });
  for (const r of reperes) {
    if (r.action?.type === 'ouvrirProjet' && !ids.has(r.action.projet ?? '')) p.add(`reperes.json : « ${r.id} » : projet inconnu`);
  }
  return out;
}

/**
 * data/passages.json : un passage ouvert par un projet, ou verrouillé
 * (`bientot`) ; le pont garde son repère, les autres ont un bloc et une bulle.
 * `map` : régions et objets « passage » de la carte, vérifiés s'ils sont là.
 */
export function validatePassages(
  p: Sink,
  raw: unknown,
  projets: readonly ProjectDef[],
  reperes: readonly RepereDef[],
  map: Readonly<MapData> | undefined,
): PassageDef[] | undefined {
  if (raw === undefined) return undefined;
  const file = 'passages.json';
  if (!Array.isArray(raw)) p.add(`${file} : liste de passages attendue`);
  const ids = new Set<string>();
  // Archipel : les passages restent des données inactives (base des ponts, étape 3).
  if (map?.archipel) map = undefined;
  const regions = new Set(map?.regions.map((r) => r.id));
  const out = list(raw).map((entry, i) => {
    const e = rec(entry);
    const where = `${file} : [${i}]`;
    const def: PassageDef = { id: text(e.id), nom: text(e.nom), de: text(e.de), vers: text(e.vers) };
    if (!/^[a-z0-9]+([-_][a-z0-9]+)*$/.test(def.id) || ids.has(def.id)) p.add(`${where} : id absent, mal formé ou en double`);
    ids.add(def.id);
    if (def.nom === '') p.add(`${where} : nom attendu`);
    if (map !== undefined && (!regions.has(def.de) || !regions.has(def.vers))) p.add(`${where} : régions de et vers inconnues de la carte`);
    if (e.projet !== undefined) def.projet = text(e.projet);
    if (e.bientot !== undefined) def.bientot = text(e.bientot);
    if ((def.projet === undefined) === (def.bientot === undefined) || def.bientot === '') p.add(`${where} : projet ou bientot attendu (l'un des deux)`);
    if (def.projet !== undefined && !projets.some((x) => x.id === def.projet)) p.add(`${where} : projet inconnu « ${def.projet} »`);
    if (e.repere !== undefined) {
      def.repere = text(e.repere);
      const r = reperes.find((x) => x.id === def.repere);
      if (r === undefined || r.action?.projet !== def.projet) p.add(`${where} : repère inconnu ou sans ce projet « ${def.repere} »`);
      return def;
    }
    const bloc = rec(e.bloc);
    const size = list(bloc.taille);
    const texte = [...list(e.texte).map(text), ...(def.bientot !== undefined ? [def.bientot] : [])];
    const bulle: RepereDef = {
      id: `passage-${def.id}`,
      nom: def.nom,
      parcelle: [0, 0],
      case: [0, 0],
      bloc: { sprite: text(bloc.sprite), taille: [int(size[0]), int(size[1])], icone: text(bloc.icone), couleur: text(bloc.couleur) },
      mecanique: 'passage',
      texte,
    };
    if (def.projet !== undefined) bulle.action = { libelle: text(e.action), type: 'ouvrirProjet', projet: def.projet };
    if (bulle.bloc.icone === '' || bulle.bloc.couleur === '' || !(bulle.bloc.taille[0] >= 1 && bulle.bloc.taille[1] >= 1)) p.add(`${where} : bloc : icone, couleur et taille attendus`);
    if (texte.length < 1 || texte.length > 3 || texte.includes('')) p.add(`${where} : texte : 1 à 3 lignes attendues (avec « bientot »)`);
    if (bulle.action?.libelle === '') p.add(`${where} : action : libellé du bouton attendu`);
    def.bulle = bulle;
    return def;
  });
  for (const o of map?.objets ?? []) {
    if (o.type === 'passage' && !ids.has(String(o.props.id))) p.add(`carte : « ${o.nom} » : passage inconnu « ${String(o.props.id)} »`);
  }
  if (map !== undefined) {
    for (const id of ids) if (!map.objets.some((o) => o.type === 'passage' && o.props.id === id)) p.add(`${file} : « ${id} » absent de la carte`);
  }
  return out;
}

export function validateConvoys(p: Sink, raw: unknown, refs: IslandRefs, pieces: ReadonlySet<string>): ConvoyDef[] | undefined {
  if (raw === undefined) return undefined;
  const file = 'convois.json';
  if (!Array.isArray(raw)) p.add(`${file} : liste de convois attendue`);
  const seen = new Set<string>();
  return list(raw).map((entry, i) => {
    const e = rec(entry);
    const where = `${file} : [${i}]`;
    const reward = (v: unknown): ConvoyDef['recompenseFinale'] => {
      const r = rec(v);
      return {
        ...(r.or === undefined ? {} : { or: int(r.or) }),
        ...(r.pieces === undefined ? {} : { pieces: amounts(p, `${where} : pieces`, r.pieces, pieces) }),
      };
    };
    const def: ConvoyDef = {
      ere: text(e.ere),
      transport: text(e.transport),
      dureeMinutes: int(e.dureeMinutes),
      delaiMinutes: int(e.delaiMinutes),
      caisses: list(e.caisses).map((raw) => {
        const c = rec(raw);
        const out = { objet: text(c.objet), qte: int(c.qte) };
        if (!refs.items.has(out.objet) || !(out.qte >= 1)) p.add(`${where} : caisses : objet connu et qte ≥ 1 attendus`);
        return out;
      }),
      recompenseParCaisse: reward(e.recompenseParCaisse),
      recompenseFinale: reward(e.recompenseFinale),
    };
    if (!refs.eras.has(def.ere) || seen.has(def.ere)) p.add(`${where} : ère inconnue ou en double`);
    seen.add(def.ere);
    if (def.transport === '' || !(def.dureeMinutes >= 1) || !(def.delaiMinutes >= 0)) p.add(`${where} : transport, dureeMinutes et delaiMinutes attendus`);
    if (def.caisses.length < 6 || def.caisses.length > 9) p.add(`${where} : 6 à 9 caisses attendues`);
    return def;
  });
}

export function validateMerchant(p: Sink, raw: unknown, refs: IslandRefs, pieces: ReadonlySet<string>, machines: ReadonlySet<string>): MerchantDef | undefined {
  if (raw === undefined) return undefined;
  const file = 'marchand.json';
  const e = rec(raw);
  const ids = new Set<string>();
  const offres = list(e.offres).map((entry, i): MerchantOffer => {
    const o = rec(entry);
    const where = `${file} : offres[${i}]`;
    const base = { id: text(o.id), prix: int(o.prix) };
    if (!ID_RE.test(base.id) || ids.has(base.id) || !(base.prix >= 0)) p.add(`${where} : id unique et prix attendus`);
    ids.add(base.id);
    if (o.type === 'plan') {
      if (!refs.research.has(text(o.recherche)) || !(int(o.reduction) >= 1 && int(o.reduction) < 100)) p.add(`${where} : recherche et reduction attendues`);
      return { ...base, type: 'plan', recherche: text(o.recherche), reduction: int(o.reduction) };
    }
    if (o.type === 'rabais') {
      if (!machines.has(text(o.machine)) || !(int(o.pct) >= 1 && int(o.pct) < 100)) p.add(`${where} : machine et pct attendus`);
      return { ...base, type: 'rabais', machine: text(o.machine), pct: int(o.pct) };
    }
    if (o.type === 'ressource') {
      if (!refs.items.has(text(o.objet)) || !(int(o.qte) >= 1)) p.add(`${where} : objet et qte attendus`);
      return { ...base, type: 'ressource', objet: text(o.objet), qte: int(o.qte) };
    }
    if (o.type === 'indice') return { ...base, type: 'indice' };
    if (o.type === 'boite') return { ...base, type: 'boite', palier: text(o.palier) };
    if (o.type !== 'trouvaille') p.add(`${where} : type inconnu`);
    return { ...base, type: 'trouvaille' };
  });
  const buy = (key: string) => {
    const r = rec(rec(e.rachat)[key]);
    if (!(int(r.or) >= 0)) p.add(`${file} : rachat.${key}.or attendu`);
    return { or: int(r.or), ...(r.pieces === undefined ? {} : { pieces: amounts(p, `${file} : rachat.${key}`, r.pieces, pieces) }) };
  };
  const out: MerchantDef = {
    dureePresenceMinutes: int(e.dureePresenceMinutes),
    dureeAbsenceMinutes: int(e.dureeAbsenceMinutes),
    offresParPassage: int(e.offresParPassage),
    rachat: { commun: buy('commun'), rare: buy('rare'), legendaire: buy('legendaire') },
    offres,
  };
  if (!(out.dureePresenceMinutes >= 1 && out.dureeAbsenceMinutes >= 0 && out.offresParPassage >= 1)) p.add(`${file} : durées et offresParPassage attendus`);
  return out;
}

export function validateTrouvailleBalance(p: Sink, raw: unknown, eras: ReadonlySet<string>, pieces: ReadonlySet<string>): TrouvailleBalance | undefined {
  if (raw === undefined) return undefined;
  const e = rec(raw);
  const rates = rec(e.raretes);
  const chance = (v: unknown): number => (typeof v === 'number' && v >= 0 && v <= 1 ? v : NaN);
  const rarity = (key: string) => {
    const r = rec(rates[key]);
    const out = { nom: text(r.nom), couleur: text(r.couleur), poids: int(r.poids), don: amounts(p, `balance/trouvailles.json : raretes.${key}.don`, r.don, pieces) };
    if (out.nom === '' || out.couleur === '' || !(out.poids >= 1)) p.add(`balance/trouvailles.json : raretes.${key} : nom, couleur et poids ≥ 1 attendus`);
    return out;
  };
  const whole = (key: string, min: number): number => {
    const n = int(e[key]);
    if (!(n >= min)) p.add(`balance/trouvailles.json : ${key} : entier ≥ ${min} attendu`);
    return n;
  };
  const bonus: Record<string, ShowcaseBonus> = {};
  for (const [era, raw] of Object.entries(rec(e.bonusVitrine))) {
    const b = rec(raw);
    const famille = b.famille === 'extractor' || b.famille === 'crafter' ? b.famille : undefined;
    if (!eras.has(era) || famille === undefined || !(int(b.pct) >= 1) || text(b.libelle) === '') p.add(`balance/trouvailles.json : bonusVitrine.${era} : ère, famille, pct et libelle attendus`);
    else bonus[era] = { famille, pct: int(b.pct), libelle: text(b.libelle) };
  }
  const out: TrouvailleBalance = {
    orParTrouvaille: whole('orParTrouvaille', 0),
    plafondVisiteurs: whole('plafondVisiteurs', 0),
    seuilCollecte: whole('seuilCollecte', 1),
    bonusVitrine: bonus,
    tauxObstacle: chance(e.tauxObstacle),
    tauxExtracteur: chance(e.tauxExtracteur),
    raretes: { commun: rarity('commun'), rare: rarity('rare'), legendaire: rarity('legendaire') },
  };
  if (Number.isNaN(out.tauxObstacle) || Number.isNaN(out.tauxExtracteur)) p.add('balance/trouvailles.json : taux entre 0 et 1 attendus');
  return out;
}

/** Vérifie `donnees` des types de parcelle qui en ont. */
function specialData(p: Sink, where: string, s: SpecialParcelDef, side: number, refs: IslandRefs, pieces: ReadonlySet<string>): void {
  const d = s.donnees;
  if (s.type === 'ilot') {
    amounts(p, `${where} : pieces`, d.pieces, pieces);
    if (!refs.research.has(text(d.recherche))) p.add(`${where} : recherche inconnue`);
    if (text(d.nom) === '' || text(d.trouvaille) === '' || !Array.isArray(d.reveleePar)) p.add(`${where} : nom, trouvaille et reveleePar attendus`);
    return;
  }
  if (s.type === 'mine') {
    const inside = (v: unknown): boolean => int(v) >= 0 && int(v) < side;
    for (const key of ['entree', 'sortie']) if (!inside(rec(d[key]).x) || !inside(rec(d[key]).y)) p.add(`${where} : ${key} hors de la parcelle`);
    const h = rec(d.colline);
    if (!inside(h.x) || !inside(h.y) || !(int(h.largeur) >= 1) || !(int(h.hauteur) >= 1)) p.add(`${where} : colline invalide`);
  }
  if (s.type === 'geyser' && !list(d.geysers).every((g) => int(rec(g).x) >= 0 && int(rec(g).x) < side && int(rec(g).y) >= 0 && int(rec(g).y) < side)) p.add(`${where} : geysers hors de la parcelle`);
  if (s.type === 'tourbiere' && !(int(d.stock) >= 1)) p.add(`${where} : stock : entier ≥ 1 attendu`);
  if (s.type === 'gisement' || s.type === 'mine' || s.type === 'grotte' || s.type === 'tourbiere') {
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

/** Coût de défrichage d'une île (data/balance/ile.json). */
function clearingCost(p: Sink, where: string, raw: unknown, refs: IslandRefs, pieces: ReadonlySet<string>): ClearingCost {
  const cost = rec(raw);
  const out: ClearingCost = {
    objets: amounts(p, `${where} : objets`, cost.objets, refs.items),
    pieces: amounts(p, `${where} : pieces`, cost.pieces, pieces),
    outil: text(cost.outil),
  };
  if (!refs.items.has(out.outil)) p.add(`${where} : outil absent ou inconnu`);
  if (cost.consomme !== undefined) {
    if (typeof cost.consomme !== 'boolean') p.add(`${where} : consomme : booléen attendu`);
    else out.consomme = cost.consomme;
  }
  return out;
}

const EMPLACEMENT_RE = /^[A-Za-z0-9]+$/;
const pair = (v: unknown): [number, number] => [int(list(v)[0]), int(list(v)[1])];

function ile(p: Sink, where: string, raw: unknown, refs: IslandRefs, costs: Rec, pieces: ReadonlySet<string>): IleDef {
  const e = rec(raw);
  const out: IleDef = {
    emplacement: text(e.emplacement),
    ere: text(e.ere),
    region: text(e.region),
    nom: text(e.nom),
    sol: text(e.sol),
    nombreObstacles: range(p, `${where} : nombreObstacles`, e.nombreObstacles, 0),
    obstacles: weighted(p, `${where} : obstacles`, e.obstacles, 'type', (id) => ID_RE.test(id)).map(({ id, poids }) => ({ type: id, poids })),
    gisements: list(e.gisements).map((g, k) => {
      const d = rec(g);
      const entry: IleDef['gisements'][number] = { ressource: text(d.ressource), poids: int(d.poids), cases: int(d.cases) };
      if (!refs.resources.has(entry.ressource)) p.add(`${where} : gisements[${k}] : ressource inconnue « ${entry.ressource} »`);
      if (!(entry.poids >= 1) || !(entry.cases >= 1)) p.add(`${where} : gisements[${k}] : poids et cases entiers ≥ 1 attendus`);
      if (d.recherche !== undefined) {
        entry.recherche = text(d.recherche);
        if (!refs.research.has(entry.recherche)) p.add(`${where} : gisements[${k}] : recherche inconnue`);
      }
      return entry;
    }),
    coutDefrichage: clearingCost(p, `balance/ile.json : coutDefrichage.${text(e.emplacement)}`, costs[text(e.emplacement)], refs, pieces),
  };
  if (!refs.eras.has(out.ere)) p.add(`${where} : ère inconnue « ${out.ere} »`);
  if (out.region === '' || out.nom === '' || out.sol === '') p.add(`${where} : region, nom et sol attendus`);
  if (e.depart !== undefined) {
    const d = rec(e.depart);
    out.depart = { zone: pair(d.zone), case: pair(d.case), gisements: list(d.gisements).map(text) };
    for (const id of out.depart.gisements) if (!refs.resources.has(id)) p.add(`${where} : depart : ressource inconnue « ${id} »`);
  }
  if (e.teinte !== undefined) {
    const t = rec(e.teinte);
    const alpha = typeof t.alpha === 'number' && t.alpha >= 0 && t.alpha <= 1 ? t.alpha : NaN;
    if (!/^#[0-9a-f]{6}$/i.test(text(t.couleur)) || Number.isNaN(alpha)) p.add(`${where} : teinte : couleur et alpha attendus`);
    else out.teinte = { couleur: text(t.couleur), alpha };
  }
  if (e.amasSupplementairesPct !== undefined) {
    out.amasSupplementairesPct = int(e.amasSupplementairesPct);
    if (!(out.amasSupplementairesPct >= 0 && out.amasSupplementairesPct <= 100)) p.add(`${where} : amasSupplementairesPct : entier de 0 à 100 attendu`);
  }
  if (e.ilot !== undefined) {
    const i = rec(e.ilot);
    out.ilot = { emplacement: text(i.emplacement), quete: text(i.quete) };
    if (out.ilot.emplacement === '' || out.ilot.quete === '') p.add(`${where} : ilot : emplacement et quete attendus`);
  }
  return out;
}

export function validateIsland(p: Sink, raw: unknown, refs: IslandRefs, pieces: readonly PieceDef[], wrecks: readonly WreckDef[] = [], balance: unknown = undefined): IslandDef | undefined {
  if (raw === undefined) return undefined;
  const file = 'ile.json';
  const e = rec(raw);
  const grid = rec(e.grille);
  const coast = rec(e.cote);
  const names = rec(e.terrains);
  const out: IslandDef = {
    graine: int(e.graine),
    tailleParcelle: int(e.tailleParcelle),
    grille: { largeur: int(grid.largeur), hauteur: int(grid.hauteur) },
    cote: { retraitMax: int(coast.retraitMax), protectionPont: int(coast.protectionPont) },
    degagement: int(e.degagement),
    debitRichePct: int(e.debitRichePct),
    terrains: { large: text(names.large), hautFond: text(names.hautFond), plage: text(names.plage), riviere: text(names.riviere), inconnu: text(names.inconnu) },
    terrainGisements: {},
    icones: {},
    noms: {},
    obstacles: {},
    emplacements: [],
    ponts: [],
    iles: [],
    speciales: [],
  };
  if (Number.isNaN(out.graine)) p.add(`${file} : graine entière attendue`);
  if (!(out.debitRichePct >= 100)) p.add(`${file} : debitRichePct : entier ≥ 100 attendu`);
  if (!(out.tailleParcelle >= 1)) p.add(`${file} : tailleParcelle : entier ≥ 1 attendu`);
  if (!(out.grille.largeur >= 1 && out.grille.hauteur >= 1)) p.add(`${file} : grille : largeur et hauteur entières ≥ 1 attendues`);
  if (!(out.cote.retraitMax >= 0 && out.cote.protectionPont >= 0)) p.add(`${file} : cote : retraitMax et protectionPont entiers ≥ 0 attendus`);
  if (!(out.degagement >= 0)) p.add(`${file} : degagement : entier ≥ 0 attendu`);
  if (Object.values(out.terrains).includes('')) p.add(`${file} : terrains : large, hautFond, plage, riviere et inconnu attendus`);
  for (const [key, name] of Object.entries(rec(e.terrainGisements))) {
    if (!refs.resources.has(key) || typeof name !== 'string' || name === '') p.add(`${file} : terrainGisements : « ${key} » invalide`);
    else out.terrainGisements[key] = name;
  }
  if (!Array.isArray(e.emplacements) || !Array.isArray(e.iles) || !Array.isArray(e.speciales)) p.add(`${file} : listes emplacements, iles et speciales attendues`);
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

  for (const w of wrecks) {
    if (w.taille[0] > out.tailleParcelle || w.taille[1] > out.tailleParcelle) p.add(`${file} : épave « ${w.id} » plus grande qu'une zone`);
  }
  if (e.porteeReperage !== undefined) {
    const r = rec(e.porteeReperage);
    out.porteeReperage = { base: int(r.base), recherche: text(r.recherche), portee: int(r.portee) };
    if (!refs.research.has(out.porteeReperage.recherche) || !(out.porteeReperage.base >= 1) || !(out.porteeReperage.portee >= out.porteeReperage.base)) p.add(`${file} : porteeReperage : base, recherche et portee attendues`);
  }

  const pieceIds = new Set(pieces.map((x) => x.id));
  for (const [key, def] of Object.entries(rec(e.obstacles))) {
    if (!ID_RE.test(key)) p.add(`${file} : obstacles : clé mal formée « ${key} »`);
    else out.obstacles[key] = obstacle(p, `${file} : obstacles.${key}`, def, refs, pieceIds);
  }

  const ids = new Set<string>();
  out.emplacements = list(e.emplacements).map((entry, i) => {
    const d = rec(entry);
    const where = `${file} : emplacements[${i}]`;
    const em: EmplacementDef = { id: text(d.id), coin: pair(d.coin), zones: int(d.zones), rayon: int(d.rayon) };
    if (!EMPLACEMENT_RE.test(em.id) || ids.has(em.id)) p.add(`${where} : id absent, mal formé ou en double`);
    ids.add(em.id);
    if (!(em.zones >= 1 && em.rayon >= 1)) p.add(`${where} : zones et rayon entiers ≥ 1 attendus`);
    if (!(em.coin[0] >= 0 && em.coin[1] >= 0 && em.coin[0] + em.zones <= out.grille.largeur && em.coin[1] + em.zones <= out.grille.hauteur)) p.add(`${where} : bloc hors de la grille`);
    return em;
  });
  out.ponts = list(e.ponts).map((entry, i) => {
    const d = rec(entry);
    const b: BridgeDef = { de: text(d.de), vers: text(d.vers), x: pair(d.x), y: pair(d.y) };
    if (d.projet !== undefined) b.projet = text(d.projet);
    if (d.projetSeul === true) b.projetSeul = true;
    if (!ids.has(b.de) || !ids.has(b.vers)) p.add(`${file} : ponts[${i}] : emplacements inconnus`);
    if (!(b.x[0] <= b.x[1] && b.y[0] <= b.y[1])) p.add(`${file} : ponts[${i}] : bornes x et y attendues`);
    return b;
  });
  const costs = rec(rec(balance).coutDefrichage);
  const done = new Set<string>();
  out.iles = list(e.iles).map((entry, i) => {
    const where = `${file} : iles[${i}]`;
    const r = ile(p, where, entry, refs, costs, pieceIds);
    if (!ids.has(r.emplacement) || done.has(r.emplacement)) p.add(`${where} : emplacement inconnu ou en double « ${r.emplacement} »`);
    done.add(r.emplacement);
    for (const o of r.obstacles) if (out.obstacles[o.type] === undefined) p.add(`${where} : obstacle non décrit « ${o.type} »`);
    return r;
  });
  if (out.iles.filter((x) => x.depart !== undefined).length !== 1) p.add(`${file} : il faut exactement une île avec « depart »`);

  const cells = new Set<string>();
  out.speciales = list(e.speciales).map((entry, i) => {
    const s = rec(entry);
    const where = `${file} : speciales[${i}]`;
    const x = int(s.x);
    const y = int(s.y);
    const type = text(s.type) as SpecialParcelType;
    const em = out.emplacements.find((m) => m.id === text(s.ile));
    const inside = em !== undefined && (type === 'ilot'
      ? em.coin[0] + x >= 0 && em.coin[1] + y >= 0 && em.coin[0] + x < out.grille.largeur && em.coin[1] + y < out.grille.hauteur
      : x >= 0 && y >= 0 && x < em.zones && y < em.zones);
    if (!inside || cells.has(`${text(s.ile)}:${x},${y}`)) p.add(`${where} : île inconnue, zone hors de l'île ou en double`);
    cells.add(`${text(s.ile)}:${x},${y}`);
    if (!SPECIAL_PARCEL_TYPES.includes(type)) p.add(`${where} : type inconnu « ${type} »`);
    if (typeof s.indice !== 'string') p.add(`${where} : indice attendu`);
    const special: SpecialParcelDef = { ile: text(s.ile), x, y, type, donnees: structuredClone(rec(s.donnees)), indice: text(s.indice) };
    specialData(p, where, special, out.tailleParcelle, refs, pieceIds);
    if (type === 'epave' && !wrecks.some((w) => w.id === special.donnees.epave)) p.add(`${where} : épave inconnue`);
    return special;
  });
  if (out.speciales.filter((s) => s.type === 'depart').length !== 1) p.add(`${file} : il faut exactement une parcelle « depart »`);
  return out;
}
