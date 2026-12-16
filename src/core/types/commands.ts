/** Contrat partagé — commandes. Voir ./index.ts. */
import type { MachineId, RecipeId, ResearchId } from './base';
import type { BeltCell } from './belts';
import type { Direction, TileCoord } from './grid';
import type { AdminGemsAction, SiteId } from './gemmes';

// ---------------------------------------------------------------------------
// Commandes
// ---------------------------------------------------------------------------

// Île (ile.md, étape 4) : dans un monde qui a `island`, toute commande qui pose
// ou détruit quelque chose (tuile, machine sur toute son emprise, tapis,
// splitter, souterrain sur toute sa longueur, câble, démolition, plan) est
// refusée hors des parcelles défrichées : 'sea' (mer, hors de l'île) ou
// 'notCleared' (parcelle cachée ou seulement repérée). Ce contrôle suit
// immédiatement 'invalidCoord' / 'outOfBounds' de la case fautive (pour les
// cases cachées entre les bouts d'un souterrain : après ses autres contrôles).
// Une zone de démolition et un retrait de câbles ignorent les cases hors des
// parcelles défrichées ; s'il n'y reste rien à retirer et qu'une case était
// dehors, le refus est 'sea' ou 'notCleared' plutôt que 'empty'.

//
// Une commande est du JSON pur (rejouable, sauvegardable dans un replay).
// Elle est appliquée par `applyCommand(world, cmd)` (src/sim/), qui renvoie
// toujours un CommandResult explicite ; une commande refusée n'a AUCUN effet
// sur le monde (ni tiles, ni revision, ni tick).

/** Commande sans effet (toujours acceptée, ne change pas `revision`). */
export interface NoopCommand {
  type: 'noop';
}

/**
 * Pose une tuile TILE_BLOCK en (x, y).
 * Refus : 'invalidCoord' (x ou y non entier), 'outOfBounds' (hors grille),
 * 'occupied' (case déjà occupée).
 */
export interface PlaceTileCommand {
  type: 'placeTile';
  x: number;
  y: number;
}

/**
 * Démolit ce qui occupe la case (x, y) : tuile TILE_BLOCK, machine (retirée de
 * `machines`, tampon perdu, moitié de `paid` remboursée) ou tapis (F1.2 : beltDirs[i] = 0, les objets
 * situés sur CETTE case sont perdus, les autres restent sur les segments
 * recalculés). La case redevient TILE_EMPTY ; le gisement éventuel reste.
 * Démolir une machine ou un tapis recalcule `belts`.
 * Le décor d'une case vide est retiré, sauf l'eau, permanente.
 * Refus : 'invalidCoord', 'outOfBounds', 'empty' (case déjà vide), 'water'.
 */
export interface RemoveTileCommand {
  type: 'removeTile';
  x: number;
  y: number;
}

/**
 * Démolit tout ce qui touche le rectangle de coins `from` et `to` (inclus) :
 * blocs, tapis, machines (même débordantes) et décor, comme `removeTile` case
 * par case ; l'eau et les câbles restent. Une seule commande.
 * Refus : 'invalidCoord', 'outOfBounds', 'empty' (rien à démolir).
 */
export interface RemoveAreaCommand {
  type: 'removeArea';
  from: TileCoord;
  to: TileCoord;
}

/**
 * Pose une machine `machine` en (x, y), sortie vers `dir` (F1.1).
 * Ordre de validation et refus :
 *   1. 'unknownMachine'   : `machine` absent des données ;
 *   1 bis. 'locked'       : (F1.4) machine débloquée par une recherche non terminée ;
 *   2. 'invalidDirection' : `dir` ∉ {0, 1, 2, 3} ;
 *   3. 'invalidCoord'     : x ou y non entier ;
 *   4. 'outOfBounds'      : hors grille ;
 *   5. 'occupied'         : case non vide ;
 *      (un extracteur se pose partout ; hors gisement compatible, il reste à l'arrêt)
 *   7 bis. 'noWater'      : machine `nearWater` sans case d'eau voisine ;
 *   7 ter. 'mixedSources' : générateur posé sur un câble dont le réseau a déjà
 *      une autre sorte de source ;
 *   8. 'notEnoughGold'    : prix (data/balance) supérieur au solde. Exception :
 *      un extracteur sans énergie est offert quand le solde ne suffit pas et
 *      qu'aucun extracteur sans énergie de niveau 1 n'est posé (pas de blocage).
 * Le prix payé est débité et mémorisé dans `MachineState.paid`.
 * Une machine à recette (F1.3) se pose sur toute case vide, gisement ou non.
 * Idem pour un labo, un comptoir de vente (F2.1) et un générateur (F2.2).
 * Si acceptée : tiles[i] = TILE_MACHINE, ajout en fin de `machines` de
 * { id: nextEntityId, machine, x, y, dir, progress: 0, buffer: [], input: [],
 * recetteId },
 * nextEntityId += 1, revision += 1, puis `belts` recalculé (F1.2 : la sortie
 * de la machine peut couper un segment).
 */
export interface PlaceMachineCommand {
  type: 'placeMachine';
  machine: MachineId;
  x: number;
  y: number;
  dir: Direction;
  /** Recette voulue (plans) ; ignorée si elle n'est pas débloquée. */
  recetteId?: RecipeId;
}

/**
 * Pose (ou réoriente) un lot de tapis, TOUT OU RIEN (F1.2). Un tracé glissé
 * = une seule commande. Les cases n'ont pas à être contiguës (blueprints).
 * Validation, cellule par cellule dans l'ordre du tableau, chaque cellule
 * passant tous ses contrôles avant la suivante ; la première faute gagne :
 *   0. 'emptyPath'        : `cells` absent, pas un tableau, ou vide ;
 *   1. 'invalidDirection' : dir ∉ {0, 1, 2, 3} ;
 *   2. 'invalidCoord'     : x ou y non entier ;
 *   3. 'outOfBounds'      : hors grille ;
 *   4. 'duplicateCell'    : case déjà présente plus tôt dans `cells` ;
 *   5. 'occupied'         : case ni vide ni tapis (bloc, machine).
 * Si acceptée : pour chaque cellule, tiles[i] = TILE_BELT, beltDirs[i] = dir
 * (une case déjà tapis est réorientée, ses objets restent à la même position
 * dans la case). Si au moins une case a changé : revision += 1 et `belts`
 * recalculé ; sinon acceptée sans effet (revision inchangée).
 * Un tapis peut être posé sur un gisement.
 */
/** Change la recette de la machine en (x, y) ; ses tampons vont dans `world.reserve`. */
export interface SetRecipeCommand {
  type: 'setRecipe';
  x: number;
  y: number;
  recipe: RecipeId;
}

export interface PlaceBeltsCommand {
  type: 'placeBelts';
  cells: BeltCell[];
}

/**
 * Tire un câble souterrain sur les cases `cells`, TOUT OU RIEN. Les cases déjà
 * câblées et les doublons sont ignorés, sans frais. Un câble passe sous tout.
 * Refus, dans l'ordre : 'emptyPath', 'invalidCoord', 'outOfBounds',
 * 'mixedSources' (un réseau aurait deux sortes de sources), 'notEnoughGold'.
 */
export interface PlaceCablesCommand {
  type: 'placeCables';
  cells: TileCoord[];
}

/**
 * Retire les câbles des cases `cells` et rembourse la moitié de leur prix.
 * Refus : 'emptyPath', 'invalidCoord', 'outOfBounds', 'empty' (aucun câble).
 */
export interface RemoveCablesCommand {
  type: 'removeCables';
  cells: TileCoord[];
}

/**
 * Verse une seule fois le capital de départ à une partie créée avant que les
 * machines se paient. Refus : 'alreadyGranted'.
 */
export interface ClaimStartingGoldCommand {
  type: 'claimStartingGold';
}

/**
 * F2.3 — passe la machine en (x, y) au niveau suivant, contre de l'or.
 * Refus, dans l'ordre : 'invalidCoord', 'outOfBounds', 'empty' (aucune machine),
 * 'noUpgrade' (machine sans niveaux ou déjà au dernier), 'locked' (niveau pas
 * encore recherché), 'notEnoughGold', 'notEnoughPieces'.
 */
export interface UpgradeMachineCommand {
  type: 'upgradeMachine';
  x: number;
  y: number;
}

/**
 * Pose (ou réoriente) un splitter en (x, y), sur une case vide ou un tapis
 * simple. Refus : 'locked', 'invalidDirection', 'invalidCoord', 'outOfBounds',
 * 'occupied'.
 */
export interface PlaceSplitterCommand {
  type: 'placeSplitter';
  x: number;
  y: number;
  dir: Direction;
}

/**
 * Règle le filtre d'une sortie du splitter en (x, y) : `slot` 0 = devant,
 * 1 = droite, 2 = gauche (selon son sens) ; `item` null = « le reste ».
 * Refus : 'invalidCoord', 'outOfBounds', 'empty' (pas un splitter),
 * 'invalidSlot', 'unknownItem'.
 */
export interface SetSplitterFilterCommand {
  type: 'setSplitterFilter';
  x: number;
  y: number;
  slot: number;
  item: string | null;
}

/**
 * Pose un tapis souterrain de `from` (entrée) à `to` (sortie), en ligne droite,
 * avec au moins une case entre les deux ; chaque extrémité sur une case vide ou
 * un tapis simple. Refus : 'locked', 'invalidCoord', 'outOfBounds',
 * 'tunnelShape', 'tunnelTooLong', 'occupied'.
 */
export interface PlaceTunnelCommand {
  type: 'placeTunnel';
  from: TileCoord;
  to: TileCoord;
}

/**
 * Tourne d'un quart (sens horaire) ce qui occupe la case : machine à sortie
 * (extracteur, machine à recette) ou tapis. Refus, dans l'ordre :
 * 'invalidCoord', 'outOfBounds', 'empty' (ni machine ni tapis), 'noRotation'
 * (la construction n'a pas de sens, ou extrémité de souterrain).
 */
export interface RotateCommand {
  type: 'rotate';
  x: number;
  y: number;
}

/**
 * Choisit la recherche que les labos alimentent. Les livraisons déjà faites à
 * chaque recherche sont conservées. Acceptée : revision += 1 si le choix change.
 * Refus : 'unknownResearch', 'researchDone' (déjà acquise), 'researchLocked'
 * (un prérequis manque).
 */
export interface SelectResearchCommand {
  type: 'selectResearch';
  research: ResearchId;
}

/**
 * Admin : ajoute `amount` or au solde.
 * Refus : 'adminDisabled' (monde sans `admin`), 'invalidAmount' (pas un entier ≥ 1).
 */
export interface AdminAddGoldCommand {
  type: 'adminAddGold';
  amount: number;
}

/** Admin : termine toutes les recherches. Refus : 'adminDisabled'. */
export interface AdminUnlockResearchCommand {
  type: 'adminUnlockResearch';
}

/**
 * Admin : commandes clients. 'offer' propose une nouvelle commande sur-le-champ
 * (remplace celle en cours, comptoir non requis) ; 'complete' honore la commande
 * en cours ou proposée et verse la prime. Refus : 'adminDisabled', 'noOrder'.
 */
export interface AdminOrderCommand {
  type: 'adminOrder';
  action: 'offer' | 'complete';
}

/** Admin : active ou coupe l'énergie illimitée. Refus : 'adminDisabled'. */
export interface AdminSetPowerCommand {
  type: 'adminSetUnlimitedPower';
  enabled: boolean;
}

/**
 * Admin : défriche toutes les parcelles de terre de l'île.
 * Refus : 'adminDisabled', 'empty' (monde sans île ou déjà tout défriché).
 */
export interface AdminClearIslandCommand {
  type: 'adminClearIsland';
}

/**
 * Défriche la parcelle repérée sous la case (x, y) : objets (et l'outil si
 * `consomme`) pris dans les entrepôts, pièces dans l'inventaire ; ses voisines
 * cachées deviennent repérées. Non annulable. Refus, dans l'ordre :
 * 'invalidCoord', 'outOfBounds', 'notSpotted' (pas une parcelle repérée),
 * 'noClearing' (anneau sans coût), 'missingTool', 'notEnoughItems',
 * 'notEnoughPieces'.
 */
export interface ClearParcelCommand {
  type: 'clearParcel';
  x: number;
  y: number;
}

/** Admin : donne ou retire tous les outils. Refus : 'adminDisabled'. */
export interface AdminSetToolsCommand {
  type: 'adminSetTools';
  enabled: boolean;
}

/** Visite le repère sous la case (x, y). Refus : 'empty' (aucun repère). */
export interface VisitRepereCommand {
  type: 'visitRepere';
  x: number;
  y: number;
}

/** Encaisse l'or des visiteurs de la maison. Refus : 'empty'. */
export interface CollectVisitorsCommand {
  type: 'collectVisitors';
}

/** Le joueur a lu le prologue de l'îlot. */
export interface AckPrologueCommand {
  type: 'ackPrologue';
}

/** Le joueur a lu le premier dialogue de la file. */
export interface AckDialogueCommand {
  type: 'ackDialogue';
}

/** Échange un exemplaire en trop contre des pièces. Refus : 'noDuplicate'. */
export interface GiveDuplicateCommand {
  type: 'giveDuplicate';
  id: string;
}

/**
 * Pose un socle exposant la trouvaille sur une case libre (gratuit, bloque la
 * case). `removeTile` le range. Refus : 'notAvailable' (pas d'exemplaire libre),
 * puis ceux de `placeTile`.
 */
export interface PlaceStandCommand {
  type: 'placeStand';
  id: string;
  x: number;
  y: number;
}

/**
 * Livre au projet ce que contiennent les entrepôts, dans la limite de ce qui
 * manque. Refus : 'empty' (projet inconnu ou terminé), 'notEnoughItems'.
 */
export interface DeliverProjectCommand {
  type: 'deliverProject';
  projet: string;
}

/**
 * Heure réelle (ms) pour le convoi : en fait arriver un, ou partir celui dont
 * l'échéance est passée. Sans effet avant la recherche. Toujours acceptée.
 */
export interface ConvoyClockCommand {
  type: 'convoyClock';
  now: number;
}

/**
 * Remplit les caisses que les entrepôts couvrent en entier. Refus : 'empty'
 * (aucun convoi à quai), 'notEnoughItems'.
 */
export interface FillConvoyCommand {
  type: 'fillConvoy';
  now: number;
}

/**
 * Admin : recherches, outils, projets, repères, île, îlot et trouvailles d'un
 * coup. Refus : 'adminDisabled'.
 */
export interface AdminUnlockAllCommand {
  type: 'adminUnlockAll';
}

/** Heure réelle (ms) pour le marchand : arrivées et départs. Toujours acceptée. */
export interface MerchantClockCommand {
  type: 'merchantClock';
  now: number;
}

/** Heure réelle (ms) pour les événements régionaux : début et fin. Toujours acceptée. */
export interface EventClockCommand {
  type: 'eventClock';
  now: number;
}

/** Refus : 'noMerchant', 'empty' (offre absente ou prise), 'notEnoughGold', 'noRoom'. */
export interface BuyOfferCommand {
  type: 'buyOffer';
  offre: string;
}

/** Vend un doublon au marchand. Refus : 'noMerchant', 'noDuplicate'. */
export interface SellDuplicateCommand {
  type: 'sellDuplicate';
  id: string;
}

/** Admin : déclenche tout de suite l'événement de chaque région. Refus : 'adminDisabled', 'empty' (aucune case libre défrichée). */
export interface AdminEventCommand {
  type: 'adminEvent';
  now: number;
}

/** Admin : fait venir un nouveau passage. Refus : 'adminDisabled', 'noMerchant'. */
export interface AdminMerchantCommand {
  type: 'adminMerchant';
  now: number;
}

/** Admin : +1 de chaque objet de collection. Refus : 'adminDisabled'. */
export interface AdminAddFindsCommand {
  type: 'adminAddFinds';
}

/** Admin : +N de chaque pièce rare (pour tester les rerolls). Refus : 'adminDisabled'. */
export interface AdminAddPiecesCommand {
  type: 'adminAddPieces';
  amount: number;
}

/** Admin : donne `count` boîtes du palier. Refus : 'adminDisabled', 'notAvailable', 'invalidAmount'. */
export interface GrantBoxCommand {
  type: 'grantBox';
  palier: string;
  count: number;
}

/**
 * Ouvre une boîte de l'inventaire : le butin est tiré tout de suite, donné à la fin
 * du délai du palier (heure réelle). Refus : 'notAvailable', 'occupied' (une ouverture
 * est en cours), 'notEnoughItems' (aucune boîte).
 */
export interface OpenBoxCommand {
  type: 'openBox';
  palier: string;
  now: number;
}

/** Horloge des boîtes : termine l'ouverture échue, cumule les boîtes gratuites (hors ligne compris). */
export interface BoxClockCommand {
  type: 'boxClock';
  now: number;
}

/** Prend les boîtes gratuites en attente. Refus : 'notAvailable', 'empty'. */
export interface ClaimFreeBoxCommand {
  type: 'claimFreeBox';
}

/** Admin : termine tous les projets. Refus : 'adminDisabled', 'empty'. */
export interface AdminCompleteProjectsCommand {
  type: 'adminCompleteProjects';
}

/**
 * Union discriminée (champ `type`) de toutes les actions du joueur.
 * Toute modification du monde passe par une commande.
 */
/**
 * Annule la dernière construction, démolition, rotation, amélioration ou pose
 * de plan de la session ; l'or est rendu (ou repris). Les objets qui étaient
 * sur un tapis démoli ne reviennent pas. Refus : 'nothingToUndo', 'notEnoughGold'.
 */
export interface UndoCommand {
  type: 'undo';
}

/** Plan d'usine : positions relatives à son coin nord-ouest. */
export interface Blueprint {
  blocks: TileCoord[];
  belts: BeltCell[];
  splitters: BeltCell[];
  tunnels: Array<{ from: TileCoord; to: TileCoord }>;
  machines: Array<{ machine: MachineId; x: number; y: number; dir: Direction; recetteId?: RecipeId }>;
}

/**
 * Pose un plan, coin nord-ouest en (x, y), au prix normal (niveau 1). Tout ou
 * rien : la première pose refusée donne la raison et le monde reste intact.
 */
export interface PasteBlueprintCommand {
  type: 'pasteBlueprint';
  blueprint: Blueprint;
  x: number;
  y: number;
}

/** Accepte la commande client proposée. Refus : 'noOrder'. */
export interface AcceptOrderCommand {
  type: 'acceptOrder';
  /** Rang de l'offre choisie. */
  index: number;
}

/**
 * Fouille la ruine de la parcelle défrichée sous (x, y) : pièces et fragment de
 * plan, une seule fois. Refus : 'invalidCoord', 'outOfBounds', 'empty'.
 */
export interface SearchRuinCommand {
  type: 'searchRuin';
  x: number;
  y: number;
}

/** Refuse la proposition ou abandonne la commande en cours. Refus : 'noOrder'. */
export interface DeclineOrderCommand {
  type: 'declineOrder';
}

/**
 * Commandes des sites à l'heure réelle (mine de gemmes, port de pêche : `site`).
 * Heure réelle (ms) pour la mine de gemmes : cycles des foreuses (même jeu
 * fermé) et perte de la série. `fuseau` : minutes à l'est d'UTC (heure locale
 * de la récolte). Sans effet avant la visite de la grotte. Toujours acceptée.
 */
export interface GemClockCommand {
  type: 'gemClock';
  now: number;
  fuseau?: number;
  /** Site visé ; absent : la mine. */
  site?: SiteId;
}

/** Achète une foreuse (tier 1) sur l'emplacement libre `slot`. Refus : 'locked', 'invalidAmount', 'occupied', 'notEnoughGold'. */
export interface BuyDrillCommand {
  type: 'buyDrill';
  slot: number;
  now: number;
  /** Site visé ; absent : la mine. */
  site?: SiteId;
}

/** Monte la foreuse de `slot` d'un tier. Refus : 'locked', 'empty', 'noUpgrade', 'notEnoughGold'. */
export interface UpgradeDrillCommand {
  type: 'upgradeDrill';
  slot: number;
  now: number;
  /** Site visé ; absent : la mine. */
  site?: SiteId;
}

/**
 * Vide toutes les foreuses dans le stock. Dans la fenêtre quotidienne : la
 * série avance et une prime en or est versée. Refus : 'locked', 'empty'.
 */
export interface HarvestGemsCommand {
  type: 'harvestGems';
  now: number;
  fuseau?: number;
  /** Site visé ; absent : la mine. */
  site?: SiteId;
}

/** Vend `qte` gemmes au cours du marché. Refus : 'locked', 'invalidAmount', 'notEnoughItems'. */
export interface SellGemsCommand {
  type: 'sellGems';
  gemme: string;
  qte: number;
  /** Site visé ; absent : la mine. */
  site?: SiteId;
}

/** Admin : outils de la mine (voir `AdminGemsAction`). Refus : 'adminDisabled', 'locked', 'invalidAmount'. */
export interface AdminGemsCommand {
  type: 'adminGems';
  now: number;
  fuseau?: number;
  action: AdminGemsAction;
  /** Site visé ; absent : la mine. */
  site?: SiteId;
}

/** Charge un consommable dans l'engin de `slot` (payé en or). Refus : 'locked', 'empty', 'occupied', 'invalidAmount', 'notEnoughGold'. */
export interface LoadConsumableCommand {
  type: 'loadConsumable';
  slot: number;
  consommable: string;
  now: number;
  site?: SiteId;
}

/** Livre la commande du client dédié depuis le stock. Refus : 'locked', 'noOrder', 'notEnoughItems'. */
export interface DeliverGemOrderCommand {
  type: 'deliverGemOrder';
  now: number;
  site?: SiteId;
}

/**
 * Équipage. Donne un personnage (tirage de ses bonus) : réservé au mode admin
 * pour l'instant (les boîtes et quêtes appelleront `grantCharacter` de la
 * simulation). Refus : 'adminDisabled', 'notAvailable' (inconnu), 'occupied' (déjà possédé).
 */
export interface GrantCharacterCommand {
  type: 'grantCharacter';
  id: string;
}

/** Équipe un personnage possédé sur `slot` (il quitte son ancien emplacement). Refus : 'invalidSlot', 'notAvailable', 'occupied' (déjà là). */
export interface EquipCharacterCommand {
  type: 'equipCharacter';
  id: string;
  slot: number;
}

/** Libère l'emplacement `slot`. Refus : 'invalidSlot', 'empty'. */
export interface UnequipCharacterCommand {
  type: 'unequipCharacter';
  slot: number;
}

/**
 * Retire les valeurs des bonus d'un personnage dans les intervalles de sa
 * rareté (types, rareté et métier inchangés) ; `verrou` : index du bonus gardé
 * (coût plus élevé). Refus : 'notAvailable', 'invalidAmount' (verrou invalide),
 * 'notEnoughPieces', 'notEnoughItems' (prises ou gemmes).
 */
export interface RerollCharacterCommand {
  type: 'rerollCharacter';
  id: string;
  verrou?: number;
}

export type Command =
  | GrantCharacterCommand
  | EquipCharacterCommand
  | UnequipCharacterCommand
  | RerollCharacterCommand
  | UndoCommand
  | SetRecipeCommand
  | PasteBlueprintCommand
  | AcceptOrderCommand
  | DeclineOrderCommand
  | NoopCommand
  | PlaceTileCommand
  | RemoveTileCommand
  | RemoveAreaCommand
  | PlaceMachineCommand
  | PlaceBeltsCommand
  | RotateCommand
  | PlaceSplitterCommand
  | SetSplitterFilterCommand
  | PlaceTunnelCommand
  | UpgradeMachineCommand
  | ClearParcelCommand
  | SearchRuinCommand
  | PlaceCablesCommand
  | RemoveCablesCommand
  | ClaimStartingGoldCommand
  | SelectResearchCommand
  | AdminAddGoldCommand
  | AdminUnlockResearchCommand
  | AdminSetPowerCommand
  | AdminOrderCommand
  | AdminClearIslandCommand
  | AdminSetToolsCommand
  | VisitRepereCommand
  | AckPrologueCommand
  | AckDialogueCommand
  | CollectVisitorsCommand
  | GiveDuplicateCommand
  | PlaceStandCommand
  | DeliverProjectCommand
  | AdminAddFindsCommand
  | AdminAddPiecesCommand
  | GrantBoxCommand
  | OpenBoxCommand
  | BoxClockCommand
  | ClaimFreeBoxCommand
  | AdminCompleteProjectsCommand
  | AdminUnlockAllCommand
  | ConvoyClockCommand
  | FillConvoyCommand
  | MerchantClockCommand
  | EventClockCommand
  | BuyOfferCommand
  | SellDuplicateCommand
  | AdminMerchantCommand
  | AdminEventCommand
  | GemClockCommand
  | BuyDrillCommand
  | UpgradeDrillCommand
  | HarvestGemsCommand
  | SellGemsCommand
  | AdminGemsCommand
  | LoadConsumableCommand
  | DeliverGemOrderCommand;

/** Raison d'un refus de commande. */
export type CommandRejectReason =
  | 'invalidCoord'
  | 'outOfBounds'
  | 'occupied'
  | 'empty'
  // F1.1
  | 'unknownMachine'
  | 'invalidDirection'
  // F1.2
  | 'emptyPath'
  | 'duplicateCell'
  // F2.4
  | 'tunnelShape'
  | 'tunnelTooLong'
  // Rotation
  | 'noRotation'
  | 'unknownItem'
  | 'invalidSlot'
  // F1.4
  | 'locked'
  // F2 (arbre des compétences)
  | 'unknownResearch'
  | 'researchDone'
  | 'researchLocked'
  // F2.3
  | 'noUpgrade'
  | 'notEnoughGold'
  | 'notEnoughPieces'
  | 'alreadyGranted'
  // Eau
  | 'water'
  | 'noWater'
  // Câbles
  | 'mixedSources'
  // Mode admin
  | 'adminDisabled'
  | 'invalidAmount'
  // Annulation et commandes clients
  | 'nothingToUndo'
  | 'noOrder'
  // Île : hors des parcelles défrichées
  | 'sea'
  | 'notCleared'
  // Défrichage
  | 'notSpotted'
  | 'noClearing'
  | 'missingTool'
  | 'notEnoughItems'
  // Collection
  | 'noDuplicate'
  | 'notAvailable'
  // Construction des données (tunnel de la mine) : indestructible
  | 'fixed'
  // Source chaude et marchand
  | 'noGeyser'
  | 'noMerchant'
  | 'noRoom';

/** Résultat explicite de `applyCommand`. */
export type CommandResult =
  | { ok: true }
  | { ok: false; reason: CommandRejectReason };
