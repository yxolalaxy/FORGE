# FORGE — Design

Jeu d'usine web, mobile d'abord, inspiré de Builderment. On refait l'histoire de la technologie : on part du caillou et du bois, on finit par lancer des fusées, en fabriquant des objets réels avec des recettes simplifiées mais fidèles aux vrais procédés industriels.

## Piliers (toute feature doit en servir au moins un)
1. **Vrai** : recettes inspirées des procédés réels, progression par ères historiques. Chaque objet débloqué ouvre une fiche découverte (3-4 lignes : procédé, usage, date clé).
2. **Lisible** : grille 2D, toute info à un tap, jouable au pouce sur un écran de 6 pouces.
3. **Optimisable** : débits affichés en objets/minute, valeur de chaque objet.
4. **Honnête** : pas de pub, pas de pay-to-win, une seule monnaie (or).

## Boucle de jeu
Extracteurs sur gisements → tapis → machines (recettes) → labo de recherche (débloque bâtiments, recettes, upgrades) et vente contre de l'or → or = construction et upgrades. Fin de jeu : pas de tir, chaque lancement de fusée rapporte un score (puits infini).

## Corrections par rapport à Builderment
- Splitter à 2 sorties orientable (pas 3 forcées), filtre optionnel.
- Tapis souterrain posé en un geste, ajustable après.
- Bouton « i » toujours visible + panneau de débit par machine.
- Simulation séparée du rendu, tapis par segments (pas de ralentissement sur grosse usine).
- Une seule monnaie ; cosmétiques débloqués par succès.

## Ères (une seule mécanique de logistique nouvelle par ère)
| Ère | Objets | Nouvelle mécanique | Objet de passage |
|---|---|---|---|
| 1 Artisanat | planches, charbon de bois, briques, outils en pierre | tapis, extracteurs, labo | roue |
| 2 Âge du fer | fonte, acier, clous, engrenages, fil de cuivre | recettes à 2 intrants, splitters | outillage acier |
| 3 Révolution industrielle | verre, coke, piston, chaudière, rail | fluides et tuyaux | machine à vapeur |
| 4 Électricité | dynamo, moteur électrique, ampoule tungstène, batterie plomb | réseau électrique | centrale |
| 5 Électronique | silicium, wafer, transistor, puce, circuit imprimé, ordinateur | machines multi-étapes | ordinateur |
| 6 Aéronautique | aluminium, kérosène, superalliage nickel, turboréacteur, avion | pétrole, raffinerie multi-sorties | avion de ligne |
| 7 Spatial | titane, fibre de carbone, oxygène liquide, moteur-fusée, satellite, lanceur | pas de tir (puits infini) | lancements + score |

Exemples de chaînes :
- Acier : charbon → cokerie → coke ; minerai de fer + coke → haut fourneau → fonte ; fonte + oxygène → convertisseur → acier.
- Puce : sable + coke → four à arc → silicium → purification → tirage Czochralski → lingot → scie à fil → wafer ; wafer + cuivre → photolithographie → puce.

## Équilibrage de départ
- Valeur d'un objet = somme des valeurs des intrants × 1,2 par étape.
- Recette : 1 à 10 s. Machines : 3 tiers, débit ×1, ×2, ×4.
- Cibles de rythme : ère 2 en ~15 min, ordinateur en ~5 h.
- Tout vit en JSON dans `data/`, jamais codé en dur.

## Stack
TypeScript · Vite · PixiJS (WebGL) · UI en HTML/CSS par-dessus le canvas · IndexedDB + export en code texte · Vitest · PWA puis Capacitor · GitHub Pages.

## Architecture (non négociable)
1. Simulation à pas fixe 20 ticks/s, déterministe ; rendu à 60 fps avec interpolation.
2. Tapis simulés par segments (liste d'écarts), jamais objet par objet.
3. Données (objets, recettes, machines, ères) en JSON, séparées du code.
4. Toute action passe par une commande (`applyCommand`) → undo, blueprints, replays.
5. Progrès hors ligne calculé par débits moyens.

Arborescence cible :
```
src/core/types.ts   contrat partagé (WorldState, Command, ItemDef, RecipeDef, MachineDef, EraDef)
src/sim/            simulation
src/render/         PixiJS
src/ui/ src/input/  interface et gestes
src/save/           sauvegarde
data/               contenu JSON ; data/balance/ équilibrage
tools/balance/      script de simulation de partie
tests/              Vitest
docs/handoff/       notes de passation par fonctionnalité
```

## Roadmap
Durées à 3-5 h/semaine. On ne passe à la phase suivante que si son critère est rempli.

### Phase 0 — Fondations (2 sem.)
- F0.1 Socle Vite + TypeScript + PixiJS, déploiement GitHub Pages automatique.
- F0.2 Grille 64×64, caméra pan/zoom au doigt et à la souris.
- F0.3 Poser / supprimer une tuile (via une commande).
- **Fini quand** : sur téléphone, 1 000 tuiles posées à 60 fps.

### Phase 1 — Prototype jouable ère 1 (4-6 sem.)
- F1.1 Gisements + extracteurs.
- F1.2 Tapis par segments + pose en glissant.
- F1.3 Machines (scierie, four) + recettes ère 1 depuis JSON.
- F1.4 Labo de recherche, 3 recherches.
- F1.5 Sauvegarde locale.
- **Fini quand** : partie de 15 min jouable de bout en bout ; un ami joue sans explication.

### Porte 1 — Est-ce fun ?
3 testeurs. Sans « encore 5 minutes », on retravaille la phase 1 avant tout contenu.

### Phase 2 — Économie et progression (4 sem.)
Or, valeurs, 3 tiers d'upgrade, splitter 2 sorties, tapis souterrain, panneau de débit, fiches découverte.
**Fini quand** : ères 1 et 2 complètes (~45 min).

### Phase 3 — Confort (3-4 sem.)
Undo/redo, copier-coller, blueprints, tutoriel. **Fini quand** : un nouveau joueur finit l'ère 1 sans aide.

### Phase 4 — Ères 3 à 5 (8-10 sem.)
Fluides, électricité, chaîne du silicium. **Fini quand** : ordinateur atteint en ~5 h.

### Phase 5 — Ères 6-7 + puits infini (8 sem.)
Pétrole, aluminium, turboréacteur, pas de tir + score. **Fini quand** : la première fusée décolle et le score continue.

### Phase 6 — Finition et sortie (4 sem.)
Art cohérent, sons, perf, PWA, itch.io, puis stores via Capacitor. **Fini quand** : en ligne, 20 joueurs hors entourage.
