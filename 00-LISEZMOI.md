# Dossier « monde » de FORGE

À placer dans le dépôt : `docs/monde/`.

| Fichier | Pour qui | Contenu |
|---|---|---|
| `01-vision.md` | toi + Claude Code (seulement si une étape le demande) | règles, ères × régions, histoire en bref, PNJ |
| `regions.json` | Claude Code | carte 128 x 128, régions, ressources, repères, problèmes, passages, événements |
| `histoire.json` | Claude Code | prologue, journal des Bâtisseurs, quêtes et dialogues, rumeurs |
| `ilot-tutoriel.json` | Claude Code | îlot du naufrage, étapes du tutoriel |
| `02-prompts-claude-code.md` | toi | un prompt par étape, à coller tel quel |
| `ajout-CLAUDE.md` | toi | quelques lignes à coller dans le CLAUDE.md du dépôt |

## Économiser les crédits Claude Code
1. Colle `ajout-CLAUDE.md` dans ton CLAUDE.md une fois pour toutes.
2. `/clear` avant chaque étape. Un prompt = une étape.
3. Chaque prompt dit à Claude Code quels fichiers lire : il ne parcourt pas tout le dépôt.
4. Les données sont déjà en JSON : Claude Code écrit des chargeurs, il ne réécrit pas de contenu.
5. Sonnet par défaut ; Opus seulement après deux échecs sur une étape.
6. Si une étape déraille, `/clear` et recolle le prompt plutôt que d'enchaîner les corrections dans la même session.
