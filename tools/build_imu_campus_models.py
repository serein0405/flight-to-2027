# -*- coding: utf-8 -*-
# Build 4 precision campus landmark GLBs for IMU 2027 fireworks project using Steam Blender headless.
# Run:
#   & 'D:\Steam\steamapps\common\Blender\blender.exe' -b --factory-startup -P "D:\A内蒙古大学\2027新年烟花\tools\build_imu_campus_models.py"
#
# IMPORTANT SAFETY: This script is standalone and NEVER imports build_imu_models.py
# (which overwrites south library & art building GLBs). Each model calls factory reset (empty),
# creates its own clean materials (no .001 suffixes), and exports only its own target GLB.
#
# Coordinate convention: All modeling coordinates are THREE.js local coordinates (x right, y up, z front).
# Mapping to Blender: (X_b, Y_b, Z_b) = (x, -z, y_up). Determinant = +1 (rotation +90 deg about X),
# so outward normals in Three space remain outward in Blender after auto-winding correction.

import bpy
import bmesh
import math
import os
from mathutils import Vector

ROOT = r"D:\A内蒙古大学\2027新年烟花"
OUT_DIR = os.path.join(ROOT, "assets", "models")
PREVIEW_DIR = os.path.join(os.environ.get("TEMP", ROOT), "imu-campus-preview")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)


def hex_rgba(h, a=1.0):
    h = h.lstrip('#')
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0, a)


# Palette used for Blender preview diffuse_color (and base Principled color; JS remaps by material name anyway)
MAT_DEF = {
    # Shared palette names (match South campus materials in JS)
    'stoneCream':      ('#e6dcc6', 0.62, 0.05),
    'stoneBeige':      ('#d6c8ad', 0.66, 0.04),
    'stoneDark':       ('#2b2a2c', 0.85, 0.02),
    'stoneCurb':       ('#9d998f', 0.75, 0.03),
    'roofMat':         ('#383c43', 0.85, 0.05),
    'roofLightGreyMat':('#b9bec6', 0.65, 0.18),
    'metalRoofMat':    ('#aab4c0', 0.42, 0.62),
    'whiteCanopyMat':  ('#eef2f8', 0.45, 0.08),
    'steelMat':        ('#cfd6e0', 0.28, 0.85),
    'finialMat':       ('#e6c477', 0.32, 0.85),
    'domeCoreMat':     ('#7c3025', 0.42, 0.55),
    'goldRingMat':     ('#e4bc62', 0.32, 0.82),
    'ledStripMat':     ('#ffe2a8', 0.5, 0.1),
    'beaconMat':       ('#ff3b30', 0.4, 0.0),
    'hedgeMat':        ('#284f2e', 0.92, 0.0),
    'turfMat':         ('#2f6c3e', 0.92, 0.0),
    'lobbyGlassMat':   ('#1d3a4a', 0.2, 0.65),
    'curtainMat':      ('#25475e', 0.18, 0.7),
    # Custom material names (explicitly remapped in JS remapMat)
    'GateStone':       ('#8f8579', 0.78, 0.03),
    'nzyBrickMat':     ('#8e3f30', 0.86, 0.02),
    'brickTrimMat':    ('#7a332a', 0.85, 0.02),
    'windowBlueMat':   ('#2e637f', 0.18, 0.65),
    'northRibGoldMat': ('#e4c27c', 0.4, 0.62),
    'libStone':        ('#d4cfc3', 0.74, 0.03),
    'greenGlassMat':   ('#1a5a4c', 0.18, 0.62),
    'tealGlassMat':    ('#2ea8b0', 0.16, 0.55),
    'bannerRedMat':    ('#cf2230', 0.8, 0.02),
    'gymWallMat':      ('#c6ccd4', 0.46, 0.38),
    'planterPink':     ('#df8ea2', 0.75, 0.02),
    'planterRed':      ('#b34834', 0.78, 0.02),
    'yellowFlower':    ('#f0c432', 0.85, 0.0),
}

UV_TILES = {
    'GateStone': (12.64, 6.32),      # 512x512 texture 8x8 stone panels -> 1.58m x 0.79m slabs
    'nzyBrickMat': (4.1, 4.1),
    'brickTrimMat': (3.2, 3.2),
    'libStone': (8.0, 4.0),
}


class Builder:
    def __init__(self):
        # buckets[mat] = {'verts': [...], 'vid': {coordkey: idx}, 'faces': [...], 'fuvs': [...]}
        self.buckets = {}

    def _bucket(self, mat):
        b = self.buckets.get(mat)
        if b is None:
            b = {'verts': [], 'vid': {}, 'faces': [], 'fuvs': []}
            self.buckets[mat] = b
        return b

    def _uv_for_vert(self, p, n, tw, th):
        nx, ny, nz = abs(n[0]), abs(n[1]), abs(n[2])
        if ny >= nx and ny >= nz:
            return (p[0] / tw, -p[2] / th)
        if nx >= nz:
            return (p[2] / tw, p[1] / th)
        return (p[0] / tw, p[1] / th)

    def _tri(self, mat, a, b, c, pc, tw, th):
        # Fix winding using outward vector (tri_center - part_center)
        ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
        vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
        nx = uy * vz - uz * vy
        ny = uz * vx - ux * vz
        nz = ux * vy - uy * vx
        nl = math.sqrt(nx * nx + ny * ny + nz * nz)
        if nl < 1e-10:
            return
        tc = ((a[0] + b[0] + c[0]) / 3.0, (a[1] + b[1] + c[1]) / 3.0, (a[2] + b[2] + c[2]) / 3.0)
        dot = nx * (tc[0] - pc[0]) + ny * (tc[1] - pc[1]) + nz * (tc[2] - pc[2])
        if dot < 0:
            b, c = c, b
            nx, ny, nz = -nx, -ny, -nz
        inv = 1.0 / nl
        n = (nx * inv, ny * inv, nz * inv)
        bk = self._bucket(mat)
        idx = []
        for p in (a, b, c):
            cb = (p[0], -p[2], p[1])  # Blender coords
            key = (round(cb[0], 5), round(cb[1], 5), round(cb[2], 5))
            vi = bk['vid'].get(key)
            if vi is None:
                vi = len(bk['verts'])
                bk['vid'][key] = vi
                bk['verts'].append(cb)
            idx.append(vi)
        bk['faces'].append(idx)
        bk['fuvs'].append([
            self._uv_for_vert(a, n, tw, th),
            self._uv_for_vert(b, n, tw, th),
            self._uv_for_vert(c, n, tw, th),
        ])

    def face(self, mat, pts, pc, tw=None, th=None):
        if tw is None or th is None:
            tw, th = UV_TILES.get(mat, (6.0, 6.0))
        # fan triangulation over convex polygon pts
        for i in range(1, len(pts) - 1):
            self._tri(mat, pts[0], pts[i], pts[i + 1], pc, tw, th)

    def loft(self, mat, rings, pc=None, tw=None, th=None):
        # rings: list of rings (each list of N points in same perimeter order)
        allp = [p for r in rings for p in r]
        if pc is None:
            pc = (sum(p[0] for p in allp) / len(allp),
                  sum(p[1] for p in allp) / len(allp),
                  sum(p[2] for p in allp) / len(allp))
        # bottom cap
        self.face(mat, rings[0], pc, tw, th)
        # top cap
        self.face(mat, rings[-1], pc, tw, th)
        # side quads
        for k in range(len(rings) - 1):
            r0, r1 = rings[k], rings[k + 1]
            n = len(r0)
            for i in range(n):
                j = (i + 1) % n
                self.face(mat, [r0[i], r0[j], r1[j], r1[i]], pc, tw, th)

    def box(self, w, h, d, cx, yc, cz, mat, ry=0.0, tw=None, th=None):
        hx, hy, hz = w / 2.0, h / 2.0, d / 2.0
        loc = [
            (-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
            (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz),
        ]
        cs, sn = math.cos(ry), math.sin(ry)
        verts = [(cx + lx * cs + lz * sn, yc + ly, cz - lx * sn + lz * cs) for (lx, ly, lz) in loc]
        cycles = [
            [0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4],
            [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5],
        ]
        pc = (cx, yc, cz)
        for cyc in cycles:
            self.face(mat, [verts[i] for i in cyc], pc, tw, th)

    def bbox_bottom(self, w, h, d, x0, x1, y0, z0, z1, mat, tw=None, th=None):
        # convenience when intervals given: bounds check
        w = max(0.001, w); h = max(0.001, h); d = max(0.001, d)
        self.box(w, h, d, (x0 + x1) * 0.5, y0 + h * 0.5, (z0 + z1) * 0.5, mat, 0.0, tw, th)

    def span_box(self, xa, xb, y0, y1, za, zb, mat, tw=None, th=None):
        if xb < xa: xa, xb = xb, xa
        if y1 < y0: y0, y1 = y1, y0
        if zb < za: za, zb = zb, za
        w, h, d = max(0.002, xb - xa), max(0.002, y1 - y0), max(0.002, zb - za)
        self.box(w, h, d, (xa + xb) / 2, (y0 + y1) / 2, (za + zb) / 2, mat, 0.0, tw, th)

    def prism_y(self, poly_xz, y0, y1, mat, tw=None, th=None):
        r0 = [(x, y0, z) for (x, z) in poly_xz]
        r1 = [(x, y1, z) for (x, z) in poly_xz]
        self.loft(mat, [r0, r1], None, tw, th)

    def prism_z(self, poly_xy, z0, z1, mat, tw=None, th=None):
        # poly_xy points (x, y) in consistent perimeter order
        r0 = [(x, y, z0) for (x, y) in poly_xy]
        r1 = [(x, y, z1) for (x, y) in poly_xy]
        # build using face() directly (loft assumes horizontal rings)
        allp = r0 + r1
        pc = (sum(p[0] for p in allp) / len(allp), sum(p[1] for p in allp) / len(allp), (z0 + z1) * 0.5)
        self.face(mat, r0, pc, tw, th)
        self.face(mat, r1, pc, tw, th)
        n = len(poly_xy)
        for i in range(n):
            j = (i + 1) % n
            self.face(mat, [r0[i], r0[j], r1[j], r1[i]], pc, tw, th)

    def beam(self, p0, p1, w, d, mat, w1=None, d1=None):
        # Rectangular beam from 3D point p0 to p1, cross section w x d at p0 (w1 x d1 at p1)
        if w1 is None: w1 = w
        if d1 is None: d1 = d
        dx, dy, dz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
        L = math.sqrt(dx * dx + dy * dy + dz * dz)
        if L < 1e-6:
            return
        u = (dx / L, dy / L, dz / L)
        # reference vector not parallel to u
        ref = (0.0, 1.0, 0.0) if abs(u[1]) < 0.92 else (1.0, 0.0, 0.0)
        sx, sy, sz = u[1] * ref[2] - u[2] * ref[1], u[2] * ref[0] - u[0] * ref[2], u[0] * ref[1] - u[1] * ref[0]
        sl = math.sqrt(sx * sx + sy * sy + sz * sz)
        s = (sx / sl, sy / sl, sz / sl)
        v = (s[1] * u[2] - s[2] * u[1], s[2] * u[0] - s[0] * u[2], s[0] * u[1] - s[1] * u[0])
        corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        r0, r1 = [], []
        for (sa, va) in corners:
            r0.append((p0[0] + s[0] * sa * w * 0.5 + v[0] * va * d * 0.5,
                       p0[1] + s[1] * sa * w * 0.5 + v[1] * va * d * 0.5,
                       p0[2] + s[2] * sa * w * 0.5 + v[2] * va * d * 0.5))
            r1.append((p1[0] + s[0] * sa * w1 * 0.5 + v[0] * va * d1 * 0.5,
                       p1[1] + s[1] * sa * w1 * 0.5 + v[1] * va * d1 * 0.5,
                       p1[2] + s[2] * sa * w1 * 0.5 + v[2] * va * d1 * 0.5))
        # r0/r1 lie in planes perpendicular to u (order corners around cross section)
        allp = r0 + r1
        pc = (sum(p[0] for p in allp) / 8, sum(p[1] for p in allp) / 8, sum(p[2] for p in allp) / 8)
        self.face(mat, r0, pc)
        self.face(mat, r1, pc)
        for i in range(4):
            j = (i + 1) % 4
            self.face(mat, [r0[i], r0[j], r1[j], r1[i]], pc)

    def cyl(self, cx, cz, y0, y1, r_bot, r_top, mat, seg=24):
        r0 = [(cx + r_bot * math.cos(2 * math.pi * i / seg), y0, cz + r_bot * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
        r1 = [(cx + r_top * math.cos(2 * math.pi * i / seg), y1, cz + r_top * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
        self.loft(mat, [r0, r1])

    def ellipsoid_cap(self, cx, y_base, cz, R, H, mat, n_az=32, n_el=8, phi_max=1.545):
        rings = []
        for j in range(n_el + 1):
            phi = phi_max * (j / n_el)
            rr = R * math.cos(phi)
            yy = y_base + H * math.sin(phi)
            ring = [(cx + rr * math.cos(2 * math.pi * i / n_az), yy, cz + rr * math.sin(2 * math.pi * i / n_az)) for i in range(n_az)]
            rings.append(ring)
        self.loft(mat, rings)

    def ring_3d(self, center, normal, radius, tube_r, mat, n_seg=40):
        nx, ny, nz = normal
        nl = math.sqrt(nx * nx + ny * ny + nz * nz)
        n = (nx / nl, ny / nl, nz / nl)
        ref = (0.0, 1.0, 0.0) if abs(n[1]) < 0.92 else (1.0, 0.0, 0.0)
        ux = n[1] * ref[2] - n[2] * ref[1]
        uy = n[2] * ref[0] - n[0] * ref[2]
        uz = n[0] * ref[1] - n[1] * ref[0]
        ul = math.sqrt(ux * ux + uy * uy + uz * uz)
        u = (ux / ul, uy / ul, uz / ul)
        v = (n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0])
        pts = []
        for i in range(n_seg):
            a = 2 * math.pi * i / n_seg
            ca, sa = math.cos(a), math.sin(a)
            pts.append((center[0] + u[0] * radius * ca + v[0] * radius * sa,
                        center[1] + u[1] * radius * ca + v[1] * radius * sa,
                        center[2] + u[2] * radius * ca + v[2] * radius * sa))
        for i in range(n_seg):
            self.beam(pts[i], pts[(i + 1) % n_seg], tube_r * 2.0, tube_r * 2.0, mat)


# ---------------- Geometry helpers built on primitives ----------------

def tilted_slab(b, x0, x1, z0, z1, y_bot, y_top0, y_top1, mat):
    # Single planar sloped-top rectangular slab (4 planar quads, outward normals auto-fixed)
    r0 = [(x0, y_bot, z0), (x1, y_bot, z0), (x1, y_bot, z1), (x0, y_bot, z1)]
    r1 = [(x0, y_top0, z0), (x1, y_top1, z0), (x1, y_top1, z1), (x0, y_top0, z1)]
    b.loft(mat, [r0, r1])


def offset_convex_poly(poly, d):
    # polygon list of (x,z) in CCW order (in standard x-z plane); returns exact miter-offset polygon by +d outward
    # Compute signed area to know orientation; outward normal of edge (x0,z0)->(x1,z1) is (dz, -dx) for CCW in (x,z)?
    # Let's compute centroid, and pick normal that points away from centroid for each offset edge line.
    n = len(poly)
    cx = sum(p[0] for p in poly) / n
    cz = sum(p[1] for p in poly) / n
    lines = []
    for i in range(n):
        x0, z0 = poly[i]
        x1, z1 = poly[(i + 1) % n]
        dx, dz = x1 - x0, z1 - z0
        L = math.hypot(dx, dz)
        nx, nz = dz / L, -dx / L
        # make sure normal points away from interior
        mx, mz = (x0 + x1) * 0.5, (z0 + z1) * 0.5
        if nx * (mx - cx) + nz * (mz - cz) < 0:
            nx, nz = -nx, -nz
        # line: (x,z) = (x0 + nx*d, z0 + nz*d) + t*(dx,dz)
        lines.append((x0 + nx * d, z0 + nz * d, dx, dz))
    out = []
    for i in range(n):
        ax, az, adx, adz = lines[(i - 1) % n]
        bx, bz, bdx, bdz = lines[i]
        den = adx * bdz - adz * bdx
        if abs(den) < 1e-8:
            out.append((bx, bz))
        else:
            t = ((bx - ax) * bdz - (bz - az) * bdx) / den
            out.append((ax + adx * t, az + adz * t))
    return out


def point_in_poly(x, z, poly):
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if ((zi > z) != (zj > z)) and (x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def add_window(b, x, yc, z_wall, w, h, mat_glass='windowBlueMat', out_sign=1.0, mullions=1, sill=True, lintel=True, frame_mat='stoneCream', recess_mat='stoneDark'):
    # Recess shadow pocket + glass + stone sill/lintel, oriented outward along out_sign * z
    za = z_wall if out_sign > 0 else z_wall - 0.10
    zb = z_wall + 0.10 if out_sign > 0 else z_wall
    b.span_box(x - w / 2 - 0.10, x + w / 2 + 0.10, yc - h / 2 - 0.08, yc + h / 2 + 0.08, za, zb, recess_mat)
    ga = z_wall - 0.03 if out_sign > 0 else z_wall - 0.14
    gb = z_wall + 0.14 if out_sign > 0 else z_wall + 0.03
    b.span_box(x - w / 2, x + w / 2, yc - h / 2, yc + h / 2, ga, gb, mat_glass)
    # mullions slightly proud of glass
    ma = z_wall - 0.04 if out_sign > 0 else z_wall - 0.20
    mb = z_wall + 0.20 if out_sign > 0 else z_wall + 0.04
    for k in range(mullions):
        xm = x - w / 2 + w * (k + 1) / (mullions + 1)
        b.span_box(xm - 0.055, xm + 0.055, yc - h / 2, yc + h / 2, ma, mb, 'stoneDark')
    if sill:
        s0, s1 = (z_wall - 0.02, z_wall + 0.28) if out_sign > 0 else (z_wall - 0.28, z_wall + 0.02)
        b.span_box(x - w / 2 - 0.18, x + w / 2 + 0.18, yc - h / 2 - 0.20, yc - h / 2 - 0.02, s0, s1, frame_mat)
    if lintel:
        l0, l1 = (z_wall - 0.02, z_wall + 0.23) if out_sign > 0 else (z_wall - 0.23, z_wall + 0.02)
        b.span_box(x - w / 2 - 0.16, x + w / 2 + 0.16, yc + h / 2 + 0.01, yc + h / 2 + 0.21, l0, l1, frame_mat)


def add_louver_band(b, x, y_bot, w, z_wall, out_sign=1.0):
    # Dark recessed vent back + 4 horizontal brick louver slats
    za, zb = (z_wall, z_wall + 0.07) if out_sign > 0 else (z_wall - 0.07, z_wall)
    b.span_box(x - w / 2, x + w / 2, y_bot, y_bot + 0.62, za, zb, 'stoneDark')
    sa, sb = (z_wall + 0.03, z_wall + 0.12) if out_sign > 0 else (z_wall - 0.12, z_wall - 0.03)
    for k in range(4):
        yy = y_bot + 0.06 + k * 0.155
        b.span_box(x - w / 2 - 0.04, x + w / 2 + 0.04, yy, yy + 0.065, sa, sb, 'brickTrimMat')


def add_louver_window(b, x, yc, w, z_wall, out_sign=1.0):
    add_window(b, x, yc, z_wall, w, 1.95, 'windowBlueMat', out_sign, mullions=1, sill=True, lintel=True)
    add_louver_band(b, x, yc - 1.98, w + 0.15, z_wall, out_sign)


def add_arch_wedges(b, cx, ys, r_in, r_out, th0, th1, z0, z1, mat, n_seg=24):
    for i in range(n_seg):
        t0 = th0 + (th1 - th0) * i / n_seg
        t1 = th0 + (th1 - th0) * (i + 1) / n_seg
        poly = [
            (cx + r_in * math.cos(t0), ys + r_in * math.sin(t0)),
            (cx + r_out * math.cos(t0), ys + r_out * math.sin(t0)),
            (cx + r_out * math.cos(t1), ys + r_out * math.sin(t1)),
            (cx + r_in * math.cos(t1), ys + r_in * math.sin(t1)),
        ]
        b.prism_z(poly, z0, z1, mat)


def add_arch_spandrel(b, x0, x1, xc, ys, r_in, y_top, z0, z1, mat, n_slices=16):
    for i in range(n_slices):
        xa = x0 + (x1 - x0) * i / n_slices
        xb = x0 + (x1 - x0) * (i + 1) / n_slices
        ya = ys + math.sqrt(max(0.0, r_in * r_in - (xa - xc) * (xa - xc)))
        yb = ys + math.sqrt(max(0.0, r_in * r_in - (xb - xc) * (xb - xc)))
        ya = min(y_top, max(ys, ya))
        yb = min(y_top, max(ys, yb))
        if y_top - max(ya, yb) < 0.01 and abs(ya - yb) < 0.01:
            # degenerate near crown line where arc meets y_top: still emit thin safe sliver
            pass
        ylo_a, ylo_b = min(ya, y_top - 0.005), min(yb, y_top - 0.005)
        poly = [(xa, ylo_a), (xb, ylo_b), (xb, y_top), (xa, y_top)]
        b.prism_z(poly, z0, z1, mat)


# =============================================================================
# MODEL 1: 南区东门 (imu-south-gate.glb)
# Local frame: chord midpoint origin on ground; local +z outward toward Xilin South Rd,
# local -z into campus; x from left (-36, emblem end) to right (+36, inscription end).
# World placement in JS: position (438, 0, 47.5), rotation.y = Math.PI/2
#   => world X = 438 + z_local, world Z = 47.5 - x_local.
# =============================================================================

GATE_POS_X = 438.0
GATE_POS_Z = 47.5
GATE_HALF_T = 1.4  # wall half thickness (total 2.8m)


def gate_zc(x):
    return -6.2 * (1.0 - (x / 36.0) ** 2)


def gate_dzdx(x):
    return 12.4 * x / (36.0 * 36.0)


def build_south_gate():
    b = Builder()
    H_TOP = 11.5
    OPEN_H = 7.4

    def arc_box_x(x0, x1, y0, y1, half_depth, mat, offset_n=0.0, z_shift=0.0):
        # segments along arc interval [x0, x1], aligned with arc tangent
        length = x1 - x0
        nseg = max(1, int(math.ceil(length / 1.5)))
        for k in range(nseg):
            xa = x0 + length * k / nseg
            xb = x0 + length * (k + 1) / nseg
            xm = 0.5 * (xa + xb)
            dz = gate_dzdx(xm)
            # tangent (1, dz) in (x,z); outward normal pointing toward +z is (-dz, 1)/L? check at x=-28: dz=-0.268 -> (0.268, 0.963) z positive!
            tx, tz = 1.0, dz
            tl = math.hypot(tx, tz)
            tx, tz = tx / tl, tz / tl
            nx, nz = -tz, tx  # points roughly +z (since tz>0 for x<0... check: at x=-28 dz=-0.268, tz=-0.26 -> nx = -(-0.26)=+0.26, nz=0.966 -> z positive! yes)
            # perpendicular thickness from wall centerline + offset_n
            seg_len = length / nseg
            chord = seg_len / max(0.6, tx) * (2 * tl * math.cos(math.atan(dz)))  # approximate arc chord length
            seg_w = seg_len * math.hypot(1.0, dz) * 1.035 + 0.02
            ry = -math.atan2(dz, 1.0)
            cx = xm + nx * offset_n
            cz = gate_zc(xm) + nz * offset_n + z_shift
            b.box(seg_w, y1 - y0, half_depth * 2.0, cx, (y0 + y1) * 0.5, cz, mat, ry)

    # Solid wall sections: emblem wall [-36,-20.2], pier1 [-8.8,-5.7], pier2 [5.7,8.8], sign wall [20.2,36]
    solid_intervals = [(-36.0, -20.2), (-8.8, -5.7), (5.7, 8.8), (20.2, 36.0)]
    open_intervals = [(-20.2, -8.8), (-5.7, 5.7), (8.8, 20.2)]

    for (xa, xb) in solid_intervals:
        arc_box_x(xa, xb, 0.0, H_TOP, GATE_HALF_T, 'GateStone')
    # Continuous architrave above all 3 openings (lintel y=7.4..11.5) — matches photo continuous band
    for (xa, xb) in open_intervals:
        arc_box_x(xa, xb, OPEN_H, H_TOP, GATE_HALF_T, 'GateStone')

    # Continuous stone coping & plinth along whole 72m wall
    for x in range(-36, 36, 1):
        pass
    arc_box_x(-36.1, 36.1, H_TOP - 0.22, H_TOP + 0.25, GATE_HALF_T + 0.20, 'stoneCurb')
    arc_box_x(-36.1, 36.1, 0.0, 0.36, GATE_HALF_T + 0.07, 'stoneCurb')
    # Frieze cornice band just below top coping & lintel molding band above openings (both faces)
    arc_box_x(-36.05, 36.05, H_TOP - 0.85, H_TOP - 0.42, GATE_HALF_T + 0.08, 'stoneBeige')
    for (xa, xb) in open_intervals:
        arc_box_x(xa - 0.35, xb + 0.35, OPEN_H, OPEN_H + 0.38, GATE_HALF_T + 0.09, 'stoneCream')
        # Soffit coffer ribs inside opening underside (keeps clear height >= 7.15m)
        for f in (0.2, 0.4, 0.6, 0.8):
            xx = xa + (xb - xa) * f
            zc = gate_zc(xx)
            b.box(0.22, 0.14, GATE_HALF_T * 2 - 0.15, xx, OPEN_H - 0.06, zc, 'stoneCream', -math.atan2(gate_dzdx(xx), 1.0))

    # Pier decorative vertical dark grooves on both faces of piers & solid wall borders
    for px in [-8.8, -5.7, 5.7, 8.8]:
        # jamb molding framing each door opening edge
        arc_box_x(px - 0.16, px + 0.16, 0.36, OPEN_H, GATE_HALF_T + 0.06, 'stoneBeige')
    # Real gate wall faces are clean stone tile courses without protruding dark vertical bars.

    # (Clean vertical medallion discs & gold rings are added in main() via add_axis_disc & ring_3d.)

    # End cultural screen walls (x from +/-36 out to +/-58 along end tangent): brick/red frame + relief panels + square piers
    for sgn in (-1, 1):
        x_end = sgn * 36.0
        z_end = gate_zc(x_end)
        slope = gate_dzdx(x_end)
        tx, tz = sgn, slope * sgn
        tl = math.hypot(tx, tz)
        tx, tz = tx / tl, tz / tl
        nx, nz = -tz * sgn, tx * sgn
        if nz < 0: nx, nz = -nx, -nz  # nz >= 0 outward
        ry = -math.atan2(tz, tx)
        # 4 bays of length 5.5m from t=1.5 to 23.5m along tangent
        for bay in range(4):
            t0 = 1.2 + bay * 5.6
            t1 = t0 + 4.6
            tm = 0.5 * (t0 + t1)
            cx = x_end + tx * tm
            cz = z_end + tz * tm
            # low relief panel y=0.9..4.2 + brick frame top & bottom + cap
            b.box(t1 - t0, 3.2, 0.95, cx, 2.5, cz, 'stoneCream', ry)
            b.box(t1 - t0 + 0.2, 0.55, 1.25, cx, 4.35, cz, 'brickTrimMat', ry)
            b.box(t1 - t0 + 0.2, 0.55, 1.25, cx, 0.65, cz, 'brickTrimMat', ry)
            b.box(t1 - t0 + 0.5, 0.32, 1.45, cx, 4.76, cz, 'stoneCurb', ry)
            # pier at end of each bay
            px, pz = x_end + tx * (t1 + 0.4), z_end + tz * (t1 + 0.4)
            b.box(1.0, 5.4, 1.45, px, 2.7, pz, 'stoneCurb', ry)
            b.box(1.2, 0.28, 1.65, px, 5.52, pz, 'stoneBeige', ry)
        # start pier near gate end
        b.box(1.1, 5.5, 1.5, x_end + tx * 0.55, 2.75, z_end + tz * 0.55, 'stoneCurb', ry)

    # Pink sloped flower planter walls + yellow flower band + green hedge (outside gate, flanking sides so 3 doorways stay clear)
    for sgn in (-1, 1):
        # x_local ranges in front of solid end walls & just outside corners
        for (x0, x1, off) in [(21.8, 34.2, 4.6), (-34.2, -21.8, 4.6)]:
            xm = 0.5 * (x0 + x1)
            zz = gate_zc(xm) + off
            ry = -math.atan2(gate_dzdx(xm), 1.0)
            b.box(x1 - x0, 0.55, 2.2, xm, 0.275, zz, 'planterPink', ry)
            b.box(x1 - x0 - 0.3, 0.22, 1.8, xm, 0.60, zz, 'yellowFlower', ry)
            # green shrub mounds inside border at back
            for k in range(4):
                sx = x0 + (x1 - x0) * (k + 0.5) / 4.0
                sz = gate_zc(sx) + off + 0.45
                b.cyl(sx, sz, 0.45, 1.05, 0.85, 0.45, 'hedgeMat', 8)
        # Red terracotta flower pots with rim + small evergreen shrub (6 in front of end walls, not blocking doorways)
        for lx in [-32.5, -27.0, -21.5, 21.5, 27.0, 32.5]:
            dz = gate_dzdx(lx)
            nx, nz = -dz, 1.0
            nl = math.hypot(nx, nz)
            nx, nz = nx / nl, nz / nl
            px = lx + nx * (GATE_HALF_T + 5.8)
            pz = gate_zc(lx) + nz * (GATE_HALF_T + 5.8)
            b.box(1.05, 0.9, 1.05, px, 0.45, pz, 'planterRed')
            b.box(1.18, 0.14, 1.18, px, 0.92, pz, 'planterRed')
            b.box(0.92, 0.06, 0.92, px, 1.01, pz, 'turfMat')
            b.cyl(px, pz, 1.02, 2.6, 0.42, 0.24, 'trunkLike', 8) if False else None
            b.cyl(px, pz, 1.02, 2.45, 0.95, 0.45, 'hedgeMat', 8)
            b.cyl(px, pz, 2.35, 2.95, 0.55, 0.15, 'hedgeMat', 8)

    # Ground granite base pad inside GLB footprint (subtle 4cm slab so GLB standalone looks grounded; JS also paves forecourt)
    # Keep out of bake issues by using stoneCurb slab only under walls? Skip full pad to avoid z-fighting with JS plaza.

    # Emblem wall medallion center data returned for main() (ex, ey, enx, enz)
    ex, ey = -28.1, 4.9
    edz = gate_dzdx(ex)
    enx, enz = -edz, 1.0
    enl = math.hypot(enx, enz)
    enx, enz = enx / enl, enz / enl
    return b, enx, enz, (ex, ey)


def add_axis_disc(b, center, axis, radius, thick, mat, seg=40):
    # cylinder whose axis is horizontal vector `axis` (nx, 0, nz) — built from loft of two parallel rings
    ax = Vector((axis[0], 0.0, axis[2])).normalized()
    up = Vector((0.0, 1.0, 0.0))
    u = up.cross(ax).normalized()  # horizontal in plane
    c0 = Vector((center[0], center[1], center[2])) - ax * (thick * 0.5)
    c1 = Vector((center[0], center[1], center[2])) + ax * (thick * 0.5)
    r0, r1 = [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        off = up * (math.sin(a) * radius) + u * (math.cos(a) * radius)
        p0 = c0 + off
        p1 = c1 + off
        r0.append((p0.x, p0.y, p0.z))
        r1.append((p1.x, p1.y, p1.z))
    allp = r0 + r1
    pc = center
    b.face(mat, r0, pc)
    b.face(mat, r1, pc)
    for i in range(seg):
        j = (i + 1) % seg
        b.face(mat, [r0[i], r0[j], r1[j], r1[i]], pc)


def patch_south_gate_discs():
    # Rebuild south gate cleanly with real axis discs (monkey-integrated wrapper below)
    pass


# =============================================================================
# MODEL 2: 北卓越楼 (imu-north-zhuoyue.glb)
# z_local = 0 main brick facade; front faces +z; placed in JS at (0, 0, -99), rotation.y = 0.
# =============================================================================

def build_nzy_dome(b, cx, cz, y_drum0, y_shell0, R, H, drum_r, n_ribs=22):
    # stone drum (octagon/cylinder)
    b.cyl(cx, cz, y_drum0, y_shell0, drum_r * 1.04, drum_r, 'stoneBeige', 16)
    b.cyl(cx, cz, y_shell0 - 0.16, y_shell0 + 0.02, drum_r * 1.03, drum_r * 1.03, 'stoneCream', 24)
    # warm LED base ring under shell
    b.ring_3d((cx, y_shell0 + 0.03, cz), (0, 1, 0), drum_r * 0.96, 0.07, 'ledStripMat', 36)
    # copper-red inner shell
    b.ellipsoid_cap(cx, y_shell0, cz, R * 0.985, H * 0.99, 'domeCoreMat', 32, 8)
    # prominent light champagne ribs along meridians (6 arc segments each)
    for i in range(n_ribs):
        a = 2 * math.pi * i / n_ribs
        ca, sa = math.cos(a), math.sin(a)
        pts = []
        for k in range(7):
            phi = 1.47 * k / 6.0
            rr = (R + 0.06) * math.cos(phi)
            yy = y_shell0 + (H + 0.04) * math.sin(phi)
            pts.append((cx + rr * ca, yy, cz + rr * sa))
        for k in range(len(pts) - 1):
            b.beam(pts[k], pts[k + 1], 0.17, 0.17, 'northRibGoldMat')
    # horizontal latitude lattice rings (7 rings like the reference close-up)
    for k in range(1, 8):
        phi = 1.46 * k / 7.6
        rr = (R + 0.05) * math.cos(phi)
        yy = y_shell0 + (H + 0.04) * math.sin(phi)
        b.ring_3d((cx, yy, cz), (0, 1, 0), rr, 0.065, 'northRibGoldMat', 40)
    y_top = y_shell0 + H
    # short stem + notched square finial hat + thin spire + red beacon
    b.cyl(cx, cz, y_top - 0.15, y_top + 0.85, 0.46, 0.38, 'stoneBeige', 12)
    hy0, hy1 = y_top + 0.85, y_top + 1.45
    b.span_box(cx - 0.44, cx + 0.44, hy0, hy1, cz - 0.44, cz + 0.44, 'brickTrimMat')
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.span_box(cx + sx * 0.30 - 0.10, cx + sx * 0.30 + 0.10, hy1, hy1 + 0.20, cz + sz * 0.30 - 0.10, cz + sz * 0.30 + 0.10, 'brickTrimMat')
    b.cyl(cx, cz, hy1 + 0.08, hy1 + 2.35, 0.065, 0.028, 'finialMat', 10)
    b.cyl(cx, cz, hy1 + 2.32, hy1 + 2.52, 0.09, 0.09, 'beaconMat', 10)


def build_north_zhuoyue():
    b = Builder()
    BACK_Z = -25.0

    # ---- Main inner wings |x| in [4.16, 31.9], front z=0, top 47.25m ----
    for sgn in (-1, 1):
        xa, xb = (4.16, 31.9) if sgn > 0 else (-31.9, -4.16)
        b.span_box(xa, xb, 0.0, 47.25, BACK_Z, 0.0, 'nzyBrickMat')
        # parapet cap
        b.span_box(xa - 0.08, xb + 0.08, 47.2, 47.62, BACK_Z - 0.08, 0.18, 'stoneCurb')
        # roof slab behind parapet
        b.span_box(xa, xb, 47.1, 47.25, BACK_Z + 0.3, -0.5, 'roofMat')

    # 9-floor window rows on inner wings (front z=0)
    YC = [12.7 + 3.9 * k for k in range(9)]  # 12.7..43.9
    for k, yc in enumerate(YC):
        for sgn in (-1, 1):
            add_louver_window(b, sgn * 5.8, yc, 1.05, 0.0, 1.0)
            for wx in (8.8, 12.9, 16.9, 21.0, 25.0):
                add_louver_window(b, sgn * wx, yc, 2.35, 0.0, 1.0)
            add_louver_window(b, sgn * 28.4, yc, 1.15, 0.0, 1.0)

    # VR scene 11543370: subtle horizontal brick string courses between upper window rows.
    # Kept at 12 cm high and 8 cm proud of the facade so windows/louvers remain the primary detail.
    for sgn in (-1, 1):
        xa, xb = (4.16, 31.9) if sgn > 0 else (-31.9, -4.16)
        for k in range(9):
            yy = 11.03 + 3.9 * k
            b.span_box(xa, xb, yy, yy + 0.12, 0.015, 0.095, 'brickTrimMat')

    # Back wall of whole building (z=-25) with rows of windows & side gable windows so back is detailed
    b.span_box(-55.5, 55.5, 0.0, 47.2, BACK_Z - 0.3, BACK_Z + 0.3, 'nzyBrickMat')
    for yc in YC:
        for xi in range(-12, 13):
            if abs(xi) <= 1:
                continue
            add_window(b, xi * 4.15, yc, BACK_Z - 0.3, 2.1, 1.95, 'windowBlueMat', -1.0, mullions=1)

    # ---- Cream-flanked towers |x| in [31.9, 41.35], front z=+1.3, parapet 49.9m ----
    for sgn in (-1, 1):
        xa, xb = (31.9, 41.35) if sgn > 0 else (-41.35, -31.9)
        b.span_box(xa, xb, 0.0, 49.9, BACK_Z, 1.3, 'nzyBrickMat')
        # cream stone top cornice & roof cap
        ca, cb = (31.75, 41.5) if sgn > 0 else (-41.5, -31.75)
        b.span_box(ca, cb, 49.85, 50.32, -20.0, 1.62, 'stoneCream')
        b.span_box(xa, xb, 49.85, 50.0, -19.5, 1.0, 'roofMat')
        # stepped cream merlon blocks at front corners up to 51.0m
        for (m0, m1) in [(31.9, 32.85), (40.4, 41.35)]:
            p0, p1 = (m0, m1) if sgn > 0 else (-m1, -m0)
            b.span_box(p0, p1, 50.2, 50.95, -0.6, 1.65, 'stoneCream')
        # 4 main cream vertical pilasters framing tower brick face: outer pair on outer edges & inner pair framing brick window bay
        for (p0, p1) in [(31.9, 33.25), (39.95, 41.35), (33.65, 34.15), (38.75, 39.25)]:
            pa, pb = (p0, p1) if sgn > 0 else (-p1, -p0)
            b.span_box(pa, pb, 12.7, 49.85, 0.2, 1.56, 'stoneCream')
        # continuous dark vertical blue glass pinstripes just inside outer piers
        for gsx in (32.55, 40.65):
            gx = sgn * gsx
            b.span_box(gx - 0.20, gx + 0.20, 13.1, 48.7, 1.28, 1.38, 'windowBlueMat')
            # small stone floor ticks across glass stripe every 3.9m
            for k in range(9):
                yt = 12.9 + 3.9 * k
                b.span_box(gx - 0.20, gx + 0.20, yt - 0.05, yt + 0.05, 1.30, 1.41, 'stoneBeige')
        # tower brick window bay: 2 columns of windows inside cream frame (axis 36.55) + louvers below
        for wx in (35.65, 37.45):
            for yc in YC:
                # slightly narrower columns so two fit between 34.15 and 38.75: centers 35.45 & 37.65? use clean centers:
                pass
        for wx in (35.42, 37.68):
            for yc in YC:
                add_louver_window(b, sgn * wx, yc, 1.85, 1.3, 1.0)

        # Side ribbed domes at x = +/-36.1, z = -7.5
        build_nzy_dome(b, sgn * 36.1, -7.5, 50.0, 50.65, 4.2, 1.95, 4.45, 22)
        # Two small white stone finials flanking drum front corners (photo small square spirelets on drum corners)
        for fx_off in (-3.6, 3.6):
            fx = sgn * (36.1 + fx_off)
            b.span_box(fx - 0.35, fx + 0.35, 50.0, 51.35, -7.5 - 0.35, -7.5 + 0.35, 'stoneCream')
            b.box(0.7, 0.35, 0.7, fx, 51.52, -7.5, 'stoneCream', 0.0)
            b.cyl(fx, -7.5, 51.68, 52.75, 0.42, 0.06, 'stoneCream', 4)

    # ---- Outer end wings |x| in [41.35, 55.5] ----
    for sgn in (-1, 1):
        # inner outer-wing segment |x| 41.35..48.5, parapet 49.3m
        a0, b0 = (41.35, 48.5) if sgn > 0 else (-48.5, -41.35)
        b.span_box(a0, b0, 0.0, 49.3, BACK_Z, 0.0, 'nzyBrickMat')
        b.span_box(a0 - 0.08, b0 + 0.08, 49.25, 49.62, BACK_Z, 0.18, 'stoneCurb')
        for wx in (43.2, 46.6):
            for yc in YC:
                add_louver_window(b, sgn * wx, yc, 1.6, 0.0, 1.0)
        # outer end box |x| 48.5..55.5 projecting to z=+0.6, top 49.3 with stepped merlons to 50.8
        c0, d0 = (48.5, 55.5) if sgn > 0 else (-55.5, -48.5)
        b.span_box(c0, d0, 0.0, 49.3, BACK_Z, 0.6, 'nzyBrickMat')
        b.span_box(min(c0, d0) - 0.08, max(c0, d0) + 0.08, 49.25, 49.62, BACK_Z, 0.8, 'stoneCurb')
        for wm in (48.7, 52.0, 54.6):
            xw = sgn * wm
            b.span_box(xw - 0.55, xw + 0.55, 49.6, 50.85, -1.2, 0.75, 'nzyBrickMat')
        for wx in (49.4, 51.8, 54.0):
            for yc in YC:
                add_louver_window(b, sgn * wx, yc, 1.05, 0.6, 1.0)
        # side gable windows on x = +/-55.5 facing outwards
        for yc in YC:
            for zg in (-4.5, -10.0, -15.5, -21.0):
                xw = sgn * 55.5
                # side-facing window boxes along x normal
                xa, xb = (xw, xw + sgn * 0.14)
                b.span_box(xa, xb, yc - 1.0, yc + 1.0, zg - 1.1, zg + 1.1, 'windowBlueMat')
                # VR refinement: stone sill/lintel and a narrow centre mullion on the return elevation.
                xs0, xs1 = (xw, xw + sgn * 0.26)
                b.span_box(xs0, xs1, yc - 1.22, yc - 1.04, zg - 1.28, zg + 1.28, 'stoneBeige')
                b.span_box(xs0, xs1, yc + 1.04, yc + 1.22, zg - 1.28, zg + 1.28, 'stoneBeige')
                b.span_box(xs0, xs1, yc - 1.0, yc + 1.0, zg - 0.055, zg + 0.055, 'stoneDark')

    # ---- Central 3-band glass bay + 4 cream stone pilasters (front face z_local = +2.4) ----
    # Solid backing core for central bay from z=-25 to z=+2.25, Y=5.2..41.2 (so never see behind glass)
    # Central bay backing core recessed to z_local=0.45 so arch lobby glass (z 0.52..0.66) sits cleanly IN FRONT of brick
    b.span_box(-4.16, 4.16, 5.2, 41.2, BACK_Z, 0.45, 'nzyBrickMat')
    # Solid stone bridge between cornice top (20.5) and bottom of curtain glass (20.9) so zero void behind facade reveal
    b.span_box(-4.2, 4.2, 20.45, 20.95, 0.45, 2.34, 'stoneCream')
    # 4 cream pilasters at x = -3.80, -1.05, +1.05, +3.80 from Y=17.6 to 41.2
    for px in (-3.80, -1.05, 1.05, 3.80):
        b.span_box(px - 0.38, px + 0.38, 17.4, 41.2, 1.8, 2.45, 'stoneCream')
    # Outer cream side pilasters of central bay (wider frame piers x=+-3.9)
    # 3 blue curtain glass strips between pilasters: centers -2.425, 0, +2.425
    for gx, gw in [(-2.425, 2.02), (0.0, 1.36), (2.425, 2.02)]:
        b.span_box(gx - gw / 2, gx + gw / 2, 20.9, 39.0, 2.18, 2.34, 'curtainMat')
        # horizontal curtain transoms aligned with real spandrel lines + fine floor rails
        for ty in (24.8, 28.3, 31.8, 35.3):
            b.span_box(gx - gw / 2, gx + gw / 2, ty - 0.10, ty + 0.10, 2.33, 2.40, 'stoneBeige')
        # fine vertical glass joint
        b.span_box(gx - 0.03, gx + 0.03, 20.9, 39.0, 2.33, 2.39, 'stoneDark')
    # Recessed dark side cheeks between central bay outer pilasters and inner wing windows (x between 4.16 and 4.7 hidden by pier)
    # Cream frieze band above glass (Y=39.0..41.2)
    b.span_box(-4.2, 4.2, 39.0, 41.2, 0.3, 2.52, 'stoneCream')
    # Top narrow cornice lip (keeps below emblem sightline)
    b.span_box(-4.28, 4.28, 41.15, 41.36, 0.3, 2.68, 'stoneCream')
    # 3 white small square ornaments on frieze face below emblem (Y 39.85..40.45, well clear of emblem bottom 41.74)
    for ax in (-2.425, 0.0, 2.425):
        b.span_box(ax - 0.28, ax + 0.28, 39.85, 40.45, 2.50, 2.74, 'whiteCanopyMat')

    # ---- Central brick crown & square-grid emblem niche (front z_local = +0.5) ----
    b.span_box(-8.25, 8.25, 0.0, 50.6, BACK_Z, 0.5, 'nzyBrickMat')
    # subtle brick crown coping
    b.span_box(-8.32, 8.32, 50.5, 50.78, BACK_Z, 0.68, 'brickTrimMat')

    # Niche lattice backing frame on crown face z=0.5: outer stone frame rectangle x in [-5.5,5.5], Y in [40.4,49.3]
    # Thin cream outer border strips
    for sx in (-1, 1):
        x0 = 5.3 if sx > 0 else -5.5
        x1 = 5.5 if sx > 0 else -5.3
        b.span_box(x0, x1, 40.4, 49.3, 0.48, 0.62, 'stoneBeige')
    b.span_box(-5.5, 5.5, 49.1, 49.32, 0.48, 0.62, 'stoneBeige')
    b.span_box(-5.5, 5.5, 40.4, 40.6, 0.48, 0.62, 'stoneBeige')
    # Fine vertical lattice mullions framing grid columns
    for lx in (-5.05, -3.62, -2.75, 2.75, 3.62, 5.05):
        b.span_box(lx - 0.07, lx + 0.07, 40.55, 49.15, 0.5, 0.60, 'brickTrimMat')
    # 6 small blue-grey square windows: 3 per side at x = +/-4.38, Y = 43.45, 45.1, 46.75 (user close-up!)
    for sx in (-1, 1):
        for wy in (43.45, 45.1, 46.75):
            wx = sx * 4.38
            b.span_box(wx - 0.34, wx + 0.34, wy - 0.34, wy + 0.34, 0.5, 0.58, 'stoneDark')
            b.span_box(wx - 0.26, wx + 0.26, wy - 0.26, wy + 0.26, 0.56, 0.64, 'windowBlueMat')
            # small stone window sill
            b.span_box(wx - 0.36, wx + 0.36, wy - 0.40, wy - 0.32, 0.5, 0.68, 'stoneBeige')
    # Horizontal fine grid bars between small windows
    for hy in (42.40, 44.27, 45.93, 48.05):
        for sgn in (-1, 1):
            xa, xb = (2.8, 5.35) if sgn > 0 else (-5.35, -2.8)
            b.span_box(xa, xb, hy - 0.06, hy + 0.06, 0.5, 0.60, 'brickTrimMat')
    # Small square relief dentils row across lower brick crown (Y≈42.0 outer wings and Y≈48.7 above niche? close-up dentil band at parapet base y≈47.4? place subtle row at Y=49.95 outside center)
    for k in range(-14, 15):
        if abs(k) <= 5:
            continue
        dx = k * 0.48
        b.span_box(dx - 0.12, dx + 0.12, 49.75, 50.02, 0.5, 0.62, 'brickTrimMat')

    # 3 white small square ornaments above emblem on brick crown top + 3 vertical stone strips leading to niche (all aligned at x=-2.425,0,+2.425)
    for ox in (-2.425, 0.0, 2.425):
        b.span_box(ox - 0.25, ox + 0.25, 50.08, 50.52, 0.5, 0.72, 'whiteCanopyMat')
        b.span_box(ox - 0.12, ox + 0.12, 49.32, 50.08, 0.5, 0.63, 'stoneCream')
    # paired vertical light stone strips on brick crown flanks (close-up domes_zoom detail)
    for sx in (-1, 1):
        for ax in (6.2, 7.15):
            b.span_box(sx * ax - 0.11, sx * ax + 0.11, 47.6, 50.45, 0.5, 0.62, 'stoneBeige')

    # Emblem backing disc & gold torus ring at (0, 45.1) on z_local=0.5 face (JS places CircleGeometry at z=0.64)
    add_axis_disc(b, (0.0, 45.1, 0.555), (0.0, 0.0, 1.0), 3.30, 0.11, 'stoneDark', 48)
    b.ring_3d((0.0, 45.1, 0.63), (0, 0, 1), 3.36, 0.10, 'goldRingMat', 48)

    # ---- Central top dome on brick crown ----
    build_nzy_dome(b, 0.0, -8.0, 50.6, 51.2, 5.0, 2.25, 5.2, 24)

    # ---- Podium terrace & 36-step grand staircase ----
    # Podium main body x in [-21.5,21.5], z in [-0.5,4.4], height 5.2m with stone cladding
    b.span_box(-21.5, 21.5, 0.0, 5.2, -0.5, 4.4, 'stoneBeige')
    b.span_box(-21.7, 21.7, 5.05, 5.24, -0.5, 4.55, 'stoneCream')  # terrace paving lip

    # 36 risers from (z=4.5, Y=5.2) to (z=18.0, Y=0): tread = (13.5 - 1.2)/36, 1.2m landing after k=17
    N_ST = 36
    tread = (13.5 - 1.2) / N_ST
    z_cur = 4.5
    for k in range(N_ST):
        if k == 18:
            y_land = 5.2 - 18.0 * (5.2 / N_ST)
            b.span_box(-9.8, 9.8, 0.0, y_land, z_cur, z_cur + 1.2, 'stoneCream')
            z_cur += 1.2
        y_top = 5.2 - k * (5.2 / N_ST)
        b.span_box(-9.8, 9.8, 0.0, max(0.02, y_top), z_cur, z_cur + tread + 0.01, 'stoneCream')
        # darker anti-slip nosing line on each step (fine shadow line for tread readability at night)
        b.span_box(-9.75, 9.75, max(0.01, y_top - 0.03), y_top, z_cur + tread - 0.04, z_cur + tread + 0.015, 'stoneCurb')
        z_cur += tread

    # Sloped side cheek walls flanking stairs (x centered +/-10.35, thickness 1.0m, top 0.9m above tread slope)
    for sgn in (-1, 1):
        xa, xb = (9.85, 10.85) if sgn > 0 else (-10.85, -9.85)
        # ramp body built from convex slices along z (bottom ground y=0, top linear from 6.15 at z=4.4 to 1.05 at z=17.9)
        n_sl = 24
        for i in range(n_sl):
            za = 4.4 + (17.9 - 4.4) * i / n_sl
            zb = 4.4 + (17.9 - 4.4) * (i + 1) / n_sl
            ya = 6.15 + (1.05 - 6.15) * (za - 4.4) / (17.9 - 4.4)
            yb = 6.15 + (1.05 - 6.15) * (zb - 4.4) / (17.9 - 4.4)
            # convex YZ quad extruded along X: build 8-vertex hexa via beam? use explicit face loft of 4-pt polygons along X
            # Use b.loft with X rings? Simpler: build frustum with bottom quad at y=0 and top quad sloping -> 4 side quads non-planar? side quads planar!
            # Construct bottom rectangle & top rectangle at same (x,z) bounds with y heights (top quad is planar sloped plane!)
            # Note z-mid slice has horizontal top of tiny slope -> approximate per slice horizontal tread cap (like real stepped cheek cap) -> crisp & convex!
            ym = 0.5 * (ya + yb)
            b.span_box(xa, xb, 0.0, max(0.3, ya), za, zb + 0.01, 'stoneCream')
        # Sloped metal handrail on top of cheek wall (2 rails) + end square post
        b.beam((sgn * 10.35, 7.05, 4.5), (sgn * 10.35, 1.95, 17.85), 0.12, 0.12, 'steelMat')
        b.span_box(min(sgn * 9.9, sgn * 10.8), max(sgn * 9.9, sgn * 10.8), 0.0, 2.2, 17.5, 18.3, 'stoneCurb')
    # Center double handrails on stairs
    for hx in (-3.2, 3.2):
        b.beam((hx, 6.05, 4.6), (hx, 0.95, 17.85), 0.09, 0.09, 'steelMat')
        for zz in (5.2, 8.5, 11.8, 15.0, 17.5):
            y_step = 5.2 - ((zz - 4.5) / 13.5) * 5.2
            b.beam((hx, max(0, y_step), zz), (hx, max(0.8, y_step) + 0.85, zz), 0.07, 0.07, 'steelMat')

    # ---- Entrance arch canopy (front face of arch ring at z_local=+4.8) ----
    # Shallow segmental arch: half-chord 6.2m, outer crown Y=18.19, outer R=9.50, center yc=8.69; inner R=8.62 (soffit crown 17.31)
    xc_a, yc_a = 0.0, 8.69
    R_out, R_in = 9.50, 8.62
    # spring angles where inner arch meets podium/portal pier line at Y_spring = 14.73? Compute angle for outer y=15.35, inner y=14.73:
    # Build full arch ring sector between angles where inner arch meets Y=14.73 (sin = (14.73-8.69)/8.62 = 0.7007 -> theta0 = asin(0.7007) = 0.7766 rad -> outer start same angles)
    th0 = math.asin((14.73 - yc_a) / R_in)
    th1 = math.pi - th0
    # Left & right arch spring piers (stone, from terrace 5.2 up to arch spring line, x outside inner span)
    # inner span at Y=14.73: x = R_in*cos(pi - th0) -> +/- (R_in * cos(th0)) = +/-6.04m
    spring_x = R_in * math.cos(th0)
    for sgn in (-1, 1):
        xa, xb = (spring_x, spring_x + 2.9) if sgn > 0 else (-spring_x - 2.9, -spring_x)
        b.span_box(xa, xb, 5.2, 16.4, 0.0, 4.8, 'stoneCream')
    add_arch_wedges(b, xc_a, yc_a, R_in, R_out, th0, th1, 0.0, 4.85, 'stoneCream', 30)
    # Arch soffit warm LED strip along inner curve (2 arcs)
    for off_a in (0.3, 0.5, 0.7):
        pass
    # Full arch-opening recessed glass lobby doors (fills entire inner arch soffit so no red brick shows inside arch!)
    # Glass sits at z_local [0.52, 0.66] (2cm proud of brick crown face 0.5), 4.1m deep inside stone arch vault.
    gx0, gx1 = -spring_x - 0.08, spring_x + 0.08
    n_gs = 32
    def inner_soffit_y(xv):
        # Embed 12cm INTO stone arch ring (thickness 0.88m) so there is zero daylight slot between glass and soffit
        return yc_a + math.sqrt(max(0.0, R_in * R_in - xv * xv)) + 0.12
    for i in range(n_gs):
        xa = gx0 + (gx1 - gx0) * i / n_gs
        xb = gx0 + (gx1 - gx0) * (i + 1) / n_gs
        ya, yb = inner_soffit_y(xa), inner_soffit_y(xb)
        b.prism_z([(xa, 5.24), (xb, 5.24), (xb, yb), (xa, ya)], 0.52, 0.66, 'lobbyGlassMat')
    # Dark interior shadow backdrop behind glass (front face 0.48, 4cm behind glass back 0.52 -> zero red bleed, zero void)
    b.span_box(-6.3, 6.3, 5.2, 18.6, -0.4, 0.48, 'stoneDark')
    # Steel vertical mullions & horizontal transoms on inner face of glass (z_local [0.65, 0.75])
    for mx in (-spring_x + 0.06, -4.0, -2.0, 0.0, 2.0, 4.0, spring_x - 0.06):
        ytop_m = inner_soffit_y(mx) - 0.02
        b.span_box(mx - 0.065, mx + 0.065, 5.24, ytop_m, 0.65, 0.75, 'stoneDark')
    for ty in (8.2, 10.9, 13.5, 15.4):
        hw_t = math.sqrt(max(0.0, R_in * R_in - (ty - yc_a) ** 2)) - 0.08 if ty > yc_a else spring_x - 0.08
        if hw_t > 0.2:
            b.span_box(-hw_t, hw_t, ty - 0.06, ty + 0.06, 0.65, 0.75, 'stoneDark')
    # Small gold dedication plaque above door lintel (photo gold inscription above entrance glass)
    b.span_box(-2.3, 2.3, 14.0, 14.58, 0.64, 0.80, 'goldRingMat')
    # Fill arch spandrels ABOVE outer arch curve (R_out) up to Y=18.6 on plane z in [0, 4.79] (1cm behind pier face 4.80 and 6cm behind arch ring 4.85 -> zero z-fighting, arch ring stands proud!)
    x_lim = spring_x + 2.9
    n_sp_s = 32
    for i in range(n_sp_s):
        xa = -x_lim + 2.0 * x_lim * i / n_sp_s
        xb = -x_lim + 2.0 * x_lim * (i + 1) / n_sp_s
        def y_outer_top(xv):
            v = R_out * R_out - xv * xv
            yo = yc_a + math.sqrt(max(0.0, v)) if v > 0 else 14.73
            return min(18.59, max(14.73, yo))
        ya, yb = y_outer_top(xa), y_outer_top(xb)
        b.prism_z([(xa, ya), (xb, yb), (xb, 18.6), (xa, 18.6)], 0.0, 4.79, 'stoneBeige')
    # Front face crown molding on arch block below glass bay bottom (Y=18.6..20.4, z_local out to +2.5 under glass bay)
    b.span_box(-7.6, 7.6, 18.3, 20.5, 0.0, 2.4, 'stoneCream')
    b.span_box(-8.4, 8.4, 18.25, 18.75, 0.0, 5.05, 'stoneCream')  # prominent arch top lintel band visible in photo at Y=18.19..18.7

    # ---- Open portal frame pergola (露天门架 / 井字梁架天窗格 — NEVER capped by a slab!) ----
    # 3 pairs of inward-leaning legs per side at |x| bottom = 11.9, 15.9, 19.9 -> top = 11.1, 15.1, 19.1, legs stand on ground y=0 (outside stairs)
    col_x_bot = [11.9, 15.9, 19.9]
    col_x_top = [11.1, 15.1, 19.1]
    # Row Z positions: back row near podium, front row near stairs lower end
    leg_z_rows = [6.2, 11.5, 16.8]
    for sgn in (-1, 1):
        for xb_v, xt_v in zip(col_x_bot, col_x_top):
            for zr in leg_z_rows:
                # pedestal block at base
                b.span_box(sgn * xb_v - 0.95, sgn * xb_v + 0.95, 0.0, 0.75, zr - 0.95, zr + 0.95, 'stoneCurb')
                # inward-leaning square leg from y=0.6 up to beam bottom Y=13.6
                b.beam((sgn * xb_v, 0.6, zr), (sgn * xt_v, 13.8, zr), 1.32, 1.32, 'stoneBeige')
        # Long Z-direction top beams along each column line (front-to-back) at Y=13.6..16.15
        for xt_v in col_x_top:
            b.beam((sgn * xt_v, 14.85, 5.4), (sgn * xt_v, 14.85, 17.6), 1.32, 2.50, 'stoneCream')
            # extend back connection beam into facade at z=+2.4 (connect to building wall cleanly)
            b.beam((sgn * xt_v, 14.85, 1.0), (sgn * xt_v, 14.85, 5.6), 1.32, 2.50, 'stoneCream')
        # Cross beams along X across each column group at leg_z_rows (connect inner, mid, outer top legs -> open rectangular skylights)
        for zr in leg_z_rows:
            b.span_box(min(sgn * 10.4, sgn * 19.8), max(sgn * 10.4, sgn * 19.8), 13.6, 16.15, zr - 0.66, zr + 0.66, 'stoneCream')
        # Back cross tie along wall edge at z_local=+2.6 (starts at |x|=7.0 clear of arch inner opening |x|<6.15!)
        b.span_box(min(sgn * 7.0, sgn * 20.0), max(sgn * 7.0, sgn * 20.0), 13.6, 16.15, 2.3, 3.6, 'stoneCream')

    # ---- Wing colonnade |x| to 54.8 (columns, 2-storey recessed window wall, entablature beam) ----
    # Recessed inner wall at z_local=+1.15 in front of main brick wall? Main brick facade has louver windows on z=0 behind colonnade columns!
    # Photo has colonnade columns in front of lower podium wall: place colonnade columns from ground Y=0 to entablature Y=11.2 at z_local=+3.2
    # Entablature main cornice Y=11.2..12.6 running along wings x in [-54.8, -10.6] and [10.6, 54.8] (also over portico back line, connects continuously!)
    for sgn in (-1, 1):
        xa, xb = (10.6, 54.8) if sgn > 0 else (-54.8, -10.6)
        b.span_box(xa, xb, 11.2, 12.6, 1.0, 3.85, 'stoneCream')
        b.span_box(xa - 0.05, xb + 0.05, 12.45, 12.85, 0.8, 4.05, 'stoneBeige')  # top coping lip
        # Lower belt course beam at Y=5.3..5.95
        b.span_box(xa, xb, 5.25, 5.85, 1.0, 3.7, 'stoneCream')
        # 12 square columns at x = +/-(11.6 + 3.82*k) -> up to 53.6 (centered between beam edges)
        for k in range(12):
            cx = sgn * (11.65 + 3.80 * k)
            b.span_box(cx - 0.48, cx + 0.48, 0.0, 11.25, 2.72, 3.68, 'stoneCream')
            # column base plinth & capital
            b.span_box(cx - 0.58, cx + 0.58, 0.0, 0.42, 2.62, 3.78, 'stoneCurb')
            b.span_box(cx - 0.56, cx + 0.56, 10.78, 11.22, 2.64, 3.76, 'stoneBeige')
        # VR scene 11543370: two storeys of recessed glazed bays behind the free-standing colonnade.
        # Glass is behind the column front plane (z=2.72) but ahead of the brick backing wall (z=0).
        for k in range(11):
            cx = sgn * (13.55 + 3.80 * k)
            add_window(b, cx, 2.85, 1.08, 2.35, 2.30, 'windowBlueMat', 1.0,
                       mullions=1, sill=True, lintel=True, frame_mat='stoneBeige')
            add_window(b, cx, 8.35, 1.08, 2.35, 2.40, 'windowBlueMat', 1.0,
                       mullions=1, sill=True, lintel=True, frame_mat='stoneBeige')

    # Warm LED light strips under main portico beams & arch soffit & colonnade
    for sgn in (-1, 1):
        b.beam((sgn * 11.1, 13.52, 5.4), (sgn * 11.1, 13.52, 17.4), 0.10, 0.10, 'ledStripMat')
        b.beam((sgn * 15.1, 13.52, 5.4), (sgn * 15.1, 13.52, 17.4), 0.10, 0.10, 'ledStripMat')
        b.span_box(min(sgn * 11.0, sgn * 54.0), max(sgn * 11.0, sgn * 54.0), 11.08, 11.18, 3.75, 3.88, 'ledStripMat')

    return b


# =============================================================================
# MODEL 3: 北文体馆 / 体育馆 (imu-north-gym.glb)
# Local origin = octagon center, placed in JS at (-245.35, 0, -234.8), rotation.y = 0.
# =============================================================================

def build_north_gym():
    b = Builder()
    P = [(-28.0, -46.0), (28.0, -46.0), (41.0, -30.0), (41.0, 30.0),
         (28.0, 46.0), (-28.0, 46.0), (-41.0, 30.0), (-41.0, -30.0)]

    # Solid inner lobby glass & dark interior core so no hollow view-through
    p_core = offset_convex_poly(P, -6.8)
    b.prism_y(p_core, 0.0, 17.1, 'stoneDark')
    p_lobby = offset_convex_poly(P, -5.5)
    b.prism_y(p_lobby, 0.2, 16.8, 'lobbyGlassMat')

    # Inclined perimeter stone/concrete piers (tapering flared piers from y=0 to y=15.3 along 8 edges)
    for i in range(8):
        x0, z0 = P[i]
        x1, z1 = P[(i + 1) % 8]
        dx, dz = x1 - x0, z1 - z0
        L = math.hypot(dx, dz)
        ux, uz = dx / L, dz / L
        # outward normal away from center
        mx, mz = (x0 + x1) * 0.5, (z0 + z1) * 0.5
        nx, nz = dz / L, -dx / L
        if nx * mx + nz * mz < 0:
            nx, nz = -nx, -nz
        for t in (0.13, 0.38, 0.63, 0.88):
            bx = x0 + dx * t
            bz = z0 + dz * t
            # bottom center & flared outward top center
            b0 = (bx + nx * 0.3, bz + nz * 0.3)
            b1 = (bx + nx * 2.1, bz + nz * 2.1)
            # build frustum8 via beam (beam with cross-section aligned: beam uses ref cross product; fine for sloped piers)
            # Explicit 8 corners to keep wide along edge direction u and thick radial n:
            def quad_ring(c, w_u, w_n, y):
                return [
                    (c[0] - ux * w_u * 0.5 - nx * w_n * 0.5, y, c[1] - uz * w_u * 0.5 - nz * w_n * 0.5),
                    (c[0] + ux * w_u * 0.5 - nx * w_n * 0.5, y, c[1] + uz * w_u * 0.5 - nz * w_n * 0.5),
                    (c[0] + ux * w_u * 0.5 + nx * w_n * 0.5, y, c[1] + uz * w_u * 0.5 + nz * w_n * 0.5),
                    (c[0] - ux * w_u * 0.5 + nx * w_n * 0.5, y, c[1] - uz * w_u * 0.5 + nz * w_n * 0.5),
                ]
            rings = [quad_ring(b0, 1.55, 0.85, 0.0), quad_ring(b1, 2.65, 1.35, 15.3)]
            b.loft('libStone', rings)
            # dark column base plinth
            rings_pl = [quad_ring(b0, 1.85, 1.1, 0.0), quad_ring(b0, 1.85, 1.1, 0.45)]
            b.loft('stoneCurb', rings_pl)

    # Main outer shell octagonal bands (using convex polygon lofts via prism_y of exact offsets)
    # Recessed dark glazed lobby wall behind the flared white colonnade piers (piers stand 0.4m..2.4m proud)
    b.prism_y(offset_convex_poly(P, 0.32), 0.0, 15.25, 'lobbyGlassMat')
    # Slight outward lean on lower fascia between 14.8 and 15.35 is fine straight
    # Dark shadow gap beneath cantilevered eave (visible dark undercut like drone photo)
    p_under = offset_convex_poly(P, 2.05)
    b.prism_y(p_under, 15.2, 17.25, 'stoneDark')
    # Main cantilevered eave soffit slab (outer perimeter offset 2.6m)
    p_eave = offset_convex_poly(P, 2.6)
    b.prism_y(p_eave, 15.6, 17.25, 'gymWallMat')

    # Blue-green glass ribbon band Y=17.3..20.0m + mullions
    p_band = offset_convex_poly(P, 2.32)
    b.prism_y(p_band, 17.25, 20.0, 'tealGlassMat')
    # Mullions & horizontal dark rails along the 8 perimeter edges at band offset
    p_off = offset_convex_poly(P, 2.38)
    for i in range(8):
        x0, z0 = p_off[i]
        x1, z1 = p_off[(i + 1) % 8]
        dx, dz = x1 - x0, z1 - z0
        L = math.hypot(dx, dz)
        # horizontal rails top & bottom
        b.beam((x0, 17.32, z0), (x1, 17.32, z1), 0.16, 0.16, 'steelMat')
        b.beam((x0, 19.96, z0), (x1, 19.96, z1), 0.16, 0.16, 'steelMat')
        b.beam((x0, 18.65, z0), (x1, 18.65, z1), 0.10, 0.10, 'steelMat')
        n_m = max(2, int(round(L / 4.0)))
        for k in range(n_m + 1):
            t = k / n_m
            mx, mz = x0 + dx * t, z0 + dz * t
            b.span_box(mx - 0.07, mx + 0.07, 17.3, 20.0, mz - 0.07, mz + 0.07, 'steelMat')

    # Upper silver fascia Y=20.0..28.8m with horizontal recessed groove line at Y=23.2 & bright top coping 28.4..29.0
    p_up0 = offset_convex_poly(P, 2.32)
    b.prism_y(p_up0, 20.0, 28.5, 'gymWallMat')
    p_groove = offset_convex_poly(P, 2.33)
    # Make recessed groove via slightly darker proud hairline band in stoneDark? Thin dark groove stripe reads as joint line:
    b.prism_y(offset_convex_poly(P, 2.325), 23.1, 23.24, 'stoneCurb')
    b.prism_y(offset_convex_poly(P, 2.46), 28.4, 29.0, 'roofLightGreyMat')
    # Flat roof plate at y=28.55 inside parapet
    b.prism_y(offset_convex_poly(P, 1.95), 28.45, 28.6, 'roofLightGreyMat')

    # 4 bright white folded V-chevrons flush on upper silver fascia of chamfer corners (edges 1-2, 3-4, 5-6, 7-0)
    for ci in (1, 3, 5, 7):
        x0, z0 = P[ci]
        x1, z1 = P[(ci + 1) % 8]
        dx, dz = x1 - x0, z1 - z0
        mx, mz = (x0 + x1) * 0.5, (z0 + z1) * 0.5
        L = math.hypot(dx, dz)
        nx, nz = dz / L, -dx / L
        if nx * mx + nz * mz < 0:
            nx, nz = -nx, -nz
        tip = (mx + nx * 2.45, 20.15, mz + nz * 2.45)
        for t in (0.16, 0.84):
            bx, bz = x0 + dx * t, z0 + dz * t
            top_p = (bx + nx * 2.45, 28.25, bz + nz * 2.45)
            b.beam(tip, top_p, 1.15, 0.28, 'whiteCanopyMat')

    # Rooftop square skylight caps on ~8 x 9 grid inside octagon
    for ix in range(8):
        lx = -22.0 + ix * (44.0 / 7.0)
        for iz in range(9):
            lz = -38.0 + iz * (76.0 / 8.0)
            # keep clear margin from octagon edges & skylights near protruding glass box footprint
            ok = True
            for (cx_t, cz_t) in [(lx, lz), (lx - 1.5, lz - 1.5), (lx + 1.5, lz - 1.5), (lx - 1.5, lz + 1.5), (lx + 1.5, lz + 1.5)]:
                if not point_in_poly(cx_t, cz_t, P):
                    ok = False
                    break
            if not ok:
                continue
            b.span_box(lx - 1.05, lx + 1.05, 28.6, 29.0, lz - 1.05, lz + 1.05, 'stoneCurb')
            b.span_box(lx - 0.92, lx + 0.92, 28.98, 29.32, lz - 0.92, lz + 0.92, 'roofLightGreyMat')
            b.span_box(lx - 0.55, lx + 0.55, 29.3, 29.52, lz - 0.55, lz + 0.55, 'roofLightGreyMat')

    # Protruding blue-green glass cantilever box on +X side shifted +z (local z in [8, 26]), x out to +47
    # Core glass volume
    b.span_box(39.0, 46.55, 6.3, 27.4, 8.25, 25.75, 'tealGlassMat')
    # Dark interior floor slabs behind glass at each story (visible contrast through mullions)
    for fy in (10.5, 14.0, 17.5, 21.0, 24.5):
        b.span_box(39.5, 46.3, fy - 0.12, fy + 0.12, 8.4, 25.6, 'steelMat')
        # outer thin floor-edge bands framing glass
        b.span_box(46.5, 46.72, fy - 0.13, fy + 0.13, 8.15, 25.85, 'whiteCanopyMat')
    # Vertical mullions on +X outer glass face and on z=8 & z=26 side faces
    for k in range(9):
        zz = 8.3 + k * (17.4 / 8.0)
        b.span_box(46.5, 46.70, 6.3, 27.5, zz - 0.07, zz + 0.07, 'whiteCanopyMat')
    for k in range(4):
        xx = 40.5 + k * 2.05
        b.span_box(xx - 0.07, xx + 0.07, 6.3, 27.5, 7.95, 8.30, 'whiteCanopyMat')
        b.span_box(xx - 0.07, xx + 0.07, 6.3, 27.5, 25.70, 26.05, 'whiteCanopyMat')
    # Strong white corner posts framing glass box + bottom fascia + cantilever top cap sloped slightly outward
    for xx in (40.0, 46.55):
        for zz in (8.15, 25.85):
            b.span_box(xx - 0.32, xx + 0.32, 5.9, 28.0, zz - 0.32, zz + 0.32, 'whiteCanopyMat')
    b.span_box(39.8, 46.95, 5.9, 6.35, 7.9, 26.1, 'gymWallMat')
    # Single smooth sloped top roof cap from inner y=28.35 to outer y=27.6 (one planar slab, no slice stripes)
    tilted_slab(b, 39.6, 47.35, 7.85, 26.15, 27.15, 28.35, 27.6, 'whiteCanopyMat')
    # Structural columns below cantilever down to ground (open loggia below y=6.2) + recessed entrance doors
    for xx in (40.8, 45.6):
        for zz in (8.8, 25.2):
            b.span_box(xx - 0.38, xx + 0.38, 0.0, 5.95, zz - 0.38, zz + 0.38, 'libStone')
    b.span_box(41.0, 42.0, 0.0, 5.95, 8.6, 25.4, 'lobbyGlassMat')
    # Main entrance steps in front of glass box (5 steps rising toward box)
    for s in range(5):
        b.span_box(47.0 + s * 0.85, 47.0 + (s + 1) * 0.85, 0.0, 0.25 * (5 - s), 6.5, 27.5, 'stoneCurb')
    # Two side stair balustrade walls
    for zz in (6.2, 27.5):
        b.beam((47.0, 1.5, zz), (51.25, 0.3, zz), 0.35, 0.5, 'stoneCurb')

    # Ground entrance plinth & other doors on north/south edges so whole building is finished
    b.prism_y(offset_convex_poly(P, -5.0), 0.0, 4.8, 'lobbyGlassMat')
    for (dx_p, dz_p) in [(0, -46.4), (0, 46.4), (-41.4, 0)]:
        b.span_box(dx_p - 8.0, dx_p + 8.0, 4.7, 5.15, dz_p - 1.4, dz_p + 1.4, 'gymWallMat')

    return b


# =============================================================================
# MODEL 4: 北图书馆 (imu-north-library.glb)
# Raw (x_l, z_l) from pixel projection centered by (x_mid=25.45, z_mid=0.25) via helper wrapper.
# Front faces +z (toward 桃李湖), placed in JS at (-98, 0, -290), rotation.y = -3 deg.
# =============================================================================

LIB_XM = 25.45
LIB_ZM = 0.25


def Lbox(b, xl0, xl1, y0, y1, zl0, zl1, mat, tw=None, th=None):
    xa, xb = xl0 - LIB_XM, xl1 - LIB_XM
    za, zb = zl0 - LIB_ZM, zl1 - LIB_ZM
    b.span_box(xa, xb, y0, y1, za, zb, mat, tw, th)


def Lprism_z(b, poly_xl_y, zl0, zl1, mat):
    b.prism_z([(x - LIB_XM, y) for (x, y) in poly_xl_y], zl0 - LIB_ZM, zl1 - LIB_ZM, mat)


def Lwindow(b, xl, yc, zl, w, h, out_sign=1.0, mullions=1, cross=False, frame='stoneCream'):
    # Shift x and z into centered model coordinates and reuse add_window
    x = xl - LIB_XM
    z = zl - LIB_ZM
    add_window(b, x, yc, z, w, h, 'windowBlueMat', out_sign, mullions=mullions, sill=True, lintel=False, frame_mat=frame)
    if cross:
        za = z if out_sign > 0 else z - 0.19
        zb = z + 0.19 if out_sign > 0 else z
        b.span_box(x - w / 2, x + w / 2, yc - 0.045, yc + 0.045, za, zb, 'stoneCream')


def wall_segment_xz(b, p0, p1, y0, y1, thick, mat, offset_in=0.0):
    # p0, p1 in raw library (xl, zl). Build thin wall prism along segment thickened along outward normal
    # Determine outward normal (away from building interior at raw x_l ~ 20, z_l ~ 0)
    dx, dz = p1[0] - p0[0], p1[1] - p0[1]
    L = math.hypot(dx, dz)
    nx, nz = dz / L, -dx / L
    mx, mz = (p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5
    if nx * (mx - 12.0) + nz * (mz - 2.0) < 0:
        nx, nz = -nx, -nz
    # offset by offset_in outward (+offset_in moves toward exterior)
    ox, oz = nx * (offset_in + thick * 0.5), nz * (offset_in + thick * 0.5)
    half_u = L * 0.5
    ux, uz = dx / L, dz / L
    cx = mx - LIB_XM + ox
    cz = mz - LIB_ZM + oz
    ry = -math.atan2(dz, dx)
    # box width L along local X rotated by ry maps local +X to (cos ry, -sin ry) = (dx/L, ? check):
    # Three rotY: x' = lx*cos(ry) + lz*sin(ry), z' = -lx*sin(ry) + lz*cos(ry)
    # For lz=0: (lx*cos ry, -lx*sin ry) -> want (dx/L, dz/L): cos ry = dx/L, -sin ry = dz/L -> ry = -atan2(dz, dx) ✓!
    b.box(L, y1 - y0, thick, cx, (y0 + y1) * 0.5, cz, mat, ry)
    return (nx, nz, ux, uz)


def add_library_photo_curved_wing(b):
    """Four-storey gently curved west wing from the user's North Library photo.

    Raw coordinates match the existing 74 m site envelope. The eight glazed facets,
    pale stone fins and curved coping make the wing readable from the lake viewpoint.
    """
    pts = []
    for i in range(9):
        t = -math.pi * 0.5 + math.pi * i / 8.0
        pts.append((-11.7 + 22.0 * i / 8.0, 9.2 + 4.0 * math.cos(t)))

    def facet_point(p0, p1, t, outward=0.0):
        dx, dz = p1[0] - p0[0], p1[1] - p0[1]
        length = math.hypot(dx, dz)
        nx, nz = dz / length, -dx / length
        mx = p0[0] + dx * t
        mz = p0[1] + dz * t
        if nx * (mx - 0.0) + nz * (mz - 0.0) < 0:
            nx, nz = -nx, -nz
        return mx + nx * outward, mz + nz * outward, -math.atan2(dz, dx)

    for i in range(8):
        p0, p1 = pts[i], pts[i + 1]
        # Solid full-depth wing; each segment shares the same rear wall plane.
        b.prism_y([
            (p0[0] - LIB_XM, p0[1] - LIB_ZM),
            (p1[0] - LIB_XM, p1[1] - LIB_ZM),
            (p1[0] - LIB_XM, -13.0 - LIB_ZM),
            (p0[0] - LIB_XM, -13.0 - LIB_ZM),
        ], 0.0, 16.4, 'libStone')
        wall_segment_xz(b, p0, p1, 0.0, 0.55, 0.34, 'stoneCurb', 0.04)
        wall_segment_xz(b, p0, p1, 16.30, 16.85, 0.48, 'stoneCream', 0.04)
        for y0, y1 in ((1.05, 4.15), (5.05, 8.15), (9.05, 12.15), (13.05, 15.35)):
            # Inset each glass group so the pale curved stone frame remains visible.
            q0 = (p0[0] + (p1[0] - p0[0]) * 0.10, p0[1] + (p1[1] - p0[1]) * 0.10)
            q1 = (p0[0] + (p1[0] - p0[0]) * 0.90, p0[1] + (p1[1] - p0[1]) * 0.90)
            wall_segment_xz(b, q0, q1, y0, y1, 0.12, 'greenGlassMat', 0.08)
            for t in (1.0 / 3.0, 2.0 / 3.0):
                x, z, ry = facet_point(q0, q1, t, 0.17)
                b.box(0.075, y1 - y0, 0.14, x - LIB_XM, (y0 + y1) * 0.5, z - LIB_ZM, 'stoneCream', ry)
            wall_segment_xz(b, q0, q1, (y0 + y1) * 0.5 - 0.04, (y0 + y1) * 0.5 + 0.04, 0.12, 'stoneCream', 0.16)
        for yy in (4.55, 8.55, 12.55):
            wall_segment_xz(b, p0, p1, yy - 0.055, yy + 0.055, 0.16, 'stoneCream', 0.07)

    for i, p in enumerate(pts):
        # Stone fins follow the local tangent of the curved facade.
        p0 = pts[max(0, i - 1)]
        p1 = pts[min(8, i + 1)]
        _, _, ry = facet_point(p0, p1, 0.5, 0.0)
        b.box(0.24, 16.4, 0.34, p[0] - LIB_XM, 8.2, p[1] - LIB_ZM, 'stoneCream', ry)

    # Finish the new wing's rear elevation as well.
    for x in (-9.0, -4.5, 0.0, 4.5, 8.0):
        for yy in (2.6, 6.6, 10.6, 14.2):
            Lwindow(b, x, yy, -13.0, 2.1, 1.85, -1.0, mullions=1, frame='stoneCream')


def build_north_library():
    b = Builder()
    ZL_BACK = -13.0

    # ---- Stone slab 1 & slab 2 (front z_l=+13.0, back z_l=-0.7, height 26.0m) ----
    for (xa, xb) in [(-11.7, -6.4), (2.6, 8.0)]:
        Lbox(b, xa, xb, 0.0, 26.0, -0.7, 13.0, 'libStone')
        # top overhanging coping cap & roof slab
        Lbox(b, xa - 0.18, xb + 0.18, 25.8, 26.12, -0.88, 13.18, 'stoneCream')
        Lbox(b, xa, xb, 25.95, 26.06, -0.5, 12.8, 'roofLightGreyMat')
    # 5 pairs of small horizontal twin windows on each slab front & base windows
    for wx, bw in [(-9.05, (-10.7, -7.4)), (5.3, (3.3, 7.2))]:
        for y_pair in [7.25, 11.0, 14.8, 18.55, 22.3]:
            for dy in (-0.38, 0.38):
                Lwindow(b, wx, y_pair + dy, 13.0, 1.15, 0.50, 1.0, mullions=0, frame='stoneCream')
        # base strip window band near ground (y ~1.55..3.1)
        Lbox(b, bw[0] - 0.12, bw[1] + 0.12, 1.42, 3.18, 12.96, 13.08, 'stoneDark')
        Lbox(b, bw[0], bw[1], 1.55, 3.05, 13.04, 13.12, 'windowBlueMat')
        # side wall narrow slots on slab outer side
    for zs in (2.0, 5.5, 9.0):
        for yy in (5.0, 9.0, 13.0, 17.0, 21.0):
            Lbox(b, -11.74, -11.66, yy - 0.3, yy + 0.3, zs - 0.55, zs + 0.55, 'windowBlueMat')
            Lbox(b, 7.96, 8.04, yy - 0.3, yy + 0.3, zs - 0.55, zs + 0.55, 'windowBlueMat')

    # ---- green1: 3-facet folded dark green glass bay between slabs (Y=11.1..25.5) ----
    g1_faces = [((-6.4, 12.6), (-4.6, 10.8)), ((-4.6, 10.8), (0.8, 10.8)), ((0.8, 10.8), (2.6, 12.6))]
    for (p0, p1) in g1_faces:
        wall_segment_xz(b, p0, p1, 11.1, 25.5, 0.14, 'greenGlassMat', 0.0)
        # dark interior backing wall 0.45m inward so no see-through
        wall_segment_xz(b, p0, p1, 10.8, 25.7, 0.20, 'stoneDark', -0.45)
        dx, dz = p1[0] - p0[0], p1[1] - p0[1]
        L = math.hypot(dx, dz)
        ux, uz = dx / L, dz / L
        nx, nz = dz / L, -dx / L
        mx0, mz0 = (p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5
        if nx * (mx0 - 12.0) + nz * (mz0 - 2.0) < 0:
            nx, nz = -nx, -nz
        ry_m = -math.atan2(dz, dx)
        n_m = max(2, int(round(L / 1.35)))
        for k in range(n_m + 1):
            t = k / n_m
            off = 0.09  # proud of glass along true outward normal
            bx = p0[0] + dx * t + nx * off
            bz = p0[1] + dz * t + nz * off
            b.box(0.09, 25.5 - 11.1, 0.12, bx - LIB_XM, (11.1 + 25.5) * 0.5, bz - LIB_ZM, 'steelMat', ry_m)
        # horizontal transoms at Y = 11.1, 14.7, 18.3, 21.9, 25.5
        for ty in (11.1, 14.7, 18.3, 21.9, 25.5):
            wall_segment_xz(b, p0, p1, ty - 0.06, ty + 0.06, 0.08, 'steelMat', 0.06)
    # Stone bay sill slab & top soffit cap under glass bay
    bay_poly_xz = [(-6.4, 12.6), (-4.6, 10.8), (0.8, 10.8), (2.6, 12.6), (2.6, 8.8), (-6.4, 8.8)]
    # Center offset (-25.45, -0.25)
    b.prism_y([(x - LIB_XM, z - LIB_ZM) for (x, z) in bay_poly_xz], 10.70, 11.12, 'stoneCream')
    b.prism_y([(x - LIB_XM, z - LIB_ZM) for (x, z) in bay_poly_xz], 25.45, 25.65, 'stoneCream')
    # Solid core behind bay connecting to rest of building (z_l up to 9.0)
    Lbox(b, -6.4, 2.6, 0.0, 25.5, -0.7, 8.9, 'libStone')

    # ---- Entrance stone wall between slabs (x_l [-6.4,2.6], z_l [10.2,11.8], Y=0..11.1) with semicircular arch ----
    # Solid piers left & right
    Lbox(b, -6.4, -2.4, 0.0, 11.1, 10.2, 11.8, 'libStone')
    Lbox(b, 1.2, 2.6, 0.0, 11.1, 10.2, 11.8, 'libStone')
    # Spandrel above arch (between x_l=-2.4..+1.2) up to Y=11.1
    # Inner arch spring at Y=4.85, center x_c=-0.6, R_in=1.8 (crown Y=6.65)
    n_sp = 20
    for i in range(n_sp):
        xa = -2.4 + 3.6 * i / n_sp
        xb = -2.4 + 3.6 * (i + 1) / n_sp
        ya = 4.85 + math.sqrt(max(0.0, 1.8 * 1.8 - (xa - (-0.6)) ** 2))
        yb = 4.85 + math.sqrt(max(0.0, 1.8 * 1.8 - (xb - (-0.6)) ** 2))
        ylo_a, ylo_b = min(ya, 11.09), min(yb, 11.09)
        Lprism_z(b, [(xa, ylo_a), (xb, ylo_b), (xb, 11.1), (xa, 11.1)], 10.2, 11.8, 'libStone')
    # Fill solid stone above arch from y=11.1 already built; also side cheek strips from pier edge to arch outer radius covered by piers
    # Stone backing top wall inside arch soffit behind glass (z_l=10.2 back face already opens to interior core? Put lobby glass back wall + semicircle cap)
    Lbox(b, -2.4, 1.2, 0.0, 4.85, 10.18, 10.34, 'lobbyGlassMat')
    # Semicircle glass transom cap
    semi_pts = [(-0.6 + 1.8 * math.cos(math.pi * i / 20), 4.85 + 1.8 * math.sin(math.pi * i / 20)) for i in range(21)]
    Lprism_z(b, semi_pts, 10.18, 10.34, 'lobbyGlassMat')
    # Door frames / mullions (dark steel)
    for dx in (-2.4, -1.2, 0.0, 1.2):
        pass
    for dx in (-2.35, -1.5, -0.6, 0.3, 1.15):
        Lbox(b, dx - 0.05, dx + 0.05, 0.0, 4.85, 10.32, 10.46, 'steelMat')
    for dy in (2.35, 4.82):
        Lbox(b, -2.4, 1.2, dy - 0.06, dy + 0.06, 10.32, 10.46, 'steelMat')
    # Arch ring stone voussoirs (R_in=1.8, R_out=2.12) from z_l=11.8 to 12.06
    n_av = 26
    for i in range(n_av):
        t0 = math.pi * i / n_av
        t1 = math.pi * (i + 1) / n_av
        poly = [
            (-0.6 + 1.8 * math.cos(t0), 4.85 + 1.8 * math.sin(t0)),
            (-0.6 + 2.12 * math.cos(t0), 4.85 + 2.12 * math.sin(t0)),
            (-0.6 + 2.12 * math.cos(t1), 4.85 + 2.12 * math.sin(t1)),
            (-0.6 + 1.8 * math.cos(t1), 4.85 + 1.8 * math.sin(t1)),
        ]
        Lprism_z(b, poly, 11.8, 12.06, 'stoneCream')
    # White flanking square columns (x_l=-2.95 and +1.75, 0.55m square, Y=0..5.0)
    for cxw in (-2.95, 1.75):
        # Keep all column parts <= z_l=12.28 so they sit cleanly behind red banner (z_l 12.34..12.46)
        Lbox(b, cxw - 0.275, cxw + 0.275, 0.0, 5.0, 11.86, 12.24, 'stoneCream')
        Lbox(b, cxw - 0.33, cxw + 0.33, 4.88, 5.12, 11.82, 12.28, 'stoneCream')
        Lbox(b, cxw - 0.33, cxw + 0.33, 0.0, 0.32, 11.82, 12.28, 'stoneCurb')

    # Library name frieze above the arch. The Chinese lettering is added as a crisp
    # canvas-texture plane in northCampus.js; the reference photo has no red banner.
    Lbox(b, -5.4, 4.2, 8.10, 10.05, 11.80, 12.02, 'stoneCream')

    # ---- green2 deep green glass body (front at z_l=-0.7, x_l +8.0..+33.5 up to Y=18.5, continuing behind tiers) ----
    # Solid main library back body so nothing hollow (libStone back wall at z_l=-13 plus interior core)
    Lbox(b, -6.4, 62.4, 0.0, 18.4, ZL_BACK, -1.8, 'libStone')
    # green2 front glass wall visible above podium (z_l=-0.7, y 7.6..18.5, x_l 8.0..33.6)
    Lbox(b, 8.0, 33.6, 7.5, 18.5, -0.85, -0.70, 'greenGlassMat')
    Lbox(b, 8.0, 33.6, 7.4, 18.45, -1.45, -0.85, 'stoneDark')
    # green2 mullions & transoms
    for k in range(16):
        mx = 8.2 + k * 1.68
        if mx > 33.5: break
        Lbox(b, mx - 0.05, mx + 0.05, 7.6, 18.5, -0.72, -0.62, 'steelMat')
    for ty in (10.2, 13.6, 17.0):
        Lbox(b, 8.0, 33.6, ty - 0.06, ty + 0.06, -0.72, -0.60, 'steelMat')
    Lbox(b, 8.0, 33.6, 18.42, 18.62, -0.95, -0.50, 'steelMat')
    # 4 exact measured cream square accents on green2 glass + 2 visible upper accents
    for (ax_l, ay) in [(9.73, 12.32), (12.39, 12.33), (16.93, 8.34), (19.76, 8.34), (14.6, 15.6), (21.8, 12.3)]:
        Lbox(b, ax_l - 0.475, ax_l + 0.475, ay - 0.475, ay + 0.475, -0.70, -0.56, 'whiteCanopyMat')

    # ---- Mid stone podium (x_l [8.0,25.5], front z_l=+10.5, solid back to z_l=-13 up to Y=7.6) ----
    Lbox(b, 8.0, 25.5, 0.0, 7.6, -13.0, 10.5, 'libStone')
    Lbox(b, 7.85, 25.6, 6.98, 7.62, -0.2, 10.7, 'stoneCream')  # front overhanging coping
    Lbox(b, 8.1, 25.4, 7.52, 7.62, -0.3, 10.3, 'roofLightGreyMat')
    # Alternating narrow & wide 3-pane windows on 2 rows (upper Y=4.75, lower Y=1.2)
    for yc in (1.2, 4.75):
        for nx_l in (11.6, 16.6, 21.6):
            Lwindow(b, nx_l, yc, 10.5, 1.05, 1.85 if yc > 2 else 1.7, 1.0, mullions=0)
        for wx_l in (14.1, 19.1, 24.1):
            Lwindow(b, wx_l, yc, 10.5, 2.5, 1.9 if yc > 2 else 1.75, 1.0, mullions=2)

    # ---- Tier 1 lower main wing facade (front z_l=+12.0, x_l [24.85,50.0]) ----
    Lbox(b, 24.85, 50.0, 0.0, 10.15, -12.9, 12.0, 'libStone')
    Lbox(b, 24.75, 50.05, 0.0, 0.65, -12.9, 12.06, 'stoneCurb')
    # Thick cream cornice parapet Y=10.15..11.8 (front proud to 12.22)
    Lbox(b, 24.75, 50.1, 10.15, 11.8, 10.8, 12.22, 'stoneCream')
    Lbox(b, 24.68, 50.15, 11.72, 11.9, 10.8, 12.34, 'stoneBeige')
    # Roof terrace deck at Y=10.6 between parapet & Tier 2 front z_l=9.5
    Lbox(b, 25.0, 49.9, 10.4, 10.62, 8.5, 11.9, 'roofLightGreyMat')
    for k in range(8):
        xb = 26.24 + 3.18 * k
        # ground small square window
        Lwindow(b, xb, 1.27, 12.0, 1.4, 1.15, 1.0, mullions=0)
        # 1F tall multi-pane window
        Lwindow(b, xb, (2.4 + 5.75) * 0.5, 12.0, 2.15, 5.75 - 2.4, 1.0, mullions=2)
        Lbox(b, xb - 1.07, xb + 1.07, 4.26, 4.34, 12.05, 12.2, 'stoneCream')
        # 2F window + proud stone sill box
        Lwindow(b, xb, 9.0, 12.0, 2.15, 2.0, 1.0, mullions=2)
        Lbox(b, xb - 1.2, xb + 1.2, 7.76, 8.02, 12.0, 12.28, 'stoneCream')
        Lbox(b, xb - 1.07, xb + 1.07, 8.96, 9.04, 12.05, 12.2, 'stoneCream')
        # pilaster between bays
        if k < 7:
            xp = xb + 1.59
            Lbox(b, xp - 0.24, xp + 0.24, 0.65, 10.15, 11.98, 12.2, 'stoneCream')

    # ---- Tier 2 mid ribbon floor (front z_l=+9.5, x_l [33.2,62.4], top entablature 13.8..15.6) ----
    Lbox(b, 33.2, 62.4, 0.0, 13.7, -12.8, 9.5, 'libStone')
    # Ribbon glass groups G1..G4 at Y [11.85, 13.6]
    for (ga, gb) in [(33.4, 41.6), (42.65, 48.95), (50.0, 56.2), (57.1, 60.8)]:
        Lbox(b, ga, gb, 11.85, 13.6, 9.45, 9.56, 'windowBlueMat')
        # mullions every ~1.05m + mid transom
        nmm = max(1, int(round((gb - ga) / 1.05)))
        for m in range(1, nmm):
            mx = ga + (gb - ga) * m / nmm
            Lbox(b, mx - 0.04, mx + 0.04, 11.85, 13.6, 9.5, 9.63, 'stoneDark')
        Lbox(b, ga, gb, 12.68, 12.76, 9.5, 9.63, 'stoneDark')
        # frame top/bottom
        Lbox(b, ga - 0.06, gb + 0.06, 13.55, 13.65, 9.5, 9.64, 'stoneDark')
        Lbox(b, ga - 0.06, gb + 0.06, 11.80, 11.88, 9.5, 9.64, 'stoneDark')
        # Sill stone band below glass
        Lbox(b, ga - 0.08, gb + 0.08, 11.5, 11.84, 9.5, 9.72, 'stoneCream')
    # Tier 2 cream cornice parapet Y=13.8..15.6
    Lbox(b, 33.1, 62.5, 13.78, 15.58, 8.2, 9.72, 'stoneCream')
    Lbox(b, 33.05, 62.55, 15.5, 15.68, 8.2, 9.84, 'stoneBeige')
    Lbox(b, 33.4, 62.2, 14.4, 14.62, 6.2, 9.3, 'roofLightGreyMat')

    # ---- Tier 3 top setback ribbon level (front z_l=+6.5, x_l [30.9,62.4]) ----
    # Lower solid stone wall up to glass bottom Y=15.05
    Lbox(b, 30.9, 62.4, 0.0, 15.05, -12.7, 6.5, 'libStone')
    # 4 glass groups Y [15.05, 16.85]
    for (ga, gb) in [(31.55, 39.26), (39.86, 46.74), (49.94, 54.69), (56.23, 59.55)]:
        Lbox(b, ga, gb, 15.05, 16.85, 6.45, 6.56, 'windowBlueMat')
        nmm = max(1, int(round((gb - ga) / 1.0)))
        for m in range(1, nmm):
            mx = ga + (gb - ga) * m / nmm
            Lbox(b, mx - 0.04, mx + 0.04, 15.05, 16.85, 6.5, 6.63, 'stoneDark')
        Lbox(b, ga, gb, 15.91, 15.99, 6.5, 6.63, 'stoneDark')
        Lbox(b, ga, gb, 15.05, 15.13, 6.5, 6.63, 'stoneDark')
        Lbox(b, ga, gb, 16.78, 16.86, 6.5, 6.63, 'stoneDark')
    # Top white wide cornice Y=16.85..18.6 + coping + roof cap
    Lbox(b, 30.8, 62.5, 16.85, 18.55, 5.3, 6.78, 'stoneCream')
    Lbox(b, 30.75, 62.55, 18.48, 18.7, 5.3, 6.9, 'stoneBeige')
    Lbox(b, 31.0, 62.2, 18.3, 18.42, -12.5, 6.4, 'roofLightGreyMat')
    # Rightmost dark green glass end box x_l [59.55,62.4], Y [11.5,16.85] at z_l=+6.55
    Lbox(b, 59.55, 62.4, 11.5, 16.85, 6.4, 6.58, 'greenGlassMat')
    Lbox(b, 59.6, 62.35, 11.5, 16.85, 5.8, 6.4, 'stoneDark')
    for k in range(5):
        mx = 59.7 + k * 0.62
        Lbox(b, mx - 0.04, mx + 0.04, 11.5, 16.85, 6.56, 6.68, 'steelMat')
    for ty in (13.4, 15.0):
        Lbox(b, 59.55, 62.4, ty - 0.05, ty + 0.05, 6.56, 6.68, 'steelMat')
    # Right return side wall x_l=62.4 from z_l=6.5 back to -13 (solid)
    Lbox(b, 61.9, 62.4, 0.0, 15.1, -12.8, 6.5, 'libStone')

    # ---- Front-right protruding 2-storey bay box (x_l [50.0,62.6], front z_l=+13.5, back to z_l=+9.0) ----
    Lbox(b, 50.0, 62.6, 0.0, 11.4, 9.0, 13.5, 'libStone')
    # Top big white stone cornice Y=10.85..11.45 overhanging
    Lbox(b, 49.82, 62.78, 10.85, 11.45, 10.0, 13.68, 'stoneCream')
    Lbox(b, 50.1, 62.5, 11.35, 11.47, 9.5, 13.4, 'roofLightGreyMat')
    # Upper wide horizontal bay window Y=7.85..10.07, x_l [50.5,62.05] + 9 vertical white mullions (10 panes) + 2 horizontal rails
    Lbox(b, 50.5, 62.05, 7.85, 10.07, 13.45, 13.56, 'windowBlueMat')
    for m in range(1, 10):
        mx = 50.5 + (62.05 - 50.5) * m / 10.0
        Lbox(b, mx - 0.045, mx + 0.045, 7.85, 10.07, 13.5, 13.65, 'whiteCanopyMat')
    for ty in (8.6, 9.35):
        Lbox(b, 50.5, 62.05, ty - 0.04, ty + 0.04, 13.5, 13.64, 'whiteCanopyMat')
    # Thick white outer frame: top lintel, deep bottom apron skirt projecting to z_l=13.78, side frames
    Lbox(b, 50.0, 62.6, 10.07, 10.85, 13.2, 13.72, 'stoneCream')
    Lbox(b, 50.0, 62.6, 6.4, 7.85, 12.8, 13.78, 'stoneCream')
    Lbox(b, 50.0, 50.5, 7.85, 10.07, 13.2, 13.7, 'stoneCream')
    Lbox(b, 62.05, 62.6, 7.85, 10.07, 13.2, 13.7, 'stoneCream')
    # Lower 5x2 grid of square windows
    for wx in (52.0, 54.15, 56.3, 58.45, 60.6):
        for yc in (2.85, 4.63):
            Lwindow(b, wx, yc, 13.5, 1.55, 1.34, 1.0, mullions=1, cross=True, frame='stoneCream')
    # Lower plinth band
    Lbox(b, 49.95, 62.65, 0.0, 1.55, 13.48, 13.62, 'stoneCurb')
    # Side wall windows on far right x_l=62.6 face
    for zz in (10.5, 12.2):
        for yy in (3.2, 5.0, 8.6):
            Lbox(b, 62.58, 62.66, yy - 0.5, yy + 0.5, zz - 0.45, zz + 0.45, 'windowBlueMat')

    # ---- Rear facade windows (z_l=-13 outward -z) so back is detailed too ----
    for yc in (2.8, 6.6, 10.4, 14.2):
        # Back wall spans raw x_l in [-6.4, 62.4] — keep rear windows strictly inside it (no floating windows!)
        for xl in (-4.4, -0.2, 4.0, 8.2, 12.4, 16.6, 20.8, 25.0, 29.2, 33.4, 37.6, 41.8, 46.0, 50.2, 54.4, 58.6):
            add_window(b, xl - LIB_XM, yc, ZL_BACK - LIB_ZM, 2.0, 1.9, 'windowBlueMat', -1.0, mullions=1, sill=True, lintel=True, frame_mat='stoneCream')

    # Front entrance steps & small plaza terrace in front of library door (x_l [-7.5,4.0], z_l 12.0..15.0)
    for s in range(3):
        y_top = 0.18 * (3 - s)
        Lbox(b, -3.2 - 0.3 * s, 2.0 + 0.3 * s, 0.0, y_top, 12.0, 13.2 + 0.6 * s, 'stoneCurb')

    # Photo revision: keep the measured 74.3 m overall footprint, move the landmark
    # tower to the centre and compact only the long right-hand rear wings. This opens
    # the left side for the curved four-storey wing without changing the site plan.
    for bk in b.buckets.values():
        remapped = []
        for vx, vy, vz in bk['verts']:
            raw_x = vx + LIB_XM
            if raw_x <= 8.0:
                new_x = raw_x + 22.0
            else:
                new_x = 30.0 + (raw_x - 8.0) * (32.6 / 54.6)
            remapped.append((new_x - LIB_XM, vy, vz))
        bk['verts'] = remapped
        bk['vid'] = {(round(v[0], 5), round(v[1], 5), round(v[2], 5)): i for i, v in enumerate(remapped)}

    add_library_photo_curved_wing(b)
    return b


# =============================================================================
# Blender scene / material / export / preview machinery
# =============================================================================

def reset_empty_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.show_cavity = True
    sc.display.shading.cavity_type = 'BOTH'
    sc.display.shading.curvature_ridge_factor = 1.35
    sc.display.shading.curvature_valley_factor = 1.15
    sc.display.shading.show_shadows = True
    sc.display.shading.background_type = 'VIEWPORT'
    sc.display.shading.background_color = (0.68, 0.76, 0.88)
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x = 1100
    sc.render.resolution_y = 720
    sc.render.resolution_percentage = 100
    return sc


def emit_builder_to_blender(b):
    for mat_name, bk in b.buckets.items():
        if not bk['faces']:
            continue
        me = bpy.data.meshes.new(mat_name + '_mesh')
        me.from_pydata(bk['verts'], [], bk['faces'])
        me.update()
        # UVs on loops (polygons are triangles in same order)
        uv_layer = me.uv_layers.new(name='UVMap')
        li = 0
        for fuv in bk['fuvs']:
            for uv in fuv:
                uv_layer.data[li].uv = uv
                li += 1
        # Remove degenerate arch-cap triangles after UV assignment, then refresh normals.
        me.validate(verbose=False)
        me.update()
        for p in me.polygons:
            p.use_smooth = False
        # Fix any remaining normals via bmesh just in case
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()

        color, rough, metal = MAT_DEF.get(mat_name, ('#cccccc', 0.7, 0.05))
        mat = bpy.data.materials.new(mat_name)
        mat.diffuse_color = hex_rgba(color)
        mat.roughness = rough
        mat.metallic = metal
        if not mat.node_tree:
            try:
                mat.use_nodes = True
            except Exception:
                pass
        if mat.node_tree:
            bsdf = mat.node_tree.nodes.get('Principled BSDF')
            if bsdf:
                if 'Base Color' in bsdf.inputs:
                    bsdf.inputs['Base Color'].default_value = hex_rgba(color)
                if 'Roughness' in bsdf.inputs:
                    bsdf.inputs['Roughness'].default_value = rough
                if 'Metallic' in bsdf.inputs:
                    bsdf.inputs['Metallic'].default_value = metal
        me.materials.append(mat)
        obj = bpy.data.objects.new(mat_name, me)
        bpy.context.collection.objects.link(obj)


def render_view(sc, cam_name, cam_three, target_three, out_name, lens=38.0, up_hint=None):
    cam_data = bpy.data.cameras.new(cam_name)
    cam_data.lens = lens
    cam_data.clip_start = 0.3
    cam_data.clip_end = 5000.0
    cam_obj = bpy.data.objects.new(cam_name, cam_data)
    sc.collection.objects.link(cam_obj)
    cx, cy, cz = cam_three
    tx, ty, tz = target_three
    cam_obj.location = Vector((cx, -cz, cy))
    d = Vector((tx, -tz, ty)) - cam_obj.location
    cam_obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam_obj
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = os.path.join(PREVIEW_DIR, out_name)
    bpy.ops.render.render(write_still=True)


def export_glb(filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        export_materials='EXPORT',
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_cameras=False,
        export_lights=False,
    )
    sz = os.path.getsize(out_path)
    print('EXPORTED %s (%.2f MB)' % (out_path, sz / (1024 * 1024)))


def main():
    # 1) South East Gate
    sc = reset_empty_scene()
    gb, enx, enz, (ex, ey) = build_south_gate()
    # Emblem wall medallions both sides: stone disc + gold ring
    edz = gate_dzdx(ex)
    # Recompute outward unit normal (+z side)
    nx, nz = -edz, 1.0
    nl = math.hypot(nx, nz)
    nx, nz = nx / nl, nz / nl
    for sgn in (-1, 1):
        ox, oz = nx * sgn, nz * sgn
        cx = ex + ox * (GATE_HALF_T + 0.04)
        cz = gate_zc(ex) + oz * (GATE_HALF_T + 0.04)
        add_axis_disc(gb, (cx, ey, cz), (ox, 0.0, oz), 2.20, 0.08, 'stoneDark', 44)
        gb.ring_3d((ex + ox * (GATE_HALF_T + 0.095), ey, gate_zc(ex) + oz * (GATE_HALF_T + 0.095)), (ox, 0, oz), 2.25, 0.04, 'goldRingMat', 48)
    emit_builder_to_blender(gb)
    export_glb('imu-south-gate.glb')
    render_view(sc, 'gate_cam1', (62, 22, 86), (0, 5.5, -2), 'south_gate_3q.png', 36)
    render_view(sc, 'gate_cam2', (16, 11, 52), (16, 5.8, -3), 'south_gate_sign.png', 38)
    render_view(sc, 'gate_cam3', (-28, 8.5, 28), (-28.1, 5.0, -1.2), 'south_gate_emblem.png', 40)
    # Clean objects before next model

    # 2) North Zhuoyue Building
    sc = reset_empty_scene()
    zb = build_north_zhuoyue()
    emit_builder_to_blender(zb)
    export_glb('imu-north-zhuoyue.glb')
    render_view(sc, 'nzy_cam1', (72, 42, 118), (0, 24, -6), 'north_zhuoyue_3q.png', 36)
    render_view(sc, 'nzy_cam2', (0, 36, 54), (0, 44.5, 0), 'north_zhuoyue_crown.png', 40)
    render_view(sc, 'nzy_cam3', (34, 14, 62), (0, 12, 4), 'north_zhuoyue_stairs.png', 34)
    render_view(sc, 'nzy_cam4', (0, 11, 34), (0, 11, 2), 'north_zhuoyue_arch_front.png', 38)

    # 3) North Gym
    sc = reset_empty_scene()
    bb = build_north_gym()
    emit_builder_to_blender(bb)
    export_glb('imu-north-gym.glb')
    render_view(sc, 'gym_cam1', (128, 88, 110), (4, 12, 2), 'north_gym_3q.png', 38)
    render_view(sc, 'gym_cam2', (95, 24, 58), (26, 14, 12), 'north_gym_glassbox.png', 38)

    # 4) North Library
    sc = reset_empty_scene()
    lb = build_north_library()
    emit_builder_to_blender(lb)
    export_glb('imu-north-library.glb')
    # Library centered local coords: span X in [-11.7-25.45, 62.6-25.45] = [-37.15, +37.15]
    render_view(sc, 'lib_cam1', (58, 26, 74), (0, 11, 0), 'north_library_3q.png', 36)
    render_view(sc, 'lib_cam2', (-28, 15, 52), (-29, 12, 4), 'north_library_left.png', 38)
    render_view(sc, 'lib_cam3', (32, 14, 46), (30, 10, 8), 'north_library_right.png', 36)

    print('ALL FOUR MODELS BUILT & EXPORTED SUCCESSFULLY.')


if __name__ == '__main__':
    main()
