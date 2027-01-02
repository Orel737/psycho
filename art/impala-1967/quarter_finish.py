"""Finish both quarter panels at the car's rest pose, after repair_panels.py."""
import math
import bpy
from mathutils import Vector

scene = bpy.context.scene
shell = scene.objects['Impala | original four door shell']
assert scene.frame_current == 1 and shell.matrix_world.is_identity
assert not scene.objects.get('Quarter | rolled arch L')


def ramp(a, b, x):
    t = max(0., min(1., (x-a)/(b-a)))
    return t*t*(3-2*t)


def field(keys, x):
    for (a, va), (b, vb) in zip(keys, keys[1:]):
        if x <= b:
            return va+(vb-va)*max(0., (x-a)/(b-a))
    return keys[-1][1]


def fair(o):
    # A single continuous normal field from the door to the tail. The
    # triangulated scan has very few stations over the wheel and the normals
    # of the inward wheelhouse must not pull its reflections downwards.
    me = o.data
    ns = [c.vector.copy() for c in me.corner_normals]
    for f in me.polygons:
        if f.material_index != 0:
            continue
        for i in f.loop_indices:
            p = me.vertices[me.loops[i].vertex_index].co
            a, y, z = abs(p.x), p.y, p.z
            k = math.copysign(1, p.x)
            if a < .89 or y < -2.56 or y > 2.51 or z < .44 or z > .961:
                continue
            if y < -.91:
                # Roll the front wing up into the scuttle without a hard
                # change of direction at the join to the original scan.
                angle = field([(.54,-.18),(.716,-.105),(.774,.04),(.808,.24),
                               (.841,.43),(.883,.62),(.935,.85)],z)
                normal = Vector((k*math.cos(angle),.009,math.sin(angle))).normalized()
                weight = min(ramp(-2.53,-2.19,y),ramp(.525,.66,z),ramp(.932,.865,z),
                             ramp(.917,.969,a))
                if weight and ns[i].x*k > .35 and f.normal.x*k > .17:
                    ns[i] = ns[i].lerp(normal,weight).normalized()
                continue
            if y < .76:
                continue
            fall = ramp(1.44, 2.25, y)
            # Higher along the crease at the rear door, rolling into the
            # gently descending tail. The upper edge keeps its turned lip.
            u = z+.038*fall
            angle = field([(.45,-.39),(.55,-.19),(.69,-.13),(.743,-.075),
                           (.773,.035),(.805,.21),(.841,.37),(.895,.56),
                           (.944,.76),(.975,1.05)], u)
            fore = field([(.76,-.025),(1.18,-.006),(1.39,.012),(1.65,.056),
                          (2.05,.1),(2.43,.112)], y)
            normal = Vector((k*math.cos(angle), fore, math.sin(angle))).normalized()
            weight = min(ramp(.76,.92,y),ramp(2.51,2.28,y),
                         ramp(.44,.58,z),ramp(.956-.042*fall,.916-.035*fall,z),
                         ramp(.89,.918,a))
            if weight and ns[i].x*k > .24 and f.normal.x*k > .08:
                ns[i] = ns[i].lerp(normal,weight).normalized()
    me.normals_split_custom_set(ns)
    me.update()


for obj in scene.objects:
    if obj == shell or obj.name.startswith(('Wing | rear shoulder','Wing | deck transition',
                                            'Wing | front shoulder','Wing | plenum transition',
                                            'Wing | front flank')):
        fair(obj)
    # The old straight strip projected 8 cm into the wheel opening.
    if obj.name.startswith(('Rocker trim.', 'Rocker inset.')) and not obj.hide_render:
        if abs(obj.matrix_world.translation.y-2.013) < .01:
            inv = obj.matrix_world.inverted()
            for v in obj.data.vertices:
                p = obj.matrix_world @ v.co
                if p.y < 1.6:
                    p.y = 1.665 - (p.z-.511)*.45
                    p.x -= math.copysign(.012, p.x)
                    v.co = inv @ p
            obj.data.update()


# Inside return of the stamping in metres, starting just behind the
# moving rear door and ending at the bottom of the rear valance.
control = [(.944,.832,.348),(.973,.842,.435),(.993,.86,.519),
           (1.005,.893,.582),(1.015,.953,.631),(1.02,1.026,.665),
           (1.021,1.113,.686),(1.021,1.209,.693),(1.021,1.311,.688),
           (1.021,1.397,.673),(1.019,1.479,.645),(1.015,1.551,.606),
           (1.002,1.604,.552),(.983,1.636,.485),(.958,1.657,.417),
           (.934,1.669,.364)]
control = [Vector(v) for v in control]
control = [2*control[0]-control[1],*control,2*control[-1]-control[-2]]
curve = []
for a,b,c,d in zip(control,control[1:],control[2:],control[3:]):
    for j in range(5):
        t=j/5
        curve.append(b+.5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*(b-c)+d-a))))
curve.append(control[-2])
# A narrow stainless moulding rolls back over a painted flange. The section
# overlaps the recess at the two damaged corners of the stamped wheel lip.
section = [(-28,2),(-4,0),(0,1),(1,3),(1,10),(0,12),(-2,14),(-4,19),(-8,28),(-17,39),(-27,42)]
for k, side in [(1,'L'),(-1,'R')]:
    vertices, faces = [], []
    n = len(section)
    for j,p in enumerate(curve):
        tangent = curve[min(j+1,len(curve)-1)] - curve[max(0,j-1)]
        up = Vector((0,-tangent.z,tangent.y)).normalized()
        for x,h in section:
            v = p+up*(h*.001)
            v.x = k*(v.x+x*.001)
            vertices.append(v)
        if j:
            for i in range(n-1):
                a = (j-1)*n+i
                f = (a,a+n,a+n+1,a+1)
                faces.append(f if k>0 else f[::-1])
    label = 'Quarter | rolled arch '+side
    m = bpy.data.meshes.new(label)
    m.from_pydata(vertices,[],faces)
    m.materials.append(shell.data.materials[0])
    m.materials.append(shell.data.materials[1])
    uv = m.uv_layers.new().data
    for f in m.polygons:
        f.material_index = int(1 <= f.index%(n-1) <= 5)
        f.use_smooth = True
        for i in f.loop_indices:
            p = m.vertices[m.loops[i].vertex_index].co
            uv[i].uv = ((p.y+2.8)/5.6,.02+p.z/2.9)
    m.update()
    ob = bpy.data.objects.new(label,m)
    scene.collection.objects.link(ob)
    ob.parent = shell.parent
    ob.matrix_parent_inverse = shell.matrix_parent_inverse.copy()
    for key in ('FinishAxisZ','FinishHeight'):
        ob[key] = shell[key]

