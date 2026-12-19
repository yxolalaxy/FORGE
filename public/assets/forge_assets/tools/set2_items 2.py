from engine import *
from icons import sh, pth, hl, gear2, lump, ingot, WOOD, WOOD_D, IRON, STEEL, COPPER, BRASS

def S(aid, cap, px=64, **k): return asset(aid, 'sites', 'icon', caption=cap, px=px, **k)
def IC(aid, cap, **k): return asset(aid, 'icons', 'icon', caption=cap, **k)

def sparkle(a, x, y, r, col='#ffffff', op=.95):
    a.path2(f"M{x},{y - r} Q{x + r * .18},{y - r * .18} {x + r},{y} Q{x + r * .18},{y + r * .18} {x},{y + r} Q{x - r * .18},{y + r * .18} {x - r},{y} Q{x - r * .18},{y - r * .18} {x},{y - r} Z", col, None, op=op)
def halo(a, cx=28, cy=28, r=30):
    gid = a.uid('h')
    a.defs.append(f'<radialGradient id="{gid}"><stop offset="0.45" stop-color="#ffd970" stop-opacity="0.55"/><stop offset="1" stop-color="#ffd970" stop-opacity="0"/></radialGradient>')
    a.circ2(cx, cy, r, f'url(#{gid})', None)

# --------------------------------------------------------------------- gemmes
def brilliant(a, col, w=1.0, sparkles=1):
    L, R_, T, G, C = 28 - 22 * w, 28 + 22 * w, 12, 24, 52
    crown = [(28 - 13 * w, T), (28 + 13 * w, T), (R_, G), (L, G)]
    sh(a, crown, shade(col, .25), 1.6, 'v', .1)
    sh(a, [(L, G), (R_, G), (28, C)], col, 1.6, 'h', .22)
    for x in (-6.5, 6.5): a.line2((28 + x * w, T), (28 + x * 1.6 * w, G), shade(col, -.25), .9)
    for x in (-13, -6, 6, 13): a.line2((28 + x * 1.5 * w, G), (28, C), shade(col, -.3), .9)
    a.line2((L, G), (R_, G), shade(col, -.35), 1)
    a.poly2([(28 - 9 * w, 14), (28 - 3 * w, 14), (28 - 7 * w, 22), (28 - 14 * w, 22)], '#ffffff', None, op=.55)
    for k in range(sparkles): sparkle(a, 44 - k * 30, 12 + k * 30, 5)

@S('gem_quartz', "Quartz : cristal de quartz blanc laiteux taillé en prisme hexagonal à pointe, reflets nacrés")
def _(a):
    sh(a, [(18, 50), (18, 22), (28, 8), (38, 22), (38, 50), (28, 54)], '#e9e6ee', 1.6, 'h', .12)
    for p, q in (((28, 8), (28, 54)), ((18, 22), (28, 27)), ((38, 22), (28, 27)), ((28, 27), (28, 27))): a.line2(p, q, '#b9b3c4', 1)
    a.poly2([(20, 24), (24, 18), (24, 46), (20, 48)], '#ffffff', None, op=.6)
    sh(a, [(40, 52), (40, 34), (46, 26), (52, 34), (52, 52), (46, 55)], '#dcd8e4', 1.4, 'h', .12)
    sparkle(a, 14, 14, 4.5)
@S('gem_amethyste', "Améthyste : pierre violette taillée en brillant, facettes et reflet blanc")
def _(a): brilliant(a, '#9b59c9')
@S('gem_emeraude', "Émeraude : pierre verte en taille émeraude (rectangle à pans coupés, gradins concentriques)")
def _(a):
    o = [(16, 8), (40, 8), (48, 16), (48, 42), (40, 50), (16, 50), (8, 42), (8, 16)]
    sh(a, o, '#2fa86a', 1.6, 'd', .2)
    i = [(21, 15), (35, 15), (41, 21), (41, 37), (35, 43), (21, 43), (15, 37), (15, 21)]
    a.poly2(i, a.grad('#5fd096', 'd', .15), '#1f7a4a', 1)
    for p, q in zip(o, i): a.line2(p, q, '#1f7a4a', .9)
    a.poly2([(18, 18), (26, 18), (19, 30)], '#ffffff', None, op=.5); sparkle(a, 44, 12, 4.5)
@S('gem_saphir', "Saphir : pierre bleu profond taillée en ovale, facettes rayonnantes")
def _(a):
    a.ell2(28, 30, 21, 24, a.grad('#2f5fc4', 'd', .22), OUT, 1.6)
    a.ell2(28, 30, 11, 13, a.grad('#5a8ae8', 'd', .15), '#1f3f8a', 1)
    for k in range(8):
        t = 2 * math.pi * k / 8
        a.line2((28 + 11 * math.cos(t), 30 + 13 * math.sin(t)), (28 + 21 * math.cos(t), 30 + 24 * math.sin(t)), '#1f3f8a', .9)
    a.ell2(22, 21, 5, 3, '#ffffff', None, op=.5, rot=-30); sparkle(a, 46, 10, 4.5)
@S('gem_rubis', "Rubis : pierre rouge vif taillée en coussin (carré arrondi), table centrale, facettes")
def _(a):
    a.path2("M14,8 L42,8 Q50,8 50,16 L50,42 Q50,50 42,50 L14,50 Q6,50 6,42 L6,16 Q6,8 14,8 Z", a.grad('#d6283f', 'd', .22), OUT, 1.6, bbox=[(6, 8), (50, 50)])
    a.poly2([(19, 18), (37, 18), (40, 29), (37, 40), (19, 40), (16, 29)], a.grad('#f0566a', 'd', .15), '#8f1a2a', 1)
    for p, q in (((6, 8), (19, 18)), ((50, 8), (37, 18)), ((50, 50), (37, 40)), ((6, 50), (19, 40)), ((6, 29), (16, 29)), ((50, 29), (40, 29))): a.line2(p, q, '#8f1a2a', .9)
    a.poly2([(21, 20), (28, 20), (22, 30)], '#ffffff', None, op=.5); sparkle(a, 47, 8, 4.5)
@S('gem_diamant', "Diamant : pierre blanche cristalline taillée en brillant, reflets bleutés et étincelles")
def _(a):
    brilliant(a, '#cfe9f7', 1.0, 2); sparkle(a, 50, 34, 3.5, '#ffffff')

# --------------------------------------------------------------------- poissons
def fish(a, body, belly, L=46, H=16, x0=6, tail='fork', stripes=None, finlets=None, spots=None, rostrum=0, lobed=False):
    cy = 30; x1 = x0 + L
    d = (f"M{x0},{cy} Q{x0 + L * .25},{cy - H} {x0 + L * .6},{cy - H * .8} Q{x1 - 4},{cy - H * .45} {x1},{cy} "
         f"Q{x1 - 4},{cy + H * .45} {x0 + L * .6},{cy + H * .75} Q{x0 + L * .25},{cy + H * .9} {x0},{cy} Z")
    # nageoires
    a.path2(f"M{x0 + L * .35},{cy - H * .85} Q{x0 + L * .5},{cy - H * 1.5} {x0 + L * .65},{cy - H * .78} Z", shade(body, -.15), OUT, 1.1, bbox=[(x0, cy - H * 1.6)])
    if tail == 'fork':
        a.path2(f"M{x1 - 1},{cy} L{x1 + 9},{cy - H * .75} Q{x1 + 5},{cy} {x1 + 9},{cy + H * .75} Z", shade(body, -.1), OUT, 1.2, bbox=[(x1 + 9, cy - H), (x1 + 9, cy + H)])
    else:
        a.path2(f"M{x1 - 1},{cy} Q{x1 + 8},{cy - H * .8} {x1 + 10},{cy} Q{x1 + 8},{cy + H * .8} {x1 - 1},{cy} Z", shade(body, -.1), OUT, 1.2, bbox=[(x1 + 10, cy - H), (x1 + 10, cy + H)])
    if rostrum: a.pline2([(x0 + 1, cy - 1), (x0 - rostrum, cy - 2)], OUT, 3.2); a.pline2([(x0 + 1, cy - 1), (x0 - rostrum, cy - 2)], shade(body, .1), 1.8)
    gid = a.uid('fb')
    a.defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{shade(body, .1)}"/><stop offset="0.55" stop-color="{body}"/><stop offset="0.62" stop-color="{belly}"/><stop offset="1" stop-color="{shade(belly, -.1)}"/></linearGradient>')
    a.path2(d, f'url(#{gid})', OUT, 1.6, bbox=[(x0, cy - H), (x1, cy + H)])
    if stripes:
        for k in range(5):
            x = x0 + L * (.35 + k * .11)
            a.path2(f"M{x},{cy - H * .75} Q{x + 3},{cy - H * .45} {x},{cy - H * .2}", 'none', stripes, 1.2)
    if finlets:
        for k in range(4):
            x = x0 + L * (.7 + k * .07); a.poly2([(x, cy - H * .5 + k * .8), (x + 1.5, cy - H * .75 + k), (x + 3, cy - H * .45 + k * .8)], finlets, OUT, .5)
            a.poly2([(x, cy + H * .5 - k * .8), (x + 1.5, cy + H * .75 - k), (x + 3, cy + H * .45 - k * .8)], finlets, OUT, .5)
    if spots:
        R = random.Random(body)
        for _ in range(9): a.circ2(R.uniform(x0 + L * .2, x0 + L * .85), R.uniform(cy - H * .55, cy + H * .4), R.uniform(.8, 1.5), spots, None, op=.85)
    if lobed:
        for fx, fy in ((x0 + L * .4, cy + H * .85), (x0 + L * .62, cy + H * .7), (x0 + L * .7, cy - H * .75)):
            a.ell2(fx, fy + (3 if fy > cy else -3), 3.5, 2, shade(body, -.1), OUT, 1, rot=30)
    a.path2(f"M{x0 + L * .22},{cy - H * .55} Q{x0 + L * .27},{cy} {x0 + L * .22},{cy + H * .55}", 'none', shade(body, -.35), 1)
    a.circ2(x0 + L * .12, cy - H * .2, 2.2, '#ffffff', OUT, .8); a.circ2(x0 + L * .12, cy - H * .2, 1, '#1a1a1a', None)
    a.path2(f"M{x0 + L * .3},{cy - H * .65} Q{x0 + L * .55},{cy - H * .78} {x0 + L * .8},{cy - H * .42}", 'none', '#ffffff', 1.2, op=.5)

@S('fish_sardine', "Sardine : petit poisson fin et argenté, dos bleu-gris, vue de côté")
def _(a): fish(a, '#6f8fa8', '#e8eef2', 44, 11)
@S('fish_maquereau', "Maquereau : poisson fuselé vert-bleu à rayures sombres ondulées sur le dos, ventre argenté, vue de côté")
def _(a): fish(a, '#3f9a9a', '#e6eef0', 46, 14, stripes='#1f4a52')
@S('fish_thon', "Thon : poisson massif bleu nuit, ventre argenté, petites pinnules jaunes vers la queue, vue de côté")
def _(a): fish(a, '#263f6a', '#d6dee6', 48, 20, finlets='#f2c94c')
@S('fish_espadon', "Espadon : poisson gris-bleu allongé avec un long rostre pointu en épée, haute nageoire dorsale, vue de côté")
def _(a): fish(a, '#4f6f8f', '#dfe6ec', 42, 15, x0=14, rostrum=15)
@S('fish_homard', "Homard : homard rouge-brun vu de dessus, deux grosses pinces, antennes, queue en éventail")
def _(a):
    for d in ("M24,16 Q16,4 6,2", "M32,16 Q40,4 50,2"): a.path2(d, 'none', OUT, 2.2, bbox=[(4, 1), (52, 16)]); a.path2(d, 'none', '#c4553f', 1)
    for sx in (-1, 1):
        a.pline2([(28 + sx * 4, 22), (28 + sx * 12, 18), (28 + sx * 16, 10)], OUT, 4.4); a.pline2([(28 + sx * 4, 22), (28 + sx * 12, 18), (28 + sx * 16, 10)], '#a8402f', 2.8)
        a.ell2(28 + sx * 17, 8, 5, 7.5, a.grad('#b8452f', 'd', .2), OUT, 1.3, rot=sx * 20)
        a.line2((28 + sx * 17, 4), (28 + sx * 17, 1), OUT, 1.6)
        for k in range(3): a.line2((28 + sx * 5, 28 + k * 4), (28 + sx * 11, 30 + k * 4), OUT, 1.2)
    a.ell2(28, 25, 7, 9, a.grad('#b8452f', 'h', .2), OUT, 1.4)
    for k in range(4): a.ell2(28, 36 + k * 4.2, 6 - k * .6, 3, a.grad('#c4553f', 'h', .2), OUT, 1.2)
    a.path2("M28,50 L19,56 L28,54 L37,56 Z", '#a8402f', OUT, 1.2, bbox=[(19, 50), (37, 56)])
    for sx in (-1, 1): a.circ2(28 + sx * 3, 18, 1.2, '#1a1a1a', None)
@S('fish_perle', "Huître perlière : huître grise entrouverte, intérieur nacré, perle blanche brillante au centre")
def _(a):
    pth(a, "M6,36 Q28,58 50,36 Q28,42 6,36 Z", '#8f8a84', [(6, 36), (50, 52)], amt=.2)
    a.path2("M8,36 Q28,46 48,36 Q28,30 8,36 Z", a.grad('#e8eef4', 'v', .12), OUT, 1, bbox=[(8, 30), (48, 46)])
    pth(a, "M6,34 Q10,8 28,8 Q46,8 50,34 Q28,26 6,34 Z", '#9a948c', [(6, 8), (50, 34)], amt=.2)
    for k in range(4): a.path2(f"M{12 + k * 9},{30 - k % 2} Q{20 + k * 5},{16} {28},{11}", 'none', '#6f6a64', .8)
    a.circ2(28, 37, 5.5, a.rgrad('#f6f2ec'), OUT, 1.1); a.circ2(26.5, 35.5, 1.6, '#ffffff', None); sparkle(a, 38, 30, 3)

# --------------------------------------------------------------------- consommables
@S('item_lampe_mineur', "Lampe de mineur : lampe à huile en laiton avec cheminée grillagée, petite flamme et crochet de suspension")
def _(a):
    a.path2("M28,4 Q34,4 34,9", 'none', OUT, 2.6, bbox=[(26, 2), (36, 10)]); a.path2("M28,4 Q34,4 34,9", 'none', BRASS, 1.4)
    sh(a, [(22, 10), (34, 10), (36, 16), (20, 16)], BRASS, 1.4)
    a.poly2([(21, 16), (35, 16), (35, 32), (21, 32)], a.grad('#ffe7a0', 'h', .15), OUT, 1.4)
    for x in (24.5, 28, 31.5): a.line2((x, 16), (x, 32), '#8a6a2a', .9)
    a.path2("M28,30 Q25,25 28,20 Q31,25 28,30 Z", '#ff9a2f', None)
    sh(a, [(18, 32), (38, 32), (42, 44), (40, 50), (16, 50), (14, 44)], BRASS, 1.6, 'h', .2)
    a.line2((15, 44), (41, 44), shade(BRASS, -.35), 1); hl(a, [(19, 36), (17, 46)], '#fff4c8', 1.6, .6)
@S('item_explosif', "Explosif : fagot de cinq bâtons de dynamite rouges liés par une ficelle, mèche qui dépasse avec une étincelle")
def _(a):
    for k, (x, y) in enumerate(((14, 18), (24, 14), (34, 18), (19, 26), (29, 26))):
        a.poly2([(x, y), (x + 10, y), (x + 10, y + 30), (x, y + 30)], a.grad('#d6453a', 'h', .2), OUT, 1.3)
        a.ell2(x + 5, y, 5, 1.8, '#f3c9a0', OUT, .9)
    for y in (32, 44): a.pline2([(12, y), (46, y)], '#d9bf8a', 2, 1)
    a.path2("M29,26 Q36,14 30,6 Q26,2 34,0", 'none', '#5a4a3a', 1.4, bbox=[(26, 0), (36, 26)])
    sparkle(a, 35, 1, 4.5, '#ffd36b')
@S('item_appat', "Appât : petit pot en terre rempli de terre brune, ver rose accroché à un hameçon qui dépasse")
def _(a):
    a.path2("M12,30 L44,30 L40,52 L16,52 Z", a.grad('#b8794e', 'h', .2), OUT, 1.5, bbox=[(12, 30), (44, 52)])
    a.ell2(28, 30, 16, 4, '#5a3a22', OUT, 1.3)
    a.path2("M34,30 L34,8 Q34,4 38,4 Q42,4 42,9 L42,12", 'none', OUT, 2.6, bbox=[(32, 2), (44, 30)]); a.path2("M34,30 L34,8 Q34,4 38,4 Q42,4 42,9 L42,12", 'none', '#a7aeb6', 1.4)
    d = "M38,8 Q30,12 36,16 Q42,20 34,24 Q28,27 32,30"
    a.path2(d, 'none', OUT, 4); a.path2(d, 'none', '#f08a8a', 2.6)
@S('item_appat_luxe', "Appât de luxe : bocal en verre à couvercle doré contenant un appât doré lumineux")
def _(a):
    halo(a, 28, 32, 24)
    a.poly2([(14, 16), (42, 16), (44, 50), (12, 50)], a.grad('#cfeaf2', 'h', .1), OUT, 1.5, op=None)
    a.poly2([(12, 10), (44, 10), (44, 17), (12, 17)], a.grad(BRASS, 'v', .2), OUT, 1.5)
    d = "M20,40 Q26,30 30,36 Q34,42 38,32"
    a.path2(d, 'none', OUT, 5); a.path2(d, 'none', '#f2c94c', 3.4)
    hl(a, [(17, 22), (16, 44)], '#ffffff', 2, .7); sparkle(a, 40, 24, 3.5, '#fff3b0')

# --------------------------------------------------------------------- légendaires (96 px, halo doré)
@S('legend_cristal_naica', "Cristal de Naica (légendaire) : immense cristal de gypse translucide blanc-ambré, long prisme pointu en biais, halo doré discret", px=96, rarity='legendaire')
def _(a):
    halo(a)
    def prism(x, y, L, w, ang, c):
        t = math.radians(ang); ux, uy = math.cos(t), -math.sin(t); nx, ny = -uy, ux
        b0 = (x - nx * w, y - ny * w); b1 = (x + nx * w, y + ny * w)
        t0 = (b0[0] + ux * L, b0[1] + uy * L); t1 = (b1[0] + ux * L, b1[1] + uy * L)
        tip = (x + ux * (L + w * 1.6), y + uy * (L + w * 1.6)); mid0 = (x + ux * L * .02, y + uy * L * .02)
        m0 = (x + ux * 0, y), 
        cA = ((b0[0] + x) / 2, (b0[1] + y) / 2); tA = (cA[0] + ux * L, cA[1] + uy * L)
        a.poly2([b0, (x, y), (x + ux * L, y + uy * L), t0], a.grad(shade(c, .12), 'h', .08), OUT, 1.3)
        a.poly2([(x, y), b1, t1, (x + ux * L, y + uy * L)], a.grad(shade(c, -.12), 'h', .08), OUT, 1.3)
        a.poly2([t0, (x + ux * L, y + uy * L), tip], shade(c, .25), OUT, 1.2)
        a.poly2([(x + ux * L, y + uy * L), t1, tip], shade(c, .02), OUT, 1.2)
        a.line2((b0[0] + nx * w * .4 + ux * 4, b0[1] + ny * w * .4 + uy * 4), (t0[0] + nx * w * .4 - ux * 4, t0[1] + ny * w * .4 - uy * 4), '#ffffff', 1.4, .55)
    a.ell2(28, 50, 18, 4, '#8f8577', OUT, 1.2)
    prism(34, 50, 22, 4, 70, '#efe3c6')
    prism(18, 50, 40, 6, 58, '#f3ead4')
    prism(38, 50, 16, 3.5, 105, '#eadcbc')
    sparkle(a, 47, 10, 4)

@S('legend_pepite_welcome', "Pépite « Welcome » (légendaire) : énorme pépite d'or brut bosselée et brillante, halo doré discret", px=96, rarity='legendaire')
def _(a):
    halo(a)
    lump(a, 28, 32, 22, '#e6b13a', 21, 13)
    R = random.Random(2)
    for _ in range(6): a.circ2(R.uniform(16, 40), R.uniform(24, 40), R.uniform(1.5, 3), shade('#e6b13a', -.2), None, op=.8)
    sparkle(a, 20, 20, 5); sparkle(a, 40, 38, 3.5)
@S('legend_perle_puerto', "Perle de Puerto (légendaire) : grosse perle noire aux reflets irisés vert, violet et bleu, posée dans une coquille nacrée, halo doré discret", px=96, rarity='legendaire')
def _(a):
    halo(a)
    a.path2("M4,42 Q28,60 52,42 Q28,34 4,42 Z", a.grad('#e8eef4', 'v', .12), OUT, 1.4, bbox=[(4, 34), (52, 56)])
    gid = a.uid('pp')
    a.defs.append(f'<radialGradient id="{gid}" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#9fb8c8"/><stop offset="0.35" stop-color="#4a3a6a"/><stop offset="0.7" stop-color="#1e2a2e"/><stop offset="1" stop-color="#2a4a3a"/></radialGradient>')
    a.circ2(28, 30, 15, f'url(#{gid})', OUT, 1.5)
    a.path2("M17,34 Q28,44 39,34", 'none', '#5fd0a0', 1.4, op=.6); a.path2("M19,24 Q24,18 32,18", 'none', '#c49af0', 1.4, op=.6)
    a.circ2(23, 24, 3, '#ffffff', None, op=.8); sparkle(a, 44, 16, 4)
@S('legend_coelacanthe', "Cœlacanthe (légendaire) : gros poisson préhistorique bleu-gris tacheté de blanc, nageoires lobées charnues, queue à trois lobes, halo doré discret", px=96, rarity='legendaire')
def _(a):
    halo(a)
    fish(a, '#4a6a8a', '#7f97ac', 44, 18, x0=4, tail='round', spots='#e6eef4', lobed=True)

# --------------------------------------------------------------------- B : icônes
@IC('hard_coal', "Houille : morceaux de charbon minéral noir anthracite anguleux et brillants, reflets bleutés (différent du charbon de bois)")
def _(a):
    for (pts, c) in (([(8, 40), (18, 24), (32, 28), (30, 46), (14, 50)], '#26272c'), ([(26, 22), (38, 10), (50, 20), (46, 38), (32, 34)], '#2d2f35'), ([(28, 44), (36, 32), (50, 38), (46, 52), (32, 54)], '#222327')):
        sh(a, pts, c, 1.5, 'd', .25)
        hl(a, [pts[0], pts[1]], '#9fb8d6', 1.6, .8); hl(a, [pts[1], pts[2]], '#d6e4f2', 1.0, .6)
@IC('coke', "Coke : morceaux de coke gris argenté, poreux et criblés de petits trous")
def _(a):
    for (x, y, r, s) in ((20, 36, 14, 4), (38, 32, 12, 5), (28, 22, 10, 6)):
        lump(a, x, y, r, '#8f939a', s, 9)
        R = random.Random(s)
        for _ in range(7): a.circ2(x + R.uniform(-r * .6, r * .6), y + R.uniform(-r * .5, r * .5), R.uniform(.7, 1.6), '#4a4d52', None)
@IC('pipe', "Tuyau : tuyau de fer gris coudé à 90°, brides boulonnées aux deux extrémités")
def _(a):
    d = "M10,18 L30,18 Q42,18 42,30 L42,48"
    a.path2(d, 'none', OUT, 14, bbox=[(6, 10), (50, 52)]); a.path2(d, 'none', '#8f98a3', 11)
    a.path2("M10,14 L30,14 Q46,14 46,30 L46,48", 'none', '#c7ced6', 2, op=.7)
    for pts in ([(6, 9), (12, 9), (12, 27), (6, 27)], [(33, 44), (51, 44), (51, 50), (33, 50)]):
        sh(a, pts, '#6d727a', 1.4)
    for x, y in ((9, 12), (9, 24), (36, 47), (48, 47)): a.circ2(x, y, 1.2, '#3b3f45', None)
@IC('piston', "Piston : tête de piston cylindrique en acier avec segments, bielle articulée en dessous")
def _(a):
    a.cyl((0, 0, 14), 'z', 11, 14, '#9aa3ad', bands=(3, 6, 9), sw=1.5)
    a.pipe([(0, 0, 14), (10, 10, -12)], 2.4, '#7d848d')
    X, Y = a.P((10, 10, -12)); a.circ2(X, Y, 5, '#7d848d', OUT, 1.4); a.circ2(X, Y, 2, '#3b3f45', None)
@IC('boiler', "Chaudière : chaudière cylindrique horizontale en tôle rivetée bleu-gris, cheminée et manomètre en laiton")
def _(a):
    a.cyl((0, 0, 14), 'x', 13, 34, '#6f8aa0', bands=(4, 17, 30), sw=1.5)
    for k in range(5): a.bolt((4 + k * 6.5, 13, 18), .8)
    a.cyl((10, 0, 26), 'z', 3, 10, '#5d6168', bands=(8,))
    X, Y = a.P((26, 0, 28), False); a.circ2(X, Y, 4.5, '#f6f2ea', OUT, 1.3); a.circ2(X, Y, 5, 'none', BRASS, 1); a.line2((X, Y), (X + 2.5, Y - 2), '#d6453a', .9)
@IC('steam_motor', "Moteur à vapeur : petit moteur compact, cylindre bleu-gris, volant d'inertie à rayons, tuyau en laiton")
def _(a):
    a.box(0, 34, 0, 16, 0, 5, '#5d6168', None, None, sw=1.4)
    a.wheel((6, 0, 14), 'y', 10, 3, '#9aa3ad', spokes=6)
    a.cyl((16, 8, 12), 'x', 6, 16, '#6f8aa0', bands=(3, 13))
    a.pipe([(22, 8, 18), (22, 8, 24), (30, 8, 24)], 1, BRASS)
@IC('crate', "Cagette : cagette en lattes de bois clair ajourées, vue en trois-quarts, vide")
def _(a):
    a.box(0, 34, 0, 26, 0, 1.5, '#c79a5e', sw=1.2)
    for z in (2, 9):
        a.box(0, 34, 25, 26.5, z, z + 4.5, '#d9a868', sw=1.1)
        a.box(33, 34.5, 0, 26, z, z + 4.5, '#c79a5e', sw=1.1)
    for x, y in ((0, 25), (33, 25), (33, 0)): a.box(x, x + 2, y, y + 2, 0, 15, '#a8713f', sw=1)
    for z in (2, 9): a.box(0, 34, 0, 1.2, z, z + 4.5, '#d9a868', sw=1)

# --------------------------------------------------------------------- H : icônes d'ères suivantes
@IC('lightbulb', "Ampoule : ampoule en verre allumée avec filament orange, culot à vis en laiton, rayons de lumière")
def _(a):
    for k in range(7):
        t = math.pi * (1.1 + k * .8 / 6); a.line2((28 + 20 * math.cos(t), 22 + 20 * math.sin(t)), (28 + 26 * math.cos(t), 22 + 26 * math.sin(t)), '#f2c94c', 2)
    a.path2("M20,40 Q12,32 12,22 Q12,6 28,6 Q44,6 44,22 Q44,32 36,40 Z", a.rgrad('#fff3b0'), OUT, 1.6, bbox=[(12, 6), (44, 40)])
    a.path2("M23,36 L25,24 L28,30 L31,24 L33,36", 'none', '#ff8a2f', 1.3)
    sh(a, [(20, 40), (36, 40), (35, 50), (21, 50)], BRASS, 1.5, 'h', .2)
    for y in (43.5, 47): a.line2((20.5, y), (35.5, y), shade(BRASS, -.4), 1)
    a.poly2([(25, 50), (31, 50), (29, 54), (27, 54)], '#5d6168', OUT, 1)
@IC('rail', "Rail : tronçon de voie ferrée, deux rails d'acier posés sur trois traverses en bois, vue isométrique")
def _(a):
    for x in (2, 16, 30): a.box(x, x + 6, -4, 26, 0, 3, WOOD, sw=1.2)
    for y in (3, 17):
        a.box(-2, 40, y, y + 3, 3, 5.5, '#7d848d', sw=1.1); a.box(-2, 40, y + .7, y + 2.3, 5.5, 7, '#b3bac2', sw=1)
@IC('wagon', "Wagon : wagonnet de mine en fer riveté sur quatre petites roues, rempli de minerai")
def _(a):
    for y in (2, 20): a.wheel((6, y, 4), 'y', 4, 2, '#5d6168', spokes=0)
    a.solid([[(2, 2, 6), (34, 2, 6), (34, 22, 6), (2, 22, 6)], [(-2, -2, 22), (38, -2, 22), (38, 26, 22), (-2, 26, 22)],
             [(2, 2, 6), (34, 2, 6), (38, -2, 22), (-2, -2, 22)], [(34, 2, 6), (34, 22, 6), (38, 26, 22), (38, -2, 22)],
             [(34, 22, 6), (2, 22, 6), (-2, 26, 22), (38, 26, 22)], [(2, 22, 6), (2, 2, 6), (-2, -2, 22), (-2, 26, 22)]], '#7d848d', 'metal', None)
    for x, y in ((8, 6), (16, 12), (26, 8), (12, 18), (24, 18)): a.blob((x, y, 22), 3.4, '#7a6a5a', 1)
    for y in (2, 20): a.wheel((28, y + 2, 4), 'y', 4, 2, '#5d6168', spokes=0)
@IC('rivet_box', "Boîte de rivets : petite boîte en bois ouverte remplie de rivets en acier à tête ronde")
def _(a):
    a.box(0, 32, 0, 22, 0, 12, WOOD, 'planks_h', None, sw=1.4)
    a.poly3([(1.5, 1.5, 12), (30.5, 1.5, 12), (30.5, 20.5, 12), (1.5, 20.5, 12)], '#3b2a20', sw=.9)
    R = random.Random(9)
    for _ in range(14):
        X, Y = a.P((R.uniform(4, 28), R.uniform(4, 18), 12.3), False); a.ell2(X, Y, 2.4, 1.5, a.rgrad('#b3bac2'), OUT, .7)
@IC('sheet_metal', "Tôle : pile de trois plaques de tôle d'acier fines et brillantes, légèrement décalées")
def _(a):
    for k in range(3):
        a.box(k * 3, 34 + k * 3, -k * 2, 24 - k * 2, k * 3.4, k * 3.4 + 2, ('#9aa3ad', '#b3bac2', '#c7ced6')[k], None, None, sw=1.3)
    a.line3((12, 18, 8.9), (32, 18, 8.9), '#ffffff', 1.6, .8)
@IC('hardened_steel', "Acier trempé : lingot d'acier sombre aux reflets de trempe bleu et violet")
def _(a):
    ingot(a, '#4a5a7a')
    a.line3((5, 13, 10.1), (30, 5, 10.1), '#c49af0', 1.6, .6); a.line3((8, 13, 10.1), (31, 8, 10.1), '#7fb3f0', 1.4, .6)
@IC('oil', "Pétrole : baril métallique noir cerclé avec une goutte de pétrole noire et brillante devant")
def _(a):
    a.cyl((0, 0, 0), 'z', 13, 28, '#2d2f35', bands=(6, 22), sw=1.5)
    X, Y = a.P((0, 0, 28), False); a.circ2(X + 6, Y + 1, 1.6, '#5d6168', OUT, .7)
    X, Y = a.P((14, 16, 0), False)
    a.path2(f"M{X},{Y - 18} Q{X + 9},{Y - 6} {X},{Y} Q{X - 9},{Y - 6} {X},{Y - 18} Z", a.grad('#1a1a1e', 'h', .25), OUT, 1.4, bbox=[(X - 9, Y - 18), (X + 9, Y)])
    a.ell2(X - 2.5, Y - 7, 1.5, 3, '#9fb8d6', None, op=.8)
