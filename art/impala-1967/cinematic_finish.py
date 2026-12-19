"""Cinematic finish for the 1967 Impala. Call build() with the car at rest.

Procedural material coordinates stay in metres and follow the moving panels.
Rain is separate geometry in one collection and can be hidden for dry takes.
"""
from math import sin, cos, pi, ceil
from random import Random
from collections import defaultdict

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

PAINT, CHROME = '01_Obsidian', '02_Brightwork'


def _exterior(m, chrome=False):
    nt=m.node_tree
    p=nt.nodes.get('Principled BSDF')
    s=p.inputs
    def node(kind,x,y,label):
        t=nt.nodes.new('ShaderNode'+kind)
        t.location=x,y
        t.label=label
        return t
    def connect(value,dest):
        if isinstance(value,bpy.types.NodeSocket):
            nt.links.new(value,dest)
        else:
            dest.default_value=value
    def noise(v,scale,x,y,name,detail=2):
        t=node('TexNoise',x,y,name)
        connect(v,t.inputs['Vector'])
        t.inputs['Scale'].default_value=scale
        t.inputs['Detail'].default_value=detail
        t.inputs['Roughness'].default_value=.62
        return t.outputs['Fac']
    def math(op,a,b,x,y,name,clamp=False):
        t=node('Math',x,y,name)
        t.operation=op
        t.use_clamp=clamp
        connect(a,t.inputs[0])
        connect(b,t.inputs[1])
        return t.outputs[0]
    def remap(q,lo,hi,mn,mx,x,y,name):
        t=node('MapRange',x,y,name)
        for i,a in enumerate([q,lo,hi,mn,mx]):
            connect(a,t.inputs[i])
        t.clamp=True
        t.interpolation_type='SMOOTHERSTEP'
        return t.outputs[0]
    # Use object-basis coordinates, so rotating a hinge never slides the dust.
    v=node('TexCoord',-2160,400,'Object space · meters').outputs['Object']
    def attribute(key,y):
        t=node('Attribute',-2160,y,key)
        t.attribute_type='OBJECT'
        t.attribute_name=key
        return t
    up=attribute('FinishAxisZ',-20).outputs['Vector']
    z0=attribute('FinishHeight',-260).outputs['Fac']
    dot=node('VectorMath',-1940,30,'Height above pivot')
    dot.operation='DOT_PRODUCT'
    connect(v,dot.inputs[0]);connect(up,dot.inputs[1])
    z=math('ADD',dot.outputs['Value'],z0,-1710,55,'Rest height')
    macro=noise(v,10,-1920,-310,'Rain wash',3)
    grain=noise(v,490,-1920,-730,'Mineral specks')
    drift=remap(macro,.12,.88,-.097,.097,-1670,-255,'Salt line')
    wav=math('ADD',z,drift,-1450,80,'Splash reach')
    fade=remap(wav,.24,.63,1.,0.,-1240,120,'Low body only')
    dirt=remap(grain,.26,.79,.008,.095 if chrome else .134,-1420,-380,'Fine silt')
    weight=math('MULTIPLY',dirt,fade,-1020,100,'Road film')
    # Dark pigment under a separate high-gloss coat. Preserve the input maps.
    old=s['Base Color'].links[0].from_socket.node
    old.location=(-1050,800)
    if old.inputs[2].links:
        old.inputs[2].links[0].from_node.location=(-1480,1020)
    old.inputs[1].default_value=(.64,.685,.738,1) if chrome else (.0027,.00345,.00465,1)
    col=node('MixRGB',-600,800,'Damp road dust')
    connect(weight,col.inputs[0]);connect(old.outputs[0],col.inputs[1])
    col.inputs[2].default_value=(.11,.087,.061,1)
    connect(col.outputs[0],s['Base Color'])
    s['Metallic'].default_value=.979 if chrome else .49
    if chrome:
        def polish(vec,lo,hi,y):
            d=node('VectorMath',-1690,y,'Polish direction')
            d.operation='MULTIPLY'
            connect(v,d.inputs[0])
            d.inputs[1].default_value=vec
            brush=noise(d.outputs[0],1,-1480,y,'Hairlines',1.1)
            return remap(brush,lo,hi,0.,1.,-1260,y,'Isolated scratches')
        cut_a=polish((76,64,3610),.647,.762,-1010)
        cut_b=polish((115,3220,61),.673,.78,-1410)
        cut=math('MAXIMUM',cut_a,cut_b,-980,-970,'Cross-polish')
        hair=math('MULTIPLY',cut,.156,-770,-900,'Patina')
        soft=remap(macro,.26,.76,.096,.163,-940,-465,'Aged nickel')
        rough=math('ADD',soft,hair,-550,-448,'Chrome scatter')
        h=cut
    else:
        s['Coat Weight'].default_value=1.
        s['Coat IOR'].default_value=1.51
        rough=remap(macro,.16,.86,.147,.212,-820,-416,'Pigment')
        coat=math('MULTIPLY',weight,1.7,-800,-94,'Dust on lacquer')
        connect(math('ADD',coat,.088,-560,-82,'Wet gloss'),s['Coat Roughness'])
        h=noise(v,820,-965,-890,'Orange peel',1.8)
    connect(math('ADD',rough,weight,-343,-321,'Finish roughness'),s['Roughness'])
    bump=node('Bump',-280,-639,'Hairline wear' if chrome else 'Clearcoat microstructure')
    connect(h,bump.inputs['Height'])
    bump.inputs['Distance'].default_value=.000008 if chrome else .000022
    bump.inputs['Strength'].default_value=.21 if chrome else .245
    connect(bump.outputs[0],s['Normal' if chrome else 'Coat Normal'])
    p.location=(45,510)
    nt.nodes['Material Output'].location=(470,510)


def _rain_mat():
    m=bpy.data.materials.new('Rain | water 1.333')
    if not m.use_nodes:m.use_nodes=True
    m.diffuse_color=(.7,.87,.96,.43)
    nt=m.node_tree
    p=nt.nodes['Principled BSDF'].inputs
    p['Base Color'].default_value=(.955,.985,1,1)
    p['Transmission Weight'].default_value=1.
    p['Roughness'].default_value=.036
    p['IOR'].default_value=1.333
    # Small-scale highlights must survive temporal filtering and denoising.
    p['Specular IOR Level'].default_value=.79
    p['Coat Weight'].default_value=.54
    p['Coat Roughness'].default_value=.068
    p['Coat IOR'].default_value=1.333
    return m

def _weather():
    scene=bpy.context.scene
    rain=bpy.data.collections.new('Rain | hide for dry takes')
    scene.collection.children.link(rain)
    rng=Random(196719)
    r=rng.random
    U=rng.uniform
    verts,faces,refs=[],[],[]
    # BVH over the actual exterior. The panel owning the hit is also the
    # parent of its bead mesh, including roll-down windows.
    for o in list(scene.objects):
        if o.type!='MESH' or o.hide_render:continue
        mats=[m.name if m else '' for m in o.data.materials]
        if not any(m.startswith(('Glass',PAINT)) for m in mats):continue
        if o.name.startswith(('Rain |','Body | sill')):continue
        w=o.matrix_world
        n=len(verts)
        verts.extend(w @ v.co for v in o.data.vertices)
        for p in o.data.polygons:
            mat=mats[p.material_index]
            if not mat.startswith(('Glass',PAINT)):continue
            faces.append(tuple(n+i for i in p.vertices))
            refs.append((o,mat.startswith('Glass')))
    if not faces:raise ValueError('No paint or glass found to receive rain')
    bvh=BVHTree.FromPolygons(verts,faces)
    streams=defaultdict(lambda:([],[]))
    count=0
    Z=Vector((0,0,1))
    def hit_at(kind,a,b,side):
        if kind=='side':
            origin=(side*1.5,a,b)
            direction=Vector((-side,0,0))
        else:
            origin=(a,b,2)
            direction=Vector((0,0,-1))
        point,n,i,dist=bvh.ray_cast(origin,direction,3.)
        if point is None:return None
        carrier,glass=refs[i]
        if (kind in ('side','front','back'))!=glass:return None
        if kind=='side' and side*point.x<.68:return None
        if kind=='front' and (point.z<.986 or abs(n.y)<.33):return None
        if kind=='back' and point.z<1.025:return None
        if kind=='hood' and point.z<.825:return None
        if kind=='top' and point.z<1.275:return None
        if kind=='deck' and point.z<.8:return None
        if n.dot(direction)>0:n=-n
        if n.dot(direction)>-.435:return None
        return point,n,carrier
    def add_bead(hit,radius,glass,streak):
        nonlocal count
        count+=1
        p,n,owner=hit
        vs,fs=streams[owner]
        # Project gravity along the tangent for pear-shaped beads on glass.
        if glass:
            v=(Z-n*n.z).normalized()
            u=v.cross(n).normalized()
        else:
            u=Vector((0,1,0)).cross(n).normalized()
            v=n.cross(u)
        width=radius*U(.8,1.)
        length=radius*(U(1.03,1.42) if glass else U(.88,1.13))
        if streak:length*=1.36
        h=radius*(U(.43,.665) if glass else U(.53,.83))
        sides=9 if radius>.0019 else 7 if radius>.00096 else 5
        phase=U(0,pi)
        polar=[]
        for j in range(sides):
            theta=j*2*pi/sides+phase
            a,b=cos(theta),sin(theta)
            polar.append((u*(width*a*(1.-.245*b if glass else 1.))+v*(length*b))*U(.91,1.07))
        rings=[(1,-.134),(.883,.397),(.565,.83)] if sides>5 else [(1,-.15),(.696,.685)]
        for q,(rad,dz) in enumerate(rings):
            base=len(vs)
            for j,d in enumerate(polar):
                vs.append(p+d*rad+n*(h*dz))
                if q:
                    here=base+j; nxt=base+(j+1)%sides
                    fs.append((here-sides,nxt-sides,nxt,here))
        tip=len(vs)
        vs.append(p+n*h)
        for j in range(sides):
            fs.append((base+j,base+(j+1)%sides,tip))
        return v
    def trail(kind,a,b,side,carrier,radius):
        # Trace along the real, curved pane rather than a flat decal.
        vs,fs=streams[carrier]
        run=U(.026,.166)
        steps=ceil(run/.0047)
        drift=U(-.119,.119)
        wobble=U(.00021,.0012)
        phase=U(0,6.28)
        last=None
        for j in range(steps+1):
            f=j/steps
            dx=run*f
            dy=dx*drift+wobble*(sin(172*dx+phase)-sin(phase))
            hit=hit_at(kind,a+dy,b+dx*(1 if kind=='side' else .73 if kind=='front' else -.80),side)
            if hit is None or hit[2]!=carrier:break
            p,n,_=hit
            if last is not None and (p-last).length>.010:break
            last=p
            u=(Z.cross(n)).normalized()
            w=radius*(.421-.247*f)*U(.68,1.16)
            if f==1:w*=.13
            base=len(vs)
            vs.extend([p-u*w-n*.08*w,p+n*.46*w,p+u*w-n*.08*w])
            if j:
                for k in (base,base+1):
                    fs.append((k-3,k-2,k+1,k))
    occupied=set()
    def region(kind,num,a0,a1,b0,b1,side=0):
        glass=kind in ('side','front','back')
        for j in range(num):
            a,b=U(a0,a1),U(b0,b1)
            hit=hit_at(kind,a,b,side)
            if not hit:continue
            cell=tuple(round(t/.005) for t in hit[0])
            if cell in occupied:continue
            occupied.add(cell)
            radius=.00053+r()**2.13*(.00237 if glass else .00278)
            streak=glass and radius>.00164 and r()<.112
            add_bead(hit,radius,glass,streak)
            if streak:trail(kind,a,b,side,hit[2],radius)
    region('hood',8050,-.932,.932,-2.538,-1.13)
    region('front',4320,-.774,.774,-1.032,-.543)
    for side in [-1,1]:region('side',2080,-.779,.785,.988,1.29,side)
    region('top',1340,-.69,.69,-.59,1.05)
    region('back',880,-.74,.74,1.025,1.506)
    region('deck',730,-.855,.855,1.6,2.485)
    material=_rain_mat()
    objects=[]
    for carrier,(points,polys) in streams.items():
        if not points:continue
        name='Rain | '+carrier.name
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(points,[],polys)
        mesh.polygons.foreach_set('use_smooth',[True]*len(polys))
        mesh.materials.append(material)
        mesh.update()
        obj=bpy.data.objects.new(name,mesh)
        rain.objects.link(obj)
        obj.parent=carrier
        obj.matrix_parent_inverse=carrier.matrix_world.inverted_safe()
        obj.visible_shadow=False
        obj.visible_diffuse=False
        obj.display_type='WIRE'
        objects.append(obj)
    rain['Drops']=count
    print('Rain:',count,'beads on',[o.parent.name for o in objects])
    return rain


def build():
    """Finish the body while panels are at rest. Return the rain collection."""
    bpy.context.view_layer.update()
    for o in bpy.context.scene.objects:
        if o.type not in ('MESH','CURVE','FONT'):continue
        if not any(m and m.name in (PAINT,CHROME) for m in o.data.materials):continue
        o['FinishAxisZ']=list(o.matrix_world.row[2].xyz)
        o['FinishHeight']=float(o.matrix_world.translation.z)
    _exterior(bpy.data.materials[PAINT])
    _exterior(bpy.data.materials[CHROME],True)
    return _weather()
