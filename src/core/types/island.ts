/** Contrat partagé — île et pièces rares (data/pieces.json, data/ile.json ; voir ile.md). */
import type { EraId, ItemId, MachineId, RecipeId, ResearchId, ResourceId } from './base';
import type { GameData } from './data';
import type { WorldState } from './world';
import { houseLocked } from './machines';

export type PieceId = string;

/** data/pieces.json : une pièce rare par ère. */
export interface PieceDef {
  id: PieceId;
  /** Nom affiché (français). */
  nom: string;
  ere: EraId;
  /** Symbole affiché (emoji). */
  icone: string;
}

/** Coût pour défricher une zone d'une île (data/balance/ile.json). */
export interface ClearingCost {
  objets: Record<ItemId, number>;
  pieces: Record<PieceId, number>;
  /** Objet outil requis en stock. */
  outil: ItemId;
  /** Vrai : un outil est consommé au défrichage (absent : il reste en stock). */
  consomme?: boolean;
}

/** Quantité d'un objet dans tous les entrepôts : le stock que dépense le défrichage. */
export function storedCount(world: Readonly<WorldState>, data: Readonly<GameData>, item: ItemId): number {
  let total = world.reserve?.[item] ?? 0;
  for (const m of world.machines) {
    if (data.machines.find((d) => d.id === m.machine)?.kind !== 'storage') continue;
    for (const s of m.buffer) if (s.item === item) total += s.count;
  }
  return total;
}

/** `donnees` d'une parcelle « gisement ». */
export interface DepositParcelData {
  ressource: ResourceId;
  /** Débit des extracteurs majoré (`IslandDef.debitRichePct`). */
  riche?: boolean;
  /** Recherche à acquérir pour l'extraire. */
  recherche?: ResearchId;
  /** Côté de l'amas, en cases, centré dans la parcelle. */
  cote: number;
  /** Coin de l'amas dans la parcelle (absent : centré). */
  x?: number;
  y?: number;
  /** Gisement fini : unités par case (absent : inépuisable). */
  stock?: number;
}

/** `donnees` d'une parcelle « mine » : colline et souterrain déjà construit (cases relatives). */
export interface MineParcelData extends DepositParcelData {
  colline: { x: number; y: number; largeur: number; hauteur: number };
  entree: { x: number; y: number };
  sortie: { x: number; y: number };
}

/** `donnees` de la parcelle de mer « ilot » : explorée d'un coup, jamais constructible. */
export interface IsletParcelData {
  nom: string;
  recherche: ResearchId;
  /** Repères dont la visite montre sa silhouette. */
  reveleePar: string[];
  pieces: Record<PieceId, number>;
  trouvaille: string;
}

/** `donnees` d'une parcelle « ruine ». */
export interface RuinParcelData {
  pieces: Record<PieceId, number>;
  /** Réduit de `reduction` % le coût de la recherche. */
  fragmentPlan: { recherche: ResearchId; reduction: number };
}

/** Quantité d'un coût de recherche après le fragment de plan trouvé (arrondie au-dessus). */
export function discountedCount(world: Readonly<WorldState>, research: ResearchId, count: number): number {
  const pct = world.fragments?.[research] ?? 0;
  return Math.ceil((count * (100 - pct)) / 100);
}

/** data/ile.json : un type d'obstacle, à retirer d'un tap. */
export interface ObstacleDef {
  /** Objet outil requis en stock (il y reste). */
  outil: ItemId;
  /** Coût facultatif, pris dans les entrepôts et l'inventaire. */
  cout?: { objets: Record<ItemId, number>; pieces: Record<PieceId, number> };
  /** Nom de l'image (data/sprites.json). */
  image: string;
  /** Pièces données (celle de l'ère de l'île), bornes comprises. */
  pieces: { min: number; max: number };
}

/** Obstacle posé sur une case d'une parcelle (coordonnées relatives à son coin). */
export interface ParcelObstacle {
  x: number;
  y: number;
  type: string;
}

export const SPECIAL_PARCEL_TYPES = ['depart', 'ruine', 'gisement', 'pnj', 'riviere', 'pasDeTir', 'epave', 'ilot', 'mine', 'grotte', 'tourbiere', 'geyser'] as const;
export type SpecialParcelType = (typeof SPECIAL_PARCEL_TYPES)[number];

/**
 * Zone écrite à la main : île (emplacement) et zone (colonne, ligne) dans son
 * bloc. Un îlot au large peut sortir du bloc (il reste dans la grille).
 */
export interface SpecialParcelDef {
  ile: string;
  x: number;
  y: number;
  type: SpecialParcelType;
  /** Contenu propre au type, précisé par les étapes qui l'exploitent. */
  donnees: Record<string, unknown>;
  /** Texte montré quand la parcelle est repérée. */
  indice: string;
}

/** data/epaves.json : grosse épave sur plusieurs cases, démontée d'un tap. */
export interface WreckDef {
  id: string;
  nom: string;
  ere: EraId;
  icone: string;
  /** Largeur et hauteur, en cases. */
  taille: [number, number];
  /** Objets outils : un seul en stock suffit (il y reste). */
  outil: ItemId[];
  /** Texte de la fiche de parcelle. */
  indice: string;
  butin: {
    /** Jamais d'objet produisible : pièces rares et objets spéciaux seulement. */
    pieces: Record<PieceId, number>;
    /** Donne un objet spécial de source « epave », de son ère ou d’avant. */
    trouvaille?: boolean;
    fragmentPlan?: { recherche: ResearchId; reduction: number };
  };
}

/** Épave posée dans une parcelle (coin haut-gauche relatif à la parcelle). */
export interface ParcelWreck {
  id: string;
  x: number;
  y: number;
}

/** Épave encore là : sa définition et la case (grille) de son coin haut-gauche. */
export interface PlacedWreck {
  def: WreckDef;
  x: number;
  y: number;
}

/** data/reperes.json : bâtiment ou PNJ qui présente une mécanique. */
export interface RepereDef {
  id: string;
  nom: string;
  /** Île (emplacement) qui le porte ; absent : pas posé sur l'archipel (donnée inactive). */
  ile?: string;
  /** Zone [colonne, ligne] dans le bloc de l'île. */
  parcelle: [number, number];
  /** Case préférée du coin haut-gauche du bloc dans la parcelle. */
  case: [number, number];
  /** Bâtiment : image (à défaut, volume de couleur et emoji) et taille en cases. */
  bloc: {
    sprite: string;
    taille: [number, number];
    icone: string;
    couleur: string;
    /** Aspect selon l'ère atteinte (1re, 2e…) ; la dernière entrée vaut pour la suite. */
    stades?: Array<{ sprite: string; icone: string; couleur: string }>;
  };
  pnj?: { nom: string; sprite: string; icone: string };
  mecanique: string;
  /** Trois lignes au plus. */
  texte: string[];
  /**
   * Ce que la première visite débloque aussitôt (archipel, étape 2) : machines,
   * recettes de base et fonctions (REPERE_FONCTIONS, ou l'id d'une recherche
   * `requiertRepere` du labo, rendue visible).
   */
  debloque?: RepereUnlocks;
  /** Bouton de la bulle à la place de « Compris ». `projet` : pour « ouvrirProjet ». */
  action?: { libelle: string; type: string; projet?: string };
  /** Second bouton de la bulle, sous le premier (ex. le port de pêche du mini port). */
  action2?: { libelle: string; type: string };
  /** Effet de la première visite. */
  effet?: 'revelerCote';
  /** Aspect quand le marchand est parti (tente vide). */
  absent?: { icone: string; couleur: string };
  /** Une fumée signale la parcelle tant que le repère n'est pas visité. */
  fumee?: boolean;
  /** Pont : aspect une fois son projet terminé ; ses cases deviennent alors constructibles. */
  repare?: { sprite: string; icone: string; couleur: string };
}

/** data/marchand.json : une offre possible. */
export type MerchantOffer = { id: string; prix: number } & (
  | { type: 'plan'; recherche: ResearchId; reduction: number }
  | { type: 'rabais'; machine: string; pct: number }
  | { type: 'ressource'; objet: ItemId; qte: number }
  | { type: 'trouvaille' }
  | { type: 'indice' }
  | { type: 'boite'; palier: string }
);

export interface MerchantDef {
  dureePresenceMinutes: number;
  dureeAbsenceMinutes: number;
  offresParPassage: number;
  /** Prix payé pour un doublon, par rareté. */
  rachat: Record<Rarete, { or: number; pieces?: Record<PieceId, number> }>;
  offres: MerchantOffer[];
}

/** Marchand itinérant (`WorldState.marchand`) ; heures en ms (horloge réelle). */
export interface MerchantState {
  /** Début du premier passage. */
  origine: number;
  passage: number;
  present: boolean;
  offres: string[];
  prises: string[];
}

/** Case à stock fini sous (x, y) : ce qui reste, sinon null. */
export function finiteStockAt(world: Readonly<WorldState>, data: Readonly<GameData>, x: number, y: number): { left: number; total: number } | null {
  const def = data.island;
  const island = world.island;
  if (def === undefined || island === undefined) return null;
  const t = def.tailleParcelle;
  // Carte Tiled : les tourbières sont posées par la carte, plusieurs possibles.
  if (data.map !== undefined) {
    const list = data.map.speciales;
    for (let k = 0; k < list.length; k += 1) {
      const s = list[k]!;
      if (s.type !== 'tourbiere') continue;
      const d = s.donnees as unknown as DepositParcelData;
      const from = Math.floor((t - d.cote) / 2);
      const lx = x - island.x - s.x - from;
      const ly = y - island.y - s.y - from;
      if (d.stock === undefined || lx < 0 || ly < 0 || lx >= d.cote || ly >= d.cote) continue;
      return { left: Math.max(0, d.stock - (world.extrait?.[y * world.grid.width + x] ?? 0)), total: d.stock };
    }
    return null;
  }
  const px = Math.floor((x - island.x) / t);
  const py = Math.floor((y - island.y) / t);
  for (let k = 0; k < def.speciales.length; k += 1) {
    const s = def.speciales[k]!;
    if (s.x !== px || s.y !== py || s.type !== 'tourbiere') continue;
    const d = s.donnees as unknown as DepositParcelData;
    const from = Math.floor((t - d.cote) / 2);
    const lx = x - island.x - px * t - from;
    const ly = y - island.y - py * t - from;
    if (d.stock === undefined || lx < 0 || ly < 0 || lx >= d.cote || ly >= d.cote) return null;
    return { left: Math.max(0, d.stock - (world.extrait?.[y * world.grid.width + x] ?? 0)), total: d.stock };
  }
  return null;
}

/** data/convois.json : le convoi d'une ère. */
export interface ConvoyDef {
  ere: EraId;
  transport: string;
  /** Temps réel pour remplir les caisses, hors ligne compris. */
  dureeMinutes: number;
  /** Temps réel entre un départ et l'arrivée suivante. */
  delaiMinutes: number;
  caisses: Array<{ objet: ItemId; qte: number }>;
  recompenseParCaisse: ProjectDef['recompense'];
  recompenseFinale: ProjectDef['recompense'];
}

/** Convoi du monde (`WorldState.convoi`) ; les heures sont en ms (horloge réelle). */
export interface ConvoyState {
  ere: EraId;
  echeance: number;
  /** Rangs des caisses remplies. */
  remplies: number[];
  /** Présent : le bateau est parti, le prochain convoi arrive à cette heure. */
  retour?: number;
}

/** data/projets.json : projet de livraison. */
export interface ProjectDef {
  id: string;
  titre: string;
  lots: Array<{ objet: ItemId; qte: number }>;
  /** Minutes (pas encore appliquée : voir l'étape des convois). */
  echeance?: number;
  /** Livraison refusée tant que cette quête n'a pas atteint cette étape. */
  quete?: { id: string; etape: number };
  recompense: {
    /** Rive ouverte : ses parcelles peuvent être repérées. */
    rive?: number;
    or?: number;
    pieces?: Record<PieceId, number>;
  };
}

/**
 * data/passages.json : obstacle de la carte entre deux régions. Son projet
 * terminé, la région `vers` devient repérable puis défrichable.
 */
export interface PassageDef {
  id: string;
  nom: string;
  /** Régions de la carte (data/carte.json, regions.json). */
  de: string;
  vers: string;
  /** Projet de livraison (data/projets.json) qui l'ouvre ; absent : verrouillé. */
  projet?: string;
  /** Message des passages verrouillés (« Bientôt »). */
  bientot?: string;
  /** Repère qui le porte déjà (le pont) ; sinon `bulle`. */
  repere?: string;
  /** Bloc et bulle de l'obstacle, au format d'un repère (id `passage-<id>`). */
  bulle?: RepereDef;
}

/** Livraisons faites à un projet (`WorldState.projets`). */
export interface ProjectState {
  livre: Record<ItemId, number>;
  termine?: 1;
}

/** Repère posé (coin haut-gauche relatif à la parcelle, position préférée). */
/** Tous les repères d'une zone, le premier d'abord. */
export function parcelReperes(p: Readonly<{ repere?: ParcelRepere; autresReperes?: ParcelRepere[] }>): ParcelRepere[] {
  return p.repere === undefined ? [] : [p.repere, ...(p.autresReperes ?? [])];
}

export interface ParcelRepere {
  id: string;
  x: number;
  y: number;
}

/** Repère d'une parcelle défrichée : sa définition et sa case (grille). */
export interface PlacedRepere {
  def: RepereDef;
  x: number;
  y: number;
}

/** Vrai si l'outil est en stock (ou donné par le mode admin). */
export function hasTool(world: Readonly<WorldState>, data: Readonly<GameData>, outil: ItemId): boolean {
  return world.admin?.tools === true || storedCount(world, data, outil) > 0;
}

export interface RepereUnlocks {
  machines: MachineId[];
  recettes: RecipeId[];
  fonctions: string[];
}

/**
 * Fonctions qu'une maison peut donner. Vérifiées par la simulation : `cables`
 * (pose de câbles) et `convois` (horloge des convois) ; les autres décrivent
 * la fiche de la maison.
 */
export const REPERE_FONCTIONS = ['collection', 'marche', 'commandes', 'nouvelles', 'plans', 'convois', 'cables', 'marchand', 'recherche'] as const;

/** Vrai si la fonction est acquise (aucune maison ne la donne, ou l'une est visitée). */
export function hasFunction(world: Readonly<WorldState>, data: Readonly<GameData>, fonction: string): boolean {
  return !houseLocked(world, data, 'fonctions', fonction);
}

/** Vrai tant que la recherche attend la visite de son repère : cachée de l'arbre. */
export function isResearchHidden(world: Readonly<WorldState>, data: Readonly<GameData>, id: ResearchId): boolean {
  if (world.island === undefined || !data.research.find((r) => r.id === id)?.requiertRepere) return false;
  // Déjà utilisée (ancienne partie) : jamais recachée.
  if (world.quetes?.plans.includes(id) === true) return false;
  if (world.research.done.includes(id) || world.research.active === id || world.research.progress[id] !== undefined) return false;
  const places = data.reperes?.filter((r) => r.debloque?.fonctions.includes(id)) ?? [];
  return places.length > 0 && !places.some((r) => world.reperes?.[r.id]);
}

/** Ère atteinte (0 = la première) : la plus avancée des machines débloquées (recherche ou maison visitée). */
export function reachedEra(world: Readonly<WorldState>, data: Readonly<GameData>): number {
  let best = 0;
  const raise = (machine: MachineId): void => {
    const era = data.machines.find((m) => m.id === machine)?.era;
    best = Math.max(best, data.eras.findIndex((e) => e.id === era));
  };
  for (const id of world.research.done) for (const machine of data.research.find((r) => r.id === id)?.unlocks ?? []) raise(machine);
  for (const r of data.reperes ?? []) if (world.reperes?.[r.id]) for (const machine of r.debloque?.machines ?? []) raise(machine);
  return best;
}

export const RARETES = ['commun', 'rare', 'legendaire'] as const;
export type Rarete = (typeof RARETES)[number];

/** data/trouvailles.json : objet de collection ou page du journal. */
export interface TrouvailleDef {
  id: string;
  nom: string;
  ere: EraId;
  rarete: Rarete;
  type: 'objet' | 'page';
  /** « obstacle », « ruine », « epave » ou « extracteur:<objet extrait> ». */
  sources: string[];
  icone: string;
  anecdote: string;
  /** Carte Tiled : région où on la trouve de préférence (id de région). */
  region?: string;
}

/** data/balance/trouvailles.json. */
export interface TrouvailleBalance {
  /** Chances (0..1) par obstacle retiré et par cycle d'extracteur. */
  tauxObstacle: number;
  tauxExtracteur: number;
  raretes: Record<Rarete, { nom: string; couleur: string; poids: number; don: Record<PieceId, number> }>;
  /** Or par minute et par objet différent de la collection. */
  orParTrouvaille: number;
  plafondVisiteurs: number;
  /** Or en caisse à partir duquel un tap sur la maison encaisse au lieu d'ouvrir. */
  seuilCollecte: number;
  /** Bonus permanent d'une vitrine complète, clé = EraId. */
  bonusVitrine: Record<EraId, ShowcaseBonus>;
}

export interface ShowcaseBonus {
  /** Famille de machines accélérée. */
  famille: 'extractor' | 'crafter';
  pct: number;
  libelle: string;
}

/** Or des visiteurs de la maison, en attente d'être encaissé. */
export interface VisitorState {
  or: number;
  /** Fraction d'or en cours, en 1/TICKS_PER_MINUTE. */
  reste: number;
}

/** Vrai si tous les objets de la vitrine de l'ère sont dans la collection. */
export function showcaseComplete(world: Readonly<WorldState>, data: Readonly<GameData>, ere: EraId): boolean {
  const list = data.trouvailles;
  if (list === undefined) return false;
  let any = false;
  for (let i = 0; i < list.length; i += 1) {
    const t = list[i]!;
    if (t.type !== 'objet' || t.ere !== ere) continue;
    if (!((world.trouvailles?.[t.id] ?? 0) > 0)) return false;
    any = true;
  }
  return any;
}

/** Débit en % d'une famille de machines avec les vitrines complètes (100 = normal). */
export function showcasePct(world: Readonly<WorldState>, data: Readonly<GameData>, famille: string): number {
  const bonus = data.trouvaillesBalance?.bonusVitrine;
  if (bonus === undefined || world.trouvailles === undefined) return 100;
  let pct = 100;
  for (const era in bonus) {
    const b = bonus[era]!;
    if (b.famille === famille && showcaseComplete(world, data, era)) pct += b.pct;
  }
  return pct;
}

/** Nombre d'objets différents dans la collection (les pages ne comptent pas). */
export function distinctTrouvailles(world: Readonly<WorldState>, data: Readonly<GameData>): number {
  const list = data.trouvailles;
  if (list === undefined || world.trouvailles === undefined) return 0;
  let n = 0;
  for (let i = 0; i < list.length; i += 1) {
    const t = list[i]!;
    if (t.type === 'objet' && (world.trouvailles[t.id] ?? 0) > 0) n += 1;
  }
  return n;
}

/** Nombre de socles qui exposent la trouvaille. */
export function exposedCount(world: Readonly<WorldState>, id: string): number {
  let n = 0;
  for (const key in world.socles) if (world.socles[Number(key)] === id) n += 1;
  return n;
}

/** Première découverte : parcelle (−1 sans île) et tick de la partie. */
export interface Decouverte {
  parcelle: number;
  date: number;
}

/** data/ile.json : emplacement d'île (géométrie seule). */
export interface EmplacementDef {
  /** « 1 » à « 6 », « centre », « A », « B »… */
  id: string;
  /** Zone (x, y) du coin haut-gauche du bloc. */
  coin: [number, number];
  /** Côté du bloc, en zones. */
  zones: number;
  /** Terre : cases dont le centre est à `rayon` cases ou moins du centre du bloc. */
  rayon: number;
}

/** data/ile.json : pont droit entre deux îles (cases, bornes incluses). */
export interface BridgeDef {
  de: string;
  vers: string;
  /** Projet de livraison (data/projets.json) du passeur ; absent : le pont reste fermé. */
  projet?: string;
  /** Vrai : le projet seul ouvre le pont (ni zones ni maisons à finir). */
  projetSeul?: boolean;
  x: [number, number];
  y: [number, number];
}

/** data/ile.json : contenu d'une île faite (son ère, ses tirages). Sans entrée : emplacement réservé. */
export interface IleDef {
  emplacement: string;
  ere: EraId;
  /** Région (trouvailles, trésors, événements, quêtes). */
  region: string;
  nom: string;
  /** Île de départ : zone, case de départ et gisements garantis dans la zone. */
  depart?: { zone: [number, number]; case: [number, number]; gisements: ResourceId[] };
  /** Terrain principal (data/carte.json). */
  sol: string;
  teinte?: { couleur: string; alpha: number };
  /** Obstacles par zone, bornes comprises. */
  nombreObstacles: { min: number; max: number };
  obstacles: Array<{ type: string; poids: number }>;
  /** Un gisement tiré par zone ordinaire : ressource, poids, cases de l'amas. */
  gisements: Array<{ ressource: ResourceId; poids: number; cases: number; recherche?: ResearchId }>;
  /** Coût de défrichage (data/balance/ile.json). */
  coutDefrichage: ClearingCost;
  /** Îlot rattaché à l'ère, ouvert par une quête (pas encore exploité). */
  ilot?: { emplacement: string; quete: string };
  /** Chance (0–100) qu'une zone ordinaire porte un second amas de gisement. */
  amasSupplementairesPct?: number;
}

/** data/ile.json : l'archipel. */
export interface IslandDef {
  graine: number;
  /** Côté d'une zone, en cases. */
  tailleParcelle: number;
  /** Grille de zones (rectangulaire). */
  grille: { largeur: number; hauteur: number };
  /** Côte irrégulière : cases retirées au bord (0 à `retraitMax`), sauf près des ponts. */
  cote: { retraitMax: number; protectionPont: number };
  /** Rayon sans décor autour de la case de départ. */
  degagement: number;
  /** Débit d'un extracteur sur un gisement riche, en % (150 = +50 %). */
  debitRichePct: number;
  /** Terrains (data/carte.json) : large, hautFond, plage, riviere, inconnu (îles réservées). */
  terrains: Record<'large' | 'hautFond' | 'plage' | 'riviere' | 'inconnu', string>;
  /** Terrain posé sous l'amas d'un gisement, par ressource. */
  terrainGisements: Record<ResourceId, string>;
  /**
   * Icône d'indice (emoji) d'une parcelle repérée : clé = type de parcelle
   * spéciale ou ressource de gisement ; `defaut` pour les autres (obligatoire).
   */
  icones: Record<string, string>;
  /** Noms affichés : obstacles, types de parcelle spéciale, `rivage`, `inconnue`. */
  noms: Record<string, string>;
  obstacles: Record<string, ObstacleDef>;
  /** Distance de repérage autour du territoire, augmentée par une recherche. */
  porteeReperage?: { base: number; recherche: ResearchId; portee: number };
  emplacements: EmplacementDef[];
  ponts: BridgeDef[];
  iles: IleDef[];
  speciales: SpecialParcelDef[];
}

/** Contenu de l'île d'une zone : par emplacement (archipel), sinon par ère (carte Tiled). */
export function islandContentOf(island: Readonly<IslandDef>, p: Readonly<Parcel>): IleDef | undefined {
  if (p.reservee) return undefined;
  if (p.ile !== undefined) return island.iles.find((i) => i.emplacement === p.ile);
  return p.ere === null ? undefined : island.iles.find((i) => i.ere === p.ere);
}

/** Défrichage gratuit (rivage, sans outil). */
const FREE_CLEARING: ClearingCost = { objets: {}, pieces: {}, outil: '' };

/** Coût de défrichage d'une zone : gratuit pour un rivage, undefined si impossible (réservée). */
export function clearingCostOf(data: Readonly<GameData>, p: Readonly<Parcel>): ClearingCost | undefined {
  if (p.reservee || data.island === undefined) return undefined;
  return p.rivage ? FREE_CLEARING : islandContentOf(data.island, p)?.coutDefrichage;
}

// ---------------------------------------------------------------------------
// Grille de parcelles (étape 4) : calculée depuis data/ile.json, jamais stockée.
// ---------------------------------------------------------------------------

/** Une parcelle de la grille générée (`buildIsland`, src/sim/island.ts). */
export interface Parcel {
  /** Case d'origine des coordonnées relatives (obstacles, épave, repère, contenu). */
  x: number;
  y: number;
  /** Archipel : île (emplacement) de la zone. */
  ile?: string;
  /** Emplacement réservé (ère pas encore faite) : ni repérable, ni défrichable. */
  reservee?: true;
  /** Zone de coin d'une île : sans contenu, défrichée gratuitement avec sa voisine. */
  rivage?: true;
  /** Parcelle de mer : jamais constructible, dessinée comme de l'eau, sans brouillard. */
  mer: boolean;
  /** Type écrit à la main dans `speciales`, sinon null. */
  speciale: SpecialParcelType | null;
  /** Ère de l'île ou de la région (null : emplacement réservé). */
  ere: EraId | null;
  /** Gisement de la zone (null : aucun). */
  gisement: ResourceId | null;
  /** Obstacles tirés dans la table de l'île (ceux retirés sont dans `WorldState.cleared`). */
  obstacles: ParcelObstacle[];
  /** Épave de la parcelle (démontée ou non). */
  epave?: ParcelWreck;
  /** Premier repère de la zone (icône, rumeurs) ; les suivants dans `autresReperes`. */
  repere?: ParcelRepere;
  /** Archipel : autres maisons de la même zone (5 dans celle du départ). */
  autresReperes?: ParcelRepere[];
  /** Carte Tiled : région pas encore ouverte, jamais repérée. */
  ferme?: true;
  /** Multiplie les taux de trouvailles (absent : 1). */
  multTrouvailles?: number;
  /** Contenu de la parcelle spéciale (carte Tiled ; sinon lu dans `speciales`). */
  donnees?: Record<string, unknown>;
  /** Carte Tiled : id de la région de la zone. */
  region?: string;
  /** Carte Tiled : case (grille) où montrer l'icône de la zone. */
  centre?: { x: number; y: number };
  /** Carte Tiled : la zone borde la mer (révélée par le phare). */
  cotiere?: true;
  /** Texte d'indice (parcelles spéciales), '' sinon. */
  indice: string;
  /** Icône d'indice montrée quand la parcelle est repérée. */
  icone: string;
}

/** Zones de brouillard : zone de chaque case et voisines. */
export interface ZoneGrid {
  largeur: number;
  hauteur: number;
  /** Zone (index de parcelle) de chaque case, −1 : aucune. */
  of: readonly number[];
  /** Zones voisines de chaque zone (contact par un côté de case). */
  voisines: number[][];
}

/** Zones de la carte (archipel ou carte Tiled) : une parcelle par zone. */
export interface IslandLayout {
  parcels: Parcel[];
  /** Index de la zone de départ. */
  depart: number;
  zones: ZoneGrid;
  /** Archipel (data/ile.json) : seule la zone de départ est défrichée au début. */
  archipel?: true;
}

/** État d'une parcelle, sauvegardé. Seules les parcelles défrichées sont constructibles. */
export type ParcelState = 'cachee' | 'reperee' | 'defrichee';
export const PARCEL_STATES: readonly ParcelState[] = ['cachee', 'reperee', 'defrichee'];

/** État de l'île dans le monde (`WorldState.island`). */
export interface IslandState {
  /** Case (tuiles) du coin haut-gauche de la parcelle (0, 0). */
  x: number;
  y: number;
  /** États des parcelles, même index que `IslandLayout.parcels` (taille²). */
  parcels: ParcelState[];
}

/** Lecture de l'île d'un monde, fournie au rendu et à l'entrée (src/sim/island.ts). */
export interface IslandQuery {
  readonly layout: Readonly<IslandLayout>;
  /** Case (tuiles) du coin haut-gauche de l'île. */
  readonly originX: number;
  readonly originY: number;
  /** Index de la parcelle sous la case (x, y), ou −1 hors de l'île. */
  parcelAt(x: number, y: number): number;
  /** État courant d'une parcelle (lu dans le monde à chaque appel). */
  stateOf(parcel: number): ParcelState;
  /** Vrai si la case est dans une parcelle de terre défrichée. */
  buildable(x: number, y: number): boolean;
  /** Type d'obstacle tiré sur la case, ou null (retiré ou non : voir `natureAt`). */
  obstacleAt(x: number, y: number): string | null;
  /** Repère posé sur une parcelle spéciale (ruine à fouiller), ou ''. */
  marker(parcel: number): string;
  /** Contenu de la ruine sous la case si elle est défrichée et pas vidée, sinon null. */
  ruinAt(x: number, y: number): RuinParcelData | null;
  /** Épave encore en place sur la case, ou null. */
  wreckAt(x: number, y: number): PlacedWreck | null;
  /** Épave encore en place dans la parcelle, ou null. */
  wreckOf(parcel: number): PlacedWreck | null;
  /** Repère (parcelle défrichée) dont le bloc couvre la case, ou null. */
  repereAt(x: number, y: number): PlacedRepere | null;
  /** Vrai si la case porte une source chaude. */
  geyserAt(x: number, y: number): boolean;
  /** Vrai si la case est sur la colline infranchissable d'une mine. */
  hillAt(x: number, y: number): boolean;
  /** Vrai si la case porte un pont réparé. */
  bridgeAt(x: number, y: number): boolean;
  /** Vrai si la parcelle cache une trouvaille garantie. */
  findAt(parcel: number): boolean;
}
