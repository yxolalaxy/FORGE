# FORGE — Île, exploration, trouvailles, repères (suite : étapes 9 à 24)

> Spec de référence. Pour Claude Code : ne lis QUE la section de l'étape demandée + § Règles (+ l'annexe citée par l'étape). Ne relis pas tout le dépôt.
> Étapes 0 à 8 déjà faites : grille de parcelles, brouillard, fiche de parcelle, outils, défrichage, obstacles, pièces rares, gisements, ruines.

## Règles (valables pour toutes les étapes)

- Lire `CLAUDE.md` pour savoir où sont les fichiers. Ne pas explorer le reste du dépôt.
- Tout l'équilibrage et tout le contenu (coûts, taux, textes, listes) vont dans `data/*.json`, jamais en dur dans le code.
- Tout nouvel état doit être ajouté à la sauvegarde ; une sauvegarde ancienne doit encore se charger (valeurs par défaut).
- Perf : rien n'est simulé ni mis à jour à chaque image dans les zones cachées. Culling des parcelles hors écran.
- Mobile : une interaction = un tap. Pas de nouveau menu permanent ; réutiliser les panneaux existants.
- Graphismes : si un sprite manque, utiliser un placeholder simple (forme + couleur + emoji), je le remplacerai.
- Récompenses (épaves, ruines, obstacles) : jamais un objet qu'on peut produire ; seulement des pièces rares, des trouvailles et plus tard des objets spéciaux.
- Fin d'étape : répondre uniquement « fait » + liste des fichiers modifiés + ce que je dois tester. Pas de résumé, pas d'explication.

## Concept (rappel)

- Île fixe, 15×15 parcelles. Départ sur la côte, pas de tir au centre. Anneau 7 = ère 1, anneau 6 = ère 2, etc.
- Or = économie. Pièces rares = progression. Trouvailles = collection (aucun usage en production).
- Repères : chaque zone découverte contient un bâtiment ou un PNJ qui introduit UNE mécanique et l'explique en 3 lignes maximum. Un repère ne donne jamais une fonctionnalité directement : il rend visible la recherche correspondante. La règle « tout nouveau contenu passe par une recherche » reste vraie.

## Étape 9 — Épaves

- `data/epaves.json` : `{id, nom, ere, taille: [l, h], outil, butin: {pieces: {id: qte}, trouvailleGarantie?: id, fragmentPlan?}}`.
- Épaves = gros obstacles multi-tuiles (2×2 à 4×3), placés surtout sur les plages de l'anneau 7 et au bord des rivières (parcelles `epave` dans `ile.json` + quelques-unes tirées par la graine).
- Ère 1 : barque échouée (hache → pièces). Ère 2 : navire marchand (pioche ou hache → pièces, trouvaille garantie).
- Un tap avec le bon outil → démontage en une courte animation, butin qui s'envole vers le HUD, tuiles libérées.
- Indice sur la fiche de parcelle : « coque visible sur la plage ».

Test : démonter une épave libère la place et donne exactement le butin des données.

## Étape 10 — Repères (système générique)

- `data/reperes.json` : `{id, nom, parcelle, bloc: {sprite, taille}, pnj?: {nom, sprite}, mecanique, texte: [≤3 lignes], debloque?: {recherche}, action?: {libelle, type}}` (contenu : Annexe C).
- Un repère est placé quand sa parcelle est défrichée. Tant qu'il n'est pas visité : petite icône « ! » au-dessus.
- Un tap → bulle avec le texte (et le PNJ s'il y en a un) + bouton « Compris », ou le bouton d'action s'il y en a un. Première visite → `debloque.recherche` devient visible et disponible dans l'arbre.
- Les recherches marquées `requiertRepere` sont cachées dans l'arbre tant que le repère n'est pas visité.
- `action.type` est un registre extensible (`ouvrirMaison`, `ouvrirProjet`, `ouvrirMarchand`…) : les étapes suivantes ajoutent leurs types.
- Migration des anciennes sauvegardes : toute mécanique déjà utilisée par le joueur reste débloquée.
- Implémenter le système + les repères 1 à 3 et 5 à 10 de l'Annexe C (ceux qui expliquent des mécaniques existantes). Les autres sont ajoutés dans leur propre étape.

Test : le forgeron est caché, le défricher fait apparaître le « ! », le visiter rend la recherche du niveau 3 disponible.

## Étape 11 — Trouvailles : données et drops

- `data/trouvailles.json` : copier les Annexes A et B telles quelles.
- Inventaire de trouvailles (avec compteur de doublons) dans l'état et la sauvegarde, plus `{parcelle, date}` de la première découverte.
- Sources (taux dans les données) : ruines (1 garantie), épaves (selon `trouvailleGarantie`), obstacles (faible), extracteurs (très faible, et seulement les trouvailles avec `sources` incluant `extracteur:<ressource>`).
- Les parcelles peuvent avoir `multTrouvailles` (défaut 1) qui multiplie ces taux (utilisé par la grotte, étape 20).
- Découverte : la trouvaille s'affiche au centre de l'écran 1,5 s (icône + nom + couleur de rareté), puis file vers la maison.
- Fiche de parcelle repérée : afficher « ? Trouvaille possible » si la parcelle en contient une garantie.

Test : une ruine donne bien sa trouvaille, un doublon incrémente le compteur.

## Étape 12 — La maison (collection)

- Bâtiment fixe sur la parcelle de départ : la cabane du naufragé (repère 4, `action.type = "ouvrirMaison"`). Son sprite dépend de l'ère atteinte (cabane → maison → manoir → musée ; placeholders acceptés).
- Un tap ouvre un écran plein écran : un onglet par ère (glisser pour changer), une grille de vitrines sur 4 colonnes, triée par rareté.
- Trouvaille non découverte = silhouette noire. Découverte = icône + liseré de couleur (commun gris, rare bleu, légendaire or) + badge ×N pour les doublons.
- Un tap sur une trouvaille → fiche agrandie : nom, rareté, anecdote, lieu et date de découverte.
- Compteur en haut : « 7 / 14 trouvailles ».

Test : l'écran est lisible et utilisable d'une main sur téléphone, les silhouettes deviennent des icônes après découverte.

## Étape 13 — Journal du naufragé

- Les pages du journal sont des trouvailles de `type: "page"` (Annexe B), trouvées dans les ruines et les épaves, dans l'ordre (la page n+1 ne tombe qu'après la page n).
- Dans la maison : un onglet « Journal » avant les onglets d'ère. Pages lues dans l'ordre, style papier ; pages manquantes = « … ».

Test : on ne peut pas trouver la page 3 avant la page 2.

## Étape 14 — Bonus de la maison

- Vitrine complète (toutes les trouvailles `objet` d'une ère) → bonus permanent défini dans les données (`bonusVitrine` par ère, ex. +5 % de débit sur un type de machine), affiché en bas de l'onglet et appliqué dans la simulation.
- Visiteurs : la maison produit de l'or en continu = `orParTrouvaille × nombre de trouvailles distinctes` par minute, à collecter d'un tap sur la maison (pièces qui s'envolent). Plafond de stockage dans les données.
- Doublons : dans la fiche d'une trouvaille, bouton « Donner un doublon » → pièces rares selon la rareté (dans les données).

Test : finir une vitrine applique bien le bonus, l'or des visiteurs s'accumule et reste plafonné.

## Étape 15 — Exposer sur la carte

- Dans la fiche d'une trouvaille découverte : bouton « Exposer » → mode placement d'un socle 1×1 (décor, gratuit, bloque la tuile) portant la trouvaille. Un tap sur le socle permet de le ranger.
- Un même exemplaire ne peut être exposé qu'une fois (les doublons peuvent l'être aussi).

Test : le socle se place, se range et survit au rechargement.

## Étape 16 — Projets de livraison + pont effondré

- Composant générique réutilisable « Projet de livraison » : `{id, titre, lots: [{objet, qte}], echeance?: minutes, recompense}`. Panneau : une barre de progression par lot + bouton « Livrer » qui prend dans les entrepôts. Sauvegardé.
- `data/projets.json` : premier projet = réparation du pont (repère 11, `action.type = "ouvrirProjet"`).
- `ile.json` : les parcelles au-delà du fleuve ont `rive: 2`. Elles restent cachées et non repérables tant que le pont n'est pas réparé.
- Pont réparé → sprite du pont réparé, les parcelles `rive: 2` voisines passent en repérées, et des tapis peuvent traverser sur les tuiles du pont.

Test : impossible de repérer au-delà du fleuve avant la réparation ; la livraison partielle est conservée après rechargement.

## Étape 17 — Mini port + Convois

- Repère 12 (mini port). Sa recherche débloque les convois.
- `data/convois.json` par ère : `{ere, transport, caisses: [{objet, qte}] (6 à 9), dureeMinutes, recompenseParCaisse, recompenseFinale}`. Transport ère 1 : radeau, ère 2 : barque à voile.
- Réutilise le composant de l'étape 16 avec `echeance`. Le temps compte aussi hors ligne. Échéance dépassée → le convoi part avec les caisses remplies (récompenses par caisse seulement), et un nouveau convoi arrive après un délai défini dans les données.
- Le bateau est visible à quai. Il repart avec une animation quand le convoi est complet.

Test : remplir un convoi complet donne la récompense finale ; laisser expirer un convoi ne fait rien perdre d'autre que la récompense finale.

## Étape 18 — Îlot au large

- Parcelle de mer spéciale `ilot` dans `ile.json` (au large de l'anneau 7), avec épave légendaire + trouvaille `lingot_boeuf`.
- Visible en silhouette dès que le phare (étape 19) ou le port est visité. Défrichable seulement après la recherche « navigation » (débloquée par le port).
- Pas de tapis possible vers l'îlot : le butin passe directement dans l'inventaire.

Test : l'îlot ne se défriche qu'après la recherche navigation.

## Étape 19 — Phare + tour du cartographe (révélation à distance)

- Repère 13 (phare) : à la visite, toutes les parcelles côtières (adjacentes à la mer) passent en repérées. Les épaves y sont indiquées.
- Repère 14 (tour du cartographe) : sa recherche augmente `porteeReperage` de 1 à 2 (parcelles repérées jusqu'à 2 de distance du territoire).
- Paramètres dans les données.

Test : visiter le phare révèle toute la côte d'un coup ; après la recherche du cartographe, les indices s'affichent plus loin.

## Étape 20 — Mine abandonnée + grotte

- Repère 15 (mine abandonnée) : parcelle avec un souterrain déjà construit (entrée et sortie posées par les données, non détruisibles) qui traverse une colline infranchissable, plus un gisement riche de l'autre côté.
- Repère 16 (grotte) : parcelle avec `multTrouvailles: 5` et 2 trouvailles garanties. Petit sprite d'entrée de grotte.

Test : un tapis branché sur l'entrée de la mine ressort bien à la sortie ; les trouvailles tombent nettement plus souvent dans la grotte.

## Étape 21 — Camp nomade (marchand itinérant)

- Repère 17 (camp nomade, `action.type = "ouvrirMarchand"`). Le marchand est présent pendant `dureePresence`, puis absent pendant `dureeAbsence` (temps réel, hors ligne compris). Absent → tente vide.
- À chaque passage : 3 offres tirées dans `data/marchand.json` (plan qui réduit une recherche, machine à prix réduit, ressource d'une ère future en petite quantité, trouvaille rare).
- Il rachète les doublons contre de l'or ou des pièces (barème dans les données).

Test : les offres changent à chaque passage et la tente est vide pendant l'absence.

## Étape 22 — Tourbière (ressource finie)

- Repère 18 (tourbière). Nouvelle ressource `tourbe`, uniquement sur les parcelles de type tourbière (anneau 6).
- Chaque tuile de tourbe a un stock fini (par ex. 500, dans les données) affiché quand on tape l'extracteur ; une tuile épuisée devient de la terre constructible.
- Tourbe = combustible : utilisable par les sources d'énergie à combustible existantes, ou nouvelle source « brûleur à tourbe » s'il n'y en a aucune.

Test : une tuile s'épuise et devient constructible ; le brûleur produit de l'énergie tant qu'il est alimenté.

## Étape 23 — Source chaude (énergie localisée, ère 3+)

- Repère 19 (source chaude), anneau 5. Tuiles spéciales `geyser` : une centrale géothermique posée dessus produit de l'énergie gratuite et constante. Impossible ailleurs.
- Recherche de l'ère 3. Si l'ère 3 n'est pas encore jouable, implémenter le système avec les données et laisser la parcelle hors d'atteinte.

Test : la centrale ne se pose que sur un geyser et produit sans combustible.

## Étape 24 — Finitions

- Légère teinte du sol par anneau, pour que la progression vers le centre se voie.
- Mini-carte ou bouton « recentrer » si besoin.
- Indice « fumée » sur la parcelle du forgeron (anneau 6), qui attire le joueur et colle au journal.

---

## Annexe A — Trouvailles des ères 1 et 2 (`data/trouvailles.json`)

Champs : `{id, nom, ere, rarete, type: "objet", sources: [], anecdote}`.

| id | nom | ère | rareté | sources | anecdote |
|---|---|---|---|---|---|
| biface | Biface en silex | 1 | commun | obstacle, ruine | Les premiers outils de ce type ont été taillés il y a plus de 1,5 million d'années. On les a utilisés pendant plus d'un million d'années. |
| ammonite | Ammonite fossile | 1 | commun | extracteur:pierre, obstacle | Ce cousin du calmar à coquille spiralée a disparu il y a 66 millions d'années, en même temps que les dinosaures. |
| ambre | Ambre avec insecte | 1 | rare | extracteur:bois, epave | De la résine d'arbre fossilisée. Certains morceaux de la Baltique ont plus de 40 millions d'années et ont piégé des insectes intacts. |
| tesson | Tesson de poterie | 1 | commun | extracteur:argile, ruine | Les plus anciennes poteries connues, trouvées en Chine, ont environ 20 000 ans : plus vieilles que l'agriculture. |
| brique_crue | Brique crue | 1 | commun | ruine | Mélange d'argile et de paille séché au soleil. À Jéricho, certaines ont environ 10 000 ans. |
| arc | Arc de chasse | 1 | rare | ruine, epave | Une des premières machines à stocker de l'énergie : on la charge lentement en tirant la corde, elle la libère d'un coup. |
| ancre_pierre | Ancre de pierre | 1 | rare | epave | Les premières ancres étaient de simples pierres percées. Le poids faisait tout le travail. |
| meteorite | Météorite ferreuse | 2 | legendaire | obstacle, ruine | Avant qu'on sache réduire le minerai, le fer venait du ciel : une dague de Toutânkhamon a été forgée dans du fer météoritique. |
| hematite | Hématite | 2 | commun | extracteur:fer | Principal minerai de fer. Son nom vient du grec haima, « sang », à cause de la poudre rouge qu'elle laisse. |
| magnetite | Pierre d'aimant | 2 | rare | extracteur:fer, ruine | De la magnétite naturellement aimantée. Les premières boussoles chinoises utilisaient ce minéral. |
| malachite | Malachite | 2 | commun | extracteur:cuivre | Minerai de cuivre d'un vert intense. Les Égyptiens le broyaient pour en faire du fard à paupières. |
| lingot_boeuf | Lingot « peau de bœuf » | 2 | legendaire | epave | Lingots de cuivre en forme de peau tendue. L'épave d'Uluburun (vers 1300 av. J.-C.) en transportait environ dix tonnes. |
| clou_romain | Clou forgé | 2 | commun | obstacle, ruine | En quittant le fort d'Inchtuthil, en Écosse, les Romains ont enterré près de 900 000 clous pour que personne ne récupère leur fer. |
| hipposandale | Hipposandale | 2 | rare | ruine | Avant le fer à cheval cloué, les Romains attachaient une sorte de sabot de fer sous le pied du cheval. |

## Annexe B — Journal du naufragé (`type: "page"`, dans `trouvailles.json`)

1. « Jour 1. Le bateau est perdu. L'île semble déserte… mais il y a des outils taillés partout sur la plage. Quelqu'un est passé ici. »
2. « Jour 9. J'ai fait du feu, des briques, un abri. Au loin, au centre de l'île, une forme métallique dépasse des arbres. »
3. « Jour 30. De la fumée au-dessus de la forêt. Un forgeron vit là-bas, seul. Il dit que la forme au centre est "l'œuvre des anciens". »
4. « Jour 64. Le forgeron m'a appris le fer. Il dit qu'il faut toutes les techniques des hommes pour réveiller la machine du centre. »
5. « Jour 102. J'ai vu la machine de près. C'est une rampe de lancement. Elle attend une fusée. Elle attend quelqu'un qui saura la construire. »
6. « Dernière page. Je n'aurai pas le temps. À toi qui lis ceci : du caillou à la fusée, il n'y a qu'un chemin. Suis-le. »

Pages 1 et 2 : anneau 7. Pages 3 et 4 : anneau 6. Pages 5 et 6 : anneaux suivants (plus tard).

## Annexe C — Repères (`data/reperes.json`)

| # | Repère | Anneau | Bloc / PNJ | Mécanique | Texte (≤3 lignes) | Étape |
|---|---|---|---|---|---|---|
| 1 | Forge du forgeron | 6 | forge fumante + forgeron | niveau 3 des machines | « Tes machines tournent, mais elles peuvent mieux faire. Apporte-moi des engrenages : je t'apprendrai à les pousser à fond. » | 10 |
| 2 | Hutte de l'érudite | 7 | hutte + érudite | labos, recherche, fragments de plan | « Chaque objet livré au labo fait avancer le savoir. Les ruines cachent des fragments de plans : ils raccourcissent les recherches. » | 10 |
| 3 | Moulin à eau | 6 | moulin sur rivière | énergie, câbles, rivières | « L'eau qui coule, c'est de la force gratuite. Un moulin, des câbles, et tes machines n'ont plus besoin de bras. » | 10 |
| 4 | Cabane du naufragé | 7 (départ) | maison | trouvailles, journal | « Ce que tu trouves sur l'île mérite d'être gardé. Expose tes trouvailles ici, et lis le journal de celui qui t'a précédé. » | 12 |
| 5 | Atelier du charpentier | 7 (départ) | atelier | tapis, splitters, souterrains | « Un tapis transporte, un splitter partage, un souterrain passe sous les obstacles. Avec ça, tout peut aller partout. » | 10 |
| 6 | Échoppe de la marchande | 7 | échoppe + marchande | comptoir, prix dynamiques | « Je t'achète tout. Mais si tu me vends cent fois la même chose, je paierai moins. Varie tes produits. » | 10 |
| 7 | Auberge | 7 | auberge | commandes clients, séries | « Mes clients ont des envies précises. Enchaîne les commandes sans en rater une et la récompense grimpe. » | 10 |
| 8 | Grange | 7 | grange | entrepôts, agrandissement | « Ce qui ne trouve pas de place est perdu. Un entrepôt stocke, des pièces rares l'agrandissent. » | 10 |
| 9 | Tableau du crieur | 6 | panneau + crieur | nouvelles du marché | « Oyez ! Les nouvelles annoncent les prix de demain. Qui lit le tableau vend au bon moment. » | 10 |
| 10 | Cabane de l'architecte | 6 | cabane + architecte | copier-coller de zone | « Une bonne usine se dessine une fois et se recopie partout. Sélectionne, copie, pose. » | 10 |
| 11 | Pont effondré | 6 (bord du fleuve) | pont cassé + passeur | projets de livraison, rive 2 | « Le pont est tombé il y a longtemps. Apporte de quoi le reconstruire, et l'autre rive est à toi. » | 16 |
| 12 | Mini port | 7 (côte) | ponton + capitaine | convois | « Mes bateaux partent à heure fixe. Remplis les caisses avant le départ : chaque caisse paie, un convoi complet paie double. » | 17 |
| 13 | Phare | 7 (pointe côtière) | phare + gardien | révélation de la côte | « D'ici, je vois toute la côte. Les épaves aussi. Je te montre où chercher. » | 19 |
| 14 | Tour du cartographe | 6 | tour + cartographe | portée de repérage +1 | « Avec de bonnes cartes, tu verras plus loin que le bout de ton territoire. » | 19 |
| 15 | Mine abandonnée | 6 (colline) | entrée de mine | souterrain existant, gisement riche | « Les anciens ont creusé sous la colline. Le tunnel tient encore, et le filon de l'autre côté est riche. » | 20 |
| 16 | Grotte | 6 | entrée de grotte | taux de trouvailles ×5 | « Dans le noir, les anciens ont laissé beaucoup de choses. Creuse ici, tu trouveras. » | 20 |
| 17 | Camp nomade | 6 | tente + marchand | marchand itinérant, rachat des doublons | « Je ne reste jamais longtemps. Profite de mes offres, et donne-moi tes doublons : j'en ferai bon usage. » | 21 |
| 18 | Tourbière | 6 | panneau en bois | ressource finie (tourbe) | « La tourbe brûle longtemps, mais elle ne repousse pas. Chaque bloc extrait est perdu pour toujours. » | 22 |
| 19 | Source chaude | 5 | vapeur + bassin | énergie géothermique localisée | « La terre est chaude ici. Pose une centrale sur la source, elle tournera sans jamais rien brûler. » | 23 |
| 20 | Îlot au large | mer | épave légendaire | zone accessible par la navigation | (pas de texte : la découverte parle d'elle-même) | 18 |
