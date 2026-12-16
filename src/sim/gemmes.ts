/**
 * FORGE — mine de gemmes de la grotte (data/gemmes.json, data/balance/gemmes.json)
 * et port de pêche de l'île 1 (data/peche.json, data/balance/peche.json) : un
 * même moteur, paramétré par le site (`SiteId`) et ses données.
 *
 * Des foreuses achetées en or tirent des gemmes à chaque cycle (heures
 * réelles), jusqu'à leur capacité. L'heure arrive par commande (`gemClock`,
 * comme `convoyClock`) : la production avance même jeu fermé et la simulation
 * reste déterministe (tirages par un générateur gardé dans le monde).
 * Récolte quotidienne : dans la fenêtre, la série avance et une prime est
 * versée ; hors fenêtre, la récolte reste possible, sans prime. Un jour manqué
 * remet la série à zéro. Les gemmes se vendent au cours du marché (./market).
 * Modificateurs (tous facultatifs, par données) : rythme journalier (marée,
 * filon), événement du jour tiré par date, consommables chargés jusqu'à la
 * récolte, prises légendaires (maison), carnet d'espèces à primes, client
 * dédié qui achète au-dessus du cours.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import type {
  AdminGemsAction,
  CrewBonusType,
  SiteEventDef,
  CommandRejectReason,
  DrillState,
  DrillTierDef,
  GameData,
  GemmesDef,
  GemState,
  MineView,
  SiteId,
  WorldState,
} from '../core/types';
import { discoverItem, quotePrice, sellItem, earn } from './market';
import { rngAdvance, rngValue } from './rng';
import { crewBonus, crewDiscount, withBonus } from './equipage';
import { takeBoxConsumable } from './boites';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** Mélange de la graine du monde pour les tirages de chaque site. */
const SEED_SALTS: Readonly<Record<SiteId, number>> = { mine: 0x2f6b3c91, port: 0x51a7e3d5 };
/** Décalage horaire accepté (minutes, UTC−14 à UTC+14). */
const MAX_FUSEAU = 14 * 60;
/** Bornes des outils admin (outil de test, pas de l'équilibrage). */
const ADMIN_MAX_QTE = 1_000_000;
const ADMIN_MAX_HOURS = 24 * 366;

/** Bonus d'équipage lus par chaque site (null : sans effet sur ce site). */
const SITE_CREW: Readonly<Record<SiteId, { production: CrewBonusType; valeur: CrewBonusType; cout: CrewBonusType; rare: CrewBonusType | null; legende: CrewBonusType | null }>> = {
  mine: { production: 'mineProduction', valeur: 'mineValeur', cout: 'mineCout', rare: 'mineRare', legende: null },
  port: { production: 'portPrises', valeur: 'portValeur', cout: 'portCout', rare: null, legende: 'portLegende' },
};
/** Rang (dans `raretes`) à partir duquel une prise compte comme rare pour l'équipage. */
const RARE_RANK = 2;

/** Bonus d'équipage (en %) d'un cycle : production, poids des prises rares, chance légendaire. */
interface CycleBoost {
  production: number;
  rare: number;
  legende: number;
}
const NO_BOOST: Readonly<CycleBoost> = { production: 0, rare: 0, legende: 0 };

function cycleBoost(world: Readonly<WorldState>, site: SiteId): CycleBoost {
  const c = SITE_CREW[site];
  return { production: crewBonus(world, c.production), rare: c.rare === null ? 0 : crewBonus(world, c.rare), legende: c.legende === null ? 0 : crewBonus(world, c.legende) };
}

/** Coût en or d'un engin (achat, amélioration), réduit par l'équipage. */
export function siteCost(world: Readonly<WorldState>, data: Readonly<GameData>, cost: number, site: SiteId): number {
  return crewDiscount(world, data, cost, SITE_CREW[site].cout);
}

/** Données du site (mine : data.gemmes, port : data.peche). */
export function siteDef(data: Readonly<GameData>, site: SiteId = 'mine'): GemmesDef | undefined {
  return site === 'port' ? data.peche : data.gemmes;
}

/** État du site dans le monde (mine : world.gemmes, port : world.peche). */
export function siteState(world: Readonly<WorldState>, site: SiteId = 'mine'): GemState | undefined {
  return site === 'port' ? world.peche : world.gemmes;
}

/** Vrai quand le site est ouvert : son repère (grotte, mini port) a été visité. */
export function mineOpen(world: Readonly<WorldState>, data: Readonly<GameData>, site: SiteId = 'mine'): boolean {
  const def = siteDef(data, site);
  return def !== undefined && world.reperes?.[def.balance.repere] === 1;
}

function ensureState(world: WorldState, def: Readonly<GemmesDef>, site: SiteId): GemState {
  let st = siteState(world, site);
  if (st === undefined) {
    st = { foreuses: [], stock: {}, rng: (world.seed ^ SEED_SALTS[site]) >>> 0, serie: 0, fuseau: 0 };
    if (site === 'port') world.peche = st;
    else world.gemmes = st;
  }
  // Une carte agrandie garde les foreuses déjà posées.
  while (st.foreuses.length < def.carte.emplacements.length) st.foreuses.push(null);
  return st;
}

export function cycleMs(t: Readonly<DrillTierDef>): number {
  const ms = Math.round(t.cycleHeures * HOUR_MS);
  return ms < 1 ? 1 : ms;
}

function count(stock: Readonly<Record<string, number>>): number {
  let n = 0;
  for (const id in stock) n += stock[id] ?? 0;
  return n;
}

function tierOf(def: Readonly<GemmesDef>, d: Readonly<DrillState>): DrillTierDef {
  const tiers = def.balance.tiers;
  return tiers[Math.min(Math.max(d.tier, 1), tiers.length) - 1]!;
}

/** Jour civil local (index) de l'instant `t`. */
function localDay(st: Readonly<GemState>, t: number): number {
  return Math.floor((t + st.fuseau * MINUTE_MS) / DAY_MS);
}

/** Phase du rythme du site à l'instant `t`, et la suivante ; null sans rythme. */
export function rhythmAt(def: Readonly<GemmesDef>, st: Readonly<GemState>, t: number): { phase: number; next: number; dansMs: number } | null {
  const r = def.balance.rythme;
  if (r === undefined || r.phases.length === 0) return null;
  const period = r.periodeMinutes * MINUTE_MS;
  const shifted = t + (st.fuseau + r.decalageMinutes) * MINUTE_MS;
  const pos = ((shifted % period) + period) % period;
  let phase = 0;
  for (let i = 0; i < r.phases.length; i += 1) if (r.phases[i]!.debut * MINUTE_MS <= pos) phase = i;
  const next = (phase + 1) % r.phases.length;
  const start = next === 0 ? period : r.phases[next]!.debut * MINUTE_MS;
  return { phase, next, dansMs: start - pos };
}

/** Événement du jour `day` (tiré par la date, la graine et le site ; imposé par l'admin). */
export function dayEvent(def: Readonly<GemmesDef>, st: Readonly<GemState>, seed: number, site: SiteId, day: number): SiteEventDef | null {
  const ev = def.balance.evenements;
  if (ev === undefined || ev.liste.length === 0) return null;
  const forced = st.evenementForce;
  if (forced !== undefined && forced.jour === day) return ev.liste.find((e) => e.id === forced.id) ?? null;
  const r = rngValue(rngAdvance((seed ^ SEED_SALTS[site] ^ Math.imul(day | 0, 0x9e3779b1)) >>> 0));
  if (r % 100 >= ev.chancePct) return null;
  return ev.liste[Math.floor(r / 100) % ev.liste.length] ?? null;
}

/** Production (%) d'un cycle qui finit à `t` : rythme × événement du jour. */
export function productionPct(def: Readonly<GemmesDef>, st: Readonly<GemState>, seed: number, site: SiteId, t: number): number {
  const rh = rhythmAt(def, st, t);
  const rhythm = rh === null ? 100 : def.balance.rythme!.phases[rh.phase]!.multPct;
  const ev = dayEvent(def, st, seed, site, localDay(st, t));
  return Math.floor((rhythm * (ev?.multPct ?? 100)) / 100);
}

/** Prises rares majorées par l'équipage (en %) ; absent : aucune. */
interface RareBoost {
  pct: number;
  ids: ReadonlySet<string>;
}

/** Poids de tirage d'une prise : base du tier × consommable × événement × équipage (≥ 1 si la base l'est). */
function weightOf(t: Readonly<DrillTierDef>, id: string, cons: Readonly<Record<string, number>> | undefined, ev: SiteEventDef | null, rare?: Readonly<RareBoost>): number {
  const base = t.gemmes[id] ?? 0;
  if (base <= 0) return 0;
  const c = cons?.[id] ?? 100;
  const e = ev !== null && ev.gemme === id ? (ev.poidsPct ?? 100) : 100;
  const w = Math.max(1, Math.floor((base * c * e) / 10_000));
  return rare !== undefined && rare.ids.has(id) ? withBonus(w, rare.pct) : w;
}

/** Une gemme tirée selon les poids (un cran du générateur). */
function roll(st: GemState, t: Readonly<DrillTierDef>, cons?: Readonly<Record<string, number>>, ev: SiteEventDef | null = null, rare?: Readonly<RareBoost>): string {
  let total = 0;
  for (const id in t.gemmes) total += weightOf(t, id, cons, ev, rare);
  st.rng = rngAdvance(st.rng);
  let r = rngValue(st.rng) % total;
  for (const id in t.gemmes) {
    r -= weightOf(t, id, cons, ev, rare);
    if (r < 0) return id;
  }
  return Object.keys(t.gemmes)[0] ?? '';
}

/** Ajoute une gemme tirée à la foreuse ; faux si elle est pleine. */
function produceOne(st: GemState, t: Readonly<DrillTierDef>, d: DrillState, cons?: Readonly<Record<string, number>>, ev: SiteEventDef | null = null, rare?: Readonly<RareBoost>): boolean {
  if (count(d.stock) >= t.capacite) return false;
  const id = roll(st, t, cons, ev, rare);
  d.stock[id] = (d.stock[id] ?? 0) + 1;
  return true;
}

function nextInt(st: GemState): number {
  st.rng = rngAdvance(st.rng);
  return rngValue(st.rng);
}

/** Une prise légendaire pas encore trouvée, tirée au hasard ; faux s'il n'en reste pas. */
function grantLegend(def: Readonly<GemmesDef>, st: GemState): boolean {
  const found = st.legendes ?? [];
  const left = (def.legendaires ?? []).filter((l) => !found.includes(l.id));
  if (left.length === 0) return false;
  (st.legendes ??= []).push(left[nextInt(st) % left.length]!.id);
  return true;
}

/** Un cycle fini à `end` : quantité selon la production (reste tiré au hasard), puis la chance légendaire. */
function produceCycle(def: Readonly<GemmesDef>, st: GemState, seed: number, site: SiteId, d: DrillState, end: number, boost: Readonly<CycleBoost>): void {
  const t = tierOf(def, d);
  // Équipage : production en % (sans bonus, le calcul est inchangé).
  const base = withBonus(t.quantite * productionPct(def, st, seed, site, end), boost.production);
  let q = Math.floor(base / 100);
  const rest = base - q * 100;
  if (rest > 0 && nextInt(st) % 100 < rest) q += 1;
  const cons = d.consommable === undefined ? undefined : def.balance.consommables?.find((c) => c.id === d.consommable)?.poids;
  const ev = dayEvent(def, st, seed, site, localDay(st, end));
  const rare = boost.rare > 0 ? { pct: boost.rare, ids: new Set(def.gemmes.filter((g) => def.raretes.findIndex((x) => x.id === g.rarete) >= RARE_RANK).map((g) => g.id)) } : undefined;
  for (let k = 0; k < q; k += 1) produceOne(st, t, d, cons, ev, rare);
  const chance = def.balance.legendaire?.chancePermille ?? 0;
  // Équipage : chance légendaire relative (en %), au cent-millième près.
  if (chance > 0 && (boost.legende > 0 ? nextInt(st) % 100_000 < chance * (100 + boost.legende) : nextInt(st) % 1000 < chance)) grantLegend(def, st);
}

/** Cycles finis jusqu'à `now` ; vrai si la foreuse a changé. Pleine, elle s'arrête : son cycle repart de `now`. */
function settleDrill(st: GemState, def: Readonly<GemmesDef>, d: DrillState, now: number, seed: number, site: SiteId, boost: Readonly<CycleBoost> = NO_BOOST): boolean {
  const t = tierOf(def, d);
  const cyc = cycleMs(t);
  let changed = false;
  // Borné : au plus un cycle par gemme de capacité tant que la production est > 0 ; sinon par le temps écoulé.
  while (count(d.stock) < t.capacite && now - d.debut >= cyc) {
    produceCycle(def, st, seed, site, d, d.debut + cyc, boost);
    d.debut += cyc;
    changed = true;
  }
  if (count(d.stock) >= t.capacite && d.debut !== now) {
    d.debut = now;
    changed = true;
  }
  return changed;
}

/** Début de la fenêtre de récolte, en minutes après minuit (heure locale). */
function windowStartMin(def: Readonly<GemmesDef>, st: Readonly<GemState>): number {
  const r = def.balance.recolte;
  return st.heureAdmin ?? r.heure * 60 + r.minute;
}

/** Jour de récolte (index) et position dans ce jour (ms depuis le début de sa fenêtre). */
export function harvestDay(def: Readonly<GemmesDef>, st: Readonly<GemState>, now: number): { day: number; offset: number; inWindow: boolean } {
  const shifted = now + st.fuseau * MINUTE_MS - windowStartMin(def, st) * MINUTE_MS;
  const day = Math.floor(shifted / DAY_MS);
  const offset = shifted - day * DAY_MS;
  return { day, offset, inWindow: offset < def.balance.recolte.fenetreMinutes * MINUTE_MS };
}

export function streakBonusPct(def: Readonly<GemmesDef>, serie: number): number {
  const s = def.balance.serie;
  return Math.min(s.bonusMaxPct, serie * s.bonusPctParJour);
}

/** Série si l'on récolte maintenant dans la fenêtre du jour `day`. */
function nextStreak(st: Readonly<GemState>, day: number): number {
  if (st.dernierJour === day) return Math.max(st.serie, 1);
  return st.serie > 0 && st.dernierJour === day - 1 ? st.serie + 1 : 1;
}

/** Série perdue si une fenêtre est passée sans récolte depuis la dernière. */
function checkStreak(def: Readonly<GemmesDef>, st: GemState, now: number): boolean {
  if (st.serie === 0 || st.dernierJour === undefined) return false;
  const { day, inWindow } = harvestDay(def, st, now);
  const missed = day > st.dernierJour + 1 || (day === st.dernierJour + 1 && !inWindow);
  if (!missed) return false;
  st.serie = 0;
  return true;
}

function readFuseau(st: GemState, fuseau: number | undefined): void {
  if (fuseau !== undefined && Number.isInteger(fuseau) && Math.abs(fuseau) <= MAX_FUSEAU) st.fuseau = fuseau;
}

/** Nouvelle commande du client dédié (prix promis au-dessus du cours). */
function newOrder(world: WorldState, data: Readonly<GameData>, def: Readonly<GemmesDef>, st: GemState, now: number): void {
  const c = def.balance.clients;
  if (c === undefined) return;
  const ids = Object.keys(c.quantites).filter((id) => def.gemmes.some((g) => g.id === id));
  if (ids.length === 0) return;
  const id = ids[nextInt(st) % ids.length]!;
  const [min, max] = c.quantites[id]!;
  const qte = min + (nextInt(st) % (max - min + 1));
  const quote = discoverItem(world, data, id);
  const cours = quote?.price ?? def.gemmes.find((g) => g.id === id)!.valeurBase;
  st.commande = { gemme: id, qte, prix: Math.max(1, Math.floor((cours * (100 + c.primePct)) / 100)), echeance: now + Math.round(c.dureeHeures * HOUR_MS) };
  delete st.prochaineCommande;
}

/** Fin de l'offre échue, et nouvelle commande quand l'attente est passée ; vrai si changé. */
function orderClock(world: WorldState, data: Readonly<GameData>, def: Readonly<GemmesDef>, st: GemState, now: number): boolean {
  const c = def.balance.clients;
  if (c === undefined) return false;
  let changed = false;
  if (st.commande !== undefined && now >= st.commande.echeance) {
    st.prochaineCommande = st.commande.echeance + Math.round(c.delaiHeures * HOUR_MS);
    delete st.commande;
    changed = true;
  }
  if (st.commande === undefined && now >= (st.prochaineCommande ?? 0)) {
    newOrder(world, data, def, st, now);
    changed = true;
  }
  return changed;
}

/** Fait avancer foreuses, série et client jusqu'à `now` (mutation). */
function settle(world: WorldState, data: Readonly<GameData>, def: Readonly<GemmesDef>, st: GemState, now: number, site: SiteId): void {
  let changed = false;
  const boost = cycleBoost(world, site);
  for (const d of st.foreuses) if (d !== null && settleDrill(st, def, d, now, world.seed, site, boost)) changed = true;
  if (checkStreak(def, st, now)) changed = true;
  if (orderClock(world, data, def, st, now)) changed = true;
  if (changed) world.revision += 1;
}

const validNow = (now: number): boolean => Number.isSafeInteger(now) && now >= 0;

export function gemClock(world: WorldState, data: Readonly<GameData>, now: number, fuseau?: number, site: SiteId = 'mine'): void {
  const def = siteDef(data, site);
  if (def === undefined || !validNow(now) || !mineOpen(world, data, site)) return;
  const fresh = siteState(world, site) === undefined;
  const st = ensureState(world, def, site);
  readFuseau(st, fuseau);
  // Cours des gemmes ouverts à l'entrée de la mine (une seule fois chacun).
  if (fresh) for (const g of def.gemmes) discoverItem(world, data, g.id);
  settle(world, data, def, st, now, site);
}

/** Mine ouverte et état prêt, sinon la raison du refus. */
function open(world: WorldState, data: Readonly<GameData>, now: number, site: SiteId): { def: GemmesDef; st: GemState } | CommandRejectReason {
  const def = siteDef(data, site);
  if (def === undefined || !mineOpen(world, data, site)) return 'locked';
  if (!validNow(now)) return 'invalidAmount';
  const st = ensureState(world, def, site);
  settle(world, data, def, st, now, site);
  return { def, st };
}

const ownedDrills = (st: Readonly<GemState>): number => st.foreuses.reduce((n, d) => n + (d === null ? 0 : 1), 0);

export function buyDrill(world: WorldState, data: Readonly<GameData>, slot: number, now: number, site: SiteId = 'mine'): CommandRejectReason | null {
  const o = open(world, data, now, site);
  if (typeof o === 'string') return o;
  const { def, st } = o;
  if (!Number.isInteger(slot) || slot < 0 || slot >= st.foreuses.length) return 'invalidAmount';
  if (st.foreuses[slot] !== null) return 'occupied';
  const base = def.balance.achat[ownedDrills(st)];
  if (base === undefined) return 'noRoom';
  const price = siteCost(world, data, base, site);
  if (world.gold < price) return 'notEnoughGold';
  world.gold -= price;
  st.foreuses[slot] = { tier: 1, debut: now, stock: {} };
  world.revision += 1;
  return null;
}

export function upgradeDrill(world: WorldState, data: Readonly<GameData>, slot: number, now: number, site: SiteId = 'mine'): CommandRejectReason | null {
  const o = open(world, data, now, site);
  if (typeof o === 'string') return o;
  const { def, st } = o;
  const d = Number.isInteger(slot) ? st.foreuses[slot] : undefined;
  if (d === undefined || d === null) return 'empty';
  const next = def.balance.tiers[d.tier];
  if (next === undefined) return 'noUpgrade';
  const cost = siteCost(world, data, next.cout, site);
  if (world.gold < cost) return 'notEnoughGold';
  world.gold -= cost;
  d.tier += 1;
  world.revision += 1;
  return null;
}

/** Vide les foreuses dans le stock ; prime et série dans la fenêtre. */
export function harvestGems(world: WorldState, data: Readonly<GameData>, now: number, fuseau?: number, site: SiteId = 'mine'): CommandRejectReason | null {
  const known = siteState(world, site);
  if (known !== undefined) readFuseau(known, fuseau);
  const o = open(world, data, now, site);
  if (typeof o === 'string') return o;
  const { st } = o;
  readFuseau(st, fuseau);
  let value = 0;
  let total = 0;
  for (const d of st.foreuses) {
    if (d === null) continue;
    const wasFull = count(d.stock) >= tierOf(o.def, d).capacite;
    for (const id in d.stock) {
      const n = d.stock[id] ?? 0;
      st.stock[id] = (st.stock[id] ?? 0) + n;
      value += n * (data.itemValues[id] ?? 0);
      total += n;
    }
    // Le consommable sert jusqu'à la récolte, même sans prise.
    delete d.consommable;
    for (const id in d.stock) if ((d.stock[id] ?? 0) > 0) (st.carnet ??= {})[id] = 1;
    d.stock = {};
    // Arrêtée pleine : son cycle repart de la récolte.
    if (wasFull) d.debut = now;
  }
  if (total === 0) return 'empty';
  payNotebook(world, o.def, st);
  const { day, inWindow } = harvestDay(o.def, st, now);
  if (inWindow) {
    st.serie = nextStreak(st, day);
    st.dernierJour = day;
    const prime = Math.floor((value * streakBonusPct(o.def, st.serie)) / 100);
    if (prime > 0) earn(world, prime);
  }
  world.revision += 1;
  return null;
}

/** Primes du carnet d'espèces : paliers atteints, puis la complétion (une fois chacun). */
function payNotebook(world: WorldState, def: Readonly<GemmesDef>, st: GemState): void {
  const c = def.balance.carnet;
  if (c === undefined) return;
  let known = 0;
  for (const id in st.carnet) if (def.gemmes.some((g) => g.id === id)) known += 1;
  let paid = st.paliers ?? 0;
  while (paid < c.paliers.length && known >= c.paliers[paid]!.especes) {
    earn(world, c.paliers[paid]!.or);
    paid += 1;
  }
  if (paid === c.paliers.length && known >= def.gemmes.length) {
    earn(world, c.completion);
    paid += 1;
  }
  st.paliers = paid;
}

/** Charge un consommable payé en or dans l'engin de `slot`. */
export function loadConsumable(world: WorldState, data: Readonly<GameData>, slot: number, id: string, now: number, site: SiteId = 'mine'): CommandRejectReason | null {
  const o = open(world, data, now, site);
  if (typeof o === 'string') return o;
  const d = Number.isInteger(slot) ? o.st.foreuses[slot] : undefined;
  if (d === undefined || d === null) return 'empty';
  const c = o.def.balance.consommables?.find((x) => x.id === id);
  if (c === undefined) return 'invalidAmount';
  if (d.consommable !== undefined) return 'occupied';
  // Un consommable gagné dans une boîte passe avant celui qu'on paierait.
  if (!takeBoxConsumable(world, site, id)) {
    if (world.gold < c.prix) return 'notEnoughGold';
    world.gold -= c.prix;
  }
  d.consommable = id;
  world.revision += 1;
  return null;
}

/** Livre la commande du client dédié depuis le stock, au prix promis. */
export function deliverGemOrder(world: WorldState, data: Readonly<GameData>, now: number, site: SiteId = 'mine'): CommandRejectReason | null {
  const o = open(world, data, now, site);
  if (typeof o === 'string') return o;
  const { def, st } = o;
  const order = st.commande;
  if (order === undefined) return 'noOrder';
  const have = st.stock[order.gemme] ?? 0;
  if (have < order.qte) return 'notEnoughItems';
  if (have === order.qte) delete st.stock[order.gemme];
  else st.stock[order.gemme] = have - order.qte;
  earn(world, withBonus(order.qte * order.prix, crewBonus(world, SITE_CREW[site].valeur)));
  delete st.commande;
  st.prochaineCommande = now + Math.round((def.balance.clients?.delaiHeures ?? 0) * HOUR_MS);
  world.revision += 1;
  return null;
}

export function sellGems(world: WorldState, data: Readonly<GameData>, gemme: string, qte: number, site: SiteId = 'mine'): CommandRejectReason | null {
  const def = siteDef(data, site);
  if (def === undefined || !mineOpen(world, data, site)) return 'locked';
  if (!Number.isInteger(qte) || qte < 1 || !def.gemmes.some((g) => g.id === gemme)) return 'invalidAmount';
  const st = ensureState(world, def, site);
  const have = st.stock[gemme] ?? 0;
  if (have < qte) return 'notEnoughItems';
  const bonus = crewBonus(world, SITE_CREW[site].valeur);
  for (let i = 0; i < qte; i += 1) sellItem(world, data, gemme, bonus);
  if (have === qte) delete st.stock[gemme];
  else st.stock[gemme] = have - qte;
  world.revision += 1;
  return null;
}

/** Outils admin de la mine (le mode admin est vérifié par l'appelant). */
export function adminGems(world: WorldState, data: Readonly<GameData>, now: number, action: Readonly<AdminGemsAction>, fuseau?: number, site: SiteId = 'mine'): CommandRejectReason | null {
  const known = siteState(world, site);
  if (known !== undefined) readFuseau(known, fuseau);
  const o = open(world, data, now, site);
  if (typeof o === 'string') return o;
  const { st } = o;
  readFuseau(st, fuseau);
  const drills = st.foreuses.filter((d): d is DrillState => d !== null);
  const def = (d: DrillState): Readonly<Record<string, number>> | undefined => (d.consommable === undefined ? undefined : o.def.balance.consommables?.find((c) => c.id === d.consommable)?.poids);
  switch (action.kind) {
    case 'donner': {
      if (!o.def.gemmes.some((g) => g.id === action.gemme) || !Number.isInteger(action.qte) || action.qte < 1 || action.qte > ADMIN_MAX_QTE) return 'invalidAmount';
      st.stock[action.gemme] = (st.stock[action.gemme] ?? 0) + action.qte;
      discoverItem(world, data, action.gemme);
      break;
    }
    case 'cycle':
      if (drills.length === 0) return 'empty';
      for (const d of drills) d.debut = Math.min(d.debut, now - cycleMs(tierOf(o.def, d)));
      settle(world, data, o.def, st, now, site);
      break;
    case 'remplir':
      if (drills.length === 0) return 'empty';
      for (const d of drills) {
        const t = tierOf(o.def, d);
        while (produceOne(st, t, d, def(d)));
        d.debut = now;
      }
      break;
    case 'avancer': {
      if (!Number.isFinite(action.heures) || action.heures <= 0 || action.heures > ADMIN_MAX_HOURS) return 'invalidAmount';
      const ms = Math.round(action.heures * HOUR_MS);
      for (const d of drills) d.debut -= ms;
      settle(world, data, o.def, st, now, site);
      break;
    }
    case 'serie': {
      if (!Number.isInteger(action.jours) || action.jours < 0 || action.jours > ADMIN_MAX_QTE) return 'invalidAmount';
      st.serie = action.jours;
      if (action.jours === 0) delete st.dernierJour;
      else {
        // Comptée jusqu'à hier : la récolte du jour la prolonge (déjà faite si la fenêtre est passée).
        const { day, inWindow } = harvestDay(o.def, st, now);
        st.dernierJour = inWindow ? day - 1 : day;
      }
      break;
    }
    case 'heureMaintenant':
      st.heureAdmin = Math.floor((((now + st.fuseau * MINUTE_MS) % DAY_MS) + DAY_MS) % DAY_MS / MINUTE_MS);
      break;
    case 'tier': {
      const tiers = o.def.balance.tiers.length;
      if (!Number.isInteger(action.slot) || action.slot < 0 || action.slot >= st.foreuses.length || !Number.isInteger(action.tier) || action.tier < 1 || action.tier > tiers) return 'invalidAmount';
      const d = st.foreuses[action.slot];
      st.foreuses[action.slot] = { tier: action.tier, debut: d?.debut ?? now, stock: d?.stock ?? {}, ...(d?.consommable !== undefined ? { consommable: d.consommable } : {}) };
      break;
    }
    case 'evenement': {
      const list = o.def.balance.evenements?.liste ?? [];
      if (list.length === 0) return 'empty';
      const day = localDay(st, now);
      const current = dayEvent(o.def, st, world.seed, site, day);
      const next = list[current === null ? 0 : (list.indexOf(current) + 1) % list.length]!;
      st.evenementForce = { jour: day, id: next.id };
      break;
    }
    case 'commande':
      if (o.def.balance.clients === undefined) return 'empty';
      newOrder(world, data, o.def, st, now);
      break;
    case 'legende':
      if (!grantLegend(o.def, st)) return 'empty';
      break;
  }
  world.revision += 1;
  return null;
}

function clock(ms: number): string {
  const m = Math.floor(ms / MINUTE_MS);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Ce que montre l'écran de la mine à l'heure `now` (lecture seule : le monde
 * n'est pas modifié, les cycles en attente sont seulement comptés).
 */
export function mineView(world: Readonly<WorldState>, data: Readonly<GameData>, now: number, fuseau = 0, site: SiteId = 'mine'): MineView {
  const def = siteDef(data, site);
  const closed: MineView = {
    ouverte: false, slots: [], stock: [], serie: 0, bonusPct: 0, dansFenetre: false, avantFenetreMs: 0, finFenetreMs: 0, heure: '', aRecolter: 0,
    rythme: null, evenement: null, consommables: [], carnet: { trouvees: 0, total: 0, prochain: null }, legendes: { trouvees: 0, total: 0 }, commande: null,
  };
  if (def === undefined || !mineOpen(world, data, site)) return closed;
  const st: GemState = siteState(world, site) ?? { foreuses: [], stock: {}, rng: 0, serie: 0, fuseau };
  const view: GemState = { ...st, fuseau: Number.isInteger(fuseau) ? fuseau : st.fuseau };
  const bal = def.balance;
  const owned = ownedDrills(st);
  let ready = 0;
  const slots = def.carte.emplacements.map((_, slot) => {
    const d = st.foreuses[slot] ?? null;
    if (d === null) {
      return { slot, tier: 0, nom: def.textes.libre, icone: def.textes.libreIcone, stock: 0, capacite: 0, consommable: null, restantMs: null, cycleMs: 0, prix: bal.achat[owned] === undefined ? null : siteCost(world, data, bal.achat[owned]!, site) };
    }
    const t = tierOf(def, d);
    const cyc = cycleMs(t);
    const elapsed = Math.max(0, now - d.debut);
    // Cycles finis mais pas encore reçus par l'horloge : comptés au plus juste (quantité, capacité).
    const pending = Math.floor(elapsed / cyc) * t.quantite;
    const n = Math.min(t.capacite, count(d.stock) + pending);
    ready += n;
    const full = n >= t.capacite;
    const cons = d.consommable === undefined ? null : (bal.consommables?.find((c) => c.id === d.consommable)?.nom ?? d.consommable);
    return { slot, tier: d.tier, nom: t.nom, icone: t.icone, stock: n, capacite: t.capacite, consommable: cons, restantMs: full ? null : cyc - (elapsed % cyc), cycleMs: cyc, prix: bal.tiers[d.tier] === undefined ? null : siteCost(world, data, bal.tiers[d.tier]!.cout, site) };
  });
  const stock = def.gemmes.map((g) => {
    const q = world.market.quotes[g.id];
    const price = q?.price ?? quotePrice(g.valeurBase, 1000, 0, data.balance.market);
    return { id: g.id, nom: g.nom, icone: g.icone, rarete: g.rarete, couleur: def.raretes.find((r) => r.id === g.rarete)?.couleur ?? '#ffffff', n: st.stock[g.id] ?? 0, prix: price };
  });
  const { day, offset, inWindow } = harvestDay(def, view, now);
  const windowMs = bal.recolte.fenetreMinutes * MINUTE_MS;
  // Série vue à l'heure de l'écran : perdue si une fenêtre a été manquée.
  const lost = st.serie > 0 && st.dernierJour !== undefined && (day > st.dernierJour + 1 || (day === st.dernierJour + 1 && !inWindow));
  const serie = lost ? 0 : st.serie;
  const rh = rhythmAt(def, view, now);
  const ev = dayEvent(def, view, world.seed, site, localDay(view, now));
  const species = def.gemmes.filter((g) => st.carnet?.[g.id] === 1).length;
  const paliers = bal.carnet?.paliers ?? [];
  const paid = st.paliers ?? 0;
  const order = st.commande;
  const client = bal.clients;
  const orderGem = order === undefined ? undefined : def.gemmes.find((g) => g.id === order.gemme);
  return {
    ouverte: true,
    slots,
    stock,
    serie,
    bonusPct: inWindow ? streakBonusPct(def, nextStreak({ ...view, serie }, day)) : 0,
    dansFenetre: inWindow,
    avantFenetreMs: inWindow ? 0 : DAY_MS - offset,
    finFenetreMs: inWindow ? windowMs - offset : 0,
    heure: clock(windowStartMin(def, view) * MINUTE_MS),
    aRecolter: ready,
    rythme: rh === null ? null : {
      titre: bal.rythme!.nom,
      phase: bal.rythme!.phases[rh.phase]!.nom,
      multPct: bal.rythme!.phases[rh.phase]!.multPct,
      suivante: bal.rythme!.phases[rh.next]!.nom,
      dansMs: rh.dansMs,
    },
    evenement: ev === null ? null : { titre: ev.titre, multPct: ev.multPct },
    consommables: (bal.consommables ?? []).map((c) => ({ id: c.id, nom: c.nom, icone: c.icone, prix: c.prix })),
    carnet: {
      trouvees: species,
      total: bal.carnet === undefined ? 0 : def.gemmes.length,
      prochain: bal.carnet === undefined ? null : (paliers[paid] ?? (paid === paliers.length ? { especes: def.gemmes.length, or: bal.carnet.completion } : null)),
    },
    legendes: { trouvees: st.legendes?.length ?? 0, total: def.legendaires?.length ?? 0 },
    commande: order === undefined || client === undefined || orderGem === undefined || now >= order.echeance ? null : {
      client: client.nom,
      icone: client.icone,
      gemme: order.gemme,
      nom: orderGem.nom,
      gemmeIcone: orderGem.icone,
      qte: order.qte,
      prix: order.prix,
      cours: world.market.quotes[order.gemme]?.price ?? orderGem.valeurBase,
      stock: st.stock[order.gemme] ?? 0,
      restantMs: order.echeance - now,
    },
  };
}
