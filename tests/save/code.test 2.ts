import { describe, expect, it } from 'vitest';
import { createAutosave, decodeSave, encodeSave, fromSaveCode, toSaveCode, type SaveStore } from '../../src/save/index';
import { handWorld } from '../fixtures/gameData';

const json = (): string => encodeSave(handWorld(), { x: 1, y: 2, zoom: 1 });

describe('sauvegarde en code texte', () => {
  it('rend la même partie après aller-retour, même avec des retours à la ligne', async () => {
    const code = await toSaveCode(json());
    expect(code.startsWith('FORGE1:')).toBe(true);
    const back = await fromSaveCode(`  ${code.slice(0, 20)}\n${code.slice(20)} `);
    expect(back).toBe(json());
    expect(decodeSave(back!)).not.toBeNull();
  });

  it('refuse un code illisible ou une partie invalide', async () => {
    for (const bad of ['', 'bonjour', 'FORGE1:@@@', 'FORGE1:QUJD', await toSaveCode('{"version":0}')]) {
      expect(await fromSaveCode(bad)).toBeNull();
    }
  });

  it('une partie importée n’est pas écrasée par la sauvegarde suivante', async () => {
    let stored = '';
    const store: SaveStore = {
      read: async () => stored,
      write: async (_, text) => void (stored = text),
      remove: async () => void (stored = ''),
    };
    const autosave = createAutosave(store, () => 'ancienne', () => {});
    await autosave.replace('importée');
    await autosave.save();
    expect(stored).toBe('importée');
  });
});
