/** Contrat partagé — rumeurs de l'auberge et cartes au trésor (data/tresors.json). */
import type { PieceId } from './island';

export interface RumeurDef {
  /** Repère annoncé (ignorée tant qu'il n'existe pas dans data/reperes.json). */
  repere: string;
  texte: string;
}

export interface TresorRegionDef {
  region: string;
  /** Fragments à réunir. */
  fragments: number;
  /** Où dorment les fragments : « epave », « ruine » (une par parcelle) ou « repere:<id> ». */
  sources: string[];
  /** Répliques d'Ysa quand la cache est révélée. */
  revelation: string[];
  cache: { pieces: Record<PieceId, number>; trouvaille: boolean };
}

export interface TresorsDef {
  /** Repère de l'aubergiste, qui donne les rumeurs. */
  aubergiste: string;
  /** PNJ de l'aubergiste (data/quetes.json). */
  pnjAubergiste: string;
  /** Repère de la cartographe, qui révèle les caches. */
  cartographe: string;
  pnjCartographe: string;
  /** Durée du clignotement d'une silhouette, en ticks. */
  clignotementTicks: number;
  rumeurs: RumeurDef[];
  /** Répliques de Corvin au camp. */
  corvin: string[];
  regions: TresorRegionDef[];
}

/** Cache révélée : case du marqueur. */
export interface CacheState {
  x: number;
  y: number;
  /** 1 : déjà ouverte. */
  prise?: 1;
}

/** `WorldState.tresors` ; absent avant le premier fragment ou la première rumeur. */
export interface TresorsState {
  /** région → clés des fragments trouvés (sans doublon). */
  fragments: Record<string, string[]>;
  caches: Record<string, CacheState>;
  /** Rumeurs déjà données (indice de la suivante). */
  rumeurs: number;
  /** Silhouette à faire clignoter. */
  flash?: { x: number; y: number; jusqua: number };
  /** Sources indiquées par Corvin (clés de fragments). */
  indices: string[];
}
