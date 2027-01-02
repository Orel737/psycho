"""1967 Impala factory A/C. Geometry in mm, +Y looks into the cabin.
Dimensions fitted to this dashboard. See README for factory parts photographs.
"""
from math import sin, cos, pi, radians, sqrt
from pathlib import Path
import bpy
import bmesh
from mathutils import Matrix, Vector

root = Path(__file__).resolve().parent
scene = bpy.context.scene
obs = scene.objects
mount = obs['Suspension']
materials = bpy.data.materials
pad = materials['04_Dash']
dark = materials['Interior | satin black bakelite']
liner = materials['Interior | tape felt']
alloy = materials['Cabin | horizontal brushed alloy']
nickel = materials['02_Brightwork'].copy()
nickel.name = 'Cabin | plated vent edges'
tree = nickel.node_tree
p = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
image = bpy.data.images.load(str(root/'Textures/VentPlating.png'), check_existing=True)
image.colorspace_settings.name = 'Non-Color'
image.filepath = '//Textures/VentPlating.png'
tex = tree.nodes.new('ShaderNodeTexImage')
tex.image = image
tex.label = 'NODE-IT • worn nickel'
tex.location = (p.location.x-410,p.location.y-250)
tree.links.new(tex.outputs[0], p.inputs['Roughness'])
p.inputs['Metallic'].default_value = .94

# Retain the original suspension pivot and slot the moulding over the cluster.
for ob in list(obs):
    if ob.name.split('.')[0] in {'Air outlet','Vent ring','Vent blade','Center vent','Vent louver'}:
        bpy.data.objects.remove(ob, do_unlink=True)

def mesh(name, verts, faces, mat, bevel=0, smooth=False, origin=(0,0,0), rot=None):
    m = bpy.data.meshes.new(name)
    m.from_pydata([Vector(q)*.001 for q in verts], [], faces)
    m.materials.append(mat)
    bm = bmesh.new()
    bm.from_mesh(m)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(m)
    bm.free()
    m.update()
    uv = m.uv_layers.new()
    for face in m.polygons:
        face.use_smooth = smooth
        axis = max(range(3), key=lambda i:abs(face.normal[i]))
        i,j = ((1,2),(0,2),(0,1))[axis]
        for k in face.loop_indices:
            v = m.vertices[m.loops[k].vertex_index].co
            pitch = .35 if mat == pad else .090
            uv.data[k].uv = (v[i]/pitch+.5, v[j]/pitch+.5)
    o = bpy.data.objects.new(name,m)
    scene.collection.objects.link(o)
    o.parent = mount
    o.matrix_parent_inverse = mount.matrix_world.inverted()
    o.location = Vector(origin)*.001
    if rot is not None:
        o.rotation_euler = rot.to_euler()
    if bevel:
        mod = o.modifiers.new('Rolled edge','BEVEL')
        mod.width = bevel*.001
        mod.segments = 3
        mod.harden_normals = True
    return o

def skin(name,rings,mat,origin,rot=None,closed=True):
    n = len(rings[0])
    pts = [p for ring in rings for p in ring]
    fs = []
    for j in range(len(rings) if closed else len(rings)-1):
        a,b = j*n,((j+1)%len(rings))*n
        for i in range(n):
            k = (i+1)%n
            fs.append((a+i,a+k,b+k,b+i))
    if not closed:
        fs += [tuple(range(n)),tuple(range(len(pts)-n,len(pts)))]
    return mesh(name,pts,fs,mat,0,True,origin,rot)

def block(name,mid,dims,mat,bevel=.4,rot=None):
    x,y,z = [d/2 for d in dims]
    pts = [(u*x,v*y,w*z) for w in (-1,1) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))]
    fs = [(3,2,1,0),(4,5,6,7)] + [(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]
    return mesh(name,pts,fs,mat,bevel,False,mid,rot)

def rounded(y,w,low,high,r):
    result = []
    for j,(x,z) in enumerate(((w-r,high-r),(-w+r,high-r),(-w+r,low+r),(w-r,low+r))):
        for i in range(6):
            a = (j+i/5)*pi/2
            result.append((x+r*cos(a),y,z+r*sin(a)))
    return result

def frame(name,profile,mat):
    return skin(name,[rounded(*p) for p in profile],mat,(0,0,0))

def blend_to_dash(o):
    # Local add-on asset is optional for clean builds on other machines.
    path = Path(bpy.utils.resource_path('USER'))/'extensions/user_default/easy_blend_normals/assets/SET MESH NORMAL.blend'
    if not path.is_file():
        return
    if 'Blend_Normals' not in bpy.data.node_groups:
        with bpy.data.libraries.load(str(path),link=False) as (_,data):
            data.node_groups = ['Blend_Normals']
    # The existing pad has a mirrored X scale. Sample a positive-scale copy
    # so the add-on doesn't interpolate the crown towards inward normals.
    dg = bpy.context.evaluated_depsgraph_get()
    pad_obj = obs['Dash pad']
    target = bpy.data.meshes.new_from_object(pad_obj.evaluated_get(dg))
    target.transform(pad_obj.matrix_world)
    if pad_obj.matrix_world.is_negative:
        target.flip_normals()
    proxy = bpy.data.objects.new('Dash surface',target)
    scene.collection.objects.link(proxy)
    bpy.context.view_layer.update()
    mod = o.modifiers.new('Easy Blend Normals | pad transition','NODES')
    mod.node_group = bpy.data.node_groups['Blend_Normals']
    for slot,val in [('Socket_2',proxy),('Socket_4',.008),('Socket_5',.85)]:
        getattr(mod.properties.inputs,slot).value = val
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    blended = bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg)
    assert len(blended.vertices)==len(o.data.vertices) and blended.uv_layers.active
    base = o.data
    normals = [n.vector.normalized() for n in blended.corner_normals]
    assert all(n.z > .9 for loop,n in zip(base.loops,normals)
               if base.vertices[loop.vertex_index].co.z > .931 and
               base.vertices[loop.vertex_index].co.y < -.63)
    o.modifiers.remove(mod)
    base.normals_split_custom_set(normals)
    bpy.data.objects.remove(proxy,do_unlink=True)
    bpy.data.meshes.remove(target)
    bpy.data.meshes.remove(blended)

def central():
    hood = frame('A/C | padded brow',[
        (-667,158,850,928,19),(-635,157,849,931.6,19),
        (-608,155,849,936.5,20),(-583,151,848,938,20),
        (-555,147,848,936,19),(-542,143,849,933,17),
        (-535,139,850,929,15),(-532,136,850,925,14),
        (-531,132,851,918,12),(-531,127,852,911,11),
        (-533,124,853,907,9),(-537,122,854,905,8),
        (-547,122,854,905,8),(-606,121,854,905,8),(-667,120,855,904,8)
    ],pad)
    blend_to_dash(hood)
    frame('A/C | black throat',[
        (-602,123,852,908,8),(-541,123,852,908,8),(-538,122,853,907,7),
        (-537,119,856,904,6),(-539,118,859,901,5),(-597,115,861,899,5)
    ],dark)
    block('A/C | shadow behind barrel',(0,-591,880),(236,5,46),liner)
    # GM Y15011 has two slots, a central vane and knurled end wheels.
    for j in (-1,0,1):
        y = -536.3 if j==0 else -541
        z = 880 + j*16.1
        block('A/C | horizontal vane',(0,y-12,z),(225,24,1.9),dark,.42)
        block('A/C | plated nose',(0,y,z),(225,2.25,2.15),nickel,.91)
    for x in (-78,0,78):
        block('A/C | divider',(x,-553,880),(1.8,24,34),dark,.42)
    for sign in (-1,1):
        # Lathe along local Y, then turn the entire wheel onto the X spindle.
        rot = Matrix.Rotation(pi/2,3,'Z')
        pos = (sign*114.6,-565.3,880)
        lathe('A/C | thumbwheel',pos,rot,
              [(1,-3),(29.35,-3),(29.9,-2.5),(29.9,2.5),(29.35,3),(1,3)],nickel,64)
        teeth, faces = [], []
        for j in range(-11,12):
            a = j*.067
            k = len(teeth)
            for x in (-2.55,2.55):
                for r,t in ((29.72,-.020),(30.38,-.009),(30.38,.009),(29.72,.020)):
                    teeth.append((x,r*cos(a+t),r*sin(a+t)))
            faces += [(k+i,k+i+1,k+i+5,k+i+4) for i in range(3)]
            faces += [(k,k+3,k+7,k+4),(k,k+1,k+2,k+3),(k+4,k+5,k+6,k+7)]
        mesh('A/C | rolled knurl',teeth,faces,alloy,origin=pos)

def lathe(name,pos,rot,profile,mat,n=48,closed=True):
    return skin(name,[[(r*cos(i*2*pi/n),y,r*sin(i*2*pi/n)) for i in range(n)]
                      for r,y in profile],mat,pos,rot,closed)

def side(sign):
    # Clear the door pad while keeping the rim below the switch fascia.
    pos = (sign*643,-566,562)
    tilt = Matrix.Rotation(radians(sign*8),3,'Z') @ Matrix.Rotation(radians(6),3,'X')
    lathe('A/C | lower housing',pos,None,[
        (38,-72),(46,-72),(49,-61),(49,-42),(48,-13),(48,-6),
        (47.4,-3),(46.5,-1),(45,0),(42.4,0),(41.7,-1),(41,-4),(40,-35)
    ],dark)
    lathe('A/C | escutcheon',pos,None,[
        (40,-2),(46,-2),(46.2,-.3),(45.7,.7),(44,1.6),
        (43,1.6),(41,1.2),(40.5,0)
    ],nickel)
    lathe('A/C | felt seat',pos,None,[(36,-38),(42,-38),(42,0),(38.9,.8),(38,-4)],liner)
    shell = [(38.9*cos(radians(a)),38.9*sin(radians(a))) for a in range(-35,38,4)]
    shell += [(30.6,23.9),(30,24.3),(29.2,24.3),(28.7,23.8),(28.6,22.2),(29.5,20.8)]
    lathe('A/C | ball lip',pos,tilt,shell+[(30,-22.5)],nickel)
    lathe('A/C | ball bore',pos,tilt,[(27.9,-26),(29.8,-26),(29.5,22.7),(28.6,23.2),(28,22)],dark)
    lathe('A/C | return duct',pos,None,[(34,-41),(37,-41),(37,-21),
          (29,-21),(26,-27),(24,-32),(17,-35),(10,-36)],liner,closed=False)
    for j in (-1,1):
        axle = Vector(pos)+tilt@Vector((j*28,0,0))
        lathe('A/C | trunnion',axle,tilt@Matrix.Rotation(j*pi/2,3,'Z'),
              [(2.6,-2),(3.1,-1),(3.1,3),(2.3,4),(1.5,4),(1.2,.5)],dark,16,False)
    for j in (-1,1):
        chord = sqrt(28.3**2-9.5**2)*2
        for name,y,depth,h,mat in [('baffle',1,43,2.1,dark),('edge',22.7,2.6,2.55,nickel)]:
            c = Vector(pos)+tilt@Vector((0,y,j*9.5))
            block('A/C | ball '+name,c,(chord,depth,h),mat,.81,tilt)
central()
side(-1)
side(1)
bpy.context.view_layer.update()
