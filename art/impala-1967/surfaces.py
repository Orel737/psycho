"""Procedural 4K surface data for the Impala, in its rest pose."""
from pathlib import Path
import bpy
import numpy as np

SIZE=4096

def bake(root, name, generate):
    path=root/'Textures'/(name+'.jpg')
    if not path.exists():
        channel=generate(np.random.default_rng(1967))
        buf=np.ones((SIZE,SIZE,4),dtype=np.float32)
        buf[:,:,:3]=np.clip(channel[:,:,None],0,1)
        im=bpy.data.images.new(name,SIZE,SIZE,alpha=False,is_data=True)
        im.pixels.foreach_set(buf.ravel());im.update()
        im.file_format='JPEG'
        im.save(filepath=str(path),quality=92)
        bpy.data.images.remove(im)
    image=bpy.data.images.load(str(path),check_existing=True)
    image.colorspace_settings.name='Non-Color'
    image.filepath='//Textures/'+path.name
    assert image.size[:]==(SIZE,SIZE)
    return image

def cloudy(rng, nx, ny):
    # Continuous value noise along two axes with independently sized features.
    knots=rng.random((ny+1,nx+1),dtype=np.float32)-.5
    def grid(n):
        x=np.arange(SIZE,dtype=np.float32)*n/SIZE
        i=x.astype(np.int32);u=x-i.astype(np.float32)
        return i,u*u*(3-2*u)
    i,a=grid(nx);j,b=grid(ny)
    rows=knots[:,i]*(1-a)+knots[:,i+1]*a
    return rows[j]*(1-b[:,None])+rows[j+1]*b[:,None]

def lacquer(rng):
    # Atlas from the floor to the roof, road film below the beltline.
    v=np.arange(SIZE,dtype=np.float32)[:,None]/SIZE
    elevation=(v-.02)*2.9
    wash=cloudy(rng,53,25)
    salt=cloudy(rng,552,94)
    peel=rng.random((SIZE,SIZE),dtype=np.float32)-.5
    dirt=np.clip((.65-elevation+wash*.14+salt*.056)/.46,0,1)
    surface=.217+.044*wash+.008*peel+.017*salt+dirt**1.6*(.189+.087*peel+.076*salt)
    # Isolated short polishing arcs near each handle, then sparse long scuffs.
    for j in range(530):
        x=rng.integers(120,3960);y=rng.integers(385,3920)
        r=rng.integers(8,92);s=np.arange(-r,r)
        if j<260:
            x=int((rng.choice([-.136,.803])+2.8)/5.6*SIZE)+rng.integers(-62,62)
            y=int((.86/2.9+.02)*SIZE)+rng.integers(-43,43)
            r=rng.integers(4,29);s=np.arange(-r,r)
        line=y+(rng.normal()*.05*s+rng.normal()*s*s/(r*7)).astype(int)
        surface[line,x+s]+=(1-(s/r)**2)*rng.uniform(.047,.195)
    return surface

def pile(rng):
    fiber=rng.random((SIZE,SIZE),dtype=np.float32)-.5
    return .54+fiber*.24+np.roll(fiber,1,axis=0)*.16+cloudy(rng,23,26)*.12+cloudy(rng,1880,690)*.17

def apply(root):
    mats=bpy.data.materials
    trees=[]
    for m,name,producer in [(mats['01_Obsidian'],'LacquerWear_4K',lacquer),(mats['09_Carpet'],'LoopPile_4K',pile)]:
        tree=m.node_tree
        p=tree.nodes['Principled BSDF'].inputs
        tex=tree.nodes.new('ShaderNodeTexImage')
        tex.image=bake(root,name,producer);tex.label=name;tex.location=(-780,-1750)
        trees.append(tex)
        if m==mats['01_Obsidian']:
            # Front and rear aprons share the side atlas. Hood, deck and
            # roof occupy the upper half. All coordinates travel with the metal.
            for o in bpy.context.scene.objects:
                if o.type!='MESH' or o.hide_render or m.name not in o.data.materials:continue
                me=o.data
                uv=(me.uv_layers.active or me.uv_layers.new()).data
                for f in me.polygons:
                    if me.materials[f.material_index]!=m:continue
                    flat=abs((o.matrix_world.to_3x3().normalized()@f.normal).z)>.78
                    for li in f.loop_indices:
                        x,y,z=o.matrix_world@me.vertices[me.loops[li].vertex_index].co
                        uv[li].uv=((y+2.8)/5.6,.75+x/4.6 if flat else .02+z/2.9)
            mix=tree.nodes.new('ShaderNodeMixRGB');mix.location=(-206,-1610)
            mix.inputs[0].default_value=.58
            tree.links.new(p['Roughness'].links[0].from_socket,mix.inputs[1])
            tree.links.new(tex.outputs[0],mix.inputs[2])
            tree.links.new(mix.outputs[0],p['Roughness'])
            coat=tree.nodes.new('ShaderNodeMath');coat.operation='MULTIPLY';coat.location=(-205,-1820)
            coat.inputs[1].default_value=.54
            tree.links.new(tex.outputs[0],coat.inputs[0]);tree.links.new(coat.outputs[0],p['Coat Roughness'])
        else:
            tint=tree.nodes.new('ShaderNodeMixRGB');tint.blend_type='MULTIPLY'
            tint.location=(-350,180);tint.inputs[0].default_value=1
            tint.inputs[1].default_value=(.034,.032,.03,1)
            tree.links.new(tex.outputs[0],tint.inputs[2])
            tree.links.new(tint.outputs[0],p['Base Color'])
            bump=tree.nodes.new('ShaderNodeBump');bump.location=(-335,-470)
            bump.inputs['Strength'].default_value=.61;bump.inputs['Distance'].default_value=.0013
            tree.links.new(tex.outputs[0],bump.inputs['Height'])
            tree.links.new(bump.outputs[0],p['Normal'])
