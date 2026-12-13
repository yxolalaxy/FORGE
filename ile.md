# FORGE — Île, exploration, pièces rares

> Spec de référence. Pour Claude Code : ne lis QUE la section de l'étape demandée + § Règles. Ne relis pas tout le dépôt.

## Règles (valables pour toutes les étapes)

- Lire `CLAUDE.md` pour savoir où sont les fichiers. Ne pas explorer le reste du dépôt.
- Tout l'équilibrage (coûts, taux, contenus) va dans `data/*.json`, jamais en dur dans le code.
- Tout nouvel état doit être ajouté à la sauvegarde ; une sauvegarde ancienne doit encore se charger (valeurs par défaut).
- Perf : rien n'est simulé ni mis à jour à chaque image dans les zones cachées. Culling des parcelles hors écran.
- Mobile : une interaction = un tap. Pas de nouveau menu permanent ; réutiliser les panneaux existants.
- Fin d'étape : répondre uniquement « fait » + liste des fichiers modifiés + ce que je dois tester. Pas de résumé, pas d'explication.

## Concept (référence, ne pas implémenter tel quel)

- Île fixe (même carte pour tous). Départ sur la côte (naufrage), progression vers l'intérieur. Le pas de tir de la fusée est au centre, visible en silhouette dès le début.
- Grille de 15×15 parcelles de 12×12 tuiles. Anneau = distance de Chebyshev au centre (0 à 7).
  - anneau 7 = ère 1, anneau 6 = ère 2, …, anneau 1 = ère 7, anneau 0 = pas de tir.
  - Parcelle dont la distance euclidienne au centre dépasse 7,5 → mer (coins arrondis = forme d'île).
- Carte fixe = graine fixe + parcelles spéciales écrites à la main dans `data/ile.json`. Les parcelles non spéciales sont générées à partir de la graine et de la table de leur anneau.
- Brouillard : une parcelle peut être cachée, repérée (voisine du territoire, montre un indice) ou défrichée (fait partie du territoire, on peut y construire).
- Or = économie. Pièces rares = progression (agrandir les entrepôts, monter les machines en niveau, défricher).

## Étape 0 — Carte du dépôt (une seule fois)

Prompt :
> Crée ou mets à jour `CLAUDE.md` : 20 lignes maximum, où se trouvent la boucle de jeu, le rendu de la grille, la sauvegarde, la recherche, les machines, les entrepôts, l'interface, les fichiers data. Pas d'autre modification.

## Étape 1 — Données et types (aucune logique)

- `data/pieces.json` : une pièce par ère `{id, nom, ere, icone}` (ère 1 : rivet, ère 2 : engrenage).
- `data/ile.json` :
  - `graine`, `taille: 15`, `tailleParcelle: 12`
  - `anneaux[]` : `{anneau, ere, obstacles: [{type, poids}], gisements: [{ressource, poids}], coutDefrichage: {objets: {id: qte}, pieces: {id: qte}, outil}}`
  - `speciales[]` : `{x, y, type: "depart"|"ruine"|"gisement"|"pnj"|"riviere"|"pasDeTir", donnees, indice}`
  - Ne remplir que les anneaux 7 et 6 (ères 1 et 2) + le départ + le pas de tir.
- Types TypeScript correspondants + chargement au démarrage.

Test : le jeu démarre comme avant, sans erreur dans la console.

## Étape 2 — Pièces rares : inventaire et drops

- Inventaire de pièces dans l'état du jeu et dans la sauvegarde.
- Les extracteurs ont `tauxPiece` (dans les données de machine, défaut 0.02) : à chaque cycle terminé, tirage aléatoire → +1 pièce de l'ère de la machine.
- Retour visuel : la pièce s'envole vers un compteur discret dans le HUD (réutiliser l'emplacement de l'or si possible).

Test : en laissant tourner, des pièces tombent ; elles sont toujours là après un rechargement.

## Étape 3 — Dépenser les pièces

- Niveaux de machine 2 et 3 : ajouter `pieces: {id: qte}` au coût existant (dans les données).
- Entrepôts : bouton « Agrandir » dans le panneau existant de l'entrepôt, coût or + pièces, capacité par palier dans les données.
- Coût insuffisant → bouton grisé, avec ce qui manque affiché dessus.

Test : monter une machine au niveau 2 consomme bien les pièces ; l'entrepôt agrandi garde sa nouvelle capacité après rechargement.

## Étape 4 — Grille de parcelles et brouillard (rendu seulement)

- Construire la grille 15×15 depuis `ile.json` (anneaux, mer, parcelles spéciales, génération à partir de la graine pour le reste). Fonction pure et déterministe, avec un test unitaire simple : même graine = même île.
- États : `cachee | reperee | defrichee`. Au départ, la parcelle de départ et ses voisines immédiates sont `defrichee`, l'anneau voisin est `reperee`.
- Rendu : un sprite de brouillard par parcelle non défrichée (opaque si cachée, semi-transparent avec l'icône d'indice si repérée). Mer dessinée simplement.
- Pas de construction possible hors des parcelles défrichées.
- Silhouette du pas de tir au centre, dessinée au-dessus du brouillard.
- Adapter la sauvegarde existante : tout ce qui est déjà construit reste dans le territoire de départ.

Test : 60 images/s sur téléphone en zoom arrière, impossible de poser un tapis dans le brouillard.

## Étape 5 — Repérer : fiche de parcelle

- Taper une parcelle repérée ouvre une fiche (réutiliser le style de panneau existant) : indice, contenu probable, obstacle, coût de défrichage, outil requis.
- Bouton « Défricher » : grisé tant que l'outil ou les ressources manquent (afficher ce qui manque).

Test : les fiches s'ouvrent et se ferment au pouce, aucun tap n'est déclenché par erreur pendant un glissement de caméra.

## Étape 6 — Outils et défrichage

- Outils = objets fabriqués normalement (recette + recherche) : `hache` (ère 1), `pioche_fer` (ère 2). Ajouter recettes et recherches dans les données.
- Défricher : consommer coût + pièces (l'outil est requis en stock mais pas consommé, sauf `consomme: true` dans les données) → parcelle `defrichee`, ses voisines cachées → `reperee`. Animation courte de disparition du brouillard.

Test : défricher une parcelle en ère 1, les voisines deviennent repérées, l'état tient après rechargement.

## Étape 7 — Obstacles dans les parcelles

- Une parcelle défrichée contient 0 à 4 obstacles (tirés selon la table de l'anneau) : souche, rocher, etc. Ce sont des tuiles statiques qui bloquent la construction.
- Taper un obstacle → retiré si l'outil requis est en stock, coût éventuel ; drop de 2 à 5 pièces (dans les données).

Test : les obstacles empêchent de poser des tapis, et en détruire un donne des pièces.

## Étape 8 — Contenu des parcelles

- `gisement` : visible dès que la parcelle est repérée. Pour l'extraire, il faut la recherche de l'extracteur correspondant (sinon un cadenas est affiché). `riche: true` → débit +50 %.
- `ruine` : un tap après défrichage → gros lot de pièces + `fragmentPlan: {recherche, reduction}` qui réduit le coût de cette recherche. Ruine vidée ensuite.
- `riviere` : utiliser le système de rivières existant.

Test : on voit un gisement de l'ère suivante sans pouvoir l'exploiter, et le fragment de plan baisse bien le coût affiché dans l'arbre de recherche.

## Étape 9 — PNJ (un seul, qui sert de modèle)

- `data/pnj.json` : `{id, nom, parcelle, service: {type, parametres}, dialogue: [≤3 lignes]}`.
- Premier PNJ : le forgeron (`service.type = "niveau3"`), qui débloque le niveau 3 des machines. Il est affiché sur sa parcelle ; un tap ouvre une bulle de dialogue avec un bouton d'action.
- Les PNJ suivants s'ajoutent dans les données uniquement.

Test : le niveau 3 est verrouillé tant qu'on n'a pas trouvé le forgeron.

## Étape 10 — Finitions

- Légère teinte du sol par anneau, pour que la progression vers le centre se voie.
- Mini-carte ou bouton « recentrer » si besoin.
- Indice spécial « fumée » sur une parcelle de l'anneau 6 pour attirer le joueur (accroche narrative).
