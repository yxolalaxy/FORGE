# FORGE — jeu d'usine mobile (« du caillou à la fusée »)

Jeu d'usine 2D sur navigateur, pensé pour le mobile. Objets et recettes réels, progression en 7 ères.
TypeScript + Vite + PixiJS (WebGL), UI en HTML/CSS par-dessus le canvas, déployé sur GitHub Pages.

## Commandes
- `npm run dev` : serveur Vite (accessible depuis le téléphone via l'IP locale)
- `npm run check` : typecheck + tests + build. **À lancer avant de dire qu'une tâche est finie.**
- `npm test -- <fichier>` : un seul fichier de test

## Architecture (à respecter)
- `src/core/types/` : contrat partagé (état du monde, commandes, schémas). Le modifier = le signaler explicitement.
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
- ne jamais ouvrir les images sauf demande explicite, ajouter les sprites via sprites.js
## État actuel
Phases 0 et 1 terminées (prototype jouable de l'ère 1). En cours : phase 2 (économie, énergie).
Plan complet : https://claude.ai/artifact/QiKUTM3eZ8mixgjfcuQjiy (ne pas le recopier ici).

## Phase 2 — lots (ne pas rouvrir le plan pour ça)
- Faits : F2.1 or, marché, comptoir de vente · F2.2 machine à vapeur, machines électriques.
- Faits : mode admin (`?admin`, sauvegarde séparée) · arbre des compétences (nœuds : data/research.json + coût dans data/balance/research.json).
- Faits : F2.3 niveaux 2/3 (débit ×2, ×4) · tout se paie en or (tapis et blocs gratuits, démolir rend la moitié) · 5 sources d'énergie et rivières · câbles souterrains (un réseau = une sorte de source) · vue énergie.
- Fait : F2.4 splitter à 2 sorties et tapis souterrain (recherche « Logistique », gratuits comme les tapis).
- Faits : menu de construction (mode construction, rotation au tap) · emprises des machines (`size` dans data/machines.json, 1 à 3 cases de côté ; les machines d'anciennes sauvegardes restent en 1×1).
- Fait : stockage, démolition par zone, entrée des usines par la face arrière, splitter à 3 sorties, extracteurs 1×1.
- Fait : F2.5 âge du fer (haut fourneau, atelier, forge), recettes à 2 intrants, fiches découverte, panneau de débit. Minerais : `ores` dans data/balance/worldgen.json.
- Fait : stockage agrandissable (`expand` dans data/balance/machines.json), commandes clients (data/balance/orders.json), annulation (20 actions, session), copier-coller de zone (plans).
- Idée retenue, à explorer plus tard (ne pas faire sans demande) : branche « Rendement » dans l'arbre des compétences.
- Fait : revenu par minute, nouvelles du marché (data/balance/news.json), 3 offres de commandes avec clients et série ; force selon le nombre de recherches (`tiers` dans news.json et orders.json).
- Idée retenue pour plus tard (ne pas faire sans demande) : blocs cosmétiques.
- Idée retenue pour plus tard (ne pas faire sans demande) : les blocs des repères ouvrent des interfaces (ex. grange → stock et agrandissement).
- Fait : mine de gemmes de la grotte (île 2) : monde à part, foreuses à tiers payées en or, production à l'heure réelle (`gemClock`), récolte quotidienne avec série, vente au cours du marché, outils admin dans la grotte.
- Fait : port de pêche au mini port (île 1, second bouton de la bulle) : même moteur que la mine (`site: 'port'`), filets, casiers, chalutiers, cycles plus courts et prises moins chères.
- Fait : mine et port, modificateurs par données (sections facultatives de data/balance/{gemmes,peche}.json) : rythme (filon, marée), événement du jour, consommables, légendaires (onglet « Légendes » de la maison), carnet d'espèces, client dédié (joaillier, restaurant) ; images déclarées dans data/sprites.json « sites », repli sur le symbole.
- Fait : équipage (data/personnages.json, data/balance/equipage.json) : 5 raretés, bonus tirés dans des intervalles (usine, mine, port), reroll payé en pièces + prises + gemmes (verrou d'un bonus), 3 emplacements, `crewBonus(world, type)` ; écran ouvert par le repère « taverne-equipage » (île 1, zone [4,2]) ; personnages donnés par la commande `grantCharacter` (admin ; boîtes et quêtes plus tard).
- Fait : sources de boîtes (section `sources` de data/balance/boites.json : commandes tous les N + séries, convoi terminé, trouvailles par rareté, offre « boite » du marchand ; `awardBox`) et pop-ups (boîte gagnée, accueil à la connexion : src/ui/boxPopups.ts).
- Fait : images série 2 (public/assets/forge_assets, README) : portraits d'équipage, boîtes (halo, éclat doré), icônes d'interface, cadres de rareté, panneaux et boutons 9-slice (src/ui/artwork.ts ; sections `crew`, `boxes`, `ui`, `frames`, `fx` de data/sprites.json), herbe variée, transitions herbe/sable/terre et terre/roche, décor d'herbe, rivières droites et coudes (le pack n'a que 2 orientations de coude : les autres restent en eau ordinaire), nénuphars, écume, mouettes (src/render/{terrainLook,scenery,ambient}.ts), fumée/étincelles des machines en marche.
- Énergie : seules les machines électriques et les niveaux 2/3 consomment ; le niveau 1 artisanal reste sans énergie.

## Économie de tokens
- Plan : utiliser les lots ci-dessus. Fiches découverte : data/discovery.json, à ne lire que pour les modifier.
- `src/core/types/` : n'ouvrir que les fichiers que la tâche modifie.
- Vérification : n'afficher que les résultats de tests et les erreurs.
- Agents : seulement sur demande, pour un gros lot ; sinon coder directement.
- Ignorer les doublons « … 2.ext » (copies iCloud).

## Repères rapides (spec île : ile.md)
- Boucle de jeu : `frame` dans src/main.ts ; pas fixe dans src/sim/runner.ts ; `step` dans src/sim/world.ts.
- Rendu de la grille : src/render/index.ts (couches, caméra), tiles.ts, scenery.ts (sol par blocs visibles), iso.ts.
- Sauvegarde : src/save/{index,codec,storage}.ts ; état du monde : src/core/types/{world,save}.ts.
- Recherche : src/sim/research.ts, src/ui/{research,researchTree}.ts, data/research.json + data/balance/research.json.
- Machines : src/sim/{commands,crafters,economy,energy}.ts, src/render/machines.ts, data/machines.json + data/balance/machines.json.
- Entrepôts (`kind: "storage"`) : dépôt dans src/sim/belts.ts, agrandissement dans src/sim/economy.ts, `expandCost` dans src/core/types/machines.ts.
- Interface : src/ui/ (fiche machine et entrepôt : machinePanel.ts ; barre : toolbar.ts), gestes dans src/input/.
- Données : data/*.json (contenus), data/balance/*.json (équilibrage), chargées et validées par src/sim/data.ts.

## Carte du code
Consulte la carte avant d'ouvrir un fichier ; n'ouvre que ceux nécessaires à la tâche.
- src/main.ts — composition : charge data/, sauvegarde, rendu, entrée, UI, boucle
- src/core/types/ — contrat (importer index) : {base,grid,machines,belts,world,save,view,commands,data}.ts
- src/sim/index.ts — façade publique de la simulation
- src/sim/world.ts — createWorld (option natural), step
- src/sim/{terrain,deposits}.ts — terrain généré par blocs (createTerrain, natureAt, depositAt, rivières) ; generateDeposits
- src/sim/runner.ts — createSimRunner (pas fixe), MAX_TICKS_PER_FRAME, setSpeed (admin)
- src/sim/commands.ts — applyCommand, tileIndex, validatePlaceMachine, validatePlaceBelts
- src/sim/belts.ts — stepBelts, rebuildBelts, checkBelts, machineOutputTile
- src/sim/crafters.ts — stepCrafter, offerToCrafter, stackCount, addToStacks
- src/sim/research.ts — arbre : selectResearch, offerToLab, isMachineLocked, completeAllResearch
- src/sim/market.ts — valeurs des objets (computeItemValues), cours (stepMarket, quotePrice), vente (sellItem)
- src/sim/energy.ts — réseaux de câbles (stepPower, createPowerQuery, chargeAndRun), générateurs (offerToGenerator, fuelEnergy)
- src/sim/cables.ts — placeCables, removeCables, mixesSources
- src/sim/economy.ts — or : machinePrice (extracteur de secours), refundOf, claimStartingGold, niveaux (upgradeMachine, speedOf, powerOf)
- src/sim/data.ts — buildGameData (validation), findMachineDef, findRecipeDef, recipeTicks
- src/sim/islandData.ts — validation de data/pieces.json et data/ile.json (types : src/core/types/island.ts)
- src/ui/discovery.ts — fiche découverte : initDiscovery ; src/ui/flow.ts — panneau de débit : initFlowPanel, flowRows
- src/sim/history.ts — annulation (takeSnapshot, undo, canUndo) ; src/sim/blueprint.ts — captureBlueprint
- src/sim/orders.ts — commandes clients (stepOrders, deliverToOrder)
- src/sim/{news,progress}.ts — nouvelles du marché (stepNews) ; palier d'avancement (tierFor)
- src/ui/orders.ts — initOrders ; src/ui/undo.ts — initUndoButton
- src/sim/bench.ts — commandes des bancs ?bench, ?benchx, ?benchb
- src/sim/island.ts — parcelles de l'île : buildIsland, zone constructible (défrichée), épaves (data/epaves.json)
- src/sim/map.ts — carte Tiled (public/maps/ile.tmj, data/carte.json) : parseMap, buildMapLayout (zones de brouillard = parcelles), type src/core/types/map.ts ; générée par scripts/gen-ile.ts + scripts/ileGen.ts (pur, testé) depuis regions.json ; brouillard par zones : src/render/zones.ts
- src/sim/convoys.ts — convois du port (data/convois.json, heure réelle par commande `convoyClock`) ; fiche dans src/ui/projet.ts ; bateau et îlot : src/render/offshore.ts
- src/sim/merchant.ts, src/ui/marchand.ts — marchand itinérant (data/marchand.json) ; tourbe à stock fini et sources chaudes : src/sim/island.ts
- src/sim/tresors.ts (+ tresorsData.ts) — rumeurs de l'auberge, fragments de carte, caches, indices de Corvin (data/tresors.json) ; marqueurs : src/render/tresors.ts
- src/sim/gemmes.ts (+ gemmesData.ts) — mine de gemmes (data/gemmes.json, data/balance/gemmes.json) : gemClock, foreuses, récolte et série, mineView ; écran src/ui/mine.ts, carte src/render/mine.ts, types src/core/types/gemmes.ts ; port de pêche (`site: 'port'`, data/peche.json, data/balance/peche.json) : rendu src/render/port.ts ; modificateurs (rythmeAt, dayEvent, loadConsumable, deliverGemOrder) dans gemmes.ts, tests tests/sim/sites.test.ts
- src/sim/equipage.ts (+ equipageData.ts) — équipage : crewBonus (seul accès des autres systèmes), crewDiscount, grantCharacter, rerollCharacter, rerollCost, crewView ; types src/core/types/equipage.ts ; écran src/ui/equipage.ts ; tests tests/sim/equipage.test.ts
- src/sim/boites.ts (+ boitesData.ts) — boîtes : rollBox (tirage pur, pitié), openBox, boxClock (gratuites 4 h), claimFreeBox, boxView ; données data/boites.json + data/balance/boites.json ; écran src/ui/boites.ts ; sources : `awardBox` (boites.ts) appelé par orders.ts, convoys.ts, trouvailles.ts (`grantTrouvaille(..., data)`), merchant.ts ; pop-ups : src/ui/boxPopups.ts (tests/ui/boxPopups.test.ts, tests/sim/boites-sources.test.ts) ; roulette : src/render/roulette.ts (Pixi) + rouletteMath.ts (pur) ; tests tests/sim/boites.test.ts, tests/render/roulette.test.ts
- src/sim/rng.ts — createRng, rngInt
- src/save/index.ts — loadGame, createAutosave, SaveStore
- src/save/codec.ts — encodeSave, decodeSave
- src/save/code.ts — sauvegarde en code texte (toSaveCode, fromSaveCode)
- src/save/storage.ts — openIndexedDbStore
- src/input/{index,gestures,commands}.ts — façade ; initInput (DOM) ; commandForTap/Tile/Trace
- src/input/camera.ts — caméra pure : pan, zoom, bornage, conversions écran/monde/tuile
- src/input/beltPath.ts — tracé : extendBeltPath, beltCellsFromPath, isBeltPlaceable
- src/render/index.ts — initRenderer (ordre des couches, caméra, alpha)
- src/render/island.ts — mer, brouillard, indices, silhouette du pas de tir
- src/render/title.ts — fond de l'écran titre (createTitleBackdrop)
- src/render/islet.ts — îlot au trésor en cubes, cocotier et coffre (createIslet)
- src/render/tiles.ts — createTilesView
- src/render/scenery.ts — sol et décor par blocs visibles ; src/render/iso.ts — projection 2:1
- src/render/sprites.ts — chargement des images (public/assets, correspondances dans data/sprites.json)
- src/render/machines.ts — createMachinesView (corps, flèche, jauges)
- src/render/belts.ts — createBeltsView
- src/render/beltMarks.ts — createBeltMarksView (splitters, bouches de souterrain)
- src/render/beltItems.ts — createBeltItemsView (objets interpolés)
- src/render/beltPreview.ts — createBeltPreviewView
- src/render/energy.ts — createEnergyView (vue énergie : grisé, câbles, réseaux)
- src/render/beltTextures.ts — createBeltTextures (pastille des objets sans image)
- src/render/color.ts — parseColor
- src/ui/toolbar.ts — initToolbar (barre + menu de construction), rotateDirection, sameTool
- src/ui/research.ts — bandeau (ouvre l'arbre) : initResearchPanel, lockedMachines, researchText
- src/ui/researchTree.ts — écran de l'arbre : initResearchTree, treeLayout, researchStatus, costLines
- src/ui/admin.ts — initAdminPanel (`?admin`)
- src/sim/trouvailles.ts, src/ui/trouvaille.ts — trouvailles (data/trouvailles.json, taux : data/balance/trouvailles.json)
- src/ui/repere.ts — bulle d'un repère (initRepereBubble) ; repères : data/reperes.json, pose dans src/sim/island.ts (repereAt), dessin dans src/render/scenery.ts
- src/ui/maison.ts — écran de collection de la cabane (initMaison, vitrines) ; repère `cabane-naufrage`
- src/sim/projects.ts, src/ui/projet.ts — projets de livraison (data/projets.json ; pont et fleuve : data/ile.json `fleuve`) ; src/ui/stand.ts — fiche d'un socle d'exposition
- src/sim/pieces.ts — tirage des pièces rares (rollPiece) ; src/ui/pieces.ts — compteur et envol (initPieces)
- src/ui/market.ts — initMarket (solde, bouton et panneau Marché), marketRows, sparkline
- src/ui/energy.ts — initEnergyIndicator (demande / production), hasPowerGrid
- src/ui/energyView.ts — initEnergyView (bascule, outils de câble, fiche réseau), networkText
- src/ui/machinePanel.ts — initMachinePanel (fiche d'une machine, amélioration)
- src/ui/feedback.ts — initFeedback (showRefusal, showMessage), refusalMessage
- src/ui/newGame.ts — initNewGame (bouton et confirmation)
- src/ui/startMenu.ts — menu de démarrage (initStartMenu) ; jeu en pause tant qu'il est ouvert
- src/ui/layout.ts — TOUCH_TARGET_PX, TOOLBAR_HEIGHT_PX, Z_TOOLBAR, Z_FEEDBACK, Z_SCREEN
- src/ui/debug.ts — initDebugOverlay
- tests/{architecture,core,data}/ — imports.test (frontières), types.test, gameData.test
- tests/fixtures/ — gameData.ts (fixtureData, handWorld, lineCells, clone, MARKET), belts.ts (aides tapis), realData.ts (realFiles : vrais data/)
- tests/sim/ — {admin,iron,storage-area,belts-commands,belts-flow,belts-segments,bench,cables,commands,crafters,determinism,economy,energy,footprint,island,levels,market,news-orders,production,research,runner,sources,splitter-tunnel,terrain,undo-plans-orders,world,worldgen}.test
- tests/{input,render}/ — {beltPath,cables,camera,controller}.test ; belts.test
- tests/{ui,save}/ — {energy,energyView,feedback,market,research,researchTree,toolbar}.test, fakeDom.ts ; save.test
