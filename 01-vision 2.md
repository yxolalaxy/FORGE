# FORGE — Vision du monde (référence)

> Document de référence. Claude Code ne le lit que si une étape le demande.
> Données exploitables : `regions.json`, `histoire.json`, `ilot-tutoriel.json` (même dossier).

## Règles de conception (inchangées + nouvelles)
1. Toute nouvelle machine ou recette se débloque par une recherche. Un « plan » trouvé dans le monde **rend visible** une recherche ; il ne la remplace pas.
2. **Rien de l'existant n'est supprimé** : objets, recettes, machines, repères, trouvailles, énergies et mécaniques restent. On les **répartit** dans les régions.
3. L'usine finance l'exploration : on ouvre les passages entre régions en **livrant des produits**, pas seulement de l'or.
4. Les événements sont des **opportunités**, jamais des destructions (jeu mobile + progrès hors ligne).
5. **Le brouillard cache le sol, pas les silhouettes** : les grands repères se voient de loin dès le début (sensation d'exploration façon Zelda).
6. Sessions courtes = produire et vendre ; sessions longues = explorer, résoudre le problème d'une région.

## Structure
- **Îlot du naufrage** (24 × 24, tutoriel 10–15 min) → construction du radeau → **Grande île** (128 × 128).
- Accès **hybride** :
  - tronc commun guidé : Côte (ère 1) → Collines (ère 2) ;
  - trois régions **dans l'ordre qu'on veut**, ouvrables dès le milieu de l'ère 2 avec des objets existants : Marais, Falaises, Lagune ;
  - fin : Volcan → Centre (pas de tir) → Îlot noir (par avion).
- La **tour de lancement des Bâtisseurs**, au Centre, est visible de partout dès la première minute.

## Ères × régions
L'objet de passage de chaque ère sert aussi à **résoudre le problème** d'une région : l'histoire et la production avancent ensemble.

| Ère | Région | Ressources de la région | Problème de la région | Objet de passage |
|---|---|---|---|---|
| 1. Artisanat | Côte | bois, pierre, argile, sable | pont effondré vers les Collines (projet existant) | Roue |
| 2. Âge du fer | Collines | minerai de fer, de cuivre, étain, tourbe (petite tourbière), sources chaudes | mine abandonnée effondrée en profondeur | Outillage en acier |
| 3. Révolution industrielle | Marais | **houille** (nouveau), tourbe, eau | mine de houille noyée : il faut une pompe | Machine à vapeur |
| 4. Électricité | Falaises | **galène → plomb**, **wolframite → tungstène** (nouveaux), vent fort | phare éteint depuis un siècle | Centrale électrique |
| 5. Électronique | Lagune | **sable de quartz**, **sel** (nouveaux) | l'ARCHIVE des Bâtisseurs est éteinte | Ordinateur |
| 6. Aéronautique | Volcan | **pétrole**, **bauxite**, **nickel**, soufre (nouveaux), géothermie | piste d'envol en ruine ; l'Îlot noir est inaccessible par mer | Avion de ligne |
| 7. Spatial | Centre + Îlot noir | **ilménite → titane** (nouveau) ; oxygène liquide tiré de l'air | porte scellée du Centre, puis le lanceur | Lanceur → lancements à l'infini |

Le contenu existant des ères 1–2 (verre, bouteille, ancre, cloche, etc.) reste tel quel.
L'ère 7 se termine en mode infini : **« Répondre à Aube »**. Chaque lancement ajoute un satellite à la constellation, et le score est la portée du signal.

## Histoire en bref (détail dans `histoire.json`)
- **Prologue** : ton cargo coule dans une tempête. Tu échoues sur un îlot. Une bouteille contient une plaque de cuivre gravée du sceau des Bâtisseurs (un compas et une étoile). Au loin, une tour métallique dépasse de la brume.
- **Les Bâtisseurs** : il y a un siècle, des ingénieurs ont choisi l'île parce qu'elle est proche de l'équateur, le meilleur endroit pour lancer (la rotation de la Terre aide la fusée, comme à Kourou). Leur devise : *« Tout fabriquer de nos mains, du caillou à l'étoile. »* Ils ont gravi tous les âges techniques sur place.
- **Le drame** : leur lanceur *Aube* a décollé, puis une éruption a détruit la station au sol. Sans confirmation, ils ont cru à un échec. Certains sont partis par la mer. Les autres sont devenus les **nomades**, qui craignent la Tour (« elle a brûlé le ciel »).
- **Le fil** : chaque région rend un morceau du journal de l'ingénieure en chef **Élise Arnaud**. À l'ère 5, l'ARCHIVE révèle la vérité. À l'ère 7, ton premier satellite capte la balise d'*Aube*, toujours en orbite. Il ne reste qu'à lui répondre.

## Personnages
| PNJ | Lieu | Rôle |
|---|---|---|
| Ysa | camp nomade (itinérant : Côte, puis Lagune) | cartographe, guide de l'exploration, cartes au trésor |
| Maëlle | auberge (Côte) | rumeurs = indices vers les silhouettes non visitées |
| Corvin | marchand itinérant (existant) | humour, ventes, indices payants |
| Bran | forge (Collines) | forgeron bourru, ère 2 |
| Agathe | cabane de l'ermite (Marais) | ancienne mineuse, ère 3 |
| Léon | phare (Falaises) | gardien, dernier à croire au retour des Bâtisseurs, ère 4 |
| ARCHIVE | observatoire (Lagune) | ordinateur des Bâtisseurs, voix du passé, ères 5–7 |
