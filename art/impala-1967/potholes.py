"""Rebuild Potholes.blend and the synchronous road profiles from the project root.

blender -b --factory-startup --disable-autoexec -t 4 --python-exit-code 1 -P art/impala-1967/potholes.py

The eight relief meshes are in metres, with local Y pointing up the road.
Each has a chipped edge distance attribute on the same triangular grid as
the height. The game scales the relief to the measured width, length and
depth of each pothole. The smaller meshes are loose, bevelled aggregate.
"""
from base64 import b64encode
from math import cos, sin, atan2, hypot, tau
from pathlib import Path
from random import Random
import json

import bmesh
import bpy
from mathutils import noise

ART = Path(__file__).resolve().parent
GAME = ART.parents[1] / 'assets_data/investigation/expedition/impala-1967'
HALF = 24
DEPTH = .08
RNG = Random(1982)


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def material(name, color, rough):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.roughness = rough
    return m


def mesh_object(name, verts, faces, mat, position):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    return mesh


# Uneven radial control points. The two connected bowls are cut by the
# same wheel track while the single ones have a ledge on the broken side.
SHAPES = [
    (.87, 1.04, 1.15, .91, .75, .96, 1.14, 1.07, .72, .82, .96, .85),
    (1.11, .93, .72, .62, .88, 1.08, .94, .93, 1.08, 1.14, .78, .85),
    (.68, .75, 1.02, 1.11, .88, .73, 1.06, .83, .7, .96, 1.11, .9),
    (1.06, .91, .82, 1.08, 1.02, .96, .84, .98, .78, .83, .96, 1.09),
]


def relief(i, mat):
    earth = i >= 4
    shape = SHAPES[i % 4]
    verts, faces, distance = [], [], []
    side = 2 * HALF + 1
    for row in range(side):
        for col in range(side):
            x, y = (col-HALF)/16, (row-HALF)/16
            angle = (atan2(y, x) / tau % 1) * len(shape)
            j = int(angle)
            edge = shape[j] + (shape[(j+1) % len(shape)] - shape[j]) * (angle-j)
            warp = noise.noise((x*3, y*3, 5.2*i))
            grain = noise.noise((x*10, y*10, 5.2*i))
            if earth:
                x = x*1.2 + .13*sin(y*6+i)
            radius = hypot(x, y) / edge
            if i % 4 in (1, 2):
                radius = min(radius, .18 + hypot(x-.41, y-.58)*1.89)
            radius += (.17*warp+.09*grain)*smooth(.25, .83, radius)
            r = max(0, radius)
            bank = .47+.14*warp if earth else .63+.09*warp
            # A worn floor, an abrupt fractured asphalt step or softer
            # washed-out bank, and discontinuous raised islands at the lip.
            floor = 1 - smooth(.09, .94, r)*(.58 if earth else .38)
            h = -floor*(1-smooth(bank, .94 if earth else .88, r))
            h += (.12+.14*warp+.12*grain)*smooth(.72,.94,r)*(1-smooth(.94,1.22,r))
            h += (.11*grain+.06*warp)*smooth(.18,.69,r)*(1-smooth(.91,1.26,r))
            h *= 1-smooth(1.25, 1.48, max(abs(col-HALF),abs(row-HALF))/16)
            n = len(verts)
            verts.append(((col-HALF)/16, (row-HALF)/16, DEPTH*max(-1, h)))
            distance.append(r)
            if col and row:
                faces.extend(((n-side-1, n-side, n), (n-side-1, n, n-1)))
    mesh = mesh_object(('Washout' if earth else 'Spall') + ' %02d' % i,
                       verts, faces, mat, ((i%4-1.5)*3.2, (i//4-.5)*3.2, 0))
    attr = mesh.attributes.new('lip_distance', 'FLOAT', 'POINT')
    attr.data.foreach_set('value', distance)
    mesh.polygons.foreach_set('use_smooth', [True] * len(faces))
    return mesh


def aggregate(i, mat):
    # Off-axis lower fracture and a shallow sloping top. The bevel gives a
    # highlight around individual broken facets even at grazing incidence.
    n = RNG.randrange(4, 8)
    verts, faces = [], []
    for j in range(n):
        t = (j+RNG.uniform(-.22,.22))*tau/n
        scale = RNG.uniform(.71, 1.06)
        x, y = cos(t)*scale, sin(t)*scale
        verts.extend(((x, y, -.6), (.88*x+.05, .91*y+.14, .56+.26*x-.15*y)))
        a, b = 2*j, 2*((j+1)%n)
        faces.append((a, b, b+1, a+1))
    faces += [tuple(range(1,2*n,2)), tuple(reversed(range(0,2*n,2)))]
    mesh = mesh_object('Fracture %02d' % i, verts, faces, mat, ((i-2.5)*1.7, -4.5, 0))
    bm = bmesh.new()
    bm.from_mesh(mesh)
    # Only the larger flakes need a second row of faces for bevels.
    if i < 3:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=.1, segments=1, affect='EDGES', clamp_overlap=True)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return mesh


def pack(mesh):
    # Store signed height in 1/200 of the nominal depth, then distance
    # in hundredths of the local radius. Faces use a fixed NW-SE diagonal.
    buf = bytearray()
    for v, r in zip(mesh.vertices, mesh.attributes['lip_distance'].data):
        value = 200 + round(v.co.z / DEPTH * 200)
        buf.extend((min(255, max(0, value)), min(255, round(r.value*100))))
    return b64encode(buf).decode('ascii')


def pack_chip(mesh):
    # BMesh can visit bevel faces in a different order on another run.
    # Rotate the first corner of each triangle without changing its winding.
    triangles = []
    for face in mesh.polygons:
        indices = list(face.vertices)
        first = indices.index(min(indices))
        triangles.append(indices[first:] + indices[:first])
    return [[round(c*100) for v in mesh.vertices for c in v.co],
            [index for tri in sorted(triangles) for index in tri]]


def preview(forms, pieces):
    # Keep editable banks, loose fragments and the waterline separate.
    # In the game these placements are fitted to the actual bends and ruts.
    scene = bpy.context.scene
    water = material('Standing water', (.028,.057,.082), .14)
    for i, mesh in enumerate(forms):
        base = bpy.data.objects[mesh.name]
        r = mesh.attributes['lip_distance'].data
        lip = [v for v in mesh.vertices if .85 < r[v.index].value < 1.05]
        for j, vertex in enumerate(RNG.sample(lip, 46)):
            large = j < 12
            chip = RNG.choice(pieces[:3] if large else pieces[3:])
            obj = bpy.data.objects.new('Loose aggregate', chip)
            obj.parent = base
            obj.location = vertex.co
            obj.rotation_euler.z = RNG.random()*tau
            s = RNG.uniform(.055,.103) if large else RNG.uniform(.011,.035)
            obj.scale = (s, s*.67, s*.32)
            scene.collection.objects.link(obj)
        if i in (2, 7):
            continue
        level = -.029 if i < 4 else -.037
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces],
                               plane_co=(0, 0, level), plane_no=(0, 0, 1), clear_outer=True)
        for v in bm.verts:
            v.co.z = level
        surface = bpy.data.meshes.new('Pool %02d' % i)
        bm.to_mesh(surface)
        bm.free()
        surface.materials.append(water)
        pool = bpy.data.objects.new(surface.name, surface)
        pool.parent = base
        scene.collection.objects.link(pool)
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.shading.color_type = 'MATERIAL'
            view.shading.show_cavity = True
            view.overlay.show_overlays = False
            view.region_3d.view_distance = 14


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    asphalt = material('Fractured asphalt', (.097,.105,.115), .42)
    mud = material('Damp earth', (.17,.106,.074), .61)
    gravel = material('Aggregate', (.26,.25,.23), .52)
    forms = [relief(i, asphalt if i < 4 else mud) for i in range(8)]
    pieces = [aggregate(i, gravel) for i in range(6)]
    chunks = [pack_chip(m) for m in pieces]
    js = '// Generated with Blender by art/impala-1967/potholes.py\n'
    js += 'export const relief=[\n' + ''.join("  '" + pack(m) + "',\n" for m in forms)
    js += '].map(data=>Uint8Array.from(atob(data),c=>c.charCodeAt(0)));\n'
    js += 'export const chips=' + json.dumps(chunks, separators=(',', ':')) + ';\n'
    (GAME/'potholes.js').write_text(js, encoding='utf-8', newline='\n')
    preview(forms, pieces)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(ART/'Potholes.blend'), compress=True)
    print('Potholes:', len(js), 'bytes', len(forms), 'profiles', len(chunks), 'fragments')


if __name__ == '__main__':
    main()
