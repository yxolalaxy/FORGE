/**
 * FORGE — validation des données de jeu (data/*.json → GameData).
 *
 * Fonction pure : reçoit le contenu brut des fichiers (importés par
 * src/main.ts ou les tests ; la simulation n'importe jamais de JSON), vérifie
 * formes, types et références croisées, accumule TOUTES les erreurs et lève
 * une seule Error lisible. Aucune valeur par défaut silencieuse. Le GameData
 * renvoyé est fait de copies : aucune référence aux objets d'entrée.
 */
import { parseMap } from './map';
import { buildArchipelago } from './archipelago';
import { BELT_UNITS_PER_TILE, MAX_MACHINE_SIZE, SPLITTER_ID, TICK_RATE, TUNNEL_ID, TICKS_PER_MINUTE, RESEARCH_BRANCHES } from '../core/types';
import type {
  BalanceDef,
  BeltBalance,
  DepositGenDef,
  EconomyBalance,
  EnergyBalance,
  EraDef,
  GameData,
  GameDataFiles,
  ItemDef,
  ItemId,
  ItemStack,
  MachineBalance,
  NewsBalance,
  OrderBalance,
  MachineBalanceTable,
  MachineDef,
  MachineId,
  MachineKind,
  MachineLevel,
  PieceCost,
  MarketBalance,
  MapTerrainDef,
  RecipeDef,
  RecipeId,
  ResearchBalanceTable,
  ResearchDef,
  ResourceDef,
  ResourceId,
  RiverGenDef,
  WorldGenDef,
} from '../core/types';
import { validateQuests } from './questsData';
import { validateTresors } from './tresorsData';
import { validateGemmes } from './gemmesData';
import { validateEquipage } from './equipageData';
import { validateBoites } from './boitesData';
import { validateEvenements } from './evenementsData';
import { validateConvoys, validateMerchant, validateIsland, validatePassages, validatePieces, validateProjects, validateReperes, validateTrouvailleBalance, validateTrouvailles, validateWrecks } from './islandData';
import { computeItemValues } from './market';

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** Familles de machine connues (doit couvrir MachineKind). */
const MACHINE_KINDS: Record<MachineKind, true> = { extractor: true, crafter: true, lab: true, seller: true, generator: true, storage: true };

/** tauxPiece d'un extracteur qui n'en précise pas. */
const DEFAULT_PIECE_RATE = 0.02;

/** Durée maximale d'une recette, en secondes. */
const MAX_RECIPE_S = 10;

type Rec = Record<string, unknown>;

function isRecord(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

class Problems {
  readonly list: string[] = [];
  add(msg: string): void {
    this.list.push(msg);
  }
}

/** Lit un tableau d'enregistrements ; signale les éléments non-objets. */
function readArray(p: Problems, file: string, raw: unknown): Rec[] {
  if (!Array.isArray(raw)) {
    p.add(`${file} : doit être un tableau`);
    return [];
  }
  const out: Rec[] = [];
  raw.forEach((e, i) => {
    if (isRecord(e)) out.push(e);
    else p.add(`${file}[${i}] : doit être un objet`);
  });
  return out;
}

/** Vérifie `id` (format + unicité) ; renvoie l'id ou undefined. */
function readId(p: Problems, where: string, rec: Rec, seen: Set<string>): string | undefined {
  const id = rec.id;
  if (typeof id !== 'string' || !ID_RE.test(id)) {
    p.add(`${where} : id invalide (${JSON.stringify(id)}), attendu /^[a-z0-9]+(-[a-z0-9]+)*$/`);
    return undefined;
  }
  if (seen.has(id)) p.add(`${where} : id « ${id} » dupliqué`);
  seen.add(id);
  return id;
}

function readName(p: Problems, where: string, rec: Rec): string {
  if (!isNonEmptyString(rec.name)) p.add(`${where} : name doit être une chaîne non vide`);
  return typeof rec.name === 'string' ? rec.name : '';
}

function readRef(p: Problems, where: string, field: string, v: unknown, known: Set<string>, kind: string): string {
  if (typeof v !== 'string') {
    p.add(`${where} : ${field} doit être une chaîne`);
    return '';
  }
  if (!known.has(v)) p.add(`${where} : ${field} « ${v} » ne désigne aucun(e) ${kind} connu(e)`);
  return v;
}

function readColor(p: Problems, where: string, v: unknown): string {
  if (typeof v !== 'string' || !COLOR_RE.test(v)) {
    p.add(`${where} : color invalide (${JSON.stringify(v)}), attendu "#rrggbb"`);
    return '';
  }
  return v;
}

function label(file: string, i: number, id: string | undefined): string {
  return id === undefined ? `${file}[${i}]` : `${file}[${i}] « ${id} »`;
}

function validateEras(p: Problems, raw: unknown): EraDef[] {
  const file = 'eras.json';
  const seen = new Set<string>();
  const indexes = new Set<number>();
  return readArray(p, file, raw).map((rec, i) => {
    const id = readId(p, `${file}[${i}]`, rec, seen);
    const where = label(file, i, id);
    const name = readName(p, where, rec);
    let index = 0;
    if (!isInt(rec.index) || rec.index < 1) {
      p.add(`${where} : index doit être un entier ≥ 1`);
    } else {
      index = rec.index;
      if (indexes.has(index)) p.add(`${where} : index ${index} dupliqué`);
      indexes.add(index);
    }
    return { id: id ?? '', index, name };
  });
}

function validateItems(p: Problems, raw: unknown, eraIds: Set<string>): ItemDef[] {
  const file = 'items.json';
  const seen = new Set<string>();
  return readArray(p, file, raw).map((rec, i) => {
    const id = readId(p, `${file}[${i}]`, rec, seen);
    const where = label(file, i, id);
    const item: ItemDef = {
      id: id ?? '',
      name: readName(p, where, rec),
      era: readRef(p, where, 'era', rec.era, eraIds, 'ère'),
    };
    if (rec.color !== undefined) item.color = readColor(p, where, rec.color);
    if (typeof rec.emoji === 'string') item.emoji = rec.emoji;
    return item;
  });
}

/** data/discovery.json : attache chaque fiche à son objet. */
function addDiscovery(p: Problems, raw: unknown, items: ItemDef[]): void {
  if (raw === undefined) return;
  const file = 'discovery.json';
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    p.add(`${file} : doit être un objet { id d’objet: lignes }`);
    return;
  }
  for (const [id, lines] of Object.entries(raw)) {
    const item = items.find((i) => i.id === id);
    if (item === undefined) p.add(`${file} : objet inconnu « ${id} »`);
    else if (!Array.isArray(lines) || !lines.every(isNonEmptyString)) {
      p.add(`${file} « ${id} » : discovery doit être un tableau de chaînes non vides`);
    } else item.discovery = lines.slice();
  }
}

function validateResources(
  p: Problems,
  raw: unknown,
  eraIds: Set<string>,
  itemIds: Set<string>,
): ResourceDef[] {
  const file = 'resources.json';
  const seen = new Set<string>();
  return readArray(p, file, raw).map((rec, i) => {
    const id = readId(p, `${file}[${i}]`, rec, seen);
    const where = label(file, i, id);
    return {
      id: id ?? '',
      name: readName(p, where, rec),
      era: readRef(p, where, 'era', rec.era, eraIds, 'ère'),
      item: readRef(p, where, 'item', rec.item, itemIds, 'objet'),
      color: readColor(p, where, rec.color),
      ...(rec.carte === true ? { carte: true } : {}),
    };
  });
}

function validateMachines(
  p: Problems,
  raw: unknown,
  eraIds: Set<string>,
  resourceIds: Set<string>,
  itemIds: Set<string>,
): MachineDef[] {
  const file = 'machines.json';
  const seen = new Set<string>();
  return readArray(p, file, raw).map((rec, i) => {
    const id = readId(p, `${file}[${i}]`, rec, seen);
    const where = label(file, i, id);
    const name = readName(p, where, rec);
    const era = readRef(p, where, 'era', rec.era, eraIds, 'ère');
    const kindRaw = rec.kind;
    let kind: MachineKind = 'extractor';
    const kindKnown = typeof kindRaw === 'string' && Object.prototype.hasOwnProperty.call(MACHINE_KINDS, kindRaw);
    if (!kindKnown) p.add(`${where} : kind inconnu (${JSON.stringify(kindRaw)})`);
    else kind = kindRaw as MachineKind;
    const def: MachineDef = { id: id ?? '', name, era, kind };
    if (rec.color !== undefined) def.color = readColor(p, where, rec.color);
    if (typeof rec.emoji === 'string') def.emoji = rec.emoji;
    if (rec.size !== undefined) {
      if (!isInt(rec.size) || rec.size < 1 || rec.size > MAX_MACHINE_SIZE) p.add(`${where} : size doit être un entier de 1 à ${MAX_MACHINE_SIZE}`);
      else def.size = rec.size;
    }
    for (const flag of ['renewable', 'nearWater', 'onGeyser'] as const) {
      const v = rec[flag];
      if (v === undefined) continue;
      if (typeof v !== 'boolean') p.add(`${where} : ${flag} doit être un booléen`);
      else def[flag] = v;
    }
    if (def.renewable && kind !== 'generator') p.add(`${where} : renewable réservé aux générateurs`);
    if (rec.fuels !== undefined) {
      if (kind !== 'generator' || def.renewable) p.add(`${where} : fuels réservé aux générateurs à combustible`);
      else if (!Array.isArray(rec.fuels) || rec.fuels.length === 0) p.add(`${where} : fuels doit être un tableau non vide d'objets`);
      else def.fuels = rec.fuels.map((f, j) => readRef(p, where, `fuels[${j}]`, f, itemIds, 'objet'));
    }

    if (kindKnown && kind !== 'extractor' && rec.extracts !== undefined) {
      p.add(`${where} : extracts réservé aux extracteurs`);
    } else if (rec.extracts !== undefined || (kindKnown && kind === 'extractor')) {
      const ex = rec.extracts;
      if (!Array.isArray(ex) || ex.length === 0) {
        p.add(`${where} : extracts doit être un tableau non vide de ressources`);
      } else {
        const list: ResourceId[] = [];
        const dup = new Set<string>();
        ex.forEach((r, j) => {
          const ref = readRef(p, where, `extracts[${j}]`, r, resourceIds, 'ressource');
          if (dup.has(ref)) p.add(`${where} : extracts « ${ref} » dupliqué`);
          dup.add(ref);
          list.push(ref);
        });
        def.extracts = list;
      }
    }
    if (kindKnown) {
      switch (kind) {
        case 'extractor':
        case 'crafter':
        case 'lab':
        case 'seller':
        case 'generator':
        case 'storage':
          break;
        default: {
          const unreachable: never = kind;
          return unreachable;
        }
      }
    }
    return def;
  });
}

function readStacks(p: Problems, where: string, field: string, raw: unknown, itemIds: Set<string>): ItemStack[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    p.add(`${where} : ${field} doit être un tableau non vide de { item, count }`);
    return [];
  }
  const out: ItemStack[] = [];
  const seen = new Set<ItemId>();
  raw.forEach((e: unknown, j) => {
    const w = `${where} ${field}[${j}]`;
    if (!isRecord(e)) {
      p.add(`${w} : doit être un objet { item, count }`);
      return;
    }
    const item = readRef(p, w, 'item', e.item, itemIds, 'objet');
    if (item !== '' && seen.has(item)) p.add(`${w} : objet « ${item} » présent plusieurs fois`);
    seen.add(item);
    let count = 0;
    if (!isInt(e.count) || e.count < 1) p.add(`${w} : count doit être un entier ≥ 1`);
    else count = e.count;
    out.push({ item, count });
  });
  return out;
}

function validateRecipes(
  p: Problems,
  raw: unknown,
  machines: MachineDef[],
  itemIds: Set<string>,
): RecipeDef[] {
  const file = 'recipes.json';
  const seen = new Set<RecipeId>();
  const crafters = new Set(machines.filter((m) => m.kind === 'crafter').map((m) => m.id));
  return readArray(p, file, raw).map((rec, i) => {
    const id = readId(p, `${file}[${i}]`, rec, seen);
    const where = label(file, i, id);
    const machine = readRef(p, where, 'machine', rec.machine, crafters, 'machine à recette');
    const inputs = readStacks(p, where, 'inputs', rec.inputs, itemIds);
    const outputs = readStacks(p, where, 'outputs', rec.outputs, itemIds);
    let durationS = 0;
    const d = rec.durationS;
    if (
      typeof d !== 'number' ||
      !Number.isFinite(d) ||
      d <= 0 ||
      d > MAX_RECIPE_S ||
      !Number.isInteger(Math.round(d * TICK_RATE * 1e6) / 1e6)
    ) {
      p.add(`${where} : durationS doit être dans ]0, ${MAX_RECIPE_S}] et multiple de 1/${TICK_RATE} s`);
    } else durationS = d;
    const def: RecipeDef = { id: id ?? '', machine, inputs, outputs, durationS };
    if (typeof rec.research === 'string') def.research = rec.research;
    return def;
  });
}

/** Capacités compatibles avec les recettes (une recette doit pouvoir démarrer et finir). */
function checkCrafterCapacities(p: Problems, recipes: RecipeDef[], table: MachineBalanceTable): void {
  for (const r of recipes) {
    const b = table[r.machine];
    if (b === undefined || r.id === '') continue;
    const where = `balance/machines.json « ${r.machine} »`;
    let out = 0;
    for (const s of r.outputs) out = Math.max(out, s.count);
    if (b.bufferCapacity > 0 && out > b.bufferCapacity) {
      p.add(`${where} : bufferCapacity < ${out} (extrants de la recette « ${r.id} »)`);
    }
  }
}

function validateMachineBalance(p: Problems, raw: unknown, machineDefs: MachineDef[], pieceIds: ReadonlySet<string>): MachineBalanceTable {
  const machineIds = machineDefs.map((m) => m.id).filter((id) => id !== '');
  const kindOf = new Map(machineDefs.map((m) => [m.id, m.kind]));
  const renewable = new Set(machineDefs.filter((m) => m.renewable).map((m) => m.id));
  const file = 'balance/machines.json';
  const out: MachineBalanceTable = {};
  if (!isRecord(raw)) {
    p.add(`${file} : doit être un objet { machineId: { ratePerMin, bufferCapacity } }`);
    return out;
  }
  const known = new Set(machineIds);
  for (const key of Object.keys(raw)) {
    if (!known.has(key)) p.add(`${file} : entrée « ${key} » sans machine correspondante`);
  }
  for (const id of machineIds) {
    if (!Object.prototype.hasOwnProperty.call(raw, id)) {
      p.add(`${file} : entrée manquante pour la machine « ${id} »`);
      continue;
    }
    const e = raw[id];
    const where = `${file} « ${id} »`;
    if (!isRecord(e)) {
      p.add(`${where} : doit être un objet`);
      continue;
    }
    const kind = kindOf.get(id);
    const b: MachineBalance = { bufferCapacity: 0 };
    if (kind === 'extractor') {
      b.ratePerMin = 0;
      if (!isInt(e.ratePerMin) || e.ratePerMin < 1 || e.ratePerMin > TICKS_PER_MINUTE) {
        p.add(`${where} : ratePerMin doit être un entier dans [1, ${TICKS_PER_MINUTE}]`);
      } else b.ratePerMin = e.ratePerMin;
      const rate = e.tauxPiece ?? DEFAULT_PIECE_RATE;
      if (typeof rate !== 'number' || !(rate >= 0 && rate <= 1)) p.add(`${where} : tauxPiece doit être dans [0, 1]`);
      else b.tauxPiece = rate;
      if (e.inputCapacity !== undefined) p.add(`${where} : inputCapacity réservé aux machines à recette`);
    } else if (kind === 'crafter') {
      b.inputCycles = 0;
      if (!isInt(e.inputCycles) || e.inputCycles < 1) {
        p.add(`${where} : inputCycles doit être un entier ≥ 1`);
      } else b.inputCycles = e.inputCycles;
      if (e.ratePerMin !== undefined) p.add(`${where} : ratePerMin réservé aux extracteurs`);
    }
    if (kind !== 'extractor' && e.tauxPiece !== undefined) p.add(`${where} : tauxPiece réservé aux extracteurs`);
    if (e.cost !== undefined) {
      if (!isInt(e.cost) || e.cost < 0) p.add(`${where} : cost doit être un entier ≥ 0`);
      else b.cost = e.cost;
    }
    // F2.2 : machines électriques (extracteur, machine à recette) et générateurs.
    if (kind === 'extractor' || kind === 'crafter') {
      if (e.powerKw !== undefined) {
        if (!isInt(e.powerKw) || e.powerKw < 1) p.add(`${where} : powerKw doit être un entier ≥ 1`);
        else b.powerKw = e.powerKw;
      }
    } else if (e.powerKw !== undefined) p.add(`${where} : powerKw réservé aux extracteurs et machines à recette`);
    if (e.expand !== undefined) {
      const x = isRecord(e.expand) ? e.expand : {};
      if (kind === 'storage' && isInt(x.cost) && x.cost >= 1 && isInt(x.costFactor) && x.costFactor >= 1 && isInt(x.capacity) && x.capacity >= 1) {
        b.expand = { cost: x.cost, costFactor: x.costFactor, capacity: x.capacity };
        if (x.pieces !== undefined) b.expand.pieces = readPieceCost(p, where, x.pieces, pieceIds);
      } else p.add(`${where} : expand (stockage seulement) attend { cost, costFactor, capacity } entiers ≥ 1`);
    }
    if (e.levels !== undefined) {
      if (kind === 'extractor' || kind === 'crafter') b.levels = readLevels(p, where, e.levels, b, pieceIds);
      else p.add(`${where} : levels réservé aux extracteurs et machines à recette`);
    }
    if (kind !== 'generator' && e.outputKw !== undefined) p.add(`${where} : outputKw réservé aux générateurs`);
    if (kind === 'generator') {
      b.outputKw = 0;
      if (!isInt(e.outputKw) || e.outputKw < 1) p.add(`${where} : outputKw doit être un entier ≥ 1`);
      else b.outputKw = e.outputKw;
      if (renewable.has(id)) {
        if (e.inputCapacity !== undefined) p.add(`${where} : inputCapacity interdit sur un générateur renouvelable`);
      } else {
        b.inputCapacity = 0;
        if (!isInt(e.inputCapacity) || e.inputCapacity < 1) p.add(`${where} : inputCapacity doit être un entier ≥ 1`);
        else b.inputCapacity = e.inputCapacity;
      }
      for (const key of Object.keys(e)) {
        if (key !== 'outputKw' && key !== 'inputCapacity' && key !== 'cost') p.add(`${where} : réglage « ${key} » inconnu pour un générateur`);
      }
    } else if (kind === 'lab' || kind === 'seller') {
      // Ni tampon ni débit : seul le prix est réglable.
      if (Object.keys(e).some((key) => key !== 'cost')) p.add(`${where} : un labo ou un comptoir n'a aucun réglage hors cost`);
    } else if (!isInt(e.bufferCapacity) || e.bufferCapacity < 1) {
      p.add(`${where} : bufferCapacity doit être un entier ≥ 1`);
    } else b.bufferCapacity = e.bufferCapacity;
    out[id] = b;
  }
  return out;
}

/** Coût en pièces : quantités entières ≥ 1 de pièces connues. */
function readPieceCost(p: Problems, where: string, raw: unknown, known: ReadonlySet<string>): PieceCost {
  const out: PieceCost = {};
  if (!isRecord(raw)) p.add(`${where} : pieces doit être un objet { id: quantité }`);
  else {
    for (const [id, n] of Object.entries(raw)) {
      if (!known.has(id) || !isInt(n) || n < 1) p.add(`${where} : pieces « ${id} » : pièce connue et entier ≥ 1 attendus`);
      else out[id] = n;
    }
  }
  return out;
}

/** F2.3 : niveaux strictement croissants en débit, prix et puissance. */
function readLevels(p: Problems, where: string, raw: unknown, base: Readonly<MachineBalance>, pieceIds: ReadonlySet<string>): MachineLevel[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    p.add(`${where} : levels doit être un tableau non vide de { speed, cost, powerKw }`);
    return [];
  }
  let speed = 1;
  let cost = 0;
  let powerKw = base.powerKw ?? 0;
  return raw.map((e: unknown, i) => {
    const w = `${where} levels[${i}]`;
    const rec = isRecord(e) ? e : {};
    const read = (key: 'speed' | 'cost' | 'powerKw', min: number): number => {
      const v = rec[key];
      if (isInt(v) && v > min) return v;
      p.add(`${w} : ${key} doit être un entier > ${min}`);
      return min + 1;
    };
    speed = read('speed', speed);
    cost = read('cost', cost);
    powerKw = read('powerKw', powerKw);
    if ((base.ratePerMin ?? 0) * speed > TICKS_PER_MINUTE) {
      p.add(`${w} : ratePerMin × speed dépasse ${TICKS_PER_MINUTE}`);
    }
    const level: MachineLevel = { speed, cost, powerKw };
    if (rec.pieces !== undefined) level.pieces = readPieceCost(p, w, rec.pieces, pieceIds);
    return level;
  });
}

function readRiver(p: Problems, raw: unknown): RiverGenDef {
  const where = 'balance/worldgen.json : nature.river';
  const rec = isRecord(raw) ? raw : {};
  const read = (key: keyof RiverGenDef, min: number): number => {
    const v = rec[key];
    if (isInt(v) && v >= min) return v;
    p.add(`${where} : ${key} doit être un entier ≥ ${min}`);
    return min;
  };
  const river = { perChunk: read('perChunk', 0), minLength: read('minLength', 1), maxLength: read('maxLength', 1), startDistance: read('startDistance', 0) };
  if (river.maxLength < river.minLength) p.add(`${where} : minLength > maxLength`);
  return river;
}

/** Ressources écrites sur des parcelles de l'île : pas besoin d'amas dans le terrain généré. */
function parcelResources(island: unknown): Set<string> {
  const list = isRecord(island) && Array.isArray(island.speciales) ? island.speciales : [];
  const isles = isRecord(island) && Array.isArray(island.iles) ? island.iles : [];
  return new Set([
    ...list.flatMap((s) => (isRecord(s) && isRecord(s.donnees) && typeof s.donnees.ressource === 'string' ? [s.donnees.ressource] : [])),
    ...isles.flatMap((i) => (isRecord(i) && Array.isArray(i.gisements) ? i.gisements.flatMap((g) => (isRecord(g) && typeof g.ressource === 'string' ? [g.ressource] : [])) : [])),
  ]);
}

function validateWorldGen(p: Problems, raw: unknown, resourceIds: ResourceId[], parcelOnly: ReadonlySet<string>): WorldGenDef {
  const file = 'balance/worldgen.json';
  const out: WorldGenDef = { startRadius: 0, deposits: [] };
  if (!isRecord(raw)) {
    p.add(`${file} : doit être un objet { startRadius, deposits }`);
    return out;
  }
  if (!isInt(raw.startRadius) || raw.startRadius < 0) {
    p.add(`${file} : startRadius doit être un entier ≥ 0`);
  } else out.startRadius = raw.startRadius;

  const known = new Set(resourceIds);
  const seen = new Set<string>();
  if (raw.nature !== undefined) {
    const n = raw.nature;
    const keys = ['lakes', 'lakeMinSize', 'lakeMaxSize', 'bushes', 'flowers', 'rocks', 'stumps', 'trees', 'boulders', 'clearRadius'] as const;
    if (!isRecord(n)) p.add(`${file} : nature doit être un objet`);
    else {
      const nature = {} as Record<(typeof keys)[number], number> & { river?: RiverGenDef };
      for (const key of keys) {
        const v = n[key];
        if (!isInt(v) || v < 0) p.add(`${file} : nature.${key} doit être un entier ≥ 0`);
        else nature[key] = v;
      }
      if ((nature.lakeMinSize ?? 0) < 1 || (nature.lakeMaxSize ?? 0) < (nature.lakeMinSize ?? 0)) {
        p.add(`${file} : nature : 1 ≤ lakeMinSize ≤ lakeMaxSize attendu`);
      }
      out.nature = nature;
      if (n.river !== undefined) nature.river = readRiver(p, n.river);
    }
  }

  const readGens = (field: string, list: unknown): DepositGenDef[] => readArray(p, `${file} ${field}`, list).map((rec, i): DepositGenDef => {
    const where = `${file} ${field}[${i}]`;
    const resource = readRef(p, where, 'resource', rec.resource, known, 'ressource');
    if (resource !== '') {
      if (seen.has(resource)) p.add(`${where} : ressource « ${resource} » présente plusieurs fois`);
      seen.add(resource);
    }
    const d: DepositGenDef = { resource, clusters: 0, minSize: 0, maxSize: 0 };
    if (!isInt(rec.clusters) || rec.clusters < 1) p.add(`${where} : clusters doit être un entier ≥ 1`);
    else d.clusters = rec.clusters;
    const minOk = isInt(rec.minSize) && rec.minSize >= 1;
    const maxOk = isInt(rec.maxSize) && rec.maxSize >= 1;
    if (!minOk) p.add(`${where} : minSize doit être un entier ≥ 1`);
    if (!maxOk) p.add(`${where} : maxSize doit être un entier ≥ 1`);
    if (minOk && maxOk) {
      if ((rec.minSize as number) > (rec.maxSize as number)) p.add(`${where} : minSize > maxSize`);
      d.minSize = rec.minSize as number;
      d.maxSize = rec.maxSize as number;
    }
    return d;
  });
  out.deposits = readGens('deposits', raw.deposits);
  if (raw.ores !== undefined) out.ores = readGens('ores', raw.ores);
  for (const r of resourceIds) {
    if (!seen.has(r) && !parcelOnly.has(r)) p.add(`${file} : ressource « ${r} » absente de deposits`);
  }
  return out;
}

function validateBeltBalance(p: Problems, raw: unknown): BeltBalance {
  const file = 'balance/belts.json';
  const out: BeltBalance = { speed: 0, spacing: 0, tunnelMaxHidden: 1 };
  if (!isRecord(raw)) {
    p.add(`${file} : doit être un objet { speed, spacing }`);
    return out;
  }
  for (const key of ['speed', 'spacing'] as const) {
    const v = raw[key];
    if (!isInt(v) || v < 1 || v > BELT_UNITS_PER_TILE) {
      p.add(`${file} : ${key} doit être un entier dans [1, ${BELT_UNITS_PER_TILE}]`);
    } else out[key] = v;
  }
  const hidden = raw.tunnelMaxHidden;
  if (!isInt(hidden) || hidden < 1) p.add(`${file} : tunnelMaxHidden doit être un entier ≥ 1`);
  else out.tunnelMaxHidden = hidden;
  return out;
}

function validateResearch(p: Problems, raw: unknown, machines: MachineDef[]): ResearchDef[] {
  const file = 'research.json';
  const seen = new Set<string>();
  const known = new Set([...machines.map((m) => m.id), SPLITTER_ID, TUNNEL_ID]);
  const labs = new Set(machines.filter((m) => m.kind === 'lab').map((m) => m.id));
  const unlocked = new Set<MachineId>();
  const list: ResearchDef[] = readArray(p, file, raw).map((rec, i) => {
    const id = readId(p, `${file}[${i}]`, rec, seen);
    const where = label(file, i, id);
    const name = readName(p, where, rec);
    const unlocks: MachineId[] = [];
    if (!Array.isArray(rec.unlocks)) {
      p.add(`${where} : unlocks doit être un tableau de machines`);
    } else {
      rec.unlocks.forEach((u: unknown, j) => {
        const ref = readRef(p, where, `unlocks[${j}]`, u, known, 'machine');
        if (unlocked.has(ref)) p.add(`${where} : « ${ref} » déjà débloquée`);
        if (labs.has(ref)) p.add(`${where} : un labo ne peut pas être verrouillé`);
        unlocked.add(ref);
        unlocks.push(ref);
      });
    }
    const branch = RESEARCH_BRANCHES.find((b) => b === rec.branch);
    if (branch === undefined) p.add(`${where} : branch doit être ${RESEARCH_BRANCHES.join(', ')}`);
    if (!isNonEmptyString(rec.symbol)) p.add(`${where} : symbol doit être une chaîne non vide`);
    const requires: string[] = [];
    if (!Array.isArray(rec.requires)) p.add(`${where} : requires doit être un tableau de recherches`);
    else requires.push(...rec.requires.map(String));
    const def: ResearchDef = {
      id: id ?? '',
      name,
      unlocks,
      branch: branch ?? 'production',
      symbol: typeof rec.symbol === 'string' ? rec.symbol : '',
      requires,
    };
    if (rec.unlocksLevel !== undefined) {
      if (!isInt(rec.unlocksLevel) || rec.unlocksLevel < 2) p.add(`${where} : unlocksLevel doit être un entier ≥ 2`);
      else def.unlocksLevel = rec.unlocksLevel;
    }
    if (rec.requiertRepere === true) def.requiertRepere = true;
    return def;
  });
  checkResearchTree(p, list);
  return list;
}

/** Prérequis connus, et chaque recherche atteignable (donc sans cycle). */
function checkResearchTree(p: Problems, list: ResearchDef[]): void {
  const ids = new Set(list.map((r) => r.id));
  for (const r of list) {
    for (const need of r.requires) {
      if (!ids.has(need)) p.add(`research.json « ${r.id} » : requires « ${need} » inconnu`);
    }
  }
  const reached = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of list) {
      if (!reached.has(r.id) && r.requires.every((n) => reached.has(n) || !ids.has(n))) {
        reached.add(r.id);
        grew = true;
      }
    }
  }
  for (const r of list) {
    if (!reached.has(r.id)) p.add(`research.json « ${r.id} » : requires forme un cycle`);
  }
}

function validateResearchBalance(
  p: Problems,
  raw: unknown,
  research: ResearchDef[],
  itemIds: Set<string>,
): ResearchBalanceTable {
  const file = 'balance/research.json';
  const out: ResearchBalanceTable = {};
  if (!isRecord(raw)) {
    p.add(`${file} : doit être un objet { researchId: [{ item, count }] }`);
    return out;
  }
  const ids = research.map((r) => r.id).filter((id) => id !== '');
  for (const key of Object.keys(raw)) {
    if (!ids.includes(key)) p.add(`${file} : entrée « ${key} » sans recherche correspondante`);
  }
  for (const id of ids) {
    out[id] = readStacks(p, `${file} « ${id} »`, 'coût', raw[id], itemIds);
  }
  return out;
}

function validateMarketBalance(p: Problems, raw: unknown, itemIds: Set<string>): MarketBalance {
  const file = 'balance/market.json';
  const out: MarketBalance = {
    rawValues: {},
    transformBonusPct: 100,
    quoteIntervalS: 1,
    volatilityPermille: 0,
    reversionPct: 0,
    minPermille: 1000,
    maxPermille: 1000,
    saturationPerSalePermille: 0,
    maxSaturationPermille: 0,
    saturationRecoveryPct: 100,
    historyLength: 2,
  };
  if (!isRecord(raw)) {
    p.add(`${file} : doit être un objet`);
    return out;
  }
  const rv = raw.rawValues;
  if (!isRecord(rv)) p.add(`${file} : rawValues doit être un objet { itemId: valeur }`);
  else {
    for (const [item, v] of Object.entries(rv)) {
      if (!itemIds.has(item)) p.add(`${file} : rawValues « ${item} » ne désigne aucun objet connu`);
      if (!isInt(v) || v < 1) p.add(`${file} : rawValues « ${item} » doit être un entier ≥ 1`);
      else out.rawValues[item] = v;
    }
  }
  const bounds: Record<Exclude<keyof MarketBalance, 'rawValues'>, [number, number]> = {
    transformBonusPct: [100, 10_000],
    quoteIntervalS: [1, 3600],
    volatilityPermille: [0, 1000],
    reversionPct: [0, 100],
    minPermille: [1, 1000],
    maxPermille: [1000, 100_000],
    saturationPerSalePermille: [0, 999],
    maxSaturationPermille: [0, 999],
    saturationRecoveryPct: [1, 100],
    historyLength: [2, 240],
  };
  for (const [key, [min, max]] of Object.entries(bounds) as Array<[keyof typeof bounds, [number, number]]>) {
    const v = raw[key];
    if (!isInt(v) || v < min || v > max) p.add(`${file} : ${key} doit être un entier dans [${min}, ${max}]`);
    else out[key] = v;
  }
  return out;
}

/** Durée maximale de combustion d'un combustible, en secondes. */
const MAX_BURN_S = 600;

function validateEnergyBalance(p: Problems, raw: unknown, itemIds: Set<string>, machines: MachineDef[]): EnergyBalance {
  const file = 'balance/energy.json';
  const out: EnergyBalance = { fuels: {} };
  if (!isRecord(raw) || !isRecord(raw.fuels)) {
    p.add(`${file} : doit être un objet { fuels: { itemId: burnS } }`);
    return out;
  }
  for (const [item, s] of Object.entries(raw.fuels)) {
    if (!itemIds.has(item)) p.add(`${file} : combustible « ${item} » ne désigne aucun objet connu`);
    if (
      typeof s !== 'number' ||
      !Number.isFinite(s) ||
      s <= 0 ||
      s > MAX_BURN_S ||
      !Number.isInteger(Math.round(s * TICK_RATE * 1e6) / 1e6)
    ) {
      p.add(`${file} : « ${item} » : burnS doit être dans ]0, ${MAX_BURN_S}] et multiple de 1/${TICK_RATE} s`);
    } else out.fuels[item] = s;
  }
  if (machines.some((m) => m.kind === 'generator' && !m.renewable) && Object.keys(out.fuels).length === 0) {
    p.add(`${file} : aucun combustible alors qu'il existe un générateur à combustible`);
  }
  for (const m of machines) {
    for (const f of m.fuels ?? []) {
      if (out.fuels[f] === undefined) p.add(`${file} : « ${f} » (${m.id}) n'est pas un combustible`);
    }
  }
  return out;
}

function validateEconomy(p: Problems, raw: unknown): EconomyBalance {
  const file = 'balance/economy.json';
  const out: EconomyBalance = { startingGold: 0, cableCost: 0 };
  if (!isRecord(raw)) {
    p.add(`${file} : doit être un objet { startingGold, cableCost }`);
    return out;
  }
  for (const key of ['startingGold', 'cableCost'] as const) {
    const v = raw[key];
    if (!isInt(v) || v < 0) p.add(`${file} : ${key} doit être un entier ≥ 0`);
    else out[key] = v;
  }
  return out;
}

/** Liste d'objets à champs entiers ≥ `min` (et un texte facultatif `text`). */
function validateRows<T>(
  p: Problems,
  where: string,
  raw: unknown,
  ints: readonly string[],
  min: number,
  text?: string,
): T[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    p.add(`${where} : liste non vide attendue`);
    return [];
  }
  return raw.map((row: unknown, i) => {
    const out: Record<string, unknown> = {};
    const rec = isRecord(row) ? row : {};
    for (const key of ints) {
      const v = rec[key];
      if (!isInt(v) || v < min) p.add(`${where}[${i}] : ${key} doit être un entier ≥ ${min}`);
      out[key] = v;
    }
    if (text !== undefined) {
      const v = rec[text];
      if (typeof v !== 'string' || v === '') p.add(`${where}[${i}] : ${text} manquant`);
      out[text] = v;
    }
    return out as T;
  });
}

/** Paliers d'avancement : `research` croissant à partir de 0. */
function validateTiers<T extends { research: number }>(p: Problems, where: string, raw: unknown, ints: readonly string[]): T[] {
  const tiers = validateRows<T>(p, where, raw, ['research', ...ints], 0);
  tiers.forEach((t, i) => {
    const prev = tiers[i - 1];
    if (i === 0 ? t.research !== 0 : prev !== undefined && t.research <= prev.research) {
      p.add(`${where} : « research » doit croître à partir de 0`);
    }
  });
  return tiers;
}

function validateOrders(p: Problems, raw: unknown, itemIds: Set<string>): OrderBalance | undefined {
  if (raw === undefined) return undefined;
  const file = 'balance/orders.json';
  const out: OrderBalance = {
    firstDelayS: 1,
    cooldownS: 1,
    durationS: 1,
    rewardPct: 1,
    streakPct: 0,
    maxStreak: 0,
    clients: [],
    choices: [],
    tiers: [],
    quantities: {},
  };
  if (!isRecord(raw) || !isRecord(raw.quantities)) {
    p.add(`${file} : attend { firstDelayS, cooldownS, durationS, rewardPct, quantities, … }`);
    return out;
  }
  for (const key of ['firstDelayS', 'cooldownS', 'durationS', 'rewardPct'] as const) {
    const v = raw[key];
    if (!isInt(v) || v < 1) p.add(`${file} : ${key} doit être un entier ≥ 1`);
    else out[key] = v;
  }
  for (const key of ['streakPct', 'maxStreak'] as const) {
    const v = raw[key];
    if (!isInt(v) || v < 0) p.add(`${file} : ${key} doit être un entier ≥ 0`);
    else out[key] = v;
  }
  if (!Array.isArray(raw.clients) || raw.clients.length === 0 || raw.clients.some((c) => typeof c !== 'string' || c === '')) {
    p.add(`${file} : clients : liste de noms attendue`);
  } else out.clients = [...(raw.clients as string[])];
  out.choices = validateRows(p, `${file} : choices`, raw.choices, ['quantityPct', 'rewardPct'], 1, 'name');
  out.tiers = validateTiers(p, `${file} : tiers`, raw.tiers, ['quantityPct', 'rewardPct']);
  for (const [item, v] of Object.entries(raw.quantities)) {
    if (!itemIds.has(item)) p.add(`${file} : objet inconnu « ${item} »`);
    else if (!isInt(v) || v < 1) p.add(`${file} : quantité de « ${item} » : entier ≥ 1 attendu`);
    else out.quantities[item] = v;
  }
  return out;
}

function validateNews(p: Problems, raw: unknown, itemIds: Set<string>): NewsBalance | undefined {
  if (raw === undefined) return undefined;
  const file = 'balance/news.json';
  const out: NewsBalance = { firstDelayS: 1, intervalS: 1, durationS: 1, tiers: [], events: [] };
  if (!isRecord(raw) || !Array.isArray(raw.events)) {
    p.add(`${file} : attend { firstDelayS, intervalS, durationS, tiers, events }`);
    return out;
  }
  for (const key of ['firstDelayS', 'intervalS', 'durationS'] as const) {
    const v = raw[key];
    if (!isInt(v) || v < 1) p.add(`${file} : ${key} doit être un entier ≥ 1`);
    else out[key] = v;
  }
  out.tiers = validateTiers(p, `${file} : tiers`, raw.tiers, ['bonusPct']);
  raw.events.forEach((e: unknown, i) => {
    const rec = isRecord(e) ? e : {};
    const items = Array.isArray(rec.items) ? (rec.items as unknown[]) : [];
    if (typeof rec.title !== 'string' || items.length === 0 || items.some((id) => typeof id !== 'string' || !itemIds.has(id))) {
      p.add(`${file} : events[${i}] : titre et objets connus attendus`);
    } else out.events.push({ title: rec.title, items: items as string[] });
  });
  return out;
}

/** Valide le contenu brut des fichiers et renvoie un GameData indépendant (copies). */
export function buildGameData(files: GameDataFiles): GameData {
  const p = new Problems();
  if (!isRecord(files)) throw new Error('Données de jeu invalides :\n- fichiers absents');

  const eras = validateEras(p, files.eras);
  const eraIds = new Set(eras.map((e) => e.id));
  const items = validateItems(p, files.items, eraIds);
  addDiscovery(p, files.discovery, items);
  const itemIds = new Set(items.map((e) => e.id));
  const resources = validateResources(p, files.resources, eraIds, itemIds);
  const resourceIds = resources.map((r) => r.id);
  const machines = validateMachines(p, files.machines, eraIds, new Set(resourceIds), itemIds);
  const recipes = validateRecipes(p, files.recipes, machines, itemIds);
  const research = validateResearch(p, files.research, machines);
  const pieces = validatePieces(p, files.pieces, eraIds);
  const pieceIds = new Set((pieces ?? []).map((x) => x.id));
  const balance: BalanceDef = {
    machines: validateMachineBalance(p, files.machineBalance, machines, pieceIds),
    worldgen: validateWorldGen(p, files.worldgen, resourceIds.filter((id) => id !== ''), new Set([...parcelResources(files.island), ...resources.filter((r) => r.carte).map((r) => r.id)])),
    belts: validateBeltBalance(p, files.beltBalance),
    research: validateResearchBalance(p, files.researchBalance, research, itemIds),
    market: validateMarketBalance(p, files.marketBalance, itemIds),
    energy: validateEnergyBalance(p, files.energyBalance, itemIds, machines),
    economy: validateEconomy(p, files.economy),
  };
  const orders = validateOrders(p, files.orders, itemIds);
  if (orders !== undefined) balance.orders = orders;
  const news = validateNews(p, files.news, itemIds);
  if (news !== undefined) balance.news = news;
  const islandRefs = { eras: eraIds, items: itemIds, resources: new Set(resourceIds), research: new Set(research.map((r) => r.id)) };
  const wrecks = validateWrecks(p, files.epaves, islandRefs, pieces ?? []);
  const island = validateIsland(p, files.island, islandRefs, pieces ?? [], wrecks ?? [], files.islandBalance);
  const reperes = validateReperes(p, files.reperes, islandRefs, island, research, { machines: new Set([...machines.map((m) => m.id), SPLITTER_ID, TUNNEL_ID]), recipes: new Set(recipes.map((r) => r.id)) });
  let map: GameData['map'];
  if (files.map !== undefined || (files.carte !== undefined && island !== undefined)) {
    try {
      if (island === undefined) throw new Error('Carte invalide : data/ile.json requis');
      if (files.map !== undefined) map = parseMap(files.map, island);
      else if (p.list.length === 0) {
        // Archipel : généré de data/ile.json, terrains de data/carte.json.
        const carte = (isRecord(files.carte) ? files.carte : {}) as { terrains?: Record<string, Omit<MapTerrainDef, 'nom'>>; recif?: string };
        map = buildArchipelago(island, carte.terrains ?? {}, eras, reperes ?? [], wrecks ?? [], carte.recif ?? '');
      }
    } catch (e) {
      p.add(e instanceof Error ? e.message : String(e));
    }
  }
  for (const o of map?.objets ?? []) {
    const { repere, epave } = o.props;
    if (typeof repere === 'string' && !reperes?.some((r) => r.id === repere)) p.add(`carte : « ${o.nom} » : repère inconnu « ${repere} »`);
    if (typeof epave === 'string' && !wrecks?.some((w) => w.id === epave)) p.add(`carte : « ${o.nom} » : épave inconnue « ${epave} »`);
  }
  for (const g of map?.gisements ?? []) {
    if (!islandRefs.resources.has(g.ressource)) p.add(`carte.json : gisement : ressource inconnue « ${g.ressource} »`);
    if (g.recherche !== undefined && !islandRefs.research.has(g.recherche)) p.add(`carte.json : gisement : recherche inconnue « ${g.recherche} »`);
  }
  const trouvailles = validateTrouvailles(p, files.trouvailles, islandRefs);
  const trouvaillesBalance = validateTrouvailleBalance(p, files.trouvaillesBalance, eraIds, pieceIds);
  const marchand = validateMerchant(p, files.marchand, islandRefs, pieceIds, new Set(machines.map((m) => m.id)));
  const convois = validateConvoys(p, files.convois, islandRefs, pieceIds);
  const projets = validateProjects(p, files.projets, islandRefs, pieceIds, reperes ?? []);
  const passages = validatePassages(p, files.passages, projets ?? [], reperes ?? [], map);
  const quetes = validateQuests(p, files.quetes, { reperes: reperes ?? [], projets: projets ?? [], items: itemIds, machines: new Set(machines.map((m) => m.id)), research });
  // Sans quêtes (îlot du tutoriel), pas de PNJ : pas de rumeurs ni de cartes.
  const tresors = quetes === undefined ? undefined : validateTresors(p, files.tresors, { reperes: reperes ?? [], pieces: pieceIds, pnj: new Set((quetes?.pnj ?? []).map((n) => n.id)) });
  // Comme les trésors : pas d'événements sur l'îlot du tutoriel (sans quêtes).
  const evenements = quetes === undefined ? undefined : validateEvenements(p, files.evenements, { regions: new Set((map?.regions ?? []).map((r) => r.id)), pieces: pieceIds, resources: new Set(resourceIds) });
  const gemmes = validateGemmes(p, files.gemmes, files.gemmesBalance, { reperes: reperes ?? [], items: itemIds });
  // Port de pêche : ses prises ne prennent ni l'id d'un objet ni celui d'une gemme.
  const peche = validateGemmes(p, files.peche, files.pecheBalance, { reperes: reperes ?? [], items: new Set([...itemIds, ...(gemmes?.gemmes ?? []).map((g) => g.id)]) }, { f: 'peche.json', fb: 'balance/peche.json' });
  const equipage = validateEquipage(p, files.personnages, files.equipageBalance, pieceIds);
  const boites = validateBoites(p, files.boites, files.boitesBalance);
  checkCrafterCapacities(p, recipes, balance.machines);
  for (const r of recipes) {
    if (r.research !== undefined && !research.some((x) => x.id === r.research)) p.add(`recipes.json « ${r.id} » : recherche inconnue « ${r.research} »`);
  }
  const itemValues = p.list.length > 0 ? {} : computeItemValues(items, recipes, balance.market, p.list);
  // Gemmes et prises : cotées comme les objets, à partir de leur valeur de base.
  for (const g of [...(gemmes?.gemmes ?? []), ...(peche?.gemmes ?? [])]) itemValues[g.id] = g.valeurBase;

  if (p.list.length > 0) {
    throw new Error(`Données de jeu invalides (${p.list.length}) :\n- ${p.list.join('\n- ')}`);
  }
  const data: GameData = { eras, items, resources, machines, recipes, research, balance, itemValues };
  if (pieces !== undefined) data.pieces = pieces;
  if (island !== undefined) data.island = island;
  if (wrecks !== undefined) data.epaves = wrecks;
  if (reperes !== undefined) data.reperes = reperes;
  if (trouvailles !== undefined) data.trouvailles = trouvailles;
  if (trouvaillesBalance !== undefined) data.trouvaillesBalance = trouvaillesBalance;
  if (projets !== undefined) data.projets = projets;
  if (passages !== undefined) data.passages = passages;
  if (quetes !== undefined) data.quetes = quetes;
  if (tresors !== undefined) data.tresors = tresors;
  if (evenements !== undefined) data.evenements = evenements;
  if (convois !== undefined) data.convois = convois;
  if (marchand !== undefined) data.marchand = marchand;
  if (gemmes !== undefined) data.gemmes = gemmes;
  if (peche !== undefined) data.peche = peche;
  if (equipage !== undefined) {
    data.personnages = equipage.personnages;
    data.equipage = equipage.balance;
  }
  if (boites !== undefined) {
    data.boites = boites.boites;
    data.boitesBalance = boites.balance;
  }
  if (map !== undefined) data.map = map;
  return data;
}

export function findRecipeDef(data: Readonly<GameData>, id: RecipeId): RecipeDef | undefined {
  const list = data.recipes;
  for (let i = 0; i < list.length; i += 1) {
    const r = list[i];
    if (r !== undefined && r.id === id) return r;
  }
  return undefined;
}

/** Durée d'une recette en ticks (entier ≥ 1). */
export function recipeTicks(r: Readonly<RecipeDef>): number {
  const t = Math.round(r.durationS * TICK_RATE);
  return t < 1 ? 1 : t;
}

export function findMachineDef(data: Readonly<GameData>, id: MachineId): MachineDef | undefined {
  const list = data.machines;
  for (let i = 0; i < list.length; i += 1) {
    const m = list[i];
    if (m !== undefined && m.id === id) return m;
  }
  return undefined;
}

export function findResourceDef(data: Readonly<GameData>, id: ResourceId): ResourceDef | undefined {
  const list = data.resources;
  for (let i = 0; i < list.length; i += 1) {
    const r = list[i];
    if (r !== undefined && r.id === id) return r;
  }
  return undefined;
}
