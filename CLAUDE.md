# FORGE — jeu d'usine mobile (« du caillou à la fusée »)

Jeu d'usine 2D sur navigateur, pensé pour le mobile. Objets et recettes réels, progression en 7 ères.
TypeScript + Vite + PixiJS (WebGL), UI en HTML/CSS par-dessus le canvas, déployé sur GitHub Pages.

## Commandes
- `npm run dev` : serveur Vite (accessible depuis le téléphone via l'IP locale)
- `npm run check` : typecheck + tests + build. **À lancer avant de dire qu'une tâche est finie.**
- `npm test -- <fichier>` : un seul fichier de test

## Architecture (à respecter)
- `src/core/types.ts` : contrat partagé (état du monde, commandes, schémas). Le modifier = le signaler explicitement.
- `src/sim/` : simulation déterministe à pas fixe (20 ticks/s). **Aucun import de PixiJS ni du DOM.**
- `src/render/` : PixiJS, lit l'état du monde sans jamais le modifier, interpole à 60 i/s.
- `src/ui/`, `src/input/` : gestes → commandes ; panneaux HTML.
- `src/save/` : IndexedDB, export en code texte, progrès hors ligne.
- `data/` : objets, recettes, machines, ères en JSON. Aucune valeur d'équilibrage en dur dans le code.
- Toute modification du monde passe par une **commande** (poser, tourner, détruire) → annuler/rétablir et blueprints.
- Tapis simulés **par segments** (liste d'écarts), jamais objet par objet.

## Conventions
- TypeScript strict, pas de `any`. Fonctions pures dans `src/sim/` autant que possible.
- Chaque règle de simulation a un test Vitest (débit d'un tapis, durée d'une recette…).
- Budget perf : 60 i/s sur téléphone avec 1 000+ tuiles. Pas d'allocation par tick dans les boucles chaudes.
- Commits petits, message en français à l'impératif (« Ajoute le splitter à 2 sorties »).

## Façon de travailler
- Lis seulement les fichiers nécessaires à la tâche ; ne parcours pas tout le dépôt.
- Tâche floue ou qui touche plus de 3 fichiers → propose d'abord un plan court.
- Ne touche pas aux dossiers hors du périmètre demandé.
- Réponses courtes : ce qui a changé, résultat de `npm run check`, ce qui reste à faire.
- Pas de sous-agents sauf demande explicite. 
- Les tests se lancent avec `npm run check`.
## État actuel
Phase 0 terminée (grille, caméra, pose de tuiles, déploiement). En cours : phase 1, prototype jouable de l'ère 1.
Plan complet : https://claude.ai/artifact/QiKUTM3eZ8mixgjfcuQjiy (ne pas le recopier ici).
