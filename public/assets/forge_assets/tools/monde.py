"""Grande île : terrains propres aux régions, passages (fermés / ouverts) et silhouettes."""
from engine import *
from terrain import rock, ground, specks, tufts, pebbles, cracks, ripples, tile
from machines import WOOD, WOOD_D, STONE, METAL, IRON, BRASS, COPPER, ry, rx
from landmarks import L, WATER

BASALT, LAVA, LAVA_HOT, BUILDER = '#4a4148', '#ff7a2a', '#ffd34d', '#4fd6c4'

# --------------------------------------------------------------------- terrains
@tile('cliff', "Falaise : bloc de roche gris sombre fissuré, infranchissable")
def _(a):
    e = ground(a, '#6f6d72'); e()
    for k, (x, y, w, h) in enumerate(((1, 1, 16, 9), (15, 3, 14, 6), (4, 16, 13, 7), (17, 15, 13, 11))):
        rock(a, x, y, w, w - 2, h, '#7c7a80', k)

@tile('lava_cooled', "Lave refroidie : croûte noire craquelée, quelques veines orangées")
def _(a):
    e = ground(a, BASALT); cracks(a, BASALT, 7); specks(a, BASALT, 10)
    for x, y in ((9, 12), (21, 22)):
        a.pline2([a.P((x, y, 0), False), a.P((x + 3, y + 1, 0), False), a.P((x + 5, y + 4, 0), False)], LAVA, .8, .9, track=False)
    e()

@tile('forest_dense', "Sous-bois dense : sol vert très sombre, feuilles et fougères")
def _(a):
    c = '#3f6b32'
    e = ground(a, c); tufts(a, c, 15, 3.2); specks(a, '#8a6a34', 12); specks(a, c, 10); e()

@tile('marsh', "Marais : terre vert-brun gorgée d'eau, flaques sombres et joncs")
def _(a):
    c = '#66704a'
    e = ground(a, c); specks(a, c, 12)
    for x, y, rx_, ry_ in ((10, 11, 7, 3), (22, 21, 6, 2.6), (23, 8, 4, 1.8)):
        X, Y = a.P((x, y, 0), False); a.ell2(X, Y, rx_, ry_, '#3f5a52', '#2f3a2a', .6)
    tufts(a, '#8a9a4a', 7, 4); e()

@tile('builders_slab', "Dalle des Bâtisseurs : grandes pierres claires ajustées, liseré turquoise")
def _(a):
    c = '#cbbf9f'
    e = ground(a, c)
    for gx in (0, 16):
        for gy in (0, 16):
            q = [(gx + 1, gy + 1, 0), (gx + 15, gy + 1, 0), (gx + 15, gy + 15, 0), (gx + 1, gy + 15, 0)]
            a.poly2([a.P(p, False) for p in q], shade(c, a.rng.uniform(-.05, .08)), stroke=shade(c, -.35), sw=.6, track=False)
    a.pline2([a.P((x, y, 0), False) for x, y in ((12, 16), (16, 12), (20, 16), (16, 20), (12, 16))], BUILDER, 1.1, .9, track=False)
    e()

@tile('sand_black', "Sable noir volcanique à grains brillants")
def _(a):
    c = '#4b4750'
    e = ground(a, c); specks(a, c, 30, (.3, .7)); specks(a, '#9a94a4', 8, (.25, .45), (0, .2)); e()

# --------------------------------------------------------------------- passages
def mound(a, moss=None):
    a.shadow(4, 60, 4, 60, 9)
    rock(a, 2, 4, 50, 40, 32, '#9a8f80', 11, moss=moss)
    rock(a, 34, 8, 26, 24, 20, '#9a8f80', 12)

def timbers(a):
    for x in (13, 39): a.box(x, x + 4, 45, 49, 0, 24, WOOD_D, sw=.8)
    a.box(11, 45, 45, 49, 22, 26, WOOD_D, sw=.8)

@L('collapsed_gallery', "Galerie effondrée (passage fermé) : entrée de galerie bouchée par un éboulis, poutre brisée")
def _(a):
    mound(a)
    ry(a, 45.5, 16, 40, 0, 22, '#1c1512', sw=1)
    timbers(a)
    for k, (x, y, w, h) in enumerate(((16, 46, 12, 11), (27, 47, 11, 9), (21, 45, 10, 17), (33, 49, 8, 6), (14, 54, 7, 4), (30, 55, 6, 3))):
        rock(a, x, y, w, w * .8, h, '#8d8478', k + 20)
    a.pipe([(10, 58, 1), (30, 50, 14)], 1.6, WOOD_D)

@L('open_gallery', "Galerie rouverte (passage ouvert) : entrée étayée dégagée, rails et lanterne", variant_of='collapsed_gallery')
def _(a):
    mound(a)
    ry(a, 45.5, 16, 40, 0, 22, '#1c1512', sw=1)
    timbers(a)
    for x in (21, 33): a.line3((x, 45, .3), (x, 62, .3), '#6f7680', 1.1)
    for k in range(4): a.line3((18, 48 + k * 4, .2), (36, 48 + k * 4, .2), WOOD_D, 1)
    X, Y = a.P((44, 50, 17)); a.circ2(X, Y, 6, '#fff3b0', None, op=.3); a.circ2(X, Y, 2.2, '#ffd98a')
    for k, (x, y) in enumerate(((6, 54), (50, 52))): rock(a, x, y, 7, 6, 4, '#8d8478', k + 30)

def cliff_path(a):
    a.shadow(2, 94, 2, 30, 8)
    rock(a, 0, 0, 34, 14, 26, '#8f8a90', 40, moss='#7fae4a')
    rock(a, 30, 0, 36, 11, 20, '#8f8a90', 41)
    rock(a, 62, 0, 34, 14, 28, '#8f8a90', 42, moss='#7fae4a')

def posts(a, xs):
    for x in xs: a.box(x, x + 2, 27, 29, 8, 19, WOOD_D, sw=.6)

@L('broken_cornice', "Sentier de corniche (passage fermé) : sentier au pied de la falaise, coupé par un vide", fp=(3, 1))
def _(a):
    cliff_path(a)
    rock(a, 0, 14, 34, 16, 8, '#a59c8e', 43); rock(a, 62, 14, 34, 16, 8, '#a59c8e', 44)
    for x, y, h in ((40, 24, 4), (50, 20, 3), (55, 28, 2)): rock(a, x, y, 7, 6, h, '#8d8478', x)
    a.face([(32, 16, 9), (32, 27, 9), (42, 27, 2), (42, 16, 3)], WOOD, 'planks_v', n=nrm((8, 0, 8)), sw=.9)
    posts(a, (6, 26, 68, 88))
    a.pline3([(7, 28, 18), (27, 28, 18), (36, 29, 6)], '#c79a5e', .9)
    a.pline3([(69, 28, 18), (89, 28, 18)], '#c79a5e', .9)

@L('open_cornice', "Sentier de corniche (passage ouvert) : passerelle en planches et garde-corps en corde", fp=(3, 1), variant_of='broken_cornice')
def _(a):
    cliff_path(a)
    rock(a, 0, 14, 34, 16, 8, '#a59c8e', 43); rock(a, 62, 14, 34, 16, 8, '#a59c8e', 44)
    for x in (38, 54): a.box(x, x + 3, 24, 27, 0, 8, WOOD_D, sw=.6)
    a.box(28, 68, 15, 28, 8, 10, WOOD, 'planks_v', 'planks_h')
    posts(a, (6, 26, 47, 68, 88))
    a.pline3([(7, 28, 18), (27, 28, 17), (48, 28, 18), (69, 28, 17), (89, 28, 18)], '#c79a5e', .9)

def water(a, w=64, d=64):
    a.poly3([(0, 0, .2), (w, 0, .2), (w, d, .2), (0, d, .2)], WATER, sw=.6)

def pier(a, x0, x1, y0, y1):
    for x in (x0 + 2, x1 - 5):
        for y in range(y0 + 3, y1 - 2, 14): a.box(x, x + 3, y, y + 3, -4, 5, WOOD_D, sw=.7)
    a.box(x0, x1, y0, y1, 5, 7, WOOD, 'planks_h', 'planks_h')

@L('broken_jetty', "Bras de mer (passage fermé) : ponton cassé et barque à moitié coulée")
def _(a):
    water(a)
    pier(a, 6, 26, 2, 26)
    for x, y, h in ((9, 34, 9), (21, 42, 6), (10, 50, 4)): a.box(x, x + 3, y, y + 3, -4, h, WOOD_D, sw=.7)
    a.face([(7, 26, 6), (25, 26, 6), (25, 37, -1), (7, 37, 1)], WOOD, 'planks_h', n=nrm((0, 8, 12)), sw=.9)
    a.face([(36, 24, 6), (50, 30, 3), (52, 52, 0), (38, 48, 0)], shade(WOOD, -.15), 'planks_v', n=nrm((2, 2, 8)), sw=1)
    a.face([(40, 30, 6.2), (47, 33, 4), (48, 46, 1), (41, 44, 1.5)], '#3b2a20', None, sw=.7)
    for x, y in ((32, 56), (54, 58)):
        X, Y = a.P((x, y, .5), False); a.ell2(X, Y, 6, 2, 'none', '#e8fbff', .8)

@L('jetty_boat', "Bras de mer (passage ouvert) : ponton réparé et barque amarrée avec ses rames", variant_of='broken_jetty')
def _(a):
    water(a)
    pier(a, 6, 26, 2, 58)
    a.box(34, 52, 16, 50, .5, 7, shade(WOOD, -.1), 'planks_h', 'planks_h')
    a.box(37, 49, 19, 47, 7, 7.1, '#5a3a24', None, 'planks_v', sw=.6)
    a.gable(34, 52, 6, 16, .5, 6, shade(WOOD, -.1), axis='y', o=0, pat='planks_h', end=WOOD)
    for y in (26, 38): a.box(36, 50, y, y + 3, 7, 8, WOOD, sw=.6)
    a.pipe([(36, 30, 10), (62, 44, 2)], .8, '#c79a5e'); a.pipe([(36, 28, 9), (22, 46, 8)], .8, '#c79a5e')
    a.pline3([(24, 14, 9), (30, 12, 4), (36, 14, 7)], '#c79a5e', 1)

def lava_river(a):
    a.poly3([(0, 0, .2), (96, 0, .2), (96, 32, .2), (0, 32, .2)], '#d9481f', sw=.8)
    for x, y, rx_, ry_ in ((18, 12, 10, 3.5), (46, 20, 14, 4), (74, 10, 9, 3), (84, 24, 7, 2.5)):
        X, Y = a.P((x, y, .4), False); a.ell2(X, Y, rx_, ry_, LAVA_HOT, None, op=.85)

@L('lava_field', "Champ de lave (passage fermé) : coulée incandescente, croûtes noires et fumerolles", fp=(3, 1))
def _(a):
    lava_river(a)
    for k, (x, y, w, h) in enumerate(((2, 2, 16, 6), (28, 18, 14, 5), (56, 3, 18, 8), (78, 17, 15, 5), (40, 4, 9, 3))):
        rock(a, x, y, w, w * .8, h, BASALT, k + 50)
    for x, y in ((24, 10), (66, 22)):
        for k in range(3):
            X, Y = a.P((x, y, 8 + k * 7)); a.circ2(X + k * 2, Y, 3 + k, '#d9d6d0', None, op=.55 - k * .13)

@L('lava_bridge', "Champ de lave (passage ouvert) : pont en pierre au-dessus de la coulée", fp=(3, 1), variant_of='lava_field')
def _(a):
    lava_river(a)
    for x in (10, 44, 78): a.box(x, x + 8, 9, 25, 0, 8, STONE, 'stone')
    a.box(0, 96, 7, 27, 8, 11, STONE, 'stone', 'stone')
    for y in (7, 25): a.box(0, 96, y, y + 2, 11, 15, shade(STONE, -.12), 'stone', sw=.7)

def gate(a, opened):
    a.shadow(4, 60, 30, 56, 12)
    rock(a, 0, 6, 22, 30, 30, BASALT, 60); rock(a, 44, 6, 20, 30, 34, BASALT, 61)
    a.box(8, 20, 34, 48, 0, 42, STONE, 'stone'); a.box(44, 56, 34, 48, 0, 42, STONE, 'stone')
    if opened:
        ry(a, 36, 20, 44, 0, 36, '#12231f', sw=1)
        X, Y = a.P((32, 36, 14), False); a.ell2(X, Y, 8, 13, BUILDER, None, op=.35)
        for x0, x1 in ((20, 24), (40, 44)): a.box(x0, x1, 36, 54, 0, 34, '#7b8490', 'metal', 'metal')
    else:
        ry(a, 44, 20, 44, 0, 36, '#7b8490', pat='metal')
        a.line3((32, 44.2, 1), (32, 44.2, 35), OUT, 1.2)
        X, Y = a.P((32, 44.5, 20), False); a.circ2(X, Y, 8, '#55606c'); a.circ2(X, Y, 5, 'none', BUILDER, 1.4); a.circ2(X, Y, 1.8, BUILDER, None)
    a.box(6, 58, 32, 50, 42, 49, STONE, 'stone', 'stone')
    a.box(26, 38, 34, 48, 49, 54, shade(STONE, .1), 'stone', 'stone')
    a.line3((29, 48.5, 51.5), (35, 48.5, 51.5), BUILDER, 2)

@L('sealed_gate', "Porte scellée des Bâtisseurs (passage fermé) : porte de métal à sceau turquoise entre deux piliers")
def _(a): gate(a, False)

@L('open_gate', "Porte des Bâtisseurs (passage ouvert) : battants ouverts sur une lueur turquoise", variant_of='sealed_gate')
def _(a): gate(a, True)

@asset('reef', 'nature', margin=4, caption="Récif : rochers sombres affleurant, frangés d'écume", blocks=True)
def _(a):
    X, Y = a.P((16, 16, 0)); a.ell2(X, Y, 24, 10, '#e8fbff', None, op=.45)
    rock(a, 5, 9, 12, 11, 11, '#6d6a66', 1); rock(a, 17, 15, 10, 9, 7, '#6d6a66', 2); rock(a, 16, 4, 7, 7, 4, '#6d6a66', 3)
    for x, y in ((8, 24), (25, 28), (29, 12)):
        X, Y = a.P((x, y, .5), False); a.ell2(X, Y, 4, 1.4, 'none', '#ffffff', .8)

# --------------------------------------------------------------------- silhouettes
@L('volcano_plume', "Panache du volcan : cône sombre à cratère incandescent et haute colonne de fumée", fp=(2, 2))
def _(a):
    base = a._ring((32, 32, 0), 'z', 30, 0)
    top = a._ring((32, 32, 34), 'z', 9, 0)
    a.poly2(hull([a.P(p) for p in base + top]), a.grad(BASALT, 'h', .2), sw=1.1)
    a.poly2([a.P(p) for p in top], LAVA, sw=1)
    a.pline3([(36, 41, 33), (40, 48, 20), (38, 56, 8)], LAVA, 2.4)
    for x, z, r in ((32, 42, 7), (35, 52, 9), (30, 65, 11), (38, 78, 14), (48, 90, 13)):
        X, Y = a.P((x, 64 - x, z)); a.circ2(X, Y, r, a.rgrad('#b9b4ae'), OUT, .9)

@L('builders_observatory', "Observatoire des Bâtisseurs : tour ronde en pierre, coupole de cuivre fendue et longue-vue géante")
def _(a):
    a.shadow(6, 58, 6, 58, 18)
    a.cyl((32, 32, 0), 'z', 22, 8, STONE, bands=(4,))
    a.cyl((32, 32, 8), 'z', 17, 32, shade(STONE, .08), bands=(11, 22))
    ry(a, 49.2, 27, 37, 8, 22, '#3b2a20')
    a.cyl((32, 32, 40), 'z', 19, 4, BRASS)
    X, Y = a.P((32, 32, 44), False)
    a.path2(f"M{X - 24:.1f},{Y:.1f} C{X - 24:.1f},{Y - 34:.1f} {X + 24:.1f},{Y - 34:.1f} {X + 24:.1f},{Y:.1f} Q{X:.1f},{Y + 9:.1f} {X - 24:.1f},{Y:.1f} Z",
            a.rgrad(COPPER), OUT, 1.2, bbox=[(X - 24, Y - 26), (X + 24, Y + 5)])
    a.path2(f"M{X - 3:.1f},{Y - 25:.1f} L{X + 5:.1f},{Y - 25:.1f} L{X + 9:.1f},{Y + 3:.1f} L{X + 1:.1f},{Y + 4:.1f} Z", '#1c1512', OUT, .8)
    a.pipe([(34, 36, 56), (50, 52, 80)], 3, BRASS); a.pipe([(48, 50, 77), (52, 54, 83)], 4, COPPER)
    a.line3((32, 49.5, 30), (32, 49.5, 36), BUILDER, 2)
