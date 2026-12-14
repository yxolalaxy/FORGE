from engine import *

WOOD, WOOD_D, STONE = '#b5804a', '#8a5a34', '#c2b8a3'
IRON, STEEL, COPPER, BRONZE, TIN, BRASS = '#6d727a', '#9fb0c2', '#d9823b', '#b8863b', '#cfd6dc', '#dba43c'

def I(aid, caption, cat='icons', **kw): return asset(aid, cat, 'icon', caption=caption, **kw)

# --- primitives 2D (coordonnées écran, icône ~56 unités) ---------------------------
def sh(a, pts, col, sw=1.6, g='d', amt=.14):
    a.poly2(pts, a.grad(col, g, amt), sw=sw)
def pth(a, d, col, bbox, sw=1.6, g='d', amt=.14):
    a.path2(d, a.grad(col, g, amt) if col != 'none' else 'none', OUT, sw, bbox=bbox)
def hl(a, pts, col='#ffffff', w=1.4, op=.5): a.pline2(pts, col, w, op, track=False)
def gear2(a, cx, cy, r, n, col, hole=.35, sw=1.6, tooth=None):
    tooth = tooth or r * .22; pts = []
    for k in range(n * 4):
        t = 2 * math.pi * k / (n * 4); rr = r + tooth if k % 4 in (1, 2) else r
        pts.append((cx + rr * math.cos(t), cy + rr * math.sin(t)))
    sh(a, pts, col, sw)
    a.circ2(cx, cy, r * .72, 'none', shade(col, -.3), .8)
    if hole: a.circ2(cx, cy, r * hole, '#3b2a20', OUT, sw * .8)
def lump(a, cx, cy, r, col, seed=0, n=9, sw=1.5):
    R = random.Random(seed); pts = []
    for k in range(n):
        t = 2 * math.pi * k / n; rr = r * R.uniform(.78, 1.05)
        pts.append((cx + rr * math.cos(t), cy + rr * math.sin(t) * .82))
    sh(a, pts, col, sw, 'd', .18)
    hl(a, [pts[5], pts[6]], shade(col, .5), 1.2, .6)
def heap(a, col, specks=None):
    a.ell2(28, 46, 22, 6, '#000', None, op=.15)
    pth(a, "M6,46 Q10,36 18,28 Q26,18 32,20 Q40,24 46,34 Q50,42 50,46 Q28,52 6,46 Z", col, [(6, 18), (50, 52)], g='h', amt=.16)
    hl(a, [(16, 32), (24, 23)], shade(col, .55), 1.5, .5)
    if specks:
        R = random.Random(col)
        for _ in range(9): a.circ2(R.uniform(14, 44), R.uniform(30, 46), R.uniform(.6, 1.3), R.choice(specks), None)
def ingot(a, col, rough=False):
    # lingot trapézoïdal en iso
    a.solid([[(0, 0, 0), (34, 0, 0), (34, 16, 0), (0, 16, 0)], [(3, 3, 10), (31, 3, 10), (31, 13, 10), (3, 13, 10)],
             [(0, 0, 0), (34, 0, 0), (31, 3, 10), (3, 3, 10)], [(34, 0, 0), (34, 16, 0), (31, 13, 10), (31, 3, 10)],
             [(34, 16, 0), (0, 16, 0), (3, 13, 10), (31, 13, 10)], [(0, 16, 0), (0, 0, 0), (3, 3, 10), (3, 13, 10)]], col, None, 'dots' if rough else None, sw=1.5)
    if not rough: a.line3((6, 11, 10.1), (20, 11, 10.1), '#ffffff', 1.3, .55)
def stack2(a, col, pat=None, top=None, n=2, dims=(30, 14, 8)):
    w, d, h = dims
    for k in range(n):
        a.box(0, w, k * 1.5, d + k * 1.5, k * h, (k + 1) * h, col, pat, top or pat, sw=1.5)
def logs(a, col='#9c6a3c', cap='#e2bd86'):
    for (y, z) in ((0, 6), (12, 6), (6, 16)):
        a.cyl((0, y, z), 'x', 6, 34, col, capcol=cap, sw=1.5)
        X, Y = a.P((34, y, z), False); a.ell2(X, Y, 3, 3, 'none', shade(cap, -.25), .7)
def coil(a, col):
    a.cyl((0, 0, 14), 'y', 14, 22, col, bands=[2 + 2 * k for k in range(10)], sw=1.5)
    X, Y = a.P((0, 22, 14), False)
    a.circ2(X, Y, 5, '#8a5a34', OUT, 1.2)
    a.pline2([(X + 13, Y - 2), (X + 20, Y + 6), (X + 18, Y + 12)], OUT, 3.2, track=True); a.pline2([(X + 13, Y - 2), (X + 20, Y + 6), (X + 18, Y + 12)], col, 2)
def wheel_icon(a, col, rim=None):
    a.wheel((0, 0, 0), 'y', 22, 5, col, spokes=8, rim=4)
    if rim:
        pts = [a.P(p) for p in a._ring((0, 0, 0), 'y', 22.5, 5)]
        a.poly2(pts, 'none', OUT, 4.2); a.poly2(pts, 'none', rim, 2.6)

# --------------------------------------------------------------------- artisanat
@I('wood', "Bois : trois rondins de bois brun empilés, extrémités claires avec cernes")
def _(a): logs(a)
@I('clay', "Argile : motte d'argile orange-rouge lisse et humide")
def _(a):
    a.ell2(28, 46, 20, 5, '#000', None, op=.15)
    pth(a, "M8,44 Q6,30 18,24 Q30,16 42,24 Q52,32 48,44 Q28,50 8,44 Z", '#c0623f', [(6, 16), (52, 50)], amt=.18)
    hl(a, [(16, 30), (24, 24)], '#ffd0b5', 1.6, .6); a.path2("M22,38 Q28,34 36,38", 'none', '#8f4129', 1)
@I('plank', "Planche : deux planches de bois clair rabotées, empilées")
def _(a): stack2(a, '#d9a868', 'planks_h', 'planks_h', 2, (40, 12, 4))
@I('axe', "Hache : manche en bois en diagonale, lame en fer grise à tranchant brillant")
def _(a):
    a.pline2([(14, 52), (40, 10)], OUT, 6.5); a.pline2([(14, 52), (40, 10)], WOOD, 4.5)
    sh(a, [(34, 8), (50, 4), (54, 18), (46, 28), (36, 20)], '#8a9099')
    hl(a, [(50, 6), (53, 17)], '#ffffff', 1.6, .7)
@I('peg', "Cheville : deux chevilles en bois cylindriques, une debout et une couchée")
def _(a):
    a.cyl((0, 0, 0), 'z', 4, 22, '#d9a868', capcol='#f0cc94', sw=1.4)
    a.cyl((8, 10, 4), 'x', 4, 22, '#c79a5e', capcol='#f0cc94', sw=1.4)
@I('ashes', "Cendres : petit tas de cendre grise avec quelques braises orange")
def _(a): heap(a, '#9a968f', ['#ff8a3a', '#ffc36b', '#5a5753'])
@I('lime', "Chaux : tas de poudre blanche crayeuse")
def _(a): heap(a, '#eeebe2', ['#d6d1c4'])
@I('mudbrick', "Brique crue : brique beige-brun mate en terre séchée, brins de paille visibles")
def _(a):
    a.box(0, 34, 0, 18, 0, 10, '#c4a27a', 'dots', 'dots', sw=1.5)
    for x, y in ((6, 4), (14, 10), (24, 6)): a.line3((x, y, 10.1), (x + 5, y + 2, 10.1), '#e6cf7a', .9)
@I('fired_brick', "Brique cuite : brique rouge-orangé nette aux arêtes vives")
def _(a): a.box(0, 34, 0, 16, 0, 10, '#c9643b', None, None, sw=1.5)
@I('cut_stone', "Pierre taillée : bloc de pierre claire parfaitement équarri avec traces de ciseau")
def _(a):
    a.box(0, 26, 0, 26, 0, 20, '#ddd3c0', None, None, sw=1.5)
    for k in range(4): a.line3((4 + k * 5, 26, 4), (6 + k * 5, 26, 16), '#b8ad97', .8)
@I('millstone', "Meule : disque de pierre grise épais avec trou carré au centre et rainures")
def _(a):
    a.cyl((0, 0, 0), 'z', 22, 9, '#a9a49a', sw=1.5)
    X, Y = a.P((0, 0, 9), False)
    for k in range(6):
        t = 2 * math.pi * k / 6; a.line2((X + 8 * math.cos(t) * 1.41, Y + 8 * math.sin(t) * .7), (X + 26 * math.cos(t), Y + 13 * math.sin(t)), '#7d786e', 1)
    a.poly2([(X - 4, Y), (X, Y - 2), (X + 4, Y), (X, Y + 2)], '#3b2a20', OUT, 1)
@I('sand', "Sable : tas de sable jaune clair fin")
def _(a): heap(a, '#e6cf93', ['#c9b07a'])
@I('roof_tile', "Tuile : tuile en terre cuite incurvée (demi-cylindre) orange")
def _(a):
    pth(a, "M8,42 L38,12 Q46,14 50,22 L20,52 Q12,50 8,42 Z", '#d06a3a', [(8, 12), (50, 52)])
    a.path2("M20,52 Q12,50 8,42 Q14,40 20,52 Z", '#a8482a', OUT, 1.2)
    hl(a, [(14, 40), (40, 14)], '#ffc49a', 1.6, .55)
@I('amphora', "Amphore : grande jarre en terre cuite à deux anses, col étroit, frise sombre")
def _(a):
    pth(a, "M24,8 L32,8 L32,14 Q44,20 42,34 Q40,46 28,54 Q16,46 14,34 Q12,20 24,14 Z", '#c9703f', [(12, 8), (44, 54)], g='h', amt=.2)
    for d in ("M24,14 Q14,12 17,24", "M32,14 Q42,12 39,24"): a.path2(d, 'none', OUT, 3.4); a.path2(d, 'none', '#c9703f', 2)
    a.path2("M15,30 Q28,34 41,30", 'none', '#5a2a18', 1.6)
    hl(a, [(20, 22), (19, 36)], '#ffd0a8', 1.8, .5)
@I('mortar', "Mortier : seau en bois rempli de mortier gris pâteux, truelle plantée dedans")
def _(a):
    a.cyl((0, 0, 0), 'z', 13, 16, WOOD, bands=(3, 12), sw=1.5)
    X, Y = a.P((0, 0, 15.5), False); a.ell2(X, Y, 16, 8, '#a9a49a', OUT, 1)
    a.poly2([(X + 2, Y - 2), (X + 12, Y - 10), (X + 16, Y - 4), (X + 6, Y + 1)], '#c7ccd2', OUT, 1.2)
    a.pline2([(X + 14, Y - 8), (X + 20, Y - 18)], OUT, 4); a.pline2([(X + 14, Y - 8), (X + 20, Y - 18)], WOOD, 2.4)
@I('potash', "Potasse : pot en terre ouvert rempli de cristaux blancs-gris")
def _(a):
    a.cyl((0, 0, 0), 'z', 12, 14, '#a8734e', bands=(10,), sw=1.5)
    X, Y = a.P((0, 0, 14), False); a.ell2(X, Y, 16, 8, '#e9e6dc', OUT, 1)
    for dx, dy in ((-5, -1), (3, -3), (6, 2), (-1, 3)): a.poly2([(X + dx - 2, Y + dy), (X + dx, Y + dy - 3), (X + dx + 2, Y + dy)], '#ffffff', OUT, .6)
@I('wheel', "Roue : roue en bois à huit rayons, moyeu central")
def _(a): wheel_icon(a, WOOD)
@I('cart', "Charrette : petite charrette en planches sur deux roues en bois, brancards à l'avant")
def _(a):
    a.wheel((6, -1, 9), 'y', 9, 2, WOOD_D, spokes=6)
    a.box(0, 34, 0, 20, 10, 20, WOOD, 'planks_h', 'planks_v', sw=1.4)
    a.box(2, 32, 2, 18, 19.9, 20, '#5a3a22', sw=.6)
    for y in (3, 17): a.pipe([(34, y, 12), (48, y, 8)], 1.2, WOOD_D)
    a.wheel((14, 20, 9), 'y', 9, 2, WOOD_D, spokes=6)
@I('glass', "Verre : plaque de verre bleu clair transparente avec reflets blancs")
def _(a):
    a.face([(0, 0, 0), (34, 0, 0), (34, 0, 28), (0, 0, 28)], '#a8def0', n=(0, 1, 0), sw=1.5)
    a.face([(34, 0, 0), (34, 2, 0), (34, 2, 28), (34, 0, 28)], '#6fb3cc', n=(1, 0, 0), sw=1.2, hl=False)
    for t in (6, 13): a.line3((t, 0, 4), (t + 10, 0, 24), '#ffffff', 1.6, .7)
@I('bottle', "Bouteille : bouteille en verre vert transparent avec bouchon de liège et reflet")
def _(a):
    pth(a, "M24,6 L32,6 L32,18 Q42,24 42,32 L42,52 Q28,56 14,52 L14,32 Q14,24 24,18 Z", '#6fbf8a', [(14, 6), (42, 56)], g='h', amt=.22)
    a.poly2([(23, 2), (33, 2), (33, 8), (23, 8)], '#c49a62', OUT, 1.3)
    hl(a, [(19, 32), (19, 48)], '#ffffff', 2, .6)

# --------------------------------------------------------------------- fer
@I('iron_pickaxe', "Pioche en fer : manche en bois diagonal, tête de pioche en fer gris à deux pointes")
def _(a):
    a.pline2([(14, 54), (36, 14)], OUT, 6.5); a.pline2([(14, 54), (36, 14)], WOOD, 4.5)
    pth(a, "M10,16 Q34,0 56,18 Q34,10 10,16 Z", '#8a9099', [(10, 4), (56, 18)])
    a.circ2(35, 11, 3, '#6d727a', OUT, 1)
@I('iron_ore', "Minerai de fer : morceau de roche gris foncé avec taches rouille")
def _(a):
    lump(a, 28, 30, 20, '#6d6a68', 1)
    for x, y, r in ((22, 26, 4), (34, 34, 3.5), (30, 22, 2.5), (18, 36, 2.6)): a.circ2(x, y, r, '#b5552e', OUT, .8)
@I('copper_ore', "Minerai de cuivre : morceau de roche grise avec éclats orange cuivré et taches vert-de-gris")
def _(a):
    lump(a, 28, 30, 20, '#86837d', 2)
    for x, y, r, c in ((22, 26, 4, COPPER), (34, 34, 3.5, COPPER), (31, 22, 2.6, '#4fb39a'), (18, 36, 2.6, '#4fb39a')): a.circ2(x, y, r, c, OUT, .8)
@I('copper', "Cuivre : lingot de cuivre orange brillant")
def _(a): ingot(a, COPPER)
@I('cast_iron', "Fonte : lingot de fonte gris foncé à surface rugueuse")
def _(a): ingot(a, '#5d6168', True)
@I('steel', "Acier : lingot d'acier gris-bleu clair très brillant")
def _(a): ingot(a, STEEL)
@I('nail', "Clou : trois clous en fer gris, tête plate, en éventail")
def _(a):
    for x0, y0, x1, y1 in ((14, 10, 22, 50), (28, 8, 28, 50), (42, 10, 34, 50)):
        a.pline2([(x0, y0), (x1, y1)], OUT, 4.4); a.pline2([(x0, y0), (x1, y1)], '#9aa1aa', 2.6)
        a.ell2(x0, y0, 4.5, 1.8, '#b3bac2', OUT, 1.1)
@I('gear', "Engrenage : roue dentée en fer gris avec trou central")
def _(a): gear2(a, 28, 28, 20, 10, '#8f98a3')
@I('copper_wire', "Fil de cuivre : bobine enroulée de fil de cuivre orange, bout de fil qui dépasse")
def _(a): coil(a, COPPER)
@I('peat', "Tourbe : deux briques de tourbe brun très foncé fibreuses, empilées")
def _(a): stack2(a, '#4a3426', 'dots', 'dots', 2, (30, 14, 9))
@I('iron_bloom', "Loupe de fer : masse spongieuse gris-noir encore rougeoyante par endroits")
def _(a):
    lump(a, 28, 30, 20, '#55514e', 4, 12)
    R = random.Random(3)
    for _ in range(10): a.circ2(R.uniform(14, 42), R.uniform(20, 40), R.uniform(1, 2.4), R.choice(['#2e2b29', '#2e2b29', '#ff8a3a']), None)
@I('slag', "Scorie : morceaux vitreux noir-violacé irréguliers")
def _(a):
    for (x, y, r, s) in ((20, 34, 13, 5), (36, 30, 11, 6), (28, 22, 9, 7)): lump(a, x, y, r, '#3a3242', s, 7)
@I('wrought_iron', "Fer forgé : barre de fer épaisse gris foncé avec marques de martelage")
def _(a):
    a.box(0, 40, 0, 9, 0, 8, '#62666d', 'dots', 'dots', sw=1.5)
@I('iron_rod', "Tige de fer : trois longues tiges rondes en fer gris")
def _(a):
    for y, z in ((0, 3), (7, 3), (3.5, 9)): a.cyl((0, y, z), 'x', 3, 42, '#8f98a3', sw=1.3)
@I('iron_plate', "Plaque de fer : plaque de fer grise plate avec rivets aux coins")
def _(a):
    a.box(0, 34, 0, 26, 0, 3, '#8f98a3', None, None, sw=1.5)
    for x, y in ((3, 3), (31, 3), (31, 23), (3, 23)): a.bolt((x, y, 3), 1.2, '#59606a')
@I('chain', "Chaîne : quatre maillons de chaîne en fer gris entrelacés en diagonale")
def _(a):
    for k in range(4):
        x, y = 12 + k * 10, 44 - k * 10
        a.ell2(x, y, 8, 4.6, 'none', OUT, 4.4, rot=-45); a.ell2(x, y, 8, 4.6, 'none', '#9aa1aa', 2.6, rot=-45)
        a._b(x - 9, y - 9); a._b(x + 9, y + 9)
@I('iron_wire', "Fil de fer : bobine de fil de fer gris enroulé")
def _(a): coil(a, '#a7aeb6')
@I('tin', "Étain : lingot d'étain blanc argenté mat")
def _(a): ingot(a, TIN)
@I('bronze', "Bronze : lingot de bronze brun doré")
def _(a): ingot(a, BRONZE)
@I('bell', "Cloche : cloche en bronze doré avec battant et anneau de suspension")
def _(a):
    a.circ2(28, 8, 4, 'none', OUT, 3.4); a.circ2(28, 8, 4, 'none', BRONZE, 2)
    pth(a, "M18,16 Q28,8 38,16 Q40,32 48,44 Q28,50 8,44 Q16,32 18,16 Z", BRONZE, [(8, 8), (48, 50)], g='h', amt=.22)
    a.circ2(28, 48, 4, '#6d5a3a', OUT, 1.2); hl(a, [(20, 22), (16, 38)], '#ffe9b0', 2, .55)
@I('rimmed_wheel', "Roue cerclée : roue en bois à rayons avec cercle de fer gris autour de la jante")
def _(a): wheel_icon(a, WOOD, rim='#7d848d')
@I('plowshare', "Soc de charrue : lame de fer triangulaire courbée avec trous de fixation")
def _(a):
    pth(a, "M8,44 L46,8 Q52,26 44,40 Q30,50 8,44 Z", '#7d848d', [(8, 8), (52, 50)])
    for x, y in ((34, 26), (40, 20)): a.circ2(x, y, 2, '#3b2a20', OUT, .8)
    hl(a, [(12, 42), (44, 12)], '#ffffff', 1.6, .55)
@I('hinge', "Charnière : deux plaques de fer articulées autour d'un axe, trous de vis")
def _(a):
    sh(a, [(6, 14), (26, 14), (26, 44), (6, 44)], '#8f98a3'); sh(a, [(30, 14), (50, 14), (50, 44), (30, 44)], '#7d848d')
    a.poly2([(25, 10), (31, 10), (31, 48), (25, 48)], a.grad('#a7aeb6', 'h'), OUT, 1.4)
    for x in (14, 42):
        for y in (21, 37): a.circ2(x, y, 2, '#3b2a20', OUT, .7)
@I('lock', "Serrure : cadenas en fer gris avec anse arrondie et trou de serrure")
def _(a):
    a.path2("M18,28 L18,18 Q18,6 28,6 Q38,6 38,18 L38,28", 'none', OUT, 6, bbox=[(15, 4), (41, 28)]); a.path2("M18,28 L18,18 Q18,6 28,6 Q38,6 38,18 L38,28", 'none', '#9aa1aa', 4)
    sh(a, [(10, 26), (46, 26), (46, 52), (10, 52)], BRASS)
    a.circ2(28, 36, 3, '#3b2a20', None); a.poly2([(26.5, 37), (29.5, 37), (30, 45), (26, 45)], '#3b2a20', None)
@I('anchor', "Ancre : ancre de marine en fer gris foncé avec anneau, jas et deux pattes")
def _(a):
    a.circ2(28, 8, 4, 'none', OUT, 3.6); a.circ2(28, 8, 4, 'none', '#6d727a', 2.2)
    for pts in ([(28, 12), (28, 48)], [(18, 18), (38, 18)]):
        a.pline2(pts, OUT, 5.4); a.pline2(pts, '#6d727a', 3.6)
    d = "M8,34 Q12,52 28,50 Q44,52 48,34"
    a.path2(d, 'none', OUT, 5.4, bbox=[(6, 32), (50, 52)]); a.path2(d, 'none', '#6d727a', 3.6)
    for x, s in ((8, -1), (48, 1)): a.poly2([(x - 4, 36), (x, 28), (x + 4, 36)], '#6d727a', OUT, 1.2)

# --------------------------------------------------------------------- existants
@I('stone', "Pierre : bloc de pierre beige brute, arêtes irrégulières")
def _(a): lump(a, 28, 30, 20, '#d8ccb4', 9, 8)
@I('coal', "Charbon de bois : morceaux de charbon noir mat aux reflets bleutés")
def _(a):
    for (x, y, r, s) in ((20, 34, 12, 1), (36, 32, 11, 2), (28, 22, 10, 3)): lump(a, x, y, r, '#2d2c30', s, 7)
@I('brick', "Brique : brique rouge-orangé (même visuel que fired_brick)")
def _(a): a.box(0, 34, 0, 16, 0, 10, '#c9643b', None, None, sw=1.5)

# --------------------------------------------------------------------- collection
def CI(aid, cap, **k): return I(aid, cap, 'collection', **k)
@CI('coll_flint_biface', "Biface en silex : pierre taillée en forme de goutte, facettes grises et beiges")
def _(a):
    pts = [(28, 4), (40, 20), (42, 36), (34, 52), (22, 52), (14, 36), (16, 20)]
    sh(a, pts, '#a59a8a')
    for p, q in (((28, 4), (26, 26)), ((40, 20), (26, 26)), ((16, 20), (26, 26)), ((26, 26), (28, 52)), ((42, 36), (28, 40)), ((14, 36), (28, 40))):
        a.line2(p, q, '#6f655a', 1)
@CI('coll_ammonite', "Ammonite fossile : coquille fossile enroulée en spirale, beige avec côtes")
def _(a):
    a.circ2(28, 28, 22, a.rgrad('#d9c39a'), OUT, 1.6)
    pts = [(28 + 1.6 * t * math.cos(t * 1.0), 28 + 1.6 * t * math.sin(t * 1.0)) for t in [k * .25 for k in range(1, 54)]]
    a.pline2(pts, '#8f7650', 1.4)
    for k in range(20):
        t = 2 * math.pi * k / 20; a.line2((28 + 16 * math.cos(t), 28 + 16 * math.sin(t)), (28 + 21 * math.cos(t), 28 + 21 * math.sin(t)), '#a88d60', .9)
@CI('coll_amber', "Ambre avec insecte : goutte d'ambre orange translucide contenant un petit insecte")
def _(a):
    pth(a, "M28,4 Q46,26 44,38 Q40,52 28,52 Q16,52 12,38 Q10,26 28,4 Z", '#f0a030', [(10, 4), (46, 52)], g='h', amt=.2)
    a.ell2(28, 36, 2.4, 4, '#4a2a14', None)
    for dy in (-2, 0, 2): a.line2((25, 36 + dy), (22, 34 + dy), '#4a2a14', .6); a.line2((31, 36 + dy), (34, 34 + dy), '#4a2a14', .6)
    a.ell2(25, 31, 3, 1.4, '#ffffff', None, op=.5, rot=-30); a.ell2(31, 31, 3, 1.4, '#ffffff', None, op=.5, rot=30)
    hl(a, [(20, 24), (17, 36)], '#fff0c0', 2, .6)
@CI('coll_pottery_shard', "Tesson de poterie : fragment de céramique orange aux bords cassés, frise noire peinte")
def _(a):
    sh(a, [(8, 20), (30, 8), (48, 16), (44, 34), (50, 44), (26, 50), (12, 40)], '#c9703f')
    a.pline2([(10, 30), (20, 26), (30, 30), (40, 26), (48, 30)], '#3b2216', 1.8)
    a.pline2([(14, 38), (22, 36), (30, 40), (40, 36)], '#3b2216', 1.2)
@CI('coll_ancient_mudbrick', "Brique crue antique : vieille brique de terre beige ébréchée, empreinte de main sur le dessus")
def _(a):
    a.box(0, 34, 0, 18, 0, 10, '#b89470', 'dots', None, sw=1.5)
    X, Y = a.P((17, 9, 10), False)
    a.ell2(X, Y + 1, 4.5, 2.4, '#8f6e50', None)
    for k in range(4): a.ell2(X - 4 + k * 2.6, Y - 3, .9, 2, '#8f6e50', None, rot=-10)
@CI('coll_hunting_bow', "Arc de chasse : arc en bois courbé avec corde tendue et une flèche à plumes")
def _(a):
    d = "M14,6 Q46,28 14,52"
    a.path2(d, 'none', OUT, 5, bbox=[(12, 4), (40, 54)]); a.path2(d, 'none', WOOD, 3.2)
    a.line2((14, 6), (14, 52), '#efe2c4', .9)
    a.pline2([(6, 46), (48, 12)], OUT, 3); a.pline2([(6, 46), (48, 12)], '#c79a5e', 1.8)
    a.poly2([(48, 12), (42, 13), (46, 17)], '#8f98a3', OUT, .8); a.poly2([(6, 46), (5, 40), (10, 43)], '#d6453a', OUT, .8)
@CI('coll_stone_anchor', "Ancre de pierre : pierre plate grise percée d'un trou avec une corde nouée")
def _(a):
    sh(a, [(10, 22), (30, 12), (48, 24), (46, 46), (24, 52), (8, 40)], '#8f8d88', g='d', amt=.18)
    a.circ2(28, 26, 5, '#3b2a20', OUT, 1.2)
    a.path2("M28,21 Q30,8 40,4", 'none', OUT, 4, bbox=[(26, 2), (42, 22)]); a.path2("M28,21 Q30,8 40,4", 'none', '#c9a86a', 2.4)
@CI('coll_iron_meteorite', "Météorite ferreuse : bloc métallique sombre criblé d'alvéoles, reflets argentés")
def _(a):
    lump(a, 28, 30, 21, '#4d4b4f', 11, 11)
    R = random.Random(5)
    for _ in range(8): a.circ2(R.uniform(16, 40), R.uniform(20, 40), R.uniform(1.4, 2.6), '#2c2a2e', None)
    hl(a, [(18, 22), (26, 16)], '#d8dde2', 2, .7)
@CI('coll_hematite', "Hématite : grappe de boules arrondies noir-rouge à l'éclat métallique")
def _(a):
    for x, y, r in ((20, 34, 10), (34, 34, 10), (27, 24, 10), (40, 24, 7), (14, 24, 7)):
        a.circ2(x, y, r, a.rgrad('#5a2a2a'), OUT, 1.3); a.circ2(x - r * .35, y - r * .4, r * .25, '#c9b0b0', None, op=.7)
@CI('coll_lodestone', "Pierre d'aimant : pierre noire avec plusieurs clous en fer collés dessus")
def _(a):
    lump(a, 28, 32, 19, '#2f2e33', 12, 9)
    for x0, y0, x1, y1 in ((18, 18, 12, 6), (30, 14, 32, 2), (40, 22, 50, 14)):
        a.pline2([(x0, y0), (x1, y1)], OUT, 3.4); a.pline2([(x0, y0), (x1, y1)], '#9aa1aa', 2)
        a.circ2(x1, y1, 2, '#b3bac2', OUT, .8)
@CI('coll_malachite', "Malachite : pierre verte polie à bandes concentriques vert clair et vert foncé")
def _(a):
    lump(a, 28, 30, 20, '#2f9a5f', 13, 10)
    for r, c in ((14, '#1f7a4a'), (10, '#5fc48a'), (6, '#1f7a4a'), (3, '#8fe0b0')):
        a.ell2(30, 30, r, r * .7, 'none', c, 1.6)
@CI('coll_oxhide_ingot', "Lingot « peau de bœuf » : plaque de cuivre en forme de peau étirée aux quatre coins")
def _(a):
    pth(a, "M6,14 Q28,22 50,14 Q44,28 50,42 Q28,34 6,42 Q12,28 6,14 Z", COPPER, [(6, 14), (50, 42)])
    a.path2("M12,20 Q28,26 44,20", 'none', '#ffd0a0', 1.4, op=.6)
@CI('coll_forged_nail', "Clou forgé : grand clou ancien à tige carrée et tête martelée, gris foncé")
def _(a):
    a.poly2([(24, 12), (32, 12), (29, 54), (27, 54)], a.grad('#62666d', 'h'), OUT, 1.5)
    a.poly2([(16, 6), (40, 6), (38, 13), (18, 13)], a.grad('#7d848d', 'v'), OUT, 1.5)
@CI('coll_hipposandal', "Hipposandale : semelle de fer romaine pour sabot de cheval, avec crochet à l'avant et ailettes latérales")
def _(a):
    pth(a, "M14,46 Q10,20 28,14 Q46,20 42,46 Q28,52 14,46 Z", '#6d727a', [(10, 14), (46, 52)])
    a.ell2(28, 34, 7, 9, '#4a4f56', OUT, 1)
    a.path2("M26,14 Q28,2 34,6", 'none', OUT, 4, bbox=[(24, 2), (36, 16)]); a.path2("M26,14 Q28,2 34,6", 'none', '#6d727a', 2.4)
    for x in (10, 46): a.poly2([(x - 3, 30), (x + 3, 28), (x + 3, 38), (x - 3, 36)], '#6d727a', OUT, 1)
for n in range(1, 7):
    def mk(n=n):
        def f(a):
            sh(a, [(10, 6), (46, 6), (46, 50), (10, 50)], '#efe2c0', g='d', amt=.08)
            a.path2("M46,40 L36,50 L36,40 Z", '#d9c79f', OUT, 1.2)
            for y in (14, 20, 26): a.line2((15, y), (41, y), '#a8977a', 1)
            a.circ2(28, 38, 7, '#b8402e', OUT, 1.2); a.text2(28, 41.5, str(n), 10, '#f6efe0')
        return f
    CI(f'coll_page_{n}', f"Page {n} sur 6 : feuille de parchemin jauni avec lignes d'écriture et un sceau rouge marqué {n}", set='pages')(mk())
@CI('rare_rivet', "Rivet (pièce rare) : gros rivet en laiton brillant à tête bombée, entouré d'un éclat doré", rare=True)
def _(a):
    a.circ2(28, 28, 24, '#fff2b0', None, op=.35)
    a.poly2([(23, 30), (33, 30), (32, 44), (24, 44)], a.grad(BRASS, 'h', .2), OUT, 1.5)
    a.ell2(28, 45, 7, 2.4, shade(BRASS, -.2), OUT, 1.3)
    a.path2("M6,31 Q8,15 28,15 Q48,15 50,31 Q28,35 6,31 Z", a.grad(BRASS, 'd', .22), OUT, 1.6, bbox=[(6, 15), (50, 35)])
    hl(a, [(15, 25), (24, 19)], '#ffffff', 2.2, .7)
@CI('rare_epicyclic_gear', "Train épicycloïdal (pièce rare) : couronne dentée dorée avec trois satellites en acier autour d'un pignon central, éclat doré", rare=True)
def _(a):
    a.circ2(28, 28, 27, '#fff2b0', None, op=.3)
    a.circ2(28, 28, 24, a.grad(BRASS, 'd'), OUT, 1.6)
    a.circ2(28, 28, 18, '#3b2a20', OUT, 1.2)
    for k in range(3):
        t = math.pi / 2 + 2 * math.pi * k / 3
        gear2(a, 28 + 10.5 * math.cos(t), 28 + 10.5 * math.sin(t), 5.5, 8, STEEL, .3, 1.1)
    gear2(a, 28, 28, 4.5, 8, '#d9a13b', .3, 1.1)
