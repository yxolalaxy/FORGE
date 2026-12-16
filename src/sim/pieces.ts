/** Pièces rares : tirage à la fin d'un cycle d'extraction (déterministe, générateur à part). */
import type { GameData, MachineBalance, MachineDef, MachineState, PieceId, WorldState } from '../core/types';
import { rngAdvance, rngValue } from './rng';
import { crewBonus } from './equipage';

/** Prévient d'une pièce gagnée (retour visuel) ; rien n'en est sauvegardé. */
export type PieceListener = (piece: PieceId, machine: Readonly<MachineState>) => void;

/** Sépare la suite des pièces de celles du terrain et du marché. */
const PIECE_SEED_SALT = 0x5eed9a7e;

export function rollPiece(
  world: WorldState,
  data: Readonly<GameData>,
  m: Readonly<MachineState>,
  def: Readonly<MachineDef>,
  bal: Readonly<MachineBalance>,
  onPiece?: PieceListener,
): void {
  // Équipage : chance relative en % (+10 % : 2 % devient 2,2 %).
  const bonus = crewBonus(world, 'chancePiece');
  const rate = bonus === 0 ? (bal.tauxPiece ?? 0) : ((bal.tauxPiece ?? 0) * (100 + bonus)) / 100;
  if (rate <= 0) return;
  const list = data.pieces ?? [];
  for (let i = 0; i < list.length; i += 1) {
    const piece = list[i]!;
    if (piece.ere !== def.era) continue;
    const state = rngAdvance(world.pieceRng ?? (world.seed ^ PIECE_SEED_SALT) >>> 0);
    world.pieceRng = state;
    if (rngValue(state) / 0x100000000 >= rate) return;
    const inventory = (world.pieces ??= {});
    inventory[piece.id] = (inventory[piece.id] ?? 0) + 1;
    onPiece?.(piece.id, m);
    return;
  }
}
