from engine import *

WOOD, WOOD_D, STONE, BRICK = '#b5804a', '#8a5a34', '#c2b8a3', '#c9643b'
METAL, IRON, BRASS, COPPER = '#6f8aa0', '#5d6168', '#dba43c', '#d9823b'
ROOF, PLASTER, GLASS, YEL = '#b8503a', '#eadbb8', '#8fd0e6', '#f0b429'
GLOW = '#ffb347'

def ry(a, Y, x0, x1, z0, z1, col, sw=.9, pat=None):  # rectangle sur une face orientée +y
    a.face([(x0, Y, z0), (x1, Y, z0), (x1, Y, z1), (x0, Y, z1)], col, pat, n=(0, 1, 0), sw=sw, hl=False, lit=False)
def rx(a, X, y0, y1, z0, z1, col, sw=.9, pat=None):  # rectangle sur une face orientée +x
    a.face([(X, y0, z0), (X, y1, z0), (X, y1, z1), (X, y0, z1)], col, pat, n=(1, 0, 0), sw=sw, hl=False, lit=False)
def win_y(a, Y, x0, x1, z0, z1, glow=False):
    ry(a, Y + .01, x0 - .8, x1 + .8, z0 - .8, z1 + .8, '#7a5236')
    ry(a, Y + .02, x0, x1, z0, z1, '#ffd98a' if glow else GLASS, pat=None if glow else 'glass')
def win_x(a, X, y0, y1, z0, z1, glow=False):
    rx(a, X + .01, y0 - .8, y1 + .8, z0 - .8, z1 + .8, '#7a5236')
    rx(a, X + .02, y0, y1, z0, z1, '#ffd98a' if glow else GLASS, pat=None if glow else 'glass')
def smoke(a, x, y, z, n=3, col='#d9d6d0'):
    for k in range(n):
        X, Y = a.P((x + k * 1.5, y - k * 1.0, z + k * 6))
        a.circ2(X + k * 2, Y, 3 + k * 1.3, a.rgrad(col), OUT, .6, op=.9 - k * .2)
def legs(a, x0, x1, y0, y1, z, t, col):
    for x, y in ((x0, y0), (x1 - t, y0), (x1 - t, y1 - t), (x0, y1 - t)):
        a.box(x, x + t, y, y + t, 0, z, col, sw=.8)
def plank_pile(a, x, y, n=3, col='#d9a868'):
    for k in range(n):
        a.box(x, x + 12, y + k * .3, y + 3.5 + k * .3, k * 1.6, k * 1.6 + 1.6, col, sw=.7)
def stripes(a, Y, x0, x1, z0, z1):
    ry(a, Y, x0, x1, z0, z1, YEL)
    k = x0
    while k < x1 - 1:
        a.poly3([(k, Y + .02, z0), (min(k + 2, x1), Y + .02, z0), (min(k + 4, x1), Y + .02, z1), (min(k + 2, x1), Y + .02, z1)], '#2d2a28', stroke=None)
        k += 4
def M(aid, caption, fp=(1, 1), **kw):
    return asset(aid, 'machines', fp=fp, margin=10, caption=caption, **kw)

# --------------------------------------------------------------------------- artisanat
@M('sawmill', "Scierie à bois : plateforme en planches, grande lame circulaire verticale, tronc en cours de coupe, pile de planches à l'avant", (2, 1))
def _(a):
    a.shadow(2, 62, 2, 30, 10)
    a.box(3, 61, 4, 28, 0, 7, WOOD, 'planks_h', 'planks_v')
    a.cyl((8, 16, 7.5), 'x', 4.5, 22, '#9c6a3c', capcol='#e2bd86')
    a.box(28, 34, 6, 26, 7, 9, IRON, sw=.8)
    a.wheel((31, 16, 16), 'x', 9, 1.2, '#c7ccd2', spokes=0)
    X, Y = a.P((32.2, 16, 16), False); a.circ2(X, Y, 1.6, BRASS, OUT, .6)
    a.box(36, 44, 8, 14, 7, 15, METAL, 'metal')
    plank_pile(a, 44, 18, 3)

@M('workbench', "Établi en bois sur quatre pieds, étau en fer sur le coin, marteau et scie posés dessus", (1, 1))
def _(a):
    a.shadow(5, 27, 7, 26, 8)
    legs(a, 5, 27, 8, 25, 10, 2.5, WOOD_D)
    a.box(5, 27, 6, 26, 7, 8, WOOD_D, sw=.7)
    a.box(3, 29, 5, 27, 10, 13, WOOD, 'planks_h', 'planks_v')
    a.box(22, 28, 7, 12, 13, 17, IRON, sw=.8)
    a.box(8, 18, 18, 20, 13, 14, '#c7ccd2', sw=.6)
    a.box(16, 20, 18, 21, 13, 14.5, WOOD_D, sw=.6)
    a.box(8, 14, 9, 11.5, 13, 15, '#7c8189', sw=.6)
    a.pipe([(11, 10, 14), (11, 18, 14)], .6, WOOD_D)

@M('market_stall', "Comptoir de vente : étal en bois avec auvent rayé rouge et crème sur quatre poteaux, caisses de marchandises et pièces d'or", (2, 1))
def _(a):
    a.shadow(2, 62, 2, 30, 10)
    for x, y in ((4, 5), (58, 5)):
        a.box(x, x + 2, y, y + 2, 0, 26, WOOD_D, sw=.7)
    a.box(6, 58, 6, 18, 0, 12, WOOD, 'planks_v', 'planks_h')
    a.box(10, 18, 8, 15, 12, 17, '#c79a5e', 'planks_h')
    a.box(22, 28, 9, 14, 12, 15, '#d9a868', 'planks_h')
    for x in (34, 37, 40):
        X, Y = a.P((x, 12, 12.6), False); a.ell2(X, Y, 1.9, 1, '#f2c94c', OUT, .5)
    for x, y in ((4, 26), (58, 26)):
        a.box(x, x + 2, y, y + 2, 0, 26, WOOD_D, sw=.7)
    # auvent rayé
    for k in range(8):
        x0, x1 = 2 + k * 7.5, 2 + (k + 1) * 7.5
        a.face([(x0, 30, 22), (x1, 30, 22), (x1, 2, 28), (x0, 2, 28)], '#d94a3c' if k % 2 == 0 else '#f3e8d0', n=nrm((0, 6, 28)), sw=.8, hl=False)
    for k in range(8):
        x0, x1 = 2 + k * 7.5, 2 + (k + 1) * 7.5
        X0, Y0 = a.P((x0, 30, 22)); X1, Y1 = a.P((x1, 30, 22))
        a.path2(f"M{X0:.1f},{Y0:.1f} Q{(X0 + X1) / 2:.1f},{(Y0 + Y1) / 2 + 3:.1f} {X1:.1f},{Y1:.1f} Z", '#d94a3c' if k % 2 == 0 else '#f3e8d0', OUT, .8)
    plank_pile(a, 46, 22, 0)
    a.box(44, 52, 22, 29, 0, 6, '#c79a5e', 'planks_h')

@M('steam_engine', "Machine à vapeur : socle en acier bleu-gris riveté, chaudière cylindrique horizontale, grand volant d'inertie à rayons, tuyaux en laiton", (2, 1))
def _(a):
    a.shadow(2, 62, 3, 29, 10)
    a.box(3, 61, 4, 28, 0, 7, METAL, 'metal')
    a.wheel((12, 4, 20), 'y', 12, 3.5, '#9aa3ad')
    a.box(9, 15, 8, 20, 7, 20, IRON, sw=.8)
    a.cyl((26, 16, 17), 'x', 9, 30, METAL, bands=(3, 15, 27))
    a.pipe([(30, 10, 25), (30, 10, 29), (48, 10, 29), (48, 10, 25)], 1.3, BRASS)
    a.pipe([(36, 22, 10), (36, 24, 18), (52, 24, 18), (52, 22, 10)], 1.3, BRASS)
    a.pipe([(16, 16, 18), (27, 16, 18)], 1, '#c7ccd2')
    win_y(a, 28, 46, 54, 2, 5, glow=True)
    rx(a, 61, 8, 16, 1.5, 5.5, '#4a4f56')

@M('electric_extractor', "Extracteur électrique : tour de forage métallique sur socle riveté, foret conique, moteur avec bobine de cuivre et voyant bleu, bandes jaunes et noires", (1, 1))
def _(a):
    a.shadow(3, 29, 3, 29, 9)
    a.box(3, 29, 3, 29, 0, 6, METAL, 'metal')
    stripes(a, 29.02, 4, 28, 1, 3.5)
    for x, y in ((7, 7), (23, 7), (23, 23), (7, 23)):
        a.box(x - 1, x + 1, y - 1, y + 1, 6, 34, '#8b98a6', sw=.6)
    a.box(5, 25, 5, 25, 32, 36, METAL, 'metal')
    a.cyl((16, 16, 14), 'z', 3, 18, '#9aa3ad', bands=(4, 9, 14))
    a.cyl((16, 16, 36), 'z', 5.5, 8, COPPER, bands=(2, 4, 6))
    X, Y = a.P((22, 25, 34)); a.circ2(X, Y, 1.4, '#5fd3ff', OUT, .6)

@M('electric_sawmill', "Scierie électrique : socle métallique riveté, lame circulaire chromée, moteur électrique cuivré, carter jaune, planches en sortie", (2, 1))
def _(a):
    a.shadow(2, 62, 2, 30, 10)
    a.box(3, 61, 4, 28, 0, 8, METAL, 'metal')
    stripes(a, 28.02, 5, 59, 1.5, 4)
    a.cyl((8, 16, 8.5), 'x', 4.5, 18, '#9c6a3c', capcol='#e2bd86')
    a.wheel((28, 16, 16), 'x', 8.5, 1, '#dfe4ea', spokes=0)
    a.box(31, 42, 6, 15, 8, 20, YEL, sw=.9)
    a.cyl((36, 22, 8), 'z', 4.5, 9, COPPER, bands=(3, 6))
    plank_pile(a, 46, 16, 3)

@M('water_wheel', "Roue à eau : grande roue à aubes en bois à côté d'une maisonnette en pierre, canal d'eau bleue en dessous", (1, 2))
def _(a):
    a.shadow(2, 30, 2, 62, 10)
    a.poly3([(16, 2, .2), (30, 2, .2), (30, 62, .2), (16, 62, .2)], '#4fb3c4', sw=.8)
    a.box(2, 15, 8, 40, 0, 16, STONE, 'stone')
    a.gable(2, 15, 8, 40, 16, 9, ROOF, axis='y', end=STONE, endpat='stone')
    a.cyl((15, 24, 16), 'x', 2, 5, IRON)
    r = 15; c = (19, 24, 16)
    a.wheel(c, 'x', r, 6, WOOD, spokes=8)
    for k in range(12):
        t = 2 * math.pi * k / 12
        p0 = (25.2, c[1] + r * math.cos(t), c[2] + r * math.sin(t))
        p1 = (25.2, c[1] + (r + 3) * math.cos(t), c[2] + (r + 3) * math.sin(t))
        a.line3(p0, p1, OUT, 2.4); a.line3(p0, p1, WOOD_D, 1.4)
    a.box(16, 30, 44, 60, 0, 1.5, STONE, sw=.7)

@M('wind_turbine', "Éolienne : mât blanc fin, nacelle et trois pales blanches tournées vers le sud-est, petit socle en béton", (1, 1))
def _(a):
    a.shadow(8, 24, 8, 24, 14, .15)
    a.box(8, 24, 8, 24, 0, 3, '#b9b4aa', sw=.8)
    a.cone((16, 16, 3), 2.6, 60, '#f1f1ee', sw=.9)
    a.box(13, 22, 14, 18, 54, 58, '#f1f1ee', sw=.8)
    hub = (22.5, 16, 56)
    for k in range(3):
        t = math.pi / 2 + 2 * math.pi * k / 3
        d = (0, math.cos(t), math.sin(t)); q = (0, -math.sin(t), math.cos(t))
        pts = [add(hub, add(mul(d, 2), mul(q, 1.4))), add(hub, add(mul(d, 22), mul(q, .4))), add(hub, add(mul(d, 22), mul(q, -.2))), add(hub, add(mul(d, 2), mul(q, -1.6)))]
        a.poly3(pts, '#f7f7f4', sw=.8)
    X, Y = a.P(hub); a.circ2(X, Y, 1.8, '#e2e2de', OUT, .7)

@M('solar_panel', "Panneau solaire : grand panneau bleu quadrillé incliné vers le sud sur un châssis métallique bas", (1, 1))
def _(a):
    a.shadow(3, 29, 3, 29, 6)
    for x in (6, 24):
        a.box(x, x + 2, 6, 8, 0, 14, '#9aa3ad', sw=.6); a.box(x, x + 2, 24, 26, 0, 6, '#9aa3ad', sw=.6)
    pts = [(3, 29, 5), (29, 29, 5), (29, 3, 17), (3, 3, 17)]
    a.face(pts, '#2f5d9a', n=nrm((0, 12, 26)), sw=1)
    for k in range(1, 4):
        t = k / 4
        a.line3((3 + 26 * t, 29, 5), (3 + 26 * t, 3, 17), '#9fc4f0', .5)
        a.line3((3, 29 - 26 * t, 5 + 12 * t), (29, 29 - 26 * t, 5 + 12 * t), '#9fc4f0', .5)
    a.line3((6, 27, 6.5), (12, 14, 12.5), '#ffffff', .9, .5)

@M('coal_power_plant', "Centrale à charbon : bâtiment en briques avec haute cheminée cerclée de fer qui fume, tas de charbon noir à l'avant, fenêtres éclairées", (2, 2))
def _(a):
    a.shadow(3, 61, 3, 61, 14)
    a.box(4, 46, 4, 46, 0, 26, BRICK, 'brick')
    a.box(3, 47, 3, 47, 26, 29, '#7d7a78', sw=.9)
    a.cyl((52, 14, 0), 'z', 6, 58, BRICK, bands=(14, 30, 46, 55))
    smoke(a, 52, 14, 64, 3, '#9a9894')
    for x in (10, 22, 34): win_y(a, 46, x, x + 6, 10, 18, glow=True)
    for y in (12, 26): win_x(a, 46, y, y + 6, 10, 18, glow=True)
    ry(a, 46.02, 40, 45, 0, 10, '#4a3426')
    for k, (x, y, r) in enumerate(((50, 52, 5), (56, 46, 4), (55, 56, 4), (52, 50, 3))):
        a.blob((x, y, r * .6), r, '#3a3a3e')

@M('stonecutter', "Atelier de taille : auvent en bois à toit de tuiles sur quatre poteaux à l'arrière, blocs de pierre bruts et taillés, burin et maillet", (2, 2))
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    for x, y in ((6, 6), (54, 6), (6, 26), (54, 26)):
        a.box(x, x + 3, y, y + 3, 0, 22, WOOD_D, sw=.7)
    a.gable(4, 60, 4, 30, 22, 9, ROOF, axis='x', o=2)
    a.box(10, 24, 12, 24, 0, 9, STONE, 'stone')
    a.box(30, 44, 10, 20, 0, 7, STONE, 'stone')
    a.box(14, 24, 30, 40, 0, 6, '#e4dccb', None, None)
    a.box(30, 38, 30, 38, 0, 8, '#e4dccb', None, None)
    a.box(28, 40, 42, 50, 0, 3, WOOD, 'planks_h')

@M('crusher', "Broyeur : trémie en bois en entonnoir au-dessus d'un bâti métallique, deux engrenages sur le côté, gravier qui sort en bas", (1, 1))
def _(a):
    a.shadow(4, 28, 4, 28, 9)
    a.box(5, 27, 5, 27, 0, 14, METAL, 'metal')
    a.wheel((27, 10, 9), 'x', 4.5, 1.2, BRASS, spokes=0)
    a.wheel((27, 18, 6), 'x', 3, 1.2, BRASS, spokes=0)
    a.solid([[(9, 9, 14), (23, 9, 14), (23, 23, 14), (9, 23, 14)], [(3, 3, 26), (29, 3, 26), (29, 29, 26), (3, 29, 26)],
             [(9, 9, 14), (23, 9, 14), (29, 3, 26), (3, 3, 26)], [(23, 9, 14), (23, 23, 14), (29, 29, 26), (29, 3, 26)],
             [(23, 23, 14), (9, 23, 14), (3, 29, 26), (29, 29, 26)], [(9, 23, 14), (9, 9, 14), (3, 3, 26), (3, 29, 26)]], WOOD, 'planks_v', None)
    a.poly3([(5, 5, 25.9), (27, 5, 25.9), (27, 27, 25.9), (5, 27, 25.9)], '#3b2a20', sw=.7)
    for x in (10, 13, 16):
        X, Y = a.P((x, 29, 1)); a.circ2(X, Y, 1.1, '#a9a49a', OUT, .4)

@M('potters_wheel', "Tour de potier : socle en bois bas, plateau rond qui tourne avec un vase d'argile en cours de façonnage, tabouret", (1, 1))
def _(a):
    a.shadow(5, 27, 5, 27, 7)
    a.box(6, 12, 20, 26, 0, 7, WOOD_D, 'planks_v', sw=.8)
    a.box(9, 25, 7, 23, 0, 9, WOOD, 'planks_v')
    a.cyl((17, 15, 9), 'z', 7, 2, '#8d6e58')
    a.cyl((17, 15, 11), 'z', 3.2, 3, '#c06a45')
    a.cyl((17, 15, 14), 'z', 2.2, 2.5, '#c06a45')
    a.cyl((17, 15, 16.5), 'z', 3, 1.5, '#c06a45', hollow=.7)
    a.box(22, 28, 22, 28, 0, 3, '#c06a45', sw=.7)

@M('mixer', "Malaxeur : tambour cylindrique horizontal en métal sur deux supports, manivelle sur le côté, bac de mortier à l'avant", (1, 1))
def _(a):
    a.shadow(3, 29, 3, 29, 8)
    for x in (5, 23):
        a.box(x, x + 3, 9, 23, 0, 12, WOOD_D, sw=.8)
    a.cyl((6, 16, 14), 'x', 7, 19, '#8b98a6', bands=(3, 9.5, 16))
    a.pipe([(26, 16, 14), (28, 16, 14), (28, 16, 20), (28, 20, 20)], .9, IRON)
    a.box(6, 20, 24, 30, 0, 4, WOOD, 'planks_h', None)
    a.poly3([(7, 25, 3.9), (19, 25, 3.9), (19, 29, 3.9), (7, 29, 3.9)], '#cfc6b4', sw=.6)

@M('vat', "Cuve : grand tonneau en bois cerclé de fer, rempli d'un liquide verdâtre, petit robinet à l'avant", (1, 1))
def _(a):
    a.shadow(4, 28, 4, 28, 8)
    a.cyl((16, 16, 0), 'z', 11, 20, WOOD, bands=(3, 10, 17), hollow=.88)
    X, Y = a.P((16, 16, 19.4)); a.ell2(X, Y, 13.4, 6.7, '#7fae6a', None)
    a.pipe([(22, 26, 5), (24, 28, 5), (24, 28, 3)], .8, BRASS)

# --------------------------------------------------------------------------- fer
@M('blast_furnace', "Haut fourneau : haute tour de pierre légèrement conique cerclée de fer, gueulard rougeoyant en bas, passerelle en bois au sommet, tuyau d'air chaud", (2, 2))
def _(a):
    a.shadow(4, 60, 4, 60, 16)
    a.solid(box_faces(10, 54, 10, 54, 0, 0.1) [:0] + [[(10, 10, 0), (54, 10, 0), (54, 54, 0), (10, 54, 0)], [(16, 16, 54), (48, 16, 54), (48, 48, 54), (16, 48, 54)],
             [(10, 10, 0), (54, 10, 0), (48, 16, 54), (16, 16, 54)], [(54, 10, 0), (54, 54, 0), (48, 48, 54), (48, 16, 54)],
             [(54, 54, 0), (10, 54, 0), (16, 48, 54), (48, 48, 54)], [(10, 54, 0), (10, 10, 0), (16, 16, 54), (16, 48, 54)]], STONE, 'stone', None)
    for z in (14, 30, 46):
        k = z / 54 * 6
        a.pline3([(10 + k, 54 - k, z), (54 - k, 54 - k, z), (54 - k, 10 + k, z)], IRON, 2.2)
    a.poly3([(16, 16, 54), (48, 16, 54), (48, 48, 54), (16, 48, 54)], '#3b2a20', sw=1)
    X, Y = a.P((32, 32, 54)); a.ell2(X, Y, 10, 5, GLOW, None, op=.8)
    ry(a, 54.02, 25, 37, 0, 10, '#3b1d12'); ry(a, 54.03, 27, 35, 0, 7, GLOW)
    a.box(12, 52, 12, 52, 56, 58, WOOD, 'planks_v', None, sw=.8)
    a.pipe([(54, 30, 12), (60, 30, 12), (60, 30, 62), (40, 30, 62)], 1.8, '#7c8189')
    smoke(a, 34, 30, 62, 2, '#bdb8b0')

@M('workshop', "Atelier : bâtiment à colombages crème et bois, toit de tuiles rouges, grande porte double, enseigne en forme d'engrenage", (2, 2))
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(6, 58, 8, 56, 0, 24, PLASTER, 'planks_v', None, ps=2.4)
    for x in (6.2, 32, 57.8):
        a.line3((x, 56, 0), (x, 56, 24), WOOD_D, 1.6)
    a.line3((6, 56, 12), (58, 56, 12), WOOD_D, 1.6)
    ry(a, 56.02, 18, 30, 0, 13, '#7a4a2a', pat='planks_v')
    win_y(a, 56, 38, 46, 14, 20); win_x(a, 58, 16, 24, 14, 20); win_x(a, 58, 38, 46, 14, 20)
    a.gable(6, 58, 8, 56, 24, 16, ROOF, axis='x', end=PLASTER)
    X, Y = a.P((58.5, 32, 6))
    a.circ2(X + 2, Y, 4.2, BRASS, OUT, .8); a.circ2(X + 2, Y, 1.4, '#7a5236', OUT, .5)

@M('forge', "Forge en plein air : foyer en pierre avec braises rougeoyantes et cheminée en pierre, soufflet en cuir, enclume en fer sur un billot, tonneau d'eau", (2, 2))
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(6, 34, 6, 30, 0, 12, STONE, 'stone')
    a.box(8, 20, 8, 20, 12, 46, STONE, 'stone')
    a.poly3([(21, 10, 12.01), (32, 10, 12.01), (32, 28, 12.01), (21, 28, 12.01)], '#3b1d12', sw=.8)
    for _ in range(10):
        X, Y = a.P((a.rng.uniform(23, 31), a.rng.uniform(12, 27), 12.2), False)
        a.circ2(X, Y, a.rng.uniform(.8, 1.6), a.rng.choice([GLOW, '#ff7a2f', '#ffd36b']), None)
    ry(a, 20.02, 10, 18, 12, 18, '#3b1d12')
    a.poly3([(36, 10, 2), (48, 10, 4), (48, 22, 4), (36, 22, 2)], '#6b4a34', sw=.8)
    a.box(36, 40, 12, 20, 0, 3, WOOD_D, sw=.7)
    a.pipe([(36, 16, 3), (33, 16, 6)], .8, IRON)
    a.cyl((40, 44, 0), 'z', 6, 9, '#8a5a34', capcol='#d9b27a')
    a.box(34, 46, 41, 47, 9, 12, IRON, sw=.9)
    a.box(36, 44, 42, 46, 12, 13.5, IRON, sw=.8)
    a.box(32, 48, 40, 48, 13.5, 17, IRON, sw=.9)
    a.solid([[(48, 40, 13.5), (48, 48, 13.5), (55, 44, 15.5)], [(48, 40, 17), (48, 48, 17), (55, 44, 16)],
             [(48, 40, 13.5), (48, 48, 13.5), (48, 48, 17), (48, 40, 17)], [(48, 48, 13.5), (55, 44, 15.5), (55, 44, 16), (48, 48, 17)],
             [(48, 40, 13.5), (55, 44, 15.5), (55, 44, 16), (48, 40, 17)]], IRON)
    a.box(38, 40, 43, 45, 17, 18, '#c7ccd2', sw=.5)
    a.cyl((14, 46, 0), 'z', 6, 12, WOOD, bands=(3, 9), hollow=.85)
    X, Y = a.P((14, 46, 11.6)); a.ell2(X, Y, 7.2, 3.6, '#4fb3c4', None)

@M('geothermal_plant', "Centrale géothermique : bâtiment en tôle avec tour de refroidissement évasée blanche, gros tuyaux plongeant dans le sol, panaches de vapeur blanche", (2, 2))
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.cyl((18, 18, 0), 'z', 13, 30, '#e8e6e0', bands=(10, 22), hollow=.85)
    smoke(a, 18, 18, 34, 3, '#ffffff')
    a.box(30, 60, 26, 58, 0, 18, METAL, 'metal')
    a.box(29, 61, 25, 59, 18, 20, '#59606a', sw=.9)
    a.pipe([(10, 40, -2), (10, 40, 8), (30, 40, 8)], 2, COPPER)
    a.pipe([(20, 50, -2), (20, 50, 5), (30, 50, 5)], 2, COPPER)
    for x in (36, 46): win_y(a, 58, x, x + 6, 8, 13)
    a.cyl((52, 34, 20), 'z', 2, 5, '#9aa3ad'); smoke(a, 52, 34, 28, 2, '#ffffff')

@M('bloomery', "Bas fourneau : petit four en argile en forme de cône tronqué, ouverture rougeoyante à la base, soufflet en cuir posé à côté", (1, 1))
def _(a):
    a.shadow(4, 28, 4, 28, 8)
    b = a._ring((15, 15, 0), 'z', 10, 0); t = a._ring((15, 15, 0), 'z', 5.5, 26)
    a.poly2(hull([a.P(p) for p in b + t]), a.grad('#b8794e', 'h', .18), sw=1.1)
    a.poly2([a.P(p) for p in t], '#3b1d12', sw=1)
    X, Y = a.P((15, 15, 26)); a.ell2(X, Y, 5, 2.4, GLOW, None, op=.9)
    X, Y = a.P((15, 25, 3)); a.path2(f"M{X - 3:.1f},{Y + 2:.1f} L{X - 3:.1f},{Y - 3:.1f} Q{X:.1f},{Y - 7:.1f} {X + 3:.1f},{Y - 3:.1f} L{X + 3:.1f},{Y + 2:.1f} Z", GLOW, OUT, .9)
    a.poly3([(22, 26, 0), (29, 26, 0), (29, 30, 3), (22, 30, 3)], '#6b4a34', sw=.8)
    smoke(a, 15, 15, 30, 2, '#c9c5bd')

@M('wire_mill', "Tréfilerie : machine en acier sur socle, filière centrale, trois bobines de fil (cuivre et fer) sur axes, moteur et volant", (2, 2))
def _(a):
    a.shadow(4, 60, 4, 60, 10)
    a.box(4, 60, 8, 56, 0, 6, METAL, 'metal')
    a.wheel((10, 10, 18), 'y', 9, 3, '#9aa3ad')
    a.box(8, 18, 14, 30, 6, 16, IRON, sw=.9)
    for i, (x, col) in enumerate(((26, COPPER), (40, '#b8bec6'), (52, COPPER))):
        a.box(x - 1, x + 1, 24, 26, 6, 16, IRON, sw=.6)
        a.cyl((x, 30, 16), 'y', 5.5, 10, col, bands=(2, 4, 6, 8))
        a.cyl((x, 39.9, 16), 'y', 1.6, .3, IRON)
    a.box(20, 26, 44, 52, 6, 14, '#7c8189', 'metal')
    for x in (26, 40, 52):
        a.line3((23, 48, 12), (x, 38, 16 - 5), COPPER, .8)

@M('crucible', "Creuset : petit four en briques carré avec un creuset en terre réfractaire plein de métal en fusion orange sur le dessus, pinces posées contre", (1, 1))
def _(a):
    a.shadow(4, 28, 4, 28, 8)
    a.box(5, 27, 5, 27, 0, 12, BRICK, 'brick')
    ry(a, 27.02, 11, 21, 2, 8, '#3b1d12'); ry(a, 27.03, 13, 19, 2, 6, GLOW)
    a.cyl((16, 16, 12), 'z', 6, 8, '#d8ccb4', bands=(3,), hollow=.8)
    X, Y = a.P((16, 16, 19.8)); a.ell2(X, Y, 6.6, 3.3, '#ff9a2f', None); a.ell2(X - 1.5, Y - .6, 2.5, 1, '#ffe08a', None)
    a.pipe([(28, 22, 0), (28, 20, 14)], .5, IRON); a.pipe([(28, 25, 0), (28, 21, 14)], .5, IRON)

# --------------------------------------------------------------------------- existants refaits
@M('extractor', "Extracteur : chevalement en bois en forme de A au-dessus d'un trou, treuil à manivelle, seau suspendu à une corde, tas de cailloux", (1, 1))
def _(a):
    a.shadow(3, 29, 3, 29, 9)
    a.poly3([(8, 8, 0.1), (24, 8, .1), (24, 24, .1), (8, 24, .1)], '#3b2a20', sw=.8)
    for y in (6, 24):
        a.pipe([(5, y, 0), (16, y, 26)], 1.1, WOOD_D); a.pipe([(27, y, 0), (16, y, 26)], 1.1, WOOD)
    a.cyl((16, 5, 26), 'y', 1.8, 22, WOOD, bands=(6, 16))
    a.line3((16, 15, 24.5), (16, 15, 10), '#6b5a48', .6)
    a.cyl((16, 15, 6), 'z', 2.6, 4, '#8a5a34', bands=(1.5,))
    a.pipe([(16, 27, 26), (16, 29, 26), (16, 29, 22)], .6, IRON)
    for x, y in ((26, 26), (28, 22), (24, 29)):
        a.blob((x, y, 1), 1.6, '#a9a49a', .6)

@M('furnace', "Four : bloc carré en briques rouges, dalle de pierre sur le dessus, cheminée en briques à l'arrière, porte de foyer en fer, plaque de fer sur le côté droit", (2, 2), state='off')
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(6, 58, 6, 58, 0, 26, BRICK, 'brick')
    a.box(4, 60, 4, 60, 26, 30, '#d4703f', None, 'stone', ps=1.4)
    a.box(12, 26, 12, 26, 30, 56, BRICK, 'brick')
    a.poly3([(14, 14, 56.01), (24, 14, 56.01), (24, 24, 56.01), (14, 24, 56.01)], '#2a1712', sw=.8)
    ry(a, 58.02, 14, 32, 3, 18, '#8c949c'); ry(a, 58.03, 17, 29, 5, 15, '#1f1a1a')
    rx(a, 58.02, 24, 44, 12, 17, '#8c949c')

@M('factory', "Usine : grand bâtiment industriel en briques avec toit en dents de scie vitré, deux cheminées, grande porte de quai, fenêtres éclairées", (3, 3))
def _(a):
    a.shadow(4, 92, 4, 92, 16)
    a.cyl((22, 20, 0), 'z', 5, 62, BRICK, bands=(20, 40, 56)); smoke(a, 22, 20, 66, 2, '#9a9894')
    a.cyl((40, 14, 0), 'z', 4.5, 54, BRICK, bands=(20, 40, 50)); smoke(a, 40, 14, 58, 2, '#9a9894')
    a.box(6, 90, 26, 90, 0, 30, BRICK, 'brick')
    for k in range(4):
        x0 = 6 + k * 21
        a.face([(x0, 26, 30), (x0, 90, 30), (x0 + 21, 90, 30), (x0 + 21, 26, 30)], '#7d7a78', None, n=(0, 0, 1), sw=.8, hl=False)
        a.face([(x0, 26, 30), (x0, 90, 30), (x0 + 6, 90, 40), (x0 + 6, 26, 40)], '#8fd0e6', 'glass', n=nrm((-10, 0, 6)), sw=.9)
        a.face([(x0 + 6, 26, 40), (x0 + 6, 90, 40), (x0 + 21, 90, 30), (x0 + 21, 26, 30)], '#8a8784', 'metal', n=nrm((10, 0, 15)), sw=.9)
        a.poly3([(x0, 90, 30), (x0 + 6, 90, 40), (x0 + 21, 90, 30)], shade(BRICK, -.05), sw=.8)
    for x in (12, 30, 66, 80): win_y(a, 90, x, x + 7, 12, 22, glow=True)
    ry(a, 90.02, 42, 58, 0, 18, '#6b7078', pat='grate')
    for y in (34, 50, 66, 80): win_x(a, 90, y, y + 7, 12, 22, glow=True)

@M('lab', "Laboratoire : bâtiment blanc en pierre avec coupole d'observation bleu-vert, grandes fenêtres, fioles colorées sur un banc devant", (2, 2))
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(6, 58, 6, 58, 0, 22, '#ece7dc', 'stone')
    a.box(5, 59, 5, 59, 22, 25, '#c7bfae', sw=.9)
    a.cyl((32, 32, 25), 'z', 14, 4, '#ece7dc')
    X, Y = a.P((32, 32, 29)); rx_, ry_ = 14 * 1.414, 14 * .707
    a.path2(f"M{X - rx_:.1f},{Y:.1f} A{rx_:.1f},{rx_ * .95:.1f} 0 0 1 {X + rx_:.1f},{Y:.1f} A{rx_:.1f},{ry_:.1f} 0 0 1 {X - rx_:.1f},{Y:.1f} Z",
            a.grad('#5fa8a0', 'd', .2), OUT, 1.1, bbox=[(X - rx_, Y - rx_), (X + rx_, Y + ry_)])
    a.path2(f"M{X - 3:.1f},{Y - rx_ * .93:.1f} L{X + 3:.1f},{Y - rx_ * .93:.1f} L{X + 4:.1f},{Y + ry_ * .8:.1f} L{X - 2:.1f},{Y + ry_ * .9:.1f} Z", '#2c4a52', OUT, .7)
    for x in (12, 26, 40): win_y(a, 58, x, x + 8, 7, 17)
    for y in (14, 36): win_x(a, 58, y, y + 8, 7, 17)
    for i, (x, c) in enumerate(((50, '#e86f8a'), (53, '#7fd36b'), (56, '#6fb3ff'))):
        a.cyl((x, 62, 0), 'z', 1.3, 4, c, sw=.6); a.cyl((x, 62, 4), 'z', .5, 1.5, '#e8f4f8', sw=.4)

@M('warehouse', "Entrepôt : grange de stockage en planches brunes avec toit en tôle grise, grande porte coulissante, caisses en bois empilées devant (sert aussi pour la cagette)", (2, 2))
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(6, 58, 8, 50, 0, 22, WOOD, 'planks_v')
    ry(a, 50.02, 20, 40, 0, 16, '#7a4a2a', pat='planks_v')
    a.line3((20, 50.1, 0), (40, 50.1, 16), '#5a3420', .9); a.line3((40, 50.1, 0), (20, 50.1, 16), '#5a3420', .9)
    a.gable(6, 58, 8, 50, 22, 14, '#9aa3ad', axis='x', pat='metal', end=WOOD, endpat='planks_v')
    for x, y, z in ((44, 52, 0), (50, 52, 0), (47, 53, 6)):
        a.box(x, x + 6, y, y + 6, z, z + 6, '#c79a5e', 'planks_h')
