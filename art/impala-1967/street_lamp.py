"""blender -b --factory-startup --disable-autoexec -P art/impala-1967/street_lamp.py"""

from pathlib import Path

import bmesh
import bpy


root = Path(__file__).resolve().parents[2]
source = root / "assets 21 12/Meshy_AI_Modern_Street_Lamp_20261203_texture.glb"
target = root / "assets_data/investigation/expedition/impala-1967/StreetLamp.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
lamp = bpy.context.active_object
lamp.name = "StreetLamp"
mesh = lamp.data
mesh.materials.clear()
for name in ("Steel", "Ribs", "Lens"):
    mesh.materials.append(bpy.data.materials.new(name))

# Weld the original atlas seams before reducing the pole and its fittings.
bm = bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00002)
bm.to_mesh(mesh)
bm.free()
reduce = lamp.modifiers.new("Road distance", "DECIMATE")
reduce.ratio = .075
bpy.ops.object.modifier_apply(modifier=reduce.name)

# The thin hood slopes towards the lane. Cut along its lip and at the
# socket so the diffuser has a clean outline even on the reduced mesh.
bm = bmesh.new()
bm.from_mesh(mesh)
for point, normal in [((-.18, 0, 0), (1, 0, 0)),
                      ((0, 0, .8685), (-.09, 0, 1)),
                      ((0, 0, .852), (-.09, 0, 1))]:
    head = [f for f in bm.faces if any(v.co.x < -.18 for v in f.verts)]
    edges = {e for f in head for e in f.edges}
    bmesh.ops.bisect_plane(bm, geom=head + [e for e in bm.edges if e in edges],
                           plane_co=point, plane_no=normal, dist=.00001)
bm.normal_update()
for f in bm.faces:
    x, y, z = f.calc_center_median()
    if x < -.18 and z - .09*x < .8685:
        f.material_index = 2 if z - .09*x < .852 else 1

# Base at the origin, glass centred at (-2.80, 6.69, 0) in Three.js.
# Extend only the straight section of the arm for the highway lane width.
scale = 3.78
extra = 2.80 - (.276 + .264)*scale
for v in bm.verts:
    x, y, z = v.co
    reach = min(1, max(0, (.24 - x)/.30)) if z > .75 else 0
    v.co = ((x - .276)*scale - extra*reach, (y - .0009)*scale, (z + .938)*scale)
bm.normal_update()
for e in bm.edges:
    e.smooth = e.calc_face_angle(0) < .66
uv = bm.loops.layers.uv.verify()
for f in bm.faces:
    f.smooth = True
    nx, ny, nz = map(abs, f.normal)
    for loop in f.loops:
        x, y, z = loop.vert.co
        if f.material_index == 2:
            coords = ((x + 2.8)/.57 + .5, y/.3 + .5)
        elif f.material_index == 1:
            coords = ((x + 2.8 if ny > nx else y)/.48 + .5, (z - 6.69)/.48 + .5)
        else:
            u, v = (x, y) if nz > max(nx, ny) else (x if ny > nx else y, z)
            coords = (u/1.35, v/1.35)
        loop[uv].uv = coords
bm.to_mesh(mesh)
bm.free()
mesh.update()
bpy.ops.export_scene.gltf(filepath=str(target), export_format="GLB",
                          export_animations=False, export_materials="EXPORT")
print(target.name, len(mesh.loop_triangles), "triangles,", target.stat().st_size, "bytes")
