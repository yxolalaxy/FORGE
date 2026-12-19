from engine import *
from machines import WOOD, WOOD_D, STONE, BRICK, METAL, IRON, BRASS, COPPER, ROOF, PLASTER, GLASS, GLOW, YEL, ry, rx, win_y, win_x, smoke, legs, stripes, plank_pile
from landmarks import door_y, door_x, fire, sign_x, barrel, crate, hay, post, lantern, tent, THATCH, CANVAS
from terrain import ground, rock, specks, tufts, pebbles, flowers, ripples, cracks, slabs, rp, edge_region, corner_in, SAND, WATER, GRASS, DIRT, patch

def M128(aid, cat, cap, fp=(2, 2), **k): return asset(aid, cat, fp=fp, margin=10, caption=cap, canvas=(128, 128), **k)
def L192(aid, cap, fp=(3, 3), **k): return asset(aid, 'landmarks', fp=fp, margin=10, caption=cap, canvas=(192, 192), **k)
MOSS = '#6f9a3c'

def cable(a, pts, col='#2d2a28'):
    pp = [a.P(p) for p in pts]; a.pline2(pp, OUT, 2.4); a.pline2(pp, col, 1.4)
def glowdot(a, p, col, r=1.6):
    X, Y = a.P(p, False); a.circ2(X, Y, r * 2.2, col, None, op=.3); a.circ2(X, Y, r, col, OUT, .5)

# ===================================================================== foreuses (sites/)
@M128('hand_drill', 'sites', "Foreuse manuelle : chevalet en bois sur trois pieds, grande roue à manivelle, mèche hélicoïdale en fer qui s'enfonce dans le sol, tas de cailloux", stage=1)
def _(a):
    a.shadow(14, 52, 14, 52, 10)
    patch(a, DIRT) if False else None
    a.poly3([(26, 26, .1), (40, 26, .1), (40, 40, .1), (26, 40, .1)], '#5a3a22', sw=.8)
    for p in ((12, 14, 0), (52, 20, 0), (24, 54, 0)): a.pipe([p, (33, 33, 46)], 1.6, WOOD_D if p[0] < 20 else WOOD)
    a.box(28, 38, 28, 38, 40, 46, WOOD, 'planks_v', sw=1)
    a.cyl((33, 33, 2), 'z', 2.4, 40, '#8f98a3', bands=[4 + 3 * k for k in range(11)])
    a.wheel((39, 33, 34), 'x', 10, 2.5, WOOD, spokes=6)
    a.pipe([(41.5, 33, 34), (44, 41, 30), (44, 43, 30)], .9, IRON)
    for x, y in ((46, 48), (50, 44), (44, 52)): a.blob((x, y, 1.5), 2.4, '#a9a49a', .8)

@M128('steam_drill', 'sites', "Foreuse à vapeur : derrick en fer riveté, chaudière verticale en cuivre avec cheminée fumante, tige de forage, tuyaux en laiton", stage=2)
def _(a):
    a.shadow(8, 58, 8, 58, 12)
    a.box(6, 58, 6, 58, 0, 5, METAL, 'metal', 'metal')
    for x, y in ((12, 12), (40, 12), (40, 40), (12, 40)): a.pipe([(x, y, 5), (26, 26, 66)], 1.2, '#7d848d')
    for z in (22, 40): a.pline3([(12 + z * .25, 40 - z * .25, z), (40 - z * .25, 40 - z * .25, z), (40 - z * .25, 12 + z * .25, z)], '#7d848d', 1.4)
    a.cyl((26, 26, 5), 'z', 2, 58, '#9aa3ad', bands=(10, 30, 50))
    a.box(22, 30, 22, 30, 60, 66, IRON, sw=.9)
    a.cyl((46, 46, 5), 'z', 8, 26, COPPER, bands=(4, 13, 22))
    a.cone((46, 46, 31), 8, 5, shade(COPPER, -.1))
    a.cyl((46, 46, 35), 'z', 2.2, 12, '#5d6168'); smoke(a, 46, 46, 50, 3)
    a.pipe([(40, 42, 20), (30, 30, 20)], 1.2, BRASS); a.pipe([(52, 40, 12), (56, 30, 12), (56, 30, 6)], 1, BRASS)
    X, Y = a.P((54, 46, 20), False); a.circ2(X, Y, 3, '#f6f2ea', OUT, .9)

@M128('electric_drill', 'sites', "Foreuse électrique : tour de forage en acier gris sur socle à bandes jaunes et noires, moteur électrique, câbles noirs serpentant au sol, voyants bleus", stage=3)
def _(a):
    a.shadow(8, 58, 8, 58, 12)
    a.box(6, 58, 6, 58, 0, 6, METAL, 'metal', 'metal'); stripes(a, 58.02, 8, 56, 1.5, 4.5)
    a.box(16, 36, 16, 36, 6, 62, '#9aa3ad', 'metal', 'metal')
    a.box(14, 38, 14, 38, 62, 66, '#5d6168', sw=1)
    for z in (20, 36, 50): win_x(a, 36, 22, 30, z, z + 5)
    a.cyl((26, 40, 2), 'z', 3, 10, '#c7ccd2', bands=(3, 6))
    a.box(42, 54, 20, 34, 6, 22, YEL, sw=1)
    a.cyl((48, 27, 22), 'z', 4, 4, COPPER, bands=(2,))
    glowdot(a, (54, 30, 16), '#5fd3ff'); glowdot(a, (54, 24, 16), '#5fd3ff')
    cable(a, [(54, 28, 8), (58, 40, 0.5), (50, 60, .5), (30, 62, .5)])
    cable(a, [(36, 26, 40), (44, 24, 30), (46, 26, 22)])

@M128('diamond_drill', 'sites', "Foreuse à pointe de diamant : tour fine en acier poli et laiton, tête de forage à diamants bleu-blanc lumineux qui tourne, étincelles, câbles", stage=4)
def _(a):
    a.shadow(8, 58, 8, 58, 12)
    a.cyl((32, 32, 0), 'z', 22, 6, '#5d6168', bands=(3,))
    a.cyl((32, 32, 6), 'z', 16, 3, BRASS)
    for k in range(4):
        t = math.pi / 4 + k * math.pi / 2; x, y = 32 + 13 * math.cos(t), 32 + 13 * math.sin(t)
        a.pipe([(x, y, 9), (32 + 4 * math.cos(t), 32 + 4 * math.sin(t), 64)], 1.2, '#c7ced6')
    a.cyl((32, 32, 60), 'z', 7, 6, '#9aa3ad', bands=(3,))
    a.cyl((32, 32, 9), 'z', 3.5, 50, '#dfe4ea', bands=(10, 25, 40))
    X, Y = a.P((32, 32, 9), False)
    a.poly2([(X - 6, Y - 3), (X, Y - 9), (X + 6, Y - 3), (X, Y + 4)], a.grad('#bfefff', 'd', .2), OUT, 1.1)
    a.circ2(X, Y - 2, 11, '#9fefff', None, op=.25)
    for dx, dy in ((-10, -6), (9, -9), (11, 2), (-8, 4)):
        a.path2(f"M{X + dx},{Y + dy - 2.5} L{X + dx + .8},{Y + dy} L{X + dx},{Y + dy + 2.5} L{X + dx - .8},{Y + dy} Z", '#ffffff', None)
    cable(a, [(40, 50, 3), (52, 58, .5), (60, 50, .5)], '#2d2a28')

# ===================================================================== engins du port (sites/)
@M128('net', 'sites', "Filet de pêche : filet à mailles tendu entre deux piquets en bois plantés, flotteurs rouges en haut, plombs en bas")
def _(a):
    a.shadow(10, 54, 26, 38, 6, .15)
    y = 32
    post(a, 10, y - 1, 30, WOOD_D, 2.4);
    top = [(12 + 40 * t, y, 28 - 4 * math.sin(math.pi * t)) for t in [k / 10 for k in range(11)]]
    bot = [(12 + 40 * t, y, 4 + 1.5 * math.sin(math.pi * t)) for t in [k / 10 for k in range(11)]]
    a.poly2([a.P(p) for p in top + bot[::-1]], '#c9b88a', None, op=.18)
    for k in range(11): a.line3(top[k], bot[k], '#c9b88a', .7)
    for j in range(1, 6):
        row = [(x, yy, z1 + (z0 - z1) * j / 6) for (x, yy, z0), (_, _, z1) in zip(top, bot)]
        a.pline3(row, '#c9b88a', .7)
    a.pline3(top, '#8a7a5a', 1.2); a.pline3(bot, '#8a7a5a', 1)
    for k in (2, 5, 8): X, Y = a.P(top[k], False); a.ell2(X, Y, 2.6, 1.8, '#d6453a', OUT, .7)
    for k in (1, 4, 7, 9): X, Y = a.P(bot[k], False); a.circ2(X, Y, 1.2, '#5d6168', OUT, .5)
    post(a, 52, y - 1, 30, WOOD, 2.4)

@M128('lobster_pot', 'sites', "Casier à homard : nasse en osier tressé en forme de dôme sur base plate, entonnoir d'entrée, corde reliée à une bouée rouge et blanche")
def _(a):
    a.shadow(14, 48, 18, 46, 8)
    a.box(14, 46, 18, 44, 0, 3, '#b58a4f', 'planks_h', sw=1)
    a.cyl((14, 31, 3), 'x', 13, 32, '#c9a066', bands=[3 + 4 * k for k in range(8)], sw=1.1)
    X, Y = a.P((46, 31, 9), False); a.ell2(X, Y, 6, 6, '#5a3a22', OUT, .9); a.ell2(X, Y, 3, 3, '#2a1a10', None)
    for k in range(9):
        t = math.pi * k / 8; a.line3((14, 31 + 13 * math.cos(t), 3 + 13 * math.sin(t)), (46, 31 + 13 * math.cos(t), 3 + 13 * math.sin(t)), '#9a7a48', .6, .8)
    a.pline3([(46, 40, 12), (52, 48, 8), (54, 54, 4), (56, 58, 6)], '#e6d8b0', 1)
    X, Y = a.P((56, 58, 7)); a.circ2(X, Y, 5, a.rgrad('#f3efe4'), OUT, 1)
    a.path2(f"M{X - 5},{Y} A5,5 0 0 1 {X + 5},{Y} Z", '#d6453a', OUT, 1, bbox=[(X - 5, Y - 5)])
    a.line2((X, Y - 5), (X, Y - 9), OUT, 1.4)

@M128('trawler', 'sites', "Chalutier : petit bateau de pêche en bois peint bleu et blanc, cabine de pilotage, mât avec flèche et filet, treuil à l'arrière (bateau seul, sans eau)")
def _(a):
    a.shadow(6, 60, 10, 54, 4, .12)
    pts = []
    for k in range(15):
        t = k / 14; pts.append((4 + 58 * t, 32 + 18 * math.sin(math.pi * min(1, .2 + t * .95)) ** .7))
    top = [(x, y, 14) for x, y in pts] + [(x, 64 - y, 14) for x, y in reversed(pts)]
    bot = [(x, 32 + (y - 32) * .45, 0) for x, y in pts] + [(x, 32 - (y - 32) * .45, 0) for x, y in reversed(pts)]
    a.poly2(hull([a.P(p) for p in top + bot]), a.grad('#2f6fae', 'v', .15), sw=1.3)
    a.pline2([a.P((x, y, 12)) for x, y in pts], '#f3efe4', 2.4)
    a.poly2([a.P(p) for p in top], a.grad('#c79a5e', 'd', .1), sw=1.1)
    a.box(20, 36, 24, 40, 14, 30, '#f3efe4', 'planks_v', None)
    win_y(a, 40, 24, 32, 21, 27); win_x(a, 36, 27, 37, 21, 27)
    a.box(18, 38, 22, 42, 30, 32, '#d6453a', sw=1)
    a.pipe([(46, 32, 14), (46, 32, 52)], 1.3, WOOD_D)
    a.pipe([(46, 32, 46), (60, 32, 30)], .9, WOOD_D)
    a.pline3([(60, 32, 30), (60, 32, 18)], '#6b5a48', .7)
    a.cyl((8, 26, 15), 'y', 3.5, 12, '#7d848d', bands=(3, 6, 9))
    a.poly3([(56, 26, 14.1), (62, 30, 14.1), (60, 38, 14.1), (54, 36, 14.1)], '#c9b88a', sw=.7)

# ===================================================================== C : machines
@M128('coke_oven', 'machines', "Four à coke : deux fours ronds en briques en forme de ruche accolés sur un socle en pierre, portes rougeoyantes, cheminée basse en briques, tas de coke gris")
def _(a):
    a.shadow(4, 56, 4, 56, 6)
    a.box(4, 60, 6, 44, 0, 5, STONE, 'stone')
    for x in (18, 44):
        a.cyl((x, 25, 5), 'z', 12, 8, BRICK, bands=(4,))
        X, Y = a.P((x, 25, 13)); a.path2(f"M{X - 17},{Y} Q{X - 16},{Y - 18} {X},{Y - 19} Q{X + 16},{Y - 18} {X + 17},{Y} Q{X},{Y + 8.5} {X - 17},{Y} Z",
                                             a.grad(BRICK, 'd', .2), OUT, 1.2, bbox=[(X - 17, Y - 19), (X + 17, Y + 8)])
        a.path2(f"M{X - 13},{Y - 5} Q{X},{Y - 1} {X + 13},{Y - 5}", 'none', shade(BRICK, -.3), .8); a.path2(f"M{X - 9},{Y - 12} Q{X},{Y - 9} {X + 9},{Y - 12}", 'none', shade(BRICK, -.3), .8)
        X, Y = a.P((x, 37, 5)); a.path2(f"M{X - 4},{Y} L{X - 4},{Y - 5} Q{X},{Y - 9} {X + 4},{Y - 5} L{X + 4},{Y} Z", GLOW, OUT, 1)
    a.box(28, 34, 8, 14, 5, 34, BRICK, 'brick'); smoke(a, 31, 11, 38, 2, '#8f8c88')
    for x, y in ((46, 50), (51, 47), (49, 54)): a.blob((x, y, 2), 3, '#9a9da3', .9)

@M128('wheelwright', 'machines', "Atelier de charron : pan de mur en planches avec roues en bois appuyées contre, établi avec une roue en cours de montage sur un axe, tas de rayons")
def _(a):
    a.shadow(4, 60, 4, 60, 10)
    a.box(4, 60, 4, 10, 0, 30, WOOD, 'planks_v', 'planks_h')
    a.gable(2, 62, 2, 12, 30, 6, ROOF, axis='x', o=1)
    for k, x in enumerate((10, 22, 34)):
        X0 = x
        pts = [a.P(p) for p in a._ring((X0 + 6, 12, 10), 'y', 9.5, 0)]
        a.wheel((X0 + 6, 11, 10), 'y', 9.5, 2, '#a8713f', spokes=8)
    legs(a, 20, 52, 28, 44, 10, 2.5, WOOD_D)
    a.box(18, 54, 26, 46, 10, 13, WOOD, 'planks_h', 'planks_v')
    a.cyl((36, 36, 13), 'z', 1.2, 6, IRON)
    a.wheel((36, 36, 17), 'z', 11, 2, '#c79a5e', spokes=10)
    for k in range(5): a.box(44 + k * .4, 58, 50 + k * 1.6, 51 + k * 1.6, 0, 1.2, '#d9a868', sw=.6)

# ===================================================================== C : bâtiments (192)
@L192('hermit_hut', "Cabane de l'ermite : petite cabane basse en pierres sèches et bois, toit entièrement recouvert de mousse verte, lanterne, fagots, isolée sur un rocher")
def _(a):
    a.shadow(16, 80, 16, 80, 12)
    rock(a, 14, 14, 66, 64, 8, '#9a958c', 7)
    a.box(28, 66, 28, 62, 7, 24, '#a59a8a', 'stone')
    door_y(a, 62, 36, 44, 12) if False else None
    ry(a, 62.02, 36, 44, 7, 19, '#6b4a34', pat='planks_v'); win_x(a, 66, 40, 48, 13, 18, glow=True)
    a.gable(28, 66, 28, 62, 24, 12, MOSS, axis='x', pat='thatch', end='#a59a8a', endpat='stone', o=3)
    for x, y in ((40, 36), (52, 46)): a.blob((x, y, 34), 3, '#8fbf4a', .6)
    lantern(a, 70, 52, 7);
    for k in range(3): a.cyl((60 + k * 2, 68, 8 + k * 2.4), 'x', 1.4, 12, '#9c6a3c', capcol='#e2bd86', sw=.7)

@L192('lumberjack_hut', "Cabane du bûcheron : cabane en rondins à toit de bardeaux, grande pile de bûches fendues contre le mur, hache plantée dans un billot, scie à deux mains")
def _(a):
    a.shadow(12, 84, 12, 84, 14)
    a.box(16, 70, 14, 58, 0, 22, '#a8713f', 'logs')
    door_y(a, 58, 26, 36, 15); win_x(a, 70, 26, 36, 8, 15); win_y(a, 58, 46, 56, 8, 15)
    a.gable(16, 70, 14, 58, 22, 16, '#7a4a2a', axis='x', end='#a8713f', endpat='logs')
    a.box(50, 58, 20, 28, 30, 48, STONE, 'stone')
    for row in range(3):
        for k in range(6 - row):
            a.cyl((72, 20 + k * 6.2 + row * 3.1, 3 + row * 5.4), 'x', 2.8, 14, '#9c6a3c', capcol='#e2bd86', sw=.8)
    a.cyl((40, 72, 0), 'z', 6, 7, '#8a5a34', capcol='#d9b27a')
    a.pipe([(40, 72, 7), (46, 70, 16)], .8, WOOD); X, Y = a.P((40, 72, 7.5)); a.poly2([(X - 4, Y - 2), (X + 1, Y - 4), (X + 2, Y + 1)], '#8f98a3', OUT, .9)

@L192('toolmaker_hut', "Cabane de l'outilleur : atelier en planches à toit de tuiles, râtelier d'outils accrochés au mur (marteau, scie, pince, clé), meule à aiguiser à pédale devant")
def _(a):
    a.shadow(12, 84, 12, 84, 14)
    a.box(14, 68, 14, 58, 0, 24, '#c79a5e', 'planks_v')
    door_y(a, 58, 20, 30, 16); win_x(a, 68, 24, 34, 12, 19)
    ry(a, 58.02, 36, 64, 6, 20, '#8a5a34', pat='planks_h')
    tools = [lambda X, Y: (a.pline2([(X, Y + 5), (X, Y - 3)], WOOD_D, 1.2, track=False), a.poly2([(X - 2.5, Y - 4), (X + 2.5, Y - 4), (X + 2.5, Y - 2), (X - 2.5, Y - 2)], '#8f98a3', OUT, .5, track=False)),
             lambda X, Y: a.poly2([(X - 1.5, Y + 5), (X + 1.5, Y + 5), (X + 2, Y - 5), (X - 1, Y - 5)], '#c7ccd2', OUT, .5, track=False),
             lambda X, Y: (a.pline2([(X - 2, Y + 5), (X + 1, Y - 4)], '#59606a', 1, track=False), a.pline2([(X + 2, Y + 5), (X - 1, Y - 4)], '#59606a', 1, track=False)),
             lambda X, Y: (a.pline2([(X, Y + 5), (X, Y - 3)], '#7d848d', 1.2, track=False), a.circ2(X, Y - 4, 1.6, 'none', '#7d848d', 1.1))]
    for k, f in enumerate(tools):
        X, Y = a.P((40 + k * 6.5, 58.1, 13), False); f(X, Y)
    a.gable(14, 68, 14, 58, 24, 14, ROOF, axis='x', end='#c79a5e', endpat='planks_v')
    a.box(72, 76, 40, 50, 0, 10, WOOD_D, sw=.8)
    a.wheel((74, 45, 12), 'x', 6, 3, '#a9a49a', spokes=0)

@L192('potter_house', "Maison de la potière : maison en torchis ocre à toit de tuiles rouges, petit four à poterie en dôme à côté, rangée d'amphores et de pots devant la porte")
def _(a):
    a.shadow(12, 84, 12, 84, 14)
    a.box(14, 62, 14, 56, 0, 24, '#e0b27a', 'planks_v', ps=3)
    door_y(a, 56, 22, 31, 16, '#3f6fae'); win_y(a, 56, 40, 50, 10, 17); win_x(a, 62, 24, 34, 10, 17)
    a.gable(14, 62, 14, 56, 24, 15, ROOF, axis='x', end='#e0b27a')
    a.cyl((76, 28, 0), 'z', 10, 6, '#b8794e')
    X, Y = a.P((76, 28, 6)); a.path2(f"M{X - 14},{Y} Q{X},{Y - 30} {X + 14},{Y} Z", a.grad('#b8794e', 'h', .2), OUT, 1.2, bbox=[(X - 14, Y - 22)])
    X, Y = a.P((76, 38, 2)); a.path2(f"M{X - 3},{Y} L{X - 3},{Y - 4} Q{X},{Y - 7} {X + 3},{Y - 4} L{X + 3},{Y} Z", GLOW, OUT, .8)
    smoke(a, 76, 28, 24, 2)
    for k, (x, h, c) in enumerate(((22, 10, '#c9703f'), (30, 8, '#d08a52'), (38, 11, '#b8603a'), (46, 7, '#c9703f'), (54, 9, '#a8603f'))):
        X, Y = a.P((x, 64, 0))
        a.path2(f"M{X - 2},{Y - h} L{X + 2},{Y - h} Q{X + 5},{Y - h * .7} {X + 4},{Y - h * .35} Q{X + 3},{Y} {X},{Y} Q{X - 3},{Y} {X - 4},{Y - h * .35} Q{X - 5},{Y - h * .7} {X - 2},{Y - h} Z",
                a.grad(c, 'h', .2), OUT, 1, bbox=[(X - 5, Y - h)])

@L192('wheelwright_shop', "Charronnerie : grand atelier en briques et bois avec immense porte cochère ouverte, roues de charrette appuyées en façade, charrette en réparation devant")
def _(a):
    a.shadow(10, 86, 10, 86, 14)
    a.box(12, 78, 12, 60, 0, 12, BRICK, 'brick'); a.box(12, 78, 12, 60, 12, 30, WOOD, 'planks_v')
    ry(a, 60.02, 30, 52, 0, 22, '#2a1d16'); ry(a, 60.03, 30, 31.5, 0, 22, WOOD_D); ry(a, 60.03, 50.5, 52, 0, 22, WOOD_D)
    win_x(a, 78, 22, 32, 16, 24); win_x(a, 78, 40, 50, 16, 24)
    a.gable(12, 78, 12, 60, 30, 18, ROOF, axis='x', end=WOOD, endpat='planks_v')
    for x in (14, 56, 66): a.wheel((x + 6, 61, 10), 'y', 9.5, 2, '#a8713f', spokes=8)
    a.wheel((38, 72, 8), 'y', 8, 2, '#8a5a34', spokes=8)
    a.box(36, 60, 68, 82, 8, 15, WOOD, 'planks_h', 'planks_v')
    a.box(56, 60, 80, 84, 0, 8, WOOD_D, sw=.8)

@L192('lime_kiln', "Four à chaux : grand four en pierre en forme de dôme tronqué, ouverture voûtée rougeoyante à la base, fumée blanche au sommet, sacs de chaux et tas de pierres calcaires")
def _(a):
    a.shadow(10, 86, 10, 86, 14)
    b = a._ring((44, 44, 0), 'z', 28, 0); t = a._ring((44, 44, 0), 'z', 13, 42)
    a.poly2(hull([a.P(p) for p in b + t]), a.grad('#cdc3ae', 'h', .18), sw=1.4)
    for z, r in ((10, 24.5), (20, 21), (30, 17.5)):
        pts = [a.P(p, False) for p in a._ring((44, 44, z), 'z', r, 0, 40) if p[0] + p[1] > 88 - r * .4]
        a.pline2(sorted(pts), '#a8a08c', .9, .9, track=False)
    a.poly2([a.P(p) for p in t], '#5a4a3a', sw=1.2)
    X, Y = a.P((44, 44, 42)); a.ell2(X, Y, 13, 6, GLOW, None, op=.5)
    smoke(a, 44, 44, 46, 3, '#f3f1ec')
    X, Y = a.P((56, 68, 0)); a.path2(f"M{X - 9},{Y + 2} L{X - 9},{Y - 10} Q{X},{Y - 22} {X + 9},{Y - 10} L{X + 9},{Y + 4} Z", '#3b1d12', OUT, 1.3)
    a.path2(f"M{X - 6},{Y + 2} L{X - 6},{Y - 6} Q{X},{Y - 13} {X + 6},{Y - 6} L{X + 6},{Y + 3} Z", GLOW, None)
    for k, (x, y, z) in enumerate(((78, 30, 0), (82, 38, 0), (80, 34, 5))):
        X, Y = a.P((x, y, z)); a.path2(f"M{X - 5},{Y} Q{X - 6},{Y - 9} {X},{Y - 11} Q{X + 6},{Y - 9} {X + 5},{Y} Z", a.grad('#f3efe4', 'h', .15), OUT, 1, bbox=[(X - 6, Y - 11)])
    for i, (x, y) in enumerate(((20, 78), (28, 80), (24, 84))): rock(a, x, y, 7, 6, 4, '#e3dccb', i)

@L192('stonecutter_quarry', "Carrière du tailleur : paroi rocheuse claire taillée en gradins, blocs de pierre rectangulaires découpés posés au sol, chèvre de levage en bois avec poulie, outils")
def _(a):
    a.shadow(6, 90, 6, 90, 8)
    a.box(6, 70, 6, 40, 0, 40, '#d6cdb8', 'stone', 'stone', ps=1.6)
    a.box(6, 70, 40, 58, 0, 24, '#ddd4c0', 'stone', 'stone', ps=1.6)
    a.box(6, 70, 58, 72, 0, 10, '#e3dbc8', 'stone', 'stone', ps=1.6)
    for x, y, h in ((74, 20, 8), (82, 34, 6), (74, 50, 8), (84, 60, 10), (76, 78, 6)):
        a.box(x, x + 9, y, y + 7, 0, h, '#ece6d6')
    for p in ((66, 64, 10), (84, 64, 0), (76, 84, 0)): a.pipe([p, (77, 70, 44)], 1.3, WOOD_D)
    a.line3((77, 70, 44), (79, 72, 22), '#6b5a48', .8); a.box(76, 82, 70, 75, 16, 22, '#ece6d6')

@L192('charcoal_mound', "Meule du charbonnier : grand dôme de terre et de mottes d'herbe qui fume par plusieurs trous, piles de bûches autour, pelle et râteau plantés")
def _(a):
    a.shadow(12, 82, 12, 82, 10)
    X, Y = a.P((48, 48, 0))
    a.path2(f"M{X - 50},{Y} Q{X - 46},{Y - 40} {X},{Y - 44} Q{X + 46},{Y - 40} {X + 50},{Y} Q{X},{Y + 25} {X - 50},{Y} Z", a.grad('#6b5040', 'd', .2), OUT, 1.5, bbox=[(X - 50, Y - 44), (X + 50, Y + 25)])
    R = random.Random(4)
    for _ in range(22):
        dx, dy = R.uniform(-38, 38), R.uniform(-30, 12)
        if (dx / 44) ** 2 + ((dy + 8) / 36) ** 2 < 1: a.ell2(X + dx, Y + dy, R.uniform(3, 5), R.uniform(1.6, 2.6), R.choice(['#5f8a3a', '#6b5040', '#7a5e48']), OUT, .5)
    for dx, dy in ((-14, -30), (10, -34), (24, -16)):
        a.ell2(X + dx, Y + dy, 2.2, 1.2, '#2a1a12', None)
        for k in range(3): a.circ2(X + dx + k * 2, Y + dy - 6 - k * 8, 3 + k * 1.5, '#cfcac2', None, op=.7 - k * .18)
    for k in range(4): a.cyl((70, 74 + k * 5.5, 2.6), 'x', 2.6, 16, '#9c6a3c', capcol='#e2bd86', sw=.8)
    a.pipe([(20, 80, 0), (14, 76, 22)], .8, WOOD); X2, Y2 = a.P((20, 80, 0)); a.poly2([(X2 - 3, Y2), (X2 + 3, Y2 - 1), (X2 + 2, Y2 + 4), (X2 - 2, Y2 + 4)], '#8f98a3', OUT, .8)

@L192('factory_building', "Fabrique : grand bâtiment en briques rouges sur deux niveaux, rangées de fenêtres cintrées éclairées, toit en tôle, haute cheminée cerclée qui fume, enseigne au-dessus de la porte")
def _(a):
    a.shadow(8, 88, 8, 88, 16)
    a.cyl((78, 18, 0), 'z', 6, 84, BRICK, bands=(20, 40, 60, 78)); smoke(a, 78, 18, 88, 3, '#9a9894')
    a.box(8, 74, 14, 78, 0, 40, BRICK, 'brick')
    a.box(7, 75, 13, 79, 19, 21, '#d6cdb8', sw=.8)
    for x in (12, 24, 48, 60):
        for z in (5, 25): win_y(a, 78, x, x + 7, z, z + 10, glow=True)
    for y in (20, 34, 48, 62):
        for z in (5, 25): win_x(a, 74, y, y + 7, z, z + 10, glow=True)
    ry(a, 78.02, 34, 44, 0, 14, '#5a3420', pat='planks_v')
    ry(a, 78.04, 32, 46, 15.5, 18.5, '#e9d9b6')
    a.gable(8, 74, 14, 78, 40, 14, '#8a8f96', axis='x', pat='metal', end=BRICK, endpat='brick')

@L192('flooded_well', "Puits noyé : margelle ronde en pierres moussues remplie d'eau jusqu'au bord qui déborde, potence en bois cassée penchée, seau renversé, flaques")
def _(a):
    for x, y, rx_ in ((64, 64, 14), (30, 70, 9)):
        X, Y = a.P((x, y, 0)); a.ell2(X, Y, rx_ * 1.6, rx_ * .7, '#5fb3c4', '#3a8a9a', .8, op=.9)
    a.cyl((46, 46, 0), 'z', 18, 12, '#a19c92', bands=(4, 8))
    X, Y = a.P((46, 46, 12)); a.ell2(X, Y, 22, 11, '#7a9a5a', OUT, 1.2); a.ell2(X, Y, 18, 9, a.grad('#4fb3c4', 'v', .15), OUT, 1)
    for dx in (-14, 6, 16):
        a.ell2(X + dx, Y - 8 + abs(dx) * .3, 5, 2.4, MOSS, OUT, .6)
    a.path2(f"M{X + 18},{Y + 6} Q{X + 22},{Y + 14} {X + 26},{Y + 18}", 'none', '#9fe0ec', 2.4)
    post(a, 26, 46, 30, WOOD_D, 2.5)
    a.pipe([(64, 46, 12), (60, 46, 24)], 1.2, WOOD_D)
    a.pipe([(27, 47, 30), (52, 47, 22)], 1.2, WOOD)
    a.cyl((72, 72, 3), 'x', 3, 6, WOOD, bands=(2, 4))

@L192('geyser', "Geyser : cratère de roches grises et orangées avec dépôts minéraux, haute colonne de vapeur blanche jaillissante, petite flaque turquoise bouillonnante (voir fx/steam_f0..f3 pour l'animation)")
def _(a):
    X, Y = a.P((48, 48, 0)); a.ell2(X, Y, 44, 20, '#c9a06a', OUT, 1, op=.9)
    for k in range(12):
        t = 2 * math.pi * k / 12; rock(a, 48 + 22 * math.cos(t) - 5, 48 + 20 * math.sin(t) - 4, 10, 8, 6 + (k % 3) * 2, ('#a19c92', '#c48a5a')[k % 2], k)
    a.ell2(X, Y, 20, 9, a.grad('#5fd0d6', 'v', .15), OUT, 1.2)
    for dx, dy in ((-6, 1), (5, -2), (0, 3)): a.circ2(X + dx, Y + dy, 1.4, '#e6fbfc', OUT, .4)
    col = [(0, 14, 9), (-3, 32, 12), (4, 52, 14), (-2, 74, 15), (3, 96, 13), (0, 112, 10)]
    for dx, h, r in col: a.circ2(X + dx, Y - h, r, a.rgrad('#ffffff'), '#c8d8dc', .8, op=.85)
    a._b(X, Y - 124)
    for k in range(12):
        t = 2 * math.pi * k / 12
        if math.cos(t) + math.sin(t) > .4: rock(a, 48 + 22 * math.cos(t) - 5, 48 + 20 * math.sin(t) - 4, 10, 8, 6 + (k % 3) * 2, ('#a19c92', '#c48a5a')[k % 2], k)

# ===================================================================== H : machines (ères suivantes)
@M128('drilling_tower', 'machines', "Tour de forage (ère suivante) : derrick pétrolier en treillis de fer riveté, plateforme, chevalet de pompage à balancier, tonneaux de pétrole noirs", era='next')
def _(a):
    a.shadow(6, 56, 6, 56, 6)
    a.box(6, 58, 6, 58, 0, 4, '#5d6168', 'metal', 'metal')
    base = [(10, 10), (34, 10), (34, 34), (10, 34)]
    for x, y in base: a.pipe([(x, y, 4), (22, 22, 66)], 1, '#7d848d')
    for z in (14, 28, 42, 54):
        f = z / 66; pts = [(x + (22 - x) * f, y + (22 - y) * f, z) for x, y in base]
        a.pline3([pts[3], pts[2], pts[1]], '#7d848d', 1.1)
        a.line3(pts[3], (pts[2][0], pts[2][1], z + 20 * (1 - f) * .9), '#7d848d', .7)
    a.box(19, 25, 19, 25, 64, 68, IRON)
    a.box(36, 56, 40, 44, 4, 8, IRON); a.box(44, 48, 40, 44, 8, 20, IRON, sw=.8)
    a.face([(36, 42, 18), (58, 42, 26), (58, 42, 29), (36, 42, 21)], '#d6453a', n=(0, 1, 0), sw=1, hl=False)
    a.pline3([(56, 42, 27), (56, 42, 8)], OUT, 1)
    for x in (44, 50): a.cyl((x, 54, 4), 'z', 3, 8, '#2d2f35', bands=(2, 6))

@M128('locomotive', 'machines', "Locomotive (ère suivante) : petite locomotive à vapeur verte et noire sur rails, chaudière cerclée de laiton, cheminée fumante, cabine, roues rouges", era='next', fp=(2, 1))
def _(a):
    for y in (8, 22):
        a.box(0, 64, y, y + 2, 0, 2, '#7d848d', sw=.7)
    for k in range(5): a.box(2 + k * 13, 6 + k * 13, 4, 28, -0.5, .5, WOOD, sw=.6)
    a.box(4, 60, 9, 23, 5, 9, '#2d2f35', sw=1)
    a.cyl((24, 16, 17), 'x', 8, 32, '#2f6a4a', bands=(4, 16, 28))
    a.cyl((48, 16, 25), 'z', 2.6, 14, '#2d2f35', bands=(10,)); smoke(a, 48, 16, 42, 3)
    a.cyl((36, 16, 25), 'z', 2.4, 4, BRASS)
    a.box(6, 22, 6, 26, 9, 32, '#2f6a4a', None, None); a.box(5, 23, 5, 27, 32, 34, '#2d2f35', sw=.9)
    win_x(a, 22, 10, 22, 20, 27); win_y(a, 26, 10, 18, 20, 27)
    for x in (14, 30, 46): a.wheel((x, 24, 6), 'y', 5.5, 1.5, '#c4453a', spokes=6)
    a.poly3([(56, 9, 9), (64, 12, 2), (64, 20, 2), (56, 23, 9)], '#5d6168', sw=.9)

@M128('aerial_cable', 'machines', "Téléphérique de charge (ère suivante) : pylône en treillis de fer avec grande poulie en haut, câbles tendus qui partent en diagonale, benne suspendue, moteur au pied", era='next')
def _(a):
    a.shadow(14, 50, 14, 50, 12)
    a.box(12, 52, 12, 52, 0, 4, '#5d6168', 'metal', 'metal')
    for x, y in ((16, 16), (48, 16), (48, 48), (16, 48)): a.pipe([(x, y, 4), (32, 32, 70)], 1, '#7d848d')
    for z in (24, 46): f = z / 70; a.pline3([(16 + 16 * f, 48 - 16 * f, z), (48 - 16 * f, 48 - 16 * f, z), (48 - 16 * f, 16 + 16 * f, z)], '#7d848d', 1)
    a.wheel((32, 30, 72), 'y', 8, 2, '#9aa3ad', spokes=6)
    for dy in (26, 34): a.line3((24, dy, 72), (-20, dy - 14, 96), '#3b3f45', 1); a.line3((40, dy, 72), (84, dy + 14, 48), '#3b3f45', 1)
    a.pline3([(62, 37, 60), (62, 37, 52)], '#3b3f45', 1)
    a.solid([[(56, 32, 44), (68, 32, 44), (68, 42, 44), (56, 42, 44)], [(54, 30, 52), (70, 30, 52), (70, 44, 52), (54, 44, 52)],
             [(56, 32, 44), (68, 32, 44), (70, 30, 52), (54, 30, 52)], [(68, 32, 44), (68, 42, 44), (70, 44, 52), (70, 30, 52)],
             [(68, 42, 44), (56, 42, 44), (54, 44, 52), (70, 44, 52)], [(56, 42, 44), (56, 32, 44), (54, 30, 52), (54, 44, 52)]], '#8f6a4a', 'metal', None)
    a.box(36, 50, 40, 50, 4, 14, YEL, sw=1); a.cyl((43, 45, 14), 'z', 3, 3, COPPER)

@M128('brick_factory', 'machines', "Briqueterie (ère suivante) : bâtiment en briques avec four tunnel, haute cheminée cerclée, tapis de briques crues, palettes de briques rouges empilées", era='next')
def _(a):
    a.shadow(4, 56, 4, 56, 6)
    a.cyl((14, 14, 0), 'z', 5, 52, BRICK, bands=(16, 32, 46)); smoke(a, 14, 14, 56, 2, '#9a9894')
    a.box(22, 58, 6, 40, 0, 24, BRICK, 'brick')
    a.gable(22, 58, 6, 40, 24, 10, '#8a8f96', axis='x', pat='metal', end=BRICK, endpat='brick')
    ry(a, 40.02, 30, 42, 2, 12, '#3b1d12'); ry(a, 40.03, 32, 40, 2, 9, GLOW)
    a.box(6, 22, 42, 50, 4, 6, '#5d6168', sw=.8)
    for k in range(4): a.box(8 + k * 3.5, 10.5 + k * 3.5, 43, 49, 6, 8, '#c4a27a', sw=.6)
    for x, y in ((36, 46), (46, 50)):
        a.box(x, x + 9, y, y + 9, 0, 1.5, WOOD, sw=.7)
        for z in range(3): a.box(x + .5, x + 8.5, y + .5, y + 8.5, 1.5 + z * 3, 4.5 + z * 3, '#c9643b', 'brick', 'brick', ps=.7)

@M128('turbine', 'machines', "Turbine à vapeur (ère suivante) : carter cylindrique horizontal en acier à ailettes, tuyau d'arrivée de vapeur en cuivre, manomètres en laiton, socle riveté", era='next', fp=(2, 1))
def _(a):
    a.shadow(2, 62, 2, 30, 10)
    a.box(2, 62, 4, 28, 0, 6, METAL, 'metal', 'metal')
    a.cyl((8, 16, 16), 'x', 10, 44, '#8f98a3', bands=[4 + 4 * k for k in range(10)])
    a.cyl((52, 16, 16), 'x', 6, 8, '#5d6168', bands=(4,))
    a.pipe([(16, 4, 30), (16, 4, 40), (36, 4, 40), (36, 10, 26)], 1.8, COPPER)
    for x in (24, 30):
        X, Y = a.P((x, 26, 26), False); a.circ2(X, Y, 2.8, '#f6f2ea', OUT, .9); a.circ2(X, Y, 3.2, 'none', BRASS, .8)

@M128('generator', 'machines', "Générateur (ère suivante) : dynamo à carter vert foncé et bobinages de cuivre apparents, volant entraîné par courroie, câbles noirs, voyant électrique jaune", era='next')
def _(a):
    a.shadow(6, 58, 10, 56, 12)
    a.box(6, 58, 12, 52, 0, 6, METAL, 'metal', 'metal')
    a.cyl((14, 32, 22), 'x', 13, 28, '#3f6a5a', bands=(3, 25))
    for k in range(6): a.cyl((18 + k * 3.4, 32, 22), 'x', 13.6, 1.6, COPPER, sw=.6)
    a.cyl((42, 32, 22), 'x', 4, 10, '#5d6168')
    a.wheel((52, 32, 22), 'x', 8, 2.5, '#9aa3ad', spokes=5)
    cable(a, [(20, 44, 8), (14, 58, .5), (2, 60, .5)]); cable(a, [(26, 44, 8), (24, 62, .5)])
    glowdot(a, (28, 32, 36), '#ffd36b', 2)

# ===================================================================== décor (nature/)
def D(aid, cap, **k): return asset(aid, 'nature', fp=(1, 1), margin=4, caption=cap, **k)
@D('berry_bush', "Buisson à baies : buisson vert foncé rond couvert de petites baies rouges et bleues")
def _(a):
    for p, r in (((12, 18, 4), 5), ((19, 12, 4), 5), ((17, 17, 8), 6.5), ((21, 20, 4), 4.5)): a.blob(p, r, '#4f8a3a')
    R = random.Random(1)
    for _ in range(12): X, Y = a.P((R.uniform(10, 22), R.uniform(10, 22), R.uniform(4, 12)), False); a.circ2(X, Y, .9, R.choice(['#d6453a', '#5a5ad6']), OUT, .35)
@D('fern', "Fougère : touffe de grandes feuilles de fougère vert vif qui s'écartent en éventail")
def _(a):
    X, Y = a.P((16, 16, 0))
    for k in range(7):
        t = math.radians(-160 + k * 23); L = 13 - abs(k - 3) * 1.2; ex, ey = X + L * math.cos(t), Y + L * .8 * math.sin(t) - 4
        a.path2(f"M{X},{Y} Q{(X + ex) / 2},{ey - 4} {ex},{ey}", 'none', OUT, 3.2, bbox=[(ex, ey), (X, Y)]); a.path2(f"M{X},{Y} Q{(X + ex) / 2},{ey - 4} {ex},{ey}", 'none', '#5fae3c', 2)
@D('reeds', "Roseaux : bouquet de hautes tiges vertes et brunes avec épis de massette marron, pour les bords d'eau")
def _(a):
    R = random.Random(3)
    for k in range(9):
        x, y = R.uniform(10, 22), R.uniform(10, 22); X, Y = a.P((x, y, 0)); h = R.uniform(14, 22); dx = R.uniform(-3, 3)
        a.line2((X, Y), (X + dx, Y - h), OUT, 2); a.line2((X, Y), (X + dx, Y - h), '#7a9a3a', 1.1)
        if k % 2 == 0: a.ell2(X + dx * .9, Y - h * .8, 1.3, 3, '#7a4a2a', OUT, .6)
@D('lily_pad', "Nénuphars : trois feuilles de nénuphar vertes flottantes à encoche et une fleur rose, à poser sur une tuile d'eau")
def _(a):
    for x, y, r in ((12, 14, 5), (20, 20, 6), (20, 10, 4)):
        X, Y = a.P((x, y, 0)); a.path2(f"M{X},{Y} L{X + r * 1.4},{Y - r * .3} A{r * 1.4},{r * .7} 0 1 1 {X + r * 1.3},{Y + r * .35} Z", a.grad('#5fae3c', 'v', .12), OUT, .9, bbox=[(X - r * 1.4, Y - r * .7), (X + r * 1.4, Y + r * .7)])
    X, Y = a.P((14, 20, 1))
    for k in range(6): t = k * math.pi / 3; a.ell2(X + 1.6 * math.cos(t), Y - 1.5 + .8 * math.sin(t), 1.8, 1, '#f08ab0', OUT, .4, rot=k * 60)
    a.circ2(X, Y - 1.6, .8, '#f2c94c', None)
@D('fallen_log', "Tronc couché : gros tronc d'arbre mort couché au sol, écorce brune, mousse et petit champignon dessus")
def _(a):
    a.shadow(2, 30, 10, 22, 4, .15)
    a.cyl((2, 16, 5), 'x', 5, 28, '#7a5236', bands=(8, 18), capcol='#d9b27a')
    X, Y = a.P((30, 16, 5)); a.ell2(X, Y, 3.5, 3.5, 'none', '#a8835a', .6)
    X, Y = a.P((14, 16, 10)); a.ell2(X, Y, 6, 2.2, MOSS, OUT, .6); a.ell2(X + 7, Y + 2, 2, 1.2, '#e86f5a', OUT, .5)
@D('mushrooms', "Champignons : groupe de trois champignons à chapeau rouge à pois blancs et deux petits bruns")
def _(a):
    for x, y, h, r, c in ((12, 18, 5, 3.5, '#d6453a'), (18, 14, 7, 4.5, '#d6453a'), (20, 20, 4, 3, '#d6453a'), (11, 12, 3, 2.2, '#a8714e'), (23, 16, 3, 2.2, '#a8714e')):
        X, Y = a.P((x, y, 0)); a.poly2([(X - 1, Y), (X + 1, Y), (X + .8, Y - h), (X - .8, Y - h)], '#f3efe4', OUT, .7)
        a.path2(f"M{X - r},{Y - h} Q{X},{Y - h - r * 1.6} {X + r},{Y - h} Z", a.grad(c, 'h', .18), OUT, .8, bbox=[(X - r, Y - h - r)])
        if c == '#d6453a':
            for dx in (-r * .4, r * .35): a.circ2(X + dx, Y - h - r * .45, .55, '#ffffff', None)
@D('mossy_rock', "Rocher moussu : rocher gris moyen arrondi recouvert d'une épaisse couche de mousse verte sur le dessus et un côté")
def _(a):
    a.shadow(5, 27, 5, 27, 6)
    rock(a, 6, 7, 19, 17, 13, '#8f8d88', 5, moss='#7fae3a')
@D('cairn', "Cairn : petit empilement de pierres plates grises de taille décroissante, repère de chemin")
def _(a):
    for k, (r, h) in enumerate(((9, 4), (7, 3.5), (5.5, 3), (4, 3), (2.6, 2.5))):
        z = sum(hh for _, hh in ((9, 4), (7, 3.5), (5.5, 3), (4, 3), (2.6, 2.5))[:k])
        a.cyl((16 + (k % 2) * .8, 16, z), 'z', r, h, ('#a19c92', '#b3ada2', '#9a958c')[k % 3], sw=.8)
@D('signpost', "Poteau indicateur : poteau en bois avec trois planchettes-flèches pointant dans des directions différentes, sans texte")
def _(a):
    a.shadow(14, 18, 14, 18, 4)
    post(a, 15, 15, 28, WOOD_D, 2)
    for z, d, c in ((24, 1, WOOD), (19, -1, '#c79a5e'), (14, 1, '#b5804a')):
        if d > 0: a.face([(13, 17.1, z), (27, 17.1, z), (29, 17.1, z + 2), (27, 17.1, z + 4), (13, 17.1, z + 4)], c, 'planks_h', n=(0, 1, 0), sw=.7, hl=False)
        else: a.face([(17.1, 4, z), (17.1, 18, z), (17.1, 18, z + 4), (17.1, 4, z + 4), (17.1, 2, z + 2)], c, 'planks_h', n=(1, 0, 0), sw=.7, hl=False)
@D('fence', "Clôture : segment de barrière en bois (deux poteaux, deux lisses horizontales) le long de l'axe x (nord-ouest → sud-est), raccordable")
def _(a):
    for x in (1, 29): a.box(x, x + 2.4, 15, 17.4, 0, 12, WOOD_D, sw=.7)
    for z in (4, 9): a.box(0, 32, 15.4, 17, z, z + 2, WOOD, sw=.7)
@D('gate', "Portail : petit portillon en bois à barreaux avec croisillon, entre deux poteaux, le long de l'axe x")
def _(a):
    for x in (0, 30): a.box(x, x + 2.6, 15, 17.6, 0, 15, WOOD_D, sw=.7); a.cone((x + 1.3, 16.3, 15), 1.8, 2.4, WOOD_D)
    a.face([(3, 16.3, 1), (29, 16.3, 1), (29, 16.3, 12), (3, 16.3, 12)], WOOD, 'planks_v', n=(0, 1, 0), sw=.8, hl=False, ps=1.3)
    a.line3((3, 16.4, 1.5), (29, 16.4, 11.5), WOOD_D, 1.4)
@D('barrel', "Tonneau : tonneau en bois cerclé de fer, debout")
def _(a): a.shadow(9, 23, 9, 23, 5); barrel(a, 16, 16)
@D('crate_stack', "Pile de caisses : trois caisses en bois clair empilées (deux en bas, une au-dessus)")
def _(a):
    a.shadow(5, 27, 5, 27, 6); crate(a, 5, 6, 0, 10); crate(a, 16, 12, 0, 10); crate(a, 9, 9, 10, 9)
@D('grain_sacks', "Sacs de grain : trois gros sacs de toile beige ficelés, empilés en pyramide")
def _(a):
    a.shadow(5, 27, 5, 27, 6)
    for x, y, z in ((8, 12, 0), (18, 16, 0), (13, 14, 6.5)):
        X, Y = a.P((x, y, z)); a.path2(f"M{X - 7},{Y} Q{X - 8},{Y - 8} {X - 3},{Y - 10} L{X + 3},{Y - 10} Q{X + 8},{Y - 8} {X + 7},{Y} Q{X},{Y + 3} {X - 7},{Y} Z",
                                     a.grad('#e2cfa0', 'h', .16), OUT, .9, bbox=[(X - 8, Y - 12), (X + 8, Y + 3)])
        a.path2(f"M{X - 3},{Y - 10} Q{X},{Y - 13} {X + 3},{Y - 10}", '#d6c08a', OUT, .7); a.line2((X - 3, Y - 9.5), (X + 3, Y - 9.5), '#8a6a3a', .8)
@D('lamp_post', "Lampadaire : réverbère en fonte noire avec lanterne vitrée allumée en haut")
def _(a):
    a.shadow(13, 19, 13, 19, 6, .15)
    a.cyl((16, 16, 0), 'z', 2.4, 3, '#2d2f35'); a.cyl((16, 16, 3), 'z', 1, 34, '#2d2f35', bands=(10,))
    a.box(13.5, 18.5, 13.5, 18.5, 37, 43, '#ffe08a', 'glass', 'glass'); a.pyramid(13, 19, 13, 19, 43, 3, '#2d2f35', None, o=.6)
    X, Y = a.P((16, 16, 40), False); a.circ2(X, Y, 8, '#fff3b0', None, op=.25)
@D('torch', "Torche : torche en bois plantée dans le sol, flamme orange vive")
def _(a):
    a.pipe([(16, 16, 0), (16, 16, 18)], 1, WOOD_D)
    X, Y = a.P((16, 16, 18)); a.ell2(X, Y, 2, 1, '#5a3a22', OUT, .7)
    a.path2(f"M{X - 3},{Y - 1} Q{X - 4},{Y - 7} {X},{Y - 12} Q{X + 4},{Y - 7} {X + 3},{Y - 1} Z", '#ff9a2f', OUT, .8, bbox=[(X - 4, Y - 12)])
    a.path2(f"M{X - 1.4},{Y - 1} Q{X - 1.6},{Y - 4} {X},{Y - 7} Q{X + 1.6},{Y - 4} {X + 1.4},{Y - 1} Z", '#ffe08a', None)
    a.circ2(X, Y - 5, 8, '#ffc36b', None, op=.2)
for f in range(4):
    def mk(f=f):
        def g(a):
            wing = (-6, -2, 4, 1)[f]
            X, Y = 24, 18
            for s in (-1, 1):
                a.path2(f"M{X},{Y} Q{X + s * 6},{Y + wing - 4} {X + s * 14},{Y + wing}", 'none', OUT, 3.2, bbox=[(X - 15, Y - 10), (X + 15, Y + 6)])
                a.path2(f"M{X},{Y} Q{X + s * 6},{Y + wing - 4} {X + s * 14},{Y + wing}", 'none', '#f6f6f2', 2)
                a.line2((X + s * 11, Y + wing - 1), (X + s * 14, Y + wing), '#3a3a3e', 1.6)
            a.ell2(X, Y + 1, 3.4, 2, '#f6f6f2', OUT, .9); a.poly2([(X + 3, Y), (X + 6, Y + .6), (X + 3, Y + 1.4)], '#f2a83a', OUT, .5)
        return g
    asset(f'seagull_f{f}', 'nature', 'fixed', caption=f"Mouette en vol vue de face, image {f + 1}/4 du battement d'ailes (boucle f0→f3), canevas 48×32, à déplacer au-dessus de la mer", canvas=(48, 32), anim='seagull', frame=f, frames=4)(mk())

# ===================================================================== sols (tiles/)
def T(aid, cap, **k): return asset(aid, 'tiles', 'tile', caption=cap, walkable=True, **k)
@T('grass_dry', "Herbe sèche jaune-vert pâle avec brins clairsemés")
def _(a): e = ground(a, '#b9b45a'); tufts(a, '#b9b45a', 8); specks(a, '#b9b45a', 10); e()
@T('grass_tall', "Hautes herbes vert foncé denses (prairie)")
def _(a): e = ground(a, '#5f9a3a'); tufts(a, '#5f9a3a', 22, 4); e()
@T('dirt_packed', "Terre battue lisse brun clair, quelques traces")
def _(a): e = ground(a, '#b48a5a'); specks(a, '#b48a5a', 8, (.4, .8), (-.12, .1)); cracks(a, '#b48a5a', 1); e()
@T('clay_cracked', "Argile sèche très craquelée en plaques, orange-brun")
def _(a): e = ground(a, '#c97a4a'); cracks(a, '#c97a4a', 10); e()
@T('sand_wet_2', "Sable mouillé foncé avec petites flaques et traces de vagues, variante")
def _(a):
    e = ground(a, '#c4a96f'); ripples(a, '#c4a96f', 3)
    X, Y = a.P((18, 14, 0), False); a.ell2(X, Y, 4, 1.6, '#8fc4c8', None, op=.8); e()
@T('pebbles', "Galets : sol couvert de galets ronds gris et beiges")
def _(a): e = ground(a, '#a99d88'); pebbles(a, '#bdb3a0', 12, (.8, 1.8)); e()
@T('moss', "Mousse : sol couvert d'une mousse vert vif moelleuse, petites touffes")
def _(a): e = ground(a, '#6faa3a'); specks(a, '#6faa3a', 30, (.6, 1.3), (-.15, .15)); e()
@T('snow_light', "Neige légère : fine couche de neige blanche laissant voir un peu d'herbe")
def _(a): e = ground(a, '#eef3f6'); specks(a, '#7fa85a', 7, (.4, .8), (0, 0)); specks(a, '#eef3f6', 10, (.4, .8), (-.08, 0)); e()
@T('volcanic', "Sol volcanique : roche basaltique noire avec fissures rougeoyantes orange")
def _(a):
    e = ground(a, '#3a3438'); slabs(a, '#3f383c')
    for _ in range(2):
        x, y = rp(a, 6); pts = []
        for _ in range(4): pts.append(a.P((x, y, 0), False)); x += a.rng.uniform(-4, 4); y += a.rng.uniform(-4, 4)
        a.pline2(pts, '#ff8a2f', 1.1, .9, track=False)
    e()
@T('ash', "Cendre : sol couvert de cendre grise poudreuse")
def _(a): e = ground(a, '#9a968f'); specks(a, '#9a968f', 26, (.4, .9), (-.15, .15)); e()

MATS = {'grass': ('#7fb24a', lambda a: (tufts(a, '#7fb24a', 5), None)), 'sand': ('#e6cf93', lambda a: specks(a, '#e6cf93', 8, (.3, .6))),
        'dirt': ('#a67748', lambda a: specks(a, '#a67748', 10)), 'stone': ('#a19c92', lambda a: slabs(a, '#a8a398'))}
NAMES = {'grass': 'herbe', 'sand': 'sable', 'dirt': 'terre', 'stone': 'roche'}
DIRS = {'n': 'coin nord', 'ne': 'bord nord-est', 'e': 'coin est', 'se': 'bord sud-est', 's': 'coin sud', 'sw': 'bord sud-ouest', 'w': 'coin ouest', 'nw': 'bord nord-ouest'}
for A_, B_ in (('grass', 'sand'), ('grass', 'dirt'), ('dirt', 'stone')):
    for d, dn in DIRS.items():
        def mk(A_=A_, B_=B_, d=d):
            def f(a):
                ca, deco_a = MATS[A_]; cb, deco_b = MATS[B_]
                e = ground(a, ca); deco_a(a)
                reg = edge_region(d, 13) if len(d) == 2 else corner_in(d, 15)
                pts = [a.P((x, y, 0), False) for x, y in reg(0)]
                cid = a.uid('c'); a.add(f'<clipPath id="{cid}"><polygon points="{a.fmt(pts)}"/></clipPath><g clip-path="url(#{cid})">')
                a.poly2([(-40, -10), (40, -10), (40, 45), (-40, 45)], a.grad(cb, 'v', .015), stroke=None, track=False); deco_b(a); a.add('</g>')
                edge = reg(0)[:10] if len(d) == 2 else reg(0)[1:]
                a.pline2([a.P((x, y, 0), False) for x, y in edge], shade(ca, -.25), 1.1, .7, track=False)
                if A_ == 'grass':
                    for x, y in edge[::2]:
                        X, Y = a.P((x, y, 0), False); a.line2((X, Y), (X - .8, Y - 2.4), shade(ca, -.2), .6); a.line2((X, Y), (X + .8, Y - 2.2), shade(ca, -.2), .6)
                e()
            return f
        T(f'tr_{A_}_{B_}_{d}', f"Transition {NAMES[A_]} → {NAMES[B_]} : tuile d'{NAMES[A_]} avec du {NAMES[B_]} sur le {dn}" + (" (coin rentrant)" if len(d) == 1 else ""), transition=[A_, B_, d])(mk())

def river(a, centers, width=10):
    e = ground(a, GRASS); tufts(a, GRASS, 4)
    for w, col in ((width + 3, '#c9b07a'), (width, WATER)):
        for c in centers: a.pline2([a.P((x, y, 0), False) for x, y in c], col, w * 1.15, 1, track=False)
    for c in centers: ripples(a, WATER, 1)
    e()
@T('river_straight', "Rivière droite : herbe traversée par un cours d'eau turquoise aux berges sableuses, du bord nord-est au bord sud-ouest")
def _(a): river(a, [[(16, -2), (16, 34)]])
@T('river_bend', "Rivière en coude : cours d'eau qui entre par le bord nord-est et ressort par le bord sud-est en tournant", )
def _(a): river(a, [[(16, -2), (16, 6), (19, 13), (26, 16), (34, 16)]])
@T('river_junction', "Confluence de rivière en T : cours d'eau droit nord-est ↔ sud-ouest avec un affluent qui part vers le bord sud-est")
def _(a): river(a, [[(16, -2), (16, 34)], [(16, 16), (34, 16)]])

# ===================================================================== eau animée (fx/)
for f in range(4):
    def mk(f=f):
        def g(a):
            R = random.Random(7)
            for k in range(7):
                x0, y0 = R.uniform(6, 26), R.uniform(6, 26); ph = (f + k) % 4
                X, Y = a.P((x0, y0, 0), False); X += 34; Y += 1
                w = 4 + ph * 1.2; op = (.9, .75, .5, .25)[ph]
                a.pline2([(X - w, Y), (X - w / 2, Y - .7), (X, Y), (X + w / 2, Y - .7), (X + w, Y)], '#ffffff', 1.1, op, track=False)
        return g
    asset(f'foam_f{f}', 'fx', 'fixed', caption=f"Écume animée, image {f + 1}/4 (boucle f0→f3) : petites crêtes d'écume blanche, calque transparent 68×34 à superposer sur une tuile d'eau (même ancrage que les tuiles)", canvas=(68, 34), anim='foam', frame=f, frames=4)(mk())

@asset('waterfall', 'fx', 'fixed', caption="Cascade : chute d'eau turquoise verticale avec stries blanches et nuage d'écume en bas, 64×96, à poser contre un bord de falaise", canvas=(64, 96))
def _(a):
    a.poly2([(18, 0), (46, 0), (48, 80), (16, 80)], a.grad('#5fc4d0', 'h', .15), OUT, 1.2, track=False)
    for x in (22, 28, 34, 40): a.line2((x, 2), (x + (x - 32) * .05, 78), '#e6fbfc', 1.3, .7)
    for x, y, r in ((18, 82, 7), (28, 86, 8), (40, 84, 8), (48, 82, 6), (32, 78, 6)): a.circ2(x, y, r, a.rgrad('#ffffff'), '#c8d8dc', .7)
