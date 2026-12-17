"""Rebuild from the repository root with Blender --background --factory-startup -P tools/make_presence.py.
The 23 joint names and original bind rotations are retained in the lightweight motion library.
Coordinates in poses are Y up, +Z forward, metres. Preview camera looks back at the bed.
"""
import bpy, math, json, struct, copy, tempfile
from mathutils import Quaternion as Q, Vector as V
from math import pi, sin, cos, sqrt
from pathlib import Path
root = Path(__file__).resolve().parents[1]
target = root/'assets_data/investigation'
out = root/'output/blender'
out.mkdir(exist_ok=True,parents=True)
def read(path):
    raw = path.read_bytes()
    end = struct.unpack_from('<I',raw,12)[0]+20
    return json.loads(raw[20:end]),bytearray(raw[end+8:])
def write(path,g,b):
    b.extend(bytes(-len(b)%4))
    g['buffers']=[{'byteLength':len(b)}]
    h=json.dumps(g,separators=(',',':')).encode()
    h+=b' '*(-len(h)%4)
    path.write_bytes(struct.pack('<4sIIII',b'glTF',2,len(b)+len(h)+28,len(h),0x4e4f534a)+h+struct.pack('<II',len(b),0x004e4942)+b)
origin,payload=read(root/'Meshy_Wraith_Animated.glb')
nodes=origin['nodes'][:23]
keys=[n['name'].split(':')[-1] for n in nodes]
parent={keys[i]:keys[j] for j,n in enumerate(nodes) for i in n.get('children',[])}
def quat(n):
    x,y,z,w=n.get('rotation',[0,0,0,1])
    return Q((w,x,y,z)).normalized()
loc={k:V(n.get('translation',[0,0,0])) for k,n in zip(keys,nodes)}
rest={}
for k,n in reversed(list(zip(keys,nodes))):
    rest[k]=rest.get(parent.get(k),Q())@quat(n)
def ramp(t,a=0,b=1):
    s=min(1,max(0,(t-a)/(b-a)))
    return s*s*(3-2*s)
X,Y,Z=(V(a) for a in [(1,0,0),(0,1,0),(0,0,1)])
def pose(kind,t):
    turn=ramp(t,.09,1.1)
    sit=kind=='SeatTurn'
    floor=kind in ('CeilingCrawl','UnderBed')
    run=kind=='HuntRun'
    walk=kind=='Walk'
    attack=kind=='ScreamAttack'
    peek=kind.startswith('Jamb')
    push=kind=='UnderBed'
    k=ramp(t,1.04,1.37) if push else ramp(t,0,.28) if attack else 0
    side=-1 if kind=='JambRight' else 1
    lean=ramp(t,.05,1.13) if peek else 0
    u=t*2*pi/period
    swing=sin(u)
    xyz=V((.016*swing,.891-.01*cos(2*u),0))
    pitch=.125+.018*cos(u)
    tilt=-.045
    yaw=.056*swing
    neck=-.06
    glance=.22*sin(u)
    if run or walk:
        pitch=.42 if run else .17
        xyz.y=(.792 if run else .856)-(.041 if run else .017)*cos(2*u)
        tilt=.054*cos(u)
        yaw=.22*swing
        neck=-pitch
        glance=-yaw
    if sit:
        xyz=V((0,.68,0))
        pitch=.28-.19*turn
        yaw=.94*ramp(t,.35,1.22)
        glance=1.49*turn
        tilt=-.19*turn
        neck=.36-.59*turn
    if peek:
        tilt=-side*.54*lean
        glance=-side*.41*lean
        yaw=.18*side*lean
        pitch=.08
        neck=-.04
    if floor:
        xyz=V((.029*swing,.475-.033*cos(2*u),0))
        pitch=1.55+.04*sin(u)
        neck=-1.26
        yaw=.08*swing
        tilt=.06*cos(u)
        if push:
            # Pull forward on alternate palms, pause with a lifted chin, then spring.
            phase=min(1,t/.97)*2*pi
            pull=sin(phase)*(1-k)
            rise=ramp(t,.62,1.04)
            xyz=V((-.046*pull,.142+.024*sin(phase)**2+.055*rise+.41*k,0))
            pitch=1.67-.18*rise-.58*k
            neck=-.97-.43*rise+.31*k
            yaw=-.11*pull
            glance=.21*(1-rise)
            tilt=-.16*cos(phase)*(1-k)+.09*k
    if attack:
        pitch=.15+.54*k-.27*ramp(t,.39,.76)
        tilt=.25-.39*k
        neck=-pitch-.19
        xyz.y=.852-.05*k
    if kind=='Overhead':
        pitch=.76+.38*turn
        neck=.32
        tilt=.18*sin(u)
    # Let the hips roll down into a prone position before the shoulders clear the bed.
    prone=(1-ramp(t,.6,1.23)) if push else 0
    rot={'Hips':Q(Y,-yaw*.12)@Q(X,1.57*prone)}
    points={'Hips':xyz}
    def aim(a,b,d):
        old=rest[a]@loc[b]
        rot[a]=old.rotation_difference(V(d))@rest[a]
    def joint(a):
        p=parent[a]
        points[a]=points[p]+rot[p]@loc[a]
        return points[a]
    def bend(a,b,c,d,guide):
        # Two-link inverse kinematics with a knee / elbow pole.
        start=joint(a)
        line=V(d)-start
        n=line.normalized()
        s1,s2=loc[b].length,loc[c].length
        d=min(s1+s2-.0005,max(abs(s1-s2)+.001,line.length))
        along=(s1*s1-s2*s2+d*d)/(2*d)
        pole=V(guide)
        pivot=n*along+(pole-n*pole.dot(n)).normalized()*sqrt(max(0,s1*s1-along*along))
        aim(a,b,pivot)
        joint(b)
        aim(b,c,n*d-pivot)
        joint(c)
    for i,name in enumerate(['Spine','Spine1','Spine2','Neck','Head']):
        f=[.4,.74,1,1,1][i]
        f+=(1-f)*prone
        r=[0,0,0,.54,1][i]
        joint(name)
        rot[name]=Q(Z,tilt*(f+.56*r))@Q(Y,yaw*f+glance*r)@Q(X,pitch*f+neck*r)@rest[name]
    rot['VeilBack']=Q(X,pitch*.66)@rest['VeilBack']
    for sideName,s in [('Left',1),('Right',-1)]:
        sgn=s*swing
        up,leg,foot,toe,shoulder,arm,elbow,hand=[sideName+word for word in ['UpLeg','Leg','Foot','ToeBase','Shoulder','Arm','ForeArm','Hand']]
        joint(shoulder)
        rot[shoulder]=rot['Spine2']@rest['Spine2'].inverted()@rest[shoulder]
        a=points[shoulder]+rot[shoulder]@loc[arm]
        ankle=(s*.165,.092,.034*s)
        handEnd=a+V((s*.079,-.55,.07+.055*s*swing))
        pole=(s,.1,-1)
        knee=(s*.12,0,1)
        if run or walk:
            lift=max(0,-s*cos(u))
            ankle=(s*.119,.093+(.298 if run else .127)*lift**1.65,(.416 if run else .279)*sgn-.145*lift)
            handEnd=a+V((s*.112,-.31+.146*sgn,-sgn*(.43 if run else .265)+.117))
            pole=(s*.55,-1,-1)
        if sit:
            ankle=(s*.183,.144,.376)
            handEnd=(s*.169,.703,.326) if s>0 else (-.247,.66,.042)
        if peek and s==side:
            handEnd=(s*.334,1.227+.031*lean,.38)
            pole=(s,-1,-.33)
        if floor:
            ankle=(s*.34,.114+.12*max(0,s*cos(u)),-.31-.154*sgn)
            knee=(s,-.45,1)
            handEnd=(s*.364,.087+.092*max(0,s*cos(u)),.551+.17*sgn)
            pole=(s,.48,-1)
        if push:
            reach=s*pull
            lift=max(0,s*cos(phase))*(1-rise)
            ankle=(s*(.22-.068*reach),.095+.035*lift,-.57-.132*reach)
            knee=(s,-.11,.76)
            handEnd=(s*(.29+.052*k-.048*reach),.069+.086*lift+.64*k,.853+.156*reach+.117*k)
            pole=(s,.08+.44*k,-.72)
        if kind=='Overhead':
            handEnd=(s*.305,.62,.695)
        if attack:
            handEnd=a+V((s*(.31-.19*k),-.31+.325*k,.098+.58*k))
        bend(up,leg,foot,ankle,knee)
        rot[foot]=Q(X,.65*max(0,-s*cos(u)) if run else 0)@rest[foot]
        rot[toe]=rot[foot]@rest[foot].inverted()@rest[toe]
        bend(arm,elbow,hand,handEnd,pole)
        rot[hand]=rot[elbow]@rest[elbow].inverted()@rest[hand]
        if floor:
            rot[hand]=Q(X,-1.05)@rest[hand]
            if push:rot[hand]=rot[hand].slerp(rot[elbow]@rest[elbow].inverted()@rest[hand],k)
    return xyz,[(rot.get(parent.get(a),Q()).inverted()@rot[a]).normalized() for a in keys]
def build(g,b,clips):
    def data(vals,n):
        v=len(g['bufferViews'])
        ptr=len(b)
        b.extend(struct.pack('<%sf'%len(vals),*vals))
        g['bufferViews'].append({'buffer':0,'byteOffset':ptr,'byteLength':len(b)-ptr})
        a={'bufferView':v,'componentType':5126,'count':len(vals)//n,'type':{1:'SCALAR',3:'VEC3',4:'VEC4'}[n]}
        if n==1:a.update(min=[vals[0]],max=[vals[-1]])
        g['accessors'].append(a)
        return len(g['accessors'])-1
    g['animations']=[]
    for name,times,frames in clips:
        anim={'name':name,'channels':[],'samplers':[]}
        ti=data(times,1)
        for i in range(24):
            vals=[]
            for pos,qs in frames:
                if i==23: vals.extend(pos)
                else:
                    q=qs[i];vec=[q.x,q.y,q.z,q.w]
                    if vals and sum(x*y for x,y in zip(vec,vals[-4:]))<0:vec=[-x for x in vec]
                    vals.extend(vec)
            anim['channels'].append({'sampler':i,'target':{'node':min(i,22),'path':'translation' if i==23 else 'rotation'}})
            anim['samplers'].append({'input':ti,'output':data(vals,3 if i==23 else 4),'interpolation':'LINEAR'})
        g['animations'].append(anim)
clips=[]
for name,period in [('Idle',4.2),('Walk',1.08),('HuntRun',.59),('ScreamAttack',.87),('JambLeft',1.38),('JambRight',1.38),('SeatTurn',1.55),('CeilingCrawl',1.68),('UnderBed',1.44),('Overhead',1.4)]:
    count=max(14,round(period*(30 if name=="UnderBed" else 18)))
    times=[period*i/count for i in range(count+1)]
    clips.append((name,times,[pose(name,t) for t in times]))
# Retarget user-supplied Meshy mocap in model space; retain the target bone
# rolls and link lengths. World travel belongs to navigation, never to hips.
def retarget(file):
    g,blob=read(file)
    joints=g['skins'][0]['joints']
    byname={g['nodes'][j]['name'].split(':')[-1]:j for j in joints}
    ids=set(joints)
    pars={j:i for i in joints for j in g['nodes'][i].get('children',[]) if j in ids}
    # Resolve in hierarchy order, independent of exporter index convention.
    def level(i):return 1+level(pars[i]) if i in pars else 0
    hierarchy=sorted(joints,key=level)
    default={}
    for i in hierarchy:
        default[i]=default.get(pars.get(i),Q())@quat(g['nodes'][i])
    corrections={}
    for k in keys:
        if k not in byname:continue
        a=default[byname[k]]
        dest=rest[k]
        # Terminal bones (and the torso) use the relative bind delta.
        # Limbs use the bone axis itself to keep hand and foot contact.
        if k.endswith(('Arm','Leg')):
            dest=(dest@Y).rotation_difference(a@Y)@dest
        corrections[k]=a.inverted()@dest
    def values(i):
        acc=g['accessors'][i]
        assert acc['componentType']==5126
        view=g['bufferViews'][acc['bufferView']]
        n={'SCALAR':1,'VEC3':3,'VEC4':4}[acc['type']]
        p=view.get('byteOffset',0)+acc.get('byteOffset',0)
        return [struct.unpack_from('<'+'f'*n,blob,p+j*view.get('byteStride',4*n)) for j in range(acc['count'])]
    def sample(name,alias,start=0,stop=None,loop=True,speed=1):
        a=next(a for a in g['animations'] if a['name']==name)
        samples={}
        for ch in a['channels']:
            i=ch['target']['node']
            attr=ch['target']['path']
            if attr!='rotation' and i!=byname['Hips']:continue
            sampler=a['samplers'][ch['sampler']]
            samples[i,attr]=values(sampler['output'])
        times=[t[0] for t in values(sampler['input'])]
        stop=len(times)-1 if stop is None else stop
        ts=[(times[i]-times[start])/speed for i in range(start,stop+1)]
        path=samples[byname['Hips'],'translation']
        frames=[]
        for i in range(start,stop+1):
            f=(i-start)/(stop-start)
            raw={}
            for j in hierarchy:
                x,y,z,w=samples[j,'rotation'][i]
                raw[j]=raw.get(pars.get(j),Q())@Q((w,x,y,z)).normalized()
            absolute={}
            for k in corrections:absolute[k]=raw[byname[k]]@corrections[k]
            absolute['VeilBack']=absolute['Hips']@rest['VeilBack']
            delta=V(path[i])-V(path[start]).lerp(V(path[stop]),f)
            hip=V((delta.x*.75,path[i][1]*.885,delta.z*.76))
            # Keep the measured distance on the root. The encounter sampler splits
            # it out so the same footwork covers a short doorway or a long hall.
            if alias=='RushStart':
                hip.z=path[i][2]-path[start][2]
            if alias=='CeilingCrawl':
                hip.x=max(-.11,min(.11,hip.x))
                hip.z=max(-.086,min(.086,hip.z))
                # Keep the inverted face visible from below, preserving the side glance.
                desired=Q(Y,.86*sin(2*pi*f) ** 3)@Q(X,-.43)
                absolute['Head']=absolute['Head'].slerp(desired,.78)
                absolute['Neck']=absolute['Neck'].slerp(desired,.39)
            if alias=='ScreamAttack':
                reach=ramp(f,.02,.29)
                absolute['Head']=absolute['Head'].slerp(Q(Z,.14*sin(2*pi*f))@Q(X,-.055),.83*reach)
                absolute['Neck']=absolute['Neck'].slerp(Q(),.33*reach)
            # Keep planted feet at floor height, retaining the airborne run phase.
            points={'Hips':V()}
            for k in reversed(keys[:-1]):points[k]=points[parent[k]]+absolute[parent[k]]@loc[k]
            if alias in ('Walk','HuntRun','Limp','Stalk','ScreamAttack','RushStart'):
                base=max(-points[s+'Foot'].y+.083 for s in ('Left','Right'))
                hip.y=base+min(.09,max(0,hip.y-base))*(1 if alias=='HuntRun' else .18)
            if alias=='CeilingCrawl':
                base=max(-points[s+'Hand'].y+.064 for s in ('Left','Right'))
                hip.y=max(.355,min(.55,base))
            local=[(absolute.get(parent.get(k),Q()).inverted()@absolute[k]).normalized() for k in keys]
            if alias=='SeatTurn':
                # Preserve the compression into a seated pose, then lead with eyes and neck.
                _,upper=pose('SeatTurn',max(0,(f-.34)*2.25))
                hip=V((delta.x*.22,.678+(path[i][1]-path[stop][1])*.85,delta.z*.25))
                for j,k in enumerate(keys):
                    if k in ('Hips','Neck','Head','Spine','Spine1','Spine2') or k.endswith(('Arm','Shoulder','Hand')):
                        local[j]=local[j].slerp(upper[j],.42+.58*ramp(f,.16,.47))
            if loop and f>.86:
                blend=ramp(f,.86,1)
                hip=hip.lerp(frames[0][0],blend)
                local=[q.slerp(q0,blend) for q,q0 in zip(local,frames[0][1])]
            frames.append((hip,local))
        return alias,ts,frames
    return [
        sample('Running','HuntRun'),
        sample('_______2','RushStart',71,161,False),
        sample('Limping_Walk_3_inplace','Walk'),
        sample('Limping_Walk_2','Limp'),
        sample('Slow_Orc_Walk','Stalk'),
        sample('Crawl_and_Look_Back','CeilingCrawl'),
        sample('Zombie_Scream','ScreamAttack',16,59,False,1.68),
        sample('Sit_to_standTransition_Female_2','SeatTurn',0,15,False,.323)
    ]
source=root/'new assets/Meshy_AI_The_Wretched_Bride_20261216_animate (7).glb'
if source.is_file():
    recorded=retarget(source)
    clips=[c for c in clips if c[0] not in {r[0] for r in recorded}]+recorded
elif (target/'presence.glb').exists():
    raise FileNotFoundError('Keep the shipped motion library. The locally supplied animation source is required to rebuild.')
g={'asset':{'version':'2.0','generator':'Blender / Presence'},'scenes':[{'nodes':[22]}],'scene':0,'nodes':nodes,'accessors':[],'bufferViews':[]}
binary=bytearray()
build(g,binary,clips)
write(target/'presence.glb',g,binary)

# Editable under-bed staging. Props have their own motion so the game can wait
# indefinitely after the fingers withdraw without extending the attack clip.
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.fps=30
sc.frame_start=1
sc.frame_end=228
def mat(n,c):
    m=bpy.data.materials.new(n)
    m.diffuse_color=(*c,1)
    m.use_nodes=True
    m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(*c,1)
    return m
ballmat=mat('Vermilion rubber',(.32,.023,.018))
band=mat('Aged ivory',(.67,.52,.34))
def ellipsoid(name,p,scale,material,base=None,angle=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=14,location=p)
    o=bpy.context.object
    o.name=name
    o.scale=scale
    o.rotation_euler.x=angle
    o.data.materials.append(material)
    o.parent=base
    for poly in o.data.polygons:poly.use_smooth=True
    return o
ball=ellipsoid('LureSphere',(0,0,0),(.072,)*3,ballmat)
ball.data.materials.append(band)
for p in ball.data.polygons:
    if .07<abs(p.center.z)<.27:p.material_index=1
bpy.ops.object.empty_add(type='PLAIN_AXES')
hand=bpy.context.object
hand.name='Reach'
# Preserve the supplied bride's UVs, long nails, palm and forearm. Convert the
# wrist bind matrix to stage coordinates and bake the weighted finger flexion.
def stage_arm(source,handle):
    from mathutils import Matrix
    asset,raw=read(source)
    skin=asset['skins'][0]
    primitive=asset['meshes'][0]['primitives'][0]
    a=primitive['attributes']
    def grab(index,n):
        rec=asset['accessors'][index]
        view=asset['bufferViews'][rec['bufferView']]
        code={5121:'B',5123:'H',5125:'I',5126:'f'}[rec['componentType']]
        row=struct.Struct('<'+code*n)
        start=view.get('byteOffset',0)+rec.get('byteOffset',0)
        return [row.unpack_from(raw,start+i*view.get('byteStride',row.size)) for i in range(rec['count'])]
    joints=grab(a['JOINTS_0'],4)
    weights=grab(a['WEIGHTS_0'],4)
    texcoords=grab(a['TEXCOORD_0'],2)
    bones=[asset['nodes'][j]['name'].split(':')[-1] for j in skin['joints']]
    bind=grab(skin['inverseBindMatrices'],16)[bones.index('RightHand')]
    to_hand=Matrix([bind[i:i+4] for i in range(0,16,4)]).transposed()
    vertices=[]; mapping={}; offsets=[]; faces=[]; coords=[]
    timings={'Index':1,'Middle':4,'Ring':6,'Pinky':9,'Thumb':12}
    for i,pos in enumerate(grab(a['POSITION'],3)):
        influences=[(bones[j],w) for j,w in zip(joints[i],weights[i]) if w>.00001]
        weight=sum(w for j,w in influences if j=='RightForeArm' or j.startswith('RightHand'))
        if weight<.29:continue
        x,y,z=to_hand@V(pos)
        if y<-.307:continue
        lateral=-.6*x+.8*z
        height=.098+.8*x+.6*z+.086*abs(y)
        point=V((lateral,-y,max(.006,height)))
        if y<-.08:
            point.x-=.13*y
            point.y+=1.5*(-y-.08)
        mapping[i]=len(vertices)
        vertices.append(point)
        coords.append((texcoords[i][0],1-texcoords[i][1]))
        channels={}
        for name in timings:
            amount=sum(w for j,w in influences if j.startswith('RightHand'+name))
            if amount>.01:
                t=ramp(y,.05 if name=='Thumb' else .135,.273)
                channels[name]=V((-.012*t,-.035*t,.026*t-.049*t*t))*amount
        offsets.append(channels)
    inds=grab(primitive['indices'],1)
    for k in range(0,len(inds),3):
        face=[mapping.get(inds[k+j][0]) for j in range(3)]
        if None not in face:faces.append(face)
    assert len(faces)>800
    mesh=bpy.data.meshes.new('Bride forearm')
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    uv=mesh.uv_layers.new(name='UVMap')
    for loop in mesh.loops:uv.data[loop.index].uv=coords[loop.vertex_index]
    obj=bpy.data.objects.new('Fingers',mesh)
    sc.collection.objects.link(obj)
    obj.parent=handle
    for f in mesh.polygons:f.use_smooth=True
    material=mat('Bride skin',(.35,.32,.31))
    img_index=asset['materials'][primitive['material']]['pbrMetallicRoughness']['baseColorTexture']['index']
    image=asset['images'][asset['textures'][img_index]['source']]
    view=asset['bufferViews'][image['bufferView']]
    start=view.get('byteOffset',0)
    with tempfile.TemporaryDirectory() as folder:
        path=Path(folder)/'bride-base.png'
        path.write_bytes(raw[start:start+view['byteLength']])
        im=bpy.data.images.load(str(path))
        im.scale(768,768)
        im.save()
        im.pack()
        im.filepath_raw='//bride-base.png'
        tex=material.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image=im
        material.node_tree.links.new(tex.outputs[0],material.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    mesh.materials.append(material)
    obj.shape_key_add(name='Basis')
    for name,lag in timings.items():
        target=obj.shape_key_add(name=name)
        for j,ch in enumerate(offsets):
            if name in ch:
                p=vertices[j]+ch[name]
                p.z=max(.004,p.z)
                target.data[j].co=p
        for f,value in [(1,.06),(17+lag,.12),(26+lag,.96),(36+lag,.29),(50,1)]:
            target.value=value
            target.keyframe_insert('value',frame=f)
    return mesh.shape_keys
digits=stage_arm(source,hand)
for f,d in [(1,-.22),(26,-.07),(31,.105),(37,.292),(44,.485),(50,.628),(62,.818),(72,.865)]:
    ball.location=(.032-.086*d,-d,.072+(.009 if f in (37,50) else 0))
    ball.rotation_euler.x=d/.072
    ball.keyframe_insert('location',frame=f)
    ball.keyframe_insert('rotation_euler',frame=f)
for f,d in [(1,-.48),(7,-.32),(24,-.015),(37,.13),(47,.157),(52,-.48)]:
    hand.location=(-.31+.026*sin(f*.09),-d-.015,0)
    hand.keyframe_insert('location',frame=f)
bpy.ops.export_scene.gltf(filepath=str(target/'bedside.glb'),export_format='GLB',export_animation_mode='ACTIVE_ACTIONS',export_force_sampling=False,export_frame_range=False)
assert (target/'bedside.glb').stat().st_size<1500000, 'Check the baked arm texture dimensions'
for o in list(sc.objects)+[digits]:
    if o.animation_data and o!=ball:
        a=o.animation_data.action
        for layer in a.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for curve in bag.fcurves:
                        for p in curve.keyframe_points:
                            p.co.x+=66
                            p.handle_left.x+=66
                            p.handle_right.x+=66
# Import the animated game mesh and the same bed used in the master bedroom.
build(origin,payload,[c for c in clips if c[0]=='UnderBed'])
with tempfile.TemporaryDirectory() as folder:
    path=Path(folder)/'lunge.glb'
    write(path,origin,payload)
    bpy.ops.import_scene.gltf(filepath=str(path))
ghost=next(o for o in sc.objects if o.type=='ARMATURE')
if ghost.animation_data:
    for track in ghost.animation_data.nla_tracks:
        for strip in track.strips:strip.frame_start+=178
    if ghost.animation_data.action:
        act=ghost.animation_data.action
        ghost.animation_data.action=None
        tr=ghost.animation_data.nla_tracks.new()
        tr.strips.new('Emerge',179,act)
for f,x,y,z in [(1,-.32,1.3,-1.5),(178,-.32,1.3,-1.5),(179,-.38,.86,0),(192,-.34,.57,0),(206,-.30,.27,0),(211,-.30,.23,0),(220,-.055,-.714,.012),(223,.02,-.7,-2)]:
    ghost.location=(x,y,z)
    ghost.keyframe_insert('location',frame=f)
bpy.ops.import_scene.gltf(filepath=str(root/'assets_data/furniture/forgotten_rest.glb'))
bed=bpy.context.selected_objects[0]
scale=2.16/max(bed.dimensions)
bed.scale*=scale
bpy.context.view_layer.update()
bbox=[bed.matrix_world@V(c) for c in bed.bound_box]
bed.location+=V((0,-min(p.y for p in bbox),-min(p.z for p in bbox)))
bpy.ops.mesh.primitive_plane_add(size=6)
bpy.context.object.data.materials.append(mat('Oak',(.052,.037,.025)))
bpy.ops.object.camera_add(location=(0,-1.69,.84))
cam=bpy.context.object
sc.camera=cam
cam.data.lens=24
cam.rotation_euler=(V((0,0,.09))-cam.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.light_add(type='AREA',location=(1,-1.7,2.5))
bpy.context.object.data.energy=135
for f,n in [(1,'Silence'),(26,'Ball'),(73,'Reach'),(113,'Withdraw'),(119,'Hold for gaze'),(179,'Crawl'),(194,'Second pull'),(210,'Burst'),(220,'Blink')]:
    sc.timeline_markers.new(n,frame=f)
sc.frame_set(103)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(out/'under-bed.blend'),compress=True)