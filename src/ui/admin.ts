/**
 * Panneau du mode admin (`?admin`) : or, recherches, île défrichée, commandes
 * clients, outils, énergie illimitée, vitesse.
 * Replié derrière un bouton, à droite, entre le bandeau du haut et le bouton
 * « Nouvelle partie » : il ne recouvre ni la barre d'outils ni le bloc
 * or / marché / énergie. N'écrit jamais le monde : émet des commandes.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { Command, GameData, GemmesDef, SiteId, WorldState } from '../core/types';
import { TOOLBAR_HEIGHT_PX, TOUCH_TARGET_PX, Z_TOOLBAR } from './layout';

export interface AdminPanelHandle {
  /** À chaque image : ne touche au DOM que si l'énergie illimitée a changé. */
  update(): void;
  /** Outils de la mine de gemmes : montrés seulement dans la grotte. */
  setMine(inMine: boolean): void;
  /** Outils du port de pêche : montrés seulement au port. */
  setPort(inPort: boolean): void;
  destroy(): void;
}

/** Montants des boutons « + or » (outil de test, pas de l'équilibrage). */
const GOLD_STEPS = [1_000, 100_000] as const;
const SPEEDS = [1, 5, 20] as const;
/** Gemmes données d'un coup, heures avancées (outils de test, pas de l'équilibrage). */
const GEM_GIFT = 10;
const MINE_HOURS = [1, 24] as const;
/** Place laissée en haut au bandeau de recherche (px CSS). */
const TOP_PX = 96;

const FONT = '600 14px/1.25 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function initAdminPanel(
  host: HTMLElement,
  world: Readonly<WorldState>,
  emit: (cmd: Command) => void,
  setSpeed: (speed: number) => void,
  /** Données de la mine et du port (outils de ces sites) ; absent : pas d'outils de site. */
  data?: Readonly<GameData>,
): AdminPanelHandle {
  const listeners: Array<{ el: HTMLElement; fn: () => void }> = [];
  const button = (label: string, onPress: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    Object.assign(b.style, {
      flex: '0 0 auto',
      minWidth: `${TOUCH_TARGET_PX}px`,
      minHeight: `${TOUCH_TARGET_PX}px`,
      padding: '0 10px',
      border: '2px solid #3d2a14',
      borderRadius: '10px',
      font: FONT,
      color: '#14161b',
      background: '#e8a33d',
      touchAction: 'manipulation',
      pointerEvents: 'auto',
      cursor: 'pointer',
    } satisfies Partial<CSSStyleDeclaration>);
    b.addEventListener('click', onPress);
    listeners.push({ el: b, fn: onPress });
    return b;
  };

  // Le conteneur ne capte aucun geste : seuls les boutons et le panneau le font.
  const root = document.createElement('div');
  root.dataset.forgeAdmin = '';
  Object.assign(root.style, {
    position: 'fixed',
    top: `calc(${TOP_PX}px + env(safe-area-inset-top, 0px))`,
    bottom: `calc(${TOOLBAR_HEIGHT_PX + TOUCH_TARGET_PX + 16}px + env(safe-area-inset-bottom, 0px))`,
    right: 'calc(4px + env(safe-area-inset-right, 0px))',
    zIndex: Z_TOOLBAR,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '4px',
    pointerEvents: 'none',
    userSelect: 'none',
  } satisfies Partial<CSSStyleDeclaration>);

  const panel = document.createElement('div');
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Actions admin');
  Object.assign(panel.style, {
    display: 'none',
    flexDirection: 'column',
    gap: '6px',
    width: '176px',
    minHeight: '0',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    touchAction: 'pan-y',
    pointerEvents: 'auto',
    padding: '8px',
    boxSizing: 'border-box',
    borderRadius: '12px',
    background: 'rgba(20, 22, 27, 0.92)',
  } satisfies Partial<CSSStyleDeclaration>);

  let open = false;
  const toggle = button('Admin', () => {
    open = !open;
    panel.style.display = open ? 'flex' : 'none';
    toggle.setAttribute('aria-expanded', String(open));
  });
  toggle.setAttribute('aria-expanded', 'false');

  for (const amount of GOLD_STEPS) {
    panel.appendChild(button(`+${amount.toLocaleString('fr-FR')} or`, () => emit({ type: 'adminAddGold', amount })));
  }
  panel.appendChild(button('Tout débloquer', () => emit({ type: 'adminUnlockAll' })));
  panel.appendChild(button('Nouveau passage marchand', () => emit({ type: 'adminMerchant', now: Date.now() })));
  panel.appendChild(button('Événements naturels', () => emit({ type: 'adminEvent', now: Date.now() })));
  panel.appendChild(button('Toutes les recherches', () => emit({ type: 'adminUnlockResearch' })));
  panel.appendChild(button('Défricher toute l’île', () => emit({ type: 'adminClearIsland' })));
  panel.appendChild(button('Nouvelle commande', () => emit({ type: 'adminOrder', action: 'offer' })));
  panel.appendChild(button('Honorer la commande', () => emit({ type: 'adminOrder', action: 'complete' })));
  panel.appendChild(button('Toutes les trouvailles (+1)', () => emit({ type: 'adminAddFinds' })));
  panel.appendChild(button('+50 pièces rares (rivets…)', () => emit({ type: 'adminAddPieces', amount: 50 })));
  for (const t of data?.boites ?? []) panel.appendChild(button(`+1 ${t.icone} ${t.nom}`, () => emit({ type: 'grantBox', palier: t.id, count: 1 })));
  panel.appendChild(button('Finir les projets', () => emit({ type: 'adminCompleteProjects' })));
  // Équipage : donne le prochain personnage pas encore obtenu (en attendant les boîtes).
  if ((data?.personnages ?? []).length > 0) {
    panel.appendChild(
      button('Donner un personnage', () => {
        const next = data?.personnages?.find((c) => world.crew?.possedes[c.id] === undefined);
        if (next !== undefined) emit({ type: 'grantCharacter', id: next.id });
      }),
    );
  }
  const tools = button('', () => emit({ type: 'adminSetTools', enabled: !world.admin?.tools }));
  panel.appendChild(tools);
  const power = button('', () => emit({ type: 'adminSetUnlimitedPower', enabled: !world.admin?.unlimitedPower }));
  panel.appendChild(power);

  // Mine de gemmes et port de pêche : outils groupés, cachés hors du site.
  const siteTools = (site: SiteId, def: Readonly<GemmesDef> | undefined): HTMLDivElement => {
    const box = document.createElement('div');
    box.dataset.forgeAdminSite = site;
    if (site === 'mine') box.dataset.forgeAdminMine = '';
    Object.assign(box.style, { display: 'none', flexDirection: 'column', gap: '6px', flex: '0 0 auto' } satisfies Partial<CSSStyleDeclaration>);
    if (def === undefined) return box;
    const state = () => (site === 'port' ? world.peche : world.gemmes);
    const act = (action: Extract<Command, { type: 'adminGems' }>['action']): void => emit({ type: 'adminGems', now: Date.now(), fuseau: -new Date().getTimezoneOffset(), action, site });
    const engins = def.textes.engins.toLowerCase();
    const label = document.createElement('div');
    label.textContent = `${def.textes.icone} ${def.textes.titre}`;
    Object.assign(label.style, { font: FONT, color: '#f3e3c3' } satisfies Partial<CSSStyleDeclaration>);
    box.appendChild(label);
    for (const g of def.gemmes) box.appendChild(button(`+${GEM_GIFT} ${g.icone} ${g.nom}`, () => act({ kind: 'donner', gemme: g.id, qte: GEM_GIFT })));
    box.appendChild(button(`Finir le cycle (${engins})`, () => act({ kind: 'cycle' })));
    box.appendChild(button(`Remplir (${engins})`, () => act({ kind: 'remplir' })));
    for (const h of MINE_HOURS) box.appendChild(button(`Avancer le temps de ${h} h`, () => act({ kind: 'avancer', heures: h })));
    box.appendChild(button('Série +1 jour', () => act({ kind: 'serie', jours: (state()?.serie ?? 0) + 1 })));
    box.appendChild(button('Réinitialiser la série', () => act({ kind: 'serie', jours: 0 })));
    box.appendChild(button('Heure de récolte : maintenant', () => act({ kind: 'heureMaintenant' })));
    if (def.balance.evenements) box.appendChild(button('Événement du jour suivant', () => act({ kind: 'evenement' })));
    if (def.balance.clients) box.appendChild(button(`Nouvelle commande (${def.balance.clients.nom})`, () => act({ kind: 'commande' })));
    if ((def.legendaires ?? []).length > 0) box.appendChild(button('Donner une légende', () => act({ kind: 'legende' })));
    box.appendChild(
      button('Engin : tier +1', () => {
        // Premier emplacement qui peut monter (libre compris) : passe au tier suivant, gratuitement.
        const max = def.balance.tiers.length;
        for (let i = 0; i < def.carte.emplacements.length; i += 1) {
          const tier = state()?.foreuses[i]?.tier ?? 0;
          if (tier < max) return act({ kind: 'tier', slot: i, tier: tier + 1 });
        }
      }),
    );
    return box;
  };
  const mine = siteTools('mine', data?.gemmes);
  const port = siteTools('port', data?.peche);
  panel.appendChild(mine);
  panel.appendChild(port);

  const speeds = document.createElement('div');
  Object.assign(speeds.style, { display: 'flex', gap: '4px', flex: '0 0 auto' } satisfies Partial<CSSStyleDeclaration>);
  const speedButtons: HTMLButtonElement[] = [];
  const select = (speed: number): void => {
    SPEEDS.forEach((s, i) => {
      const b = speedButtons[i]!;
      b.setAttribute('aria-pressed', String(s === speed));
      b.style.background = s === speed ? '#ffc54d' : '#f3e3c3';
    });
  };
  for (const s of SPEEDS) {
    const b = button(`×${s}`, () => {
      setSpeed(s);
      select(s);
    });
    b.style.flex = '1 1 0';
    b.style.padding = '0';
    speedButtons.push(b);
    speeds.appendChild(b);
  }
  select(1);
  panel.appendChild(speeds);

  root.appendChild(toggle);
  root.appendChild(panel);
  host.appendChild(root);

  let shown: boolean | null = null;
  let shownTools: boolean | null = null;
  const update = (): void => {
    const given = world.admin?.tools === true;
    if (given !== shownTools) {
      shownTools = given;
      tools.textContent = `Tous les outils : ${given ? 'oui' : 'non'}`;
      tools.setAttribute('aria-pressed', String(given));
    }
    const on = world.admin?.unlimitedPower === true;
    if (on === shown) return;
    shown = on;
    power.textContent = `Énergie illimitée : ${on ? 'oui' : 'non'}`;
    power.setAttribute('aria-pressed', String(on));
  };
  update();

  return {
    update,
    setMine: (inMine: boolean) => {
      mine.style.display = inMine && data?.gemmes !== undefined ? 'flex' : 'none';
    },
    setPort: (inPort: boolean) => {
      port.style.display = inPort && data?.peche !== undefined ? 'flex' : 'none';
    },
    destroy: () => {
      for (const { el, fn } of listeners) el.removeEventListener('click', fn);
      listeners.length = 0;
      root.remove();
    },
  };
}
