# Gearworks – HD Isometric Factory Tileset (FREE)

Cheerful HD cartoon assets for an isometric factory / automation game, on an exact **2:1 grid**.
Machines come in **idle and running states** that swap in place, conveyor belts are **animated (8 frames)** and pick
their turns automatically, pipes **autotile**, and the ground has **every corner-terrain transition**.
With this FREE pack alone you can build a complete small factory: ore fields with drills, a belt line through
furnaces to an assembler, a steam power plant by a lake, poles, storage and a yard (see `tiled/example_256.tmx` and the demo).

**Version 1.2** (2026-12): adds a **Godot 4 TileSet** with autotile terrains, animated belt tiles and an editable demo (see "Godot 4 TileSet").
**Version 1.1** (2026-11-20): adds 3 demo VFX (`vfx/`). 1.0 was the first release.

## What's inside

| Folder | Content |
|---|---|
| `sprites/machines/` | 14 sprites: mining drill 2×2 (idle, running), stone furnace 2×2 (cold, lit), assembling machine 3×3 (idle, running: lit window with a robot arm inside), boiler 2×2, steam engine 3×2, plus mirrored facings of drill, furnace, boiler and steam engine |
| `sprites/logistics/` | 8 sprites: inserter in 4 directions, offshore pump (2 facings), pipe-to-ground (2 facings) |
| `sprites/power/` | 6 sprites: wooden pole, steel pole, solar panel array 2×2, accumulator, street lamp, research lab 2×2 |
| `sprites/storage/` | 7 sprites: wooden chest, iron chest, storage tank 2×2, shipping container (2×1 and 1×2), crate stack, oil barrel |
| `sprites/nature/` | 8 sprites: leafy tree, pine, bush, boulder, small rocks, big mossy rock 2×2, wildflowers, stump |
| `sprites/ore/` | 4 ground overlays: iron, copper, coal, stone patch |
| `belts/` | Conveyor belt, **24 pieces × 8 frames**: straight (E, S, W, N), 8 turns, 2-lane splitter (4 directions), underground entrance + exit (4 directions) |
| `pipes/` | Steel pipe, **16 autotile masks** |
| `tiles/` | Ground: grass, dirt, concrete, sand, water, gravel + **70 transition tiles** (corner terrain, every mask): grass/dirt, grass/sand, sand/water (with foam), grass/gravel, grass/concrete |
| `icons/` | 12 item icons (32, 64, 128 px): iron ore, copper ore, coal, stone, iron plate, copper plate, steel beam, gear, copper wire, circuit, brick, red science flask. The 32 px icons are the items that ride the belts |
| `fx/` | 6 flipbook strips: furnace smoke (loop), boiler steam (loop), drill dust (loop), spark burst, build dust, build sparkle |
| `vfx/` | **New in 1.1:** 3 VFX from the Gearworks VFX set: placement ring (loop), item craft pop, demolish puff. Strip + single frames, `data/vfx.json` (frames, fps, loop, anchor, blend). The full set of 22 is in LITE |
| `data/` | `sprites.json`, `belts.json`, `pipes.json`, `tiles.json`, `icons.json`, `fx.json`, `vfx.json`, `example_map.json`: sizes, anchors, footprints, states, directions, masks, Wang corners |
| `tiled/` | Tiled tilesets (ground with a **Ground terrain set**, objects, logistics with **animated belt tiles**) + the example factory map, for both tile sizes |
| `godot/` + `project.godot` | **Godot 4 TileSet** for both tile sizes: every sprite is a tile, a corner terrain for the ground, a side terrain for pipes, animated belt tiles, VFX scenes and the example map as editable `TileMapLayer`s. Open the pack folder in Godot 4.3+ and press F5 (see "Godot 4 TileSet") |
| `demo/` | HTML5 canvas demo: lay belts that turn automatically, items ride them, drills, furnaces and the assembler switch idle/running, pipes autotile, smoke and steam |

Every image comes at **128×64** and **256×128** tile size (HD master).

## How the sprites line up

- **Anchor = the south corner of the object's footprint**, given per image in `data/*.json` (`sizes[N].anchor`).
  It is always at **x = width / 2** and **y = height − below_px**, where `below_px` is one number per file family and
  size (painted shadows reach a few px below the south corner). Put the anchor on the south corner of the footprint's
  last cell and the object sits exactly on the grid. The Tiled tilesets do this for you
  (`objectalignment="bottom"` + `tileoffset` = below_px).
- **States swap in place:** `drill_idle` ↔ `drill_run`, `furnace_off` ↔ `furnace_on`, `assembler_idle` ↔ `assembler_run`
  have the same size and anchor.
- **Mirrored facings** (`*_m`, `inserter_w`, `inserter_e`) are the painted sprite flipped left-right. That swaps the
  x and y axes (a 3×2 engine becomes 2×3) and keeps the same anchor. The sunlight then comes from the top-right on these.
- **Ground tiles** are exactly tile-sized diamonds: draw them with the top-left at (cell west x, cell north y).
- Depth sort: draw ground, ore patches, belts, the items on the belts, then objects and pipes sorted by
  `x + y` of their footprint's south corner.

## Belts

Directions: **E** = +x (screen down-right), **S** = +y (down-left), **W** = −x (up-left), **N** = −y (up-right).
Pick the piece per cell from the belt's direction `d`:
1. the cell behind (cell − d) is a belt going `d` → `straight_d`;
2. else exactly one side neighbour feeds into this cell → `turn_<that side's direction><d>`;
3. else `straight_d`.

The treads move 1/32 tile per frame at 15 fps (8 frames = 1/4 tile). Items moving at 15/32 tiles per second stay
in step with the belt. Draw them about `12 × tile/256` px above the ground.

## Pipes

`pipe_<mask>` with bits **1 = N (−y), 2 = E (+x), 4 = S (+y), 8 = W (−x)**: set a bit when that neighbour is a pipe
or a machine port.

## Ground transitions

Store the terrain at the cell **corners**. Corner n/e/s/w of cell (x, y) is grid point (x, y), (x+1, y), (x+1, y+1),
(x, y+1). Four equal corners → the base tile. Two materials that form a pair → `at_<base>_<over>_<corners>`, where
`<corners>` lists the corners that are `<over>`. Keep sand between water and grass.
In Tiled, use the **Ground** terrain set with the Terrain Brush.

## VFX (new in 1.1)

`vfx/@128` and `vfx/@256`: every effect is a horizontal strip (`<name>.png`, frames side by side) and the same frames one per
file (`frames/<name>_NN.png`). `data/vfx.json` gives `frame_size`, `frames`, `fps`, `loop` (false = play once), `anchor`
(the pixel of one frame that goes on the target point: furnace mouth, chimney top, tile centre...) and `blend`:
`add` effects are meant for additive blending (canvas `lighter`, Godot `CanvasItemMaterial` blend mode Add, Unity Additive).
Effects with a `glow` entry have an extra soft layer with the same frames and anchor; draw it additively under the effect.
`build_ring_ok` / `build_ring_bad` cover one 1×1 tile; scale them by the footprint for bigger machines.
In the demo, press **VFX** to see them all play, pick a machine with **Place** to see the placement ring, and **Erase** one for the demolish puff.

## Godot 4 TileSet (new in 1.2)
The pack folder is a Godot project: open it in Godot, wait for the PNG import, press F5. Made and tested in **Godot 4.7.2**;
it uses `TileMapLayer`, so it needs **Godot 4.3 or newer**.

| File | What it is |
|---|---|
| `godot/tileset/gearworks_256.tres`, `gearworks_128.tres` | One isometric TileSet per tile size (Diamond Down, 256×128 or 128×64). **163 tiles**: 76 ground tiles, 47 machine / logistics / power / storage / nature / ore sprites, **24 conveyor belt pieces (animated)**, 16 pipe pieces (icons and FX are not tiles). Each tile has custom data `name` (the sprite name) and `kind` (the group) |
| Terrain set "Ground" | **Match corners**, like the Wang corner tiles: 6 terrains (grass, dirt, concrete, sand, water, gravel) and all 5 transition pairs. Every 2-terrain tile is in the set twice (centre = either terrain), so painting works in both directions |
| Terrain set "Pipes" | **Match sides**: the 16 `pipe_NN` pieces (bits N 1, E 2, S 4, W 8). Paint a pipe line and the corners, T-junctions and crossings are chosen for you. Pipe ends at machine ports are not part of the terrain: set the piece you want by name (the sample maps do) |
| `godot/belts/@256/`, `godot/belts/@128/` | **New files:** for each of the 24 belt pieces the 8 frames (`belts/@N/belt_<piece>_f0..f7.png`) joined side by side into `belt_<piece>.png`, because a TileSet animation needs its frames in one image. The original frames are untouched. The belt tiles are set to play these strips at 15 fps (8 frames) |
| `godot/demo/demo_256.tscn`, `demo_128.tscn` | the factory example map from `data/` built from real `TileMapLayer` nodes you can keep painting: `Ground`, `Ore`, `Belts` and `YSort` with `Pipes`, `Objects` (Y Sort on for `Belts` and `YSort`). Click = random effect, right-drag = pan, wheel = zoom. The belts run. Items riding the belts, power wires and machine smoke loops are only in the HTML demo |
| `godot/vfx/256/`, `godot/vfx/128/` | 9 effects (6 from `fx/`, 3 from `vfx/`) as **drag-and-drop scenes** (`AnimatedSprite2D`, additive blend and glow layer already set, one-shot effects free themselves) plus their `SpriteFrames` `.tres`. Names are the `data/fx.json` / `data/vfx.json` keys, e.g. `smoke`, `craft_pop` |
| `godot/gearworks_tiles.gd` | `class_name GearworksTiles`: `set_tile(layer, cell, "furnace_on")`, `tile_name(layer, cell)`, `toggle_state(layer, cell)` (furnace off / on), `spawn_vfx(parent, "craft_pop", pos)`, `tileset(256)` |

**How the layers work:** ground tiles go in a plain `TileMapLayer`; pick a terrain in the TileMap panel's **Terrains** tab and paint.
Godot draws the edge pieces inside the area you paint (a lone painted cell also bends its direct neighbours). The tiles join by corners
while Godot paints whole cells, so paint grass first on an area 1 tile larger than your map, keep paths and ponds at least 2 tiles wide,
and keep one row of the base terrain between two other terrains (a cell with 3 terrains has no tile). Ore patches go in a layer above the ground.

Machines, power, storage, nature, pipes and belts go in layers with **Y Sort Enabled**. A tile is drawn so its anchor
(the south corner of its footprint) sits on the south corner of the cell you paint it on: paint a machine on the footprint's
last cell `(x + w − 1, y + h − 1)`, so a 2×2 drill whose north cell is (3, 3) is painted on cell (4, 4). A layer holds one tile per cell, so
two objects on the same cell go on separate layers. Tiles are Y-sorted by the south corner of their footprint, the pack's depth rule.
Belts are not a terrain: pick the piece per cell with the rule in "Belts" above (`belt_straight_E`, `belt_turn_ES`, ... with the tier prefix `fast_` / `express_`), and
use `GearworksTiles.set_tile($Belts, cell, "belt_turn_ES")`. To switch a machine from code set the other tile on the same cell, e.g. `GearworksTiles.toggle_state($YSort/Objects, cell)`.




