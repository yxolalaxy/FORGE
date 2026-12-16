/**
 * Camp nomade (ile.md, étape 21) : les offres du passage et le rachat des
 * doublons. Lit le monde sans l'écrire.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { exposedCount } from '../core/types';
import type { Command, GameData, MerchantOffer, WorldState } from '../core/types';
import { createSheet } from './sheet';
import { packIcon } from '../assets/packImages';

export function offerLabel(data: Readonly<GameData>, o: MerchantOffer): string {
  switch (o.type) {
    case 'plan':
      return `📜 Plan « ${data.research.find((r) => r.id === o.recherche)?.name ?? o.recherche} » : coût −${o.reduction} %`;
    case 'rabais':
      return `🏷️ ${data.machines.find((m) => m.id === o.machine)?.name ?? o.machine} : −${o.pct} % sur la prochaine`;
    case 'ressource':
      return `📦 ${o.qte} ${data.items.find((i) => i.id === o.objet)?.name ?? o.objet} (dans tes entrepôts)`;
    case 'trouvaille':
      return '✨ Une trouvaille rare';
    case 'boite':
      return `${data.boites?.find((b) => b.id === o.palier)?.icone ?? '📦'} ${data.boites?.find((b) => b.id === o.palier)?.nom ?? o.palier}`;
    case 'indice':
      return '🗺️ Un indice : où dort un fragment de carte';
  }
}

export function initMerchantPanel(host: HTMLElement, world: Readonly<WorldState>, data: Readonly<GameData>, emit: (cmd: Command) => void) {
  const { panel, button, destroyButtons } = createSheet('Camp nomade');
  panel.dataset.forgeMerchant = '';
  Object.assign(panel.style, { maxHeight: '55vh', overflowY: 'auto', touchAction: 'pan-y' } satisfies Partial<CSSStyleDeclaration>);
  const title = document.createElement('div');
  title.style.whiteSpace = 'pre-line';
  panel.appendChild(title);
  const offers = Array.from({ length: data.marchand?.offresParPassage ?? 0 }, (_, i) => {
    const b = button(() => {
      const offre = world.marchand?.offres[i];
      if (offre !== undefined) emit({ type: 'buyOffer', offre });
    });
    panel.appendChild(b);
    return b;
  });
  const duplicates = (data.trouvailles ?? []).filter((t) => t.type === 'objet').map((def) => {
    const b = button(() => emit({ type: 'sellDuplicate', id: def.id }));
    panel.appendChild(b);
    return { def, b };
  });
  let open = false;
  let shown = '';
  const close = (): void => {
    open = false;
    shown = '';
    panel.style.display = 'none';
  };
  const closeButton = button(close);
  closeButton.textContent = 'Fermer';
  panel.appendChild(closeButton);
  host.appendChild(panel);

  const update = (): void => {
    if (!open) return;
    const state = world.marchand;
    const here = state?.present === true;
    const spare = duplicates.map((d) => {
      const n = world.trouvailles?.[d.def.id] ?? 0;
      return here && n >= 2 && n - 1 >= exposedCount(world, d.def.id) ? n - 1 : 0;
    });
    const key = `${here}|${state?.offres.join()}|${state?.prises.join()}|${world.gold}|${spare.join()}`;
    if (key === shown) return;
    shown = key;
    const lines = data.tresors?.corvin ?? [];
    const quip = here && lines.length > 0 ? `\nCorvin : « ${lines[(state?.passage ?? 0) % lines.length]} »` : '';
    title.textContent = here ? `⛺ Corvin, marchand itinérant, est là${quip}` : '🏕️ La tente est vide.\nLe marchand repassera.';
    offers.forEach((b, i) => {
      const offer = here ? data.marchand?.offres.find((o) => o.id === state.offres[i]) : undefined;
      b.style.display = offer ? 'block' : 'none';
      if (!offer || !state) return;
      const taken = state.prises.includes(offer.id);
      b.textContent = `${offerLabel(data, offer)}\n${taken ? 'Acheté' : `${offer.prix} or`}`;
      b.disabled = taken || world.gold < offer.prix;
      b.style.opacity = b.disabled ? '0.55' : '1';
    });
    duplicates.forEach(({ def, b }, i) => {
      b.style.display = spare[i]! > 0 ? 'block' : 'none';
      const price = data.marchand?.rachat[def.rarete];
      const pieces = Object.entries(price?.pieces ?? {}).map(([id, n]) => ` + ${n} ${data.pieces?.find((p) => p.id === id)?.icone ?? id}`).join('');
      b.replaceChildren('Vendre ', packIcon('collection', def.id, def.icone, '32px'), ` ${def.nom} (×${spare[i]})\n${price?.or ?? 0} or${pieces}`);
    });
  };

  return {
    open: (): void => {
      close();
      open = true;
      panel.style.display = 'block';
      update();
    },
    close,
    update,
    destroy: (): void => {
      destroyButtons();
      panel.remove();
    },
  };
}
