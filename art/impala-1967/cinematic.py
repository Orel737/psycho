"""Build hinged body panels from the revised Impala scene. Dimensions in metres."""
import bpy, bmesh, sys, os, math
from pathlib import Path
from math import pi, sin, cos, radians, exp
from mathutils import Vector, Matrix
root = Path(__file__).resolve().parent
sys.path.insert(0,str(root))
s=bpy.context.scene
obs=s.objects
M=bpy.data.materials
paint,chrome,dark,carpet,rubber,metal,glass=[M[n] for n in ('01_Obsidian','02_Brightwork','Black recessed surround','09_Carpet','08_Rubber','10_Aluminium','Glass')]
shell=next(q for q in obs if 'original four' in q.name)
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
test='preview' in args
bpy.context.preferences.filepaths.save_version=0
s.render.fps=24
s.frame_start=1
s.frame_end=504
def put(name,data,parent=None):
    ob=bpy.data.objects.new(name,data)
    s.collection.objects.link(ob)
    if parent:bind(ob,parent)
    return ob
def bind(o,p):
    o.parent=p
    o.matrix_parent_inverse=p.matrix_world.inverted()
    return o
def pivot(name,p,parent=None):
    o=put(name,None,parent)
    o.location=p
    o.empty_display_size=.068
    o.empty_display_type='ARROWS'
    o.rotation_mode='XYZ'
    bpy.context.view_layer.update()
    return o
def skin(name,pts,faces,mat,parent=None,smooth=False):
    me=bpy.data.meshes.new(name)
    me.from_pydata(pts,[],faces);me.update()
    me.materials.append(mat)
    uv=me.uv_layers.new().data
    for f in me.polygons:
        f.use_smooth=smooth
        ax,ay=[(1,2),(0,2),(0,1)][max(range(3),key=lambda x:abs(f.normal[x]))]
        for li in f.loop_indices:
            a=me.vertices[me.loops[li].vertex_index].co
            uv[li].uv=(a[ax],a[ay])
    return put(name,me,parent)
def bevel(o,w=.002,n=3):
    mod=o.modifiers.new('Stamp radius','BEVEL')
    mod.width=w;mod.segments=n;mod.harden_normals=True
    return o
def box(name,loc,dim,m=dark,parent=None,r=.003,rot=(0,0,0)):
    x,y,z=[a/2 for a in dim]
    pts=[(x*i,y*j,z*k) for k in (-1,1) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    ob=skin(name,pts,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m,parent)
    ob.location=loc;ob.rotation_euler=rot
    if r:bevel(ob,min(r,.45*min(dim)))
    return ob
def trim(name,points,r,m,parent=None):
    curve=bpy.data.curves.new(name,'CURVE')
    curve.dimensions='3D';curve.bevel_depth=r;curve.bevel_resolution=2;curve.resolution_u=2
    sp=curve.splines.new('POLY');sp.points.add(len(points)-1)
    for pt,co in zip(sp.points,points):pt.co=(*co,1)
    curve.materials.append(m)
    return put(name,curve,parent)
def cyl(name,p,q,r,m,parent=None,n=32):
    p=Vector(p);q=Vector(q)
    d=q-p
    pts=[(r*cos(i*2*pi/n),r*sin(i*2*pi/n),k*d.length/2) for k in (-1,1) for i in range(n)]
    faces=[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]+[tuple(reversed(range(n))),tuple(range(n,n*2))]
    o=skin(name,pts,faces,m,parent)
    o.location=(p+q)/2;o.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    for f in list(o.data.polygons)[:-2]:f.use_smooth=True
    return bevel(o,min(.0018,r*.15),2)
def thickness(o,t):
    m=o.modifiers.new('Folded edge','SOLIDIFY');m.thickness=t;m.offset=-1
    return o
def grp(o):return o.name.split('.')[0]
def detach_panels():
    # Slice the donor triangles on exact planes, keeping their UV loops.
    b=bmesh.new();b.from_mesh(shell.data)
    for point,normal in [((0,-1.16,0),(0,1,0)),((0,-2.527,0),(0,1,0)),
                         ((0,1.637,0),(0,1,0)),((0,2.50,0),(0,1,0)),
                         ((0,0,.728),(0,0,1)),((0,0,.342),(0,0,1)),
                         ((0,0,.957),(0,0,1)),((0,0,1.271),(0,0,1)),
                         ((0,-.921,0),(0,1,0)),((0,.032,0),(0,1,0)),((0,.971,0),(0,1,0)),
                         ((0,.733,.342),(0,1,-.525))]+[((x,0,0),(1,0,0)) for x in [-.735,.735,-.681,.681]]:
        bmesh.ops.bisect_plane(b,geom=list(b.verts)+list(b.edges)+list(b.faces),dist=.000002,plane_co=point,plane_no=normal)
    def classify(f):
        x,y,z=f.calc_center_median();x=abs(x)
        if x<.735 and z>.728 and -2.527<y<-1.16:return 'Hood'
        if x<.681 and z>.728 and 1.637<y<2.50:return 'Trunk'
        if x>.735 and -.921<y<min(.971,.733+.525*(z-.342)) and .342<z<.957:return 'Cut'
        if x>.681 and -.053<y<.111 and .957<z<1.271:return 'Cut'
        if x>.918 and -.88<y<.78 and .957<z<1.271:return 'Cut'
        if x>.955 and .8<y<1.125 and .817<z<.898 and x>1.015:return 'Cut'
        return ''
    groups={k:[] for k in ('Hood','Trunk','Cut')}
    for f in b.faces:
        k=classify(f)
        if k:groups[k].append(f)
    for key,label,p in [('Hood','Bonnet skin',(0,-1.161,.958)),('Trunk','Boot skin',(0,1.638,.975))]:
        hinge=pivot(key,p)
        fs=groups[key]
        verts=list({v for f in fs for v in f.verts})
        index={v:i for i,v in enumerate(verts)}
        part=skin(label,[v.co.copy() for v in verts],[[index[v] for v in f.verts] for f in fs],paint,hinge,True)
        thickness(part,.012)
        bevel(part,.002,2)
        print(key,len(fs))
    bmesh.ops.delete(b,geom=sum(groups.values(),[]),context='FACES')
    bmesh.ops.delete(b,geom=[v for v in b.verts if not v.link_faces],context='VERTS')
    b.to_mesh(shell.data);b.free();shell.data.update()
    for ob in list(obs):
        if grp(ob)=='Body | sill return':bpy.data.objects.remove(ob,do_unlink=True)
detach_panels()
# Hardtop has no fixed post between its windows. Seal is carried on rear pane.
orig=list(obs)
doors={};panes={}
for k,side in [(1,'L'),(-1,'R')]:
    for back in (False,True):
        tag=('R' if back else 'F')+side
        start=.032 if back else -.921
        hinge=doors[tag]=pivot('Door_'+tag,(k*.987,start+.022,.689))
        pane=panes[tag]=pivot('Glass_'+tag,(k*.898,start,.961),hinge)
        # Rebuild the sheet metal with straight, continuous shoulder highlights.
        profile=[(.342,.938),(.38,.959),(.455,.992),(.488,.996),(.508,1.0),(.53,.993),(.555,.988),(.687,1.007),(.765,1.016),(.802,1.013),(.841,.997),(.88,.976),(.905,.953),(.923,.932),(.94,.915),(.951,.898),(.954,.883)]
        pts=[];faces=[];n=11
        for i,(z,x) in enumerate(profile):
            end=min(.971,.733+.525*(z-.342)) if back else .032
            for j in range(n):
                u=j/(n-1);y=start+.003+(end-start-.006)*u
                a=len(pts)
                pts.append((k*(x+.004*sin(pi*u)+.004*y),y,z))
                if i and j:
                    f=(a-n-1,a-n,a,a-1)
                    faces.append(f if k==1 else f[::-1])
        outer=skin('Coachwork '+tag,pts,faces,paint,hinge,True)
        thickness(outer,.008);bevel(outer,.0017)
        # A rolled lip and black weatherstrip follow the perimeter.
        for j in [0,n-1]:
            edge=pts[j::n]
            inside=[(k*.832,y,z) for x,y,z in edge]
            skin('Jamb '+tag,edge+inside,[(i,i+1,i+1+len(edge),i+len(edge)) for i in range(len(edge)-1)],paint,hinge)
            trim('Compression seal',[(k*.888,y,z) for x,y,z in edge if z<.93],.007,rubber,hinge)
        box('Sill reinforcement',(k*.856,(-.444 if not back else .39),.334),(.167,.953 if not back else .714,.058),paint,None,.009)
        box('Sill plate',(k*.837,(-.444 if not back else .39),.363),(.087,.851 if not back else .69,.009),metal)
        box('Window channel '+tag,(k*.876,start+.458,.943),(.077,.913,.022),rubber,hinge,.004)
        box('Beltline '+tag,(k*.913,start+.46,.947),(.014,.922,.016),chrome,hinge)
        if back:
            coords=[(.041,.951),(.86,.976),(.551,1.271),(.041,1.277)]
        else:
            coords=[(-.905,.950),(.028,.950),(.028,1.277),(-.522,1.262)]
        vs=[(k*(.904-.492*(z-.95)),y,z) for y,z in coords]
        pg=skin('Pane_'+tag,vs,[(0,1,2,3) if k==1 else (3,2,1,0)],glass,pane)
        thickness(pg,.0035)
        trim('Polished window cap',vs[1:4],.0055,chrome,pane)
        if back:trim('Quarter seal',[vs[3],vs[0]],.007,rubber,pane)
        if not back:
            trim('Front rake',[vs[0],vs[3]],.005,chrome,pane)
            trim('Vent window rail',[(k*.898,-.522,.95),(k*.751,-.47,1.265)],.008,chrome,pane)
        for z in [.47,.797]:
            cyl('Door hinge',(k*.917,start+.022,z-.03),(k*.917,start+.022,z+.03),.017,metal,hinge)
    for ob in orig:
        if ob.parent or ob.location.x*k<.55:continue
        c=grp(ob);y=ob.location.y
        if c in ('Door card','Tuft','Beading','Seam','Armrest','Crank base','Crank','Knob','Handle','Door border','Twin bright moldings','Latch escutcheon','Latch lever','Faux wood inlay','Armrest reveal','Wing mirror','Mirror foot'):
            back=y>.032
            if c=='Handle' and abs(ob.location.x)>1:
                ob.location.x=k*1.009
                if back:ob.location.y=.811
            if c in ('Wing mirror','Mirror foot'):
                back=False
                ob.location.y+=.118 if k>0 else .215
            bind(ob,doors[('R' if back else 'F')+side])
        if c in ('Rocker trim','Rocker inset') and ob.dimensions.y>2:
            for a,b,par in [(-1.354,-.921,None),(-.918,.029,doors['F'+side]),(.035,.819,doors['R'+side])]:
                box(c,(k*abs(ob.location.x),(a+b)/2,ob.location.z),(ob.dimensions.x,b-a,ob.dimensions.z),ob.active_material,par)
            ob.hide_render=True;ob.hide_viewport=True
        if c=='Window molding' and ob.location.z<1:
            ob.hide_render=True;ob.hide_viewport=True
    box('Belt seal below glass',(k*.853,.031,.627),(.103,.019,.502),rubber)
    trim('Door reveal',[(k*.876,-.923,.374),(k*.882,-.923,.91),(k*.748,-.503,1.277),(k*.749,.552,1.281),(k*.896,.938,.967)],.012,rubber)
    # Fixed painted rocker below the opening.
    lower=[(.82,.202),(.862,.239),(.902,.29),(.934,.337),(.939,.343)]
    skin('Lower sill '+side,[(k*x,y,z) for x,z in lower for y in (-1.322,.74)],[(i,i+1,i+3,i+2) if k==1 else (i+2,i+3,i+1,i) for i in range(0,8,2)],paint,None,True)

lid=obs['Trunk'];hood=obs['Hood']
floor=pivot('FalseFloor',(0,1.686,.648))
# Carpeted luggage well and independent hinged false floor
box('Trunk floor',(0,2.05,.445),(1.446,.963,.056),carpet)
box('Rear fire wall',(0,1.578,.689),(1.46,.10,.528),carpet)
box('Rear lip',(0,2.493,.59),(1.413,.046,.415),rubber)
for k in (-1,1):
    box('Boot liner',(k*.695,2.042,.635),(.07,.96,.464),carpet)
    box('Ledge',(k*.644,2.04,.622),(.04,.844,.024),rubber)
    trim('Boot gutter',[(k*.681,1.638,.968),(k*.681,2.487,.835)],.009,rubber)
    trim('Lid rib',[(k*.598,1.65,.941),(k*.577,2.44,.819),(k*.124,2.442,.82)],.015,paint,lid)
    cyl('Deck pivot',(k*.44,1.638,.952),(k*.53,1.638,.952),.021,metal,lid)
    cyl('Floor hinge',(k*.421,1.693,.65),(k*.544,1.693,.65),.012,metal,floor)
    box('Chrome strip',(k*.596,2.067,.666),(.014,.74,.008),metal,floor)
    trim('Hood seal',[(k*.732,-2.512,.776),(k*.732,-2.33,.856),(k*.732,-1.16,.928)],.008,rubber)
    trim('Bonnet reinforcement',[(k*.631,-1.22,.894),(k*.677,-2.27,.838),(k*.23,-2.455,.808)],.019,paint,hood)
box('False bottom',(0,2.07,.648),(1.294,.758,.031),carpet,floor,.008)
box('Pull recess',(0,2.357,.665),(.123,.060,.004),rubber,floor)
trim('Lift handle',[(-.049,2.359,.666),(-.042,2.359,.687),(.042,2.359,.687),(.049,2.359,.666)],.005,chrome,floor)
# Under-bonnet assembly visible when opened
box('Engine well',(0,-1.864,.412),(1.52,1.57,.13),rubber)
box('Firewall',(0,-1.116,.655),(1.53,.068,.512),paint)
box('Radiator core',(0,-2.44,.612),(1.36,.065,.324),rubber)
for j in range(-26,27):box('Radiator fin',(j*.024,-2.406,.611),(.004,.006,.266),metal)
box('V8 block',(0,-1.782,.591),(.479,.723,.252),rubber)
for k in [-1,1]:
    box('Wheel tub',(k*.599,-1.82,.559),(.336,1.17,.392),paint,None,.11)
    box('Rocker cover',(k*.246,-1.797,.708),(.182,.636,.127),metal,None,.028,(0,k*.434,0))
    for j in range(4):
        y=-1.57-j*.121
        trim('HT lead',[(k*.064,-1.443,.79),(k*.221,y,.808),(k*.374,y,.736),(k*.381,y,.591)],.006,rubber)
    for j in [-1,0,1]:
        box('Cast rib',(k*(.27+.023*j),-1.8,.776-.01*j),(.009,.493,.009),chrome)
cyl('Filter base',(0,-1.805,.761),(0,-1.805,.846),.223,dark,None,64)
cyl('Filter lid',(0,-1.805,.847),(0,-1.805,.866),.229,chrome,None,72)
cyl('Air cleaner',(0,-1.805,.866),(0,-1.805,.874),.187,paint,None,64)
cyl('Wing nut',(0,-1.805,.874),(0,-1.805,.889),.014,metal)
box('Battery',(.552,-2.202,.75),(.219,.266,.137),dark)
for k in (-1,1):cyl('Terminal',(.552+k*.072,-2.204,.817),(.552+k*.072,-2.204,.842),.014,metal)
def cam(n,loc,target,lens):
    d=bpy.data.cameras.new(n);o=put(n,d)
    o.location=loc;o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    d.lens=lens;d.clip_start=.009;return o
wide=cam('Hinges | front',(6.56,-7.83,3.874),(0,-.12,.82),53)
rear=cam('Hinges | boot',(-3.578,5.61,3.188),(0,1.415,.69),51)
def render(c,n,w=1024,samples=5):
    s.camera=c;s.render.filepath=str(root/'Preview'/(n+'.png'))
    s.render.image_settings.file_format='PNG'
    s.render.resolution_x=w;s.render.resolution_y=round(w*.5625)
    s.render.resolution_percentage=100
    s.cycles.samples=samples;s.cycles.use_denoising=True
    s.render.use_sequencer=False
    bpy.ops.render.render(write_still=True)
def reveal():
    for tag,door in doors.items():
        door.rotation_euler.z=(-1 if tag[1]=='L' else 1)*radians(54 if tag[0]=='F' else 42)
    hood.rotation_euler.x=radians(-42)
    lid.rotation_euler.x=radians(64)
    floor.rotation_euler.x=radians(43)
if test:
    reveal()
    render(wide,'Hinges')
    render(rear,'Luggage')
    sys.exit(0)

# Final trim pass. Clip the rear door card along the wheel arch.
for doorobj in list(s.objects):
    if grp(doorobj)!='Door card' or doorobj.location.y<0:continue
    b=bmesh.new()
    if doorobj.data.users>1:doorobj.data=doorobj.data.copy()
    b.from_mesh(doorobj.data)
    cp=doorobj.matrix_world.inverted()@Vector((0,.695,.342))
    result=bmesh.ops.bisect_plane(b,geom=list(b.verts)+list(b.edges)+list(b.faces),plane_co=cp,plane_no=(0,1,-.525),clear_outer=True)
    bmesh.ops.holes_fill(b,edges=[e for e in b.edges if e.is_boundary])
    b.to_mesh(doorobj.data);b.free()
# The rear door's sloping edge follows a portion of the wheel arch.
for k,side in ((1,'L'),(-1,'R')):
    for tag,start,end in [('F'+side,-.919,.03),('R'+side,.035,.731)]:
        box('Inner hem '+tag,(k*.892,.5*(start+end),.349),(.112,end-start,.017),paint,doors[tag])
    for z in [.534,.785]:
        box('Striker plate',(k*.896,.021,z),(.032,.021,.062),metal)
    box('Door post below belt',(k*.875,.029,.642),(.114,.022,.564),dark)
import cinematic_cabin,cinematic_finish,coachwork,deck,wheels as wheel_module
coachwork.build()
# Match the pressed quarter shoulder to the roll of the rear door.
for k in (-1,1):
    seam=[(.765,1.016),(.802,1.013),(.841,.997)]
    lip=[(k*(x+.002-t*.007),.970+t*.083,z) for z,x in seam for t in (0,.25,.5,1)]
    skin('Quarter | folded jamb',lip,[(j,j+1,j+5,j+4)[::k] for j in range(len(lip)-4) if j%4!=3],paint,None,True)
controls=cinematic_cabin.build()
import glazing
glazing.build(shell,skin,trim,cyl,thickness,doors,panes)
controls.update(deck.build())
wheel_module.build()
s.frame_set(1)
bpy.context.view_layer.update()
rain=cinematic_finish.build()
for panel in [p for p in bpy.context.scene.objects if p.name.split('.')[0]=='Corner']:
    panel.data=panel.data.copy()
    lining=bpy.data.materials.get('Satin headlamp return')
    if not lining:
        lining=bpy.data.materials.new('Satin headlamp return');lining.use_nodes=True
        values=lining.node_tree.nodes.get('Principled BSDF').inputs
        values['Metallic'].default_value=.67;values['Roughness'].default_value=.46
        values['Base Color'].default_value=(.078,.087,.096,1)
    panel.data.materials.append(lining)
    for f in panel.data.polygons:
        if (panel.matrix_world.to_3x3().normalized()@f.normal).x * panel.matrix_world.translation.x<-.75:
            f.material_index=len(panel.data.materials)-1
# Road surface with broken highlights, receding lamps and distant reflected signage.
def bs(m):return m.node_tree.nodes.get('Principled BSDF').inputs
def material(name,rgb,rough=.47,pow=0.):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    p=bs(m)
    p['Base Color'].default_value=(*rgb,1);p['Roughness'].default_value=rough
    if pow:
        p['Emission Color'].default_value=(*rgb,1);p['Emission Strength'].default_value=pow
    return m
def light(name,loc,aim,energy,c,w,h,kind='AREA'):
    data=bpy.data.lights.new(name,kind)
    data.energy=energy;data.color=c
    if kind=='AREA':
        data.shape='RECTANGLE';data.size=w;data.size_y=h
    else:data.spot_size=w;data.spot_blend=h;data.shadow_soft_size=.062
    o=put(name,data);o.location=loc
    o.rotation_euler=(Vector(aim)-o.location).to_track_quat('-Z','Y').to_euler()
    return o
def keys(owner,path,series,index=-1):
    for f,x in series:
        if index>=0:getattr(owner,path)[index]=x
        else:setattr(owner,path,x)
        owner.keyframe_insert(data_path=path,index=index,frame=f)
def scaled(curve,value):return [(f,value*x) for f,x in curve]
for ob in list(obs):
    if ob.type=='LIGHT' and not ob.name.startswith('Bulb |'):
        ob.hide_render=True;ob.hide_viewport=True
s.world.node_tree.nodes.get('Background').inputs[0].default_value=(.032,.054,.108,1)
s.world.node_tree.nodes.get('Background').inputs[1].default_value=.43
asphalt=material('Set | wet asphalt',(.013,.017,.021),.211)
nodes=asphalt.node_tree.nodes;links=asphalt.node_tree.links
tex=nodes.new('ShaderNodeTexCoord')
ns=nodes.new('ShaderNodeTexNoise');ns.inputs['Scale'].default_value=73;ns.inputs['Detail'].default_value=3
links.new(tex.outputs['Object'],ns.inputs[0])
bump=nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.46;bump.inputs['Distance'].default_value=.0028
links.new(ns.outputs[0],bump.inputs['Height']);links.new(bump.outputs[0],bs(asphalt)['Normal'])
puddles=nodes.new('ShaderNodeTexNoise');puddles.inputs['Scale'].default_value=1.24
links.new(tex.outputs['Object'],puddles.inputs[0])
remap=nodes.new('ShaderNodeMapRange')
for i,v in enumerate((.39,.68,.115,.49)):remap.inputs[i+1].default_value=v
links.new(puddles.outputs[0],remap.inputs[0]);links.new(remap.outputs[0],bs(asphalt)['Roughness'])
obs['Studio ground'].data.materials[0]=asphalt
iron=material('Set | iron',(.008,.011,.014),.54)
amber=material('Set | sodium',(1,.416,.111),.3,5.5)
ice=material('Set | fluorescent',(.094,.45,.68),.3,4.1)
red=material('Set | neon',(.95,.058,.022),.23,3.8)
light('Set | moon',(-3.2,-1.2,4.87),(0,0,.92),546,(.37,.57,1),6.5,1.87)
light('Set | sodium',(3.55,1.95,3.48),(0,0,.65),380,(1,.453,.172),3.6,.49)
light('Set | sign',(4.6,-3.4,1.78),(.33,-.62,.80),130,(.23,.625,1),.42,2.01)
light('Set | tail highlight',(-2.86,3.85,2.27),(0,1,.91),270,(.42,.689,1),2.92,.53)
light('Set | forecourt',(0,-4.83,3.44),(0,-1.5,.85),205,(.752,.84,1),4.41,.36)
light('Set | red sign',(2.97,2.55,1.66),(0,.74,.74),54,(1,.052,.012),2.64,.135)
light('Set | window bounce',(-1.43,.03,1.23),(.21,-.48,.67),8.8,(.39,.67,1),1.32,.46)
flash=light('Set | lightning',(-.76,-1.85,5.5),(0,-.5,.75),0,(.669,.816,1),4,2.15)
keys(flash.data,'energy',[(1,0),(231,0),(233,1120),(235,80),(237,670),(242,0)])
for i in range(11):
    x=-11+i*2.15
    box('Set | retaining wall',(x,8,1.47),(2.145,.25,3.05),iron)
    box('Set | curb',(x,7.25,.106),(2.144,.28,.197),iron)
    box('Set | canopy',(x,7.067,3.097),(2.17,2.1,.17),iron)
    if i in (1,2,3,7,8):box('Set | tubes',(x,6.287,2.972),(1.92,.081,.048),ice)
for i in range(7):
    y=-7+i*3.98
    box('Set | old block',(-9.36,y,3.25),(1.45,3.84,6.5),iron)
    for j in range(3):
        box('Set | windows',(-8.6,y-.92+j,1.5),(.035,.897,.928),amber if (i+j)%3==0 else iron)
    if i in (2,3,4):
        box('Set | diner strip',(-8.33,y,2.39),(.06,3.965,.033),red)
for x,y in [(-4.25,3.17),(-1.49,6.66),(4.37,5.89),(5.15,-3.56)]:
    cyl('Set | post',(x,y,0),(x,y,3.92),.046,iron)
    box('Set | head',(x,y,3.915),(.575,.32,.135),iron)
    box('Set | sodium lamp',(x,y,3.844),(.512,.266,.028),amber)
    light('Set | streetlamp',(x,y,3.771),(x,y,0),117,(1,.49,.184),.5,.25)
import details
controls.update(details.build(pivot,bind,box,cyl,trim,skin,material))
controls['RangeIndex']=pivot('RangeIndex',(.528,-.511,.828))
bind(obs['Shift | indicator'],controls['RangeIndex'])
s.frame_set(1)
bpy.context.view_layer.update()
import surfaces
surfaces.apply(root)
# Vehicle suspension. Everything except tyres, environment and wheels follows the body.
body=pivot('Suspension',(0,0,.342))
wheels={'Tire','Sidewall','Pinstripe','Deep steel rim','Wheel bright lip','Hub','Hub ring','Slot','Stud'}
for ob in list(obs):
    if ob==body or ob.parent or ob.type=='CAMERA' or ob.name.startswith(('Set |','Wheel |','Knuckle_')) or ob.name=='Studio ground' or grp(ob) in wheels:continue
    if ob.type=='LIGHT' and not ob.name.startswith('Bulb |'):continue
    bind(ob,body)
keys(body,'rotation_euler',[(1,0),(51,0),(57,.008),(64,.002),(71,.004),(89,.004),(92,.001),(98,.004),(302,.004),(306,-.002),(312,.007),(318,.003),(326,.0047),(335,.004)],1)
keys(body,'location',[(1,.342),(51,.342),(56,.324),(63,.335),(70,.331),(302,.331),(307,.326),(314,.335),(321,.329),(330,.332),(340,.331)],2)
# The low-beams use matching glass, reflector, practical bulb and actual beam cues.
run=[(1,0),(119,0),(123,.41),(128,1),(131,.51),(154,.54),(160,.6),(167,1),(303,1),(307,.62),(312,.135),(318,0)]
dome=[(1,0),(13,0),(17,.46),(22,1),(89,1),(93,.64),(99,.122),(105,0)]
for group,curve in [('Dash',run),('Dome',dome)]:
    for ob in controls[group+'Lights']:keys(ob.data,'energy',scaled(curve,ob.data.energy))
    for skt in controls[group+'Emission']:keys(skt,'default_value',scaled(curve,skt.default_value))
for m,color,power in [(M['Lens'],(1,.627,.297),4.3),(M['Tail | striated ruby lens'],(1,.009,.002),1.06),(M['Amber'],(1,.217,.024),.93)]:
    bs(m)['Emission Color'].default_value=(*color,1)
    keys(bs(m)['Emission Strength'],'default_value',scaled(run,power))
for k in (-1,1):
    for x in [.608,.81]:
        head=light('Beam | tungsten',(k*x,-2.58,.682),(k*1.066,-9,.142),0,(1,.704,.409),.843,.674,'SPOT')
        bind(head,body)
        keys(head.data,'energy',scaled(run,137 if x>.8 else 74))
    tail=light('Practical | rear',(k*.586,2.69,.69),(k*.67,3.4,.19),0,(1,.025,.006),.49,.081)
    bind(tail,body);keys(tail.data,'energy',scaled(run,3.2))
# Independent actions can be muted in the Action editor for manual takes.
keys(doors['FL'],'rotation_euler',[(1,0),(13,0),(18,-.143),(38,-1.025),(43,-1.008),(74,-1.008),(82,-.804),(88,-.246),(90,0),(91,-.015),(94,0)],2)
window=[(1,0),(166,0),(197,.505),(258,.505),(294,0)]
keys(panes['FL'],'location',[(f,.961-.383*t) for f,t in window],2)
keys(panes['FL'],'location',[(f,.898+.058*t) for f,t in window],0)
keys(panes['FL'],'rotation_euler',scaled(window,-.28),1)
keys(controls['Key'],'rotation_euler',[(1,0),(117,0),(124,-.8),(129,-.8),(132,-1.2),(157,-1.2),(162,-.8),(300,-.8),(305,0)],1)
keys(controls['Tach'],'rotation_euler',[(1,0),(130,0),(138,-.15),(154,-.16),(163,-1.104),(178,-.53),(203,-.558),(234,-.539),(268,-.58),(303,-.56),(316,0)],1)
keys(controls['Shifter'],'rotation_euler',[(1,0),(174,0),(188,-.404),(280,-.404),(295,0)],2)
keys(controls['RangeIndex'],'location',[(1,.528),(174,.528),(188,.4752),(280,.4752),(295,.528)],0)
keys(controls['Steering'],'rotation_euler',[(1,0),(178,0),(214,-.27),(272,-.27),(294,0)],2)
keys(controls['RadioButton'],'location',[(f,controls['RadioButton'].location.y-d) for f,d in [(1,0),(215,0),(217,.005),(221,0),(276,0),(278,.005),(281,0)]],1)
keys(controls['Cassette'],'location',[(f,controls['Cassette'].location.y+d) for f,d in [(1,0),(192,0),(200,.045),(206,.045),(213,0)]],1)
keys(controls['Volume'],'rotation_euler',[(1,0),(217,0),(228,-.73),(275,-.73),(282,0)],1)
keys(controls['Tuning'],'rotation_euler',[(1,0),(226,0),(246,.83),(260,-.91),(279,0)],1)
keys(controls['Dial'],'location',[(1,-.018),(226,-.018),(246,.021),(260,-.041),(279,-.018)],0)
keys(controls['Brake'],'rotation_euler',[(1,0),(110,0),(121,-.19),(182,-.19),(195,0),(272,0),(282,-.18),(310,-.18),(324,0)],0)
keys(controls['Throttle'],'rotation_euler',[(1,0),(150,0),(158,-.08),(170,0)],0)
keys(controls['Pendant'],'rotation_euler',[(1,0),(53,0),(58,-.079),(67,.048),(76,-.022),(86,0),(90,.10),(98,-.063),(107,.036),(116,-.017),(125,.005),(139,0),(302,0),(308,.047),(317,-.024),(325,.012),(340,0)],1)
for side in ('L','R'):
    keys(controls['Knuckle_'+side],'rotation_euler',[(1,0),(178,0),(214,-.05),(272,-.05),(294,0)],2)
# Synchronized spatial sound effects (browser); the Blender strip mix is stereo-compatible mono.
import json
aud=root.parents[1]/'assets_data/investigation/expedition/impala-1967/audio'
cues=json.loads((aud/'cues.json').read_text(encoding='utf-8'))
seq=s.sequence_editor_create()
for i,(start,key,*length) in enumerate(cues['timeline']):
    clip=seq.strips.new_sound(key,str(aud/cues['sounds'][key]['file']),i%6+1,start)
    clip.sound.filepath='//../../assets_data/investigation/expedition/impala-1967/audio/'+key+'.wav'
    if length:clip.frame_final_duration=length[0]
    if key=='radio_static':
        keys(clip,'volume',[(start,0),(start+1,1),(start+length[0]-1,1),(start+length[0],0)])
s.sync_mode='AUDIO_SYNC'

# Focus distances attach to the subject, including the stereo knobs and gate.
def lens(name,eye,aim,mm,stop):
    ob=cam(name,eye,aim,mm)
    ob.data.dof.use_dof=True
    ob.data.dof.focus_distance=(Vector(eye)-Vector(aim)).length
    ob.data.dof.aperture_fstop=stop
    ob.data.dof.aperture_blades=8
    return ob
hero=lens('Night | arrival',(5.37,-7.86,1.34),(.0,-.416,.749),57,2.3)
handle=lens('Night | door',(3.462,-2.526,1.29),(.79,-.294,.918),47,3.8)
dash=lens('Night | dashboard',(.222,.008,1.045),(.276,-.513,.741),21,6.3)
radio=lens('Night | cassette',(-.086,-.144,.812),(.016,-.516,.745),46,4.5)
bench=lens('Night | bench',(-.56,-.432,1.085),(.312,.21,.778),28,4.2)
detail=lens('Night | hood',(.81,-3.344,1.069),(.496,-2.221,.85),60,2.4)
keycam=lens('Night | column',(-.18,-.127,.923),(.391,-.398,.719),46,6.3)
for f,shot in [(1,hero),(12,handle),(48,bench),(85,handle),(109,keycam),(132,dash),(160,hero),(188,radio),(226,dash),(251,detail),(275,radio),(291,keycam),(314,hero)]:
    mk=s.timeline_markers.new(shot.name,frame=f);mk.camera=shot
s.render.use_sequencer=False;s.render.fps=24
s.camera=hero
s.frame_set(1)
s.render.resolution_x=1920;s.render.resolution_y=1080
s.render.filepath='//Takes/Impala-'
s.cycles.samples=48;s.cycles.max_bounces=7;s.cycles.transparent_max_bounces=16
s.render.image_settings.file_format='PNG'
s.view_settings.exposure=.51
import runpy
for repair in ('repair_wheels.py', 'repair_panels.py', 'quarter_finish.py', 'repair_vents.py'):
    runpy.run_path(str(root/repair))
bpy.ops.object.select_all(action='DESELECT')
doors['FL'].select_set(True);bpy.context.view_layer.objects.active=doors['FL']
bpy.ops.wm.save_as_mainfile(filepath=str(root/'Cinematic.blend'),compress=True,relative_remap=False)
print('SAVED Cinematic rig',len(obs),'parts',len(seq.strips),'cues',rain['Drops'],'drops')
s.timeline_markers.clear()
quarter=lens('Rear pillar',(-2.65,2.95,1.59),(-.775,1.014,1.111),64,6)
tray=lens('Tray',(.042,-.161,.828),(0,-.411,.50),38,6)
foot=lens('Footwell',(.705,-.197,.635),(.41,-.506,.397),20,8)
charm=lens('Compass',(.222,-.125,1.102),(.005,-.523,1.108),41,6)
for n,c,f in [('Footwell',foot,62),('Compass',charm,175),('Night',hero,175),('RearQuarter',quarter,175),('Tapes',tray,201),('Stereo',radio,201),('Dashboard',dash,171),('Seat',bench,64),('Rain',detail,250),('Lever',keycam,156),('Open',handle,49)]:
    if n not in args:continue
    s.frame_set(f)
    render(c,n,1440 if 'fine' in args else 944,16 if 'fine' in args else 5)
