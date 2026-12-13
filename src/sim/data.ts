/**
 * FORGE — validation des données de jeu (data/*.json → GameData).
 *
 * Fonction pure : reçoit le contenu brut des fichiers (importés par
 * src/main.ts ou les tests ; la simulation n'importe jamais de JSON), vérifie
 * formes, types et références croisées, accumule TOUTES les erreurs et lève
 * une seule Error lisible. Aucune valeur par défaut silencieuse. Le GameData
 * renvoyé est fait de copies : aucune référence aux objets d'entrée.
 */
import { BELT_UNITS_PER_TILE, TICKS_PER_MINUTE } from '../core/types';
import type {
  BalanceDef,
  BeltBalance,
  DepositGenDef,
  EraDef,
  GameData,
  GameDataFiles,
  ItemDef,
  MachineBalance,
  MachineBalanceTable,
  MachineDef,
  MachineId,
  MachineKind,
  ResourceDef,
  ResourceId,
  WorldGenDef,
} from '../core/types';

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** Familles de machine connues (doit couvrir MachineKind). */
const MACHINE_KINDS: Record<MachineKind, true> = { extractor: true };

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
    if (rec.discovery !== undefined) {
      const d = rec.discovery;
      if (!Array.isArray(d) || !d.every(isNonEmptyString)) {
        p.add(`${where} : discovery doit être un tableau de chaînes non vides`);
      } else {
        item.discovery = d.slice();
      }
    }
    return item;
  });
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
    };
  });
}

function validateMachines(
  p: Problems,
  raw: unknown,
  eraIds: Set<string>,
  resourceIds: Set<string>,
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

    if (rec.extracts !== undefined || (kindKnown && kind === 'extractor')) {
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

function validateMachineBalance(p: Problems, raw: unknown, machineIds: MachineId[]): MachineBalanceTable {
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
    const b: MachineBalance = { ratePerMin: 0, bufferCapacity: 0 };
    if (!isInt(e.ratePerMin) || e.ratePerMin < 1 || e.ratePerMin > TICKS_PER_MINUTE) {
      p.add(`${where} : ratePerMin doit être un entier dans [1, ${TICKS_PER_MINUTE}]`);
    } else b.ratePerMin = e.ratePerMin;
    if (!isInt(e.bufferCapacity) || e.bufferCapacity < 1) {
      p.add(`${where} : bufferCapacity doit être un entier ≥ 1`);
    } else b.bufferCapacity = e.bufferCapacity;
    out[id] = b;
  }
  return out;
}

function validateWorldGen(p: Problems, raw: unknown, resourceIds: ResourceId[]): WorldGenDef {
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
  out.deposits = readArray(p, `${file} deposits`, raw.deposits).map((rec, i): DepositGenDef => {
    const where = `${file} deposits[${i}]`;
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
  for (const r of resourceIds) {
    if (!seen.has(r)) p.add(`${file} : ressource « ${r} » absente de deposits`);
  }
  return out;
}

function validateBeltBalance(p: Problems, raw: unknown): BeltBalance {
  const file = 'balance/belts.json';
  const out: BeltBalance = { speed: 0, spacing: 0 };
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
  return out;
}

/** Valide le contenu brut des fichiers et renvoie un GameData indépendant (copies). */
export function buildGameData(files: GameDataFiles): GameData {
  const p = new Problems();
  if (!isRecord(files)) throw new Error('Données de jeu invalides :\n- fichiers absents');

  const eras = validateEras(p, files.eras);
  const eraIds = new Set(eras.map((e) => e.id));
  const items = validateItems(p, files.items, eraIds);
  const itemIds = new Set(items.map((e) => e.id));
  const resources = validateResources(p, files.resources, eraIds, itemIds);
  const resourceIds = resources.map((r) => r.id);
  const machines = validateMachines(p, files.machines, eraIds, new Set(resourceIds));
  const balance: BalanceDef = {
    machines: validateMachineBalance(p, files.machineBalance, machines.map((m) => m.id).filter((id) => id !== '')),
    worldgen: validateWorldGen(p, files.worldgen, resourceIds.filter((id) => id !== '')),
    belts: validateBeltBalance(p, files.beltBalance),
  };

  if (p.list.length > 0) {
    throw new Error(`Données de jeu invalides (${p.list.length}) :\n- ${p.list.join('\n- ')}`);
  }
  return { eras, items, resources, machines, balance };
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
