/**
 * Menu de démarrage plein écran : Continuer, Nouvelle partie, Importer un code,
 * Options, Crédits. N'écrit rien lui-même : tout passe par les actions reçues.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import { iconText } from './artwork';
import { TOUCH_TARGET_PX, Z_SCREEN } from './layout';

export interface StartMenuActions {
  /** Une partie enregistrée a été chargée. */
  hasSave: boolean;
  /** Avertissement affiché sous le titre ('' : aucun). */
  notice: string;
  /** Efface la partie enregistrée et recommence. */
  onNewGame(): void;
  /** Relance l'îlot du naufrage dans une sauvegarde à part (la partie en cours n'est pas touchée). */
  onTutorial(): void;
  exportCode(): Promise<string>;
  /** Message d'erreur, ou null si le code est accepté. */
  importCode(code: string): Promise<string | null>;
  /** Dessine le fond de l'écran titre ; renvoie de quoi le retirer. */
  backdrop(parent: HTMLElement): () => void;
}

export interface StartMenuHandle {
  isOpen(): boolean;
}

const FONT = '600 15px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const OPTIONS_KEY = 'forge.options';
const OPTION_LABELS = { son: 'Son', vibrations: 'Vibrations' } as const;
type Options = Record<keyof typeof OPTION_LABELS, boolean>;

/** Préférences de l'appareil (hors sauvegarde de partie) : actives par défaut. */
function readOptions(): Options {
  const options: Options = { son: true, vibrations: true };
  try {
    const raw = JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? '{}') as Partial<Options> | null;
    for (const key of Object.keys(options) as Array<keyof Options>) if (raw?.[key] === false) options[key] = false;
  } catch {
    // Stockage bloqué ou illisible : valeurs par défaut.
  }
  return options;
}

export function initStartMenu(host: HTMLElement, actions: StartMenuActions): StartMenuHandle {
  let open = true;

  const screen = document.createElement('div');
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-label', 'Menu de démarrage');
  Object.assign(screen.style, {
    position: 'fixed',
    inset: '0',
    zIndex: Z_SCREEN,
    display: 'flex',
    overflowY: 'auto',
    isolation: 'isolate',
    padding: '16px',
    font: FONT,
    color: '#e8e8e8',
    textAlign: 'center',
    background: 'transparent',
  } satisfies Partial<CSSStyleDeclaration>);
  const card = document.createElement('div');
  Object.assign(card.style, {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    width: 'min(320px, 100%)',
    margin: 'auto auto 0',
    padding: '20px',
    borderRadius: '14px',
    border: '2px solid #3d2a14',
    background: 'rgba(95, 63, 34, 0.97)',
  } satisfies Partial<CSSStyleDeclaration>);
  screen.appendChild(card);

  const text = (content: string, tag: 'h1' | 'p' = 'p'): HTMLElement => {
    const el = document.createElement(tag);
    el.textContent = content;
    el.style.margin = '0';
    el.style.whiteSpace = 'pre-line';
    return el;
  };
  const MENU_ICONS: Readonly<Record<string, string>> = { 'Nouvelle partie': 'newgame', Options: 'settings', 'Exporter ma partie (code)': 'export', 'Importer un code': 'scroll' };
  const button = (label: string, onPress: () => void, background = '#8a5f36'): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    const icon = MENU_ICONS[label];
    if (icon === undefined) b.textContent = label;
    else iconText(b, icon, label, '');
    Object.assign(b.style, {
      minHeight: `${TOUCH_TARGET_PX + 8}px`,
      flexShrink: '0',
      border: '0',
      borderRadius: '10px',
      font: FONT,
      color: '#e8e8e8',
      background,
      touchAction: 'manipulation',
      cursor: 'pointer',
    } satisfies Partial<CSSStyleDeclaration>);
    b.addEventListener('click', onPress);
    return b;
  };
  const codeBox = (): HTMLTextAreaElement => {
    const area = document.createElement('textarea');
    area.rows = 5;
    area.spellcheck = false;
    Object.assign(area.style, {
      font: '12px/1.3 ui-monospace, monospace',
      borderRadius: '8px',
      padding: '8px',
      resize: 'none',
      userSelect: 'text',
      touchAction: 'auto',
    } satisfies Partial<CSSStyleDeclaration>);
    area.style.setProperty('-webkit-user-select', 'text');
    return area;
  };
  const show = (...children: HTMLElement[]): void => card.replaceChildren(...children);
  const back = (): HTMLButtonElement => button('Retour', main);
  const removeBackdrop = actions.backdrop(screen);
  const close = (): void => {
    open = false;
    removeBackdrop();
    screen.remove();
  };

  function main(): void {
    const resume = button('Continuer', close, '#3f7d32');
    show(
      text('FORGE', 'h1'),
      text(actions.notice || 'du caillou à la fusée'),
      ...(actions.hasSave ? [resume] : []),
      button('Nouvelle partie', actions.hasSave ? confirmNew : close),
      button('Refaire le tutoriel', confirmTutorial),
      button('Importer un code', importScreen),
      button('Options', options),
      button('Crédits', credits),
    );
  }

  function confirmTutorial(): void {
    show(text('Recommencer l’îlot du naufrage ? Ta partie en cours est conservée.'), button('Refaire le tutoriel', actions.onTutorial, '#3f7cac'), back());
  }

  function confirmNew(): void {
    show(text('Effacer la partie en cours et recommencer ?'), button('Effacer', actions.onNewGame, '#aa2828'), back());
  }

  function importScreen(): void {
    const area = codeBox();
    area.placeholder = 'Colle ton code FORGE1:…';
    const status = text(actions.hasSave ? 'La partie en cours sera remplacée.' : '');
    const load = button('Charger', () => {
      load.disabled = true;
      void actions.importCode(area.value).then((error) => {
        load.disabled = false;
        if (error !== null) status.textContent = error;
      });
    }, '#3f7d32');
    show(text('Importer un code'), area, status, load, back());
  }

  function options(): void {
    const items: HTMLElement[] = [text('Options')];
    const prefs = readOptions();
    for (const key of Object.keys(OPTION_LABELS) as Array<keyof Options>) {
      const label = (): string => `${OPTION_LABELS[key]} : ${prefs[key] ? 'oui' : 'non'}`;
      const toggle = button(label(), () => {
        prefs[key] = !prefs[key];
        toggle.textContent = label();
        try {
          localStorage.setItem(OPTIONS_KEY, JSON.stringify(prefs));
        } catch {
          // Stockage bloqué : le choix vaut pour cette visite.
        }
      });
      items.push(toggle);
    }
    if (actions.hasSave) items.push(button('Exporter ma partie (code)', exportScreen));
    if (document.fullscreenEnabled) {
      items.push(button('Plein écran', () => {
        void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
      }));
    }
    show(...items, back());
  }

  function exportScreen(): void {
    const area = codeBox();
    area.readOnly = true;
    const status = text('Garde ce code pour retrouver ta partie.');
    const copy = button('Copier', () => {
      area.select();
      const failed = (): void => {
        status.textContent = 'Copie impossible : sélectionne le code à la main.';
      };
      if (!navigator.clipboard) return failed();
      void navigator.clipboard.writeText(area.value).then(() => {
        status.textContent = 'Code copié.';
      }, failed);
    }, '#3f7d32');
    void actions.exportCode().then(
      (code) => {
        area.value = code;
      },
      () => {
        status.textContent = 'Export impossible sur cet appareil.';
      },
    );
    show(text('Exporter ma partie'), area, status, copy, back());
  }

  function credits(): void {
    show(text('Crédits'), text('FORGE — du caillou à la fusée\nUn jeu d’usine pour mobile.\n\nTypeScript · PixiJS · Vite'), back());
  }

  main();
  host.appendChild(screen);
  return { isOpen: () => open };
}
