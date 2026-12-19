/**
 * Écran de l'équipage (repère « taverne-equipage », île 1) : écran plein.
 * En haut, les emplacements d'équipement ; puis une carte par personnage
 * possédé (rareté, bonus avec valeur et intervalle, reroll avec coût et
 * verrou d'un bonus, Équiper / Retirer) ; enfin les personnages non obtenus,
 * grisés. Lit une vue calculée par la simulation (`CrewView`) ; émet des commandes.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { Command, CrewBonusType, CrewBonusView, CrewCardView, CrewMetier, CrewRerollCost, CrewView, GameData } from '../core/types';
import { crewImg, framedCrew, skinButton, uiImg, withImage } from './artwork';
import { TOUCH_TARGET_PX, Z_SCREEN } from './layout';

export interface EquipageHandle {
  open(): void;
  close(): void;
  /** À chaque image : rafraîchit l'écran ouvert si le monde a changé. */
  update(): void;
  destroy(): void;
}

export const BONUS_LABELS: Readonly<Record<CrewBonusType, string>> = {
  vitesse: 'Vitesse des machines',
  chancePiece: 'Chance de pièce rare',
  prixVente: 'Prix de vente',
  coutAmelioration: 'Coût des améliorations',
  mineProduction: 'Production de la mine',
  mineValeur: 'Valeur des gemmes',
  mineRare: 'Chance de gemme rare',
  mineCout: 'Coût des foreuses',
  portPrises: 'Prises du port',
  portValeur: 'Valeur du poisson',
  portLegende: 'Chance de prise légendaire',
  portCout: 'Coût des filets et bateaux',
};

const METIERS: Readonly<Record<CrewMetier, string>> = { usine: '🏭 Usine', mine: '⛏️ Mine', port: '⚓ Port' };
/** Les réductions s'affichent en moins. */
const REDUCTIONS: ReadonlySet<CrewBonusType> = new Set(['coutAmelioration', 'mineCout', 'portCout']);
const FONT = '600 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** « Vitesse des machines +4 % (2–5 %) » ; les réductions en moins. */
export function bonusText(b: Readonly<CrewBonusView>): string {
  const sign = REDUCTIONS.has(b.type) ? '−' : '+';
  return `${BONUS_LABELS[b.type]} ${sign}${b.valeur} % (${b.min}–${b.max} %)`;
}

/** « 3 🔩 · 5 🐟 · 1 💎 » (parties nulles omises). */
export function costText(cost: Readonly<CrewRerollCost>, data: Readonly<GameData>): string {
  const parts = Object.entries(cost.pieces).filter(([, n]) => n > 0).map(([id, n]) => `${n} ${data.pieces?.find((p) => p.id === id)?.icone ?? id}`);
  if (cost.poissons > 0) parts.push(`${cost.poissons} ${data.peche?.textes.icone ?? '🐟'}`);
  if (cost.gemmes > 0) parts.push(`${cost.gemmes} 💎`);
  return parts.length === 0 ? 'gratuit' : parts.join(' · ');
}

/** Vrai si le stock du joueur couvre le coût. */
export function canAfford(v: Readonly<CrewView>, cost: Readonly<CrewRerollCost>): boolean {
  return Object.entries(cost.pieces).every(([id, n]) => (v.pieces[id] ?? 0) >= n) && v.poissons >= cost.poissons && v.gemmes >= cost.gemmes;
}

/** Ligne des bonus totaux des équipés, ou un rappel s'il n'y en a pas. */
export function totalsText(v: Readonly<CrewView>): string {
  const parts = (Object.entries(v.totaux) as Array<[CrewBonusType, number]>).map(([t, n]) => `${BONUS_LABELS[t]} ${REDUCTIONS.has(t) ? '−' : '+'}${n} %`);
  return parts.length === 0 ? 'Aucun bonus actif : équipe des personnages.' : parts.join(' · ');
}

function el(tag: string, style: Partial<CSSStyleDeclaration> = {}, text = ''): HTMLElement {
  const node = document.createElement(tag);
  Object.assign(node.style, style);
  node.textContent = text;
  return node;
}

export function initEquipage(
  host: HTMLElement,
  view: () => CrewView,
  data: Readonly<GameData>,
  emit: (cmd: Command) => void,
  /** Compteur de modifications du monde : l'écran ouvert se redessine quand il change. */
  revision: () => number,
): EquipageHandle {
  let visible = false;
  let shown = -1;
  /** Bonus verrouillé choisi par personnage (index), pour le prochain reroll. */
  const locks = new Map<string, number>();
  const colorOf = (c: CrewCardView): string => data.equipage?.raretes[c.def.rarete].couleur ?? '#b8bcc2';
  const rarityName = (c: CrewCardView): string => data.equipage?.raretes[c.def.rarete].nom ?? c.def.rarete;

  const screen = el('div', {
    position: 'fixed',
    inset: '0',
    zIndex: Z_SCREEN,
    display: 'none',
    flexDirection: 'column',
    boxSizing: 'border-box',
    paddingTop: 'env(safe-area-inset-top, 0px)',
    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
    font: FONT,
    color: '#e8e8e8',
    background: '#1d2027',
    userSelect: 'none',
  });
  screen.dataset.forgeCrew = '';
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-label', "L'équipage");
  const header = el('div', { padding: '10px 12px', textAlign: 'center', fontSize: '18px' }, "L'équipage");
  if (uiImg('crew', 1)) withImage(header, uiImg('crew', 28));
  else header.textContent = "🍻 L'équipage";
  if (uiImg('crew', 1)) header.style.justifyContent = 'center';
  const slotsRow = el('div', { display: 'flex', gap: '8px', padding: '0 12px' });
  const totals = el('div', { padding: '6px 12px', textAlign: 'center', color: '#c9cdd6', fontWeight: '400' });
  const wallet = el('div', { padding: '0 12px 6px', textAlign: 'center', color: '#9aa0ab', fontWeight: '400' });
  const content = el('div', { flex: '1', overflowY: 'auto', touchAction: 'pan-y', padding: '0 12px', display: 'flex', flexDirection: 'column', gap: '10px' });
  const footer = el('div', { padding: '8px 12px' });
  screen.append(header, slotsRow, totals, wallet, content, footer);

  const button = (label: string, style: Partial<CSSStyleDeclaration>, onPress: () => void, enabled = true): HTMLButtonElement => {
    const b = el('button', {
      minHeight: `${TOUCH_TARGET_PX}px`,
      border: 'none',
      borderRadius: '10px',
      font: 'inherit',
      color: '#14161b',
      background: enabled ? '#e8a33d' : '#4a4f5c',
      touchAction: 'manipulation',
      cursor: enabled ? 'pointer' : 'default',
      padding: '0 10px',
      ...style,
    }, label) as HTMLButtonElement;
    b.type = 'button';
    b.disabled = !enabled;
    // Recréés à chaque dessin : l'écouteur part avec le bouton.
    b.addEventListener('click', onPress);
    if (enabled && style.background === undefined) skinButton(b);
    return b;
  };
  const close = (): void => {
    visible = false;
    screen.style.display = 'none';
  };
  footer.appendChild(button('Fermer', { width: '100%' }, close));
  host.appendChild(screen);

  const card = (v: CrewView, c: CrewCardView): HTMLElement => {
    const box = el('div', { border: `3px solid ${colorOf(c)}`, borderRadius: '12px', padding: '10px', background: '#262a33' });
    box.dataset.forgeCrewCard = c.def.id;
    const portrait = framedCrew(c.def.id, c.def.rarete, 72);
    box.appendChild(withImage(el('div', { fontSize: '17px' }, `${portrait ? '' : `${c.def.emoji} `}${c.def.nom}`), portrait));
    box.appendChild(el('div', { color: colorOf(c) }, `${rarityName(c)} · ${METIERS[c.def.metier]}${c.slot === null ? '' : ` · équipé (${c.slot + 1})`}`));
    box.appendChild(el('div', { fontWeight: '400', color: '#c9cdd6', margin: '4px 0' }, c.def.histoire));
    const lock = locks.get(c.def.id);
    c.bonus.forEach((b, i) => {
      // Toucher un bonus le verrouille (ou le déverrouille) pour le prochain reroll.
      const line = button(`${lock === i ? '🔒' : '▫️'} ${bonusText(b)}`, { display: 'block', width: '100%', textAlign: 'left', margin: '4px 0', background: '#2c303a', color: '#e8e8e8' }, () => {
        if (locks.get(c.def.id) === i) locks.delete(c.def.id);
        else locks.set(c.def.id, i);
        render();
      });
      line.dataset.forgeCrewBonus = String(i);
      box.appendChild(line);
    });
    const actions = el('div', { display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' });
    const cost = lock === undefined ? c.cout : c.coutVerrou;
    if (cost !== null) {
      const label = `🎲 Reroll${lock === undefined ? '' : ' (🔒 1 gardé)'} : ${costText(cost, data)}`;
      const reroll = button(label, { flex: '1 1 100%' }, () => emit({ type: 'rerollCharacter', id: c.def.id, ...(lock === undefined ? {} : { verrou: lock }) }), canAfford(v, cost));
      reroll.dataset.forgeCrewReroll = '';
      actions.appendChild(reroll);
    }
    if (c.slot !== null) {
      const slot = c.slot;
      actions.appendChild(button('Retirer', { flex: '1 1 0' }, () => emit({ type: 'unequipCharacter', slot })));
    } else {
      const free = v.equipes.indexOf(null);
      if (free >= 0) actions.appendChild(button('Équiper', { flex: '1 1 0' }, () => emit({ type: 'equipCharacter', id: c.def.id, slot: free })));
      // Tout est pris : un bouton par emplacement à remplacer.
      else v.equipes.forEach((_, slot) => actions.appendChild(button(`Remplacer ${slot + 1}`, { flex: '1 1 0' }, () => emit({ type: 'equipCharacter', id: c.def.id, slot }))));
    }
    box.appendChild(actions);
    return box;
  };

  const render = (): void => {
    const v = view();
    slotsRow.replaceChildren(
      ...v.equipes.map((id, i) => {
        const c = id === null ? undefined : v.cartes.find((x) => x.def.id === id);
        const slot = el('div', { flex: '1', minHeight: '56px', borderRadius: '10px', border: `2px ${c ? 'solid' : 'dashed'} ${c ? colorOf(c) : '#4a4f5c'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '4px' }, c ? `${crewImg(c.def.id, 1) ? '' : `${c.def.emoji} `}${c.def.nom}` : `Emplacement ${i + 1}`);
        if (c) withImage(slot, crewImg(c.def.id, 40));
        slot.dataset.forgeCrewSlot = String(i);
        return slot;
      }),
    );
    totals.textContent = totalsText(v);
    const pieces = (data.pieces ?? []).map((p) => `${v.pieces[p.id] ?? 0} ${p.icone}`);
    wallet.textContent = `Pour les rerolls : ${[...pieces, `${v.poissons} ${data.peche?.textes.icone ?? '🐟'}`, `${v.gemmes} 💎`].join(' · ')}`;
    const owned = v.cartes.filter((c) => c.possede);
    const missing = v.cartes.filter((c) => !c.possede);
    const nodes: HTMLElement[] = owned.map((c) => card(v, c));
    if (owned.length === 0) nodes.push(el('div', { textAlign: 'center', color: '#9aa0ab', fontWeight: '400', padding: '12px' }, "Personne n'a encore rejoint ton équipage."));
    if (missing.length > 0) {
      nodes.push(el('div', { marginTop: '8px', color: '#9aa0ab' }, `À rencontrer (${missing.length})`));
      for (const c of missing) {
        const row = el('div', { opacity: '0.45', filter: 'grayscale(1)', border: '2px solid #3a3f4b', borderRadius: '10px', padding: '8px' }, `${crewImg(c.def.id, 1) ? '' : `${c.def.emoji} `}${c.def.nom} · ${rarityName(c)} · ${METIERS[c.def.metier]}`);
        withImage(row, crewImg(c.def.id, 40));
        row.dataset.forgeCrewMissing = c.def.id;
        nodes.push(row);
      }
    }
    content.replaceChildren(...nodes);
  };

  const refresh = (): void => {
    shown = revision();
    render();
  };

  return {
    open: () => {
      visible = true;
      screen.style.display = 'flex';
      refresh();
    },
    close,
    update: () => {
      if (visible && revision() !== shown) refresh();
    },
    destroy: () => {
      screen.remove();
    },
  };
}
