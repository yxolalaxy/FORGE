from engine import *

DIA = [(0, 0, 0), (32, 0, 0), (32, 32, 0), (0, 32, 0)]

def ground(a, col, var=.015):
    pp = [(0, -1), (34, 16), (0, 33), (-34, 16)]  # losange élargi de 1 px (bleed) pour éviter les joints
    a.poly2(pp, a.grad(col, 'v', var), stroke=None)
    cid = a.uid('c')
    a.add(f'<clipPath id="{cid}"><polygon points="{a.fmt(pp)}"/></clipPath><g clip-path="url(#{cid})">')
    return lambda: a.add('</g>')

def rp(a, m=2):
    return (a.rng.uniform(m, 32 - m), a.rng.uniform(m, 32 - m))

def specks(a, col, n, r=(.4, .9), f=(-.2, .18)):
    for _ in range(n):
        x, y = rp(a, 1); X, Y = a.P((x, y, 0), False)
        a.ell2(X, Y, a.rng.uniform(*r) * 1.4, a.rng.uniform(*r) * .8, shade(col, a.rng.choice(f)), None, op=.85)

def tufts(a, col, n, h=2.4):
    for _ in range(n):
        x, y = rp(a, 3); X, Y = a.P((x, y, 0), False)
        c = shade(col, a.rng.choice([-.28, -.18, .15]))
        for dx in (-1.1, 0, 1.1):
            a.line2((X + dx * .5, Y), (X + dx, Y - h * a.rng.uniform(.7, 1.1)), c, .6, .9)

def flowers(a, n, cols=('#f4f1e6', '#f2c94c', '#e86f8a', '#9db8f0')):
    for _ in range(n):
        x, y = rp(a, 3); X, Y = a.P((x, y, 0), False)
        c = a.rng.choice(cols)
        for dx, dy in ((-.7, 0), (.7, 0), (0, -.45), (0, .45)):
            a.ell2(X + dx, Y + dy, .6, .4, c, None)
        a.ell2(X, Y, .35, .25, '#e0a22b', None)

def pebbles(a, col, n, r=(.8, 1.6)):
    for _ in range(n):
        x, y = rp(a, 3); X, Y = a.P((x, y, 0), False); rr = a.rng.uniform(*r)
        a.ell2(X, Y + .3, rr * 1.3, rr * .7, '#000', None, op=.18)
        a.ell2(X, Y, rr * 1.2, rr * .7, a.rgrad(shade(col, a.rng.uniform(-.1, .1))), OUT, .45)

def ripples(a, col, n):
    for _ in range(n):
        x, y = rp(a, 4); X, Y = a.P((x, y, 0), False); w = a.rng.uniform(2, 4)
        a.pline2([(X - w, Y), (X - w / 2, Y - .5), (X, Y), (X + w / 2, Y - .5), (X + w, Y)], shade(col, .45), .55, .7, track=False)

def cracks(a, col, n):
    for _ in range(n):
        x, y = rp(a, 5); pts = []
        for _ in range(4):
            pts.append(a.P((x, y, 0), False)); x += a.rng.uniform(-3, 3); y += a.rng.uniform(-3, 3)
        a.pline2(pts, shade(col, -.35), .5, .8, track=False)

def slabs(a, col):
    for gx in range(0, 32, 11):
        for gy in range(0, 32, 11):
            j = lambda: a.rng.uniform(.6, 1.6)
            q = [(gx + j(), gy + j(), 0), (gx + 11 - j(), gy + j(), 0), (gx + 11 - j(), gy + 11 - j(), 0), (gx + j(), gy + 11 - j(), 0)]
            c = shade(col, a.rng.uniform(-.08, .1))
            a.poly2([a.P(p, False) for p in q], c, stroke=shade(col, -.35), sw=.5, track=False)

TILES = []
def tile(aid, caption):
    def d(fn):
        TILES.append(aid)
        return asset(aid, 'tiles', 'tile', caption=caption, walkable=not aid.startswith('water'))(fn)
    return d

GRASS, SAND, DIRT, WATER, DEEP = '#7fb24a', '#e6cf93', '#a67748', '#4fb3c4', '#2f7fa8'

@tile('grass', "Herbe verte unie, quelques touffes plus foncées — tuile de base de l'île")
def _(a): e = ground(a, GRASS); tufts(a, GRASS, 7); specks(a, GRASS, 10); e()
@tile('grass_2', "Herbe verte, variante plus touffue (à alterner avec grass pour casser la répétition)")
def _(a): e = ground(a, shade(GRASS, -.05)); tufts(a, GRASS, 13); specks(a, GRASS, 6); e()
@tile('grass_3', "Herbe verte claire avec trèfles, variante")
def _(a):
    e = ground(a, shade(GRASS, .05)); tufts(a, GRASS, 5); specks(a, '#5f9a3a', 14, (.6, 1.1), (-.1, .05)); e()
@tile('grass_flowers', "Herbe avec petites fleurs blanches, jaunes, roses et bleues")
def _(a): e = ground(a, GRASS); tufts(a, GRASS, 5); flowers(a, 6); e()
@tile('forest_floor', "Sol de sous-bois : herbe sombre avec feuilles mortes et brindilles, à mettre sous les arbres")
def _(a):
    e = ground(a, '#5e8a3c'); specks(a, '#b87a35', 14, (.5, 1.0), (-.1, .1)); tufts(a, '#5e8a3c', 5); e()
@tile('dirt', "Terre brune nue avec petits cailloux")
def _(a): e = ground(a, DIRT); specks(a, DIRT, 16); pebbles(a, '#b9a58a', 2, (.5, .9)); e()
@tile('path', "Chemin de terre tassée avec deux ornières, orienté nord-ouest/sud-est")
def _(a):
    e = ground(a, shade(DIRT, .12)); specks(a, DIRT, 10)
    for y in (12, 20): a.pline2([a.P((0, y, 0), False), a.P((32, y, 0), False)], shade(DIRT, -.15), 1.6, .6, track=False)
    e()
@tile('sand', "Sable clair de plage, uni")
def _(a): e = ground(a, SAND); specks(a, SAND, 14, (.3, .6)); e()
@tile('sand_2', "Sable de plage avec coquillages et petites vaguelettes de vent")
def _(a):
    e = ground(a, shade(SAND, -.03)); specks(a, SAND, 8, (.3, .6))
    for _ in range(3):
        x, y = rp(a, 5); X, Y = a.P((x, y, 0), False); a.ell2(X, Y, 1.1, .7, '#f6efe0', OUT, .4)
    ripples(a, shade(SAND, -.3), 3); e()
@tile('sand_wet', "Sable mouillé plus foncé (bord de l'eau)")
def _(a): e = ground(a, '#c9b07a'); specks(a, '#c9b07a', 10, (.3, .6)); ripples(a, '#c9b07a', 2); e()
@tile('clay', "Sol d'argile rouge-orangé craquelé (gisement d'argile)")
def _(a): e = ground(a, '#c06a45'); cracks(a, '#c06a45', 5); specks(a, '#c06a45', 8); e()
@tile('rock_ground', "Sol rocheux en dalles de pierre grise")
def _(a): e = ground(a, '#9a958c'); slabs(a, '#a19c92'); e()
@tile('gravel', "Gravier gris-beige")
def _(a): e = ground(a, '#a99d88'); specks(a, '#a99d88', 40, (.4, .8), (-.25, .2)); e()
@tile('peat', "Sol de tourbière brun très foncé, spongieux, avec flaques d'eau")
def _(a):
    e = ground(a, '#4a3426'); specks(a, '#4a3426', 10)
    for _ in range(2):
        x, y = rp(a, 8); X, Y = a.P((x, y, 0), False)
        a.ell2(X, Y, 3.5, 1.6, '#3f6f6a', shade('#3f6f6a', -.4), .4); a.line2((X - 1.5, Y - .5), (X, Y - .6), '#9fc9c0', .4)
    tufts(a, '#6b7b3a', 4); e()
@tile('water_shallow', "Eau peu profonde turquoise avec reflets (non praticable)")
def _(a): e = ground(a, WATER, .02); ripples(a, WATER, 4); e()
@tile('water_deep', "Eau profonde bleu foncé avec reflets (non praticable)")
def _(a): e = ground(a, DEEP, .02); ripples(a, DEEP, 3); e()
@tile('ore_stone', "Gisement de pierre : terre brune avec blocs de pierre beige à ras du sol (tuile)")
def _(a): e = ground(a, DIRT); specks(a, DIRT, 8); pebbles(a, '#e3d6bd', 5, (1.2, 2.3)); e()

# --- rivages : sable + eau sur un côté, un coin, ou deux côtés --------------
def wavy(a, pts):
    out = []
    for i, (x, y) in enumerate(pts):
        out.append((x, y))
    return out

def shore(a, region):
    e = ground(a, SAND); specks(a, SAND, 8, (.3, .6))
    # bande de sable mouillé puis eau
    for grow, col, op in ((2.6, '#c9b07a', 1), (0, WATER, 1)):
        pts = region(grow)
        a.poly2([a.P((x, y, 0), False) for x, y in pts], col, stroke=None, track=False)
    pts = region(0)
    a.pline2([a.P((x, y, 0), False) for x, y in pts], '#f4fbfb', 1.1, .9, track=False)
    ripples(a, WATER, 1); e()

def edge_region(side, d=12):
    def r(g):
        D = d + g; n = 9; pts = []
        for i in range(n + 1):
            t = 32 * i / n; w = D + math.sin(i * 1.7) * .9
            pts.append({'ne': (t, w), 'nw': (w, t), 'se': (32 - w, t), 'sw': (t, 32 - w)}[side])
        far = {'ne': [(32, -2), (0, -2)], 'nw': [(-2, 32), (-2, 0)], 'se': [(34, 32), (34, 0)], 'sw': [(32, 34), (0, 34)]}[side]
        if side in ('nw', 'se'): pts = pts + far
        else: pts = pts + far
        return pts
    return r

def corner_out(c, d=12):  # eau sur les deux côtés qui touchent le coin c
    E = {'n': ('ne', 'nw'), 'e': ('ne', 'se'), 's': ('se', 'sw'), 'w': ('sw', 'nw')}[c]
    return E

def corner_in(c, R=13):
    cx, cy = {'n': (0, 0), 'e': (32, 0), 's': (32, 32), 'w': (0, 32)}[c]
    def r(g):
        pts = [(cx, cy)]
        a0 = {'n': 0, 'e': 90, 's': 180, 'w': 270}[c]
        for i in range(13):
            t = math.radians(a0 + 90 * i / 12); rr = R + g + math.sin(i * 1.3) * .7
            pts.append((cx + rr * math.cos(t), cy + rr * math.sin(t)))
        return pts
    return r

SIDES = {'ne': 'nord-est', 'nw': 'nord-ouest', 'se': 'sud-est', 'sw': 'sud-ouest'}
for sd, nm in SIDES.items():
    def mk(sd=sd):
        def f(a): shore(a, edge_region(sd))
        return f
    tile(f'shore_{sd}', f"Rivage droit : sable, eau sur le bord {nm} de la tuile (côté d'île)")(mk())
for c, nm in {'n': 'nord', 'e': 'est', 's': 'sud', 'w': 'ouest'}.items():
    def mk(c=c):
        def f(a):
            T = {'n': lambda x, y: (x, y), 'e': lambda x, y: (32 - y, x), 's': lambda x, y: (32 - x, 32 - y), 'w': lambda x, y: (y, 32 - x)}[c]
            def bnd(g, D=12):
                D += g; pts = [(D + math.sin(k) * .7, 34 - k * (34 - D - 4) / 6) for k in range(7)]
                pts += [(D + 4 - 4 * math.cos(t * math.pi / 8), D + 4 - 4 * math.sin(t * math.pi / 8)) for t in range(1, 4)]
                pts += [(D + 4 + k * (30 - D) / 6, D + math.sin(k * 1.4) * .7) for k in range(7)]
                return pts
            e = ground(a, SAND); specks(a, SAND, 6, (.3, .6))
            for g, col in ((2.6, '#c9b07a'), (0, WATER)):
                pts = bnd(g) + [(36, -4), (-4, -4), (-4, 36)]
                a.poly2([a.P((*T(x, y), 0), False) for x, y in pts], col, stroke=None, track=False)
            a.pline2([a.P((*T(x, y), 0), False) for x, y in bnd(0)], '#f4fbfb', 1.1, .9, track=False)
            e()
        return f
    tile(f'shore_out_{c}', f"Rivage en pointe : eau sur les deux bords autour du coin {nm} (coin saillant de l'île)")(mk())
    def mk2(c=c):
        def f(a):
            e = ground(a, SAND); specks(a, SAND, 8, (.3, .6))
            r = corner_in(c)
            for g, col in ((2.6, '#c9b07a'), (0, WATER)):
                a.poly2([a.P((x, y, 0), False) for x, y in r(g)], col, stroke=None, track=False)
            a.pline2([a.P((x, y, 0), False) for x, y in r(0)[1:]], '#f4fbfb', 1.1, .9, track=False)
            e()
        return f
    tile(f'shore_in_{c}', f"Rivage en creux : petite anse d'eau seulement dans le coin {nm} (coin rentrant de l'île)")(mk2())


# --- nature ------------------------------------------------------------------
def rock(a, x, y, w, d, h, col, seed=0, moss=None):
    r = random.Random(f"{a.id}{seed}")
    j = lambda k: r.uniform(-k, k)
    ins = min(w, d) * .22
    b = [(x + j(1), y + j(1), 0), (x + w + j(1), y + j(1), 0), (x + w + j(1), y + d + j(1), 0), (x + j(1), y + d + j(1), 0)]
    t = [(x + ins + j(1), y + ins + j(1), h + j(1)), (x + w - ins + j(1), y + ins + j(1), h + j(1)),
         (x + w - ins + j(.6), y + d - ins + j(.6), h * .92), (x + ins + j(1), y + d - ins + j(1), h + j(.8))]
    m = [(x + w * .1, y + d * .1, h * .55), (x + w * .95, y + d * .05, h * .5), (x + w + .8, y + d + .8, h * .5), (x + w * .05, y + d * .95, h * .55)]
    faces = [b, t]
    for i in range(4):
        faces.append([b[i], b[(i + 1) % 4], m[(i + 1) % 4], m[i]])
        faces.append([m[i], m[(i + 1) % 4], t[(i + 1) % 4], t[i]])
    a.solid(faces, col, None, None, sw=.8 if h < 8 else 1.0)
    if moss:
        X, Y = a.P(((t[0][0] + t[2][0]) / 2, (t[0][1] + t[2][1]) / 2, h), False)
        for dx, dy, rr in ((0, 0, w * .25), (w * .2, w * .05, w * .16), (-w * .18, w * .07, w * .13)):
            a.ell2(X + dx, Y + dy, rr, rr * .55, moss, OUT, .5)
    return t

def tree_shadow(a, r=10):
    X, Y = a.P((20, 20, 0)); a.ell2(X + 3, Y, r * 1.4, r * .6, '#000', None, op=.18)

@asset('tree_pine', 'nature', margin=4, caption="Sapin vert foncé en trois étages coniques sur tronc brun, environ 1,5 tuile de haut", blocks=True)
def _(a):
    tree_shadow(a, 9)
    a.cyl((16, 16, 0), 'z', 2.2, 10, '#7a4a2a')
    for z, r, h in ((7, 12, 18), (17, 9.5, 15), (26, 6.5, 13)):
        a.cone((16, 16, z), r, h, '#3f7a3c')
    X, Y = a.P((16, 16, 39)); a.circ2(X, Y, .1, OUT, None)

@asset('tree_leafy', 'nature', margin=4, caption="Feuillu à couronne ronde vert clair (grappe de boules) sur tronc brun", blocks=True)
def _(a):
    tree_shadow(a, 11)
    a.cyl((16, 16, 0), 'z', 2.6, 16, '#8a5a34')
    for (x, y, z, r) in ((12, 20, 22, 7), (20, 12, 22, 7), (16, 16, 30, 8), (21, 21, 25, 6.5), (11, 12, 28, 6)):
        a.blob((x, y, z), r, '#6aa64a')
    for (x, y, z, r) in ((14, 18, 33, 3), (19, 15, 28, 2.4)):
        X, Y = a.P((x, y, z), False); a.circ2(X - 1, Y - 1, r, '#8cc463', None, op=.8)

@asset('bush', 'nature', margin=4, caption="Buisson rond vert moyen, bas (environ un tiers de tuile de haut)")
def _(a):
    tree_shadow(a, 7)
    for (x, y, z, r) in ((12, 18, 4, 5), (19, 12, 4, 5), (17, 17, 7, 6), (21, 20, 4, 4.5)):
        a.blob((x, y, z), r, '#5f9a42')
    for x, y, z in ((15, 15, 11), (20, 18, 8)):
        X, Y = a.P((x, y, z), False); a.circ2(X, Y, .8, '#e85d5d', OUT, .4)

@asset('flowers', 'nature', margin=4, caption="Massif de fleurs des champs (jaunes, roses, blanches) avec feuillage, très bas")
def _(a):
    for _ in range(14):
        x, y = a.rng.uniform(8, 24), a.rng.uniform(8, 24)
        X, Y = a.P((x, y, 0)); h = a.rng.uniform(3, 6)
        a.line2((X, Y), (X + a.rng.uniform(-1, 1), Y - h), '#4f8a3a', .8)
        a.ell2(X - 1, Y - h * .4, 1.4, .6, '#5f9a42', None, rot=-30)
        c = a.rng.choice(['#f2c94c', '#e86f8a', '#f4f1e6', '#b58cf0'])
        a.circ2(X, Y - h, 1.5, c, OUT, .45); a.circ2(X, Y - h, .5, '#e0a22b', None)

@asset('rocks_small', 'nature', margin=4, caption="Trois petits cailloux gris posés au sol")
def _(a):
    for i, (x, y, w, h) in enumerate(((6, 14, 7, 4), (16, 8, 6, 3.5), (17, 19, 8, 5))):
        rock(a, x, y, w, w * .9, h, '#bcb8ae', i)

@asset('stump', 'nature', margin=4, caption="Souche d'arbre coupée avec cernes visibles et petites racines")
def _(a):
    tree_shadow(a, 7)
    for dx, dy in ((6.5, 0), (0, 6.5), (-5, 1), (1, -5)):
        a.pipe([(16 + dx * .5, 16 + dy * .5, 2), (16 + dx * 1.3, 16 + dy * 1.3, 0)], 1.2, '#8a5a34')
    a.cyl((16, 16, 0), 'z', 6, 6, '#8a5a34', capcol='#d9b27a')
    X, Y = a.P((16, 16, 6))
    for r in (1.5, 3, 4.5): a.ell2(X, Y, r * 1.41, r * .7, 'none', '#a77b49', .5)

@asset('boulder', 'nature', margin=4, caption="Gros rocher gris anguleux avec mousse verte sur le dessus", blocks=True)
def _(a):
    a.shadow(4, 28, 4, 28, 8)
    rock(a, 4, 5, 22, 20, 17, '#9a9892', 1, moss='#8fbf3a')
    rock(a, 21, 21, 8, 7, 6, '#9a9892', 2)
    tufts(a, '#6aa64a', 0)

# --- gisements ----------------------------------------------------------------
def patch(a, col):
    pts = []
    for i in range(16):
        t = 2 * math.pi * i / 16; r = 14.5 + a.rng.uniform(-1.5, 1)
        pts.append(a.P((16 + r * math.cos(t), 16 + r * math.sin(t), 0)))
    a.poly2(pts, a.grad(col, 'v', .05), stroke=shade(col, -.3), sw=.6)
    specks(a, col, 8)

def ore(a, rockcol, orecol, metal=True):
    patch(a, DIRT)
    for i, (x, y, w, h) in enumerate(((5, 7, 11, 8), (16, 5, 10, 7), (6, 17, 9, 6), (17, 16, 10, 9))):
        t = rock(a, x, y, w, w * .9, h, rockcol, i)
        for k in range(3):
            p = t[k]; q = t[(k + 1) % 4]; m = ((p[0] + q[0]) / 2 + a.rng.uniform(-1, 1), (p[1] + q[1]) / 2, p[2] - a.rng.uniform(0, 1.5))
            X, Y = a.P(m, False)
            a.poly2([(X - 1.4, Y), (X, Y - 1.1), (X + 1.5, Y - .2), (X + .3, Y + 1)], orecol, OUT, .45, track=False)
            if metal: a.line2((X - .6, Y - .3), (X + .2, Y - .7), shade(orecol, .55), .4)

@asset('deposit_stone', 'deposits', margin=4, caption="Gisement de pierre : blocs de pierre beige sur une plaque de terre brune", resource='pierre')
def _(a): ore(a, '#d8ccb4', '#efe6d2', False)
@asset('deposit_iron', 'deposits', margin=4, caption="Gisement de fer : rochers gris foncé veinés de minerai rouille sur terre brune", resource='minerai de fer')
def _(a): ore(a, '#7d7a78', '#b5552e')
@asset('deposit_copper', 'deposits', margin=4, caption="Gisement de cuivre : rochers gris avec éclats orange cuivré et taches vert-de-gris", resource='minerai de cuivre')
def _(a):
    ore(a, '#8d8a84', '#d9823b')
    for _ in range(5):
        x, y = rp(a, 6); X, Y = a.P((x, y, a.rng.uniform(3, 7)), False); a.circ2(X, Y, .9, '#4fb39a', OUT, .35)
@asset('deposit_peat', 'deposits', margin=4, caption="Tourbière : sol noir-brun spongieux, blocs de tourbe découpés empilés, flaque d'eau et joncs", resource='tourbe')
def _(a):
    patch(a, '#4a3426')
    X, Y = a.P((10, 22, 0)); a.ell2(X, Y, 6, 2.6, '#3f6f6a', shade('#3f6f6a', -.4), .5)
    for i, (x, y, z) in enumerate(((17, 8, 0), (22, 8, 0), (17, 13, 0), (19.5, 10.5, 3))):
        a.box(x, x + 4.6, y, y + 4.6, z, z + 3, '#3b2a20', None, None, sw=.8)
    for x, y in ((6, 9), (25, 20), (9, 15)):
        X, Y = a.P((x, y, 0))
        for dx in (-1, 0, 1): a.line2((X + dx * .4, Y), (X + dx * 1.2, Y - 6 - abs(dx)), '#7a8a3a', .7)
