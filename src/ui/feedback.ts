/**
 * Retour de refus (F1.1, F1.2) : message français bref, HTML/CSS au-dessus de la
 * barre d'outils. `pointer-events: none` (ne capte jamais un geste),
 * `aria-live="polite"`. Un nouveau refus remplace le précédent.
 * N'importe ni pixi.js, ni src/render/, ni src/sim/.
 */
import type { CommandRejectReason } from '../core/types';
import { STRIP_VAR, TOOLBAR_HEIGHT_PX, Z_FEEDBACK } from './layout';

export interface FeedbackHandle {
  /** `tools` : noms des outils qui manquent ('missingTool'). */
  showRefusal(reason: CommandRejectReason, tools?: readonly string[]): void;
  /** Message libre (F1.5 : problème de sauvegarde), affiché plus longtemps. */
  showMessage(text: string): void;
  destroy(): void;
}

/** Durée d'affichage d'un message (ms). */
export const FEEDBACK_DURATION_MS = 1500;
/** Durée d'un message libre (ms). */
export const MESSAGE_DURATION_MS = 6000;

/** Texte affiché pour chaque raison de refus. */
export function refusalMessage(reason: CommandRejectReason, tools: readonly string[] = []): string {
  switch (reason) {
    case 'noGeyser':
      return 'Se pose seulement sur une source chaude';
    case 'noMerchant':
      return 'Le marchand est parti';
    case 'noRoom':
      return 'Pas assez de place dans les entrepôts';
    case 'fixed':
      return 'Ouvrage des anciens : indestructible';
    case 'invalidCoord':
      return 'Case invalide';
    case 'outOfBounds':
      return 'Hors de la carte';
    case 'occupied':
      return 'Case occupée';
    case 'empty':
      return 'Rien à démolir ici';
    case 'unknownMachine':
      return 'Machine inconnue';
    case 'invalidDirection':
      return 'Orientation invalide';
    case 'emptyPath':
      return 'Tracé vide';
    case 'duplicateCell':
      return 'Le tracé repasse sur une case';
    case 'locked':
      return 'Verrouillé : termine d’abord la recherche ou la quête';
    case 'unknownResearch':
      return 'Recherche inconnue';
    case 'researchDone':
      return 'Recherche déjà acquise';
    case 'researchLocked':
      return 'Il manque un prérequis';
    case 'noUpgrade':
      return 'Pas d’amélioration possible';
    case 'notEnoughGold':
      return 'Pas assez d’or';
    case 'notEnoughPieces':
      return 'Pas assez de pièces';
    case 'alreadyGranted':
      return 'Capital déjà reçu';
    case 'tunnelShape':
      return 'Glisse tout droit, avec une case entre les deux bouts';
    case 'tunnelTooLong':
      return 'Souterrain trop long';
    case 'invalidSlot':
      return 'Sortie inconnue';
    case 'unknownItem':
      return 'Objet inconnu';
    case 'noRotation':
      return 'Cette construction n’a pas de sens';
    case 'notSpotted':
      return 'Cette parcelle n’est pas à défricher';
    case 'noClearing':
      return 'Défrichage pas encore possible';
    case 'missingTool':
      return tools.length > 0 ? `Il manque en stock : ${tools.join(' ou ')}` : 'Il manque l’outil en stock';
    case 'notEnoughItems':
      return 'Pas assez d’objets en stock';
    case 'water':
      return 'Rien ne se construit sur l’eau';
    case 'noWater':
      return 'Se pose au bord de l’eau';
    case 'mixedSources':
      return 'Une seule sorte de source par réseau';
    case 'adminDisabled':
      return 'Réservé au mode admin';
    case 'invalidAmount':
      return 'Montant invalide';
    case 'nothingToUndo':
      return 'Rien à annuler';
    case 'noOrder':
      return 'Cette commande n’est plus là';
    case 'sea':
      return 'On ne construit pas en mer';
    case 'notCleared':
      return 'Parcelle pas encore défrichée';
    case 'noDuplicate':
      return 'Pas de doublon à donner';
    case 'notAvailable':
      return 'Plus d’exemplaire à exposer';
    default: {
      const never: never = reason;
      return never;
    }
  }
}

export function initFeedback(host: HTMLElement): FeedbackHandle {
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.dataset.forgeFeedback = '';
  Object.assign(el.style, {
    position: 'fixed',
    left: '50%',
    bottom: `calc(${TOOLBAR_HEIGHT_PX + 12}px + var(${STRIP_VAR}, 0px) + env(safe-area-inset-bottom, 0px))`,
    transform: 'translateX(-50%)',
    zIndex: Z_FEEDBACK,
    maxWidth: 'calc(100vw - 32px)',
    padding: '10px 14px',
    borderRadius: '10px',
    font: '600 15px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    textAlign: 'center',
    color: '#ffffff',
    background: 'rgba(170, 40, 40, 0.92)',
    pointerEvents: 'none',
    userSelect: 'none',
    visibility: 'hidden',
  } satisfies Partial<CSSStyleDeclaration>);
  host.appendChild(el);

  let timer: ReturnType<typeof setTimeout> | null = null;

  const hide = (): void => {
    timer = null;
    el.style.visibility = 'hidden';
    el.textContent = '';
  };

  const show = (text: string, durationMs: number): void => {
    if (timer !== null) clearTimeout(timer);
    el.textContent = text;
    el.style.visibility = 'visible';
    timer = setTimeout(hide, durationMs);
  };

  return {
    showRefusal: (reason, tools) => show(refusalMessage(reason, tools), FEEDBACK_DURATION_MS),
    showMessage: (text) => show(text, MESSAGE_DURATION_MS),
    destroy: () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      el.remove();
    },
  };
}
