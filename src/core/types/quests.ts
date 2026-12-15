/** Contrat partagé — PNJ, quêtes et journal des Bâtisseurs (data/quetes.json). */

export type QuestStep =
  | { type: 'parler'; pnj: string; dialogue: string[]; dialogueFin?: string[] }
  | { type: 'decouvrir'; repere: string; dialogueFin?: string[] }
  | { type: 'livrer' | 'resoudre'; projet: string; dialogueFin?: string[] }
  | { type: 'construire'; machine: string; dialogueFin?: string[] }
  | { type: 'produire'; objet: string; quantite: number; dialogueFin?: string[] };

export interface QuestDef {
  id: string;
  /** Une seule quête active par région. */
  region: string;
  titre: string;
  /** Quête à terminer d'abord. */
  apres?: string;
  etapes: QuestStep[];
  recompense: { journal: number[]; dialogue?: string[]; plan?: string };
}

export interface NpcDef {
  id: string;
  nom: string;
  role: string;
  /** Repère auquel le PNJ est attaché. */
  repere: string;
}

export interface JournalFragment {
  n: number;
  texte: string;
}

export interface QuestsDef {
  pnj: NpcDef[];
  quetes: QuestDef[];
  journal: JournalFragment[];
}

/** État des quêtes dans le monde. */
export interface QuestState {
  /** id de quête → index de l'étape en cours (`etapes.length` : terminée). */
  etape: Record<string, number>;
  /** Dialogues à lire (un par élément, une réplique par toucher). */
  file: Array<{ pnj?: string; lignes: string[] }>;
  /** Recherches rendues visibles par une récompense « plan ». */
  plans: string[];
}
