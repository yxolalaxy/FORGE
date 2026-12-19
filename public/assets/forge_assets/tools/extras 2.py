"""Images ajoutées après le pack : repères du brouillard et icônes d'interface."""
from engine import *
from icons import I, sh, pth, hl, STEEL, IRON, BRASS, WOOD, WOOD_D
from landmarks import L, post, crate, barrel, fire, THATCH, CANVAS, WATER, STONE

SAND, GRASS = '#e6d09a', '#7eac5c'

def mound(a, cx, cy, r, col, z=0):
    X, Y = a.P((cx, cy, z), False)
    a.ell2(X, Y, r * 1.5, r * .75, col, OUT, 1.2)

@L('islet', "Îlot : petit banc de sable entouré d'eau claire, un palmier et un coffre", fp=(3, 3))
def _(a):
    mound(a, 48, 48, 40, WATER); mound(a, 48, 48, 30, SAND)
    a.pipe([(40, 40, 0), (43, 39, 16), (48, 37, 30)], 2.2, WOOD)
    X, Y = a.P((48, 37, 31))
    for dx, dy in ((-18, 4), (-12, -9), (4, -13), (18, -4), (14, 10)):
        a.path2(f"M{X:.1f},{Y:.1f} Q{X + dx * .6:.1f},{Y + dy - 7:.1f} {X + dx:.1f},{Y + dy:.1f} Q{X + dx * .5:.1f},{Y + dy * .3:.1f} {X:.1f},{Y:.1f} Z",
                '#4f9a48', OUT, 1, bbox=[(X + dx, Y + dy - 7)])
    crate(a, 60, 56, 0, 9)

@L('boat', "Bateau du convoi : voilier en bois, mât et voile crème", fp=(2, 1))
def _(a):
    deck = [(4, 16, 9), (16, 6, 9), (48, 6, 9), (62, 16, 9), (48, 26, 9), (16, 26, 9)]
    keel = [(x * .8 + 6, 16 + (y - 16) * .45, 0) for x, y, _ in deck]
    a.poly2(hull([a.P(p) for p in deck + keel]), a.grad('#8a5a36', 'v', .15), sw=1.2)
    a.poly2([a.P(p) for p in deck], '#b5804a', sw=1)
    crate(a, 44, 12, 9, 7)
    a.pipe([(32, 16, 9), (32, 16, 58)], 1.2, WOOD_D)
    a.poly3([(32, 17, 54), (32, 38, 34), (32, 17, 18)], CANVAS, sw=1.1)
    a.poly3([(33, 16, 56), (52, 16, 22), (33, 16, 22)], '#f6f0dc', sw=1.1)
    a.poly3([(32, 16, 58), (32, 26, 55), (32, 16, 52)], '#c4453a', sw=.8)

@L('launch_pad', "Pas de tir : socle en béton, tour métallique à bras et fusée à coiffe et ailerons", fp=(4, 4))
def _(a):
    a.shadow(8, 120, 8, 120, 12)
    a.box(4, 124, 4, 124, 0, 8, STONE, 'stone')
    a.box(30, 44, 56, 70, 8, 190, IRON, 'metal')
    for z in (60, 130): a.box(44, 68, 60, 66, z, z + 5, IRON)
    a.cyl((80, 64, 20), 'z', 15, 130, '#e8e4da', bands=(30, 100))
    a.cone((80, 64, 150), 15, 34, '#c4453a')
    for x, y in ((62, 64), (80, 82), (98, 64)):
        a.poly3([(x, y, 8), (80 + (x - 80) * .7, 64 + (y - 64) * .7, 52), (80 + (x - 80) * .7, 64 + (y - 64) * .7, 24)], '#c4453a', sw=1)

@L('ruin', "Ruine : pans de murs en pierre effondrés, colonne brisée et gravats")
def _(a):
    a.shadow(8, 56, 8, 56, 8)
    a.box(8, 56, 8, 14, 0, 26, STONE, 'stone'); a.box(8, 14, 14, 40, 0, 16, STONE, 'stone')
    a.box(8, 20, 8, 14, 26, 36, STONE, 'stone')
    a.cyl((40, 36, 0), 'z', 5, 20, '#d6cdbb', bands=(2,))
    for x, y, s in ((22, 46, 7), (46, 50, 5), (50, 28, 6), (30, 52, 4)):
        a.box(x, x + s, y, y + s, 0, s * .6, STONE, 'stone')

@L('empty_camp', "Campement vide : piquets de tente nus, feu éteint et caisse")
def _(a):
    a.shadow(12, 52, 12, 52, 5, .12)
    for x, y in ((12, 16), (44, 16), (12, 40), (44, 40)): post(a, x, y, 14)
    a.pipe([(13, 29, 18), (45, 29, 18)], .8, WOOD_D)
    for k in range(6):
        t = k * math.pi / 3; a.cyl((34 + 5 * math.cos(t), 52 + 5 * math.sin(t), 0), 'z', 1.6, 1.6, '#9a958c', sw=.6)
    X, Y = a.P((34, 52, 0)); a.ell2(X, Y, 4, 2, '#4a4038', None)
    crate(a, 50, 44, 0, 7)

# --------------------------------------------------------------------- interface
def line(a, pts, col, w=5):
    a.pline2(pts, OUT, w + 2.4); a.pline2(pts, col, w)

@I('unknown', "Inconnu : point d'interrogation crème")
def _(a):
    d = "M17,18 Q17,6 29,6 Q42,6 42,18 Q42,26 34,30 Q29,33 29,40"
    a.path2(d, 'none', OUT, 11, bbox=[(14, 4), (44, 42)]); a.path2(d, 'none', '#f0e2c0', 7)
    a.circ2(29, 51, 4.6, '#f0e2c0', OUT, 1.8)

@I('river', "Eau : grosse goutte bleue")
def _(a):
    pth(a, "M28,4 Q48,28 48,38 Q48,54 28,54 Q8,54 8,38 Q8,28 28,4 Z", WATER, [(8, 4), (48, 54)], amt=.22)
    hl(a, [(17, 34), (18, 43), (24, 48)], '#ffffff', 2.4, .6)

@I('coin', "Pièce d'or : disque doré frappé d'un losange")
def _(a):
    a.circ2(28, 28, 23, a.rgrad('#f2c14e'), OUT, 2)
    a.circ2(28, 28, 17, 'none', shade('#f2c14e', -.3), 1.6)
    sh(a, [(28, 17), (37, 28), (28, 39), (19, 28)], '#ffd96b', 1.6)

@I('energy', "Énergie : éclair jaune")
def _(a):
    sh(a, [(32, 2), (12, 32), (25, 32), (20, 54), (44, 22), (30, 22), (40, 2)], '#ffd54a', 2)

@I('lock', "Verrou : cadenas fermé en laiton")
def _(a):
    d = "M17,28 L17,18 Q17,5 28,5 Q39,5 39,18 L39,28"
    a.path2(d, 'none', OUT, 8.5, bbox=[(12, 3), (44, 28)]); a.path2(d, 'none', STEEL, 5)
    sh(a, [(9, 25), (47, 25), (47, 52), (9, 52)], BRASS, 2)
    a.circ2(28, 36, 4, OUT, None); line(a, [(28, 38), (28, 44)], '#3b2216', 2)

@I('check', "Coche verte")
def _(a): line(a, [(10, 30), (23, 43), (47, 13)], '#5cb85c', 8)

@I('book', "Livre ouvert à couverture rouge")
def _(a):
    sh(a, [(4, 14), (28, 18), (52, 14), (52, 46), (28, 52), (4, 46)], '#b4463a', 2)
    for x0 in (7, 49):
        sh(a, [(x0, 10), (28, 16), (28, 46), (x0, 40)], '#f6f0dc', 1.6)
    for y in (22, 28, 34):
        a.pline2([(11, y - 3), (24, y)], '#8a7a62', 1.4); a.pline2([(32, y), (45, y - 3)], '#8a7a62', 1.4)

@I('stats', "Statistiques : trois barres de couleur")
def _(a):
    for x, y, c in ((7, 32, '#4f86c6'), (22, 18, '#5cb85c'), (37, 6, '#e8883a')):
        sh(a, [(x, y), (x + 12, y), (x + 12, 50), (x, 50)], c, 2)

@I('newspaper', "Journal : feuille imprimée avec titre et colonnes")
def _(a):
    sh(a, [(7, 8), (49, 8), (49, 50), (7, 50)], '#efe3c4', 2)
    sh(a, [(12, 13), (44, 13), (44, 20), (12, 20)], '#6d727a', 1)
    sh(a, [(12, 25), (26, 25), (26, 38), (12, 38)], '#8fb7c9', 1)
    for y in (27, 32, 37): a.pline2([(30, y), (44, y)], '#8a7a62', 1.8)
    for y in (43, 46): a.pline2([(12, y), (44, y)], '#8a7a62', 1.4)

@I('orders', "Commandes : écritoire avec feuille et pince en métal")
def _(a):
    sh(a, [(9, 8), (47, 8), (47, 53), (9, 53)], WOOD, 2)
    sh(a, [(13, 13), (43, 13), (43, 49), (13, 49)], '#f6f0dc', 1.4)
    sh(a, [(20, 3), (36, 3), (36, 14), (20, 14)], STEEL, 1.6)
    for y in (23, 32, 41):
        a.circ2(19, y, 2, '#5cb85c', OUT, .9); a.pline2([(25, y), (38, y)], '#8a7a62', 2)

@I('flame', "Flamme orange à cœur jaune")
def _(a):
    pth(a, "M30,3 Q48,24 46,38 Q44,53 28,53 Q11,53 10,38 Q10,27 19,18 Q19,28 25,30 Q22,16 30,3 Z", '#f0752c', [(10, 3), (48, 53)], amt=.2)
    pth(a, "M28,28 Q38,38 36,44 Q34,50 28,50 Q21,50 20,44 Q19,38 28,28 Z", '#ffd54a', [(20, 28), (36, 50)], sw=1)

@I('hammer', "Marteau à manche en bois")
def _(a):
    line(a, [(14, 50), (34, 24)], WOOD, 6)
    sh(a, [(22, 10), (32, 3), (52, 24), (43, 32)], '#8a9099', 2)

@I('tag', "Étiquette de prix en carton")
def _(a):
    sh(a, [(6, 8), (28, 8), (50, 30), (30, 50), (6, 28)], '#d9a860', 2)
    a.circ2(15, 17, 3.6, '#f6f0dc', OUT, 1.4)

@I('warning', "Avertissement : triangle jaune et point d'exclamation")
def _(a):
    sh(a, [(28, 4), (53, 50), (3, 50)], '#ffc83d', 2.2)
    line(a, [(28, 20), (28, 34)], '#3b2216', 3); a.circ2(28, 42, 3.4, OUT, None)
