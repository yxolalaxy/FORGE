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
Tuiles de terrain : image exacte 64 × 32 (@1x), `anchor_1x = [32, 32]` (coin sud), à poser avec la même formule (`a = b = 1`).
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
