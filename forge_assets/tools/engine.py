"""FORGE art engine — sprites isométriques 64x32 en SVG, style « plat enrichi »."""
import math, os, re, json, subprocess, random

OUT = "#3b2216"
LIGHT = None
V = (1.0, 1.0, 1.0)  # direction vers la caméra

def _rgb(h):
    h = h.lstrip('#'); return [int(h[i:i + 2], 16) for i in (0, 2, 4)]
def _hex(c): return '#%02x%02x%02x' % tuple(max(0, min(255, int(round(v)))) for v in c)
def shade(h, f):
    c = _rgb(h)
    if f >= 0: return _hex([v + (255 - v) * f for v in c])
    return _hex([v + (d - v) * (-f) for v, d in zip(c, (42, 24, 20))])
def mix(a, b, t): return _hex([x + (y - x) * t for x, y in zip(_rgb(a), _rgb(b))])
def sub(a, b): return tuple(x - y for x, y in zip(a, b))
def add(a, b): return tuple(x + y for x, y in zip(a, b))
def mul(a, k): return tuple(x * k for x in a)
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def nrm(v):
    l = math.sqrt(dot(v, v)) or 1; return tuple(x / l for x in v)
LIGHT = nrm((0.2, 0.55, 0.81))
def litf(n): return 0.46 * (dot(n, LIGHT) - LIGHT[1])

def hull(pts):
    pts = sorted(set((round(x, 3), round(y, 3)) for x, y in pts))
    if len(pts) < 3: return pts
    def cr(o, a, b): return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]

def box_faces(x0, x1, y0, y1, z0, z1):
    a = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)]
    b = [(x, y, z1) for x, y, _ in a]
    return [a, b, [a[0], a[1], b[1], b[0]], [a[1], a[2], b[2], b[1]], [a[2], a[3], b[3], b[2]], [a[3], a[0], b[0], b[3]]]


class Art:
    def __init__(s, aid, cat, kind='map', fp=(1, 1), margin=10, caption='', **meta):
        s.id, s.cat, s.kind, s.fp, s.margin, s.caption, s.meta = aid, cat, kind, fp, margin, caption, meta
        s.el, s.defs, s.g = [], [], {}
        s.bb = [1e9, -1e9, 1e9, -1e9]
        s.n = 0
        s.rng = random.Random(aid)

    # --- bas niveau -------------------------------------------------------
    def _b(s, X, Y):
        b = s.bb; b[0] = min(b[0], X); b[1] = max(b[1], X); b[2] = min(b[2], Y); b[3] = max(b[3], Y)
    def P(s, p, track=True):
        x, y, z = p; X, Y = x - y, (x + y) / 2 - z
        if track: s._b(X, Y)
        return X, Y
    def uid(s, p='i'):
        s.n += 1; return f"{p}{s.n}"
    @staticmethod
    def fmt(pp): return " ".join(f"{X:.2f},{Y:.2f}" for X, Y in pp)
    def grad(s, c, kind='v', a=0.09):
        key = (c, kind, a)
        if key not in s.g:
            gid = s.uid('g'); s.g[key] = gid
            x2, y2 = {'v': (0, 1), 'h': (1, 0), 'd': (1, 1)}[kind]
            s.defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="{x2}" y2="{y2}">'
                          f'<stop offset="0" stop-color="{shade(c, a)}"/><stop offset="1" stop-color="{shade(c, -a)}"/></linearGradient>')
        return f"url(#{s.g[key]})"
    def rgrad(s, c):
        key = (c, 'r')
        if key not in s.g:
            gid = s.uid('g'); s.g[key] = gid
            s.defs.append(f'<radialGradient id="{gid}" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="{shade(c, .22)}"/>'
                          f'<stop offset="1" stop-color="{shade(c, -.18)}"/></radialGradient>')
        return f"url(#{s.g[key]})"
    def add(s, t): s.el.append(t)
    def poly2(s, pp, fill, stroke=OUT, sw=1.2, op=None, track=True):
        if track:
            for X, Y in pp: s._b(X, Y)
        o = f' opacity="{op}"' if op is not None else ''
        st = f' stroke="{stroke}" stroke-width="SW{sw}" stroke-linejoin="round"' if stroke else ''
        s.add(f'<polygon points="{s.fmt(pp)}" fill="{fill}"{st}{o}/>')
    def poly3(s, pp, fill, **k): s.poly2([s.P(p) for p in pp], fill, **k)
    def line2(s, a, b, col, sw=.6, op=1):
        s.add(f'<line x1="{a[0]:.2f}" y1="{a[1]:.2f}" x2="{b[0]:.2f}" y2="{b[1]:.2f}" stroke="{col}" stroke-width="SW{sw}" stroke-linecap="round" opacity="{op}"/>')
    def line3(s, a, b, col, sw=.6, op=1): s.line2(s.P(a, False), s.P(b, False), col, sw, op)
    def pline2(s, pp, col, sw=1, op=1, track=True):
        if track:
            for X, Y in pp: s._b(X, Y)
        s.add(f'<polyline points="{s.fmt(pp)}" fill="none" stroke="{col}" stroke-width="SW{sw}" stroke-linecap="round" stroke-linejoin="round" opacity="{op}"/>')
    def pline3(s, pp, col, sw=1, op=1): s.pline2([s.P(p) for p in pp], col, sw, op)
    def circ2(s, X, Y, r, fill, stroke=OUT, sw=1.0, op=None):
        s._b(X - r, Y - r); s._b(X + r, Y + r)
        o = f' opacity="{op}"' if op is not None else ''
        st = f' stroke="{stroke}" stroke-width="SW{sw}"' if stroke else ''
        s.add(f'<circle cx="{X:.2f}" cy="{Y:.2f}" r="{r:.2f}" fill="{fill}"{st}{o}/>')
    def ell2(s, X, Y, rx, ry, fill, stroke=OUT, sw=1.0, op=None, rot=0):
        s._b(X - rx, Y - ry); s._b(X + rx, Y + ry)
        o = f' opacity="{op}"' if op is not None else ''
        st = f' stroke="{stroke}" stroke-width="SW{sw}"' if stroke else ''
        tr = f' transform="rotate({rot} {X:.2f} {Y:.2f})"' if rot else ''
        s.add(f'<ellipse cx="{X:.2f}" cy="{Y:.2f}" rx="{rx:.2f}" ry="{ry:.2f}" fill="{fill}"{st}{o}{tr}/>')
    def path2(s, d, fill, stroke=OUT, sw=1.0, bbox=None, op=None):
        if bbox:
            for X, Y in bbox: s._b(X, Y)
        o = f' opacity="{op}"' if op is not None else ''
        st = f' stroke="{stroke}" stroke-width="SW{sw}" stroke-linejoin="round" stroke-linecap="round"' if stroke else ''
        s.add(f'<path d="{d}" fill="{fill}"{st}{o}/>')
    def text2(s, X, Y, t, size=8, col=OUT, weight='bold'):
        s.add(f'<text x="{X:.2f}" y="{Y:.2f}" font-family="DejaVu Sans" font-size="{size}" font-weight="{weight}" fill="{col}" text-anchor="middle">{t}</text>')

    # --- faces & solides --------------------------------------------------
    def face(s, vs, col, pat=None, ps=1.0, n=None, sw=1.1, hl=True, lit=True, gk='v', pcol=None):
        if n is None:
            n = nrm(cross(sub(vs[1], vs[0]), sub(vs[2], vs[0])))
            if dot(n, V) < 0: n = mul(n, -1)
        c = shade(col, litf(n)) if lit else col
        pp = [s.P(v) for v in vs]
        s.poly2(pp, s.grad(c, gk), stroke=None)
        if pat: s._pattern(vs, pp, n, c, pat, ps, pcol)
        if hl and n[2] > 0.5: s._hl(vs, n, c)
        s.poly2(pp, 'none', sw=sw)
        return c
    def _hl(s, vs, n, c):
        cen = mul(tuple(map(sum, zip(*vs))), 1 / len(vs))
        for i in range(len(vs)):
            a, b = vs[i], vs[(i + 1) % len(vs)]
            m = mul(add(a, b), .5)
            out = sub(m, cen)
            if out[0] + out[1] > 0.1 and abs(a[2] - b[2]) < 0.01 + abs(n[2] - 1) * 99:
                a2 = add(a, mul(sub(cen, a), .06)); b2 = add(b, mul(sub(cen, b), .06))
                s.line3(a2, b2, shade(c, .35), .8, .9)
    def _pattern(s, vs, pp, n, c, pat, ps, pcol):
        cid = s.uid('c')
        s.add(f'<clipPath id="{cid}"><polygon points="{s.fmt(pp)}"/></clipPath><g clip-path="url(#{cid})">')
        if abs(n[2]) < 0.95: u = nrm(cross((0, 0, 1), n))
        else: u = (1.0, 0.0, 0.0)
        v = cross(n, u)
        if v[2] < -1e-6 or (abs(v[2]) < 1e-6 and v[1] > 0): v = mul(v, -1)
        O = vs[0]
        uv = [(dot(sub(p, O), u), dot(sub(p, O), v)) for p in vs]
        u0, u1 = min(a for a, _ in uv), max(a for a, _ in uv)
        v0, v1 = min(b for _, b in uv), max(b for _, b in uv)
        W = lambda a, b: add(O, add(mul(u, a), mul(v, b)))
        dk = pcol or shade(c, -.32); lt = shade(c, .2)
        L = s.line3; R = s.rng
        def rows(h, joint=None, light=True, op=.7, sw=.55):
            k, vv = 0, v0 + h
            while vv < v1 - .3:
                L(W(u0, vv), W(u1, vv), dk, sw, op)
                if light: L(W(u0, vv - .6), W(u1, vv - .6), lt, .4, .45)
                vv += h
            if joint:
                r, vv = 0, v0
                while vv < v1:
                    off = (r % 2) * joint / 2
                    uu = u0 - joint + off + (R.random() - .5) * joint * .15
                    while uu < u1:
                        if uu > u0 + .5: L(W(uu, vv + .4), W(uu, min(vv + h, v1) - .4), dk, sw, op)
                        uu += joint * (1 + (R.random() - .5) * (.25 if pat == 'stone' else .05))
                    vv += h; r += 1
        if pat == 'brick': rows(4 * ps, 8 * ps)
        elif pat == 'stone': rows(6 * ps, 10 * ps)
        elif pat == 'tiles': rows(3.2 * ps, 4.2 * ps, op=.6)
        elif pat == 'planks_h': rows(3.6 * ps, 22 * ps)
        elif pat == 'logs': rows(4.2 * ps, None, op=.8, sw=.7)
        elif pat == 'grate': rows(1.8 * ps, None, light=False, op=.8, sw=.5)
        elif pat in ('planks_v', 'metal'):
            step = (4.5 if pat == 'planks_v' else 13) * ps
            uu = u0 + step
            while uu < u1 - .5:
                L(W(uu, v0), W(uu, v1), dk, .55, .7); L(W(uu + .6, v0), W(uu + .6, v1), lt, .4, .4)
                uu += step
            if pat == 'metal':
                uu = u0 + 2.2
                while uu < u1 - 1:
                    for vv in (v0 + 2.2, v1 - 2.2):
                        X, Y = s.P(W(uu, vv), False); s.circ2(X, Y, .55 * ps, shade(c, -.4), None)
                    uu += step / 2
        elif pat == 'thatch':
            h = 3.4 * ps; vv = v1
            while vv > v0:
                uu = u0
                while uu < u1:
                    l = 2.2 + R.random() * 1.6
                    L(W(uu, vv), W(uu + R.random() * .6 - .3, vv - l), dk, .45, .55)
                    uu += 1.3 + R.random() * .7
                L(W(u0, vv - h * .3), W(u1, vv - h * .3), lt, .4, .3)
                vv -= h
        elif pat == 'glass':
            for k in (.25, .45):
                a = u0 + (u1 - u0) * k
                L(W(a, v0), W(a + (v1 - v0) * .5, v1), '#ffffff', 1.0, .45)
        elif pat == 'dots':
            for _ in range(int((u1 - u0) * (v1 - v0) / 14)):
                X, Y = s.P(W(R.uniform(u0, u1), R.uniform(v0, v1)), False)
                s.circ2(X, Y, R.uniform(.35, .7), shade(c, R.choice([-.25, .18])), None, op=.8)
        s.add('</g>')

    def solid(s, faces, col, side=None, top=None, ps=1.0, cols=None, pcol=None, hl=True, sw=1.1):
        allp = [p for f in faces for p in f]
        cen = mul(tuple(map(sum, zip(*allp))), 1 / len(allp))
        for i, f in enumerate(faces):
            n = nrm(cross(sub(f[1], f[0]), sub(f[2], f[0])))
            fc = mul(tuple(map(sum, zip(*f))), 1 / len(f))
            if dot(n, sub(fc, cen)) < 0: n = mul(n, -1)
            if dot(n, V) <= 1e-6: continue
            c = (cols or {}).get(i, col)
            s.face(f, c, top if n[2] > 0.5 else side, ps, n=n, pcol=pcol, hl=hl, sw=sw)

    def box(s, x0, x1, y0, y1, z0, z1, col, side=None, top=None, **k):
        s.solid(box_faces(x0, x1, y0, y1, z0, z1), col, side, top, **k)

    def gable(s, x0, x1, y0, y1, z0, h, col, axis='x', o=2, pat='tiles', end=None, endpat=None, ps=1.0):
        """Toit à deux pans. axis = direction du faîtage. end = couleur des pignons (au nu des murs)."""
        zr = z0 + h
        if axis == 'x':
            ym = (y0 + y1) / 2; X0, X1, Y0, Y1 = x0 - o, x1 + o, y0 - o, y1 + o
            dz = h * o / ((y1 - y0) / 2)
            if end: s.face([(x1, y0, z0), (x1, y1, z0), (x1, ym, zr)], end, endpat, ps, hl=False)
            sl = [([(X0, Y0, z0 - dz), (X1, Y0, z0 - dz), (X1, ym, zr), (X0, ym, zr)], (0, -h, (y1 - y0) / 2)),
                  ([(X0, Y1, z0 - dz), (X1, Y1, z0 - dz), (X1, ym, zr), (X0, ym, zr)], (0, h, (y1 - y0) / 2))]
            edge = [(X1, Y0, z0 - dz), (X1, ym, zr), (X1, Y1, z0 - dz)]
        else:
            xm = (x0 + x1) / 2; X0, X1, Y0, Y1 = x0 - o, x1 + o, y0 - o, y1 + o
            dz = h * o / ((x1 - x0) / 2)
            if end: s.face([(x0, y1, z0), (x1, y1, z0), (xm, y1, zr)], end, endpat, ps, hl=False)
            sl = [([(X0, Y0, z0 - dz), (X0, Y1, z0 - dz), (xm, Y1, zr), (xm, Y0, zr)], (-h, 0, (x1 - x0) / 2)),
                  ([(X1, Y0, z0 - dz), (X1, Y1, z0 - dz), (xm, Y1, zr), (xm, Y0, zr)], (h, 0, (x1 - x0) / 2))]
            edge = [(X0, Y1, z0 - dz), (xm, Y1, zr), (X1, Y1, z0 - dz)]
        for f, n in sl:
            n = nrm(n)
            if dot(n, V) > 0: s.face(f, col, pat, ps, n=n)
        low = [(x, y, z - 1.6) for x, y, z in edge]
        s.poly3(edge + low[::-1], shade(col, -.3), sw=.9)

    def pyramid(s, x0, x1, y0, y1, z0, h, col, pat='tiles', o=1.5, ps=1.0):
        X0, X1, Y0, Y1 = x0 - o, x1 + o, y0 - o, y1 + o
        ap = ((x0 + x1) / 2, (y0 + y1) / 2, z0 + h)
        b = [(X0, Y0, z0), (X1, Y0, z0), (X1, Y1, z0), (X0, Y1, z0)]
        s.solid([[b[0], b[1], ap], [b[1], b[2], ap], [b[2], b[3], ap], [b[3], b[0], ap], b], col, pat, pat, ps)

    # --- formes rondes ------------------------------------------------------
    def _ring(s, c, axis, r, t, n=32):
        out = []
        for i in range(n):
            a = 2 * math.pi * i / n; ca, sa = r * math.cos(a), r * math.sin(a)
            if axis == 'z': out.append((c[0] + ca, c[1] + sa, c[2] + t))
            elif axis == 'x': out.append((c[0] + t, c[1] + ca, c[2] + sa))
            else: out.append((c[0] + ca, c[1] + t, c[2] + sa))
        return out
    def cyl(s, c, axis, r, L, col, bands=(), cap=None, capcol=None, gk=None, sw=1.1, hollow=0):
        a0, a1 = s._ring(c, axis, r, 0), s._ring(c, axis, r, L)
        body = hull([s.P(p) for p in a0 + a1])
        gk = gk or ('h' if axis == 'z' else 'v')
        s.poly2(body, s.grad(col, gk, .16), sw=sw)
        ax = {'z': (0, 0, 1), 'x': (1, 0, 0), 'y': (0, 1, 0)}[axis]
        for t in bands:
            pts = [p for p in s._ring(c, axis, r, t, 40)]
            vis = []
            for p in pts:
                d = sub(p, add(c, mul(ax, t)))
                if dot(d, V) > -0.2 * r: vis.append(s.P(p, False))
            # tri par angle autour de l'axe projeté: on garde l'ordre en coupant au plus grand saut
            if vis: s._arc(vis, shade(col, -.35), .7)
        cc = capcol or shade(col, litf(ax) + .05)
        ring = [s.P(p) for p in a1]
        s.poly2(ring, cc, sw=sw)
        if hollow:
            s.poly2([s.P(p) for p in s._ring(c, axis, r * hollow, L)], shade(col, -.6), sw=.7)
        return ring
    def _arc(s, vis, col, sw):
        # relie les points visibles en évitant le saut de raccord
        best = max(range(len(vis)), key=lambda i: math.dist(vis[i], vis[i - 1]))
        seq = vis[best:] + vis[:best]
        s.pline2(seq, col, sw, .8, track=False)
    def cone(s, c, r, h, col, sw=1.1):
        base = s._ring(c, 'z', r, 0)
        pts = [s.P(p) for p in base] + [s.P((c[0], c[1], c[2] + h))]
        s.poly2(hull(pts), s.grad(col, 'h', .18), sw=sw)
    def wheel(s, c, axis, r, w, col, spokes=6, hub=None, rim=1.6):
        s.cyl(c, axis, r, w, col, sw=1.0)
        inner = [s.P(p) for p in s._ring(c, axis, r - rim, w)]
        s.poly2(inner, shade(col, -.45), sw=.6)
        hc = hub or shade(col, .1)
        ctr = s.P(add(c, mul({'z': (0, 0, 1), 'x': (1, 0, 0), 'y': (0, 1, 0)}[axis], w)))
        n = len(inner)
        for k in range(spokes):
            p = inner[int(k * n / spokes)]
            s.line2(ctr, p, OUT, 1.9); s.line2(ctr, p, hc, 1.1)
        s.poly2([s.P(p) for p in s._ring(c, axis, r * .22, w + .3)], hc, sw=.7)
    def blob(s, p, r, col, sw=1.0):
        X, Y = s.P(p, False); s.circ2(X, Y, r, s.rgrad(col), sw=sw)
    def pipe(s, pts, r, col):
        pp = [s.P(p) for p in pts]
        s.pline2(pp, OUT, 2 * r + 1.1); s.pline2(pp, col, 2 * r)
        s.pline2([(X - r * .3, Y - r * .45) for X, Y in pp], shade(col, .4), r * .55, .8, track=False)
    def shadow(s, x0, x1, y0, y1, ext=10, op=.2):
        pts = []
        for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
            pts += [s.P((x, y, 0)), s.P((x + ext, y + ext * .15, 0))]
        s.poly2(hull(pts), '#000', stroke=None, op=op)
    def bolt(s, p, r=.6, col='#59606a'):
        X, Y = s.P(p, False); s.circ2(X, Y, r, col, None)

    # --- export -------------------------------------------------------------
    def save(s, root):
        a, b = s.fp
        canvas = s.meta.pop('canvas', None); ipx = s.meta.pop('px', 64)
        if s.kind == 'fixed':
            vx, vy, (W, H) = 0, 0, canvas; k = 1; anchor = None
        elif s.kind == 'tile':
            vx, vy, W, H = -32 * b - 2, -1, 32 * (a + b) + 4, 16 * (a + b) + 2; k = 1
            anchor = [32 * b + 2, 16 * (a + b) + 1]
        elif s.kind == 'icon':
            x0, x1, y0, y1 = s.bb
            side = max(x1 - x0, y1 - y0) + 5
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            vx, vy, W, H = cx - side / 2, cy - side / 2, side, side; k = side / 64
            anchor = None
        elif canvas:
            x0, x1, y0, y1 = s.bb
            sx, sy = 32 * a - 32 * b, 16 * (a + b)
            W, H = canvas; vx = 16 * (a - b) - W / 2; vy = sy + s.margin - H
            if x0 < vx - .5 or x1 > vx + W + .5 or y0 < vy - .5 or y1 > vy + H + .5:
                print(f"  !! {s.id} déborde du canevas {W}x{H}: x {x0 - vx:.0f}..{x1 - vx:.0f} y {y0 - vy:.0f}..{y1 - vy:.0f}")
            k = 1; anchor = [sx - vx, sy - vy]
        else:
            x0, x1, y0, y1 = s.bb
            sx, sy = 32 * a - 32 * b, 16 * (a + b)
            vx = math.floor(min(x0, -32 * b) - 1.5); X1 = math.ceil(max(x1, 32 * a) + 1.5)
            vy = math.floor(y0 - 1.5); Y1 = max(sy + s.margin, math.ceil(y1 + 1))
            W, H = X1 - vx, Y1 - vy; k = 1
            anchor = [sx - vx, sy - vy]
        body = "".join(s.el)
        body = re.sub(r'SW([\d.]+)', lambda m: f"{float(m.group(1)) * k:.2f}", body)
        defs = "".join(s.defs)
        defs = re.sub(r'SW([\d.]+)', lambda m: f"{float(m.group(1)) * k:.2f}", defs)
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vx:.2f} {vy:.2f} {W:.2f} {H:.2f}">'
               f'<defs>{defs}</defs>{body}</svg>')
        sub_ = s.cat
        os.makedirs(f"{root}/svg/{sub_}", exist_ok=True); os.makedirs(f"{root}/png/{sub_}", exist_ok=True)
        sp, pp = f"{root}/svg/{sub_}/{s.id}.svg", f"{root}/png/{sub_}/{s.id}.png"
        open(sp, 'w').write(svg)
        if s.kind == 'icon': w2, h2 = 2 * ipx, 2 * ipx; size = [ipx, ipx]
        else: w2, h2 = int(round(W * 2)), int(round(H * 2)); size = [int(round(W)), int(round(H))]
        subprocess.run(['rsvg-convert', '-w', str(w2), '-h', str(h2), sp, '-o', pp], check=True)
        e = {"id": s.id, "category": s.cat, "file": f"png/{sub_}/{s.id}.png", "caption": s.caption,
             "size_1x": size, "png_scale": 2}
        if s.kind not in ('icon', 'fixed'):
            e["footprint_tiles"] = list(s.fp)
            e["anchor_1x"] = [round(anchor[0]), round(anchor[1])]
            if s.kind != 'tile': e["margin_below_south_1x"] = s.margin
        e.update(s.meta)
        return e


REG = []
def asset(aid, cat, kind='map', fp=(1, 1), margin=10, caption='', **meta):
    def deco(fn):
        REG.append((fn, dict(aid=aid, cat=cat, kind=kind, fp=fp, margin=margin, caption=caption, **meta)))
        return fn
    return deco
