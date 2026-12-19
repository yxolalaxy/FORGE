from engine import *
from icons import sh, pth, hl, gear2, WOOD, WOOD_D, BRASS
from set2_items import sparkle

# ===================================================================== boîtes (boxes/)
GLOWS = {'none': None, 'green': '#6fe08a', 'blue': '#6fb8ff', 'gold': '#ffd34a', 'violet': '#c48aff'}

def rays(a, X, Y, col, n=7, h=46, spread=34):
    gid = a.uid('ry')
    a.defs.append(f'<linearGradient id="{gid}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="{col}" stop-opacity="0.85"/><stop offset="1" stop-color="{col}" stop-opacity="0"/></linearGradient>')
    a.circ2(X, Y - 6, 24, col, None, op=.25)
    for k in range(n):
        t = -spread + 2 * spread * k / (n - 1); r = math.radians(t)
        w = 4 + (k % 2) * 2
        tip = (X + h * math.sin(r), Y - h * math.cos(r))
        a.poly2([(X - w, Y), (X + w, Y), (tip[0] + w * 1.6, tip[1]), (tip[0] - w * 1.6, tip[1])], f'url(#{gid})', None)
    a._b(X, Y - h - 4)

def chest(a, body, trim, lid='round', W=36, D=24, H=18, R=None, open_=False, glow=None, pat=None, rivets=False, straps=None, gems=None, roof=None):
    R = R or D / 2
    a.shadow(0, W, 0, D, 6, .18) if False else None
    X0, Y0 = a.P((W / 2, D / 2, 0), False)
    a.ell2(X0 + 4, Y0 + 4, W * .9, W * .38, '#000', None, op=.15)
    if open_:
        # couvercle basculé debout à l'arrière
        if lid == 'round':
            a.box(0, W, -6, -1, H, H + D * .95, trim, None, None, sw=1.5)
        elif lid == 'flat':
            a.box(0, W, -5, -1, H, H + D, shade(body, .05), pat, pat, sw=1.5)
        else:
            a.box(0, W, -6, -1, H, H + D * .8, trim, None, None, sw=1.5)
    a.box(0, W, 0, D, 0, H, body, pat, pat, sw=1.6)
    if straps:
        for x in straps:
            a.box(x, x + 3, D, D + .4, 0, H, '#6b4a34', sw=1); a.box(W, W + .4, D / 2 - 1.5, D / 2 + 1.5, 0, H, '#6b4a34', sw=1) if x == straps[0] else None
    for z in (0, H - 3):
        a.box(-.4, W + .4, -.4, D + .4, z, z + 3, trim, None, None, sw=1.2)
    for x in (-.6, W - 3.4):
        a.box(x, x + 4, D - 3.4, D + .6, 0, H, trim, None, None, sw=1.2)
    a.box(W - 3.4, W + .6, -.6, 4, 0, H, trim, None, None, sw=1.2)
    if rivets:
        for x in (3, W / 2, W - 5):
            for z in (2, H - 4.5): a.bolt((x, D + .5, z), .9, shade(trim, -.35))
    if open_:
        a.poly3([(1.5, 1.5, H), (W - 1.5, 1.5, H), (W - 1.5, D - 1.5, H), (1.5, D - 1.5, H)], '#2a1a12', sw=1.2)
        X, Y = a.P((W / 2, D / 2, H), False)
        if glow:
            for k, (dx, dy, c) in enumerate(((-8, -1, '#f2c94c'), (0, -3, '#f2c94c'), (7, 0, '#f2c94c'), (-3, 2, glow), (5, -5, '#f6e7a0'))):
                a.circ2(X + dx, Y + dy, 3.4, a.rgrad(c), OUT, .8)
            rays(a, X, Y, glow)
        else:
            for k in range(14): a.line2((X - 14 + k * 2, Y + 2), (X - 12 + k * 2, Y - 3), '#d9bf6a', 1.2)
    else:
        if lid == 'round':
            a.cyl((0, D / 2, H), 'x', R, W, shade(body, .03) if not trim else body, bands=(3, W - 3), sw=1.5)
            for x in (0, W - 4): pass
        elif lid == 'flat':
            a.box(-1, W + 1, -1, D + 1, H, H + 4, shade(body, .05), pat, pat, sw=1.5)
        elif lid == 'roof':
            a.box(-1, W + 1, -1, D + 1, H, H + 3, trim, None, None, sw=1.4)
            a.pyramid(0, W, 0, D, H + 3, 12, roof or trim, None, o=0)
        Xl, Yl = a.P((W / 2, D + .6, H - 2), False)
        a.poly2([(Xl - 3.5, Yl - 4), (Xl + 3.5, Yl - 4), (Xl + 3.5, Yl + 4), (Xl - 3.5, Yl + 4)], a.grad(trim if trim != body else BRASS, 'v', .2), OUT, 1.2)
        a.circ2(Xl, Yl - .5, 1.2, '#2a1a12', None)
    if gems:
        for (x, z, c) in gems:
            Xg, Yg = a.P((x, D + .7, z), False); a.poly2([(Xg, Yg - 3), (Xg + 2.6, Yg), (Xg, Yg + 3), (Xg - 2.6, Yg)], a.grad(c, 'd', .25), OUT, .9)

BOXES = [('box_caisse_bois', "Caisse en bois", 'none', dict(body='#c79a5e', trim='#8a5a34', lid='flat', pat='planks_h')),
         ('box_coffret_fer', "Coffret en fer", 'green', dict(body='#6d727a', trim='#4a4f56', lid='round', W=30, D=20, H=14, rivets=True)),
         ('box_malle_argent', "Malle d'argent", 'blue', dict(body='#b8c2cc', trim='#8a96a3', lid='round', W=40, D=24, H=18, straps=[10, 26], rivets=True)),
         ('box_coffre_dore', "Coffre doré", 'gold', dict(body='#8a3a2a', trim='#e0aa35', lid='round', W=38, D=24, H=18, gems=[(10, 9, '#d6283f'), (28, 9, '#2f5fc4')])),
         ('box_reliquaire', "Reliquaire", 'violet', dict(body='#5a3a7a', trim='#e0aa35', lid='roof', W=30, D=22, H=18, roof='#e0aa35', gems=[(8, 9, '#c48aff'), (15, 9, '#6fe08a'), (22, 9, '#c48aff')]))]
for k, (bid, nm, gl, kw) in enumerate(BOXES):
    gcol = GLOWS[gl]
    desc = {'box_caisse_bois': "caisse en planches de bois clair cerclée de bois foncé",
            'box_coffret_fer': "petit coffret en fer gris foncé riveté, couvercle bombé",
            'box_malle_argent': "malle argentée bleutée à couvercle bombé, sangles de cuir et rivets",
            'box_coffre_dore': "coffre en bois rouge sombre à ferrures dorées, couvercle bombé, rubis et saphir",
            'box_reliquaire': "reliquaire violet orné d'or, toit pyramidal doré, gemmes violettes et vertes"}[bid]
    lueur = {'none': "aucune lueur", 'green': "lueur verte", 'blue': "lueur bleue", 'gold': "lueur dorée", 'violet': "lueur violette"}[gl]
    def mk(kw=kw, gcol=gcol, open_=False):
        return lambda a: chest(a, open_=open_, glow=gcol, **kw)
    asset(bid, 'boxes', 'icon', caption=f"{nm} fermé(e) (niveau {k + 1}/5) : {desc} ; {lueur}", px=128, tier=k + 1, glow=gl, state='closed')(mk())
    asset(bid + '_open', 'boxes', 'icon', caption=f"{nm} ouvert(e) (niveau {k + 1}/5) : {desc}, couvercle relevé, " + ("intérieur garni de paille, pas de lumière" if gl == 'none' else f"pièces et gemmes à l'intérieur, rayons de {lueur} qui s'échappent"), px=128, tier=k + 1, glow=gl, state='open')(mk(open_=True))

# ===================================================================== icônes d'interface (ui/, 48×48, trait 3 px)
FILL, ACC = '#f6ecd6', '#e0a22b'
def U(aid, cap): return asset(aid, 'ui', 'fixed', caption=cap + " — icône d'interface 48×48, trait sombre de 3 px, sans texte", canvas=(48, 48))
def p(a, d, fill=FILL, sw=3): a.path2(d, fill, OUT, sw)
def arrow_head(a, x, y, ang, s=7, fill=OUT):
    t = math.radians(ang)
    pts = [(x + s * math.cos(t), y + s * math.sin(t)), (x + s * .8 * math.cos(t + 2.3), y + s * .8 * math.sin(t + 2.3)), (x + s * .8 * math.cos(t - 2.3), y + s * .8 * math.sin(t - 2.3))]
    a.poly2(pts, fill, OUT, 2)
def sheet(a, x, y, w, h, fill=FILL): p(a, f"M{x},{y} L{x + w - 6},{y} L{x + w},{y + 6} L{x + w},{y + h} L{x},{y + h} Z", fill)

@U('ui_undo', "Annuler : flèche courbe qui revient vers la gauche")
def _(a): p(a, "M14,18 L30,18 Q42,18 42,30 Q42,40 30,40 L20,40", 'none', 4); arrow_head(a, 10, 18, 180, 8)
@U('ui_redo', "Rétablir : flèche courbe qui repart vers la droite")
def _(a): p(a, "M34,18 L18,18 Q6,18 6,30 Q6,40 18,40 L28,40", 'none', 4); arrow_head(a, 38, 18, 0, 8)
@U('ui_copy', "Copier : deux feuilles superposées")
def _(a): sheet(a, 6, 4, 24, 30, '#e6d8b8'); sheet(a, 16, 14, 26, 30)
@U('ui_paste', "Coller : presse-papiers avec une feuille et une pince en haut")
def _(a):
    p(a, "M8,8 L40,8 L40,44 L8,44 Z", '#c79a5e'); p(a, "M17,4 L31,4 L31,12 L17,12 Z", '#8f98a3', 2.6)
    sheet(a, 13, 16, 22, 24)
@U('ui_rotate', "Pivoter : carré entouré d'une flèche circulaire tournant dans le sens horaire")
def _(a):
    p(a, "M17,17 L31,17 L31,31 L17,31 Z", ACC)
    p(a, "M40,24 A16,16 0 1 1 30,9", 'none', 4); arrow_head(a, 34, 10, -15, 8)
@U('ui_demolish', "Démolir : brique fissurée en deux avec éclats, marteau au-dessus")
def _(a):
    p(a, "M4,28 L22,28 L25,34 L21,44 L4,44 Z", '#c9643b'); p(a, "M27,28 L44,28 L44,44 L25,44 L29,36 Z", '#c9643b')
    for x, y in ((24, 22), (31, 20)): a.circ2(x, y, 1.6, OUT, None)
    a.pline2([(30, 18), (40, 4)], OUT, 4); p(a, "M34,2 L46,9 L43,14 L31,7 Z", '#8f98a3', 2.6)
@U('ui_zoom', "Zoom : loupe avec manche")
def _(a):
    a.pline2([(30, 30), (43, 43)], OUT, 7); a.pline2([(31, 31), (42, 42)], '#8a5a34', 3.4)
    a.circ2(20, 20, 13, '#cfeaf2', OUT, 3); a.path2("M12,17 Q14,11 20,10", 'none', '#ffffff', 2.4)
@U('ui_pause', "Pause : deux barres verticales")
def _(a): p(a, "M11,8 L20,8 L20,40 L11,40 Z", FILL); p(a, "M28,8 L37,8 L37,40 L28,40 Z", FILL)
@U('ui_speed2', "Vitesse ×2 : deux triangles de lecture accolés")
def _(a): p(a, "M5,9 L23,24 L5,39 Z", ACC); p(a, "M23,9 L41,24 L23,39 Z", ACC)
@U('ui_speed4', "Vitesse ×4 : trois triangles de lecture rouges serrés")
def _(a):
    for x in (3, 15, 27): p(a, f"M{x},10 L{x + 16},24 L{x},38 Z", '#e8553a', 2.6)
@U('ui_settings', "Réglages : roue dentée")
def _(a): gear2(a, 24, 24, 15, 8, '#c7ccd2', .33, 3, 5)
@U('ui_newgame', "Nouvelle partie : feuille blanche avec un signe plus et une étincelle")
def _(a):
    sheet(a, 8, 4, 28, 38); p(a, "M22,16 L22,32 M14,24 L30,24", 'none', 4); sparkle(a, 39, 9, 7, ACC)
@U('ui_save', "Sauvegarder : disquette")
def _(a):
    p(a, "M6,6 L36,6 L42,12 L42,42 L6,42 Z", '#3f6fae'); p(a, "M14,6 L32,6 L32,18 L14,18 Z", '#c7ccd2', 2.4); p(a, "M12,26 L36,26 L36,42 L12,42 Z", FILL, 2.4)
@U('ui_export', "Exporter : boîte ouverte avec une flèche qui sort vers le haut")
def _(a):
    p(a, "M6,24 L6,42 L42,42 L42,24", 'none', 4); a.pline2([(24, 34), (24, 8)], OUT, 4); arrow_head(a, 24, 5, -90, 9)
@U('ui_build', "Construire : marteau et clé croisés")
def _(a):
    a.pline2([(8, 40), (34, 14)], OUT, 6); a.pline2([(9, 39), (33, 15)], '#c79a5e', 2.6)
    p(a, "M26,6 L40,20 L36,24 L22,10 Z", '#8f98a3', 2.6)
    a.pline2([(40, 40), (16, 16)], OUT, 6); a.pline2([(39, 39), (17, 17)], '#c7ccd2', 2.6)
    p(a, "M8,14 Q8,6 16,6 L14,12 L18,16 L24,14 Q24,22 16,22 Z", '#c7ccd2', 2.6)
@U('ui_energy_view', "Vue énergie : œil avec un éclair au centre")
def _(a):
    p(a, "M3,24 Q24,4 45,24 Q24,44 3,24 Z", FILL); a.circ2(24, 24, 10, '#3f6fae', OUT, 3)
    p(a, "M26,14 L19,26 L24,26 L21,34 L29,21 L24,21 Z", '#f2c94c', 1.8)
@U('ui_cable', "Câble : prise électrique à deux broches avec câble ondulé")
def _(a):
    p(a, "M18,8 L36,8 L36,26 Q36,32 30,32 L24,32 Q18,32 18,26 Z", '#3b3f45'); p(a, "M22,2 L22,8 M32,2 L32,8", 'none', 3.6)
    p(a, "M27,32 L27,36 Q27,44 18,44 Q8,44 6,36", 'none', 4)
@U('ui_tunnel', "Tunnel : arche en pierre avec entrée sombre et deux rails")
def _(a):
    p(a, "M4,44 L4,24 Q4,4 24,4 Q44,4 44,24 L44,44 Z", '#bdb3a0'); p(a, "M12,44 L12,26 Q12,12 24,12 Q36,12 36,26 L36,44 Z", '#2a1d16')
    a.pline2([(18, 44), (21, 30)], '#c7ccd2', 2); a.pline2([(30, 44), (27, 30)], '#c7ccd2', 2)
@U('ui_splitter', "Répartiteur : une flèche qui se sépare en deux flèches")
def _(a):
    p(a, "M4,24 L20,24 Q26,24 30,16 L34,10 M20,24 Q26,24 30,32 L34,38", 'none', 4)
    arrow_head(a, 37, 7, -50, 8); arrow_head(a, 37, 41, 50, 8)
@U('ui_level2', "Niveau 2 : deux chevrons empilés pointant vers le haut")
def _(a):
    for y in (12, 26): p(a, f"M8,{y + 12} L24,{y} L40,{y + 12} L40,{y + 18} L24,{y + 6} L8,{y + 18} Z", ACC, 2.6)
@U('ui_level3', "Niveau 3 : trois chevrons empilés pointant vers le haut")
def _(a):
    for y in (4, 16, 28): p(a, f"M8,{y + 11} L24,{y} L40,{y + 11} L40,{y + 16} L24,{y + 5} L8,{y + 16} Z", '#e8553a', 2.4)
@U('ui_streak', "Série : trois pastilles validées reliées, la dernière avec une petite flamme")
def _(a):
    a.pline2([(8, 30), (40, 30)], OUT, 3)
    for x in (8, 24, 40): a.circ2(x, 30, 7, '#7fbf4a', OUT, 2.6); a.pline2([(x - 3.5, 30), (x - 1, 33), (x + 4, 27)], OUT, 2.2)
    p(a, "M40,20 Q34,14 40,4 Q46,14 40,20 Z", '#ff9a2f', 2)
@U('ui_box', "Boîtes : coffre au couvercle bombé avec serrure")
def _(a):
    p(a, "M6,22 L42,22 L42,42 L6,42 Z", '#c79a5e'); p(a, "M6,22 Q6,8 24,8 Q42,8 42,22 Z", '#a8713f')
    p(a, "M20,18 L28,18 L28,28 L20,28 Z", ACC, 2.4)
@U('ui_crew', "Équipage : deux silhouettes de personnages côte à côte")
def _(a):
    for x, c in ((16, '#c7ccd2'), (32, FILL)):
        a.circ2(x, 15, 7, c, OUT, 3); p(a, f"M{x - 12},42 Q{x - 12},26 {x},26 Q{x + 12},26 {x + 12},42 Z", c)
@U('ui_map', "Carte : carte pliée en trois volets avec un chemin pointillé et une croix")
def _(a):
    p(a, "M4,10 L16,6 L32,10 L44,6 L44,40 L32,44 L16,40 L4,44 Z", '#efe2c0')
    p(a, "M16,6 L16,40 M32,10 L32,44", 'none', 2.4)
    a.add('<path d="M9,34 Q16,24 24,28 Q32,32 34,20" fill="none" stroke="#b8402e" stroke-width="2.2" stroke-dasharray="3 3"/>')
    p(a, "M33,13 L39,19 M39,13 L33,19", 'none', 3)
@U('ui_treasure', "Trésor : coffre ouvert débordant de pièces d'or étincelantes")
def _(a):
    p(a, "M6,26 L42,26 L42,44 L6,44 Z", '#a8713f'); p(a, "M8,8 Q24,2 40,8 L40,16 L8,16 Z", '#8a5a34', 2.6)
    for x, y in ((14, 24), (22, 21), (30, 23), (37, 25), (18, 27)): a.circ2(x, y, 4.5, '#f2c94c', OUT, 2)
    sparkle(a, 38, 14, 5)
@U('ui_scroll', "Parchemin : parchemin à moitié déroulé avec ses deux rouleaux")
def _(a):
    p(a, "M10,8 L38,8 L38,40 L10,40 Z", '#efe2c0')
    for y in (8, 40): p(a, f"M6,{y - 4} L42,{y - 4} Q46,{y} 42,{y + 4} L6,{y + 4} Q2,{y} 6,{y - 4} Z", '#d9c79f', 2.6)
    for y in (18, 24, 30): a.pline2([(15, y), (33, y)], '#a8977a', 2)
@U('ui_research', "Recherche : fiole d'Erlenmeyer avec liquide bleu et bulles")
def _(a):
    p(a, "M19,4 L29,4 L29,16 L42,40 Q44,44 40,44 L8,44 Q4,44 6,40 L19,16 Z", '#e8f4f8')
    p(a, "M12,32 L36,32 L41,41 Q42,43 39,43 L9,43 Q6,43 7,41 Z", '#5fb3ff', 0)
    for x, y in ((22, 26), (28, 20)): a.circ2(x, y, 2.2, '#5fb3ff', OUT, 1.6)
    p(a, "M19,4 L29,4 L29,16 L42,40 Q44,44 40,44 L8,44 Q4,44 6,40 L19,16 Z", 'none')
@U('ui_research_lock', "Recherche verrouillée : fiole grisée avec un petit cadenas devant")
def _(a):
    p(a, "M15,4 L25,4 L25,16 L36,36 Q38,40 34,40 L6,40 Q2,40 4,36 L15,16 Z", '#c9c4ba')
    p(a, "M30,28 L30,24 Q30,18 36,18 Q42,18 42,24 L42,28", 'none', 3.4)
    p(a, "M26,28 L46,28 L46,46 L26,46 Z", ACC, 2.6); a.circ2(36, 36, 2, OUT, None)

# ===================================================================== panneaux 9-slice (ui/, 96×96, bord 16)
def N(aid, cap): return asset(aid, 'ui', 'fixed', caption=cap, canvas=(96, 96), nine_slice=16)
def rr(a, x, y, w, h, r, fill, stroke=OUT, sw=3, op=None):
    a.path2(f"M{x + r},{y} L{x + w - r},{y} Q{x + w},{y} {x + w},{y + r} L{x + w},{y + h - r} Q{x + w},{y + h} {x + w - r},{y + h} L{x + r},{y + h} Q{x},{y + h} {x},{y + h - r} L{x},{y + r} Q{x},{y} {x + r},{y} Z", fill, stroke, sw, op=op)

@N('panel_wood', "Panneau bois (9-slice, bord 16 px) : cadre en bois foncé aux coins renforcés de ferrures clouées, fond en planches claires horizontales")
def _(a):
    rr(a, 2, 2, 92, 92, 10, a.grad('#7a4a2a', 'v', .1))
    a.poly2([(14, 14), (82, 14), (82, 82), (14, 82)], '#c79a5e', OUT, 2.4)
    for y in (31, 48, 65): a.line2((15, y), (81, y), '#9a6a3a', 1.6); a.line2((15, y + 1.5), (81, y + 1.5), '#e2bd86', 1, .6)
    for x, y in ((2, 2), (78, 2), (2, 78), (78, 78)):
        a.poly2([(x + 1, y + 1), (x + 15, y + 1), (x + 15, y + 15), (x + 1, y + 15)], '#8f98a3', OUT, 2)
        a.circ2(x + 8, y + 8, 2, '#4a4f56', None)
@N('panel_parchment', "Panneau parchemin (9-slice, bord 16 px) : feuille de parchemin beige aux bords légèrement assombris et brûlés, coins arrondis")
def _(a):
    rr(a, 2, 2, 92, 92, 8, '#e6d2a4')
    rr(a, 8, 8, 80, 80, 6, '#f3e6c6', None, 0)
@N('panel_metal', "Panneau métal (9-slice, bord 16 px) : plaque d'acier bleu-gris biseautée, rivets aux quatre coins, fond légèrement plus sombre")
def _(a):
    rr(a, 2, 2, 92, 92, 6, a.grad('#8f9cab', 'v', .12))
    a.poly2([(13, 13), (83, 13), (83, 83), (13, 83)], '#6f7c8a', OUT, 2)
    a.line2((5, 5), (91, 5), '#d6dee6', 1.6, .8)
    for x, y in ((8, 8), (88, 8), (8, 88), (88, 88)): a.circ2(x, y, 3, a.rgrad('#c7ced6'), OUT, 1.4)
@N('button', "Bouton (9-slice, bord 16 px) : bouton arrondi orange-laiton avec reflet en haut et rebord plus sombre en bas (état normal)")
def _(a):
    rr(a, 3, 8, 90, 84, 14, '#a8641f')
    rr(a, 3, 3, 90, 82, 14, a.grad('#f0a83a', 'v', .1))
    rr(a, 11, 8, 74, 16, 8, '#ffd27a', None, 0, op=.7)
@N('button_pressed', "Bouton enfoncé (9-slice, bord 16 px) : même bouton plus sombre, descendu de 5 px, sans rebord ni reflet")
def _(a):
    rr(a, 3, 8, 90, 84, 14, a.grad('#c9802a', 'v', .08))
    rr(a, 9, 14, 78, 8, 4, '#000', None, 0, op=.12)
@N('bar_back', "Fond de jauge (9-slice, bord 16 px) : rainure arrondie brun très foncé, ombre interne en haut")
def _(a):
    rr(a, 2, 2, 92, 92, 16, '#2e211a'); rr(a, 6, 6, 84, 10, 5, '#000', None, 0, op=.3)
@N('bar_fill', "Remplissage de jauge (9-slice, bord 16 px) : barre arrondie verte avec reflet clair en haut (se teinte par le code)")
def _(a):
    rr(a, 2, 2, 92, 92, 16, a.grad('#7fbf4a', 'v', .12)); rr(a, 10, 8, 76, 16, 8, '#c8f08a', None, 0, op=.6)
@asset('gauge_ring', 'ui', 'fixed', caption="Anneau de jauge circulaire 96×96 : piste en anneau sombre avec graduations claires, centre transparent (pour une jauge circulaire tracée par le code)", canvas=(96, 96))
def _(a):
    a.circ2(48, 48, 40, 'none', OUT, 15); a.circ2(48, 48, 40, 'none', '#3a2a20', 11)
    for k in range(12):
        t = 2 * math.pi * k / 12; a.line2((48 + 36 * math.cos(t), 48 + 36 * math.sin(t)), (48 + 44 * math.cos(t), 48 + 44 * math.sin(t)), '#c9b48a', 1.6)
@N('banner_title', "Bannière de titre (9-slice horizontal, bord 16 px) : bannière rouge à liseré doré, extrémités en queue d'aronde repliées")
def _(a):
    a.poly2([(2, 30), (16, 30), (16, 74), (2, 74), (9, 52)], '#8a2a22', OUT, 2.6); a.poly2([(94, 30), (80, 30), (80, 74), (94, 74), (87, 52)], '#8a2a22', OUT, 2.6)
    a.poly2([(10, 22), (86, 22), (86, 70), (10, 70)], a.grad('#c4453a', 'v', .12), OUT, 3)
    a.line2((10, 27), (86, 27), '#e0aa35', 2.4); a.line2((10, 65), (86, 65), '#e0aa35', 2.4)
@N('ribbon', "Ruban (9-slice horizontal, bord 16 px) : ruban bleu à encoches en V aux deux bouts, reflet clair")
def _(a):
    a.poly2([(2, 32), (94, 32), (86, 48), (94, 64), (2, 64), (10, 48)], a.grad('#3f6fae', 'v', .14), OUT, 3)
    a.line2((12, 37), (84, 37), '#8fb8f0', 2, .7)

# ===================================================================== cadres de portrait (ui/, 256)
FR = [('frame_commun', 'commun', '#9a9da3', 0), ('frame_peu_commun', 'peu commun', '#5fae4a', 1), ('frame_rare', 'rare', '#3f7fd0', 2),
      ('frame_epique', 'épique', '#9a5ad0', 3), ('frame_legendaire', 'légendaire', '#e0aa35', 4)]
for fid, nm, col, lv in FR:
    def mk(col=col, lv=lv):
        def f(a):
            g = a.grad(col, 'd', .22)
            a.add(f'<path d="M14,2 L242,2 Q254,2 254,14 L254,242 Q254,254 242,254 L14,254 Q2,254 2,242 L2,14 Q2,2 14,2 Z M24,24 L232,24 L232,232 L24,232 Z" fill="{g}" fill-rule="evenodd" stroke="{OUT}" stroke-width="3.5"/>')
            a.poly2([(24, 24), (232, 24), (232, 232), (24, 232)], 'none', OUT, 3)
            a.line2((8, 8), (248, 8), shade(col, .45), 2.4, .8); a.line2((10, 13), (10, 246), shade(col, .3), 1.6, .6)
            if lv >= 1:
                for x, y in ((13, 13), (243, 13), (13, 243), (243, 243)):
                    if lv == 1: a.ell2(x, y, 10, 6, '#7fbf4a', OUT, 2, rot=45 if (x < 128) == (y < 128) else -45)
                    else: a.circ2(x, y, 11 + (lv >= 3) * 3, a.grad(shade(col, .2), 'd', .25), OUT, 2.6)
            if lv >= 2:
                gem = {2: '#8fd0ff', 3: '#e08aff', 4: '#d6283f'}[lv]
                for x, y in ((13, 13), (243, 13), (13, 243), (243, 243)):
                    a.poly2([(x, y - 6), (x + 5, y), (x, y + 6), (x - 5, y)], a.grad(gem, 'd', .25), OUT, 1.8)
            if lv >= 3:
                for x, y in ((128, 13), (128, 243), (13, 128), (243, 128)):
                    a.poly2([(x - 12, y), (x, y - 9), (x + 12, y), (x, y + 9)], a.grad(shade(col, .15), 'd', .2), OUT, 2.2)
                    a.circ2(x, y, 3.4, '#ffffff', OUT, 1.2)
            if lv == 4:
                a.path2("M98,22 L104,2 L116,12 L128,-4 L140,12 L152,2 L158,22 Z", a.grad('#f2c94c', 'v', .2), OUT, 2.8, bbox=[(98, -6), (158, 22)])
                a.circ2(128, 10, 4, '#d6283f', OUT, 1.4)
                for x, y in ((40, 6), (216, 250), (250, 60)): sparkle(a, x, y, 5)
        return f
    asset(fid, 'ui', 'fixed', caption=f"Cadre de portrait {nm} 256×256 : bordure épaisse {('grise unie' if lv == 0 else '')}{('verte avec feuilles aux coins' if lv == 1 else '')}{('bleue avec médaillons et gemmes aux coins' if lv == 2 else '')}{('violette avec médaillons, gemmes et ornements au milieu des côtés' if lv == 3 else '')}{('dorée avec gemmes, ornements, petite couronne en haut et étincelles' if lv == 4 else '')}, centre transparent de 208×208 (24 px de bordure)", canvas=(256, 256), rarity=nm)(mk())

# ===================================================================== effets animés (fx/)
def FX(aid, cap, canvas, anim, f, n): return asset(aid, 'fx', 'fixed', caption=cap, canvas=canvas, anim=anim, frame=f, frames=n)
for f in range(6):
    def mk(f=f):
        def g(a):
            for k in range(4):
                ph = ((k + f / 6) / 4) % 1
                y = 58 - ph * 50; r = 4 + ph * 9; x = 16 + math.sin(ph * 5 + k) * 3
                a.circ2(x, y, r, a.rgrad('#d9d6d0'), '#8f8c88', 1, op=round(.95 - ph * .8, 2))
        return g
    FX(f'chimney_smoke_f{f}', f"Fumée de cheminée, image {f + 1}/6 (boucle f0→f5) : bouffées grises qui montent, grossissent et s'estompent ; canevas 32×64, base de la fumée en bas au centre", (32, 64), 'chimney_smoke', f, 6)(mk())
for f in range(4):
    def mk(f=f):
        def g(a):
            R = random.Random(11)
            for k in range(12):
                t = math.radians(R.uniform(-150, -30)); ph = ((f + R.random() * 4) / 4) % 1
                d = 3 + ph * 32 * R.uniform(.7, 1); x, y = 24 + d * math.cos(t), 44 + d * math.sin(t) + ph * ph * 12
                L = 5 * (1 - ph) + 1.5
                a.line2((x, y), (x - L * math.cos(t), y - L * math.sin(t)), '#ff8a2f', 2.6, round(1 - ph * .7, 2)); a.circ2(x, y, 1.4 * (1 - ph * .5), '#ffe08a', None)
        return g
    FX(f'forge_sparks_f{f}', f"Étincelles de forge, image {f + 1}/4 (boucle) : gerbe d'étincelles jaunes et orange qui jaillissent vers le haut depuis le bas-centre ; canevas 48×48", (48, 48), 'forge_sparks', f, 4)(mk())
    def mk2(f=f):
        def g(a):
            for k in range(4):
                ph = ((k + f / 4) / 4) % 1; y = 60 - ph * 52; r = 5 + ph * 12; x = 24 + math.sin(k * 2 + ph * 3) * 4
                a.circ2(x, y, r, a.rgrad('#ffffff'), '#c8d8dc', 1, op=round(.9 - ph * .75, 2))
        return g
    FX(f'steam_f{f}', f"Vapeur, image {f + 1}/4 (boucle) : bouffées blanches qui s'élèvent et s'élargissent ; canevas 48×64, source en bas au centre (geyser, machines)", (48, 64), 'steam', f, 4)(mk2())
    def mk3(f=f):
        def g(a):
            ph = f / 3
            for k, (dx, dy) in enumerate(((-10, 0), (8, -2), (0, -8), (-4, 4), (12, 4))):
                r = 4 + ph * 5 + k % 2 * 2
                a.circ2(24 + dx * (1 + ph * .5), 36 + dy * (1 + ph * .5) - ph * 5, r, a.rgrad('#d9c9a8'), '#a8977a', .9, op=round(.85 - ph * .6, 2))
            for k in range(5):
                a.circ2(24 + (k - 2) * 7 * (1 + ph), 40 - ph * 14 + (k % 2) * 4, 1.4, '#8f8577', None, op=round(1 - ph * .6, 2))
        return g
    FX(f'stone_dust_f{f}', f"Poussière de pierre, image {f + 1}/4 (séquence d'impact, non bouclée) : nuage de poussière beige qui s'étend et se dissipe, éclats de gravier ; canevas 48×48", (48, 48), 'stone_dust', f, 4)(mk3())
    def mk4(f=f):
        def g(a):
            s = (.35, 1, .6, .15)[f]; rot = f * 20
            a.circ2(16, 16, 12 * s, '#fff3b0', None, op=.35)
            a.add(f'<g transform="rotate({rot} 16 16)">')
            sparkle(a, 16, 16, 14 * s, '#fff6c8'); sparkle(a, 16, 16, 6 * s, '#ffffff')
            a.add('</g>')
        return g
    FX(f'gold_glint_f{f}', f"Éclat doré, image {f + 1}/4 (boucle) : étoile scintillante dorée qui apparaît, grandit, tourne et disparaît ; canevas 32×32", (32, 32), 'gold_glint', f, 4)(mk4())

@asset('box_glow', 'fx', 'fixed', caption="Lueur de boîte 128×128 : halo radial blanc-doré avec rayons de lumière, à superposer derrière une boîte ouverte et à teinter par le code (vert, bleu, doré, violet)", canvas=(128, 128))
def _(a):
    gid = a.uid('bg')
    a.defs.append(f'<radialGradient id="{gid}"><stop offset="0" stop-color="#fffbe6" stop-opacity="0.95"/><stop offset="0.5" stop-color="#ffe9a0" stop-opacity="0.45"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient>')
    for k in range(12):
        t = 2 * math.pi * k / 12; w = .12
        a.poly2([(64, 64), (64 + 64 * math.cos(t - w), 64 + 64 * math.sin(t - w)), (64 + 64 * math.cos(t + w), 64 + 64 * math.sin(t + w))], '#fff3c0', None, op=.35)
    a.circ2(64, 64, 62, f'url(#{gid})', None)
