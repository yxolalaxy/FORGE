/**
 * FORGE — quêtes, dialogues des PNJ et récompenses (data/quetes.json).
 * Fonctions pures sur le monde ; aucune valeur d'équilibrage en dur.
 *
 * - Une quête est active quand sa quête `apres` est terminée ; une seule quête
 *   active par région (les données l'imposent).
 * - Les étapes « parler » avancent quand le joueur touche le repère du PNJ ;
 *   les autres se valident seules (`stepQuests`).
 * - N'importe que `../core/types` et `./x`.
 */
import type { GameData, QuestDef, QuestState, QuestStep, WorldState } from '../core/types';

/** Ticks entre deux évaluations (lecture seule, pas d'allocation). */
const CHECK_EVERY_TICKS = 10;

function state(world: WorldState): QuestState {
  return (world.quetes ??= { etape: {}, file: [], plans: [] });
}

export function isQuestDone(world: Readonly<WorldState>, q: Readonly<QuestDef>): boolean {
  return (world.quetes?.etape[q.id] ?? 0) >= q.etapes.length;
}

/** Quêtes en cours (dans l'ordre des données). */
export function activeQuests(world: Readonly<WorldState>, data: Readonly<GameData>): QuestDef[] {
  const all = data.quetes?.quetes ?? [];
  return all.filter((q) => !isQuestDone(world, q) && (q.apres === undefined || all.some((o) => o.id === q.apres && isQuestDone(world, o))));
}

export function currentQuestStep(world: Readonly<WorldState>, q: Readonly<QuestDef>): QuestStep | null {
  return q.etapes[world.quetes?.etape[q.id] ?? 0] ?? null;
}

/** Vrai si l'étape (hors « parler ») est remplie. */
export function stepMet(world: Readonly<WorldState>, s: Readonly<QuestStep>): boolean {
  switch (s.type) {
    case 'parler':
      return false;
    case 'decouvrir':
      return world.reperes?.[s.repere] === 1;
    case 'livrer':
    case 'resoudre':
      return world.projets?.[s.projet]?.termine === 1;
    case 'construire':
      return world.machines.some((m) => m.machine === s.machine);
    case 'produire':
      return (world.stats?.made[s.objet] ?? 0) >= s.quantite;
  }
}

function say(world: WorldState, lignes: string[] | undefined, pnj?: string): void {
  if (lignes !== undefined && lignes.length > 0) state(world).file.push(pnj === undefined ? { lignes } : { pnj, lignes });
}

/** Termine l'étape en cours de `q` : dialogue de fin, puis récompense si c'est la dernière. */
function advance(world: WorldState, data: Readonly<GameData>, q: Readonly<QuestDef>): void {
  const qs = state(world);
  const i = qs.etape[q.id] ?? 0;
  const step = q.etapes[i];
  if (step === undefined) return;
  qs.etape[q.id] = i + 1;
  say(world, step.dialogueFin);
  if (i + 1 < q.etapes.length) return;
  const journal = (world.journal ??= []);
  for (const n of q.recompense.journal) if (!journal.includes(n)) journal.push(n);
  if (q.recompense.plan !== undefined && !qs.plans.includes(q.recompense.plan)) qs.plans.push(q.recompense.plan);
  say(world, q.recompense.dialogue);
}

/** Valide les étapes remplies (mutation). Boucle bornée par le nombre d'étapes. */
export function stepQuests(world: WorldState, data: Readonly<GameData>): void {
  if (data.quetes === undefined || world.tick % CHECK_EVERY_TICKS !== 0) return;
  for (const q of activeQuests(world, data)) {
    for (let guard = q.etapes.length; guard > 0; guard -= 1) {
      const s = currentQuestStep(world, q);
      if (s === null || !stepMet(world, s)) break;
      advance(world, data, q);
    }
  }
}

/** Étape « parler » que ce repère peut valider, ou null. */
function talkTarget(world: Readonly<WorldState>, data: Readonly<GameData>, repereId: string): { q: QuestDef; step: Extract<QuestStep, { type: 'parler' }> } | null {
  const npc = data.quetes?.pnj.filter((n) => n.repere === repereId) ?? [];
  if (npc.length === 0) return null;
  for (const q of activeQuests(world, data)) {
    const s = currentQuestStep(world, q);
    if (s?.type === 'parler' && npc.some((n) => n.id === s.pnj)) return { q, step: s };
  }
  return null;
}

/** Vrai si toucher ce repère lance un dialogue de quête. */
export function canTalk(world: Readonly<WorldState>, data: Readonly<GameData>, repereId: string): boolean {
  return talkTarget(world, data, repereId) !== null;
}

/** Le joueur touche le repère d'un PNJ (mutation) : met en file le dialogue et valide l'étape. */
export function talkAt(world: WorldState, data: Readonly<GameData>, repereId: string): boolean {
  const t = talkTarget(world, data, repereId);
  if (t === null) return false;
  say(world, t.step.dialogue, t.step.pnj);
  advance(world, data, t.q);
  stepQuests(world, data);
  return true;
}

/** Le joueur a lu le premier dialogue. */
export function ackDialogue(world: WorldState): void {
  world.quetes?.file.shift();
}

/** Recherche rendue visible par une récompense « plan ». */
export function hasPlan(world: Readonly<WorldState>, id: string): boolean {
  return world.quetes?.plans.includes(id) === true;
}

/** Texte compact du suivi : « Titre — étape », ou null. */
export function trackerText(world: Readonly<WorldState>, data: Readonly<GameData>): string | null {
  const q = activeQuests(world, data)[0];
  const s = q === undefined ? null : currentQuestStep(world, q);
  if (q === undefined || s === null) return null;
  const npc = (id: string): string => data.quetes?.pnj.find((n) => n.id === id)?.nom ?? id;
  const repere = (id: string): string => data.reperes?.find((r) => r.id === id)?.nom ?? id;
  const what = {
    parler: (x: Extract<QuestStep, { type: 'parler' }>) => `Parler à ${npc(x.pnj)}`,
    decouvrir: (x: Extract<QuestStep, { type: 'decouvrir' }>) => `Découvrir : ${repere(x.repere)}`,
    livrer: (x: Extract<QuestStep, { projet: string }>) => `Livrer : ${data.projets?.find((p) => p.id === x.projet)?.titre ?? x.projet}`,
    resoudre: (x: Extract<QuestStep, { projet: string }>) => `Résoudre : ${data.projets?.find((p) => p.id === x.projet)?.titre ?? x.projet}`,
    construire: (x: Extract<QuestStep, { type: 'construire' }>) => `Construire : ${data.machines.find((m) => m.id === x.machine)?.name ?? x.machine}`,
    produire: (x: Extract<QuestStep, { type: 'produire' }>) => `Produire ${x.quantite} ${data.items.find((i) => i.id === x.objet)?.name ?? x.objet} (${Math.min(x.quantite, Math.floor(world.stats?.made[x.objet] ?? 0))}/${x.quantite})`,
  } as const;
  return `${q.titre} — ${(what[s.type] as (x: QuestStep) => string)(s)}`;
}
