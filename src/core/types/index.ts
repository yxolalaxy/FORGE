/**
 * FORGE — contrat partagé entre tous les domaines.
 *
 * Règles :
 * - Ce dossier (un fichier par domaine) ne contient que des types et des constantes. Aucune logique.
 * - Il n'importe rien hors de lui-même (ni src/sim, ni src/render, ni src/ui, ni PixiJS).
 * - Les autres dossiers importent ce fichier, jamais les fichiers de domaine.
 * - Toute modification passe par l'agent `architecte`.
 *
 * Version du contrat : F2.2 (énergie : kind 'generator', EnergyBalance,
 * MachineBalance.powerKw/outputKw, MachineState.charge, POWER_SCALE,
 * WorldState.power ; F2.1 argent et vente : MarketBalance, MarketState,
 * WorldState.gold/market, GameData.itemValues, kind 'seller'). Voir
 * docs/handoff/f1.4-labo.md (et f1.3-machines.md, f1.2-tapis.md, f1.1-gisements-extracteurs.md).
 */

export * from './base';
export * from './grid';
export * from './machines';
export * from './belts';
export * from './world';
export * from './save';
export * from './view';
export * from './commands';
export * from './data';
export * from './island';
export * from './map';
export * from './tutorial';
export * from './quests';
export * from './tresors';
export * from './evenements';
export * from './gemmes';
export * from './equipage';
export * from './boites';
