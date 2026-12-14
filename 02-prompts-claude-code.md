# FORGE — Prompts pour Claude Code (refonte du monde)

Mode d'emploi :
- Une étape = une session. Tape `/clear` avant chaque étape.
- Copie-colle le bloc de l'étape, rien d'autre.
- Modèle : Sonnet pour toutes les étapes. Passe en Opus seulement si une étape échoue deux fois.
- Ordre conseillé : E1 → E9 dans l'ordre. E10 se répète à chaque nouvelle ère. E11 vient plus tard.
- Commite après chaque étape validée.

---

## E1 — Menu de démarrage + version de sauvegarde (coût S)

```
Tâche : ajouter un écran titre à FORGE et versionner la sauvegarde.
Ne lis pas docs/monde/ : cette étape n'en a pas besoin.
1. Écran titre avant le jeu : fond = silhouette de l'île + tour de lancement (formes simples en PixiJS, pas de nouvelle image), titre « FORGE », sous-titre « du caillou à la fusée ».
   Boutons : Continuer (seulement si une sauvegarde existe), Nouvelle partie (demande confirmation si une sauvegarde existe), Importer un code, Options (son, vibrations), Crédits.
2. Ajoute un champ « version » à la sauvegarde (version actuelle = 1) et une fonction de migration par version (vide pour l'instant). Une sauvegarde de version inconnue doit proposer une nouvelle partie au lieu de planter.
Contraintes : tactile d'abord, gros boutons ; ne touche pas à la simulation.
Repère les fichiers concernés par une recherche ciblée (grep), ne lis pas tout le dépôt.
Fin : un seul build, puis un résumé en 5 lignes max.
```

## E2 — Générateur d'île + aperçu PNG (coût M)

```
Tâche : écrire un script hors jeu qui génère la carte de la grande île au format JSON de Tiled (.tmj, isométrique).
Lis uniquement : docs/monde/regions.json, et la liste légendée des tuiles du pack graphique (fichier de légendes) pour associer chaque terrain à une tuile.
1. scripts/gen-ile.ts (lancé par `npm run gen:ile`) :
   - grille 128 x 128, graine fixe (carte.graine) : même entrée = même carte ;
   - forme d'île par bruit + masque radial, environ 60 % de terre, eau profonde autour ;
   - attribution de chaque tuile de terre à la région la plus proche (Voronoi pondéré par le rayon), contours irréguliers ;
   - terrains par région (principal + secondaires), rivières selon les points donnés, falaise autour du Centre sauf la case de la porte ;
   - Îlot noir séparé par de l'eau, avec des récifs.
   - Sortie public/maps/ile.tmj avec : un calque de tuiles « terrain », un calque de tuiles « region » (identifiant de région par case), un calque d'objets « contenu » (gisements, repères, épaves, passages, silhouettes) avec le nom exact tiré de regions.json.
2. Le même script exporte scripts/out/ile-apercu.png (1 pixel = 1 case, une couleur par terrain, un point blanc par repère, un point rouge par passage).
3. Regarde l'aperçu PNG et corrige jusqu'à ce que : chaque région soit d'un seul tenant, les passages soient sur les frontières, aucun repère ne soit dans l'eau.
4. Même principe pour l'îlot tutoriel : docs/monde/ilot-tutoriel.json → public/maps/ilot.tmj (+ aperçu).
Ne modifie aucun fichier du jeu dans cette étape.
Fin : un résumé en 5 lignes max et le chemin des aperçus.
```

## E3 — Chargement de la carte en jeu (coût M)

```
Tâche : faire charger par le jeu la carte public/maps/ile.tmj à la place de la carte fixe actuelle.
Lis uniquement : le format de public/maps/ile.tmj (les 50 premières lignes suffisent), et les fichiers de la carte et du rendu actuels (trouve-les par grep).
1. Chargeur .tmj : terrains, régions, objets. Garde l'interface existante de la carte pour que le reste du code ne change pas.
2. Rendu par morceaux de 16 x 16 : ne dessine que les morceaux visibles à l'écran. Objectif : 60 i/s au zoom minimal sur mobile.
3. Brouillard : il cache le sol, mais les objets du calque « contenu » dont le nom figure dans carte.silhouettes_hors_brouillard (docs/monde/regions.json) s'affichent en ombre chinoise au-dessus du brouillard.
4. Passe la version de sauvegarde à 2. Les sauvegardes de version 1 proposent une nouvelle partie (c'est voulu, l'île a changé).
Fin : un seul build, puis un résumé en 5 lignes max.
```

## E4 — Brancher le contenu existant sur la nouvelle île (coût M)

```
Tâche : relier les objets du calque « contenu » de ile.tmj aux systèmes existants (gisements, repères, épaves, rivières, tourbe à stock limité, sources chaudes, port, marchand, cabane, trouvailles).
Lis uniquement : docs/monde/regions.json (régions cote et collines) et les fichiers de ces systèmes (trouve-les par grep).
Règle : rien de l'existant n'est supprimé, tout est replacé. Les 20 trouvailles existantes sont réparties entre Côte et Collines selon leur thème.
Les régions marais, falaises, lagune, volcan, centre et ilot_noir restent derrière le brouillard ; leur contenu « nouveau » sera ajouté plus tard.
Fin : un seul build, puis un résumé en 5 lignes max (+ la liste des repères existants que tu n'as pas pu placer, s'il y en a).
```

## E5 — Passages entre régions (coût M)

```
Tâche : généraliser le projet de livraison existant « réparer le pont » en système de passages.
Lis uniquement : docs/monde/regions.json (section passages) et le code du projet du pont (grep).
1. Un passage = un obstacle sur la carte + une livraison (ou une condition). Une fois livré, la région de destination devient défrichable.
2. Le pont existant devient le premier passage, sans changement de comportement.
3. Implémente : galerie, corniche, barque. Pour champ_de_lave, porte et recifs : crée-les mais laisse-les verrouillés avec le message « Bientôt » (leurs objets n'existent pas encore).
4. Les données des passages sont chargées depuis le JSON, aucune valeur en dur.
Fin : un seul build, puis un résumé en 5 lignes max.
```

## E6 — Îlot tutoriel (coût M)

```
Tâche : implémenter l'îlot du naufrage, décrit dans docs/monde/ilot-tutoriel.json, qui utilise public/maps/ilot.tmj.
Lis uniquement : ce JSON, la partie prologue et journal[n=1] de docs/monde/histoire.json, et le code de l'écran titre (E1).
1. « Nouvelle partie » lance l'îlot. Bouton « Passer le tutoriel » toujours visible.
2. Moteur d'étapes générique (texte, cible surlignée, condition) : il servira aussi aux quêtes en E7.
3. Prologue affiché à la découverte de la bouteille. Le radeau utilise le système de livraison existant.
4. À la fin : transition vers la grande île, arrivée à la Cabane du naufragé. On garde l'or et les recherches.
Fin : un seul build, puis un résumé en 5 lignes max.
```

## E7 — PNJ, quêtes, dialogues, journal des Bâtisseurs (coût M)

```
Tâche : ajouter les PNJ, les quêtes et le journal, à partir de docs/monde/histoire.json.
Lis uniquement : histoire.json, le moteur d'étapes créé en E6, et le code des repères (grep).
1. Chaque PNJ est attaché à son repère ; toucher le repère ouvre le dialogue (bulle en bas d'écran, une réplique par toucher).
2. Quêtes : types d'étape parler, decouvrir, livrer, construire, produire, resoudre. Une seule quête active par région, et un suivi compact à l'écran.
3. Journal des Bâtisseurs : nouvel onglet dans la cabane, à côté des trouvailles ; fragments manquants grisés.
4. Une récompense « plan » rend visible la recherche correspondante dans l'arbre (règle : tout se débloque par une recherche).
5. Implémente seulement les quêtes q_cote et q_collines. Les autres seront activées avec leur ère (E10).
Fin : un seul build, puis un résumé en 5 lignes max.
```

## E8 — Rumeurs, Corvin, cartes au trésor (coût M)

```
Tâche : ajouter les rumeurs de l'auberge, les répliques de Corvin et les cartes au trésor.
Lis uniquement : docs/monde/histoire.json (rumeurs_auberge, corvin), docs/monde/regions.json (carte_tresor des régions cote et collines), et le code de l'auberge, du marchand et des épaves (grep).
1. Maëlle donne une rumeur sur un repère pas encore découvert, et sa silhouette clignote brièvement sur la carte.
2. Cartes au trésor : 3 fragments par région, cachés aux endroits listés. Une fois les 3 réunis, Ysa révèle la cache (marqueur sur la carte).
3. Corvin vend parfois un indice de fragment (cher).
Fin : un seul build, puis un résumé en 5 lignes max.
```

## E9 — Événements régionaux (coût M)

```
Tâche : ajouter les événements de région décrits dans docs/monde/regions.json (champ evenement), d'abord pour cote et collines.
Lis uniquement : ce JSON et le code de la simulation et du progrès hors ligne (grep).
1. Tirage avec le générateur aléatoire à graine de la simulation (déterministe) : le progrès hors ligne doit donner le même résultat.
2. Les événements sont des opportunités, jamais des destructions. Durée limitée, bandeau discret + icône sur la carte.
3. Système générique : les autres régions n'auront que des données à ajouter.
Fin : un seul build, puis un résumé en 5 lignes max.
```

## E10 — Gabarit : ajouter une ère et sa région (coût L, à répéter)

```
Tâche : ajouter l'ère [N] et ouvrir la région [id] de docs/monde/regions.json.
Lis uniquement : docs/monde/01-vision.md (ligne de l'ère N du tableau), la région [id] dans regions.json, la quête de cette région dans histoire.json, et les fichiers JSON d'objets, de recettes et de recherches.
1. Contenu de l'ère : objets, recettes, machines et recherches de l'ère N, avec la nouvelle mécanique de l'ère (voir le tableau). Toute nouvelle machine ou recette passe par une recherche.
2. Ressources « nouveau » de la région, son problème, son événement, ses trouvailles, sa carte au trésor, sa quête.
3. Active le passage qui mène à la région s'il était verrouillé avec « Bientôt ».
Propose-moi d'abord la liste des objets et des recettes (tableau court), attends ma validation, puis implémente.
Fin : un seul build, puis un résumé en 5 lignes max.
```

## E11 — Avant-postes (plus tard, coût L)

```
Tâche : concevoir les avant-postes (exploiter une ressource de région éloignée et la ramener à la base).
Ne code rien : propose 2 options (longs tapis + relais, ou convois/rail) avec leur coût en performance mobile, et attends mon choix.
```
