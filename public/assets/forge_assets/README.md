# FORGE — assets graphiques

175 sprites au style « plat enrichi » (contour brun foncé, aplats avec léger dégradé, lumière venant du haut à gauche, ombres portées vers le bas à droite).
**Lire `manifest.json` suffit pour utiliser les images : chaque entrée a une légende (`caption`) qui décrit le visuel, donc pas besoin d'ouvrir les PNG.**

## Arborescence
- `png/<catégorie>/<id>.png` : images à utiliser dans le jeu, exportées **@2x** (à afficher à l'échelle 0.5 dans PixiJS)
- `svg/<catégorie>/<id>.svg` : sources vectorielles (même rendu, redimensionnable)
- `manifest.json` : une entrée par asset
- `tools/` : générateur Python qui recrée tout (voir plus bas)

Catégories : `tiles` (29), `nature` (7), `deposits` (4), `machines` (27), `landmarks` (26), `wrecks` (2), `characters` (10), `icons` (48), `collection` (22).

## Champs du manifest
| champ | sens |
|---|---|
| `key` | identifiant unique `catégorie/id` (un même `id` peut exister dans deux catégories : ex. `tiles/sand` et `icons/sand`) |
| `file` | chemin du PNG @2x |
| `caption` | description du visuel en français |
| `size_1x` | taille en pixels du jeu (@1x) |
| `footprint_tiles` | emprise `[a, b]` : `a` tuiles le long de l'axe x (vers le sud-est à l'écran), `b` le long de l'axe y (vers le sud-ouest) |
| `anchor_1x` | position (@1x) dans l'image du **coin sud** de l'emprise |
| `margin_below_south_1x` | marge sous le coin sud (10 px pour les machines et repères, 4 px pour la nature, les gisements, les épaves et les personnages) |
| autres | `stage` (stades de la cabane), `variant_of`, `resource`, `rare`, `set`, `walkable`, `blocks`… |

## Placement (PixiJS)
Tuile = losange 64 × 32. Pour un objet dont la tuile d'origine (coin nord de l'emprise) est `(tx, ty)` :
```ts
const sx = (tx + a - (ty + b)) * 32;      // coin sud de l'emprise, à l'écran (@1x)
const sy = (tx + a + ty + b) * 16;
sprite.scale.set(0.5);                    // PNG @2x
sprite.anchor.set(anchor_1x[0] / size_1x[0], anchor_1x[1] / size_1x[1]);
sprite.position.set(sx, sy);
sprite.zIndex = tx + a + ty + b;          // tri en profondeur par le coin sud
```
Tuiles de terrain : losange 64 × 32 élargi de 2 px de chaque côté (image 68 × 34 @1x) pour que les tuiles se chevauchent et ne laissent aucun joint. `anchor_1x = [34, 33]` = coin sud de la tuile ; même formule de placement (`a = b = 1`), tuiles dessinées de l'arrière vers l'avant.
Icônes : 64 × 64 (@1x), sans ancrage.

## Correspondance avec les anciens noms
`water` → `tiles/water_shallow` (et `tiles/water_deep` pour le large). `grass`, `dirt` et `ore_stone` gardent leur nom.
`icons/brick` = même visuel que `icons/fired_brick`. La cagette réutilise `machines/warehouse` ; le labo n'a qu'une image (`machines/lab`).
Non refaits (dessinés par le code) : tapis, splitter, tapis souterrain, câbles, bateau, îlot.

## Rivages
`shore_<ne|nw|se|sw>` : eau le long d'un bord. `shore_out_<n|e|s|w>` : coin saillant (eau sur les deux bords autour du coin). `shore_in_<n|e|s|w>` : coin rentrant (petite anse dans le coin).

## Régénérer / modifier
Prérequis : Python 3, Pillow, `rsvg-convert` (Mac : `brew install librsvg`).
```
cd tools
python3 build.py ../ terrain,machines,landmarks,icons            # tout
python3 build.py ../ machines furnace                             # un seul asset
```
Chaque asset est une fonction courte décorée par `@asset(...)` (légende comprise) dans `terrain.py`, `machines.py`, `landmarks.py` ou `icons.py`. Le moteur (`engine.py`) gère la projection, les matériaux (`brick`, `stone`, `planks_v`, `planks_h`, `tiles`, `thatch`, `metal`, `logs`, `glass`…), les toits, les cylindres, les roues, les tuyaux et l'export.

---

# Série 2 (211 assets)

Même direction artistique que la série 1 (« plat enrichi » vectoriel, contour brun, lumière du haut-gauche). Le prompt « pixel art » du cahier des charges n'a pas été suivi, pour garder la cohérence avec les assets existants.

Tous les PNG restent **@2x** (`png_scale: 2`) : un « 128×128 » du cahier = `size_1x` 128×128 = PNG de 256×256 px.

## Nouveaux dossiers
`sites/` (gemmes, poissons, consommables, légendaires, foreuses, engins du port), `boxes/`, `ui/`, `fx/`. Les autres vont dans les dossiers existants (`icons/`, `machines/`, `landmarks/`, `characters/`, `nature/`, `tiles/`).

## Types d'images
| type | exemples | placement |
|---|---|---|
| icône (auto-cadrée) | gemmes, poissons, `icons/*`, `boxes/*`, légendaires (96) | pas d'ancrage, centrer |
| sprite de carte à **canevas fixe** | foreuses, engins du port, machines (128×128), bâtiments (192×192) | `footprint_tiles` + `anchor_1x` (coin sud de l'emprise), comme la série 1. Emprise 2×2 pour les 128, 3×3 pour les 192 (sauf `locomotive` et `turbine` en 2×1) |
| sprite de carte auto | décor `nature/*` | `anchor_1x`, marge 4 px |
| tuile | `tiles/*` (68×34 avec 2 px de débord) | `anchor_1x = [34, 33]` |
| **fixe** (pas d'emprise) | `ui/*`, `fx/*`, portraits `characters/char_*` (256), mouettes | coin haut-gauche ; pas d'`anchor_1x` |

## Champs ajoutés au manifest
- `anim`, `frame`, `frames` : images d'animation (`fx/chimney_smoke_f0..f5`, `forge_sparks`, `steam`, `stone_dust`, `gold_glint`, `fx/foam_f0..f3`, `nature/seagull_f0..f3`). Toutes les images d'une même animation ont le même canevas et le même calage. `foam_*` a le même cadre et le même ancrage que les tuiles.
- `nine_slice: 16` : panneaux 9-slice (`panel_*`, `button*`, `bar_*`, `banner_title`, `ribbon`).
- `tier`, `glow`, `state` (closed/open) : boîtes. `rarity`, `crew` : portraits et cadres. `transition: [A, B, dir]` : tuiles de transition.
- `stage` : foreuses (1 = manuelle → 4 = diamant). `era: "next"` : machines des ères suivantes.

## Transitions de sol
`tr_<A>_<B>_<dir>` = tuile de matière A avec la matière B sur le **bord** (`ne`, `se`, `sw`, `nw`) ou dans le **coin** (`n`, `e`, `s`, `w`, coin rentrant).

## Rivières
`river_straight` : du bord nord-est au bord sud-ouest. `river_bend` : du bord nord-est au bord sud-est. `river_junction` : les deux. Les autres orientations s'obtiennent par symétrie horizontale du sprite (`scale.x = -0.5`).

Régénérer la série 2 : `python3 build.py ../ set2_items,set2_map,set2_portraits,set2_ui` (ajouter un id ou une catégorie en 3e argument pour ne refaire que celui-là).
