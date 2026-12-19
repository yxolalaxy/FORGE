# FORGE — Archipel (refonte de la carte)

> Spec de référence, à la racine du dépôt. Pour Claude Code : ne lis QUE « Règles », « Géométrie » et la section de l'étape demandée.
> Remplace `ile.md` pour tout ce qui touche à la forme de la carte et au rôle des repères. Le reste de `ile.md` (trouvailles, journal, convois, marchand…) reste valable.

## Règles (toutes les étapes)

- **Les ères viennent de `data/eras.json`, jamais de ce document.** Octave les a modifiées : si un nom, un ordre ou un contenu diffère ici, les données du dépôt gagnent. Tout ce qui est marqué « suggestion » est une idée, pas une consigne.
- **Ne remplir que les ères déjà faites**, c'est-à-dire présentes dans `data/eras.json` ET ayant des machines et des recettes. N'inventer aucune ère, machine, recette ou ressource pour les suivantes.
- **Laisser la place aux suivantes** : leur île existe comme emplacement réservé (voir Géométrie). Ajouter une ère plus tard doit se faire uniquement dans `data/`, sans toucher à `src/`.
- Pas d'animaux, pas de monstres, pas de combat.
- Équilibrage, textes, positions et listes dans `data/`, jamais en dur dans le code.
- Simulation déterministe, aucun import de rendu dans `src/sim/`. Rien n'est simulé dans les zones cachées ; pas d'allocation par tick.
- Image manquante → bloc coloré + emoji, comme les repères actuels.
- Ne pas modifier l'équilibrage des recettes ni des machines existantes sans le signaler.
- Fin d'étape : `npm run check` vert, puis répondre seulement : fait, fichiers modifiés, quoi tester à la main, points à trancher.

## Géométrie (vérifiée par calcul, ne pas la changer)

- Zone = parcelle de **20 × 20** cases. Grille globale **rectangulaire de 17 × 15 zones** = 340 × 300 cases, origine (0, 0).
- Une île = bloc de 5 × 5 zones. Sa terre = cases dont le centre est à 50 cases ou moins du centre de l'île (disque de 100). Tout le reste est de la mer.
- Les 4 zones de coin d'une île sont des **rivages** : environ 55 cases de terre, aucun contenu. Elles ne comptent pas et se défrichent gratuitement avec la première zone voisine défrichée. Il reste **21 zones** par île.
- Côte irrégulière : retirer 0 à 3 cases au bord, tirées de la graine, sauf à moins de 4 cases d'une tête de pont. Aucun contenu sur les cases retirées.

| Emplacement | Coin haut-gauche (zone x, y) | Centre (case) |
|---|---|---|
| 1 (départ) | 0, 5 | 50, 150 |
| 2 | 3, 0 | 110, 50 |
| 3 | 9, 0 | 230, 50 |
| 4 | 12, 5 | 290, 150 |
| 5 | 9, 10 | 230, 250 |
| 6 | 3, 10 | 110, 250 |
| centre (fin du jeu) | 6, 5 | 170, 150 |
| îlot A, près du 2 | 0, 0 (2 × 2 zones) | 20, 20 (rayon 16) |
| îlot B, près du 6 | 0, 13 (2 × 2 zones) | 20, 280 (rayon 16) |

Ponts : 2 cases de large, 20 de long, toujours droits. Bornes incluses.

| Pont | Cases x | Cases y |
|---|---|---|
| 1 → 2 | 79–80 | 90–109 |
| 2 → 3 | 160–179 | 49–50 |
| 3 → 4 | 259–260 | 90–109 |
| 4 → 5 | 259–260 | 190–209 |
| 5 → 6 | 160–179 | 249–250 |
| 1 → centre | 100–119 | 149–150 |
| 2 → centre | 139–140 | 90–109 |
| 3 → centre | 199–200 | 90–109 |
| 4 → centre | 220–239 | 149–150 |
| 5 → centre | 199–200 | 190–209 |
| 6 → centre | 139–140 | 190–209 |

**Emplacements réservés** (ères pas encore faites, centre, îlots sans contenu) : la terre existe dans la géométrie, mais elle est affichée en silhouette dans la brume. Ni repérable, ni défrichable, ni constructible, aucun contenu généré, aucun coût par tick. Un tap affiche « Terre inconnue ».

**Ères coupées en deux** : deux ères au choix d'Octave pourront avoir un îlot, relié par une quête et non par un pont. Le format de données doit permettre d'attacher un îlot à n'importe quelle ère, par exemple `"ilot": {"emplacement": "A", "quete": "<id projet>"}`.

Si `data/eras.json` prévoit plus de 6 ères avant l'ère finale, s'arrêter et demander : l'anneau n'a que 6 places.

## Étape 1 — La carte

**D'abord un plan court, sans coder** : lister les ères faites trouvées dans les données, les fichiers à modifier, et toute contradiction avec cette spec. Attendre l'accord.

- Passer de la grille carrée (`taille`) à une grille rectangulaire de zones. Aujourd'hui `taille` sert partout d'index `y * taille + x` : `src/sim/island.ts`, `src/sim/islandData.ts`, `src/core/types/island.ts`, et quelques lecteurs dans `src/render/` et `src/ui/`.
- Remplacer la notion d'**anneau** par `ile` (emplacement) et `ere`. Gisements, obstacles, teinte et coût de défrichage se définissent par île.
- `data/ile.json` : les emplacements, les ponts et le contenu des îles faites. Une île sans contenu = emplacement réservé.
- Au début : seule la zone de départ est défrichée, ses voisines sont repérées. Elle doit contenir du bois, de la pierre et de l'argile.
- Coût de défrichage : environ le double de l'actuel, car une zone fait presque 3 fois la surface d'une ancienne parcelle et il y en a moins.
- Le fleuve et la « rive 2 » disparaissent ; le pont effondré sert de base à l'étape 3.
- Sauvegarde : augmenter `SAVE_VERSION`. Une ancienne partie ne plante pas : message « La carte a changé » et bouton nouvelle partie. Ne rien effacer avant la confirmation.

Tests : 21 zones par île hors rivages ; chaque pont relie deux terres et couvre exactement 20 cases de mer ; même graine → même carte ; un emplacement réservé refuse défrichage et pose ; 60 i/s au dézoom maximal.

## Étape 2 — Les maisons débloquent, le labo améliore

- Le **premier clic** sur une maison débloque tout de suite ses machines, ses recettes de base et sa fonction. Pas de recherche intermédiaire. Les clics suivants rouvrent sa fiche : texte, recettes débloquées, bouton du panneau lié.
- `data/reperes.json` : remplacer `debloque.recherche` par `debloque: {machines: [], recettes: [], fonctions: []}`.
- Le **labo** ne garde que les améliorations : niveaux 2 et 3, portée de repérage, recettes avancées. Retirer de `data/research.json` les recherches qui débloquaient une machine et réparer les `requires` qui pointaient vers elles.
- Les niveaux 2 et 3 ne doivent dépendre que de choses disponibles dans les ères faites, énergie comprise.
- Les fragments de plan et les offres du marchand qui visaient une recherche supprimée visent une amélioration du labo à la place.
- Chaque machine et recette d'une ère faite appartient à **exactement une** maison. S'il en reste sans maison, en donner la liste à Octave avec une proposition ; ne pas en supprimer.

Zone de départ, cinq maisons obligatoires : sans elles la partie se bloque, car le premier défrichage exige une hache et des planches en entrepôt.

| Maison | Débloque |
|---|---|
| Cabane du naufragé | extracteur, tapis, collection |
| Cabane du bûcheron (nouveau) | scierie : planche, cheville |
| Cabane de l'outilleur (nouveau) | établi : hache |
| Grange | entrepôt |
| Échoppe de la marchande | comptoir, marché |

Les autres maisons de l'île 1 (suggestion ; zone = colonne, ligne dans l'île ; départ en 0, 2) :

| Zone | Contenu | Débloque |
|---|---|---|
| 0, 1 | Meule du charbonnier (nouveau) | four : charbon de bois, brique |
| 0, 3 | Hutte de l'érudite | labo |
| 1, 2 | Atelier du charpentier | splitters, souterrain |
| 1, 1 | Maison de la potière (nouveau) | potier : brique crue, brique cuite, tuile, amphore |
| 2, 2 | Charronnerie (nouveau) | poste de charron : roue, charrette |
| 2, 1 | Carrière du tailleur (nouveau) | tailleur, broyeur : pierre taillée, meule, sable |
| 2, 3 | Four à chaux (nouveau) | chaux, malaxeur : mortier |
| 3, 1 | Moulin à eau (zone rivière) | roue à eau, câbles |
| 3, 2 | Fabrique (nouveau) | usine : cagette |
| 3, 3 | Auberge | commandes clients |
| 2, 4 | Phare | révèle la côte de l'île |
| 1, 4 | Mini port | convois |
| 3, 0 | Passeur | pont 1 → 2 |
| 1, 3 · 4, 1 · 4, 3 | Ruines | |
| 1, 0 · 3, 4 | Épaves | |
| 4, 2 | Gisement riche | |
| 2, 0 | Cercle de pierres (trouvaille garantie) | |

Point à régler : la roue et la charrette se fabriquent aujourd'hui à l'`atelier`, une machine de l'ère 2. Si c'est toujours le cas, leur donner une machine de l'ère 1.

Tests : une machine est refusée avant le clic et acceptée juste après ; toute machine et recette d'ère faite a une seule maison ; avec l'or de départ, on peut payer 2 extracteurs, scierie, établi et entrepôt ; partie simulée : l'île 1 se termine sans blocage.

## Étape 3 — Le pont

- Un pont s'ouvre quand : les 21 zones de l'île sont défrichées, toutes ses maisons sont visitées, le **projet du passeur** est livré.
- Réutiliser les projets de livraison (`data/projets.json`). Suggestion pour le premier : 20 roues, 100 planches, 40 briques cuites, 30 mortiers.
- La fiche du passeur montre les trois conditions avec leur avancement (ex. « Zones 14 / 21 »).
- Pont fermé : deux moignons visibles. Pont ouvert : tapis et câbles autorisés sur ses 2 × 20 cases ; pas de machine. Un souterrain ne traverse jamais la mer.
- À l'ouverture : la zone d'arrivée est défrichée, ses voisines repérées.
- Le pont qui mène à un emplacement réservé reste fermé. Le passeur dit « La suite n'est pas encore construite » et ne prend aucun objet.
- Ponts du centre : prévus dans les données, fermés.

Tests : le pont reste fermé tant qu'une condition manque ; deux tapis parallèles traversent ; la livraison partielle survit au rechargement.

## Étape 4 — La deuxième île

Seulement si l'ère 2 est faite dans les données. Proposer d'abord le placement des zones, attendre l'accord.

- Dans la zone d'arrivée (1, 4) : les maisons qui permettent de fabriquer l'outil de défrichage de cette ère, et le minerai nécessaire. Sinon l'île est bloquée.
- Suggestion de maisons, si ces machines existent toujours : bas fourneau, forge (avec une recette de pioche sans acier), haut fourneau, atelier, tréfilerie, moulin à vent.
- Y replacer les repères existants : architecte, crieur, cartographe, camp nomade, tourbière, mine abandonnée, grotte, source chaude.
- Ambiance (suggestion) : volcan et terre rouge, par une teinte du sol.

Tests : l'île 2 se termine sans blocage à partir d'une île 1 terminée.

## Étape 5 — L'îlot et sa quête

- Système générique : îlot + quête de livraison + bac qui rapporte un lot de ressource à chaque aller-retour, sans tapis.
- Premier usage (suggestion) : l'**étain**. Le bronze en demande, mais aucun gisement n'en produit, donc bronze et cloche sont infaisables. Si c'est toujours vrai, l'îlot A porte le gisement d'étain et la maison du creuset.
- Quête : une épave de l'île donne la carte → livrer 1 ancre, 10 chaînes, 60 planches → le bac fonctionne.
- Ne rien mettre sur l'îlot B.

Tests : l'étain est inaccessible avant la quête ; le bac livre le bon lot ; un îlot sans données reste un emplacement réservé.

## Étape 6 — Carte de l'archipel

Au dézoom maximal, une île dépasse largement un écran de téléphone.

- Un bouton ouvre une vue schématique : 7 îles, 2 îlots, ponts. États : inconnue, en cours (zones défrichées / 21), terminée.
- Un tap sur une île ouverte y déplace la caméra. Les emplacements réservés sont grisés.

Tests : lisible et utilisable au pouce sur un écran de 390 px de large.
