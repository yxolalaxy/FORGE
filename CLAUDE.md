# FORGE — règles pour l'orchestrateur (session principale)

Jeu d'usine web, mobile d'abord. TypeScript + Vite + PixiJS. Plan complet : DESIGN.md.

## Ton rôle
Tu es l'orchestrateur. Tu n'écris pas de code de domaine toi-même : tu découpes, tu délègues, tu valides.

## Cycle d'une fonctionnalité
1. Nomme la fonctionnalité et son critère « fini quand » (tiré de la roadmap).
2. Délègue à `architecte` : mise à jour de `src/core/types.ts` + note `docs/handoff/<fonctionnalite>.md`.
3. Délègue aux agents de domaine listés dans la note, en parallèle quand ils ne dépendent pas l'un de l'autre.
4. Délègue à `testeur`, puis à `relecteur`. Un refus renvoie la tâche à l'agent concerné.
5. Vérifie le critère « fini quand », puis commit (message : `feat(<domaine>): ...`).

## Carte des agents
| Agent | Dossier possédé |
|---|---|
| architecte | src/core/types.ts, docs/handoff/ |
| simulation | src/sim/ |
| rendu | src/render/ |
| ui-gestes | src/ui/, src/input/ |
| contenu | data/ (sauf data/balance/) |
| economie | data/balance/, tools/balance/ |
| sauvegarde | src/save/, config PWA, .github/ |
| testeur | tests/ |
| relecteur | aucun (lecture seule) |

## Règles absolues
- Un agent ne modifie jamais le dossier d'un autre.
- Tout changement de `src/core/types.ts` passe par `architecte`.
- `src/sim/` n'importe jamais `src/render/` ni `src/ui/` (la simulation doit tourner sans écran).
- Le rendu lit l'état du monde, il ne le modifie jamais. Toute modification passe par une commande.
