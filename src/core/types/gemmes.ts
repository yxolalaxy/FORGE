/**
 * Contrat partagé — sites de production à l'heure réelle : la mine de gemmes
 * (grotte de l'île 2) et le port de pêche (mini port de l'île 1). Voir ./index.ts.
 *
 * Un même format pour les deux : contenu data/gemmes.json et data/peche.json
 * (prises, raretés, carte, textes) ; équilibrage data/balance/gemmes.json et
 * data/balance/peche.json (engins par tier, récolte, série). Au port, « gemmes »
 * désigne les prises et « foreuses » les filets et bateaux.
 * La production suit l'heure réelle, reçue par la commande `gemClock`.
 */

/** Site : mine de gemmes ou port de pêche. */
export type SiteId = 'mine' | 'port';

/** Textes propres au site (écran, admin). */
export interface SiteTexts {
  /** « Mine de gemmes ». */
  titre: string;
  icone: string;
  /** Les engins, au pluriel (« Foreuses », « Filets et bateaux »). */
  engins: string;
  /** Les prises, au pluriel (« gemmes », « prises »). */
  prises: string;
  /** Emplacement sans engin. */
  libre: string;
  libreIcone: string;
}

/** Rareté d'une gemme (ordre du fichier : de la plus commune à la plus rare). */
export interface GemRarityDef {
  id: string;
  nom: string;
  /** Couleur CSS (#rrggbb) : liseré dans l'écran de la mine, éclat dans le rendu. */
  couleur: string;
}

export interface GemDef {
  /** Identifiant, distinct de tout objet (il sert de clé de cours au marché). */
  id: string;
  nom: string;
  icone: string;
  rarete: string;
  /** Valeur de base en or (entier ≥ 1) : le cours du marché s'y applique. */
  valeurBase: number;
}

/** Un tier de foreuse. Le tier 1 est le premier de la liste. */
export interface DrillTierDef {
  nom: string;
  icone: string;
  /** Or pour atteindre ce tier depuis le précédent (0 pour le tier 1 : l'achat est dans `achat`). */
  cout: number;
  /** Durée d'un cycle (heures réelles, > 0). */
  cycleHeures: number;
  /** Gemmes tirées par cycle (entier ≥ 1). */
  quantite: number;
  /** Gemmes gardées au plus dans la foreuse : pleine, elle s'arrête. */
  capacite: number;
  /** Poids de tirage par gemme (entiers ≥ 1). */
  gemmes: Record<string, number>;
}

/** Phase du rythme du site : à partir de `debut` (minutes dans la période). */
export interface SitePhaseDef {
  debut: number;
  nom: string;
  /** Production en % (100 : normale). */
  multPct: number;
}

/** Rythme journalier lisible (marée au port, instabilité du filon à la mine), en heure locale. */
export interface SiteRhythmDef {
  /** « Marée », « Filon ». */
  nom: string;
  periodeMinutes: number;
  decalageMinutes: number;
  /** Triées par `debut`, la première à 0. */
  phases: SitePhaseDef[];
}

/** Consommable (appât, explosif, lampe) : payé en or, chargé dans un engin jusqu'à la récolte. */
export interface SiteConsumableDef {
  id: string;
  nom: string;
  icone: string;
  prix: number;
  /** Poids des tirages en % par prise (absente : 100). */
  poids: Record<string, number>;
}

/** Événement du jour (« Banc de thons », « Éboulement ») : tiré par date. */
export interface SiteEventDef {
  id: string;
  titre: string;
  /** Production du jour en %. */
  multPct: number;
  /** Prise favorisée et son poids en %. */
  gemme?: string;
  poidsPct?: number;
}

/** Client dédié (restaurant, joaillier) : achète au-dessus du cours. */
export interface SiteClientDef {
  nom: string;
  icone: string;
  /** Prime sur le cours du marché, en %. */
  primePct: number;
  dureeHeures: number;
  /** Attente avant la commande suivante. */
  delaiHeures: number;
  /** Quantité demandée par prise : [min, max]. */
  quantites: Record<string, [number, number]>;
}

/** Prise légendaire : petite chance par cycle, exposée dans la maison. */
export interface SiteLegendDef {
  id: string;
  nom: string;
  icone: string;
  anecdote: string;
}

export interface GemBalance {
  /** Repère qui ouvre la mine (sa visite donne l'accès). */
  repere: string;
  /** Prix d'achat de la n-ième foreuse (une par emplacement de la carte). */
  achat: number[];
  tiers: DrillTierDef[];
  /** Récolte quotidienne : début de la fenêtre (heure locale) et durée. */
  recolte: { heure: number; minute: number; fenetreMinutes: number };
  /** Prime de série : % de la valeur de base récoltée, par jour d'affilée, plafonné. */
  serie: { bonusPctParJour: number; bonusMaxPct: number };
  rythme?: SiteRhythmDef;
  consommables?: SiteConsumableDef[];
  /** Chance d'une prise légendaire par cycle, en ‰. */
  legendaire?: { chancePermille: number };
  /** Carnet d'espèces : primes en or par palier d'espèces récoltées, puis à la complétion. */
  carnet?: { paliers: Array<{ especes: number; or: number }>; completion: number };
  evenements?: { chancePct: number; liste: SiteEventDef[] };
  clients?: SiteClientDef;
}

/**
 * Petite carte du site (cases), dessinée par src/render/mine.ts (mine) ou
 * src/render/port.ts (port). `roches` : cases pleines (roche dans la mine,
 * ponton au port) ; `torches` et `lampes` : lumières (lanternes au port).
 */
export interface MineMapDef {
  largeur: number;
  hauteur: number;
  /** Case d'entrée (lumière du jour). */
  entree: [number, number];
  /** Cases des emplacements de foreuse, dans l'ordre des achats. */
  emplacements: Array<[number, number]>;
  torches: Array<[number, number]>;
  lampes: Array<[number, number]>;
  /** Cases de roche (murs) ; le reste est du sol. */
  roches: Array<[number, number]>;
}

export interface GemmesDef {
  textes: SiteTexts;
  raretes: GemRarityDef[];
  gemmes: GemDef[];
  /** Prises légendaires du site (facultatif). */
  legendaires?: SiteLegendDef[];
  carte: MineMapDef;
  balance: GemBalance;
}

/** Une foreuse posée. */
export interface DrillState {
  /** Tier (1 = premier de `GemBalance.tiers`). */
  tier: number;
  /** Début du cycle en cours (ms, heure réelle). */
  debut: number;
  /** Gemmes extraites qui attendent la récolte. */
  stock: Record<string, number>;
  /** Consommable chargé (id), consommé à la récolte. */
  consommable?: string;
}

/** Commande d'un client dédié. */
export interface SiteOrder {
  gemme: string;
  qte: number;
  /** Prix unitaire promis (or). */
  prix: number;
  /** Fin de l'offre (ms). */
  echeance: number;
}

export interface GemState {
  /** Une case par emplacement acheté, null : libre. */
  foreuses: Array<DrillState | null>;
  /** Gemmes récoltées (id → nombre). */
  stock: Record<string, number>;
  /** Générateur des tirages (entier 32 bits non signé). */
  rng: number;
  /** Jours de récolte d'affilée dans la fenêtre. */
  serie: number;
  /** Jour (index de fenêtre) de la dernière récolte dans la fenêtre ; absent : jamais. */
  dernierJour?: number;
  /** Décalage horaire du joueur (minutes à l'est d'UTC), reçu avec l'heure. */
  fuseau: number;
  /** Admin : début de fenêtre forcé (minute du jour locale). */
  heureAdmin?: number;
  /** Prises légendaires trouvées (ids). */
  legendes?: string[];
  /** Carnet : espèces déjà récoltées. */
  carnet?: Record<string, 1>;
  /** Paliers du carnet déjà payés (la complétion compte pour un de plus). */
  paliers?: number;
  commande?: SiteOrder;
  /** Heure (ms) de la prochaine commande. */
  prochaineCommande?: number;
  /** Admin : événement imposé pour un jour. */
  evenementForce?: { jour: number; id: string };
}

/** Une foreuse vue de l'écran de la mine (calculée par la simulation). */
export interface MineSlotView {
  slot: number;
  /** 0 : emplacement libre. */
  tier: number;
  nom: string;
  icone: string;
  stock: number;
  capacite: number;
  /** Consommable chargé (nom) ; null : aucun. */
  consommable: string | null;
  /** ms avant la fin du cycle ; null : libre ou pleine. */
  restantMs: number | null;
  cycleMs: number;
  /** Prix de l'achat ou de l'amélioration ; null : tier maximal ou emplacement pas encore ouvert. */
  prix: number | null;
}

export interface MineStockView {
  id: string;
  nom: string;
  icone: string;
  rarete: string;
  couleur: string;
  n: number;
  /** Cours actuel d'une gemme, en or. */
  prix: number;
}

export interface MineView {
  /** Faux tant que la grotte n'a pas été visitée : rien de la mine n'est montré. */
  ouverte: boolean;
  slots: MineSlotView[];
  stock: MineStockView[];
  serie: number;
  /** Prime (%) d'une récolte faite maintenant. */
  bonusPct: number;
  dansFenetre: boolean;
  /** ms avant le début de la prochaine fenêtre (0 si ouverte). */
  avantFenetreMs: number;
  /** ms avant la fin de la fenêtre ouverte (0 si fermée). */
  finFenetreMs: number;
  /** Heure locale du début de la fenêtre (« 18:00 »). */
  heure: string;
  /** Gemmes prêtes à récolter dans les foreuses. */
  aRecolter: number;
  /** Rythme : phase en cours et suivante ; null sans rythme. */
  rythme: { titre: string; phase: string; multPct: number; suivante: string; dansMs: number } | null;
  /** Événement du jour ; null : jour ordinaire. */
  evenement: { titre: string; multPct: number } | null;
  consommables: Array<{ id: string; nom: string; icone: string; prix: number }>;
  carnet: { trouvees: number; total: number; prochain: { especes: number; or: number } | null };
  legendes: { trouvees: number; total: number };
  commande: { client: string; icone: string; gemme: string; nom: string; gemmeIcone: string; qte: number; prix: number; cours: number; stock: number; restantMs: number } | null;
}

/** Action admin de la mine (commande `adminGems`). */
export type AdminGemsAction =
  | { kind: 'donner'; gemme: string; qte: number }
  | { kind: 'cycle' }
  | { kind: 'remplir' }
  | { kind: 'avancer'; heures: number }
  | { kind: 'serie'; jours: number }
  | { kind: 'heureMaintenant' }
  | { kind: 'tier'; slot: number; tier: number }
  | { kind: 'evenement' }
  | { kind: 'commande' }
  | { kind: 'legende' };
