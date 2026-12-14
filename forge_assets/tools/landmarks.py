from engine import *
from machines import WOOD, WOOD_D, STONE, BRICK, METAL, IRON, BRASS, COPPER, ROOF, PLASTER, GLASS, GLOW, ry, rx, win_y, win_x, smoke, legs, plank_pile
from terrain import rock, patch, tufts

THATCH, CANVAS, WATER = '#d9b45e', '#efe2c4', '#4fb3c4'

def L(aid, caption, fp=(2, 2), **kw):
    return asset(aid, 'landmarks', fp=fp, margin=10, caption=caption, **kw)

def door_y(a, Y, x0, x1, h, col='#7a4a2a'):
    ry(a, Y + .01, x0 - .8, x1 + .8, 0, h + .8, WOOD_D); ry(a, Y + .02, x0, x1, 0, h, col, pat='planks_v')
    X, Yy = a.P(((x0 + x1) / 2 + 2, Y + .1, h * .45), False); a.circ2(X, Yy, .6, BRASS, None)
def door_x(a, X, y0, y1, h, col='#7a4a2a'):
    rx(a, X + .01, y0 - .8, y1 + .8, 0, h + .8, WOOD_D); rx(a, X + .02, y0, y1, 0, h, col, pat='planks_v')
def fire(a, x, y):
    for k in range(5):
        t = k * 2 * math.pi / 5; a.cyl((x + 3 * math.cos(t), y + 3 * math.sin(t), 0), 'z', 1.2, 1.4, '#9a958c', sw=.6)
    X, Y = a.P((x, y, 1))
    a.path2(f"M{X - 2.5:.1f},{Y:.1f} Q{X - 3:.1f},{Y - 5:.1f} {X:.1f},{Y - 8:.1f} Q{X + 3:.1f},{Y - 5:.1f} {X + 2.5:.1f},{Y:.1f} Z", '#ff9a2f', OUT, .7, bbox=[(X, Y - 8)])
    a.path2(f"M{X - 1.2:.1f},{Y:.1f} Q{X - 1:.1f},{Y - 3:.1f} {X:.1f},{Y - 4.5:.1f} Q{X + 1:.1f},{Y - 3:.1f} {X + 1.2:.1f},{Y:.1f} Z", '#ffe08a', None)
def sign_x(a, X, y, z, col='#c79a5e', icon=None):
    rx(a, X + .3, y, y + 8, z, z + 6, col, pat='planks_h')
    if icon:
        Xs, Ys = a.P((X + .4, y + 4, z + 3), False); icon(a, Xs, Ys)
def barrel(a, x, y, z=0, col=WOOD):
    a.cyl((x, y, z), 'z', 2.8, 6, col, bands=(1.2, 4.8))
def crate(a, x, y, z=0, s=5):
    a.box(x, x + s, y, y + s, z, z + s, '#c79a5e', 'planks_h', 'planks_h')
def hay(a, x, y, z=0):
    a.cyl((x, y, z + 3), 'x', 3, 7, THATCH, bands=(2, 5))
def tent(a, x0, x1, y0, y1, h, col):
    a.gable(x0, x1, y0, y1, 0, h, col, axis='x', o=0, pat=None, end=shade(col, -.05))
    ym = (y0 + y1) / 2
    a.poly3([(x1, ym - 2.5, 0), (x1, ym + 2.5, 0), (x1, ym, h * .6)], '#3b2a20', sw=.7)
def post(a, x, y, h, col=WOOD_D, t=2): a.box(x, x + t, y, y + t, 0, h, col, sw=.7)
def lantern(a, x, y, z):
    a.box(x - 1.2, x + 1.2, y - 1.2, y + 1.2, z, z + 3, '#ffd98a', sw=.6); a.box(x - 1.6, x + 1.6, y - 1.6, y + 1.6, z + 3, z + 3.8, IRON, sw=.5)
def house(a, x0, x1, y0, y1, h, wall, roofc, wpat='planks_v', rpat='tiles', axis='x', rh=None, chimney=None):
    a.box(x0, x1, y0, y1, 0, h, wall, wpat, None, ps=2 if wpat == 'planks_v' and wall == PLASTER else 1)
    def roof():
        if chimney: a.box(*chimney, BRICK if True else STONE, 'brick')
        a.gable(x0, x1, y0, y1, h, rh or (y1 - y0) * .45 if axis == 'x' else rh or (x1 - x0) * .45, roofc, axis=axis, end=wall, endpat=wpat, pat=rpat)
    return roof

# --------------------------------------------------------------------- cabane du naufragé
@L('castaway_hut_1', "Cabane du naufragé, stade 1/4 : débris d'épave (planches, caisse cassée, voile déchirée tendue sur deux bâtons), petit feu de camp", stage=1)
def _(a):
    a.shadow(8, 56, 8, 56, 6, .12)
    post(a, 14, 14, 16); post(a, 34, 14, 14)
    a.poly3([(15, 15, 16), (35, 15, 14), (38, 34, 1), (14, 36, 1)], CANVAS, sw=1)
    a.line3((20, 22, 10), (30, 30, 4), shade(CANVAS, -.2), .7)
    for k, (x, y, r) in enumerate(((40, 40, 20), (24, 46, -15), (46, 26, 35))):
        a.box(x, x + 14, y, y + 3, 0, 1.2, WOOD, 'planks_h', sw=.7)
    a.box(44, 50, 42, 48, 0, 5, '#c79a5e', 'planks_h'); a.box(44, 47, 42, 48, 5, 6, '#c79a5e', sw=.6)
    fire(a, 28, 52)

@L('castaway_hut_2', "Cabane du naufragé, stade 2/4 : abri en appentis fait de branches et de feuilles de palmier, lit de feuilles, feu de camp, caisse", stage=2)
def _(a):
    a.shadow(8, 56, 8, 56, 8)
    for x in (12, 40): post(a, x, 12, 20, WOOD_D, 2.4)
    a.face([(10, 13, 20.5), (44, 13, 20.5), (44, 38, 2), (10, 38, 2)], '#6aa64a', 'thatch', n=nrm((0, 18, 25)), sw=1)
    a.face([(44, 13, 20.5), (44, 38, 2), (44, 13, 2)], '#5a3a22', None, n=(1, 0, 0), sw=.8, hl=False)
    a.box(16, 36, 18, 28, 0, 2, THATCH, 'thatch', sw=.7)
    crate(a, 44, 40); fire(a, 28, 50)

@L('castaway_hut_3', "Cabane du naufragé, stade 3/4 : petite hutte en planches avec toit de chaume, porte en toile, tonneau et feu de camp", stage=3)
def _(a):
    a.shadow(6, 58, 6, 58, 10)
    roof = house(a, 10, 42, 10, 40, 16, WOOD, THATCH, 'planks_v', 'thatch', 'x', 12)
    ry(a, 40.02, 20, 28, 0, 11, CANVAS)
    roof()
    barrel(a, 48, 16); fire(a, 46, 50)

@L('castaway_hut_4', "Cabane du naufragé, stade 4/4 : cabane en rondins aboutie, toit de bardeaux, cheminée en pierre, porche avec banc, potager", stage=4)
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(8, 50, 8, 42, 0, 18, '#a8713f', 'logs', None)
    door_y(a, 42, 16, 24, 12); win_y(a, 42, 32, 40, 6, 12); win_x(a, 50, 18, 26, 6, 12)
    a.box(44, 52, 12, 20, 0, 40, STONE, 'stone')
    a.gable(8, 50, 8, 42, 18, 13, '#8a5a34', axis='x', end='#a8713f', endpat='logs', pat='tiles')
    a.box(10, 30, 44, 50, 0, 1.5, WOOD, 'planks_h', sw=.7)
    a.box(12, 24, 46, 48, 1.5, 4, WOOD_D, sw=.6)
    smoke(a, 48, 16, 42, 2)
    for x in (36, 42, 48):
        a.box(x, x + 4, 46, 58, 0, 1.5, '#6b4a34', sw=.6)
        for y in (48, 52, 56): a.blob((x + 2, y, 3), 1.6, '#6aa64a', .5)

# --------------------------------------------------------------------- repères
@L('blacksmith_forge', "Forge du forgeron (repère) : maison en pierre avec large cheminée fumante, devanture ouverte sur un foyer rougeoyant, enclume devant, enseigne fer à cheval")
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(8, 50, 8, 44, 0, 20, STONE, 'stone')
    ry(a, 44.02, 14, 30, 0, 12, '#3b1d12'); ry(a, 44.03, 17, 27, 0, 5, GLOW)
    win_x(a, 50, 18, 26, 8, 14, glow=True)
    a.box(36, 46, 12, 22, 0, 44, STONE, 'stone')
    a.gable(8, 50, 8, 44, 20, 13, '#6f6a66', axis='x', end=STONE, endpat='stone', pat='tiles')
    smoke(a, 41, 17, 46, 3, '#8f8c88')
    a.cyl((40, 52, 0), 'z', 4, 6, '#8a5a34', capcol='#d9b27a'); a.box(36, 44, 50, 54, 6, 9, IRON, sw=.8)
    def hs(a, X, Y): a.path2(f"M{X - 2:.1f},{Y + 2:.1f} Q{X - 2.5:.1f},{Y - 2.5:.1f} {X:.1f},{Y - 2.5:.1f} Q{X + 2.5:.1f},{Y - 2.5:.1f} {X + 2:.1f},{Y + 2:.1f}", 'none', '#59606a', 1.1)
    sign_x(a, 50, 30, 12, icon=hs)

@L('scholar_hut', "Hutte de l'érudite (repère) : hutte ronde en torchis crème avec toit conique de chaume, piles de livres et parchemins devant, lanterne")
def _(a):
    a.shadow(6, 58, 6, 58, 10)
    a.cyl((30, 30, 0), 'z', 18, 18, PLASTER, bands=(1,))
    X, Y = a.P((30, 48, 0)); a.path2(f"M{X - 4:.1f},{Y:.1f} L{X - 4:.1f},{Y - 9:.1f} Q{X:.1f},{Y - 13:.1f} {X + 4:.1f},{Y - 9:.1f} L{X + 4:.1f},{Y:.1f} Z", '#7a4a2a', OUT, .9)
    X, Y = a.P((44, 42, 10)); a.circ2(X, Y, 2.5, GLASS, OUT, .8)
    a.cone((30, 30, 16), 22, 20, THATCH)
    for i, (x, y) in enumerate(((48, 50), (52, 46))):
        for k, c in enumerate(('#b8503a', '#3f6fae', '#6aa64a', '#d9a13b')[: 3 + i]):
            a.box(x, x + 5, y, y + 3.5, k * 1.2, k * 1.2 + 1.2, c, sw=.5)
    a.cyl((40, 54, 0), 'x', 1.2, 6, '#f3e8d0', sw=.6)
    lantern(a, 18, 50, 0)

@L('watermill', "Moulin à eau (repère) : moulin en pierre et colombages à toit de tuiles, grande roue à aubes sur le côté droit, bief d'eau bleue", fp=(2, 2))
def _(a):
    a.shadow(4, 60, 4, 60, 10)
    a.poly3([(46, 2, .2), (62, 2, .2), (62, 62, .2), (46, 62, .2)], WATER, sw=.8)
    a.box(6, 44, 8, 52, 0, 12, STONE, 'stone')
    a.box(6, 44, 8, 52, 12, 26, PLASTER, 'planks_v', ps=2.5)
    for y in (8.2, 30, 51.8): a.line3((44, y, 12), (44, y, 26), WOOD_D, 1.5)
    door_y(a, 52, 14, 22, 10); win_y(a, 52, 28, 36, 16, 22); win_x(a, 44, 16, 24, 16, 22)
    a.gable(6, 44, 8, 52, 26, 14, ROOF, axis='y', end=PLASTER, endpat='planks_v')
    a.cyl((44, 30, 18), 'x', 2, 5, IRON)
    a.wheel((48, 30, 18), 'x', 17, 5, WOOD, spokes=8)
    for k in range(12):
        t = 2 * math.pi * k / 12
        p0 = (53.2, 30 + 17 * math.cos(t), 18 + 17 * math.sin(t)); p1 = (53.2, 30 + 20 * math.cos(t), 18 + 20 * math.sin(t))
        a.line3(p0, p1, OUT, 2.4); a.line3(p0, p1, WOOD_D, 1.4)

@L('carpenter_workshop', "Atelier du charpentier (repère) : grange en planches claires à toit de tuiles, chevalet de sciage avec planche, pile de rondins, enseigne scie")
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(8, 46, 8, 44, 0, 18, '#d9a868', 'planks_v')
    door_y(a, 44, 16, 28, 13); win_x(a, 46, 18, 26, 8, 14)
    a.gable(8, 46, 8, 44, 18, 14, ROOF, axis='x', end='#d9a868', endpat='planks_v')
    for k, (y, z) in enumerate(((50, 0), (54.5, 0), (52.2, 4))):
        a.cyl((40, y, z + 2.2), 'x', 2.2, 16, '#9c6a3c', capcol='#e2bd86', sw=.8)
    for x in (14, 26):
        a.pipe([(x, 48, 0), (x + 1, 51, 7)], .6, WOOD_D); a.pipe([(x, 54, 0), (x + 1, 51, 7)], .6, WOOD_D)
    a.box(10, 32, 49.5, 52.5, 7, 8.5, '#e2bd86', 'planks_h', sw=.7)
    def saw(a, X, Y): a.poly2([(X - 3, Y - 1), (X + 3, Y - 1), (X + 3, Y + 1.5), (X - 3, Y + 1)], '#c7ccd2', OUT, .5, track=False)
    sign_x(a, 46, 30, 12, icon=saw)

@L('merchant_shop', "Échoppe de la marchande (repère) : petite boutique crème à toit bleu, grand auvent rayé bleu et blanc au-dessus de l'étal, paniers de fruits, sac de pièces")
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(8, 50, 8, 36, 0, 22, PLASTER, 'planks_v', ps=2.5)
    win_y(a, 36, 14, 22, 10, 17); door_y(a, 36, 32, 40, 13)
    a.gable(8, 50, 8, 36, 22, 12, '#3f6fae', axis='x', end=PLASTER)
    for k in range(6):
        x0, x1 = 8 + k * 7, 15 + k * 7
        a.face([(x0, 36, 18), (x1, 36, 18), (x1, 46, 13), (x0, 46, 13)], '#3f8fd9' if k % 2 == 0 else '#f3f1ea', n=nrm((0, 5, 10)), sw=.7, hl=False)
    for x in (8, 48): post(a, x, 45, 13)
    a.box(10, 48, 40, 46, 0, 7, WOOD, 'planks_v', 'planks_h')
    for x, c in ((14, '#e8553a'), (22, '#f2c94c'), (30, '#7fbf4a')):
        a.cyl((x, 43, 7), 'z', 3, 2, '#c79a5e', sw=.6)
        for dx, dy in ((-1, 0), (1, 0), (0, -1)): a.blob((x + dx, 43 + dy, 9.5), 1.2, c, .4)
    X, Y = a.P((40, 43, 7)); a.circ2(X, Y - 2, 2.6, '#c9a35a', OUT, .7); a.circ2(X + 3, Y, 1, '#f2c94c', OUT, .4)

@L('inn', "Auberge (repère) : grande maison à colombages sur deux étages, rez-de-chaussée en pierre, toit de tuiles rouges, deux cheminées, enseigne chope de bière, banc et tonneaux", fp=(3, 2))
def _(a):
    a.shadow(4, 92, 4, 60, 14)
    a.box(8, 86, 8, 48, 0, 14, STONE, 'stone')
    a.box(6, 88, 6, 50, 14, 32, PLASTER, 'planks_v', ps=3)
    for x in (6.2, 26, 46, 66, 87.8): a.line3((x, 50, 14), (x, 50, 32), WOOD_D, 1.6)
    a.line3((6, 50, 23), (88, 50, 23), WOOD_D, 1.4)
    for y in (6.2, 28, 49.8): a.line3((88, y, 14), (88, y, 32), WOOD_D, 1.6)
    door_y(a, 48, 40, 50, 12)
    for x in (16, 28, 60, 72): win_y(a, 48, x, x + 6, 5, 10, glow=True)
    for x in (12, 32, 52, 72): win_y(a, 50, x, x + 8, 17, 22, glow=True)
    for y in (14, 32): win_x(a, 88, y, y + 8, 17, 22, glow=True)
    a.box(16, 24, 16, 24, 30, 54, BRICK, 'brick'); a.box(70, 78, 16, 24, 30, 54, BRICK, 'brick')
    a.gable(6, 88, 6, 50, 32, 16, ROOF, axis='x', end=PLASTER, endpat='planks_v')
    smoke(a, 20, 20, 56, 2); smoke(a, 74, 20, 56, 2)
    def mug(a, X, Y):
        a.poly2([(X - 2, Y - 2.5), (X + 1.5, Y - 2.5), (X + 1.5, Y + 2.5), (X - 2, Y + 2.5)], '#f2c94c', OUT, .5, track=False)
        a.poly2([(X - 2, Y - 3.2), (X + 1.5, Y - 3.2), (X + 1.5, Y - 2), (X - 2, Y - 2)], '#ffffff', OUT, .4, track=False)
    sign_x(a, 88, 2, 10, icon=mug)
    barrel(a, 80, 54); barrel(a, 86, 56)
    a.box(56, 70, 52, 55, 0, 3, WOOD, sw=.7)

@L('barn', "Grange (repère) : grande grange rouge à toit en pente gris, encadrements blancs, double porte avec croix blanche, bottes de foin devant")
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(6, 52, 6, 48, 0, 22, '#b8402e', 'planks_v')
    ry(a, 48.02, 18, 38, 0, 15, '#9a3426', pat='planks_v')
    for p, q in (((18, 15), (38, 0)), ((18, 0), (38, 15))): a.line3((p[0], 48.1, p[1]), (q[0], 48.1, q[1]), '#f3efe4', 1.2)
    a.pline3([(18, 48.1, 0), (18, 48.1, 15), (38, 48.1, 15), (38, 48.1, 0)], '#f3efe4', 1.2)
    rx(a, 52.02, 22, 32, 24, 30, '#3b2a20')
    a.gable(6, 52, 6, 48, 22, 18, '#7d7a78', axis='y', end='#b8402e', endpat='planks_v')
    hay(a, 44, 54); hay(a, 52, 55); hay(a, 47, 55, 5)

@L('crier_board', "Tableau du crieur (repère) : panneau d'affichage en bois sous un petit toit, couvert d'affiches et de parchemins épinglés, cloche à main posée à côté", fp=(1, 1))
def _(a):
    a.shadow(6, 26, 6, 26, 6)
    post(a, 6, 16, 24); post(a, 24, 16, 24)
    a.box(6, 26, 17, 18.5, 8, 22, WOOD, 'planks_h', sw=.8)
    for x, z, c in ((9, 11, '#f3e8d0'), (14, 15, '#f8f3e6'), (19, 10, '#e9d9b6'), (10, 17, '#f8f3e6'), (20, 16, '#f3e8d0')):
        ry(a, 18.55, x, x + 4, z, z + 4, c, sw=.5)
        a.line3((x + .8, 18.6, z + 3), (x + 3, 18.6, z + 3), '#8a7a66', .4); a.line3((x + .8, 18.6, z + 2), (x + 2.5, 18.6, z + 2), '#8a7a66', .4)
    a.gable(5, 27, 14, 21, 24, 4, ROOF, axis='x', o=1)
    a.cyl((24, 26, 0), 'z', 1.8, 3, BRASS, sw=.6)

@L('architect_hut', "Cabane de l'architecte (repère) : maisonnette en pierre claire à toit d'ardoise bleu-gris, table à dessin inclinée dehors avec plan bleu, rouleaux de plans, équerre")
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(8, 44, 8, 40, 0, 18, '#ddd3c0', 'stone')
    door_y(a, 40, 14, 22, 12); win_y(a, 40, 28, 36, 7, 13); win_x(a, 44, 16, 24, 7, 13)
    a.gable(8, 44, 8, 40, 18, 12, '#5f6f86', axis='x', end='#ddd3c0', endpat='stone')
    for x, y in ((30, 46), (42, 46), (30, 54), (42, 54)): a.box(x, x + 1.5, y, y + 1.5, 0, 9, WOOD_D, sw=.5)
    a.face([(29, 56, 9), (44, 56, 9), (44, 45, 13), (29, 45, 13)], '#2f6fb3', n=nrm((0, 4, 11)), sw=.9)
    for t in (.3, .6): a.line3((31, 56 - 11 * t, 9 + 4 * t), (42, 56 - 11 * t, 9 + 4 * t), '#cfe3f7', .5)
    a.line3((33, 53, 10.2), (38, 49, 11.7), '#cfe3f7', .5)
    for k in range(3): a.cyl((48, 44 + k * 2.6, 1.2 + (k == 1) * 2), 'x', 1.2, 9, '#cfe3f7' if k != 1 else '#f3e8d0', sw=.6)

@L('broken_bridge', "Pont effondré (repère) : pont en bois sur l'eau, nord-ouest/sud-est, dont le milieu s'est écroulé — planches cassées pendantes, piliers restants", fp=(3, 1))
def _(a):
    a.poly3([(0, 0, .2), (96, 0, .2), (96, 32, .2), (0, 32, .2)], WATER, sw=.6)
    for x in (4, 22, 70, 88):
        for y in (6, 24): a.box(x, x + 3, y, y + 3, -4, 6, WOOD_D, sw=.7)
    a.box(0, 36, 6, 27, 6, 8, WOOD, 'planks_v', 'planks_h', ps=1)
    a.box(62, 96, 6, 27, 6, 8, WOOD, 'planks_v', 'planks_h')
    a.face([(36, 6, 7), (36, 27, 7), (44, 27, 0), (44, 6, 1)], WOOD, 'planks_v', n=nrm((8, 0, 8)), sw=.9)
    a.face([(54, 6, 1), (54, 27, 0), (62, 27, 7), (62, 6, 7)], shade(WOOD, -.1), 'planks_v', n=nrm((-8, 0, 8)), sw=.9)
    for x, z in ((48, .4), (52, .4)): a.box(x, x + 5, 12, 14, z, z + .8, WOOD, sw=.6)
    for x0, x1 in ((0, 36), (62, 96)):
        for y in (6, 26): a.box(x0, x1, y, y + 1, 8, 12, WOOD_D, sw=.6)

@L('bridge_repaired', "Pont réparé (variante du pont effondré) : pont en bois complet et solide, planches neuves au milieu, garde-corps continu", fp=(3, 1), variant_of='broken_bridge')
def _(a):
    a.poly3([(0, 0, .2), (96, 0, .2), (96, 32, .2), (0, 32, .2)], WATER, sw=.6)
    for x in (4, 22, 46, 70, 88):
        for y in (6, 24): a.box(x, x + 3, y, y + 3, -4, 6, WOOD_D, sw=.7)
    a.box(0, 96, 6, 27, 6, 8, WOOD, 'planks_v', 'planks_h')
    a.box(40, 56, 6.5, 26.5, 8, 8.05, '#e2bd86', None, 'planks_h', sw=.5)
    for y in (6, 26): a.box(0, 96, y, y + 1, 8, 12, WOOD_D, sw=.6)

@L('mini_port', "Mini port (repère) : ponton en bois avançant sur l'eau, bittes d'amarrage, caisses et tonneaux, petite grue en bois avec poulie et corde", fp=(2, 3))
def _(a):
    a.poly3([(0, 0, .2), (64, 0, .2), (64, 96, .2), (0, 96, .2)], WATER, sw=.6)
    for x in (8, 26, 44):
        for y in (10, 34, 58, 82): a.box(x, x + 3, y, y + 3, -4, 5, WOOD_D, sw=.7)
    a.box(6, 50, 4, 92, 5, 7, WOOD, 'planks_h', 'planks_h')
    for y in (20, 50, 80): a.cyl((48, y, 7), 'z', 1.4, 3, IRON, sw=.6)
    crate(a, 10, 10, 7, 6); crate(a, 17, 10, 7, 5); crate(a, 12, 11, 13, 4.5); barrel(a, 14, 24, 7)
    a.box(28, 34, 60, 66, 7, 40, WOOD_D, sw=.8)
    a.pipe([(31, 63, 38), (31, 82, 34)], 1, WOOD_D)
    a.line3((31, 82, 34), (31, 82, 20), '#6b5a48', .6); crate(a, 28.5, 79.5, 15, 5)

@L('lighthouse', "Phare (repère) : haute tour ronde rayée blanc et rouge sur un socle en pierre, galerie noire et lanterne jaune lumineuse au sommet, petite maison du gardien")
def _(a):
    a.shadow(4, 60, 4, 60, 18)
    a.box(36, 58, 34, 58, 0, 14, PLASTER, 'stone'); a.gable(36, 58, 34, 58, 14, 8, ROOF, axis='y', end=PLASTER)
    a.box(8, 46, 8, 46, 0, 6, STONE, 'stone')
    r0, r1, H = 12, 8, 70
    for k in range(5):
        z0, z1 = 6 + k * H / 5, 6 + (k + 1) * H / 5
        ra = r0 + (r1 - r0) * k / 5; rb = r0 + (r1 - r0) * (k + 1) / 5
        pts = [a.P(p) for p in a._ring((27, 27, z0), 'z', ra, 0) + a._ring((27, 27, z1), 'z', rb, 0)]
        a.poly2(hull(pts), a.grad('#f3efe4' if k % 2 == 0 else '#d6453a', 'h', .14), sw=1.1)
    win_y(a, 27 + 9.6, 25, 29, 40, 46)
    a.cyl((27, 27, 76), 'z', 11, 1.5, '#3a3a3e')
    a.cyl((27, 27, 77.5), 'z', 6, 8, '#ffe08a', bands=(4,))
    a.cone((27, 27, 85.5), 7.5, 6, '#3a3a3e')
    X, Y = a.P((27, 27, 81)); a.circ2(X, Y, 12, '#fff3b0', None, op=.25)

@L('cartographer_tower', "Tour du cartographe (repère) : tour carrée en pierre à trois niveaux, toit pointu en ardoise avec drapeau, longue-vue en laiton au balcon, carte enroulée sur la porte")
def _(a):
    a.shadow(4, 60, 4, 60, 16)
    a.box(16, 48, 16, 48, 0, 50, STONE, 'stone')
    door_y(a, 48, 26, 36, 14)
    for z in (22, 36): win_y(a, 48, 28, 34, z, z + 7); win_x(a, 48, 28, 34, z, z + 7)
    a.box(14, 50, 14, 50, 50, 53, WOOD, 'planks_v', 'planks_h')
    a.pyramid(16, 48, 16, 48, 53, 20, '#5f6f86', 'tiles', o=1)
    a.pipe([(32, 32, 73), (32, 32, 86)], .5, WOOD_D)
    X, Y = a.P((32, 32, 86)); a.poly2([(X, Y), (X + 8, Y + 2), (X, Y + 4.5)], '#d6453a', OUT, .7)
    a.pipe([(46, 46, 56), (54, 50, 60)], 1.1, BRASS)
    X, Y = a.P((40, 48.2, 10)); a.poly2([(X - 3, Y - 2), (X + 3, Y - 2), (X + 3, Y + 2), (X - 3, Y + 2)], '#f3e8d0', OUT, .5, track=False)

@L('abandoned_mine', "Mine abandonnée (repère) : butte rocheuse avec entrée de galerie sombre étayée de poutres, planches clouées en croix, rails qui sortent, wagonnet renversé")
def _(a):
    a.shadow(4, 60, 4, 60, 10)
    rock(a, 4, 4, 48, 40, 30, '#9a8f80', 1)
    rock(a, 34, 6, 22, 20, 18, '#9a8f80', 2)
    ry(a, 42.5, 16, 32, 0, 18, '#1c1512', sw=1)
    for x in (14, 31): a.box(x, x + 3, 41, 44, 0, 20, WOOD_D, sw=.8)
    a.box(13, 35, 41, 44, 18, 21, WOOD_D, sw=.8)
    a.line3((16, 44.2, 2), (32, 44.2, 16), '#c79a5e', 2.2); a.line3((16, 44.2, 16), (32, 44.2, 2), '#c79a5e', 2.2)
    for x in (19, 29): a.line3((x, 44, .3), (x + 4, 62, .3), '#6f7680', 1)
    for k in range(4): a.line3((17 + k, 47 + k * 4, .2), (31 + k, 47 + k * 4, .2), WOOD_D, 1)
    a.box(38, 46, 52, 58, 1, 6, '#6f7680', 'metal'); a.wheel((38, 53, 2), 'x', 2, .8, IRON, spokes=0)

@L('cave', "Grotte (repère) : gros massif rocheux gris avec une large entrée de caverne sombre en arche, quelques pierres et touffes d'herbe autour")
def _(a):
    a.shadow(2, 62, 2, 62, 8)
    rock(a, 4, 2, 52, 44, 36, '#8f8d88', 3, moss='#7fae4a')
    rock(a, 38, 30, 18, 18, 16, '#8f8d88', 4)
    X, Y = a.P((26, 46.5, 0))
    a.path2(f"M{X - 13:.1f},{Y + 1:.1f} Q{X - 14:.1f},{Y - 22:.1f} {X:.1f},{Y - 24:.1f} Q{X + 14:.1f},{Y - 22:.1f} {X + 13:.1f},{Y - 3:.1f} Z", '#1c1512', OUT, 1.2)
    a.path2(f"M{X - 9:.1f},{Y:.1f} Q{X - 9:.1f},{Y - 15:.1f} {X:.1f},{Y - 17:.1f}", 'none', '#3a302a', 1.2)
    for x, y in ((50, 54), (12, 56)): rock(a, x, y, 5, 4, 3, '#8f8d88', x)

@L('nomad_camp', "Camp nomade (repère) : deux tentes en toile ocre et rouge, feu de camp au centre avec marmite, tapis coloré, ballots de marchandises")
def _(a):
    a.shadow(4, 60, 4, 60, 6, .12)
    tent(a, 6, 30, 6, 26, 16, '#d9a85a')
    tent(a, 36, 58, 8, 26, 14, '#c4553f')
    a.poly3([(10, 36, .2), (28, 36, .2), (28, 50, .2), (10, 50, .2)], '#7a3a8a', sw=.8)
    a.poly3([(13, 39, .3), (25, 39, .3), (25, 47, .3), (13, 47, .3)], '#e0a22b', sw=.5)
    fire(a, 42, 44)
    for x in (39, 45): a.pipe([(x, 41, 0), (42, 44, 9)], .4, WOOD_D)
    a.cyl((42, 44, 5), 'z', 2.2, 3, '#3a3a3e', sw=.6)
    for x, y, c in ((50, 52, '#b58a5a'), (55, 50, '#8a6a4a')):
        a.blob((x, y, 2.5), 3, c, .8)

@L('peat_sign', "Panneau de la tourbière (repère) : poteau en bois avec deux planches-flèches peintes, une lanterne accrochée, touffes de joncs au pied", fp=(1, 1))
def _(a):
    a.shadow(10, 22, 10, 22, 5)
    post(a, 15, 15, 26, WOOD_D, 2.4)
    a.face([(10, 17.6, 17), (28, 17.6, 17), (31, 17.6, 19.5), (28, 17.6, 22), (10, 17.6, 22)], WOOD, 'planks_h', n=(0, 1, 0), sw=.8, hl=False)
    a.face([(17.6, 6, 10), (17.6, 22, 10), (17.6, 22, 15), (17.6, 6, 15), (17.6, 3, 12.5)], shade(WOOD, -.1), 'planks_h', n=(1, 0, 0), sw=.8, hl=False)
    lantern(a, 15, 22, 21)
    for x, y in ((10, 24), (22, 26)):
        X, Y = a.P((x, y, 0))
        for d in (-1, 0, 1): a.line2((X + d * .4, Y), (X + d * 1.3, Y - 6), '#7a8a3a', .7)

@L('hot_spring', "Source chaude (repère) : bassin d'eau turquoise entouré de pierres plates, vapeur blanche qui s'élève, mousse et petites plantes")
def _(a):
    for k in range(14):
        t = 2 * math.pi * k / 14
        x, y = 32 + 22 * math.cos(t), 32 + 20 * math.sin(t)
        rock(a, x - 4, y - 3, 8, 6, 3, '#a19c92', k)
    pts = [a.P((32 + 18 * math.cos(2 * math.pi * k / 24), 32 + 16 * math.sin(2 * math.pi * k / 24), 1)) for k in range(24)]
    a.poly2(pts, a.grad('#5fd0d6', 'v', .12), sw=1)
    for k in range(14):
        t = 2 * math.pi * k / 14
        if math.cos(t) + math.sin(t) > 0.3:
            x, y = 32 + 22 * math.cos(t), 32 + 20 * math.sin(t); rock(a, x - 4, y - 3, 8, 6, 3, '#a19c92', k)
    for x, y in ((26, 28), (36, 34), (32, 24)):
        X, Y = a.P((x, y, 4), False)
        a.circ2(X, Y - 8, 4.5, '#ffffff', None, op=.55); a.circ2(X + 3, Y - 15, 3.5, '#ffffff', None, op=.4)
    a._b(*a.P((32, 32, 26)))

# --------------------------------------------------------------------- variantes
@L('house', "Maison (variante d'un repère) : maison d'habitation à colombages crème, toit de tuiles rouges, cheminée en briques, porte verte, jardinière fleurie", variant_of='castaway_hut_4')
def _(a):
    a.shadow(4, 60, 4, 60, 12)
    a.box(8, 50, 10, 42, 0, 20, PLASTER, 'planks_v', ps=2.5)
    for x in (8.2, 29, 49.8): a.line3((x, 42, 0), (x, 42, 20), WOOD_D, 1.5)
    a.line3((8, 42, 10), (50, 42, 10), WOOD_D, 1.3)
    door_y(a, 42, 14, 21, 13, '#3f8a5a'); win_y(a, 42, 34, 42, 12, 17); win_x(a, 50, 18, 26, 12, 17); win_x(a, 50, 30, 36, 3, 8)
    a.box(34, 42, 42, 44, 10, 12, WOOD_D, sw=.6)
    for x in (35.5, 38, 40.5): a.blob((x, 43, 13), 1.2, '#e86f8a', .4)
    a.box(16, 22, 14, 20, 26, 40, BRICK, 'brick')
    a.gable(8, 50, 10, 42, 20, 14, ROOF, axis='x', end=PLASTER, endpat='planks_v')
    smoke(a, 19, 17, 42, 2)

@L('manor', "Manoir (variante d'un repère) : grande demeure en pierre claire sur deux étages, toit d'ardoise à deux pentes, deux grandes cheminées, perron, fenêtres à carreaux, haies", fp=(3, 3), variant_of='house')
def _(a):
    a.shadow(4, 92, 4, 92, 16)
    a.box(10, 84, 14, 70, 0, 34, '#e6dcc8', 'stone')
    a.line3((10, 70, 17), (84, 70, 17), '#bfb39d', 1.4)
    for x in (16, 28, 54, 66, 76):
        win_y(a, 70, x, x + 5, 5, 12); win_y(a, 70, x, x + 5, 22, 29)
    for y in (22, 36, 50, 62): win_x(a, 84, y, y + 5, 5, 12); win_x(a, 84, y, y + 5, 22, 29)
    ry(a, 70.02, 38, 48, 0, 14, '#6b3a2a', pat='planks_v')
    a.box(34, 52, 70, 78, 0, 2, '#cfc4ae', sw=.8); a.box(36, 50, 70, 75, 2, 4, '#cfc4ae', sw=.8)
    a.box(20, 28, 30, 38, 34, 62, '#cfc4ae', 'stone'); a.box(64, 72, 30, 38, 34, 62, '#cfc4ae', 'stone')
    a.gable(10, 84, 14, 70, 34, 20, '#55617a', axis='x', end='#e6dcc8', endpat='stone')
    for x in (12, 22, 66, 76):
        a.box(x, x + 8, 80, 86, 0, 5, '#4f8a3a', None, None)

@L('museum', "Musée (variante d'un repère) : bâtiment néo-classique blanc avec fronton triangulaire, quatre colonnes à l'avant, marches, toit gris, bannière rouge", fp=(3, 2), variant_of='house')
def _(a):
    a.shadow(4, 92, 4, 60, 14)
    a.box(10, 86, 6, 42, 0, 28, '#efe9dd', 'stone', ps=1.5)
    a.box(4, 92, 44, 56, 0, 2, '#d6cdbb', sw=.8); a.box(6, 90, 44, 52, 2, 4, '#d6cdbb', sw=.8)
    ry(a, 42.02, 42, 54, 4, 20, '#6b3a2a', pat='planks_v')
    for x in (16, 32, 62, 78): a.cyl((x, 48, 4), 'z', 2.6, 24, '#f6f2ea', bands=(1, 22.5))
    a.box(8, 88, 6, 52, 28, 32, '#e2dacb', sw=1)
    a.gable(8, 88, 6, 52, 32, 12, '#8f8c88', axis='x', o=0, end='#efe9dd')
    a.poly3([(8, 52, 32), (88, 52, 32), (48, 52, 44)], '#efe9dd', sw=1)
    X, Y = a.P((48, 52.1, 36)); a.circ2(X, Y, 3, '#d6cdbb', OUT, .7)
    rx(a, 86.02, 16, 24, 8, 22, '#c4453a')

# --------------------------------------------------------------------- épaves
@asset('wreck_rowboat', 'wrecks', fp=(2, 1), margin=4, caption="Épave de barque : petite barque en bois retournée à moitié dans le sable, coque fendue, rame cassée à côté")
def _(a):
    a.shadow(8, 56, 8, 26, 4, .15)
    pts = []
    for k in range(13):
        t = k / 12; y = 16 + 10 * math.sin(math.pi * t) * (1 if t < .5 else 1)
        pts.append((6 + 50 * t, y))
    top = [(x, y, 7) for x, y in pts] + [(x, 32 - y, 7) for x, y in reversed(pts)]
    bot = [(x, 16 + (y - 16) * .4, 0) for x, y in pts] + [(x, 16 - (y - 16) * .4, 0) for x, y in reversed(pts)]
    a.poly2(hull([a.P(p) for p in top + bot]), a.grad('#9c6a3c', 'v', .15), sw=1.1)
    a.poly2([a.P(p) for p in top], '#5a3a22', sw=1)
    for k in range(1, 6): a.line3((6 + 9 * k, 7, 7), (6 + 9 * k, 25, 7), '#9c6a3c', 1.2)
    a.pline3([(30, 25, 6), (33, 27, 3), (31, 26, 0)], OUT, 1.2)
    a.pipe([(40, 30, 1), (60, 26, 1)], .7, '#c79a5e')

@asset('wreck_ship', 'wrecks', fp=(3, 2), margin=4, caption="Épave de navire marchand : grande coque en bois échouée et penchée, côtes de la carène à nu, mât cassé, lambeaux de voile, caisses éparpillées")
def _(a):
    a.shadow(8, 90, 14, 52, 6, .15)
    pts = []
    for k in range(17):
        t = k / 16; pts.append((6 + 84 * t, 32 + 20 * math.sin(math.pi * min(1, t * 1.15)) ** .8))
    top = [(x, y, 20) for x, y in pts] + [(x, 64 - y, 24) for x, y in reversed(pts)]
    bot = [(x, 32 + (y - 32) * .3, 0) for x, y in pts] + [(x, 32 - (y - 32) * .3, 0) for x, y in reversed(pts)]
    a.poly2(hull([a.P(p) for p in top + bot]), a.grad('#7a5236', 'v', .15), sw=1.2)
    a.poly2([a.P(p) for p in top], '#4a3020', sw=1.1)
    for k in range(3, 14):
        x, y = pts[k]
        a.line3((x, y, 20), (x, 32 + (y - 32) * .3, 1), '#3b2a20', 1.4)
    for k in (5, 9, 12):
        x, y = pts[k]; a.line3((x, y - 1, 18), (x, 64 - y + 1, 22), '#a8713f', 2)
    a.pipe([(44, 32, 20), (46, 32, 48)], 1.6, '#8a5a34')
    a.poly3([(46, 33, 46), (46, 46, 40), (46, 42, 30), (46, 33, 36)], '#efe2c4', sw=.9)
    a.pipe([(60, 60, 1), (84, 54, 1)], 1.2, '#8a5a34')
    for x, y in ((14, 54), (22, 58)): a.box(x, x + 6, y, y + 6, 0, 5, '#c79a5e', 'planks_h')
    barrel(a, 72, 60)

# --------------------------------------------------------------------- personnages
def person(a, skin, top, bottom, hair, hair_style='short', beard=None, hat=None, apron=None, cape=None, items=()):
    X, Y = a.P((16, 16, 0))
    a.ell2(X + 1, Y, 7, 2.8, '#000', None, op=.2)
    if cape: a.path2(f"M{X - 6:.1f},{Y - 17:.1f} L{X - 8:.1f},{Y - 2:.1f} L{X + 8:.1f},{Y - 2:.1f} L{X + 6:.1f},{Y - 17:.1f} Z", cape, OUT, 1)
    for dx in (-2.4, 2.4):
        a.path2(f"M{X + dx - 1.7:.1f},{Y - 9:.1f} L{X + dx - 1.7:.1f},{Y - 1:.1f} L{X + dx + 1.7:.1f},{Y - 1:.1f} L{X + dx + 1.7:.1f},{Y - 9:.1f} Z", bottom, OUT, .9)
        a.ell2(X + dx, Y - .8, 2.2, 1.3, '#3b2a20', OUT, .7)
    a.path2(f"M{X - 5:.1f},{Y - 18:.1f} Q{X:.1f},{Y - 20:.1f} {X + 5:.1f},{Y - 18:.1f} L{X + 6:.1f},{Y - 8:.1f} L{X - 6:.1f},{Y - 8:.1f} Z", a.grad(top, 'h', .12), OUT, 1)
    if apron: a.path2(f"M{X - 3.5:.1f},{Y - 15:.1f} L{X + 3.5:.1f},{Y - 15:.1f} L{X + 4:.1f},{Y - 6:.1f} L{X - 4:.1f},{Y - 6:.1f} Z", apron, OUT, .8)
    a.line2((X - 5.8, Y - 10), (X + 5.8, Y - 10), '#5a3a22', 1.1)
    for dx in (-6.6, 6.6):
        a.path2(f"M{X + dx - 1.4:.1f},{Y - 17.5:.1f} L{X + dx * 1.08 - 1.3:.1f},{Y - 10.5:.1f} L{X + dx * 1.08 + 1.3:.1f},{Y - 10.5:.1f} L{X + dx + 1.4:.1f},{Y - 17.5:.1f} Z", shade(top, -.08), OUT, .9)
        a.circ2(X + dx * 1.08, Y - 9.8, 1.4, skin, OUT, .7)
    hy = Y - 24.5
    if hair_style == 'long': a.path2(f"M{X - 6.5:.1f},{hy:.1f} L{X - 7:.1f},{hy + 10:.1f} L{X + 7:.1f},{hy + 10:.1f} L{X + 6.5:.1f},{hy:.1f} Z", hair, OUT, .9)
    a.circ2(X, hy, 6.2, a.rgrad(skin), OUT, 1)
    for dx in (-2.2, 2.2): a.ell2(X + dx, hy + .6, .7, 1, '#2a1a14', None)
    a.ell2(X - 3.6, hy + 2.4, 1.1, .6, '#f08a7a', None, op=.6); a.ell2(X + 3.6, hy + 2.4, 1.1, .6, '#f08a7a', None, op=.6)
    if beard: a.path2(f"M{X - 5:.1f},{hy + 1.5:.1f} Q{X:.1f},{hy + 10:.1f} {X + 5:.1f},{hy + 1.5:.1f} Q{X:.1f},{hy + 4.5:.1f} {X - 5:.1f},{hy + 1.5:.1f} Z", beard, OUT, .8)
    if hair_style in ('short', 'long', 'bun'):
        a.path2(f"M{X - 6.3:.1f},{hy + 1:.1f} Q{X - 7:.1f},{hy - 7.5:.1f} {X:.1f},{hy - 6.6:.1f} Q{X + 7:.1f},{hy - 7.5:.1f} {X + 6.3:.1f},{hy + 1:.1f} Q{X + 2:.1f},{hy - 3.5:.1f} {X - 6.3:.1f},{hy + 1:.1f} Z", hair, OUT, .9)
    if hair_style == 'bun': a.circ2(X, hy - 7, 2.6, hair, OUT, .9)
    if hat: hat(a, X, hy)
    for it in items: it(a, X, Y)

def tool(col, pts, sw=1.4):
    def f(a, X, Y): a.pline2([(X + dx, Y + dy) for dx, dy in pts], OUT, sw + 1); a.pline2([(X + dx, Y + dy) for dx, dy in pts], col, sw)
    return f

def C(aid, caption): return asset(aid, 'characters', fp=(1, 1), margin=4, caption=caption, anchor_note="pieds au centre de la tuile")
SK1, SK2, SK3 = '#f2c7a0', '#d9a07a', '#a8714e'

@C('char_blacksmith', "Forgeron : homme costaud, barbe brune, tablier en cuir sur chemise grise, marteau à la main")
def _(a):
    def ham(a, X, Y):
        tool('#8a5a34', [(7, -10), (11, -17)])(a, X, Y); a.poly2([(X + 9, Y - 19), (X + 14, Y - 16.5), (X + 13, Y - 15), (X + 8, Y - 17.5)], '#59606a', OUT, .8)
    person(a, SK2, '#7d7a78', '#5a4a3a', '#5a3a22', beard='#5a3a22', apron='#8a5a34', items=(ham,))
@C('char_scholar', "Érudite : femme aux cheveux noirs en chignon, lunettes rondes, robe bleu nuit, livre ouvert à la main")
def _(a):
    def book(a, X, Y):
        a.poly2([(X + 5, Y - 13), (X + 9, Y - 14), (X + 13, Y - 13), (X + 13, Y - 9), (X + 9, Y - 10), (X + 5, Y - 9)], '#f6f0e0', OUT, .7)
        a.line2((X + 9, Y - 14), (X + 9, Y - 10), OUT, .5)
    def glasses(a, X, hy):
        for dx in (-2.2, 2.2): a.circ2(X + dx, hy + .6, 1.7, 'none', '#3a3a3e', .6)
    person(a, SK1, '#2f4a7a', '#2f4a7a', '#2a2420', 'bun', hat=glasses, items=(book,))
@C('char_merchant', "Marchande : femme souriante, foulard rouge sur la tête, gilet vert, jupe ocre, sacoche de pièces")
def _(a):
    def scarf(a, X, hy): a.path2(f"M{X - 6.6:.1f},{hy + 1:.1f} Q{X:.1f},{hy - 10:.1f} {X + 6.6:.1f},{hy + 1:.1f} L{X + 4:.1f},{hy - 2:.1f} L{X - 4:.1f},{hy - 2:.1f} Z", '#d6453a', OUT, .9)
    def bag(a, X, Y): a.circ2(X - 7.5, Y - 7, 2.6, '#c9a35a', OUT, .8); a.circ2(X - 7.5, Y - 9.6, .8, '#f2c94c', None)
    person(a, SK3, '#4f8a3a', '#d9a13b', '#3a2620', 'long', hat=scarf, items=(bag,))
@C('char_architect', "Architecte : homme en béret noir, veste moutarde, pantalon gris, rouleau de plans bleus sous le bras")
def _(a):
    def beret(a, X, hy): a.ell2(X + .5, hy - 5, 6.4, 2.6, '#2d2a28', OUT, .9, rot=-8)
    def plan(a, X, Y): a.pline2([(X - 9, Y - 15), (X - 3, Y - 11)], OUT, 3.6); a.pline2([(X - 9, Y - 15), (X - 3, Y - 11)], '#3f7fd0', 2.6)
    person(a, SK1, '#d9a13b', '#7d7a78', '#7a4a2a', hat=beret, items=(plan,))
@C('char_crier', "Crieur : homme en tunique rouge et jaune, chapeau à plume, cloche en laiton levée dans une main, parchemin dans l'autre")
def _(a):
    def hat(a, X, hy):
        a.ell2(X, hy - 4.5, 7.5, 2, '#2f4a7a', OUT, .9); a.path2(f"M{X - 4:.1f},{hy - 4.5:.1f} Q{X:.1f},{hy - 11:.1f} {X + 4:.1f},{hy - 4.5:.1f} Z", '#2f4a7a', OUT, .9)
        a.path2(f"M{X + 2:.1f},{hy - 7:.1f} Q{X + 9:.1f},{hy - 14:.1f} {X + 10:.1f},{hy - 12:.1f} Q{X + 7:.1f},{hy - 8:.1f} {X + 3:.1f},{hy - 6:.1f} Z", '#f3efe4', OUT, .6)
    def bell(a, X, Y):
        tool('#8a5a34', [(7, -10), (8, -16)])(a, X, Y); a.path2(f"M{X + 5.5:.1f},{Y - 16:.1f} Q{X + 8:.1f},{Y - 23:.1f} {X + 10.5:.1f},{Y - 16:.1f} Z", BRASS, OUT, .8)
    def scroll(a, X, Y): a.poly2([(X - 10, Y - 13), (X - 6, Y - 13), (X - 6, Y - 7), (X - 10, Y - 7)], '#f3e8d0', OUT, .6)
    person(a, SK2, '#d6453a', '#e0a22b', '#3a2620', hat=hat, items=(bell, scroll))
@C('char_cartographer', "Cartographe : jeune homme aux cheveux roux, cape brune de voyage, chemise blanche, longue-vue en laiton et carte dépliée")
def _(a):
    def spy(a, X, Y): tool(BRASS, [(6, -10), (12, -17)], 1.8)(a, X, Y)
    def mp(a, X, Y):
        a.poly2([(X - 12, Y - 13), (X - 5, Y - 14), (X - 5, Y - 7), (X - 12, Y - 6)], '#ecd9a8', OUT, .6)
        a.pline2([(X - 11, Y - 10), (X - 8, Y - 12), (X - 6, Y - 9)], '#b8503a', .5)
    person(a, SK1, '#f3efe4', '#6b5a48', '#c0602f', cape='#7a5236', items=(spy, mp))
@C('char_guard', "Gardien : homme en casque de fer et cotte bleue, cape rouge, lance à la main, air sérieux")
def _(a):
    def helm(a, X, hy):
        a.path2(f"M{X - 6.8:.1f},{hy + .5:.1f} Q{X - 7:.1f},{hy - 9:.1f} {X:.1f},{hy - 8.5:.1f} Q{X + 7:.1f},{hy - 9:.1f} {X + 6.8:.1f},{hy + .5:.1f} Z", a.rgrad('#9aa3ad'), OUT, .9)
        a.line2((X, hy - 8), (X, hy + .3), '#59606a', .8)
    def spear(a, X, Y):
        tool('#8a5a34', [(8, -1), (8, -30)], 1.1)(a, X, Y); a.poly2([(X + 6.5, Y - 30), (X + 8, Y - 35), (X + 9.5, Y - 30)], '#c7ccd2', OUT, .7)
    person(a, SK2, '#3f6fae', '#5a4a3a', '#3a2620', 'none', hat=helm, cape='#b8402e', items=(spear,))
@C('char_nomad', "Nomade : personne en capuche et longue robe sable, écharpe turquoise, bâton de marche, sac en bandoulière")
def _(a):
    def hood(a, X, hy): a.path2(f"M{X - 7.5:.1f},{hy + 4:.1f} Q{X - 8:.1f},{hy - 9:.1f} {X:.1f},{hy - 8.5:.1f} Q{X + 8:.1f},{hy - 9:.1f} {X + 7.5:.1f},{hy + 4:.1f} L{X + 5.5:.1f},{hy + 3:.1f} Q{X:.1f},{hy - 6:.1f} {X - 5.5:.1f},{hy + 3:.1f} Z", '#c9a86a', OUT, .9)
    def staff(a, X, Y): tool('#7a4a2a', [(-8, -1), (-9, -30)], 1.3)(a, X, Y)
    def scarf(a, X, Y): a.path2(f"M{X - 5:.1f},{Y - 18.5:.1f} Q{X:.1f},{Y - 15:.1f} {X + 5:.1f},{Y - 18.5:.1f} L{X + 3:.1f},{Y - 13:.1f} Z", '#2fa8a0', OUT, .7)
    person(a, SK3, '#d9bf8a', '#c9a86a', '#2a2420', 'none', hat=hood, items=(staff, scarf))
@C('char_ferryman', "Passeur : vieil homme au chapeau de paille, barbe blanche, chemise rayée bleu et blanc, longue rame sur l'épaule")
def _(a):
    def straw(a, X, hy):
        a.ell2(X, hy - 4, 9, 2.4, '#e6c56e', OUT, .9); a.path2(f"M{X - 4.5:.1f},{hy - 4:.1f} Q{X:.1f},{hy - 10:.1f} {X + 4.5:.1f},{hy - 4:.1f} Z", '#e6c56e', OUT, .9)
    def oar(a, X, Y):
        tool('#c79a5e', [(-9, -4), (9, -26)], 1.2)(a, X, Y)
        a.poly2([(X + 7, Y - 25), (X + 12, Y - 31), (X + 14, Y - 29), (X + 9, Y - 23)], '#c79a5e', OUT, .8)
    person(a, SK1, '#5f8fd0', '#3a3f4a', '#e8e4dc', 'none', beard='#f3efe4', hat=straw, items=(oar,))
@C('char_captain', "Capitaine : homme au tricorne noir à galon doré, longue veste bleu marine à boutons dorés, barbe noire, sabre au côté")
def _(a):
    def tri(a, X, hy):
        a.path2(f"M{X - 9:.1f},{hy - 3:.1f} Q{X:.1f},{hy - 14:.1f} {X + 9:.1f},{hy - 3:.1f} Q{X:.1f},{hy - 6:.1f} {X - 9:.1f},{hy - 3:.1f} Z", '#22232a', OUT, .9)
        a.path2(f"M{X - 8:.1f},{hy - 3.5:.1f} Q{X:.1f},{hy - 6.5:.1f} {X + 8:.1f},{hy - 3.5:.1f}", 'none', BRASS, .8)
    def sword(a, X, Y): tool('#c7ccd2', [(-6, -9), (-9, -1)], 1)(a, X, Y)
    def btn(a, X, Y):
        for k in range(3): a.circ2(X + 1.5, Y - 16 + k * 3, .6, BRASS, None)
    person(a, SK2, '#1f3a6a', '#22232a', '#22232a', beard='#22232a', hat=tri, items=(sword, btn))
