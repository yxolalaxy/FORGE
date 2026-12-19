/**
 * FORGE — données de l'îlot du naufrage : valide data/tutoriel.json et le
 * greffe sur des données construites avec la carte de l'îlot.
 *
 * - N'importe que `../core/types` et `./x`.
 */
import type { GameData, TutorialCondition, TutorialDef } from '../core/types';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Lit data/tutoriel.json ; lève une erreur listant les problèmes. */
export function readTutorial(raw: unknown, data: Readonly<GameData>): TutorialDef {
  const problems: string[] = [];
  const def = raw as TutorialDef;
  const items = new Set(data.items.map((i) => i.id));
  const machines = new Set(data.machines.map((m) => m.id));
  if (!isRecord(raw) || !Array.isArray(def.etapes) || def.etapes.length === 0) throw new Error('tutoriel.json : liste d\'étapes attendue');
  const check = (c: TutorialCondition, where: string): void => {
    if (c.type === 'machine' && !machines.has(c.machine)) problems.push(`${where} : machine inconnue « ${c.machine} »`);
    else if (c.type === 'made' && (!items.has(c.item) || !(c.count >= 1))) problems.push(`${where} : objet inconnu ou nombre < 1`);
    else if (c.type === 'project' && c.id !== def.radeau?.id) problems.push(`${where} : projet inconnu « ${c.id} »`);
    else if (!['machine', 'made', 'earned', 'research', 'parcel', 'project', 'fin'].includes(c.type)) problems.push(`${where} : condition inconnue`);
  };
  def.etapes.forEach((e, i) => {
    if (typeof e.texte !== 'string' || e.texte === '') problems.push(`étape ${i + 1} : texte attendu`);
    check(e.condition, `étape ${i + 1}`);
  });
  const recipes = new Set(data.recipes.map((r) => r.id));
  if (!isRecord(def.libres) || !Array.isArray(def.libres.machines) || !Array.isArray(def.libres.recettes)) problems.push('libres : { machines, recettes } attendu');
  else {
    for (const id of def.libres.machines) if (!machines.has(id)) problems.push(`libres : machine inconnue « ${id} »`);
    for (const id of def.libres.recettes) if (!recipes.has(id)) problems.push(`libres : recette inconnue « ${id} »`);
  }
  for (const lot of def.radeau?.lots ?? []) if (!items.has(lot.objet) || !(lot.qte >= 1)) problems.push(`radeau : lot invalide « ${lot.objet} »`);
  if (!items.has('cagette')) problems.push('objet « cagette » absent');
  if (!(def.orDepart >= 0) || !(def.orFin >= 0) || !Array.isArray(def.prologue)) problems.push('nombres ou prologue invalides');
  if (problems.length > 0) throw new Error(`tutoriel.json invalide :\n- ${problems.join('\n- ')}`);
  return def;
}

/**
 * Données de l'îlot : défrichage gratuit et sans outil, un seul projet (le
 * radeau), ni passages, ni convois, ni marchand.
 */
export function withTutorial(data: Readonly<GameData>, raw: unknown): GameData {
  const def = readTutorial(raw, data);
  const free = { objets: {}, pieces: {}, outil: '' };
  const island = data.island && { ...data.island, iles: data.island.iles.map((r) => ({ ...r, coutDefrichage: free })) };
  const { passages: _p, convois: _c, marchand: _m, ...rest } = data;
  // Machines et recettes libres : retirées des maisons ; les autres restent
  // verrouillées (aucune maison sur l'îlot).
  const machines = new Set(def.libres.machines);
  const recettes = new Set(def.libres.recettes);
  const reperes = data.reperes?.map((r) => (r.debloque === undefined ? r : {
    ...r,
    debloque: { ...r.debloque, machines: r.debloque.machines.filter((id) => !machines.has(id)), recettes: r.debloque.recettes.filter((id) => !recettes.has(id)) },
  }));
  return { ...rest, ...(reperes ? { reperes } : {}), ...(island ? { island } : {}), tutoriel: def, projets: [{ id: def.radeau.id, titre: def.radeau.titre, lots: def.radeau.lots, recompense: {} }] };
}
