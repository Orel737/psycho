"""Blender background conversion of the local GroveScape library.
Run from the game root with --factory-startup --disable-autoexec -P this.py
then use grove-pack.cjs to compress the game model's own material slots.
The library and the source textures are only read.
"""
import bpy
from pathlib import Path
from mathutils import Vector
import random, sys, math
import numpy as np

ROOT = Path.cwd()
LIB = ROOT / 'assets forest' / 'GroveScape Forest Generator.blend'
OUT = ROOT / 'output/Impala/grove'
OUT.mkdir(parents=True, exist_ok=True)
TYPES = [5, 8, 10, 15, 17, 7]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
with bpy.data.libraries.load(str(LIB), link=False) as (lib, chosen):
    chosen.objects = ['Tree'+str(k) for k in TYPES]
trees = chosen.objects
def image_for(src, leaves):
    for node in src.node_tree.nodes:
        if node.type != 'TEX_IMAGE' or not node.image: continue
        path = node.image.name
        if (leaves and node.outputs['Alpha'].is_linked) or (not leaves and
                ('albedo' in path.lower() or 'diff' in path.lower())):
            return bpy.data.images.load(str(LIB.parent/'textures'/path),check_existing=True)
    raise ValueError(src.name)

def material(src, leaves):
    m = bpy.data.materials.new('Spray_' + src.name if leaves else 'Wood_' + src.name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes.get('Principled BSDF')
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = image_for(src,leaves)
    nt.links.new(t.outputs['Color'],bs.inputs['Base Color'])
    if leaves:
        nt.links.new(t.outputs['Alpha'],bs.inputs['Alpha'])
        m.surface_render_method='DITHERED'
    bs.inputs['Roughness'].default_value=.83
    return m

cache = {}
for index,tree in enumerate(trees):
    sc.collection.objects.link(tree)
    for i,m in enumerate(tree.data.materials):
        if 'bark' not in m.name.lower() and 'lea' not in m.name.lower(): continue
        if m.name.startswith('Bark.'): continue
        if not m.name in cache:
            cache[m.name]=material(m,'lea' in m.name.lower())
        tree.data.materials[i]=cache[m.name]
    tree.location=(0,0,0)
bpy.context.view_layer.update()
def atlas():
    # Orthographic silhouettes of the full models, with neutral key and sky.
    # Each of the six squares has the same projected height and foot origin.
    for i,ob in enumerate(trees):
        height = ob.dimensions.z
        ob.scale=(1/height,)*3
        ob.location=((i%3-1)*1.30,0,(.5-i//3)*1.30-.50-min(c[2] for c in ob.bound_box)/height)
    data=bpy.data.cameras.new('Grove ortho')
    data.type='ORTHO'
    data.ortho_scale=3.90
    camera=bpy.data.objects.new('Tree plate',data)
    sc.collection.objects.link(camera)
    camera.location=(0,-4,0)
    camera.rotation_euler=(math.pi/2,0,0)
    sc.camera=camera
    sun=bpy.data.lights.new('Overcast gap','SUN')
    sun.energy=2.25
    sun.angle=.22
    key=bpy.data.objects.new('Key',sun)
    key.rotation_euler=(.65,-.58,-.36)
    sc.collection.objects.link(key)
    sc.world=bpy.data.worlds.new('Diffuse sky')
    sc.world.color=(.76,.82,.96)
    sc.render.engine='CYCLES'
    sc.cycles.samples=5
    sc.cycles.use_denoising=False
    sc.cycles.max_bounces=1
    sc.cycles.transparent_max_bounces=21
    sc.view_settings.view_transform='Standard'
    sc.render.resolution_x=1728
    sc.render.resolution_y=1152
    sc.render.resolution_percentage=100
    sc.render.film_transparent=True
    sc.render.image_settings.file_format='PNG'
    sc.render.image_settings.color_mode='RGBA'
    sc.render.filepath=str(OUT/'Grove.png')
    bpy.ops.render.render(write_still=True)

def simplify(tree, count, seed):
    # Preserve the real fork hierarchy. Build one new opaque mesh and one
    # double-sided cutout mesh for instancing, each normalized to unit height.
    import bmesh
    rand=random.Random(seed)
    me=tree.data
    height=tree.dimensions.z
    leaf=next(i for i,m in enumerate(me.materials) if m.name.startswith('Spray_'))
    wood=next(i for i,m in enumerate(me.materials) if m.name.startswith('Wood_'))
    base=min(p[2] for p in tree.bound_box)
    xyz=np.empty((len(me.vertices),3),dtype='f')
    me.vertices.foreach_get('co',xyz.ravel())
    xyz[:,2]-=base
    xyz/=height
    coords=np.empty((len(me.loops),2),dtype='f')
    me.uv_layers.active.data.foreach_get('uv',coords.ravel())
    # Leaf meshes have multiple triangles per connected spray. Fit the
    # original UV plane to each spray, keeping the original shape and axis.
    groups={}
    for face in me.polygons:
        if face.material_index!=leaf: continue
        ids={id(groups[v]):groups[v] for v in face.vertices if v in groups}
        group={}
        for prev in ids.values(): group.update(prev)
        for v,j in zip(face.vertices,face.loop_indices):group[v]=j
        for v in group:groups[v]=group
    islands=list({id(g):g for g in groups.values()}.values())
    rand.shuffle(islands)
    # A uniform sample preserves the density gradient all the way to the tip.
    size=min(3.25,.96*math.sqrt(len(islands)/count))
    size=max(1.02,size*.85)
    vs,fs,uvs=[],[],[]
    for group in islands[:count]:
        pts=xyz[list(group.keys())]
        uv=coords[list(group.values())]
        dims=np.ptp(uv,axis=0)
        if min(dims)<.001: continue
        corners=np.array([[0,0],[1,0],[1,1],[0,1]])*dims+uv.min(axis=0)
        center=pts.mean(axis=0)
        basis=np.linalg.lstsq(uv-uv.mean(axis=0),pts-center,rcond=1e-5)[0]
        q=(corners-uv.mean(axis=0))@basis
        if np.linalg.norm(q[0]-q[2])<.001: continue
        factor=min(.097/max(np.linalg.norm(q,axis=1)),size*(.84+.31*rand.random()))
        k=len(vs)
        fs.append([k,k+1,k+2,k+3])
        vs.extend(center+q*factor)
        uvs.extend(corners)
    foliage=bpy.data.meshes.new(tree.name+' crown')
    foliage.from_pydata(vs,[],fs)
    uv_layer=foliage.uv_layers.new()
    uv_layer.data.foreach_set('uv',np.array(uvs,dtype='f').ravel())
    foliage.materials.append(me.materials[leaf])
    leaves=bpy.data.objects.new(tree.name+'_Crown',foliage)
    sc.collection.objects.link(leaves)

    bm=bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index!=wood],context='FACES')
    # Imported bark seams split the mesh into thousands of face islands.
    # Weld coincident vertices but leave UV seams in loop space.
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.0008*height)
    # Avoid collapsed papery twig ends. Their colour silhouette is carried
    # by the sprays. Main limbs, roots and all major junctions survive.
    seen=set()
    twigs=[]
    for start in bm.faces:
        if start in seen: continue
        stack=[start]
        seen.add(start)
        chunk=[]
        while stack:
            f=stack.pop()
            chunk.append(f)
            for edge in f.edges:
                for other in edge.link_faces:
                    if other not in seen:
                        seen.add(other)
                        stack.append(other)
        area=sum(f.calc_area() for f in chunk)
        if area<height**2*.00125:twigs.extend(chunk)
    bmesh.ops.delete(bm,geom=twigs,context='FACES')
    for f in bm.faces:
        f.material_index=0
        f.smooth=True
    for v in bm.verts:
        v.co.z-=base
        v.co/=height
    bark=bpy.data.meshes.new(tree.name+' wood')
    bm.to_mesh(bark)
    bm.free()
    bark.materials.append(me.materials[wood])
    trunk=bpy.data.objects.new(tree.name+'_Stem',bark)
    sc.collection.objects.link(trunk)
    mod=trunk.modifiers.new('Preserve forks','DECIMATE')
    # Weight simplification towards fine twigs. Keep the trunk and root flare.
    twigs=trunk.vertex_groups.new(name='Crown')
    twigs.add([v.index for v in bark.vertices if v.co.z>.21],1.0,'REPLACE')
    mod.vertex_group=twigs.name
    mod.vertex_group_factor=100
    mod.ratio=min(1,3200/sum(len(f.vertices)-2 for f in bark.polygons))
    mod.use_collapse_triangulate=True
    bpy.context.view_layer.objects.active=trunk
    bpy.ops.object.modifier_apply(modifier=mod.name)
    print(tree.name,len(islands),'sprays ->',len(fs),'cards',len(trunk.data.polygons),'bark triangles',flush=True)
    bpy.data.objects.remove(tree,do_unlink=True)
    return trunk,leaves

def export():
    for i,tree in enumerate(list(trees)):
        simplify(tree,[655,840,870,770,420,950][i],1900+i)
    bpy.ops.export_scene.gltf(filepath=str(OUT/'Woodland.glb'),export_format='GLB',export_yup=True,
                              export_animations=False, export_cameras=False, export_lights=False,
                              export_apply=True, export_extras=False)

if 'atlas' in sys.argv: atlas()
else: export()
