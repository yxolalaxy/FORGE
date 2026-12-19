/**
 * Images des boutons de la barre de construction, en chemins sous assets/
 * (sans « .png »). Une clé du pack (« catégorie/id ») vit dans son dossier png.
 */
export function toolIconFiles(machines: Readonly<Record<string, readonly string[]>>): Record<string, string> {
  const file = (name: string): string => `forge_assets/png/${name}`;
  const files: Record<string, string> = {
    belt: 'belts/belt_straight_W_f0',
    demolish: file('ui/ui_demolish'),
    build: file('ui/ui_build'),
    done: file('icons/check'),
    splitter: file('ui/ui_splitter'),
    tunnel: file('ui/ui_tunnel'),
    copy: file('ui/ui_copy'),
  };
  for (const [id, [idle]] of Object.entries(machines)) if (idle !== undefined) files[id] = file(idle);
  return files;
}
