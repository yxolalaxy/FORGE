# FORGE — images à générer

Dossier de dépôt : `public/assets/forge_assets/png/<dossier>/<nom>.png` (PNG, fond transparent).
Ne rien écrire dans le dessin : pas de texte, pas d'emoji.

## Prompt de style (à coller en tête de chaque génération)

> Pixel art isométrique 2:1, palette chaude et douce, contour sombre fin, ombrage cohérent venant du haut-gauche, fond transparent, sans texte, sans emoji. Univers du jeu d'usine FORGE (archipel, du caillou à la fusée). Sprite unique centré, marge de 2 px.

Format : `nom.png` | taille | description à ajouter au prompt.

## A. `sites/` (déjà référencés, fichiers manquants) — priorité 1

### Gemmes (64×64)
- gem_quartz.png | quartz blanc laiteux taillé
- gem_amethyste.png | améthyste violette taillée
- gem_emeraude.png | émeraude verte taillée
- gem_saphir.png | saphir bleu profond taillé
- gem_rubis.png | rubis rouge taillé
- gem_diamant.png | diamant blanc cristallin, éclat

### Poissons (64×64, vue de côté)
- fish_sardine.png | sardine argentée
- fish_maquereau.png | maquereau rayé bleu-vert
- fish_thon.png | thon massif bleu nuit
- fish_homard.png | homard rouge-brun
- fish_espadon.png | espadon à long rostre
- fish_perle.png | huître entrouverte avec une perle

### Consommables (64×64)
- item_lampe_mineur.png | lampe à huile de mineur en laiton
- item_explosif.png | fagot de bâtons de dynamite liés par une ficelle
- item_appat.png | ver sur hameçon dans un petit pot
- item_appat_luxe.png | appât doré dans un pot en verre

### Légendaires (96×96, halo doré discret)
- legend_cristal_naica.png | cristal de gypse géant translucide
- legend_pepite_welcome.png | énorme pépite d'or brute
- legend_perle_puerto.png | perle noire rare aux reflets irisés
- legend_coelacanthe.png | cœlacanthe, poisson préhistorique bleu-gris

### Foreuses de la mine (128×128, isométrique, posées au sol)
- hand_drill.png | foreuse manuelle, bois et fer
- steam_drill.png | foreuse à vapeur, cuivre et fumée
- electric_drill.png | foreuse électrique, acier et câbles
- diamond_drill.png | foreuse à pointe de diamant brillante

### Engins du port (128×128)
- net.png | filet de pêche tendu sur deux piquets
- lobster_pot.png | casier à homard en osier avec bouée
- trawler.png | petit chalutier en bois avec treuil

## B. Objets qui réutilisent un autre sprite (`icons/`, 64×64) — priorité 2
- icons/hard_coal.png | houille noire brillante (distincte du charbon de bois)
- icons/coke.png | morceaux de coke gris argenté, poreux
- icons/pipe.png | tuyau de fer coudé
- icons/piston.png | piston avec bielle
- icons/boiler.png | chaudière cylindrique avec rivets
- icons/steam_motor.png | moteur à vapeur compact
- icons/crate.png | cagette de bois ajourée

## C. Machines et bâtiments dédoublés (isométrique)
Machines (128×128, dossier `machines/`) :
- coke_oven.png | four à coke en briques, cheminée basse
- wheelwright.png | atelier de charron, roues de bois appuyées au mur

Bâtiments (192×192, dossier `landmarks/`) :
- hermit_hut.png | cabane de l'ermite, isolée, toit de mousse
- lumberjack_hut.png | cabane du bûcheron, bûches empilées
- toolmaker_hut.png | cabane de l'outilleur, outils accrochés
- potter_house.png | maison de la potière, amphores devant
- wheelwright_shop.png | charronnerie, grande porte, roues
- lime_kiln.png | four à chaux, dôme de pierre
- stonecutter_quarry.png | carrière du tailleur, blocs taillés
- charcoal_mound.png | meule du charbonnier, fumée
- factory_building.png | fabrique, grand bâtiment en brique
- flooded_well.png | puits noyé, margelle moussue
- geyser.png | geyser, jet de vapeur (animation facultative)

## D. Portraits d'équipage (`characters/`, 256×256, buste, expression marquée)
Usine : char_bastien.png (graisseur, burette) · char_margot.png (contremaîtresse) · char_anselme.png (négociant, rare) · char_ada.png (ingénieure, légendaire, plans de vapeur)
Mine : char_pic.png (mineur) · char_ines.png (cordière) · char_lazare.png (orfèvre, épique) · char_vieux_filon.png (vieux sage, légendaire)
Port : char_tim.png (mousse) · char_rosa.png (écailleuse) · char_brume.png (capitaine, épique) · char_oceane.png (sirène, légendaire)

## E. Boîtes (`boxes/`, 128×128)
Fermées : box_caisse_bois.png · box_coffret_fer.png · box_malle_argent.png · box_coffre_dore.png · box_reliquaire.png
Ouvertes (lumière qui s'échappe) : box_caisse_bois_open.png · box_coffret_fer_open.png · box_malle_argent_open.png · box_coffre_dore_open.png · box_reliquaire_open.png
Lueurs croissantes : aucune, verte, bleue, dorée, violette.

## F. Icônes d'interface (`ui/`, 48×48, trait 3 px, silhouette simple, lisible en 24 px)
Déjà faites : coin, energy, lock, check, warning, book, stats, newspaper, orders, hammer, tag, flame.
À faire : ui_undo.png, ui_redo.png, ui_copy.png, ui_paste.png, ui_rotate.png, ui_demolish.png, ui_zoom.png, ui_pause.png, ui_speed2.png, ui_speed4.png, ui_settings.png, ui_newgame.png, ui_save.png, ui_export.png, ui_build.png, ui_energy_view.png, ui_cable.png, ui_tunnel.png, ui_splitter.png, ui_level2.png, ui_level3.png, ui_streak.png, ui_box.png, ui_crew.png, ui_map.png, ui_treasure.png, ui_scroll.png, ui_research.png, ui_research_lock.png

## G. Textures et décor (`tiles/`, `nature/`, `fx/`, `ui/`)
Sols (64×32 isométrique, raccordables) : tiles/grass_dry.png, grass_tall.png, dirt_packed.png, clay_cracked.png, sand_wet_2.png, pebbles.png, moss.png, snow_light.png, volcanic.png, ash.png
Transitions (8 angles chacune, suffixes _n _ne _e _se _s _sw _w _nw) : tiles/tr_grass_sand, tr_grass_dirt, tr_dirt_stone
Eau : fx/foam_f0..f3.png (écume animée), tiles/river_straight.png, river_bend.png, river_junction.png, fx/waterfall.png
Décor (nature/) : berry_bush.png, fern.png, reeds.png, lily_pad.png, fallen_log.png, mushrooms.png, mossy_rock.png, cairn.png, signpost.png, fence.png, gate.png, barrel.png, crate_stack.png, grain_sacks.png, lamp_post.png, torch.png, seagull_f0..f3.png
Effets (fx/) : chimney_smoke_f0..f5.png, forge_sparks_f0..f3.png, steam_f0..f3.png, stone_dust_f0..f3.png, gold_glint_f0..f3.png, box_glow.png
Panneaux 9-slice (ui/, 96×96, bord 16 px) : panel_wood.png, panel_parchment.png, panel_metal.png, button.png, button_pressed.png, bar_back.png, bar_fill.png, gauge_ring.png, banner_title.png, ribbon.png
Cadres de portrait par rareté (256×256) : frame_commun.png (gris), frame_peu_commun.png (vert), frame_rare.png (bleu), frame_epique.png (violet), frame_legendaire.png (or)

## H. Ères suivantes (à prévoir, pas encore dans le jeu)
machines/ (128×128) : drilling_tower.png, locomotive.png, aerial_cable.png, brick_factory.png, turbine.png, generator.png
icons/ (64×64) : lightbulb.png, rail.png, wagon.png, rivet_box.png, sheet_metal.png, hardened_steel.png, oil.png
Style : métal riveté, cuivre et laiton, vapeur.
