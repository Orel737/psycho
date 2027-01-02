"""Bake a compact satin plating finish from the installed NODE-IT add-on.
Run in an empty background Blender process. Only the blended finish is saved.
"""
from pathlib import Path
import bpy
import numpy as np

dest = Path(__file__).resolve().parent/'Textures'/'VentPlating.png'
lib = Path(bpy.utils.resource_path('USER'))/'scripts/addons/Node-it/data/data.blend'
with bpy.data.libraries.load(str(lib), link=False) as (source, target):
    target.node_groups = ['Rough-it', 'Scratch-it']

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
bpy.ops.mesh.primitive_plane_add()
plane = bpy.context.object
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = 1
s.render.bake.margin = 0
m = bpy.data.materials.new('Nickel proof')
m.use_nodes = True
plane.data.materials.append(m)
nt = m.node_tree
new = nt.nodes.new
connect = nt.links.new
tex = new('ShaderNodeTexImage')
tex.image = bpy.data.images.new('Wear',width=512,height=512,float_buffer=True)
tex.image.colorspace_settings.name = 'Non-Color'
emit = new('ShaderNodeEmission')
connect(emit.outputs[0],nt.nodes['Material Output'].inputs[0])

def sample(group, choice, scale, angle):
    n = new('ShaderNodeGroup')
    n.node_tree = bpy.data.node_groups[group]
    n.inputs[choice].default_value = True
    n.inputs['Scale'].default_value = scale
    n.inputs['Rotation'].default_value = angle
    connect(n.outputs[0],emit.inputs[0])
    nt.nodes.active = tex
    bpy.ops.object.bake(type='EMIT')
    a = np.array(tex.image.pixels[:],np.float32).reshape(512,512,4)[:,:,0]
    lo, hi = np.percentile(a,[.05,99.95])
    print(group, lo, hi, a.std())
    assert hi > lo
    return np.clip((a-lo)/(hi-lo),0.,1.)

patina = sample('Rough-it','02',1.35,.32)
scratches = sample('Scratch-it','01',.85,.125)
if scratches.mean() > .5:
    scratches = 1 - scratches
# Blend across boundaries with a half-period offset for a seamless wrap.
v = .122 + .108*patina + .15*scratches
t = np.arange(512)/512
for axis in (0,1):
    w = np.clip(6*np.minimum(t,1-t),0,1).reshape((-1,1) if axis==0 else (1,-1))
    w = w*w*(3-2*w)
    v = v*w + np.roll(v,256,axis)*(1-w)
out = bpy.data.images.new('Worn plating',width=512,height=512,alpha=False)
out.colorspace_settings.name = 'Non-Color'
a = np.ones((512,512,4),np.float32)
a[:,:,:3] = v[:,:,None]
out.pixels.foreach_set(a.ravel())
out.update()
out.file_format='PNG'
out.save(filepath=str(dest))
print(dest, v.mean(), v.std())

