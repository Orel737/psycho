"""Restore the four-door hardtop's rear quarter panels and the reveal moulding.

Called on the donor body after door separation, before weathering.
"""
import bpy
import bmesh
from mathutils import Vector
from math import cos, sin, pi


def build():
    scene = bpy.context.scene
    shell = next(o for o in scene.objects if 'original four' in o.name)
    paint, chrome, glass, rubber = shell.data.materials[:4]
    # Cut a clean, lightly tapered rear glass aperture. The original material
    # assignment covered whole triangles, including the outsides of the sails.
    top, bottom = 1.087, 1.486
    slope = .214
    def width(y):
        return .528 + slope * (y - top)

    bm = bmesh.new()
    bm.from_mesh(shell.data)
    def cut(where, normal):
        # Local cuts do not add supporting loops to doors, sills or the nose.
        verts = {v for v in bm.verts if .755 < v.co.y < 1.91 and v.co.z > .77}
        edges = {e for v in verts for e in v.link_edges}
        faces = {f for v in verts for f in v.link_faces}
        bmesh.ops.bisect_plane(bm, geom=[*verts,*edges,*faces], dist=.000001,
                               plane_co=where, plane_no=normal)
    for y in (top,bottom):
        cut((0,y,0),(0,1,0))
    for k in (-1,1):
        cut((k*width(top),top,0),(k,-slope,0))
    # Clip the painted donor flanges just behind the retractable rear pane.
    # Their original lower edge followed the old, more steeply rising glass.
    local = [v for v in bm.verts if abs(v.co.x)>.56 and -.20<v.co.y<1.1 and .74<v.co.z<1.36]
    for point,normal in [((0,.865,.976),(0,1,1.047)),((0,0,.964),(0,-.026,1))]:
        g=[*local,*{e for v in local for e in v.link_edges},*{f for v in local for f in v.link_faces}]
        bmesh.ops.bisect_plane(bm,geom=g,plane_co=point,plane_no=normal,dist=.000001)
        local = [v for v in bm.verts if abs(v.co.x)>.56 and -.20<v.co.y<1.1 and .74<v.co.z<1.36]
    flanges=[]
    for f in bm.faces:
        x,y,z=f.calc_center_median()
        if abs(x)>.72 and .042<y<.865-1.047*(z-.976) and .964+.026*y<z<1.259:
            flanges.append(f)
    if flanges:bmesh.ops.delete(bm,geom=flanges,context='FACES')
    # The original handles were thin disconnected pieces. The panel cut left
    # their outermost ends sitting on the quarter. Do not delete the skin.
    remnants=[]
    for f in bm.faces:
        if all(.966<v.co.y<1.014 and .85<v.co.z<.882 and abs(v.co.x)>.97 for v in f.verts):
            remnants.append(f)
    if remnants:
        bmesh.ops.delete(bm, geom=remnants, context='FACES')
    for f in bm.faces:
        x,y,z = f.calc_center_median()
        if y>.461 and z>.919:
            f.smooth = True
            f.material_index = 2 if top<y<bottom and abs(x)<width(y) else 0
        if .96<y<1.16 and abs(x)>.927 and .75<z<.918:
            f.material_index = 0
    # Tuck the swollen crease below each sail into the belt line and make
    # the returning edge of the quarter panel tangent to the new door.
    for v in bm.verts:
        x,y,z=v.co; k=1 if x>=0 else -1
        if abs(x)>.90 and .957<=z<=1.001 and .45<y<1.5:
            fade = max(0,min(1,(1.50-y)/.29))
            limit=.921-(z-.957)*.095
            if abs(x)>limit:
                v.co.x=k*(abs(x)*(1-fade)+limit*fade)
        if abs(x)>.875 and .968<y<1.275 and .723<z<.971:
            profile=[(.723,1.016),(.765,1.020),(.802,1.017),(.841,1.001),(.88,.980),(.905,.957),
                     (.923,.936),(.94,.919),(.951,.911),(.971,.919)]
            t=min(1,(1.275-y)/.246)*min(1,(z-.723)/.054)
            for (a,x0),(b,x1) in zip(profile,profile[1:]):
                if a<=z<=b:
                    section=x0+(x1-x0)*(z-a)/(b-a)
                    v.co.x=k*(abs(x)+(section-abs(x))*t*t*(3-2*t))
                    break
    bm.normal_update()
    bm.to_mesh(shell.data)
    bm.free()
    shell.data.update()

    # Retarget the normals of what used to be flat triangular glass to the
    # continuous steel arc across the roof and quarter. Keep all other split
    # normals, especially the hard swage around the wheel opening.
    def sat(x):
        x=max(0.,min(1.,x))
        return x*x*(3-2*x)
    me=shell.data
    normals=[n.vector.copy() for n in me.corner_normals]
    for f in me.polygons:
        x,y,z=f.center
        if not (.35<y<2.21 and z>.665):continue
        for i in f.loop_indices:
            x,y,z=me.vertices[me.loops[i].vertex_index].co
            k=1 if x>0 else -1
            x=abs(x)
            if f.material_index==2 and z>.97:
                n=Vector((k*.029*x,.545,.839)).normalized()
                normals[i]=n if f.normal.z>0 else -n
                continue
            if f.material_index or (f.normal.x*k<-.04 and x<.73):continue
            blend=sat((y-.41)/.16)*sat((2.11-y)/.53)
            if z>.933 and x>.5:
                t=sat((x-.51)/.383)
                u=sat((y-.73)/.819)
                b=sat((z-1.23)/.112)
                # A monotonic rise in the normal through the shoulder prevents
                # a second, inverted strip of reflection on the scanned sail.
                curl=sat((z-.932)/.411)
                target=Vector((k*(.782-.31*curl)*t,(.027+.25*u+.086*(1-t)),.623+.216*curl+.31*(1-t)))
                target=target.lerp(Vector((.242*k,.149,.958)),b).normalized()
                amount=blend*sat((x-.50)/.118)*sat((1.37-z)/.059)
                shoulder=Vector((k,.008,.781)).normalized()
                target=shoulder.lerp(target,sat((z-.933)/.116)).normalized()
            elif .755<z<.976 and x>.86:
                target=Vector((k,.008,.071+.71*sat((z-.766)/.128))).normalized()
                amount=blend*sat((z-.75)/.05)
            else:continue
            normals[i]=normals[i].lerp(target,amount).normalized()
    me.normals_split_custom_set(normals)
    me.update()

    def strip(name,points,material,r):
        # Build real radial sections so both Cycles and GLB preserve the profile.
        pts=[Vector(p) for p in points]
        verts=[];faces=[];uv=[]
        steps=8
        a=Vector((1,0,0))
        along=0.
        for i,p in enumerate(pts):
            if i:along+=(pts[i]-pts[i-1]).length
            t=(pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).normalized()
            if abs(t.dot(a))>.97:
                a=Vector((0,0,1))
            a=(a-t*a.dot(t)).normalized()
            b=t.cross(a).normalized()
            for j in range(steps):
                ang=j*2*pi/steps
                off=a*cos(ang)+b*sin(ang)
                verts.append(p+r*off);uv.append((along,j/steps))
                if i:
                    c=steps*i+j;d=steps*i+(j+1)%steps
                    faces.append((c-steps,d-steps,d,c))
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(verts,[],faces);mesh.update()
        mesh.materials.append(material)
        data=mesh.uv_layers.new().data
        for lp in mesh.loops:data[lp.index].uv=uv[lp.vertex_index]
        for p in mesh.polygons:p.use_smooth=True
        obj=bpy.data.objects.new(name,mesh)
        scene.collection.objects.link(obj)
        return obj

    # The rear window has two radiused reveals, one low and one at the roof.
    def slope_z(y,x):
        t=(y-top)/(bottom-top)
        return 1.262-.247*t+.006*sin(t*2*pi)-.005*(x/.60)**2
    for y in (top,bottom):
        pts=[(x,y,slope_z(y,x)) for x in [width(y)*i/25 for i in range(-25,26)]]
        strip('Backlight | seal',pts,rubber,.011)
        strip('Backlight | reveal',[(x,y+.005,z+.007) for x,y,z in pts],chrome,.0065)
    for k in (-1,1):
        ys=[top+(bottom-top)*i/37 for i in range(38)]
        pts=[(k*width(y),y,slope_z(y,width(y))) for y in ys]
        strip('Backlight | side gasket',pts,rubber,.012)
        strip('Backlight | side reveal',[(x,y+.005,z+.007) for x,y,z in pts],chrome,.0065)
    # Replace the floating OEM scan strip and hard miter with a radiused arch.
    for ob in list(scene.objects):
        if ob.name.split('.')[0] in ('Window molding','Door reveal'):
            bpy.data.objects.remove(ob,do_unlink=True)
    pane_shader = bpy.data.materials['Glass'].node_tree.nodes.get('Principled BSDF').inputs
    pane_shader['Roughness'].default_value=.056
    pane_shader['Alpha'].default_value=.122
    for k in (-1,1):
        tag='R'+('L' if k>0 else 'R')
        for child in bpy.data.objects['Glass_'+tag].children:
            child.location.x-=k*.0065
        arch=[(.906,-.929,.95),(.898,-.906,.981),(.768,-.561,1.257),
              (.761,-.535,1.276),(.756,-.516,1.284),(.752,-.489,1.288),
              (.752,.496,1.293),(.754,.535,1.291),(.759,.564,1.282),
              (.769,.588,1.263),(.823,.704,1.156),(.881,.817,1.049),
              (.896,.863,.997),(.905,.877,.975),(.909,.879,.963)]
        strip('Quarter | seal',[(k*(x-.005),y,z) for x,y,z in arch],rubber,.013)
        strip('Quarter | roof rail',[(k*(x+.003),y,z) for x,y,z in arch],chrome,.0084)
        strip('Quarter | belt reveal',[(k*.915,.881,.963),(k*.916,.877,.955),
                                        (k*.916,.857,.951),(k*.913,.709,.949)],chrome,.0065)

        # Folded C-pillar lip under the outer rail. Fill the light leak between
        # the straight side-glass rail and the original wavy reveal.
        stations=[(.755,.534,1.287),(.754,.552,1.276),(.764,.577,1.253),(.783,.628,1.207),
                  (.811,.685,1.152),(.838,.744,1.097),(.867,.801,1.041),(.898,.863,.976),(.91,.875,.959)]
        pts=[];faces=[]
        for i,(x,y,z) in enumerate(stations):
            pts.extend([(k*(x-.013),y,z),(k*(x-.02),y+.125,z+.008),(k*(x-.086),y+.125,z+.008)])
            if i:
                a=3*i
                for b in (a,a+1):
                    order=(b-3,b,b+1,b-2)
                    faces.append(order if k>0 else order[::-1])
        m=bpy.data.meshes.new('Quarter | reveal return')
        m.from_pydata(pts,[],faces);m.update()
        m.materials.append(rubber)
        for p in m.polygons:p.use_smooth=True
        scene.collection.objects.link(bpy.data.objects.new(m.name,m))

        # Fill the slot below the rear glass with a thin frame carried by
        # the door, not by the retractable window.
        rail=[(k*.912,.041,.951),(k*.912,.356,.961),(k*.911,.69,.971),(k*.911,.873,.978)]
        bead=strip('Quarter | lower window weatherstrip',rail,rubber,.009)
        door=bpy.data.objects['Door_R'+('L' if k>0 else 'R')]
        bead.parent=door
        bead.matrix_parent_inverse=door.matrix_world.inverted_safe()
