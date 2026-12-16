/**
 * Boîtes : tirage pur et déterministe du butin (src/sim/rng.ts). Le résultat est
 * décidé ici, avant toute animation ; l'application du butin viendra ensuite.
 * Les taux affichés (`boxRates`) sont calculés depuis data/balance/boites.json.
 */
import { BOX_CATEGORIES } from '../core/types';
import type { BoxBalance, BoxCategory, BoxDrop, BoxState, BoxTierBalance, BoxTierDef, GameData, WorldState } from '../core/types';
import { rngAdvance, rngValue } from './rng';

/** Sépare la suite des boîtes des autres générateurs du monde. */
const BOX_SEED_SALT = 0xb01735c1;
const TWO_32 = 0x100000000;

function state(world: WorldState): BoxState {
  return (world.boites ??= { rng: (world.seed ^ BOX_SEED_SALT) >>> 0, pitie: 0 });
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

/** Personnages pas encore obtenus (ordre du fichier). */
function unownedCharacters(world: Readonly<WorldState>, data: Readonly<GameData>): string[] {
  return (data.personnages ?? []).filter((c) => world.crew?.possedes[c.id] === undefined).map((c) => c.id);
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
function weights(world: Readonly<WorldState>, data: Readonly<GameData>, bal: Readonly<BoxTierBalance>, pity: number, pool: Pools, picked: ReadonlySet<string>): Record<BoxCategory, number> {
  const w = { ...bal.categories };
  if (pool.objets.length === 0) w.objets = 0;
  if (pool.pieces.length === 0) w.pieces = 0;
  if (pool.consommables.length === 0) w.consommables = 0;
  if (pool.fragments.length === 0) w.fragments = 0;
  const free = unownedCharacters(world, data).filter((id) => !picked.has(id));
  if (free.length === 0) w.personnage = 0;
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
  const w = weights(world, data, t.bal, pity, pools(data, t.bal), new Set());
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

function drawOne(world: WorldState, data: Readonly<GameData>, bal: Readonly<BoxTierBalance>, pool: Pools, picked: Set<string>, forced: boolean): BoxDrop {
  const s = state(world);
  const w = weights(world, data, bal, s.pitie, pool, picked);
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
      const id = pick(s, unownedCharacters(world, data).filter((c) => !picked.has(c)));
      picked.add(id);
      return { categorie: 'personnage', id };
    }
    default:
      return { categorie: 'or', quantite: nextInt(s, bal.or) };
  }
}

/**
 * Ouvre une boîte du palier : renvoie le butin (ne le donne pas). Fait avancer le
 * générateur et la pitié du monde. Pitié : chaque ouverture sans personnage la
 * monte ; la `garantie`-ième ouverture donne un personnage (s'il en reste).
 * Aucun tirage : palier inconnu ou boîtes absentes des données.
 */
export function rollBox(world: WorldState, data: Readonly<GameData>, tierId: string): BoxDrop[] | undefined {
  const t = boxTier(data, tierId);
  if (t === undefined || data.boitesBalance === undefined) return undefined;
  const s = state(world);
  const pool = pools(data, t.bal);
  const n = nextInt(s, t.def.tirages);
  const guaranteed = s.pitie + 1 >= data.boitesBalance.pitie.garantie;
  const picked = new Set<string>();
  const drops: BoxDrop[] = [];
  for (let i = 0; i < n; i += 1) drops.push(drawOne(world, data, t.bal, pool, picked, guaranteed && i === 0 && !drops.some((d) => d.categorie === 'personnage')));
  s.pitie = drops.some((d) => d.categorie === 'personnage') ? 0 : s.pitie + 1;
  return drops;
}
