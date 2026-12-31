# Blender 5.3 headless builder for IMU South Campus 图书馆 & 艺术楼 (v2)
import bpy, math, os
from math import sin, cos, pi, radians
from mathutils import Vector

OUT_DIR = r'D:\A内蒙古大学\2027新年烟花\assets\models'
os.makedirs(OUT_DIR, exist_ok=True)
TMP_DIR = os.path.join(os.environ['TEMP'], 'imu-models-preview')
os.makedirs(TMP_DIR, exist_ok=True)

PALETTE = {
    'sideWallMat': (0.42, 0.14, 0.11, 1),
    'brickTrimMat': (0.44, 0.15, 0.12, 1),
    'latticeRustMat': (0.30, 0.10, 0.08, 1),
    'wingWallMat': (0.40, 0.14, 0.12, 1),
    'curtainMat': (0.24, 0.40, 0.48, 1),
    'lobbyGlassMat': (0.15, 0.28, 0.34, 1),
    'stoneCream': (0.78, 0.74, 0.66, 1),
    'stoneBeige': (0.80, 0.74, 0.60, 1),
    'stoneDark': (0.20, 0.20, 0.23, 1),
    'stoneCurb': (0.55, 0.53, 0.48, 1),
    'roofMat': (0.20, 0.21, 0.24, 1),
    'roofLightGreyMat': (0.46, 0.48, 0.50, 1),
    'steelMat': (0.80, 0.82, 0.86, 1),
    'ledStripMat': (1.0, 0.80, 0.45, 1),
    'ledCoolMat': (0.88, 0.95, 1.0, 1),
    'plazaMat': (0.68, 0.65, 0.59, 1),
    'windowBlueMat': (0.12, 0.24, 0.32, 1),
    'bannerMat': (0.72, 0.08, 0.14, 1),
    'hedgeMat': (0.15, 0.32, 0.18, 1),
    'goldRingMat': (0.85, 0.68, 0.28, 1),
}

CUBE_V = [
    (-0.5,-0.5,-0.5), (0.5,-0.5,-0.5), (0.5,0.5,-0.5), (-0.5,0.5,-0.5),
    (-0.5,-0.5, 0.5), (0.5,-0.5, 0.5), (0.5,0.5, 0.5), (-0.5,0.5, 0.5),
]
CUBE_F = [(0,3,2,1), (4,5,6,7), (0,1,5,4), (1,2,6,5), (2,3,7,6), (3,0,4,7)]

class Builder:
    def __init__(self, name):
        self.name = name
        self.buckets = {}

    def _bucket(self, mat):
        if mat not in self.buckets:
            self.buckets[mat] = [[], [], []]
        return self.buckets[mat]

    def add_geom(self, verts, faces, face_uvs, mat):
        vs, fs, us = self._bucket(mat)
        off = len(vs)
        vs.extend(verts)
        for f, uvs in zip(faces, face_uvs):
            fs.append(tuple(off + i for i in f))
            us.append(uvs)

    def box(self, w, d, h, cx, cy, z0, mat, tw=14.0, th=15.2, rz=0.0):
        verts = []
        cr, sr = cos(rz), sin(rz)
        zc = z0 + h / 2.0
        for vx, vy, vz in CUBE_V:
            lx, ly = vx * w, vy * d
            verts.append((cx + lx*cr - ly*sr, cy + lx*sr + ly*cr, zc + vz*h))
        face_dims = [(w, d), (w, d), (w, h), (d, h), (w, h), (d, h)]
        face_uvs = []
        for f, (du, dv) in zip(CUBE_F, face_dims):
            face_uvs.append([(0, 0), (du/tw, 0), (du/tw, -dv/th), (0, -dv/th)])
        self.add_geom(verts, CUBE_F, face_uvs, mat)

    def scene_box(self, w_dx, d_dz, h, dx_c, dz_c, z0, mat, tw=14.0, th=15.2, rz_b=0.0):
        self.box(w_dx, d_dz, h, dx_c, -dz_c, z0, mat, tw, th, rz_b)

    def cylinder(self, r, h, cx, cy, z0, mat, segs=32, tw=16.0, th=15.2, r_top=None, cap=True):
        rt = r if r_top is None else r_top
        verts, faces, fuv = [], [], []
        for i in range(segs):
            a0 = 2*pi*i/segs; a1 = 2*pi*(i+1)/segs
            p0 = (cx + r*cos(a0), cy + r*sin(a0))
            p1 = (cx + r*cos(a1), cy + r*sin(a1))
            q0 = (cx + rt*cos(a0), cy + rt*sin(a0))
            q1 = (cx + rt*cos(a1), cy + rt*sin(a1))
            u0 = (a0*r)/tw; u1 = (a1*r)/tw
            v1 = -(z0 + h)/th; v0 = -z0/th
            base = len(verts)
            verts.extend([(p0[0],p0[1],z0), (p1[0],p1[1],z0), (q1[0],q1[1],z0+h), (q0[0],q0[1],z0+h)])
            faces.append((base, base+1, base+2, base+3))
            fuv.append([(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
        if cap:
            center_idx = len(verts)
            verts.append((cx, cy, z0 + h))
            ring_start = len(verts)
            for i in range(segs):
                a = 2*pi*i/segs
                verts.append((cx + rt*cos(a), cy + rt*sin(a), z0 + h))
            for i in range(segs):
                i1, i2 = i, (i + 1) % segs
                faces.append((center_idx, ring_start + i1, ring_start + i2))
                fuv.append([
                    (0, 0),
                    (rt*cos(2*pi*i1/segs)/tw, -rt*sin(2*pi*i1/segs)/th),
                    (rt*cos(2*pi*i2/segs)/tw, -rt*sin(2*pi*i2/segs)/th),
                ])
        self.add_geom(verts, faces, fuv, mat)

    def annular_sector(self, r0, r1, t0_deg, t1_deg, z0, z1, segs, mat, tw=16.0, th=15.2, cx_dx=0.0, cz_dz=0.0):
        verts, faces, fuv = [], [], []
        def P(r, t, z):
            return (cx_dx + r*cos(t), -(cz_dz + r*sin(t)), z)
        for s in range(segs):
            ta = t0_deg + (t1_deg - t0_deg)*s/segs
            tb = t0_deg + (t1_deg - t0_deg)*(s+1)/segs
            a, b = radians(ta), radians(tb)
            oa_b, ob_b = P(r1,a,z0), P(r1,b,z0)
            oa_t, ob_t = P(r1,a,z1), P(r1,b,z1)
            ia_b, ib_b = P(r0,a,z0), P(r0,b,z0)
            ia_t, ib_t = P(r0,a,z1), P(r0,b,z1)
            arc_u0 = (r1*a)/tw; arc_u1 = (r1*b)/tw
            base = len(verts)
            verts.extend([ob_b, oa_b, oa_t, ob_t]); faces.append((base,base+1,base+2,base+3))
            fuv.append([(arc_u1,-z0/th),(arc_u0,-z0/th),(arc_u0,-z1/th),(arc_u1,-z1/th)])
            base = len(verts)
            verts.extend([ia_b, ib_b, ib_t, ia_t]); faces.append((base,base+1,base+2,base+3))
            fuv.append([(arc_u0,-z0/th),(arc_u1,-z0/th),(arc_u1,-z1/th),(arc_u0,-z1/th)])
            base = len(verts)
            verts.extend([oa_t, ia_t, ib_t, ob_t]); faces.append((base,base+1,base+2,base+3))
            fuv.append([(0,0),(0.2,0),(0.2,0.2),(0,0.2)])
            base = len(verts)
            verts.extend([ob_b, ib_b, ia_b, oa_b]); faces.append((base,base+1,base+2,base+3))
            fuv.append([(0,0),(0.2,0),(0.2,0.2),(0,0.2)])
        for tdeg, flip in [(t0_deg, False), (t1_deg, True)]:
            t = radians(tdeg)
            pts = [P(r0,t,z0), P(r1,t,z0), P(r1,t,z1), P(r0,t,z1)]
            order = (0,1,2,3) if flip else (3,2,1,0)
            base = len(verts)
            verts.extend([pts[i] for i in order])
            faces.append((base,base+1,base+2,base+3))
            fuv.append([(0,0),(1,0),(1,1),(0,1)])
        self.add_geom(verts, faces, fuv, mat)

    def flat_ring_sector(self, r0, r1, t0_deg, t1_deg, z, segs, mat, cx_dx=0.0, cz_dz=0.0):
        self.annular_sector(r0, r1, t0_deg, t1_deg, z, z + 0.06, segs, mat, cx_dx=cx_dx, cz_dz=cz_dz)

    def lattice_grid(self, cx, cy, z0, w, h, mat='latticeRustMat', rz=0.0, depth_y=-0.18):
        # 3D square geometric lattice with stepped fret hooks (Mongolian huiwen style)
        bar = 0.10
        cr, sr = cos(rz), sin(rz)
        def lbox(lx, lz_c, bw, bh):
            px, py = lx, depth_y
            rx, ry = px*cr - py*sr, px*sr + py*cr
            self.box(bw, bar*1.3, bh, cx + rx, cy + ry, lz_c - bh/2.0, mat, rz=rz)
        lbox(0, z0 + bar/2, w, bar)
        lbox(0, z0 + h - bar/2, w, bar)
        lbox(-w/2 + bar/2, z0 + h/2, bar, h)
        lbox(w/2 - bar/2, z0 + h/2, bar, h)
        # central vertical spine & stepped Greek-key/huiwen hooks in 2 rows
        lbox(0, z0 + h/2, bar*0.85, h - 2*bar)
        for row_z in (z0 + h*0.26, z0 + h*0.74):
            rh = h * 0.36
            for side in (-1, 1):
                ox = side * w * 0.24
                sw = w * 0.38
                lbox(ox, row_z + rh/2, sw, bar*0.75)
                lbox(ox, row_z - rh/2, sw, bar*0.75)
                lbox(ox + side*(sw/2 - bar*0.35), row_z, bar*0.75, rh)
                # inner L hook
                lbox(ox - side*sw*0.18, row_z, bar*0.7, rh*0.55)
                lbox(ox - side*sw*0.06, row_z + rh*0.27, sw*0.45, bar*0.65)

    def build_scene_objects(self, scene_coll):
        objs = []
        for mat_name, (vs, fs, us) in self.buckets.items():
            mesh = bpy.data.meshes.new(f'{self.name}_{mat_name}')
            mesh.from_pydata(vs, [], fs)
            uv_layer = mesh.uv_layers.new(name='UVMap')
            flat_uv = []
            for fuv in us:
                for uv in fuv: flat_uv.extend(uv)
            uv_layer.data.foreach_set('uv', flat_uv)
            mesh.update()
            for p in mesh.polygons: p.use_smooth = False
            mat = bpy.data.materials.get(mat_name)
            if mat is None:
                mat = bpy.data.materials.new(mat_name)
                rgba = PALETTE.get(mat_name, (0.5,0.5,0.5,1))
                mat.diffuse_color = rgba
                mat.use_nodes = True
                bsdf = mat.node_tree.nodes.get('Principled BSDF')
                if bsdf:
                    bsdf.inputs['Base Color'].default_value = rgba
                    bsdf.inputs['Roughness'].default_value = 0.8
            mesh.materials.append(mat)
            obj = bpy.data.objects.new(f'{self.name}_{mat_name}', mesh)
            scene_coll.objects.link(obj)
            objs.append(obj)
        return objs

# =========================================================================
# 1) 图书馆 — local: front plane Y=0 facing -Y, body toward +Y, X lateral, Z up
#    Layout verified from lib_ang.jpg & lib_close.jpg:
#      outer end brick piers |X| 31.2..35
#      side brick bays |X| 21.2..31.2 (4 slit windows + 2x4 lattice grilles)
#      glass towers at X = -15.8 (top 32.6m, front Y=-2.0) and +15.8 (top 35.0m, front Y=-2.5)
#      central bay X -12.2..12.2: clerestory, 9 slit windows w/ stone lintels, 2 rows x 10 square lattice grilles,
#      sign frieze Z 10.15..12.0 (Three.js golden 蒙文+图书馆 plane at local (0, 11.08, +0.18)),
#      flat canopy Z 8.8..9.55 (top grey stone + dark fascia), dark square columns, glass entrance lobby
# =========================================================================
def build_library():
    b = Builder('library')
    # Forecourt apron & 6 shallow steps
    b.box(84, 20, 0.05, 0, -9.5, 0.0, 'plazaMat', 8, 8)
    for s in range(6):
        yf = -7.2 + s*1.05
        yb = 1.0
        b.box(69.5 - s*0.4, yb - yf, (s+1)*0.15, 0, (yf+yb)/2.0, 0.0, 'stoneCream', 8, 8)
    b.box(70.8, 85.0, 0.9, 0, 41.5, 0.0, 'stoneCream', 8, 8)

    # Body massing (front starts behind custom facade at Y=1.8)
    b.box(69.2, 38.2, 26.4, 0, 20.9, 0.9, 'sideWallMat', 11.4, 12.3)      # Y 1.8..40, top 27.3
    b.box(69.8, 38.6, 0.45, 0, 20.9, 27.3, 'stoneCream', 8, 8)
    b.box(67.5, 37.0, 0.3, 0, 20.9, 27.7, 'roofMat', 10, 10)
    # Central raised brick parapet cap above roof (visible center step on skyline)
    b.box(28.0, 26.0, 1.3, 0, 16.0, 27.5, 'brickTrimMat')
    b.box(28.4, 26.4, 0.3, 0, 16.0, 28.8, 'stoneCream', 8, 8)
    # Skylights
    for sx in (-11, 11):
        b.box(8.5, 24, 1.1, sx, 22, 28.0, 'curtainMat', 6, 12)
    # Stepped rear wings (lib_north.jpg)
    b.box(35.0, 44.0, 30.4, -17.5, 62.0, 0.9, 'sideWallMat', 11.4, 12.3)  # Y 40..84, top 31.3
    b.box(35.6, 44.5, 0.5, -17.5, 62.0, 31.25, 'stoneCream', 8, 8)
    b.box(34.0, 43.0, 0.3, -17.5, 62.0, 31.72, 'roofMat', 10, 10)
    b.box(35.0, 40.0, 27.2, 17.5, 60.0, 0.9, 'sideWallMat', 11.4, 12.3)   # Y 40..80, top 28.1
    b.box(35.6, 40.5, 0.5, 17.5, 60.0, 28.05, 'stoneCream', 8, 8)
    b.box(34.0, 39.0, 0.3, 17.5, 60.0, 28.52, 'roofMat', 10, 10)

    # Cream floor bands & vertical brick fins on outer sides / rear
    for zband in (5.0, 9.2, 13.4, 17.6, 21.8, 26.0):
        b.box(0.4, 84.0, 0.36, -34.75, 42.0, zband, 'stoneCream', 8, 8)
        b.box(0.4, 80.0, 0.36, 34.75, 40.0, zband, 'stoneCream', 8, 8)
        b.box(35.2, 0.4, 0.36, -17.5, 84.05, zband, 'stoneCream', 8, 8)
        b.box(35.2, 0.4, 0.36, 17.5, 80.05, zband, 'stoneCream', 8, 8)
    b.box(0.4, 44.0, 0.36, -34.75, 62.0, 30.0, 'stoneCream', 8, 8)
    for k in range(19):
        yy = 2.5 + k*4.4
        b.box(0.32, 0.7, 25.6, -34.85, yy, 0.9, 'brickTrimMat')
        b.box(0.32, 0.7, 25.6, 34.85, yy, 0.9, 'brickTrimMat')

    # Outer end brick piers (|X| 31.2..35) with subtle horizontal cream lines & vertical groove lines
    for sx in (-1, 1):
        cx = sx * 33.1
        b.box(3.8, 1.8, 26.4, cx, 0.8, 0.9, 'brickTrimMat')
        for zband in (5.0, 9.2, 13.4, 17.6, 21.8, 25.6):
            b.box(3.85, 0.26, 0.32, cx, -0.08, zband, 'stoneCream', 8, 8)
        b.box(0.45, 0.3, 25.8, sx*35.0, -0.05, 0.9, 'stoneBeige')

    # Side brick bays (|X| 21.2..31.2 -> center ±26.2, width 10.0)
    for sx in (-1, 1):
        cx = sx * 26.2
        b.box(10.0, 1.8, 26.4, cx, 0.85, 0.9, 'brickTrimMat')  # front face at Y = -0.05
        # 4 upper slit windows Z 18.4..24.9 with stone lintels & reveals
        for k in range(4):
            wx = cx + (k - 1.5) * 2.35
            b.box(1.15, 0.24, 6.5, wx, -0.08, 18.4, 'windowBlueMat')
            b.box(1.46, 0.32, 0.30, wx, -0.12, 24.9, 'stoneCream', 8, 8)  # grey-cream lintel cap
            b.box(0.14, 0.28, 6.6, wx - 0.66, -0.10, 18.3, 'stoneBeige')
            b.box(0.14, 0.28, 6.6, wx + 0.66, -0.10, 18.3, 'stoneBeige')
        # 2 rows x 4 square lattice grilles (Z 12.4..14.4 & 15.2..17.2) over dark glass
        b.box(9.0, 0.14, 5.3, cx, -0.04, 12.2, 'lobbyGlassMat')
        for row_z in (12.35, 15.15):
            for k in range(4):
                wx = cx + (k - 1.5) * 2.35
                b.lattice_grid(wx, -0.17, row_z, 1.95, 2.05, depth_y=0.0)
        # Ground floor 4 dark glass bays with brick piers below canopy level
        for k in range(4):
            wx = cx + (k - 1.5) * 2.35
            b.box(1.55, 0.2, 6.4, wx, -0.06, 1.2, 'windowBlueMat')
        b.box(9.6, 0.3, 0.4, cx, -0.1, 11.5, 'stoneBeige', 8, 8)
        b.box(9.8, 0.3, 0.35, cx, -0.1, 25.3, 'stoneCream', 8, 8)

    # Two glass curtain-wall towers at X = -15.8 (top 32.6m, front Y=-2.0) and +15.8 (top 35.0m, front Y=-2.5)
    for tx, ty_front, th_top in [(-15.8, -2.0, 32.6), (15.8, -2.5, 35.0)]:
        d_t = 1.8 - ty_front
        cy = (ty_front + 1.8) / 2.0
        h_t = th_top - 0.9
        b.box(6.8, d_t, h_t, tx, cy, 0.9, 'curtainMat', 6.8, 13.6)
        z = 4.2
        while z < th_top - 0.6:
            b.box(6.86, 0.10, 0.10, tx, ty_front - 0.04, z, 'steelMat')
            z += 3.4
        for dxm in (-2.25, 0.0, 2.25):
            b.box(0.10, 0.10, h_t, tx + dxm, ty_front - 0.04, 0.9, 'steelMat')
        b.box(7.2, d_t + 0.4, 0.42, tx, cy, th_top - 0.05, 'stoneDark', 8, 8)
        b.box(0.42, d_t + 0.2, h_t, tx - 3.5, cy, 0.9, 'brickTrimMat')
        b.box(0.42, d_t + 0.2, h_t, tx + 3.5, cy, 0.9, 'brickTrimMat')

    # Central brick bay X -12.2..12.2 (width 24.4)
    b.box(24.4, 1.8, 26.4, 0, 0.85, 0.9, 'brickTrimMat')  # front Y = -0.05
    # Clerestory glass strip Z 25.7..26.7
    b.box(23.6, 0.22, 1.0, 0, -0.06, 25.7, 'curtainMat', 8, 10)
    # 9 tall slit windows Z 18.4..24.9 with light stone lintels (lib_close.jpg)
    for i in range(9):
        wx = (i - 4) * 2.5
        b.box(1.25, 0.26, 6.5, wx, -0.09, 18.4, 'windowBlueMat')
        b.box(1.62, 0.34, 0.32, wx, -0.14, 24.9, 'stoneCream', 8, 8)
        b.box(0.14, 0.30, 6.6, wx - 0.72, -0.11, 18.3, 'stoneBeige')
        b.box(0.14, 0.30, 6.6, wx + 0.72, -0.11, 18.3, 'stoneBeige')
        b.box(1.5, 0.3, 0.18, wx, -0.12, 18.24, 'stoneBeige')
    # 2 rows of 10 square lattice grilles (Z 12.4 & 15.15) — covers X -11.25..11.25
    b.box(23.4, 0.14, 5.3, 0, -0.04, 12.2, 'lobbyGlassMat')
    for row_z in (12.35, 15.15):
        for i in range(10):
            wx = (i - 4.5) * 2.34
            b.lattice_grid(wx, -0.17, row_z, 1.98, 2.05, depth_y=0.0)
    # Golden sign frieze band Z 10.15..12.0 (Three.js plane sits at local y=11.08, z=+0.18 -> Blender Y=-0.18)
    b.box(23.6, 0.24, 1.85, 0, -0.06, 10.15, 'brickTrimMat')
    # Canopy (Z 8.8..9.55): grey top slab + dark front fascia, depth 2.8m projecting to Y=-2.7
    b.box(23.6, 2.9, 0.75, 0, -1.25, 8.8, 'stoneDark', 8, 8)
    b.box(24.0, 3.0, 0.18, 0, -1.25, 9.55, 'stoneCurb', 8, 8)
    b.box(23.0, 0.14, 0.12, 0, -2.68, 8.78, 'ledStripMat')
    # Two dark square entrance columns (lib_close.jpg dark piers) + glass lobby doors behind
    for sx in (-1, 1):
        b.box(1.25, 1.25, 7.9, sx*8.4, -0.65, 0.9, 'stoneDark')
    b.box(23.4, 0.24, 7.9, 0, 0.15, 0.9, 'lobbyGlassMat')
    for k in range(13):
        mx = -10.8 + k*1.8
        b.box(0.12, 0.26, 7.9, mx, 0.0, 0.9, 'steelMat')
    b.box(23.4, 0.26, 0.14, 0, 0.0, 5.0, 'steelMat')
    b.box(23.4, 0.26, 0.14, 0, 0.0, 8.2, 'steelMat')
    # Top front parapet cream coping across wings
    b.box(70.8, 1.9, 0.4, 0, 0.8, 27.3, 'stoneCream', 8, 8)

    # West elliptical colonnade rotunda (attached to rear Y=80, bulging +Y to Y=120 -> world west)
    cx, cy = 5.0, 80.0
    Rx, Ry = 28.0, 40.0
    segs_arc = 36
    verts, faces, fuv = [], [], []
    Rx_in, Ry_in = 23.5, 34.5
    for i in range(segs_arc):
        a0 = pi*i/segs_arc; a1 = pi*(i+1)/segs_arc
        p0 = (cx + Rx_in*cos(a0), cy + Ry_in*sin(a0))
        p1 = (cx + Rx_in*cos(a1), cy + Ry_in*sin(a1))
        base = len(verts)
        verts.extend([(p0[0],p0[1],0.9),(p1[0],p1[1],0.9),(p1[0],p1[1],16.2),(p0[0],p0[1],16.2)])
        faces.append((base,base+1,base+2,base+3))
        fuv.append([(i*0.6,0),((i+1)*0.6,0),((i+1)*0.6,-1),(i*0.6,-1)])
    b.add_geom(verts, faces, fuv, 'lobbyGlassMat')
    N = 29
    for k in range(N):
        a = pi * k / (N-1)
        px = cx + Rx*cos(a); py = cy + Ry*sin(a)
        tang = math.atan2(Ry*cos(a), -Rx*sin(a))
        b.box(1.05, 1.25, 14.5, px, py, 0.9, 'brickTrimMat', rz=tang)
        b.box(1.35, 1.55, 0.45, px, py, 0.9, 'stoneBeige', rz=tang)
    for k in range(N-1):
        a0 = pi * k / (N-1); a1 = pi * (k+1) / (N-1); am = (a0+a1)/2
        x0, y0 = cx + Rx*cos(a0), cy + Ry*sin(a0)
        x1, y1 = cx + Rx*cos(a1), cy + Ry*sin(a1)
        seg_len = math.hypot(x1-x0, y1-y0) + 0.35
        ang = math.atan2(y1-y0, x1-x0)
        xm, ym = (x0+x1)/2, (y0+y1)/2
        nx, ny = cos(am), sin(am)
        b.box(seg_len, 2.6, 0.55, xm, ym, 14.35, 'stoneCream', rz=ang)
        fx, fy = xm + nx*1.25, ym + ny*1.25
        b.lattice_grid(fx, fy, 14.95, seg_len*0.88, 1.5, rz=ang, depth_y=0.0)
        b.box(seg_len, 2.9, 0.75, xm, ym, 16.5, 'stoneCream', rz=ang)
        b.box(seg_len, 3.3, 0.25, xm, ym, 17.25, 'stoneCurb', rz=ang)
        lx, ly = xm - nx*1.15, ym - ny*1.15
        b.box(seg_len*0.92, 0.16, 0.14, lx, ly, 14.3, 'ledStripMat', rz=ang)
        rx_in = cx + (Rx_in-0.5)*cos(am); ry_in = cy + (Ry_in-0.5)*sin(am)
        rlen = math.hypot(xm-rx_in, ym-ry_in)
        rang = math.atan2(ym-ry_in, xm-rx_in)
        b.box(rlen + 2.4, seg_len + 0.2, 0.45, (xm+rx_in)/2, (ym+ry_in)/2, 16.45, 'roofMat', rz=rang)
    # Inner roof half disc (fan, upward normal +Z in Blender XY CCW)
    verts = [(cx, cy, 16.5)]
    for i in range(37):
        a = pi*i/36
        verts.append((cx + Rx_in*cos(a), cy + Ry_in*sin(a), 16.5))
    faces = [(0, i+2, i+1) for i in range(36)]  # note y flipped? here direct Blender XY a CCW -> (0, i+1, i+2) is +Z; verify: at a0=0 p1=(R,0), p2~(R,-eps)? a increasing gives y+ -> (p1-p0)=(R,0), (p2-p1) ~ (0, +dy) -> cross +Z! Use (0, i+1, i+2)
    faces = [(0, i+1, i+2) for i in range(36)]
    fuv = [[(0,0),(0.3,0),(0.3,0.3)] for _ in range(36)]
    b.add_geom(verts, faces, fuv, 'roofLightGreyMat')
    b.cylinder(10.5, 1.5, cx, cy + 13.0, 16.9, 'curtainMat', segs=32, tw=8, th=8)
    b.cylinder(10.9, 0.3, cx, cy + 13.0, 18.4, 'stoneDark', segs=32)
    for k in range(N):
        a = pi * k / (N-1)
        px = cx + (Rx-1.5)*cos(a); py = cy + (Ry-1.5)*sin(a)
        b.box(4.5, 4.5, 0.9, px, py, 0.0, 'stoneCream')
    b.box(49, 3.0, 0.9, cx, 80, 0.0, 'stoneCream')

    return b.build_scene_objects(bpy.context.scene.collection)

# =========================================================================
# 2) 艺术楼 — local (dx, dz) scene offsets around courtyard center (80, 197)
# =========================================================================
def build_art():
    b = Builder('art')
    T0, T1 = -126.0, 126.0

    b.cylinder(28.6, 0.06, 0, 0, 0.0, 'plazaMat', segs=72, tw=8, th=8)
    b.flat_ring_sector(12.0, 12.55, 0, 360, 0.06, 72, 'stoneCurb')
    b.flat_ring_sector(25.6, 26.15, 0, 360, 0.06, 72, 'stoneCurb')

    N_COL = 64
    R_COL = 30.6   # columns stand on courtyard side (smaller radius)
    R_GLASS = 33.0 # glass curtain wall behind colonnade & balconies
    for i in range(N_COL + 1):
        t = T0 + (T1 - T0) * i / N_COL
        a = radians(t)
        dx, dz = R_COL*cos(a), R_COL*sin(a)
        phi = -a
        b.box(1.05, 1.25, 18.4, dx, -dz, 0.0, 'brickTrimMat', rz=phi + pi/2)
        b.box(1.3, 1.45, 0.5, dx, -dz, 0.0, 'stoneBeige', rz=phi + pi/2)
        b.box(1.25, 1.4, 0.4, dx, -dz, 18.0, 'stoneBeige', rz=phi + pi/2)

    # Glass curtain wall BEHIND columns (r=32.7..33.0) + studio backing wall separated by 0.4m air gap (r=33.4..34.6) -> no z-fighting
    b.annular_sector(R_GLASS - 0.3, R_GLASS, T0, T1, 0.2, 19.0, 72, 'curtainMat', tw=6.5, th=11.0)
    b.annular_sector(R_GLASS + 0.4, R_GLASS + 1.6, T0, T1, 0.0, 19.2, 72, 'sideWallMat', tw=11.4, th=12.3)

    # Balcony walkway rings bridging columns to glass + steel railings at inner edge between columns
    for zb in (4.8, 9.4, 14.0):
        b.annular_sector(R_COL - 0.1, R_GLASS - 0.2, T0, T1, zb, zb + 0.26, 72, 'stoneCream')
        b.annular_sector(R_COL + 0.05, R_COL + 0.18, T0, T1, zb + 0.26, zb + 1.05, 72, 'steelMat')

    b.annular_sector(R_COL - 1.0, R_GLASS + 0.8, T0, T1, 18.4, 20.1, 72, 'brickTrimMat')
    b.annular_sector(R_COL - 1.2, R_GLASS + 1.0, T0, T1, 20.1, 20.42, 72, 'stoneCream')
    b.annular_sector(R_COL - 0.4, R_GLASS + 0.6, T0, T1, 19.2, 19.65, 72, 'roofMat')

    for k in range(64):
        t = T0 + (T1 - T0) * (k + 0.5) / 64
        a = radians(t)
        rm = 28.9
        b.box(8.8, 0.34, 0.52, rm*cos(a), -rm*sin(a), 19.55, 'brickTrimMat', rz=-a)

    for i in range(3, N_COL - 2, 5):
        t = T0 + (T1 - T0) * (i + 0.5) / N_COL
        a = radians(t)
        dx, dz = (R_COL - 0.72)*cos(a), (R_COL - 0.72)*sin(a)
        b.box(1.5, 0.08, 5.6, dx, -dz, 8.2, 'bannerMat', tw=1.5, th=5.6, rz=-a + pi/2)

    # Inner courtyard main entrance on inner glass face (R_GLASS) facing plaza center (-dx)
    b.scene_box(0.4, 5.2, 4.6, R_GLASS - 0.25, 0.0, 0.1, 'lobbyGlassMat')
    b.scene_box(3.6, 7.2, 0.6, R_GLASS - 2.2, 0.0, 5.0, 'stoneDark')
    b.scene_box(0.18, 6.8, 0.16, R_GLASS - 3.9, 0.0, 4.92, 'ledCoolMat')

    # Taller curved fin wall on north-east outer arc (局部6层22m)
    Ft0, Ft1 = -98.0, -42.0
    b.annular_sector(R_COL + 1.2, R_COL + 3.2, Ft0, Ft1, 0.0, 22.0, 28, 'brickTrimMat')
    b.annular_sector(R_COL + 1.0, R_COL + 3.5, Ft0, Ft1, 22.0, 22.4, 28, 'stoneCream')
    for k in range(15):
        t = Ft0 + (Ft1 - Ft0)*k/14
        a = radians(t)
        b.scene_box(3.6, 0.65, 21.5, (R_COL+2.6)*cos(a), (R_COL+2.6)*sin(a), 0.0, 'brickTrimMat', rz_b=-a)

    def studio_block(dx_c, dz_c, wx, wz, h):
        b.scene_box(wx, wz, h, dx_c, dz_c, 0.0, 'brickTrimMat')
        for (z0, bh) in [(3.1, 2.5), (8.1, 2.5), (13.1, 2.5)]:
            if z0 + bh > h - 1.2: continue
            b.scene_box(wx + 0.12, 0.16, bh, dx_c, dz_c - wz/2 - 0.02, z0, 'curtainMat', tw=5.2, th=10.0)
            b.scene_box(wx + 0.12, 0.16, bh, dx_c, dz_c + wz/2 + 0.02, z0, 'curtainMat', tw=5.2, th=10.0)
            b.scene_box(0.16, wz + 0.12, bh, dx_c - wx/2 - 0.02, dz_c, z0, 'curtainMat', tw=5.2, th=10.0)
            b.scene_box(0.16, wz + 0.12, bh, dx_c + wx/2 + 0.02, dz_c, z0, 'curtainMat', tw=5.2, th=10.0)
        nx = max(2, int(round(wx / 4.5)))
        for k in range(nx + 1):
            px = dx_c - wx/2 + wx*k/nx
            b.scene_box(0.55, 0.28, h - 1.4, px, dz_c - wz/2 - 0.1, 0.0, 'brickTrimMat')
            b.scene_box(0.55, 0.28, h - 1.4, px, dz_c + wz/2 + 0.1, 0.0, 'brickTrimMat')
        nz = max(2, int(round(wz / 4.5)))
        for k in range(nz + 1):
            pz = dz_c - wz/2 + wz*k/nz
            b.scene_box(0.28, 0.55, h - 1.4, dx_c - wx/2 - 0.1, pz, 0.0, 'brickTrimMat')
            b.scene_box(0.28, 0.55, h - 1.4, dx_c + wx/2 + 0.1, pz, 0.0, 'brickTrimMat')
        b.scene_box(wx + 0.5, wz + 0.5, 0.36, dx_c, dz_c, h, 'stoneCream')
        b.scene_box(wx - 1.2, wz - 1.2, 0.2, dx_c, dz_c, h + 0.36, 'roofMat')
        nsky = max(1, int(wx / 26))
        for s in range(nsky):
            sx = dx_c - wx/2 + wx*(s+0.5)/nsky
            if wz > 18:
                b.scene_box(min(9.0, wx*0.3), 3.4, 1.1, sx, dz_c, h + 0.5, 'curtainMat', tw=6, th=12)

    studio_block(25.5, -54.0, 107.0, 22.0, 19.0)
    b.scene_box(10.0, 9.0, 1.6, -20.0, -38.0, 18.8, 'curtainMat', tw=6, th=12)
    b.scene_box(10.6, 9.6, 0.25, -20.0, -38.0, 20.35, 'stoneDark')

    studio_block(49.0, -44.0, 14.0, 36.0, 18.5)
    studio_block(49.0, 44.0, 14.0, 36.0, 18.5)
    for dzg in (-19.0, 19.0):
        b.scene_box(14.0, 16.0, 9.5, 49.0, dzg, 9.0, 'brickTrimMat')
        b.scene_box(14.1, 16.1, 2.2, 49.0, dzg, 12.2, 'curtainMat', tw=5.2, th=10.0)

    studio_block(76.0, 0.0, 40.0, 14.0, 18.5)
    studio_block(76.0, 44.0, 40.0, 12.0, 18.5)
    studio_block(104.0, 0.0, 16.0, 134.0, 20.5)
    studio_block(31.0, 61.0, 118.0, 22.0, 18.5)
    b.scene_box(10.0, 9.0, 1.5, -19.0, 44.0, 18.4, 'curtainMat', tw=6, th=12)
    b.scene_box(10.6, 9.6, 0.25, -19.0, 44.0, 19.85, 'stoneDark')

    for (px, pz) in [(76.0, -25.0), (76.0, 23.0)]:
        b.scene_box(12.0, 12.0, 0.45, px, pz, 0.0, 'stoneCurb')
        b.scene_box(10.8, 10.8, 0.9, px, pz, 0.2, 'hedgeMat')

    b.scene_box(25.0, 35.0, 0.06, -30.0, 0.0, 0.0, 'plazaMat')
    for sgn in (-1, 1):
        b.scene_box(17.0, 1.2, 4.4, -31.0, sgn*17.5, 0.0, 'brickTrimMat')
        b.scene_box(17.4, 1.45, 0.32, -31.0, sgn*17.5, 4.4, 'stoneCream')
        b.scene_box(16.5, 0.12, 0.14, -31.0, sgn*16.85, 4.12, 'ledStripMat')
        b.scene_box(18.0, 3.2, 1.1, -31.0, sgn*21.2, 0.0, 'hedgeMat')

    return b.build_scene_objects(bpy.context.scene.collection)

def setup_workbench_and_render(scene, objs, views, prefix):
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'MATERIAL'
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = 'BOTH'
    scene.display.shading.show_shadows = True
    scene.view_settings.view_transform = 'Standard'
    scene.render.resolution_x = 960
    scene.render.resolution_y = 640
    scene.render.resolution_percentage = 100
    cam_data = bpy.data.cameras.new('PreviewCam_' + prefix)
    cam = bpy.data.objects.new('PreviewCam_' + prefix, cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam_data.clip_end = 5000
    for name, loc, target, lens in views:
        cam.location = Vector(loc)
        direction = Vector(target) - Vector(loc)
        cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        cam_data.lens = lens
        scene.render.filepath = os.path.join(TMP_DIR, f'{prefix}_{name}.png')
        bpy.ops.render.render(write_still=True)
        print('RENDERED', scene.render.filepath)

# --- Library ---
bpy.ops.wm.read_factory_settings(use_empty=True)
lib_coll = bpy.context.scene.collection
lib_objs = build_library()
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT_DIR, 'imu-library.glb'),
    export_format='GLB', use_selection=False, export_apply=True, export_yup=True,
)
print('EXPORTED library glb')
setup_workbench_and_render(bpy.context.scene, lib_objs, [
    ('front', (0, -115, 28), (0, 20, 14), 42),
    ('angle', (72, -100, 46), (0, 26, 14), 38),
], 'lib2')

# --- Art building ---
bpy.ops.wm.read_factory_settings(use_empty=True)
art_objs = build_art()
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT_DIR, 'imu-art-building.glb'),
    export_format='GLB', use_selection=False, export_apply=True, export_yup=True,
)
print('EXPORTED art glb')
setup_workbench_and_render(bpy.context.scene, art_objs, [
    ('aerial', (-95, -115, 135), (32, -10, 6), 38),   # from SW high (dx negative = west, dz negative -> Blender y positive? check: Blender (x,y) = (dx, -dz); SW means dx<0, dz>0 -> Blender (-, -); let's use Blender (-110, -135, 140) looking at (20, 0))
    ('inner', (-20, -6, 9), (25, 0, 8), 28),
    ('westentry', (-115, 0, 42), (15, 0, 8), 35),
], 'art')
# Re-render art aerial with explicit good camera angle
scene = bpy.context.scene
scene.camera.location = Vector((-115, -130, 135))
from mathutils import Vector as V
scene.camera.rotation_euler = (V((25, -5, 5)) - V((-115, -130, 135))).to_track_quat('-Z', 'Y').to_euler()
scene.camera.data.lens = 38
scene.render.filepath = os.path.join(TMP_DIR, 'art_overview.png')
bpy.ops.render.render(write_still=True)
print('RENDERED art_overview')
