/**
 * Boîtes : tirage pur et déterministe du butin (src/sim/rng.ts). Le résultat est
 * décidé ici, avant toute animation ; l'application du butin viendra ensuite.
 * Les taux affichés (`boxRates`) sont calculés depuis data/balance/boites.json.
 */
import { BOX_CATEGORIES } from '../core/types';
import type { BoxView, BoxBalance, BoxCategory, BoxDrop, BoxState, BoxTierBalance, BoxTierDef, CommandRejectReason, GameData, WorldState } from '../core/types';
import { grantCharacter } from './equipage';
import { rngAdvance, rngValue } from './rng';

/** Sépare la suite des boîtes des autres générateurs du monde. */
const BOX_SEED_SALT = 0xb01735c1;
const TWO_32 = 0x100000000;

function state(world: WorldState): BoxState {
  return (world.boites ??= { rng: (world.seed ^ BOX_SEED_SALT) >>> 0, pitie: 0, inventaire: {}, consommables: {}, fragments: {} });
}

/** Réel dans [0, 1[ ; fait avancer l'état. */
function nextUnit(s: BoxState): number {
  s.rng = rngAdvance(s.rng);
  return rngValue(s.rng) / TWO_32;
}

function nextInt(s: BoxState, [min, max]: readonly [number, number]): number {
  return min + Math.floor(nextUnit(s) * (max - min + 1));
}

export function boxTier(data: Readonly<GameData>, id: string): { def: BoxTierDef; bal: BoxTierBalance } | undefined {
  const def = data.boites?.find((t) => t.id === id);
  const bal = data.boitesBalance?.paliers[id];
  return def !== undefined && bal !== undefined ? { def, bal } : undefined;
}

interface Pools {
  objets: string[];
  pieces: string[];
  consommables: Array<{ site: 'mine' | 'port'; id: string }>;
  fragments: string[];
}

/** Ce qui peut être tiré pour ce palier (ordre stable : déterminisme). */
function pools(data: Readonly<GameData>, bal: Readonly<BoxTierBalance>): Pools {
  const objets = data.items
    .filter((i) => (data.itemValues[i.id] ?? 0) > 0 && (data.itemValues[i.id] ?? 0) <= bal.objets.valeurMax)
    .map((i) => i.id)
    .sort();
  const consommables: Pools['consommables'] = [];
  for (const c of data.gemmes?.balance.consommables ?? []) consommables.push({ site: 'mine', id: c.id });
  for (const c of data.peche?.balance.consommables ?? []) consommables.push({ site: 'port', id: c.id });
  return { objets, pieces: (data.pieces ?? []).map((p) => p.id), consommables, fragments: data.research.map((r) => r.id) };
}

/** Poids effectifs des catégories : une catégorie sans contenu tirable vaut 0 ; la pitié relève « personnage ». */
function weights(data: Readonly<GameData>, bal: Readonly<BoxTierBalance>, pity: number, pool: Pools): Record<BoxCategory, number> {
  const w = { ...bal.categories };
  if (pool.objets.length === 0) w.objets = 0;
  if (pool.pieces.length === 0) w.pieces = 0;
  if (pool.consommables.length === 0) w.consommables = 0;
  if (pool.fragments.length === 0) w.fragments = 0;
  if ((data.personnages ?? []).length === 0) w.personnage = 0;
  else {
    const p = (data.boitesBalance as BoxBalance).pitie;
    w.personnage += Math.max(0, pity - p.seuil) * p.hausse;
  }
  return w;
}

/**
 * Taux d'obtention (0..1) de chaque catégorie pour un tirage du palier, à pitié donnée.
 * Source unique de l'affichage : jamais écrits à la main.
 */
export function boxRates(world: Readonly<WorldState>, data: Readonly<GameData>, tierId: string, pity = world.boites?.pitie ?? 0): Record<BoxCategory, number> | undefined {
  const t = boxTier(data, tierId);
  if (t === undefined) return undefined;
  const w = weights(data, t.bal, pity, pools(data, t.bal));
  const total = BOX_CATEGORIES.reduce((n, k) => n + w[k], 0);
  const out = {} as Record<BoxCategory, number>;
  for (const k of BOX_CATEGORIES) out[k] = total > 0 ? w[k] / total : 0;
  return out;
}

/** Palier tiré au hasard selon les poids de data/boites.json (source de boîtes, plus tard). */
export function pickBoxTier(world: WorldState, data: Readonly<GameData>): string | undefined {
  const tiers = data.boites ?? [];
  const total = tiers.reduce((n, t) => n + t.poids, 0);
  if (total <= 0) return undefined;
  let r = nextUnit(state(world)) * total;
  for (const t of tiers) {
    if (r < t.poids) return t.id;
    r -= t.poids;
  }
  return tiers[tiers.length - 1]?.id;
}

function pick<T>(s: BoxState, list: readonly T[]): T {
  return list[Math.floor(nextUnit(s) * list.length)] as T;
}

function drawOne(world: WorldState, data: Readonly<GameData>, bal: Readonly<BoxTierBalance>, pool: Pools, forced: boolean): BoxDrop {
  const s = state(world);
  const w = weights(data, bal, s.pitie, pool);
  let category: BoxCategory = 'or';
  if (forced && w.personnage > 0) category = 'personnage';
  else {
    const total = BOX_CATEGORIES.reduce((n, k) => n + w[k], 0);
    let r = nextUnit(s) * total;
    for (const k of BOX_CATEGORIES) {
      if (w[k] > 0 && r < w[k]) {
        category = k;
        break;
      }
      r -= w[k];
    }
  }
  switch (category) {
    case 'objets':
      return { categorie: 'objets', id: pick(s, pool.objets), quantite: nextInt(s, bal.objets.quantite) };
    case 'pieces':
      return { categorie: 'pieces', id: pick(s, pool.pieces), quantite: nextInt(s, bal.pieces.quantite) };
    case 'consommables': {
      const c = pick(s, pool.consommables);
      return { categorie: 'consommables', site: c.site, id: c.id, quantite: nextInt(s, bal.consommables.quantite) };
    }
    case 'fragments':
      return { categorie: 'fragments', recherche: pick(s, pool.fragments), pct: nextInt(s, bal.fragments.reduction) };
    case 'personnage': {
      // Tiré parmi tous les personnages, selon le poids de leur rareté (les possédés donnent des doublons).
      const poids = data.boitesBalance!.personnages.poidsRarete;
      const list = data.personnages ?? [];
      let r = nextUnit(s) * list.reduce((n, c) => n + (poids[c.rarete] ?? 0), 0);
      let id = list[list.length - 1]!.id;
      for (const c of list) {
        const pw = poids[c.rarete] ?? 0;
        if (pw > 0 && r < pw) {
          id = c.id;
          break;
        }
        r -= pw;
      }
      return { categorie: 'personnage', id, fragments: nextInt(s, bal.personnage.fragments) };
    }
    default:
      return { categorie: 'or', quantite: nextInt(s, bal.or) };
  }
}

/**
 * Ouvre une boîte du palier : renvoie le butin (ne le donne pas). Fait avancer le
 * générateur et la pitié du monde. Pitié : chaque ouverture sans personnage la
 * monte ; la `garantie`-ième ouverture donne des fragments de personnage.
 * Aucun tirage : palier inconnu ou boîtes absentes des données.
 */
export function rollBox(world: WorldState, data: Readonly<GameData>, tierId: string): BoxDrop[] | undefined {
  const t = boxTier(data, tierId);
  if (t === undefined || data.boitesBalance === undefined) return undefined;
  const s = state(world);
  const pool = pools(data, t.bal);
  const n = nextInt(s, t.def.tirages);
  const guaranteed = s.pitie + 1 >= data.boitesBalance.pitie.garantie;
  const drops: BoxDrop[] = [];
  for (let i = 0; i < n; i += 1) drops.push(drawOne(world, data, t.bal, pool, guaranteed && i === 0));
  s.pitie = drops.some((d) => d.categorie === 'personnage') ? 0 : s.pitie + 1;
  return drops;
}

// ---------------------------------------------------------------------------
// Inventaire, ouverture, boîtes gratuites, application du butin
// ---------------------------------------------------------------------------

const HOUR_MS = 3_600_000;

/** Ajoute `n` boîtes du palier à l'inventaire. */
function addBoxes(world: WorldState, palier: string, n: number): void {
  const inv = state(world).inventaire;
  inv[palier] = (inv[palier] ?? 0) + n;
}

/** Source de jeu : donne une boîte du palier (faux si le palier est inconnu). */
export function awardBox(world: WorldState, data: Readonly<GameData>, palier: string | undefined, count = 1): boolean {
  if (palier === undefined || palier === '' || boxTier(data, palier) === undefined) return false;
  addBoxes(world, palier, count);
  world.revision += 1;
  return true;
}

/** Admin : donne des boîtes. */
export function grantBox(world: WorldState, data: Readonly<GameData>, palier: string, count: number): CommandRejectReason | null {
  if (world.admin === undefined) return 'adminDisabled';
  if (boxTier(data, palier) === undefined) return 'notAvailable';
  if (!Number.isInteger(count) || count < 1 || count > 1000) return 'invalidAmount';
  addBoxes(world, palier, count);
  world.revision += 1;
  return null;
}

/**
 * Fragments d'un personnage : réunis jusqu'au nombre requis par sa rareté, ils
 * l'assemblent (grantCharacter) ; le surplus, et tout fragment d'un personnage
 * déjà possédé, réduit le coût de reroll de ce personnage.
 */
function addCharacterFragments(world: WorldState, data: Readonly<GameData>, id: string, n: number): void {
  const bal = data.boitesBalance!.personnages;
  const def = data.personnages?.find((c) => c.id === id);
  if (def === undefined) return;
  const s = state(world);
  let extra = n;
  if (world.crew?.possedes[id] === undefined) {
    const need = bal.requis[def.rarete] ?? 1;
    const have = (s.fragments[id] ?? 0) + n;
    if (have < need) {
      s.fragments[id] = have;
      return;
    }
    delete s.fragments[id];
    extra = have - need;
    if (grantCharacter(world, data, id) !== null) return;
  }
  const member = world.crew?.possedes[id];
  if (member !== undefined && extra > 0) member.remise = Math.min(bal.plafondRemisePct, (member.remise ?? 0) + extra * bal.remisePctParFragment);
}

/** Donne le butin au monde. */
function applyDrops(world: WorldState, data: Readonly<GameData>, drops: readonly BoxDrop[]): void {
  const s = state(world);
  for (const d of drops) {
    switch (d.categorie) {
      case 'or':
        world.gold += d.quantite;
        break;
      case 'objets': {
        const reserve = (world.reserve ??= {});
        reserve[d.id] = (reserve[d.id] ?? 0) + d.quantite;
        break;
      }
      case 'pieces': {
        const pieces = (world.pieces ??= {});
        pieces[d.id] = (pieces[d.id] ?? 0) + d.quantite;
        break;
      }
      case 'consommables': {
        const key = `${d.site}/${d.id}`;
        s.consommables[key] = (s.consommables[key] ?? 0) + d.quantite;
        break;
      }
      case 'fragments': {
        const fragments = (world.fragments ??= {});
        fragments[d.recherche] = Math.min(99, (fragments[d.recherche] ?? 0) + d.pct);
        break;
      }
      case 'personnage':
        addCharacterFragments(world, data, d.id, d.fragments);
        break;
    }
  }
  world.revision += 1;
}

/** Consomme un consommable gagné dans une boîte (la mine et le port s'en servent avant d'en payer un). */
export function takeBoxConsumable(world: WorldState, site: 'mine' | 'port', id: string): boolean {
  const stock = world.boites?.consommables;
  const key = `${site}/${id}`;
  const have = stock?.[key] ?? 0;
  if (stock === undefined || have < 1) return false;
  if (have === 1) delete stock[key];
  else stock[key] = have - 1;
  return true;
}

function finishOpening(world: WorldState, data: Readonly<GameData>): void {
  const s = state(world);
  const o = s.ouverture;
  if (o === undefined) return;
  delete s.ouverture;
  applyDrops(world, data, o.drops);
  s.dernier = { palier: o.palier, drops: o.drops };
}

/**
 * Ouvre une boîte de l'inventaire. Le butin est tiré maintenant (avant toute
 * animation), donné à la fin du délai du palier ; délai nul : tout de suite.
 */
export function openBox(world: WorldState, data: Readonly<GameData>, palier: string, now: number): CommandRejectReason | null {
  const t = boxTier(data, palier);
  if (t === undefined || !Number.isSafeInteger(now) || now < 0) return 'notAvailable';
  const s = state(world);
  if (s.ouverture !== undefined) return 'occupied';
  if ((s.inventaire[palier] ?? 0) < 1) return 'notEnoughItems';
  const drops = rollBox(world, data, palier);
  if (drops === undefined) return 'notAvailable';
  if (s.inventaire[palier] === 1) delete s.inventaire[palier];
  else s.inventaire[palier]! -= 1;
  s.ouverture = { palier, fin: now + t.def.delai * 1000, drops };
  if (t.def.delai === 0) finishOpening(world, data);
  world.revision += 1;
  return null;
}

/**
 * Horloge des boîtes (heure réelle) : termine l'ouverture échue, même fermée entre
 * temps, et cumule une boîte gratuite par période, jusqu'au plafond des données.
 */
export function boxClock(world: WorldState, data: Readonly<GameData>, now: number): void {
  const bal = data.boitesBalance;
  if (bal === undefined || !Number.isSafeInteger(now) || now < 0) return;
  const s = world.boites;
  if (s?.ouverture !== undefined && now >= s.ouverture.fin) finishOpening(world, data);
  const period = bal.gratuite.heures * HOUR_MS;
  const st = state(world);
  const free = st.gratuit;
  if (free === undefined) {
    // Première fois : une boîte offerte tout de suite, le minuteur démarre.
    st.gratuit = { depuis: now, disponibles: 1 };
    world.revision += 1;
    return;
  }
  if (now < free.depuis) {
    free.depuis = now;
    return;
  }
  if (free.disponibles >= bal.gratuite.plafond) {
    free.depuis = now;
    return;
  }
  const k = Math.floor((now - free.depuis) / period);
  if (k < 1) return;
  const given = Math.min(k, bal.gratuite.plafond - free.disponibles);
  free.disponibles += given;
  free.depuis = free.disponibles >= bal.gratuite.plafond ? now : free.depuis + k * period;
  world.revision += 1;
}

/** Prend les boîtes gratuites en attente. */
export function claimFreeBox(world: WorldState, data: Readonly<GameData>): CommandRejectReason | null {
  if (data.boitesBalance === undefined) return 'notAvailable';
  const free = world.boites?.gratuit;
  if (free === undefined || free.disponibles < 1) return 'empty';
  addBoxes(world, data.boitesBalance.gratuite.palier, free.disponibles);
  free.disponibles = 0;
  world.revision += 1;
  return null;
}

/** Vue de l'écran des boîtes : taux calculés depuis les données, jamais écrits à la main. */
export function boxView(world: Readonly<WorldState>, data: Readonly<GameData>): BoxView {
  const bal = data.boitesBalance;
  const b = world.boites;
  const free = b?.gratuit;
  const paliers = (data.boites ?? []).map((t) => ({
    id: t.id,
    nom: t.nom,
    icone: t.icone,
    couleur: t.couleur,
    delai: t.delai,
    tirages: t.tirages,
    possedees: b?.inventaire[t.id] ?? 0,
    taux: boxRates(world, data, t.id)!,
  }));
  return {
    paliers,
    pitie: { actuelle: b?.pitie ?? 0, seuil: bal?.pitie.seuil ?? 0, garantie: bal?.pitie.garantie ?? 0 },
    ouverture: b?.ouverture === undefined ? null : { palier: b.ouverture.palier, fin: b.ouverture.fin },
    dernier: b?.dernier ?? null,
    gratuit: {
      disponibles: free?.disponibles ?? 0,
      plafond: bal?.gratuite.plafond ?? 0,
      palier: bal?.gratuite.palier ?? '',
      prochaine: free === undefined || bal === undefined || free.disponibles >= bal.gratuite.plafond ? null : free.depuis + bal.gratuite.heures * HOUR_MS,
    },
  };
}
