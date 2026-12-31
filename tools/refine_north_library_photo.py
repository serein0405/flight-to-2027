# -*- coding: utf-8 -*-
"""Rebuild only North Library from the user's daytime reference photo.
Run with Steam Blender background mode. Other campus GLBs are not touched.
"""
from pathlib import Path
import sys, json, bpy

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import build_imu_campus_models as m

REVISION = 'photo-library-r1'
sc = m.reset_empty_scene()
sc['reference_photo'] = 'User-supplied North Campus Library daytime photo (2026-12-31)'
sc['model_revision'] = REVISION
sc['refinements'] = 'Curved four-storey west wing; centred tower and teal glass curtain; arched entrance; library name frieze; no red banner.'
builder = m.build_north_library()
m.emit_builder_to_blender(builder)
m.export_glb('imu-north-library.glb')

meshes = [o for o in sc.objects if o.type == 'MESH']
report = {
    'revision': REVISION,
    'source': sc['reference_photo'],
    'mesh_objects': len(meshes),
    'vertices': sum(len(o.data.vertices) for o in meshes),
    'polygons': sum(len(o.data.polygons) for o in meshes),
    'materials': sorted(o.name for o in meshes),
    'glb_bytes': (ROOT / 'assets/models/imu-north-library.glb').stat().st_size,
    'site_envelope_m': {'width': 74.3, 'depth': 26.0, 'height': 26.12},
    'features': [
        '8 curved west-wing glazed facets with four storeys',
        'centred 26 m stone tower with folded teal glass curtain',
        'semicircular entrance arch, framed glazing and steps',
        'library name frieze (Chinese lettering applied in Three.js)',
        'red banner removed to match the supplied photo',
        'finished rear and return elevations',
    ],
}
(ROOT / 'docs/white-model/north-library-refinement.json').write_text(
    json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')

m.render_view(sc, 'library_photo_front', (-3, 19, 96), (-4, 12, 0), 'north_library_photo_front.png', 40)
m.render_view(sc, 'library_photo_3q', (62, 28, 84), (-5, 11, 0), 'north_library_photo_3q.png', 40)
m.render_view(sc, 'library_photo_entrance', (10, 12, 44), (-3, 10, 10), 'north_library_photo_entrance.png', 43)
blend_path = ROOT / 'assets/models/imu-north-library-photo-refined.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
print('LIBRARY_PHOTO_REFINEMENT_COMPLETE', json.dumps(report, ensure_ascii=False), flush=True)
