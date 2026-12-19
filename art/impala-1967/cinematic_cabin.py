"""Interior turn-key rig and incandescent practicals for Screen.blend.
Use build() once on an unaltered cabin. Distances are in meters.
Controls turn on local Z (Steering, Shifter) or Y (Key, Tach).
Cassette slides +Y 50 mm. RadioButton depresses -Y 5 mm.
"""
import bpy
from math import sin,cos,tau,pi,exp
from mathutils import Vector, Matrix


def link(name, data, material=None):
    obj=bpy.data.objects.new(name,data)
    bpy.context.scene.collection.objects.link(obj)
    if material:
        data.materials.append(material)
    return obj


def shape(name,pts,faces,m,bevel=0,smooth=False):
    me=bpy.data.meshes.new(name)
    me.from_pydata(pts,[],faces)
    me.update()
    if smooth:
        for poly in me.polygons: poly.use_smooth=True
    o=link(name,me,m)
    if bevel:
        mod=o.modifiers.new('Cut edge','BEVEL')
        mod.width=bevel
        mod.segments=3
        mod.harden_normals=True
    return o


def box(name,pos,dims,m,b=.0005):
    x,y,z=(i*.5 for i in dims)
    p=[(a*x,u*y,v*z) for v in [-1,1] for a,u in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    f=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    o=shape(name,p,f,m,min(min(dims)*.43,b))
    o.location=pos
    return o


def turn(name,pos,profile,m,axis=(0,1,0),n=48):
    # Section follows radius and axial offset. Ring order is from inside to outside at base.
    p=[];f=[]
    for j,(r,z) in enumerate(profile):
        for i in range(n):
            a=i*tau/n
            p.append((r*cos(a),r*sin(a),z))
            if j:
                k=len(p)-1
                t=j*n+(i+1)%n
                f.append((k-n,t-n,t,k))
    o=shape(name,p,f,m,smooth=True)
    o.rotation_euler=Vector(axis).to_track_quat('Z','Y').to_euler()
    o.location=pos
    return o


def rod(name,a,b,r,m,n=24):
    d=Vector(b)-Vector(a);h=d.length/2
    lip=min(h*.25,r*.14)
    return turn(name,(Vector(a)+Vector(b))*.5,
                [(0,-h),(.89*r,-h),(r,-h+lip),(r,h-lip),(.89*r,h),(0,h)],m,d,n)


def legend(text,p,h,m,rot=(pi*.5,0,pi)):
    f=bpy.data.curves.new(text,'FONT')
    f.body=text
    f.align_x='CENTER'
    f.align_y='CENTER'
    f.resolution_u=3
    f.size=h
    o=link('Etch | '+text,f,m)
    o.location=p
    o.rotation_euler=rot
    return o


def bs(m):return m.node_tree.nodes.get('Principled BSDF').inputs


def solid(name,color,rough=.4,metal=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    m.diffuse_color=(*color,1)
    p=bs(m)
    p['Base Color'].default_value=(*color,1)
    p['Roughness'].default_value=rough
    p['Metallic'].default_value=metal
    return m


def attach(o,pivot):
    # All source parts are unparented.
    assert not o.parent, o.name
    o.parent=pivot
    o.matrix_parent_inverse=pivot.matrix_world.inverted()
    return o


def pivot(name,p,axis=None):
    o=link(name,None)
    o.empty_display_type='PLAIN_AXES'
    o.empty_display_size=.03
    if axis:
        fixed=link(name+' | bearing',None)
        fixed.location=p
        fixed.rotation_euler=Vector(axis).to_track_quat('Z','Y').to_euler()
        fixed.empty_display_size=.018
        o.parent=fixed
    else:
        o.location=p
    bpy.context.view_layer.update()
    return o


def practical(name,p,target,energy,w,h,tint):
    d=bpy.data.lights.new(name,'AREA')
    o=link(name,d)
    o.location=p
    o.rotation_euler=(Vector(target)-Vector(p)).to_track_quat('-Z','Y').to_euler()
    d.energy=energy
    d.color=tint
    d.shape='RECTANGLE'
    d.size=w;d.size_y=h
    d.specular_factor=.16
    return o


def finish_vinyl(m,tint,wear):
    # Preserve all three PBR maps and their UV scale. A second, larger scale mask
    # polishes the grain where people sit, leaving the corners more matte.
    m.diffuse_color=(*tint,1)
    nt=m.node_tree
    p=bs(m)
    mul=p['Base Color'].links[0].from_node
    mul.inputs[2].default_value=(*tint,1)
    p['Coat Weight'].default_value=.075
    p['Coat Roughness'].default_value=.3
    p['Normal'].links[0].from_node.inputs[0].default_value=.37
    uv=nt.nodes.new('ShaderNodeTexCoord');uv.location=(-1510,-680)
    noise=nt.nodes.new('ShaderNodeTexNoise');noise.location=(-1260,-680)
    noise.inputs['Scale'].default_value=5.1
    noise.inputs['Detail'].default_value=6
    noise.inputs['Roughness'].default_value=.57
    nt.links.new(uv.outputs['Object'],noise.inputs['Vector'])
    def mask(y,a,b):
        mp=nt.nodes.new('ShaderNodeMapRange')
        mp.location=(-960,y)
        mp.inputs[1].default_value=.27;mp.inputs[2].default_value=.72
        mp.inputs[3].default_value=a;mp.inputs[4].default_value=b
        nt.links.new(noise.outputs['Fac'],mp.inputs[0])
        return mp.outputs[0]
    rm=p['Roughness'].links[0].from_node
    nt.links.new(mask(-650,.245,.245-.098*wear),rm.inputs[2])
    # Keep base albedo tint compatible with the lightweight game exporter.
    nt.links.new(mask(-950,.025,.025+.14*wear),p['Coat Weight'])


def topstitch(o,m):
    # Two lines of lockstitch each side of the joins in the three bench panels.
    # Sample the deformed vinyl itself so the thread follows the rounded ends.
    seat='seat' in o.name
    verts=o.data.vertices
    rows=17
    cols=len(verts)//rows
    assert cols*rows==len(verts)
    direction=Vector((0,0,1) if seat else (0,-1,0))
    side=Vector((1,0,0))
    for i,v in enumerate(verts):
        x,y,z=v.co
        y=(i//cols)/(rows-1)
        load=exp(-((abs(x)-.386)/.168)**2-((y-.57)/.31)**2)
        # Restrained compression and shallow folds toward the outer seams.
        h=-.0063*load+.00079*sin(x*61+y*33)*exp(-((abs(x)-.516)/.112)**2)
        v.co+=h*direction
    points=[];faces=[]
    for column in [3,55,59,111,115,cols-4]:
        path=[verts[column+i*cols].co for i in range(rows)]
        ds=[0.]
        for a,b in zip(path,path[1:]):ds.append(ds[-1]+(b-a).length)
        def at(t):
            j=next(i for i in range(1,rows) if ds[i]>=t)
            return path[j-1].lerp(path[j],(t-ds[j-1])/(ds[j]-ds[j-1]))
        for i in range(int((ds[-1]-.035)/.0085)):
            t=.021+i*.0085
            a=at(t);c=at(t+.0059);b=at(t+.00295)
            k=len(points)
            points.extend([a-direction*.0004,b-.00059*side,b+.00059*side,
                           b+direction*.00088,c-direction*.0004])
            faces.extend([(k,k+1,k+3),(k,k+3,k+2),(k+1,k+4,k+3),(k+3,k+4,k+2)])
    shape('Bench | inset lockstitch',points,[f[::-1] for f in faces],m,smooth=True)


def build():
    s=bpy.context.scene;obs=s.objects;M=bpy.data.materials
    out={}
    orig=list(s.objects)
    cat=lambda o:o.name.split('.')[0]
    chrome=M['02_Brightwork']
    dark=M['Black recessed surround']
    steel=M['Polished nickel']
    satin=solid('Interior | satin black bakelite',(.009,.010,.013),.292)
    offwhite=solid('Interior | engraved ivory ink',(.65,.598,.46),.44)
    oxide=solid('Interior | oxidised bronze',(.27,.167,.063),.31,.79)
    felt=solid('Interior | tape felt',(.002,.0025,.003),.89)
    finish_vinyl(M['11_Saddle'],(.023,.027,.032),1.)
    finish_vinyl(M['12_Caramel'],(.014,.018,.021),.52)
    for o in orig:
        if o.name.startswith('Trim | fluted'):topstitch(o,M['Waxed thread'])
    panel=obs['Instrument panel'].data
    # Same real-world texel size as the dash pad, also on the narrow fascia.
    for face in panel.polygons:
        i=max(range(3),key=lambda j:abs(face.normal[j]))
        a,b=((1,2),(0,2),(0,1))[i]
        for j in face.loop_indices:
            p=panel.vertices[panel.loops[j].vertex_index].co
            panel.uv_layers.active.data[j].uv=(p[a]*2.86+.32,p[b]*2.86+.47)
    bs(M['04_Dash'])['Normal'].links[0].from_node.inputs[0].default_value=.28
    for mat,t in [(M['Waxed thread'],(.077,.081,.084)),(M['Leather welt'],(.014,.016,.019))]:
        mat.diffuse_color=(*t,1);bs(mat)['Base Color'].default_value=(*t,1)
    # Give the extrusion its own directional satin finish, without changing the wheel rims.
    brushed=solid('Cabin | horizontal brushed alloy',(.47,.45,.42),.333,.88)
    nt=brushed.node_tree
    vec=nt.nodes.new('ShaderNodeTexCoord');vec.location=(-1270,-50)
    scale=nt.nodes.new('ShaderNodeVectorMath');scale.operation='MULTIPLY'
    scale.inputs[1].default_value=(41,2100,3480);scale.location=(-1060,-50)
    nt.links.new(vec.outputs['Object'],scale.inputs[0])
    noise=nt.nodes.new('ShaderNodeTexNoise')
    noise.location=(-814,-50);noise.inputs['Scale'].default_value=1;noise.inputs['Detail'].default_value=2
    nt.links.new(scale.outputs[0],noise.inputs[0])
    bump=nt.nodes.new('ShaderNodeBump')
    bump.location=(-501,-135)
    bump.inputs['Strength'].default_value=.23;bump.inputs['Distance'].default_value=.00006
    nt.links.new(noise.outputs[0],bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'],bs(brushed)['Normal'])
    if 'Anisotropic IOR Level' in bs(brushed):
        bs(brushed)['Anisotropic IOR Level'].default_value=.42
    def lamp(group,m,rgb,power):
        p=bs(m)
        p['Emission Color'].default_value=(*rgb,1)
        p['Emission Strength'].default_value=power
        out.setdefault(group+'Emission',[]).append(p['Emission Strength'])
        return m
    amber=lamp('Dash',solid('Instrument | tungsten indices',(.84,.699,.49)),(1,.524,.19),1.8)
    red=lamp('Dash',solid('Instrument | luminous vermilion',(.48,.025,.006)),(1,.074,.012),.9)
    face=lamp('Dash',M['07_Gauge'].copy(),(1,.46,.152),.035)
    face.name='Instrument | recessed face'
    dome_opal=lamp('Dome',solid('Interior | opal dome',(.595,.514,.37),.3),(1,.621,.316),3.6)
    # Recesses with a flared black inner cone and a separate spun nickel reveal.
    for o in orig:
        c=cat(o)
        x,y,z=o.location
        if c in ('Switch strip','Radio','Cluster edge','Dash reveal','Dash trim'):
            o.data.materials[0]=brushed
        if c=='Gauge face':
            o.data.materials[0]=face
        if c in ('Needle','Radio pointer'):o.data.materials[0]=red
        if x>.56 and c in ('Odometer','0 6 7 3 2'):
            o.hide_render=True
            o.hide_viewport=True
        if o.type=='FONT' and .67<z<.83 and -.531<y<-.494:
            o.data.materials[0]=amber
        if c=='Radio marking':o.data.materials[0]=amber
        if c=='Dial sleeve':
            r=.5*o.dimensions.x
            h=.021 if r>.06 else .013
            a=(x,-.526,z)
            turn('Dial | tapered recess',a,[(r*.915,-.005),(r*.913,-.002),(r*.932,h-.003),
                 (r*.95,h),(r+.001,h),(r+.002,-.011),(r*.915,-.005)][::-1],satin,n=80)
            turn('Dial | rolled lip',a,[(r-.004,h-.001),(r-.004,h+.0003),(r-.002,h+.0014),
                 (r+.001,h+.0014),(r+.0025,h),(r+.0025,h-.003),(r-.004,h-.001)][::-1],chrome,n=80)
            if r>.06:
                turn('Dial | illumination guide',a,[(r*.902,-.0005),(r*.913,-.0005),(r*.913,.0005),
                       (r*.902,.0005),(r*.902,-.0005)],amber,n=80)
    legend('x 1000',(.569,-.524,.710),.0057,amber)
    # Steering group and a column shift with a stepped chrome collar.
    wheel=obs['Steering wheel']
    u=wheel.rotation_euler.to_matrix()@Vector((0,0,1))
    out['Steering']=pivot('Steering',wheel.location,u)
    for o in orig:
        if cat(o) in ('Steering wheel','Inner trim','Slotted spoke','Spoke trim','Horn','Horn pad','Horn ring','CHEVROLET'):
            attach(o,out['Steering'])
    out['Tach']=pivot('Tach',(.569,-.52,.748))
    attach(obs['Needle.002'],out['Tach'])
    sh_base=(.411,-.405,.719)
    lever=out['Shifter']=pivot('Shifter',sh_base,u)
    bpy.data.objects.remove(obs['Selector stalk'],do_unlink=True)
    attach(turn('Shift | cast collar',sh_base,[(.038,-.018),(.043,-.018),(.047,-.015),
               (.047,.008),(.046,.011),(.041,.013),(.038,-.018)],satin,u),lever)
    attach(turn('Shift | bevel',sh_base,[(.045,.007),(.0474,.007),(.0474,.010),(.045,.010),(.045,.007)],chrome,u),lever)
    stem=[(.374,-.405,.722),(.342,-.405,.727),(.282,-.385,.778),(.158,-.363,.840)]
    for i,(a,b) in enumerate(zip(stem,stem[1:])):
        attach(rod('Shift | chromed lever',a,b,.008 if i==0 else .006,chrome),lever)
    d=Vector(stem[-1])-Vector(stem[-2])
    attach(turn('Shift | grip',stem[-1],[(0,-.018),(.01,-.018),(.011,-.014),(.014,.028),(.013,.032),(.011,.034),(0,.034)],satin,d),lever)
    attach(turn('Shift | inset',stem[-1],[(.012,.021),(.014,.021),(.014,.024),(.012,.024),(.012,.021)],steel,d),lever)
    box('Shift | quadrant',(.484,-.527,.834),(.128,.028,.022),satin,.004)
    legend('P   R   N   D   2   1',(.484,-.512,.834),.010,amber)
    box('Shift | indicator',(.528,-.511,.828),(.008,.001,.0016),red)
    # Ignition is in the lower dash to the right of the column.
    old=[o for o in s.objects if cat(o) in ('Switch bezel','Switch') and .28<o.location.x<.29]
    for o in old:bpy.data.objects.remove(o,do_unlink=True)
    a=(.285,-.529,.641)
    turn('Ignition | keyed lock',a,[(0,-.006),(.02,-.006),(.021,.001),(.02,.005),(.013,.008),(.01,.008),(.009,.006),(0,.006)],chrome)
    turn('Ignition | black bezel',a,[(.013,.008),(.014,.008),(.019,.005),(.019,.007),(.014,.01),(.013,.01),(.013,.008)],satin)
    for x,z,l in [(.313,.65,'ACC'),(.307,.659,'OFF'),(.257,.653,'ON'),(.251,.64,'START')]:
        legend(l,(x,-.5307,z),.004,dark)
    ky=out['Key']=pivot('Key',a)
    attach(rod('Ignition | tumbler',a,(a[0],-.516,a[2]),.011,steel),ky)
    attach(box('Ignition | slot',(.285,-.5158,.641),(.003,.001,.014),dark),ky)
    attach(box('Ignition | brass blade',(.285,-.507,.641),(.002,.024,.007),oxide),ky)
    # Octagonal stamped bow with a real hole for the key ring.
    outline=[(.011,.006),(.006,.011),(-.006,.011),(-.011,.006),
             (-.011,-.006),(-.006,-.011),(.006,-.011),(.011,-.006)]
    pts=[];faces=[]
    for j,(dx,hole) in enumerate([(-.00145,False),(.00145,False),(.00145,True),(-.00145,True)]):
        for i,(y,z) in enumerate(outline):
            if hole:
                a=(i+.5)*tau/8
                y=.006+.003*cos(a);z=.003*sin(a)
            pts.append((.285+dx,-.49+y,.641+z))
            k=8*j+i;t=8*j+(i+1)%8
            faces.append((k,t,(t+8)%32,(k+8)%32))
    attach(shape('Ignition | stamped head',pts,faces,oxide,.00042),ky)
    for k in (-1,1):
        x=.285+k*.00149
        attach(box('Ignition | inset',(x,-.493,.641),(.00026,.0104,.014),satin,.00012),ky)
        glyph=legend('GM',(x+k*.00019,-.493,.641),.0049,steel,(pi/2,0,k*pi/2))
        attach(glyph,ky)
        attach(box('Ignition | engraving',(x+k*.00019,-.493,.638),(.00008,.007,.00038),steel),ky)
        attach(box('Ignition | keyway',(.285+k*.001,-.508,.639),(.0003,.012,.00078),steel),ky)
    attach(turn('Ignition | split ring',(.285,-.474,.641),[(.0094,.0006),(.0106,.0006),(.0106,-.0006),(.0094,-.0006),(.0094,.0006)][::-1],steel,(0,0,1)),ky)
    for o in list(s.objects):
        if cat(o)!='Switch':continue
        x,y,z=o.location
        turn('Switch | chrome lip',(x,-.505,z),[(.009,-.003),(.012,-.003),(.012,.0002),
              (.011,.0008),(.009,.0008),(.009,-.003)],chrome)
        turn('Switch | radial face',(x,-.505,z),[(0,-.001),(.0095,-.001),(.0095,.0001),
              (.0085,.0005),(0,.0007)],satin)
        turn('Switch | bright ring',(x,-.505,z),[(.006,.0002),(.0065,.0002),(.0065,.0008),
              (.006,.0008),(.006,.0002)],steel)
    # Replace the original placeholder receiver: narrow twin scales, a real tape door,
    # two machined knob stacks and spring-loaded preset keys.
    old=[o for o in s.objects if cat(o) in ('Radio','Radio marking','Radio pointer','Preset',
        'Tuning knob','Tuner','Tuner frame','Tuner edge') or (o.type=='FONT' and -.4981<o.location.y<-.4979)]
    for o in old:bpy.data.objects.remove(o,do_unlink=True)
    grey=solid('Radio | graphite enamel',(.017,.021,.025),.319,.33)
    lacquer=solid('Radio | dark dial',(.0055,.007,.009),.192,.14)
    ink=lamp('Dash',solid('Radio | silk screen',(.67,.63,.51),.38),(1,.578,.23),1.32)
    enamel=lamp('Dash',solid('Radio | dial bed',(.011,.013,.009),.46),(1,.445,.125),.045)
    lens=solid('Radio | antireflection glass',(.066,.099,.108),.106,.17)
    bs(lens)['Alpha'].default_value=.185
    bs(lens)['Coat Weight'].default_value=.88
    bs(lens)['Coat Roughness'].default_value=.057
    lens.diffuse_color=(.066,.099,.108,.185)
    # Framed recess with mitred corners and no back face.
    def frame(name,c,size,w,depth,m,bevel=.00045):
        x,y,z=c;h,t=size[0]*.5,size[1]*.5
        pts=[];faces=[]
        for j,(a,b) in enumerate([(0,-depth),(0,0),(w,0),(w,-depth)]):
            for i,(u,v) in enumerate([(-1,1),(1,1),(1,-1),(-1,-1)]):
                pts.append(((h-a)*u,b,(t-a)*v))
                k=j*4+i;t1=j*4+(i+1)%4
                if j:faces.append((k-4,t1-4,t1,k))
        o=shape(name,pts,faces,m,min(.48*w,bevel))
        o.location=c
        return o
    box('Receiver | DIN chassis',(0,-.536,.741),(.214,.026,.120),satin,.0045)
    frame('Receiver | chrome flange',(0,-.519,.741),(.214,.120),.003,.008,chrome,.0011)
    frame('Receiver | brushed trim',(0,-.518,.741),(.207,.113),.0031,.007,brushed)
    box('Receiver | escutcheon',(0,-.522,.741),(.202,.011,.107),grey,.0026)
    for z in [.690,.792]:
        box('Receiver | edge bead',(0,-.5162,z),(.197,.0008,.0009),steel)
    for k in [-1,1]:
        for j in range(11):
            box('Receiver | side fluting',(k*.082,-.516,.721+j*.004),(.031,.001,.0009),satin)
    # The scale is printed behind the pointer and the smoked cover.
    bx=.061
    frame('Receiver | dial outer',(0,-.512,.766),(.131,.042),.0015,.005,chrome)
    frame('Receiver | dial shadow',(0,-.5123,.766),(.1275,.0395),.0017,.0045,satin)
    box('Receiver | dial bed',(0,-.5166,.766),(.125,.0017,.0366),enamel)
    box('Receiver | dial cover',(0,-.5127,.766),(.124,.0005,.036),lens,.00015)
    for i in range(55):
        x=.046-i*.0019
        h=.0046 if i%5==0 else .0026 if i%2==0 else .0015
        box('Receiver | etched dial',(x,-.5154,.766+h*.5),(.00036,.00024,h),ink,.00005)
        if i%5==0:
            box('Receiver | engraved tick',(x,-.5154,.7638),(.00032,.0002,.0022),ink,.00006)
    for j,hz in enumerate(['88','92','96','100','104','108']):
        legend(hz,(.045-j*.0198,-.515,.775),.0056,ink)
    for j,hz in enumerate(['5.4','6','7','8','10','12','14','16']):
        legend(hz,(.045-j*.0142,-.515,.7564),.0048,ink)
    for z,band in [(.775,'FM'),(.7564,'AM')]:legend(band,(.055,-.515,z),.0049,ink)
    box('Receiver | center line',(0,-.5152,.7659),(.117,.00025,.00033),ink)
    box('Receiver | carriage',(-.018,-.5143,.766),(.001,.00064,.033),red,.00024)
    box('Receiver | carriage foot',(-.018,-.5142,.750),(.0045,.0006,.0025),red)
    # Twin coaxial knobs, lathed concentric rings and serrated grip.
    for k,label,sub in [(1,'VOLUME',' TONE '),(-1,'TUNING',' BAL ')]:
        x=.082*k;z=.741
        p=(x,-.516,z)
        turn('Receiver | concentric base',p,[(0,-.002),(.0167,-.002),(.0178,0),(.0178,.0028),
            (.0166,.004),(.015,.004),(.014,.003),(0,.003)],chrome,n=64)
        turn('Receiver | concentric ring',p,[(0,.002),(.0149,.002),(.0157,.003),(.0157,.008),
            (.0147,.0088),(.011,.0088),(0,.008)],satin,n=64)
        turn('Receiver | knob edge',p,[(.010,.007),(.0124,.007),(.0131,.0084),(.0131,.018),
            (.0128,.019),(.0121,.0198),(.009,.0198),(.009,.007),(.010,.007)],chrome,n=64)
        turn('Receiver | knob face',p,[(0,.017),(.0105,.017),(.0105,.0198),(.0102,.0201),(0,.0206)],lacquer,n=64)
        turn('Receiver | knob cap',p,[(0,.0200),(.007,.0200),(.007,.0207),(.0065,.0211),(0,.0211)],brushed,n=64)
        for j in range(44):
            a=j*tau/44
            o=box('Receiver | knurl',(x+.0131*cos(a),-.5029,z+.0131*sin(a)),(.00065,.008,.00073),steel,.0002)
            o.rotation_euler.y=-a
        box('Receiver | knob index',(x,-.4946,z+.0081),(.00078,.0006,.004),offwhite)
        legend(label,(x,-.515,.770),.0052,offwhite)
        legend(sub,(x,-.515,.712),.0047,offwhite)
        for j in range(11):
            a=-.52+j*.418
            t=box('Receiver | knob scale',(x+.020*cos(a),-.5152,z+.020*sin(a)),(.002,.00064,.00045),offwhite)
            t.rotation_euler.y=-a
    # The cassette sits fully in the deck at rest. Its tape guides and spools
    # become visible as the transport moves outward.
    frame('Tape | nickel surround',(0,-.513,.731),(.121,.023),.0016,.005,steel)
    frame('Tape | black guide',(0,-.5122,.731),(.117,.0196),.0024,.005,satin)
    box('Tape | socket',(0,-.5156,.731),(.113,.002,.0153),felt)
    tape=out['Cassette']=pivot('Cassette',(0,-.546,.731))
    def taped(o):return attach(o,tape)
    taped(box('Tape | shell',(0,-.546,.731),(.100,.063,.012),lacquer,.0016))
    taped(box('Tape | cream strip',(0,-.5142,.731),(.084,.0012,.006),offwhite))
    taped(legend('SIDE A     •     M I X   6 7        C-60',(0,-.5132,.731),.0041,satin))
    taped(box('Tape | label',(0,-.544,.7371),(.091,.040,.0004),offwhite))
    taped(box('Tape | window',(0,-.544,.7377),(.052,.018,.0008),grey))
    for k in (-1,1):
        x=k*.021
        taped(rod('Tape | reel',(x,-.544,.7376),(x,-.544,.7385),.008,dark))
        taped(rod('Tape | spindle',(x,-.544,.7384),(x,-.544,.7387),.005,offwhite))
        taped(rod('Tape | drive',(x,-.544,.7387),(x,-.544,.7388),.003,dark))
    for i in range(3):
        taped(box('Tape | label stripe',(0,-.529+i*.0014,.7376),(.087,.001,.00027),[red,oxide,dark][i]))
    frame('Receiver | key surround',(0,-.512,.704),(.117,.018),.0013,.005,chrome)
    box('Receiver | key base',(0,-.514,.704),(.115,.004,.017),felt)
    legend('D E L C O    •    S T E R E O     /     A U T O   R E V E R S E',(0,-.5154,.716),.00355,offwhite)
    for i,legend_text in enumerate(('1','2','3','4','5','EJ')):
        x=(2.5-i)*.01871
        b=box('Receiver | preset',(x,-.5073,.704),(.0178,.016,.0131),brushed,.0015)
        cap=box('Receiver | preset cap',(x,-.4995,.704),(.0159,.0018,.0107),satin,.0007)
        glyph=legend(legend_text,(x,-.4984,.704),.0065,offwhite)
        if i==2:
            button=out['RadioButton']=pivot('RadioButton',(x,-.5073,.704))
            for piece in (b,cap,glyph):attach(piece,button)
    # Warm side light at the headliner and amber spill from incandescent dials.
    lamp_root=out['Dome']=pivot('Dome',(0,.218,1.344))
    attach(turn('Dome | rim',(0,.218,1.344),[(0,-.012),(.063,-.012),(.069,-.009),
        (.07,-.004),(.069,.004),(.063,.010),(.054,.010),(.052,.007),(0,.007)],chrome,(0,0,-1),64),lamp_root)
    attach(turn('Dome | pressed opal lens',(0,.218,1.344),[(0,.006),(.057,.006),(.056,.012),
        (.052,.017),(.040,.022),(.022,.025),(0,.026)],dome_opal,(0,0,-1),64),lamp_root)
    for h,r in [(.018,.051),(.021,.042),(.023,.033)]:
        attach(turn('Dome | optics',(0,.218,1.344),[(r-.001,h-.001),(r+.001,h-.001),
            (r+.001,h),(r,h+.001),(r-.001,h-.001)],offwhite,(0,0,-1),64),lamp_root)
    dome=practical('Bulb | courtesy',(0,.218,1.31),(0,.167,.51),3.5,.143,.12,(1,.575,.254))
    attach(dome,lamp_root)
    out['DomeLights']=[dome]
    out['DashLights']=[
        practical('Bulb | gauges',(.434,-.492,.787),(.407,.01,1.11),.42,.351,.076,(1,.467,.161)),
        practical('Bulb | stereo',(0,-.486,.765),(-.1,.021,1.067),.112,.14,.038,(1,.414,.129)),
        practical('Bulb | hidden lip',(.408,-.487,.835),(.409,-.535,.711),.061,.50,.01,(1,.592,.286)),
    ]
    bpy.context.view_layer.update()
    return out

