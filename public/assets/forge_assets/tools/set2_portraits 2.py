from engine import *

CX = 128
def P_(aid, cap, **k): return asset(aid, 'characters', 'fixed', caption=cap, canvas=(256, 256), kind_note='portrait buste', **k)

def eye(a, x, y, mood, iris='#3a2a20', closed=False, skin='#f2c7a0'):
    if closed:
        a.path2(f"M{x - 7},{y} Q{x},{y + 6} {x + 7},{y}", 'none', OUT, 3); return
    a.ell2(x, y, 8, 9, '#ffffff', OUT, 2.4)
    a.circ2(x + 1, y + 1, 5.2, iris, None); a.circ2(x + 1, y + 1, 2.6, '#14100e', None); a.circ2(x + 2.6, y - 1.4, 1.6, '#ffffff', None)
    if mood == 'sly':
        a.path2(f"M{x - 9.5},{y - 1} Q{x},{y - 4} {x + 9.5},{y - 2} L{x + 9.5},{y - 11} L{x - 9.5},{y - 11} Z", shade(skin, -.05), None)
        a.path2(f"M{x - 9},{y - 1} Q{x},{y - 4} {x + 9},{y - 2}", 'none', OUT, 2.6)

def brow(a, x, y, ang, col, side):
    dx = 9
    a.pline2([(x - dx, y + side * ang * .5 - (0 if side > 0 else 0)), (x + dx, y - side * ang * .5)], col, 4.5)

def portrait(a, skin, cloth, hair, hair_fn, mood='smile', brows=0, iris='#3a2a20', beard=None, closed=False, extra_back=None, extra=None, collar=None, freckles=False, blush=True, mouth=None):
    if extra_back: extra_back(a)
    # buste
    a.path2(f"M{CX - 92},256 Q{CX - 88},196 {CX - 40},186 L{CX + 40},186 Q{CX + 88},196 {CX + 92},256 Z", a.grad(cloth, 'h', .14), OUT, 3.5, bbox=[(CX - 92, 186), (CX + 92, 256)])
    if collar: collar(a)
    a.poly2([(CX - 17, 150), (CX + 17, 150), (CX + 19, 192), (CX - 19, 192)], shade(skin, -.12), OUT, 3)
    a.path2(f"M{CX - 19},186 Q{CX},204 {CX + 19},186", shade(skin, -.12), OUT, 3)
    if collar: pass
    hair_fn(a, 'back')
    # oreilles + tête
    for s in (-1, 1): a.ell2(CX + s * 56, 122, 9, 13, shade(skin, -.06), OUT, 3)
    a.path2(f"M{CX - 56},104 Q{CX - 58},168 {CX},176 Q{CX + 58},168 {CX + 56},104 Q{CX + 52},52 {CX},50 Q{CX - 52},52 {CX - 56},104 Z", a.rgrad(skin), OUT, 3.5, bbox=[(CX - 58, 50), (CX + 58, 176)])
    if blush:
        for s in (-1, 1): a.ell2(CX + s * 33, 140, 10, 6, '#f08a7a', None, op=.45)
    if freckles:
        for s in (-1, 1):
            for dx, dy in ((-4, -2), (3, 1), (8, -3), (0, 4)): a.circ2(CX + s * (30 + dx), 132 + dy, 1.4, '#b8704a', None)
    for s in (-1, 1): eye(a, CX + s * 22, 118, mood, iris, closed, skin)
    for s in (-1, 1):
        y0 = 100; ang = brows
        a.pline2([(CX + s * 12, y0 + ang), (CX + s * 32, y0 - ang * .2 - 2)], shade(hair, -.15) if hair != '#e8e4dc' else '#c9c4ba', 5)
    a.path2(f"M{CX - 3},126 Q{CX - 6},142 {CX + 1},144", 'none', shade(skin, -.3), 2.6)
    mouths = {
        'smile': f"M{CX - 16},152 Q{CX},166 {CX + 16},152",
        'grin': f"M{CX - 20},150 Q{CX},174 {CX + 20},150 Z",
        'laugh': f"M{CX - 18},148 Q{CX},180 {CX + 18},148 Z",
        'smirk': f"M{CX - 14},156 Q{CX + 4},160 {CX + 17},149",
        'firm': f"M{CX - 13},156 L{CX + 13},155",
        'soft': f"M{CX - 11},154 Q{CX},161 {CX + 11},154",
        'o': None,
    }
    m = mouth or mood
    if m in ('grin', 'laugh'):
        a.path2(mouths[m], '#8a2a2a', OUT, 3, bbox=[(CX - 20, 148), (CX + 20, 178)])
        a.path2(f"M{CX - 15},151 Q{CX},157 {CX + 15},151 L{CX + 13},155 Q{CX},160 {CX - 13},155 Z", '#ffffff', None)
        if m == 'laugh': a.ell2(CX, 166, 7, 4, '#e86f7a', None)
    elif m == 'o': a.ell2(CX, 156, 6, 7, '#8a2a2a', OUT, 3)
    elif m in mouths and mouths[m]: a.path2(mouths[m], 'none', OUT, 3.4)
    if beard: beard(a)
    hair_fn(a, 'front')
    if extra: extra(a)

def P(d, fill, sw=3.2, bbox=None): return lambda a: a.path2(d, fill if not fill.startswith('#') else a.grad(fill, 'd', .15), OUT, sw, bbox=bbox)

# --- coiffures -------------------------------------------------------------
def short_hair(col, style='side'):
    def f(a, layer):
        if layer != 'front': return
        if style == 'side':
            a.path2(f"M{CX - 58},112 Q{CX - 66},46 {CX - 4},40 Q{CX + 60},40 {CX + 58},104 Q{CX + 46},76 {CX + 10},72 Q{CX - 20},70 {CX - 34},86 Q{CX - 46},96 {CX - 58},112 Z", a.grad(col, 'd', .18), OUT, 3.4, bbox=[(CX - 66, 40), (CX + 60, 112)])
        elif style == 'spiky':
            a.path2(f"M{CX - 58},110 L{CX - 62},70 L{CX - 46},76 L{CX - 44},44 L{CX - 22},58 L{CX - 10},32 L{CX + 6},54 L{CX + 26},34 L{CX + 32},60 L{CX + 54},50 L{CX + 50},78 L{CX + 60},84 L{CX + 56},108 Q{CX + 40},76 {CX},76 Q{CX - 40},78 {CX - 58},110 Z", a.grad(col, 'd', .18), OUT, 3.4, bbox=[(CX - 62, 32), (CX + 60, 110)])
    return f
def long_hair(col, style='straight', tie=None):
    def f(a, layer):
        if layer == 'back':
            if style == 'wavy':
                a.path2(f"M{CX - 60},90 Q{CX - 90},170 {CX - 74},232 Q{CX - 50},214 {CX - 60},250 Q{CX - 20},222 {CX},226 Q{CX + 20},222 {CX + 60},250 Q{CX + 50},214 {CX + 74},232 Q{CX + 90},170 {CX + 60},90 Z", a.grad(col, 'h', .16), OUT, 3.4, bbox=[(CX - 90, 90), (CX + 90, 250)])
            elif style == 'braid':
                for k in range(5): a.ell2(CX + 62 + k * 2, 150 + k * 18, 11, 11, a.rgrad(col), OUT, 3)
                a.circ2(CX + 72, 238, 5, '#d6453a', OUT, 2.4)
            elif style == 'bun':
                a.circ2(CX, 40, 22, a.rgrad(col), OUT, 3.4)
            elif style == 'straight':
                a.path2(f"M{CX - 60},96 L{CX - 66},196 L{CX + 66},196 L{CX + 60},96 Z", a.grad(col, 'h', .16), OUT, 3.4)
            return
        a.path2(f"M{CX - 60},128 Q{CX - 68},44 {CX},40 Q{CX + 68},44 {CX + 60},128 Q{CX + 50},86 {CX + 22},76 Q{CX},94 {CX - 26},76 Q{CX - 52},86 {CX - 60},128 Z", a.grad(col, 'd', .18), OUT, 3.4, bbox=[(CX - 68, 40), (CX + 68, 128)])
        if tie: tie(a)
    return f
def bald_white(col='#e8e4dc'):
    def f(a, layer):
        if layer == 'front':
            for s in (-1, 1): a.path2(f"M{CX + s * 56},118 Q{CX + s * 66},80 {CX + s * 40},66 Q{CX + s * 50},90 {CX + s * 44},112 Z", col, OUT, 3)
    return f

def beard_full(col, long=False):
    L = 230 if long else 192
    return lambda a: a.path2(f"M{CX - 56},120 Q{CX - 60},{L - 20} {CX},{L} Q{CX + 60},{L - 20} {CX + 56},120 Q{CX + 44},150 {CX + 24},156 Q{CX},150 {CX - 24},156 Q{CX - 44},150 {CX - 56},120 Z", a.grad(col, 'v', .12), OUT, 3.2, bbox=[(CX - 60, 120), (CX + 60, L)])
def mustache(col):
    return lambda a: a.path2(f"M{CX},146 Q{CX - 18},138 {CX - 34},150 Q{CX - 18},148 {CX},152 Q{CX + 18},148 {CX + 34},150 Q{CX + 18},138 {CX},146 Z", col, OUT, 2.6)

# ===================================================================== usine
@P_('char_bastien', "Bastien, le graisseur (équipage usine, commun) : jeune homme jovial au grand sourire, casquette plate grise, trace de graisse sur la joue, bleu de travail à bretelles, burette d'huile en laiton à la main", crew='usine', rarity='commun')
def _(a):
    def cap(a, layer):
        short_hair('#6b4a2a')(a, layer)
        if layer == 'front':
            a.path2(f"M{CX - 62},92 Q{CX - 56},44 {CX + 4},42 Q{CX + 62},46 {CX + 60},90 Q{CX},78 {CX - 62},92 Z", a.grad('#7d7a78', 'd', .15), OUT, 3.4, bbox=[(CX - 62, 42), (CX + 62, 92)])
            a.path2(f"M{CX - 64},92 Q{CX - 10},74 {CX + 40},88 Q{CX + 10},104 {CX - 50},104 Z", '#6a6764', OUT, 3.2)
    def extra(a):
        a.ell2(CX + 38, 146, 9, 4, '#3a3532', None, op=.55, rot=-15)
        a.path2("M200,256 L196,218 Q194,206 204,204 L224,204 Q232,206 230,218 L226,256 Z", a.grad('#dba43c', 'h', .2), OUT, 3.2)
        a.pline2([(212, 204), (230, 160)], OUT, 6.5); a.pline2([(212, 204), (230, 160)], '#dba43c', 4)
    def col_(a):
        for s in (-1, 1): a.pline2([(CX + s * 30, 188), (CX + s * 40, 256)], '#2f4a7a', 9)
        a.path2(f"M{CX - 44},214 L{CX + 44},214 L{CX + 48},256 L{CX - 48},256 Z", '#3f6fae', OUT, 3)
    portrait(a, '#f2c7a0', '#3f6fae', '#6b4a2a', cap, 'grin', brows=-3, iris='#4a6a2a', collar=col_, extra=extra)

@P_('char_margot', "Margot, la contremaîtresse (équipage usine, commun) : femme énergique au regard décidé et sourcil levé, cheveux châtains noués sous un bandana rouge, gilet de cuir, sifflet au cou", crew='usine', rarity='commun')
def _(a):
    def tie(a):
        a.path2(f"M{CX - 62},96 Q{CX - 56},38 {CX},36 Q{CX + 56},38 {CX + 62},96 Q{CX},70 {CX - 62},96 Z", a.grad('#d6453a', 'd', .15), OUT, 3.4, bbox=[(CX - 62, 36), (CX + 62, 96)])
        for k in range(5): a.circ2(CX - 40 + k * 20, 66 - (k % 2) * 6, 3, '#f3efe4', None)
        a.path2(f"M{CX + 56},74 L{CX + 82},64 L{CX + 76},86 Z", '#d6453a', OUT, 3)
    def extra(a):
        a.pline2([(CX - 26, 186), (CX, 218), (CX + 26, 186)], '#3b3f45', 2)
        a.poly2([(CX - 6, 216), (CX + 12, 216), (CX + 12, 226), (CX - 6, 226)], '#c7ccd2', OUT, 2.6)
    def col_(a):
        for s in (-1, 1): a.path2(f"M{CX + s * 22},186 L{CX + s * 70},210 L{CX + s * 80},256 L{CX + s * 36},256 Z", '#8a5a34', OUT, 3)
    portrait(a, '#e8b48e', '#efe2c4', '#7a4a2a', long_hair('#7a4a2a', 'bun', tie), 'smirk', brows=4, iris='#5a3a22', collar=col_, extra=extra)

@P_('char_anselme', "Anselme, le négociant (équipage usine, rare) : homme d'âge mûr au sourire rusé, haut-de-forme, moustache recourbée, monocle doré, redingote verte et chaîne de montre en or", crew='usine', rarity='rare')
def _(a):
    def hat(a, layer):
        short_hair('#4a3a30')(a, layer)
        if layer == 'front':
            a.poly2([(CX - 44, 72), (CX - 40, 0), (CX + 40, 0), (CX + 44, 72)], a.grad('#26262c', 'h', .15), OUT, 3.4)
            a.poly2([(CX - 44, 58), (CX + 44, 58), (CX + 44, 70), (CX - 44, 70)], '#7a3a3a', OUT, 2.6)
            a.ell2(CX, 74, 72, 12, '#26262c', OUT, 3.4)
    def extra(a):
        a.circ2(CX + 22, 118, 13, 'none', '#dba43c', 3.2); a.pline2([(CX + 34, 124), (CX + 44, 180), (CX + 50, 200)], '#dba43c', 1.6)
        a.path2(f"M{CX - 30},226 Q{CX},244 {CX + 30},226", 'none', '#dba43c', 2.6)
    def col_(a):
        for s in (-1, 1): a.path2(f"M{CX + s * 16},186 L{CX + s * 54},200 L{CX + s * 34},256 L{CX + s * 6},256 Z", '#2f5a3a', OUT, 3)
        a.poly2([(CX - 14, 186), (CX + 14, 186), (CX, 214)], '#f3efe4', OUT, 2.6)
    portrait(a, '#f0c8a8', '#2f6a4a', '#4a3a30', hat, 'sly', brows=-4, iris='#3a5a3a', beard=mustache('#4a3a30'), collar=col_, extra=extra, mouth='smirk')

@P_('char_ada', "Ada, l'ingénieure (équipage usine, légendaire) : jeune femme rayonnante, chignon roux, lunettes d'aviateur en laiton relevées sur le front, broche en engrenage, rouleau de plans de machine à vapeur bleus sous le bras", crew='usine', rarity='legendaire')
def _(a):
    def tie(a):
        a.poly2([(CX - 56, 70), (CX + 56, 70), (CX + 56, 82), (CX - 56, 82)], '#5a3a22', OUT, 2.6)
        for s in (-1, 1):
            a.circ2(CX + s * 24, 72, 15, a.rgrad('#8fd0e6'), OUT, 3); a.circ2(CX + s * 24, 72, 15, 'none', '#dba43c', 4)
    def extra(a):
        X, Y = CX - 50, 220
        a.circ2(X, Y, 10, a.grad('#dba43c', 'd', .2), OUT, 2.6); a.circ2(X, Y, 3.5, '#5a3a22', None)
        a.pline2([(150, 256), (236, 178)], OUT, 30); a.pline2([(150, 256), (236, 178)], '#3f7fd0', 25)
        a.pline2([(160, 244), (226, 184)], '#cfe3f7', 1.6, .8); a.ell2(236, 178, 12, 14, '#cfe3f7', OUT, 3)
    portrait(a, '#f6cfb0', '#6a4a7a', '#c0602f', long_hair('#c0602f', 'bun', tie), 'grin', brows=-4, iris='#3a7a5a', freckles=True, extra=extra)

# ===================================================================== mine
@P_('char_pic', "Pic, le mineur (équipage mine, commun) : homme costaud au rire franc, casque de mineur avec lampe allumée, visage taché de suie, barbe de trois jours, pioche sur l'épaule", crew='mine', rarity='commun')
def _(a):
    def helm(a, layer):
        if layer != 'front': return
        a.path2(f"M{CX - 64},96 Q{CX - 62},34 {CX},32 Q{CX + 62},34 {CX + 64},96 Z", a.grad('#e0a22b', 'd', .18), OUT, 3.4, bbox=[(CX - 64, 32), (CX + 64, 96)])
        a.ell2(CX, 96, 74, 10, '#c98a1f', OUT, 3.2)
        a.circ2(CX, 62, 13, a.rgrad('#fff3b0'), OUT, 3); a.circ2(CX, 62, 22, '#fff3b0', None, op=.3)
    def extra(a):
        for dx, dy in ((-34, 150), (36, 132), (-20, 168)): a.ell2(CX + dx, dy, 9, 5, '#4a4542', None, op=.4)
        for s in (-1, 1):
            for k in range(8): a.circ2(CX + s * (12 + k * 5), 164 - abs(k - 4), 1.1, '#5a4a3a', None)
        a.pline2([(20, 256), (60, 170)], OUT, 9); a.pline2([(20, 256), (60, 170)], '#8a5a34', 6)
        a.path2("M20,170 Q60,140 104,176 Q60,158 20,170 Z", a.grad('#8f98a3', 'd', .2), OUT, 3)
    portrait(a, '#d9a07a', '#7a6a5a', '#3a2a20', helm, 'laugh', brows=-2, extra=extra)

@P_('char_ines', "Inès, la cordière (équipage mine, commun) : jeune femme concentrée, longue tresse noire sur l'épaule, foulard vert, gros rouleau de corde de chanvre en bandoulière", crew='mine', rarity='commun')
def _(a):
    def extra(a):
        for k in range(5):
            a.ell2(70 + k * 3, 212 + k * 4, 52 - k * 2, 18 - k, 'none', OUT, 9); a.ell2(70 + k * 3, 212 + k * 4, 52 - k * 2, 18 - k, 'none', '#d9bf8a', 6)
    def col_(a): a.path2(f"M{CX - 40},186 Q{CX},214 {CX + 40},186 L{CX + 30},208 Q{CX},226 {CX - 30},208 Z", '#4f8a5a', OUT, 3)
    portrait(a, '#c4906a', '#8a6a4a', '#2a2220', long_hair('#2a2220', 'braid'), 'soft', brows=3, iris='#4a3a2a', collar=col_, extra=extra)

@P_('char_lazare', "Lazare, l'orfèvre (équipage mine, épique) : homme élégant et fier, barbe taillée en pointe, loupe d'horloger sur l'œil, gilet violet brodé, bague en or sertie d'une gemme qu'il examine", crew='mine', rarity='epique')
def _(a):
    def beard(a): a.path2(f"M{CX - 30},150 Q{CX},212 {CX + 30},150 Q{CX},168 {CX - 30},150 Z", '#3a2a26', OUT, 3); mustache('#3a2a26')(a)
    def extra(a):
        a.cyl if False else None
        a.circ2(CX + 22, 118, 15, '#cfeaf2', OUT, 3, op=.5); a.circ2(CX + 22, 118, 15, 'none', '#3b3f45', 5); a.pline2([(CX + 37, 112), (CX + 56, 100)], '#3b3f45', 3)
        a.circ2(54, 214, 13, 'none', OUT, 8); a.circ2(54, 214, 13, 'none', '#e6b13a', 5)
        a.poly2([(46, 198), (54, 188), (62, 198), (54, 206)], a.grad('#d6283f', 'd', .2), OUT, 2.6)
        for k in range(3): a.circ2(CX, 222 + k * 12, 2.6, '#dba43c', OUT, 1.4)
    def col_(a):
        for s in (-1, 1): a.path2(f"M{CX + s * 18},188 L{CX + s * 60},204 L{CX + s * 50},256 L{CX + s * 8},256 Z", '#6a3a8a', OUT, 3)
    portrait(a, '#f0c8a8', '#f3efe4', '#3a2a26', short_hair('#3a2a26'), 'smirk', brows=-2, beard=beard, collar=col_, extra=extra)

@P_('char_vieux_filon', "Le Vieux Filon, vieux sage de la mine (équipage mine, légendaire) : vieillard bienveillant aux yeux plissés, très longue barbe blanche, sourcils broussailleux, capuche brune, cristal lumineux bleu dans la main", crew='mine', rarity='legendaire')
def _(a):
    def hood(a, layer):
        if layer == 'back':
            a.path2(f"M{CX - 80},200 Q{CX - 92},40 {CX},28 Q{CX + 92},40 {CX + 80},200 Z", a.grad('#7a5a3a', 'h', .15), OUT, 3.4, bbox=[(CX - 92, 28), (CX + 92, 200)])
        else:
            a.path2(f"M{CX - 70},140 Q{CX - 78},40 {CX},34 Q{CX + 78},40 {CX + 70},140 Q{CX + 58},64 {CX},60 Q{CX - 58},64 {CX - 70},140 Z", a.grad('#8a6a4a', 'd', .15), OUT, 3.4)
    def extra(a):
        a.circ2(212, 216, 34, '#9fefff', None, op=.3)
        a.poly2([(200, 236), (206, 196), (214, 186), (222, 200), (224, 236)], a.grad('#8fe0f6', 'h', .2), OUT, 3)
        a.path2("M208,232 L210,200", 'none', '#ffffff', 2, op=.8)
        for x, y in ((190, 186), (234, 196)): a.path2(f"M{x},{y - 6} L{x + 1.5},{y} L{x},{y + 6} L{x - 1.5},{y} Z", '#ffffff', None)
    portrait(a, '#e8b48e', '#7a5a3a', '#e8e4dc', hood, 'soft', brows=-6, closed=True, beard=beard_full('#f3efe8', True), extra_back=None, extra=extra, mouth='smile')

# ===================================================================== port
@P_('char_tim', "Tim, le mousse (équipage port, commun) : jeune garçon espiègle au grand sourire, taches de rousseur, bandana bleu, marinière rayée bleu et blanc", crew='port', rarity='commun')
def _(a):
    def band(a, layer):
        short_hair('#a8642f', 'side')(a, layer)
        if layer == 'front':
            a.path2(f"M{CX - 60},94 Q{CX},70 {CX + 60},94 L{CX + 58},80 Q{CX},56 {CX - 58},80 Z", '#3f6fae', OUT, 3.2)
            a.path2(f"M{CX + 54},86 L{CX + 80},96 L{CX + 66},106 Z", '#3f6fae', OUT, 3)
    def col_(a):
        for k in range(4): a.path2(f"M{CX - 88 + k * 2},{206 + k * 14} Q{CX},{200 + k * 14} {CX + 88 - k * 2},{206 + k * 14}", 'none', '#2f4a8a', 6)
    portrait(a, '#f6cfb0', '#f3f1ea', '#a8642f', band, 'grin', brows=-3, iris='#3a6aa8', freckles=True, collar=col_)

@P_('char_rosa', "Rosa, l'écailleuse (équipage port, commun) : femme ronde et joyeuse qui éclate de rire, foulard à pois rouge, joues roses, tablier, poisson argenté tenu à la main", crew='port', rarity='commun')
def _(a):
    def scarf(a, layer):
        long_hair('#5a3a2a', 'straight')(a, layer)
        if layer == 'front':
            a.path2(f"M{CX - 64},104 Q{CX - 60},36 {CX},34 Q{CX + 60},36 {CX + 64},104 Q{CX},74 {CX - 64},104 Z", a.grad('#d6453a', 'd', .15), OUT, 3.4, bbox=[(CX - 64, 34), (CX + 64, 104)])
            for x, y in ((-36, 60), (-10, 48), (16, 50), (40, 62), (-22, 74), (26, 76)): a.circ2(CX + x, y, 3.6, '#ffffff', None)
    def extra(a):
        a.path2("M170,250 Q186,196 224,184 Q232,190 228,202 Q216,208 236,226 Q218,230 214,218 Q198,236 184,256 Z", a.grad('#9fb3c4', 'h', .2), OUT, 3)
        a.circ2(220, 192, 2.6, '#1a1a1a', None)
    def col_(a): a.path2(f"M{CX - 50},210 L{CX + 50},210 L{CX + 56},256 L{CX - 56},256 Z", '#f3efe4', OUT, 3)
    portrait(a, '#e8a888', '#6a8a5a', '#5a3a2a', scarf, 'laugh', brows=-4, collar=col_, extra=extra)

@P_('char_brume', "Brume, la capitaine (équipage port, épique) : femme capitaine au regard perçant et au demi-sourire assuré, cheveux gris argent, tricorne noir à galon doré, cicatrice sur la joue, long manteau bleu marine à boutons dorés", crew='port', rarity='epique')
def _(a):
    def hat(a, layer):
        long_hair('#b9bcc4', 'straight')(a, layer)
        if layer == 'front':
            a.path2(f"M{CX - 84},84 Q{CX},-6 {CX + 84},84 Q{CX},56 {CX - 84},84 Z", a.grad('#22232a', 'h', .14), OUT, 3.4, bbox=[(CX - 84, 10), (CX + 84, 84)])
            a.path2(f"M{CX - 76},80 Q{CX},52 {CX + 76},80", 'none', '#dba43c', 3.2)
    def extra(a):
        a.pline2([(CX - 40, 128), (CX - 30, 146)], '#c4706a', 2.6)
        for k in range(3): a.circ2(CX + 30, 214 + k * 14, 4, '#dba43c', OUT, 1.6)
    def col_(a):
        for s in (-1, 1): a.path2(f"M{CX + s * 20},186 L{CX + s * 66},198 L{CX + s * 46},256 L{CX + s * 14},256 Z", '#2a3a6a', OUT, 3)
    portrait(a, '#e6c0a0', '#1f2f5a', '#b9bcc4', hat, 'smirk', brows=5, iris='#5a7a9a', collar=col_, extra=extra)

@P_('char_oceane', "Océane, la sirène (équipage port, légendaire) : sirène au sourire serein, longs cheveux ondulés turquoise, écailles nacrées sur les épaules, collier de coquillages et perle, étoile de mer dans les cheveux", crew='port', rarity='legendaire')
def _(a):
    def extra(a):
        a.path2(f"M{CX + 36},64 L{CX + 42},48 L{CX + 46},64 L{CX + 62},64 L{CX + 50},74 L{CX + 56},90 L{CX + 42},80 L{CX + 30},90 L{CX + 34},74 L{CX + 22},64 Z", a.grad('#f08a5a', 'd', .2), OUT, 2.6)
        a.path2(f"M{CX - 40},196 Q{CX},222 {CX + 40},196", 'none', '#f3e8d0', 3)
        for k in range(5): a.circ2(CX - 32 + k * 16, 204 + (8 if 0 < k < 4 else 0) - (4 if k == 2 else 0), 4, '#fbe8e0', OUT, 1.6)
        a.circ2(CX, 222, 7, a.rgrad('#f6f2ec'), OUT, 2.4)
    def col_(a):
        R = random.Random(2)
        for s in (-1, 1):
            for k in range(10):
                x, y = CX + s * (52 + (k % 4) * 9), 200 + (k // 4) * 12
                a.path2(f"M{x - 6},{y} Q{x},{y + 9} {x + 6},{y}", a.grad('#5fd0c4', 'v', .2), OUT, 1.6)
    portrait(a, '#d8eae6', '#5fb3c4', '#2fa8a0', long_hair('#2fa8a0', 'wavy'), 'soft', brows=-2, iris='#2f8a9a', collar=col_, extra=extra, blush=True, mouth='smile')
