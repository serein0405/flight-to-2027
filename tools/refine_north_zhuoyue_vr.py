# -*- coding: utf-8 -*-
"""Rebuild only North Zhuoyue after VR scene 11543370 refinement.
Run with Steam Blender background mode. Other campus GLBs are not touched.
"""
from pathlib import Path
import sys, json, bpy

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import build_imu_campus_models as m

sc = m.reset_empty_scene()
sc['reference_vr'] = 'https://www.720yun.com/t/dd2j5ssusy0?scene_id=11543370'
sc['model_revision'] = 'vr-11543370-r2'
sc['refinements'] = 'Recessed two-storey colonnade glazing; facade string courses; framed return-elevation windows.'
builder = m.build_north_zhuoyue()
m.emit_builder_to_blender(builder)
m.export_glb('imu-north-zhuoyue.glb')

meshes = [o for o in sc.objects if o.type == 'MESH']
report = {
    'revision': 'vr-11543370-r2',
    'source_vr': sc['reference_vr'],
    'mesh_objects': len(meshes),
    'vertices': sum(len(o.data.vertices) for o in meshes),
    'polygons': sum(len(o.data.polygons) for o in meshes),
    'materials': sorted(o.name for o in meshes),
    'glb_bytes': (ROOT / 'assets/models/imu-north-zhuoyue.glb').stat().st_size,
    'features': ['44 recessed colonnade windows', '18 inner-wing brick string courses',
                 '36-step stair with middle landing', 'open portal beam grid', '3 ribbed domes',
                 'framed return-elevation windows', 'central emblem and curtain-glass bay'],
}
(ROOT / 'docs/white-model/north-zhuoyue-refinement.json').write_text(
    json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')

# Save the editable native model as well as the web GLB.
blend_path = ROOT / 'assets/models/imu-north-zhuoyue-vr-refined.blend'
m.render_view(sc, 'nzy_vr_front', (0, 27, 142), (0, 25, -3), 'north_zhuoyue_vr_front.png', 42)
m.render_view(sc, 'nzy_vr_colonnade', (34, 13, 51), (25, 7.5, 1.5), 'north_zhuoyue_vr_colonnade.png', 44)
m.render_view(sc, 'nzy_vr_side', (92, 42, 86), (20, 25, -5), 'north_zhuoyue_vr_side.png', 42)
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
print('VR_REFINEMENT_COMPLETE', json.dumps(report, ensure_ascii=False), flush=True)
