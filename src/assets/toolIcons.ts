/**
 * Images des boutons de la barre de construction, en chemins sous assets/
 * (sans « .png »). Une clé du pack (« catégorie/id ») vit dans son dossier png.
 */
export function toolIconFiles(machines: Readonly<Record<string, readonly string[]>>): Record<string, string> {
  const file = (name: string): string => (name.includes('/') ? `forge_assets/png/${name}` : `machines/${name}`);
  const files: Record<string, string> = {
    block: file('crates'),
    belt: 'belts/belt_straight_W_f0',
    demolish: file('nature/rocks_small'),
  };
  for (const [id, [idle]] of Object.entries(machines)) if (idle !== undefined) files[id] = file(idle);
  return files;
}
