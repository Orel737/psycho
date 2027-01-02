"""Refit the four wheelhouses in the open Cinematic Impala at its rest pose.

Execute once after building the car. Nothing is saved by this module. The
existing wheel objects, names, pivots, shared mesh and material slots are
preserved for Arrival.blend and the web rig.
"""
import math

import bmesh
import bpy
from mathutils import Vector


def _inboard_detail(mesh):
    """Turn the inner flange, pressed backing plate and bearing in wheel space."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    oxide = mesh.materials.find('Wheel | Wheel well oxide')
    cast = mesh.materials.find('Wheel | Cast channels')
    assert min(oxide, cast) >= 0
    uv = bm.loops.layers.uv.active

    def turn(profile, material, steps, yc=0, zc=0, cap=False):
        # Section runs from the inboard shaft to the tyre bead in millimetres.
        rings = []
        for x, radius in profile:
            rings.append([bm.verts.new((.001*x, .001*(yc + radius*math.cos(math.tau*j/steps)),
                                        .001*(zc + radius*math.sin(math.tau*j/steps))))
                          for j in range(steps)])
        if cap:
            lid = bm.faces.new(rings[0][::-1])
            lid.material_index = material
        for i, (a, b) in enumerate(zip(rings, rings[1:])):
            for j in range(steps):
                k = (j + 1) % steps
                face = bm.faces.new((a[j], a[k], b[k], b[j]))
                face.material_index = material
                face.smooth = steps > 6
                for loop, u, v in zip(face.loops, (j,j+1,j+1,j), (i,i,i+1,i+1)):
                    loop[uv].uv = (u/steps, v/(len(profile)-1))

    # Domed bearing and swaged boss overlap the stock axle stub. The front
    # knuckles steer the entire assembly. No extra runtime batches are needed.
    turn([(-204,40),(-201,44),(-147,44),(-142,49),(-137,52),(-116,52),
          (-111,57),(-110,72),(-106,75),(-97,75)], oxide, 24, cap=True)
    turn([(-145,44),(-143,50),(-141,53),(-135,53),(-132,50)], cast, 24)
    turn([(-105,65),(-102,82),(-98,87),(-91,91),(-89,97),(-89,119),
          (-93,126),(-94,136),(-92,141),(-86,143),(-78,143)], oxide, 48)
    turn([(-92,126),(-95,128),(-95,131),(-93,132)], cast, 48)
    for j in range(4):
        angle = (j+.5)*math.pi/2
        turn([(-117,7),(-116,9),(-107,9)], cast, 6,
             62*math.cos(angle), 62*math.sin(angle), cap=True)
    # The original outboard-only section ended at x=-83 and left a gap at
    # the inboard bead. This lip returns into the barrel at both ends.
    turn([(-78,164),(-94,169),(-103,181),(-106,188),(-106,194),
          (-104,198),(-99,199),(-95,196),(-91,194),(-80,194)], cast, 72)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def _liner(well, wheel):
    """Replace a solid, ground-height 720 mm cylinder with an open arch."""
    mesh = well.data
    inv = well.matrix_world.inverted()
    x, y, z = wheel.matrix_world.translation
    side = math.copysign(1, x)
    vertices, faces = [], []
    # Radius and width sampled at ten-degree intervals on the four-door shell.
    # From the aft end of the arch over the crown to the front valance.
    if y < 0:
        radius = [449,453,459,461,449,432,412,401,396,395,397,404,422,445,466,458,433,414,409]
        width = [901,935,968,981,991,997,998,999,999,999,999,999,999,997,995,982,974,953,939]
    else:
        radius = [442,454,444,426,407,391,378,368,364,363,365,371,380,386,395,397,387,376,372]
        width = [887,927,963,980,996,1001,1002,1001,999,999,999,1001,1002,998,990,980,969,944,916]
    def sample(data,t):
        i = int(t)
        u = t-i
        p,q,r,s = [data[max(0,min(i+k,18))] for k in (-1,0,1,2)]
        return .001*(q+.5*u*(r-p+u*(2*p-5*q+4*r-s+u*(3*(q-r)+s-p))))
    for j in range(73):
        t = j*.25
        a = math.radians(10*t)
        r,w = max(.374,sample(radius,t)),sample(width,t)
        inner = min(r-.005,.369+.010*(abs(j-36)/36)**2)
        back = .671 if y < 0 else .721
        section = [(back-.006,.141),(back,.171),(back,inner-.021),(back+.007,inner-.007),
                   (.743,inner),(.844,inner),(min(.93,w-.027),inner+.002),
                   (min(.95,w-.018),inner+.004),(w-.012,r-.004),(w-.004,r-.002),
                   (w,r+.003),(w,r+.016),(w-.011,r+.048),(w-.024,r+.069)]
        for i, (offset, rad) in enumerate(section):
            p = Vector((side*offset, y+rad*math.cos(a), z+rad*math.sin(a)))
            index = len(vertices)
            vertices.append(inv @ p)
            if i and j:
                n = len(section)
                quad = (index-n-1, index-n, index, index-1)
                faces.append(quad if side > 0 else quad[::-1])
    mesh.clear_geometry()
    mesh.from_pydata(vertices, [], faces)
    for face in mesh.polygons:
        face.use_smooth = True
    mesh.update()


def _clearance(scene, wheels):
    # The box-shaped floor used to run through both rear tyres. Cut back its
    # corners, retaining the original carpet coordinates and bevel modifier.
    floor = scene.objects['Footwell']
    bm = bmesh.new()
    bm.from_mesh(floor.data)
    for y in (.704, .828, 1.066):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:],
                               plane_co=(0, y-floor.matrix_world.translation.y, 0),
                               plane_no=(0,1,0))
    for v in bm.verts:
        y = v.co.y + floor.matrix_world.translation.y
        if y > .8:
            v.co.x = math.copysign(.73 if y < 1.05 else .634, v.co.x)
    bm.to_mesh(floor.data)
    bm.free()
    for name in ('Engine well', 'Wheel tub', 'Wheel tub.001'):
        part = scene.objects[name]
        inv = part.matrix_world.inverted()
        for v in part.data.vertices:
            p = part.matrix_world @ v.co
            if abs(p.x) > .672:
                p.x = math.copysign(.672, p.x)
                v.co = inv @ p
        part.data.update()

    shell = scene.objects['Impala | original four door shell']
    inv = shell.matrix_world.inverted()
    # The scan leaves rubber triangles jutting through the inside of the rim.
    # Return them to the bulkhead. Keep topology, UVs and split normals intact.
    centers = [wheel.matrix_world.translation for wheel in wheels]
    for v in shell.data.vertices:
        p = shell.matrix_world @ v.co
        if abs(p.x) < .66:
            continue
        axle = min(centers, key=lambda c: (p-c).length_squared)
        dy, dz = p.y-axle.y, p.z-axle.z
        r = math.hypot(dy,dz)
        if axle.y < 0 and r < .413 and abs(p.x) < .758:
            # Space for the inside shoulder at full steering lock (17.14°).
            p.x = math.copysign(.661 + (abs(p.x)-.66)*.088, p.x)
        elif axle.y < 0 and .30 <= r < .385 and abs(p.x) < .94 and abs(dz)<.07:
            p.y = axle.y + math.copysign(.389,dy)
        elif 1.55 < p.y < 1.5765 and .79 < abs(p.x) < .88 and p.z < .348:
            # Roll the narrow hanging tabs back under the quarter panel.
            p.z = .354 + .20*(p.z-.348)
            p.y += .065
        elif r < .30 and abs(p.x) > .74:
            p.x = math.copysign((.66 if axle.y < 0 else .729) + (abs(p.x)-.74)*.035, p.x)
        elif .30 <= r < .505 and dz > -.035:
            # Preserve a gap over the tread through the suspension's roll.
            weight = min(1., (.505-r)/.13) * min(1., (dz+.035)/.175)
            p.z += weight * max(.027, .371-r)
        else:
            continue
        v.co = inv @ p
    shell.data.update()


def repair_wheels():
    scene = bpy.context.scene
    wheels = [scene.objects['Wheel | '+tag] for tag in ('FL','FR','RL','RR')]
    if wheels[0].data.get('inboard_lip'):
        return
    if scene.frame_current != 1:
        raise ValueError('Run wheel repair at frame 1 with the suspension at rest.')
    bpy.context.view_layer.update()
    wells = [o for o in scene.objects if o.name.split('.')[0] == 'Wheel well']
    assert len(wells) == 4 and len({w.data for w in wheels}) == 1
    for wheel in wheels:
        well = min(wells, key=lambda o: (o.matrix_world.translation-wheel.matrix_world.translation).length)
        wells.remove(well)
        assert well.parent == scene.objects['Suspension']
        _liner(well, wheel)
    _clearance(scene, wheels)
    _inboard_detail(wheels[0].data)
    wheels[0].data['inboard_lip'] = True
    bpy.context.view_layer.update()


repair_wheels()
