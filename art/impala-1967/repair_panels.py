"""Fit the front fender skins and rear deck corners on the 1967 hardtop.

Run once on the original Cinematic.blend at frame 1. Dimensions in metres.
The cut planes below are the existing seams in cinematic.py and glazing.py.
"""
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def fit_panels():
    scene = bpy.context.scene
    shell = scene.objects['Impala | original four door shell']
    assert scene.frame_current == 1 and shell.matrix_world.is_identity
    assert not scene.objects.get('Wing | deck transition L'), 'Panels already fitted'
    mesh = shell.data
    bm = bmesh.new()
    bm.from_mesh(mesh)

    # Keep the wheel arches, character lines, boot and hood on their original
    # controls. Cut the scan on straight sections away from the pinched steel.
    for axis, coordinate, region in [
        (1, 2.05, lambda x,y,z: 1.55 < y < 2.55 and z > .67 and x > .49),
        (2, .841, lambda x,y,z: 1.25 < y < 2.5 and z > .62 and x > .63),
        (1, -1.30, lambda x,y,z: -1.75 < y < -.81 and z > .22 and x > .55),
        (0, .839, lambda x,y,z: -1.46 < y < -1.08 and z > .78 and x > .62),
        (0, -.839, lambda x,y,z: -1.46 < y < -1.08 and z > .78 and x > .62),
        (0, .88, lambda x,y,z: -1.35 < y < -.86 and z > .25 and x > .65),
        (0, -.88, lambda x,y,z: -1.35 < y < -.86 and z > .25 and x > .65),
    ]:
        chosen = {v for v in bm.verts if region(abs(v.co.x), v.co.y, v.co.z)}
        geom = [*chosen, *{e for v in chosen for e in v.link_edges},
                *{f for v in chosen for f in v.link_faces}]
        direction = Vector((0,0,0))
        direction[axis] = 1
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=direction*coordinate,
                               plane_no=direction, dist=1e-6)
    remove = []
    for f in bm.faces:
        x,y,z = f.calc_center_median()
        a = abs(x)
        if ((1.637 < y < 2.05 and a > .681 and z > .841)
                or (-1.30 < y < -.921 and a > .88 and .342 < z < .841)
                or (-1.30 < y < -1.16 and a > .839 and z > .841)):
            remove.append(f)
    bmesh.ops.delete(bm, geom=remove, context='FACES')
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    paint = mesh.materials[0]
    patches = []

    def point(obj, i):
        return obj.data.vertices[i].co.copy()

    def put(name, rows, reverse=False):
        # Parameter running in +Y along the car, then from sill to deck.
        n = len(rows[0])
        faces = []
        for j in range(len(rows)-1):
            for i in range(n-1):
                v = j*n+i
                face = (v, v+n, v+n+1, v+1)
                faces.append(face[::-1] if reverse else face)
        data = bpy.data.meshes.new(name)
        data.from_pydata([p for row in rows for p in row], [], faces)
        data.update()
        data.materials.append(paint)
        uv = data.uv_layers.new().data
        for f in data.polygons:
            f.use_smooth = True
            # Match the existing side/deck atlas in surfaces.apply().
            flat = abs(f.normal.z) > .78
            for i in f.loop_indices:
                p = data.vertices[data.loops[i].vertex_index].co
                uv[i].uv = ((p.y+2.8)/5.6, .75+p.x/4.6 if flat else .02+p.z/2.9)
        ob = bpy.data.objects.new(name, data)
        # Paint dirt uses the height in the shell's coordinate system.
        for key in ('FinishAxisZ', 'FinishHeight'):
            ob[key] = shell[key]
        scene.collection.objects.link(ob)
        ob.parent = shell.parent
        ob.matrix_parent_inverse = shell.matrix_parent_inverse.copy()
        patches.append(ob)
        return ob

    def smooth(v):
        return v*v*(3-2*v)

    def sample(pairs, x):
        for (a,p), (b,q) in zip(pairs,pairs[1:]):
            if x <= b and a < b:
                return p+(q-p)*max(0.,(x-a)/(b-a))
        return pairs[-1][1]

    def normals(source, face_filter=lambda f: True):
        data = source.data
        values = [Vector((0,0,0)) for _ in data.vertices]
        for f in data.polygons:
            if f.material_index == 0 and face_filter(f):
                for i in f.loop_indices:
                    values[data.loops[i].vertex_index] += data.corner_normals[i].vector
        return [(v.co.copy(),n.normalized()) for v,n in zip(data.vertices,values)
                if n.length_squared>0]

    # Only edit normals on the fitted metal. Sample the split normals on
    # each side of the seam and blend inwards, leaving crisp panel breaks.
    # The old scan carries conflicting split normals on individual triangles
    # at the shoulder line. Re-form the highlight below the planned join.
    corners = [n.vector.copy() for n in mesh.corner_normals]
    for f in mesh.polygons:
        if f.material_index or abs(f.normal.x) < .48:
            continue
        for i in f.loop_indices:
            x,y,z = mesh.vertices[mesh.loops[i].vertex_index].co
            if not (1.35 < y < 2.19 and .71 < z < .842 and abs(x)>.917):
                continue
            k = 1 if x>0 else -1
            t = smooth(max(0,min(1,(y-1.54)/.43)))
            target = Vector((k*(.953-.159*t),.026+.03*t,.304+.303*t))
            u = smooth(min(1,(z-.71)/.131))
            fade = smooth(min(1,(y-1.35)/.18,(2.19-y)/.13))
            target = Vector((k,0,.01)).lerp(target,u)
            corners[i] = corners[i].lerp(target,fade).normalized()
    mesh.normals_split_custom_set(corners)
    mesh.update()
    source = normals(shell)
    def line(data,select,key):
        return sorted(((key(p),n) for p,n in data if select(p)),key=lambda pair:pair[0])

    def blend_normals(obj, fields):
        data = obj.data
        ns = []
        for v in data.vertices:
            p = v.co
            n = v.normal.copy()
            for field, key, distance, width in fields:
                t = abs(distance(p))/width
                if t < 1:
                    desired = sample(field,key(p))
                    n = desired.lerp(n,smooth(t)).normalized()
            ns.append(n)
        data.normals_split_custom_set_from_vertices(ns)
        data.update()

    def align(a,b):
        # Both profiles keep all their original knots. Connecting just the
        # nearest vertices would leave slivers at the cut on the donor side.
        def distance(values):
            u = [0.]
            for p,q in zip(values,values[1:]):
                u.append(u[-1]+(q-p).length)
            return [(x/u[-1],p) for x,p in zip(u,values)]
        a,b = distance(a),distance(b)
        return [(sample(a,t),sample(b,t)) for t in sorted({x for x,_ in a+b})]

    for k,side in [(1,'L'),(-1,'R')]:
        def find(part):
            return next(ob for ob in scene.objects if ob.name.split('.')[0] == part
                        and point(ob,0).x*k > 0)
        def at(x,y,z):
            return Vector((k*x,y,z))

        # Loft from the last undamaged front section to the shut line.
        # The jamb wraps inboard and remains fixed as the door swings out.
        door = scene.objects['Coachwork F'+side]
        profile = [point(door,i*11) for i in range(11)]
        cut = [v.co.copy() for v in mesh.vertices if abs(v.co.y+1.30)<1e-5
               and v.co.x*k>.83899 and v.co.z >= .34199]
        # Ignore the scan's double-sided moulding tucked under the bright strip.
        donor = sorted((p for p in cut if p.z<.84101 and
                        (p.z<.481 or p.z>.53 or k*p.x>.986)),
                       key=lambda p:p.z)
        front = find('Wing | front shoulder')
        lip = find('Wing | hinge return')
        for i in range(9):
            # The shoulder naturally rolls into the door, eliminating
            # the flat edge underneath the cowl extension.
            v = i/8
            end = sample([(p.co.z,k*p.co.x) for p in list(door.data.vertices)[::11]],
                         .841+.112*v)
            if i == 8:
                end = .903
            for j in range(17):
                p = front.data.vertices[i*17+j].co
                p.x += k*(end - k*point(front,i*17+16).x)*smooth(j/16)
            lip.data.vertices[i].co = point(front,i*17+16)
        front.data.update()
        lip.data.update()
        front0 = [point(front,i*17) for i in range(9)]
        foot = [(-1.30,k*donor[-1].x)]+[(p.co.y,k*p.co.x) for p in list(front.data.vertices)[:17]]

        rows = []
        donor_curve = [(p.z,p.x) for p in donor]
        door_curve = [(p.z,p.x) for p in profile]
        for y in sorted({y for y,_ in foot} | {-1.30+.14*j/9 for j in range(1,9)}):
            t = smooth((y+1.30)/.379)
            row = [Vector((sample(donor_curve,z)*(1-t)+sample(door_curve,z)*t,y,z))
                   for z in sorted({p.z for p in profile+donor})]
            row[-1].x = k*sample(foot,y)
            rows.append(row)
        flank = put('Wing | front flank '+side,rows,k<0)
        put('Wing | fixed hinge jamb '+side,
            [rows[-1],[at(.828,-.921,p.z) for p in rows[-1]]], k<0)

        # Form the sharp fender ridge, blending into the curved cowl corner.
        cowl = find('Cowl | wing')
        top = [point(cowl,i) for i in range(7,-1,-1)]
        sidewall = [donor[-1]]+sorted((p for p in cut if .84101<p.z<.911),
                                      key=lambda p:p.z)
        crown = [sidewall[-1]]+sorted((p for p in cut if p.z>.911),
                                       key=lambda p:-k*p.x)
        ridge = align(sidewall,front0)+align(crown,[front0[-1]]+top)[1:]
        rows = []
        for j in range(10):
            t = j/9
            row = [a.lerp(b,smooth(t)) for a,b in ridge]
            for p in row:
                p.y = -1.30+.14*t
            row[0].x = donor[-1].x*(1-t)+k*.994*t
            row[-1].z = crown[-1].z*(1-t)+top[-1].z*t
            rows.append(row)
        nose = put('Wing | plenum transition '+side,rows,k<0)

        # Recreate the flared shoulder from the final sections of the
        # sail, the turned edge and the vertical wing to the trunk gutter.
        shoulder = find('Wing | rear shoulder')
        edge = find('Quarter | turned edge')
        sail = find('Pillar C | swept sail')
        start = ([point(shoulder,i*49+48) for i in range(10)]
                 + [point(edge,i*49+48) for i in range(3,-1,-1)]
                 + [point(sail,60*19+i) for i in range(17,-1,-1)])
        # Mid-crease lip and broad raised flutes level out towards the rear.
        end = sorted([v.co.copy() for v in mesh.vertices
                      if abs(v.co.y-2.05)<1e-5 and v.co.x*k>.68099 and v.co.z>.84099],
                     key=lambda p:p.z-k*p.x)
        turn = max(range(len(end)),key=lambda i:end[i].x*k if end[i].z>.89 else 0)
        blend = (align(start[:6],end[:2])+align(start[5:10],end[1:turn+1])[1:]
                 +align(start[9:14],end[turn:turn+3])[1:]
                 +align(start[13:],end[turn+2:])[1:])
        lower = sorted((v.co.y,k*v.co.x) for v in mesh.vertices
                       if abs(v.co.z-.841)<1e-5 and 1.63699<v.co.y<2.05001 and v.co.x*k>.94)
        gutter = sorted((v.co.y,v.co.z) for v in scene.objects['Boot skin'].data.vertices
                        if abs(v.co.x*k-.681)<1e-5 and v.co.z>.8)
        rows = []
        stations = {1.637+.413*j/24 for j in range(25)}
        stations.update(y for y,_ in lower+gutter if 1.63701<y<2.04999)
        for y in sorted(stations):
            t = (y-1.637)/.413
            row = [a.lerp(b,t) for a,b in blend]
            row[0].x = k*sample(lower,y)
            row[-1].z = sample(gutter,y)
            rows.append(row)
        tail = put('Wing | deck transition '+side,rows,k<0)
        # Return the open ends of the rocker to the original floor.
        sill = scene.objects['Lower sill '+side]
        for i,(x,y,z) in enumerate([(.84,-1.268,.254),(.862,-1.285,.278),
                                    (.884,-1.297,.302),(.91,-1.30,.338),
                                    (donor[0].x*k,-1.30,.342)]):
            sill.data.vertices[2*i].co = at(x,y,z)
        sill.data.update()

        # Reconcile the lighting across the separate stamped panels.
        def xz(p): return p.z-k*p.x
        def height(p): return p.z
        def along(p): return p.y
        def frontcut(p): return p.y+1.30
        def roll(p): return p.z-.841
        def backcut(p): return p.y-2.05
        def sailcut(p): return p.y-1.637

        boundary = line(source, lambda p: abs(frontcut(p))<1e-5 and p.x*k>.83899
                        and p.z>.84099, xz)
        sidecut = line(source, lambda p: abs(frontcut(p))<1e-5 and p.x*k>.912
                       and .34199<p.z<.84101 and not .481<p.z<.529, height)
        shoulder_line = [(-1.30,Vector((.84*k,.0,.54))),
                         (-1.16,Vector((.915*k,.0,.40))),
                         (-.921,Vector((.901*k,.0,.433)))]
        shoulder_light = (shoulder_line,along,roll,.041)
        blend_normals(front,[shoulder_light])
        blend_normals(flank,[(sidecut,height,frontcut,.122),shoulder_light])
        plenum = line(normals(front)+normals(cowl),
                      lambda p: abs(p.y+1.16)<1e-5, xz)
        blend_normals(nose,[(boundary,xz,frontcut,.076),
                            (plenum,xz,lambda p:p.y+1.16,.076),shoulder_light])

        tailcut = line(source, lambda p: abs(backcut(p))<1e-5
                       and p.x*k>.68099 and p.z>.84099,xz)
        blend_normals(shoulder,[(line(source,lambda p: abs(roll(p))<1e-5 and p.x*k>.94
                               and .968<p.y<1.638,along),along,roll,.035)])
        deck = line(normals(shoulder)+normals(edge)+normals(sail),
                    lambda p: abs(sailcut(p))<1e-5,xz)
        lower_light = line(source, lambda p: abs(roll(p))<1e-5 and p.x*k>.94
                           and 1.637-1e-5<p.y<2.05+1e-5, along)
        blend_normals(tail,[(tailcut,xz,backcut,.115),(deck,xz,sailcut,.112),
                            (lower_light,along,roll,.045)])
    reseat_beads(scene,shell,patches)
    return patches


def reseat_beads(scene,shell,patches):
    # Only the shell carries drops on these strips. Keep each bead intact.
    rain = scene.objects.get('Rain | '+shell.name)
    if not rain:
        return
    points,faces = [],[]
    for obj in patches:
        base = len(points)
        points.extend(v.co.copy() for v in obj.data.vertices)
        faces.extend(tuple(base+i for i in p.vertices) for p in obj.data.polygons)
    tree = BVHTree.FromPolygons(points,faces)
    bm = bmesh.new()
    bm.from_mesh(rain.data)
    seen = set()
    for v in bm.verts:
        x,y,z = v.co
        if v in seen or not ((1.634<y<2.053 and abs(x)>.677) or
                              (-1.303<y<-1.157 and abs(x)>.836)):
            continue
        group = {v}
        todo = [v]
        while todo:
            p = todo.pop()
            for e in p.link_edges:
                q = e.other_vert(p)
                if q not in group:
                    group.add(q)
                    todo.append(q)
        seen.update(group)
        base = [p for p in group if len(p.link_edges)==3]
        if not base:
            continue
        center = sum((p.co for p in base), Vector())/len(base)
        hit,n,_,_ = tree.ray_cast(center+Vector((0,0,.07)),(0,0,-1),.14)
        if hit is not None and n.z>.36:
            for p in group:
                p.co += hit-center
    bm.to_mesh(rain.data)
    bm.free()
    rain.data.update()


fit_panels()

