/**
 * FORGE — chargeur de la carte Tiled (.tmj) : terrains, régions, zones de
 * brouillard, objets (gisements, repères, épaves, parcelles spéciales), puis
 * la liste des zones (une « parcelle » par zone). Fonctions pures, sans DOM.
 */
import { SPECIAL_PARCEL_TYPES, islandContentOf as contentOf } from '../core/types';
import type {
  EraId,
  IslandDef,
  IslandLayout,
  MapData,
  MapDepositDef,
  MapObject,
  MapRegion,
  MapSpecial,
  MapTerrainDef,
  Parcel,
  ParcelObstacle,
  SpecialParcelType,
  WreckDef,
} from '../core/types';
import { createRng, rngInt } from './rng';

type Obj = Record<string, unknown>;

export interface MapFiles {
  /** Contenu de public/maps/ile.tmj. */
  tmj: unknown;
  /** data/carte.json. */
  def: unknown;
  /** Noms à montrer au-dessus du brouillard (regions.json). */
  silhouettes: unknown;
}

const fail = (message: string): never => {
  throw new Error(`Carte invalide : ${message}`);
};

const props = (o: Obj): Obj => Object.fromEntries(((o.properties ?? []) as Obj[]).map((p) => [p.name as string, p.value]));

/** Demi-côté du carré où pousse l'amas d'un gisement. */
const DEPOSIT_REACH = 2;

/** Graine propre à un objet de la carte. */
const objectSeed = (seed: number, k: number): number => (Math.imul(seed ^ 0x51ed27, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b)) >>> 0;

export function parseMap(files: Readonly<MapFiles>, island: Readonly<IslandDef>): MapData {
  const tmj = files.tmj as Obj;
  const def = files.def as Obj;
  const largeur = tmj.width as number;
  const hauteur = tmj.height as number;
  const size = largeur * hauteur;

  const gids = new Map<number, Obj>();
  let zoneFirst = -1;
  for (const set of tmj.tilesets as Obj[]) {
    if (set.name === 'zones') zoneFirst = set.firstgid as number;
    for (const tile of set.tiles as Obj[]) gids.set((set.firstgid as number) + (tile.id as number), props(tile));
  }
  const layer = (name: string): Obj => (tmj.layers as Obj[]).find((l) => l.name === name) ?? fail(`calque « ${name} » absent`);
  const cells = (name: string): number[] => {
    const data = layer(name).data as number[];
    return data.length === size ? data : fail(`calque « ${name} » : ${data.length} cases au lieu de ${size}`);
  };

  const terrainDefs = def.terrains as Record<string, Omit<MapTerrainDef, 'nom'>>;
  const terrains: MapTerrainDef[] = [];
  const terrainIndex = new Map<string, number>();
  const terrain = cells('terrain').map((gid) => {
    const name = String(gids.get(gid)?.terrain);
    let k = terrainIndex.get(name);
    if (k === undefined) {
      const found = terrainDefs[name] ?? fail(`terrain « ${name} » absent de carte.json`);
      k = terrains.push({ nom: name, ...found }) - 1;
      terrainIndex.set(name, k);
    }
    return k;
  });
  const at = (x: number, y: number): MapTerrainDef => terrains[terrain[y * largeur + x]!]!;

  const regions: MapRegion[] = [];
  const regionIndex = new Map<string, number>();
  const regionOf = (id: string, nom: string, ere: number): number => {
    let k = regionIndex.get(id);
    if (k === undefined) {
      k = regions.push({ id, nom, ere }) - 1;
      regionIndex.set(id, k);
    }
    return k;
  };
  const region = cells('region').map((gid) => {
    if (gid === 0) return -1;
    const tile = gids.get(gid) ?? fail(`tuile de région ${gid} inconnue`);
    return regionOf(String(tile.region), String(tile.nom), Number(tile.ere));
  });

  if (zoneFirst < 0) fail('jeu de tuiles « zones » absent');
  const zone = cells('zone').map((gid) => (gid === 0 ? -1 : gid - zoneFirst));
  const zoneCount = zone.reduce((m, z) => Math.max(m, z + 1), 0);

  // Tiled mesure les deux axes des objets isométriques en hauteurs de tuile.
  const unit = tmj.tileheight as number;
  const objets: MapObject[] = (layer('contenu').objects as Obj[]).map((o) => ({
    nom: String(o.name),
    type: String(o.type),
    x: Math.floor((o.x as number) / unit),
    y: Math.floor((o.y as number) / unit),
    props: props(o) as MapObject['props'],
  }));
  const named = (nom: string): MapObject => objets.find((o) => o.nom === nom) ?? fail(`objet « ${nom} » absent`);
  const zoneAt = (o: MapObject): number => zone[o.y * largeur + o.x] ?? -1;

  // Région d'une zone : celle de ses cases, ou (zone en mer) celle de son objet.
  const zoneRegion = new Array<number>(zoneCount).fill(-1);
  zone.forEach((z, i) => {
    if (z >= 0 && zoneRegion[z] === -1 && region[i]! >= 0) zoneRegion[z] = region[i]!;
  });

  // Un objet de contenu par sorte et par zone.
  const kinds = new Map<string, string>();
  for (const o of objets) {
    const kind = typeof o.props.speciale === 'string' ? 'speciale' : typeof o.props.repere === 'string' ? 'repere' : typeof o.props.epave === 'string' ? 'epave' : null;
    if (kind === null) continue;
    const z = zoneAt(o);
    if (z < 0) fail(`« ${o.nom} » hors de toute zone`);
    const key = `${z}:${kind}`;
    if (kinds.has(key)) fail(`zone ${z} : deux « ${kind} » (${kinds.get(key)}, ${o.nom})`);
    kinds.set(key, o.nom);
  }

  // Parcelles spéciales : contenu repris de data/ile.json.
  const t = island.tailleParcelle;
  const half = Math.floor(t / 2);
  const speciales: MapSpecial[] = [];
  for (const o of objets) {
    const type = o.props.speciale;
    if (typeof type !== 'string') continue;
    if (!(SPECIAL_PARCEL_TYPES as readonly string[]).includes(type)) fail(`« ${o.nom} » : parcelle spéciale inconnue « ${type} »`);
    const special = island.speciales.find((s) => s.type === type) ?? fail(`« ${o.nom} » : aucune parcelle « ${type} » dans ile.json`);
    speciales.push({ type: type as SpecialParcelType, zone: zoneAt(o), x: o.x - half, y: o.y - half, donnees: special.donnees, indice: special.indice });
  }

  // Gisements : un amas de `cases` cases autour de l'objet, dans sa zone, sur la terre ferme.
  const depositDefs = (def.gisements ?? {}) as Record<string, MapDepositDef>;
  const gisements: MapDepositDef[] = [];
  const gisement = new Array<number>(size).fill(-1);
  objets.forEach((o, k) => {
    const found = o.type === 'gisement' ? depositDefs[o.nom] : undefined;
    if (found === undefined) return;
    let g = gisements.findIndex((d) => d.ressource === found.ressource);
    if (g < 0) g = gisements.push({ ...found }) - 1;
    const z = zoneAt(o);
    const ok = (x: number, y: number): boolean =>
      Math.abs(x - o.x) <= DEPOSIT_REACH && Math.abs(y - o.y) <= DEPOSIT_REACH && x >= 0 && y >= 0 && x < largeur && y < hauteur
      && zone[y * largeur + x] === z && gisement[y * largeur + x] === -1 && !at(x, y).eau && !at(x, y).bloque;
    if (!ok(o.x, o.y)) return;
    const rng = createRng(objectSeed(Number(props(tmj).graine ?? 0), k));
    const frontier = [o.y * largeur + o.x];
    for (let placed = 0; placed < found.cases && frontier.length > 0;) {
      const j = rngInt(rng, frontier.length);
      const i = frontier[j]!;
      frontier[j] = frontier[frontier.length - 1]!;
      frontier.pop();
      const x = i % largeur;
      const y = Math.floor(i / largeur);
      if (!ok(x, y)) continue;
      gisement[i] = g;
      placed += 1;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (ok(x + dx, y + dy)) frontier.push((y + dy) * largeur + x + dx);
    }
  });

  const depart = named(def.depart as string);
  const images = def.silhouettes as Record<string, { image: string; echelle: number }>;
  const silhouettes = (files.silhouettes as string[]).map((nom) => {
    const { x, y } = named(nom);
    const look = images[nom] ?? fail(`silhouette « ${nom} » sans image dans carte.json`);
    return { x, y, image: look.image, echelle: look.echelle };
  });

  return {
    largeur,
    hauteur,
    graine: Number(props(tmj).graine ?? 0),
    terrains,
    terrain,
    regions,
    region,
    objets,
    zone,
    zoneRegion,
    gisement,
    gisements,
    speciales,
    depart: { x: depart.x, y: depart.y },
    regionDepart: region[depart.y * largeur + depart.x] ?? -1,
    regionRive2: regionIndex.get(String(def.rive2)) ?? -1,
    degagement: def.degagement as number,
    recif: def.recif as string,
    silhouettes,
  };
}

/** Graine d'une zone : ses tirages ne dépendent pas des autres zones. */
const zoneSeed = (seed: number, k: number): number => (Math.imul(seed ^ 0x2c1b3c6d, 0x297a2d39) ^ Math.imul(k + 1, 0x27d4eb2f)) >>> 0;

/**
 * Zones de la carte, une parcelle chacune : région, ère et coût de son anneau,
 * contenu (spéciale, repère, épave, gisement), obstacles tirés, voisines.
 * Hors de la région de départ, la zone est fermée (ou sur la rive 2 du pont).
 */
export function buildMapLayout(map: Readonly<MapData>, island: Readonly<IslandDef>, eras: ReadonlyArray<{ id: EraId }>, wrecks: readonly WreckDef[] = []): IslandLayout {
  const { largeur, hauteur } = map;
  const count = map.zoneRegion.length;
  const members: number[][] = Array.from({ length: count }, () => []);
  map.zone.forEach((z, i) => {
    if (z >= 0) members[z]!.push(i);
  });
  const sea = (i: number): boolean => map.zone[i] === -1 && map.terrains[map.terrain[i]!]!.eau === true;
  const rivages = new Set(map.rivages ?? []);

  // Voisines et bord de mer.
  const neighbours = Array.from({ length: count }, () => new Set<number>());
  const coastal = new Array<boolean>(count).fill(false);
  for (let y = 0; y < hauteur; y += 1) {
    for (let x = 0; x < largeur; x += 1) {
      const i = y * largeur + x;
      const z = map.zone[i]!;
      if (z < 0) continue;
      for (const j of [x + 1 < largeur ? i + 1 : -1, y + 1 < hauteur ? i + largeur : -1]) {
        const o = j < 0 ? -1 : map.zone[j]!;
        if (o >= 0 && o !== z) {
          neighbours[z]!.add(o);
          neighbours[o]!.add(z);
        }
      }
      if (!coastal[z] && (x === 0 || y === 0 || x === largeur - 1 || y === hauteur - 1 || sea(i - 1) || sea(i + 1) || sea(i - largeur) || sea(i + largeur))) coastal[z] = true;
    }
  }

  // Région d'une zone en mer : celle de l'objet qu'elle porte.
  const regionOf = (z: number): number => {
    if (map.zoneRegion[z]! >= 0) return map.zoneRegion[z]!;
    const o = map.objets.find((obj) => map.zone[obj.y * largeur + obj.x] === z && typeof obj.props.region === 'string');
    return o === undefined ? -1 : map.regions.findIndex((r) => r.id === o.props.region);
  };

  const parcels: Parcel[] = members.map((list, z) => {
    let sx = 0;
    let sy = 0;
    for (const i of list) {
      sx += i % largeur;
      sy += Math.floor(i / largeur);
    }
    const mx = sx / Math.max(1, list.length);
    const my = sy / Math.max(1, list.length);
    let centre = list[0] ?? 0;
    for (const i of list) {
      if (Math.hypot((i % largeur) - mx, Math.floor(i / largeur) - my) < Math.hypot((centre % largeur) - mx, Math.floor(centre / largeur) - my)) centre = i;
    }
    const k = regionOf(z);
    const mer = map.zoneRegion[z]! < 0;
    const r = map.regions[k];
    const era = eras[(r?.ere ?? 0) - 1]?.id ?? null;
    const bare = r?.reservee === true || rivages.has(z);
    return {
      x: 0,
      y: 0,
      mer,
      speciale: null,
      ere: era,
      gisement: null,
      obstacles: [],
      indice: '',
      icone: bare ? '' : (island.icones.defaut ?? ''),
      ...(r?.ile !== undefined ? { ile: r.ile } : {}),
      ...(r?.reservee ? { reservee: true as const } : {}),
      ...(rivages.has(z) ? { rivage: true as const } : {}),
      ...(k >= 0 ? { region: r!.id } : {}),
      centre: { x: centre % largeur, y: Math.floor(centre / largeur) },
      ...(coastal[z] ? { cotiere: true as const } : {}),
      ...(mer || k === map.regionDepart ? {} : { ferme: true as const }),
    };
  });

  for (const s of map.speciales) {
    const p = parcels[s.zone]!;
    p.speciale = s.type;
    p.x = s.x;
    p.y = s.y;
    p.donnees = s.donnees;
    p.indice = s.indice;
    p.icone = island.icones[s.type] ?? p.icone;
    if (typeof s.donnees.multTrouvailles === 'number') p.multTrouvailles = s.donnees.multTrouvailles;
  }
  const departZone = map.zone[map.depart.y * largeur + map.depart.x] ?? -1;
  const start = parcels[departZone];
  if (start !== undefined && start.speciale === null) {
    start.speciale = 'depart';
    start.indice = island.speciales.find((s) => s.type === 'depart')?.indice ?? '';
    start.icone = island.icones.depart ?? start.icone;
  }
  const blocked = new Set<number>();
  for (const o of map.objets) {
    const z = map.zone[o.y * largeur + o.x] ?? -1;
    const p = parcels[z];
    if (p === undefined) continue;
    if (typeof o.props.repere === 'string') {
      const at = { id: o.props.repere, x: o.x - p.x, y: o.y - p.y };
      if (p.repere === undefined) p.repere = at;
      else (p.autresReperes ??= []).push(at);
      if (p.speciale === null) p.icone = island.icones.pnj ?? p.icone;
      for (let dy = 0; dy < 2; dy += 1) for (let dx = 0; dx < 2; dx += 1) blocked.add((o.y + dy) * largeur + o.x + dx);
    }
    const wreck = typeof o.props.epave === 'string' ? wrecks.find((w) => w.id === o.props.epave) : undefined;
    if (wreck !== undefined) {
      p.epave = { id: wreck.id, x: o.x - p.x, y: o.y - p.y };
      for (let dy = 0; dy < wreck.taille[1]; dy += 1) for (let dx = 0; dx < wreck.taille[0]; dx += 1) blocked.add((o.y + dy) * largeur + o.x + dx);
    }
  }
  map.gisement.forEach((g, i) => {
    const p = parcels[map.zone[i] ?? -1];
    if (g < 0 || p === undefined || p.gisement !== null) return;
    p.gisement = map.gisements[g]!.ressource;
    if (p.speciale === null && p.repere === undefined) p.icone = island.icones[p.gisement] ?? p.icone;
  });

  // Obstacles des zones ordinaires, sur la terre ferme libre.
  parcels.forEach((p, z) => {
    const ring = contentOf(island, p);
    if (ring === undefined || p.mer || p.rivage || p.reservee || (p.speciale !== null && p.speciale !== 'depart')) return;
    const free = members[z]!.filter((i) => {
      const x = i % largeur;
      const y = Math.floor(i / largeur);
      const terrain = map.terrains[map.terrain[i]!]!;
      return !terrain.eau && !terrain.bloque && map.gisement[i] === -1 && !blocked.has(i)
        && Math.max(Math.abs(x - map.depart.x), Math.abs(y - map.depart.y)) > map.degagement;
    });
    const rng = createRng(zoneSeed(map.graine, z));
    const { min, max } = ring.nombreObstacles;
    const wanted = Math.min(free.length, min + rngInt(rng, max - min + 1));
    const out: ParcelObstacle[] = [];
    let total = 0;
    for (const o of ring.obstacles) total += o.poids;
    for (let tries = 0; out.length < wanted && tries < wanted * 8; tries += 1) {
      const i = free[rngInt(rng, free.length)]!;
      let roll = rngInt(rng, Math.max(1, total));
      const type = ring.obstacles.find((o) => (roll -= o.poids) < 0)?.type;
      const x = i % largeur - p.x;
      const y = Math.floor(i / largeur) - p.y;
      if (type === undefined || out.some((o) => o.x === x && o.y === y)) continue;
      out.push({ x, y, type });
    }
    p.obstacles = out;
  });

  return {
    parcels,
    depart: departZone,
    zones: { largeur, hauteur, of: map.zone, voisines: neighbours.map((set) => [...set].sort((a, b) => a - b)) },
    ...(map.archipel ? { archipel: true as const } : {}),
  };
}

