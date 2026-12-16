/**
 * Domaine rendu : roulette d'ouverture des boîtes — partie pure (sans Pixi).
 * Construit la bande de tuiles qui défile jusqu'au lot DÉJÀ tiré par la simulation
 * (la roulette n'invente rien : elle montre), avec des presque-ratés, et fournit
 * les courbes de décélération (machine qui perd sa pression) et d'aiguille.
 * Déterministe : le décor de la bande vient d'un hachage du lot, pas de la sim.
 *
 * N'importe que des types de ../core/types.
 */
import { CREW_RARETES } from '../core/types';
import type { BoxDrop, BoxRouletteBalance, GameData } from '../core/types';
import { parseColor } from './color';

/** Une tuile de la bande. */
export interface RouletteTile {
  /** Emoji des données (image via data/sprites.json `symbols`, sinon le symbole lui-même). */
  icone: string;
  /** Court texte sous l'icône (quantité). */
  label: string;
  /** Nom complet, montré une fois la roulette arrêtée. */
  nom: string;
  /** Rang de rareté (0 = commun). */
  rang: number;
  couleur: number;
}

/** Une roulette : un lot du butin. */
export interface RouletteSpin {
  tiles: RouletteTile[];
  /** Index de la tuile sur laquelle la bande s'arrête (le lot gagné). */
  stop: number;
  dureeMs: number;
  pauseMs: number;
  /** Version courte : lot commun. */
  courte: boolean;
  /** Tuiles visibles dans la fenêtre (impair, data/balance/boites.json). */
  visibles: number;
}

const GREY = 0xb8bcc2;

/** Hachage entier (0..1) : décor stable d'une ouverture à l'autre. */
export function hashUnit(...parts: ReadonlyArray<number | string>): number {
  let h = 2166136261 >>> 0;
  for (const p of parts) {
    const s = String(p);
    for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    h = Math.imul(h ^ 0x9e37, 16777619) >>> 0;
  }
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return h / 0x100000000;
}

function rankOf(rarete: string): number {
  return Math.max(0, (CREW_RARETES as readonly string[]).indexOf(rarete));
}

function colorOf(data: Readonly<GameData>, rarete: string): number {
  return parseColor(data.equipage?.raretes[rarete as (typeof CREW_RARETES)[number]]?.couleur, GREY);
}

/** Apparence d'un lot (icône, texte, rareté) tirée des données : rien d'écrit à la main côté équilibrage. */
export function dropLook(d: Readonly<BoxDrop>, data: Readonly<GameData>): RouletteTile {
  const bal = data.boitesBalance!.roulette;
  const tile = (icone: string, label: string, nom: string, rarete: string): RouletteTile => ({ icone, label, nom, rang: rankOf(rarete), couleur: colorOf(data, rarete) });
  switch (d.categorie) {
    case 'or':
      return tile('💰', `+${d.quantite.toLocaleString('fr-FR')}`, `${d.quantite.toLocaleString('fr-FR')} or`, bal.rarete.or);
    case 'objets': {
      const i = data.items.find((x) => x.id === d.id);
      return tile(i?.emoji ?? '📦', `×${d.quantite}`, `${d.quantite} × ${i?.name ?? d.id}`, bal.rarete.objets);
    }
    case 'pieces': {
      const p = data.pieces?.find((x) => x.id === d.id);
      return tile(p?.icone ?? '🔩', `×${d.quantite}`, `${d.quantite} × ${p?.nom ?? d.id}`, bal.rarete.pieces);
    }
    case 'consommables': {
      const c = (d.site === 'mine' ? data.gemmes : data.peche)?.balance.consommables?.find((x) => x.id === d.id);
      return tile(c?.icone ?? '🧪', `×${d.quantite}`, `${d.quantite} × ${c?.nom ?? d.id}`, bal.rarete.consommables);
    }
    case 'fragments':
      return tile('📜', `−${d.pct} %`, `Fragment de plan −${d.pct} %`, bal.rarete.fragments);
    case 'personnage': {
      const c = data.personnages?.find((x) => x.id === d.id);
      return tile(c?.emoji ?? '🧑‍✈️', `${d.fragments} fr.`, `${d.fragments} fragment${d.fragments > 1 ? 's' : ''} · ${c?.nom ?? d.id}`, c?.rarete ?? 'commun');
    }
  }
}

/** Tuiles de décor : un échantillon de tout ce que les boîtes peuvent donner. */
export function fillerPool(data: Readonly<GameData>): RouletteTile[] {
  const bal = data.boitesBalance!.roulette;
  const out: RouletteTile[] = [dropLook({ categorie: 'or', quantite: 100 }, data)];
  const it = data.items.find((i) => i.emoji !== undefined);
  if (it !== undefined) out.push(dropLook({ categorie: 'objets', id: it.id, quantite: 5 }, data));
  for (const p of data.pieces ?? []) out.push(dropLook({ categorie: 'pieces', id: p.id, quantite: 1 }, data));
  for (const c of data.gemmes?.balance.consommables ?? []) out.push(dropLook({ categorie: 'consommables', site: 'mine', id: c.id, quantite: 1 }, data));
  for (const c of data.peche?.balance.consommables ?? []) out.push(dropLook({ categorie: 'consommables', site: 'port', id: c.id, quantite: 1 }, data));
  out.push(dropLook({ categorie: 'fragments', recherche: data.research[0]?.id ?? '', pct: 1 }, data));
  for (const c of data.personnages ?? []) out.push(dropLook({ categorie: 'personnage', id: c.id, fragments: 1 }, data));
  // Le décor ne doit jamais être plus fréquent qu'un lot commun : on répète les communs.
  const commons = out.filter((t) => t.rang <= rankOf(bal.courteJusqua));
  return [...out, ...commons, ...commons];
}

/**
 * Bande d'un lot : tuiles de décor, le lot gagné à `stop`, et `presque` tuiles
 * voisines plus rares que lui (presque-ratés) quand c'est possible.
 */
export function buildSpin(drop: Readonly<BoxDrop>, index: number, palier: string, data: Readonly<GameData>): RouletteSpin {
  const bal: BoxRouletteBalance = data.boitesBalance!.roulette;
  const target = dropLook(drop, data);
  const courte = target.rang <= rankOf(bal.courteJusqua);
  const distance = courte ? bal.distanceCourte : bal.distanceLongue;
  const half = (bal.tuilesVisibles - 1) / 2;
  const stop = distance;
  const pool = fillerPool(data);
  const tiles: RouletteTile[] = [];
  for (let i = 0; i < stop + half + 1; i += 1) {
    let k = Math.floor(hashUnit(palier, index, i, target.nom) * pool.length);
    // Pas deux tuiles identiques côte à côte.
    if (i > 0 && pool[k]!.nom === tiles[i - 1]!.nom) k = (k + 1) % pool.length;
    tiles.push(pool[k]!);
  }
  tiles[stop] = target;
  // Presque-ratés : un meilleur lot juste avant (et après) l'arrêt.
  const better = pool.filter((t) => t.rang > target.rang);
  const top = pool.filter((t) => t.rang === Math.max(...pool.map((x) => x.rang)));
  const near = better.length > 0 ? better : top;
  const slots = [stop - 1, stop + 1].slice(0, bal.presque);
  slots.forEach((s, n) => {
    if (s < 0 || s >= tiles.length) return;
    tiles[s] = near[Math.floor(hashUnit(palier, index, 'presque', n) * near.length)]!;
  });
  return { tiles, stop, dureeMs: courte ? bal.dureeCourteMs : bal.dureeLongueMs, pauseMs: courte ? bal.pauseCourteMs : bal.pauseLongueMs, courte, visibles: bal.tuilesVisibles };
}

/** Une roulette par lot du butin, dans l'ordre. */
export function buildSpins(drops: readonly BoxDrop[], palier: string, data: Readonly<GameData>): RouletteSpin[] {
  if (data.boitesBalance === undefined) return [];
  return drops.map((d, i) => buildSpin(d, i, palier, data));
}

/** Exposant de la décélération : plus grand = freine plus tôt et rampe plus longtemps. */
const DECEL = 3.4;

/** Avancement de la bande [0, 1] à l'instant normalisé u [0, 1] : ralentit comme une machine qui perd sa pression. */
export function progress(u: number): number {
  const c = Math.min(1, Math.max(0, u));
  return 1 - Math.pow(1 - c, DECEL);
}

/** Vitesse normalisée [0, 1] (1 au départ, 0 à l'arrêt). */
export function speed(u: number): number {
  const c = Math.min(1, Math.max(0, u));
  return Math.pow(1 - c, DECEL - 1);
}

/** Angle de l'aiguille du manomètre (radians, 0 = vers le haut) : suit la vitesse, avec un tremblement. */
export function needleAngle(u: number, nowMs: number): number {
  const sweep = (Math.PI * 2) / 3;
  const v = speed(u);
  return -sweep / 2 + sweep * v + Math.sin(nowMs * 0.045) * 0.035 * v;
}
