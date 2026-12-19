"""Impala footwells, suspended pedals and swinging medallion, in metres."""
from math import cos, sin, pi
import bpy
from mathutils import Vector, Matrix


def build(pivot, bind, box, cyl, trim, skin, material):
    scene=bpy.context.scene
    mats=bpy.data.materials
    rubber=mats['08_Rubber']
    nickel=mats['Polished nickel']
    brass=mats['Interior | oxidised bronze']
    felt=mats['09_Carpet']
    rim=material('Mats | bound vinyl',(.028,.026,.024),.48)
    rib=material('Mats | polished ribs',(.022,.020,.018),.46)
    thread=material('Mats | charcoal thread',(.112,.092,.07),.69)
    steel=material('Pedals | phosphated steel',(.07,.077,.08),.31)
    steel.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value=.68
    control={}
    # Aim each physical housing at the bisector of the rear sightline and
    # the seated driver's eye ray. Export the same surface pose for WebGL.
    eye=Vector((.409,.076,1.091))
    for obj in [o for o in scene.objects if not o.name.startswith("Mirror foot")]:
        wing=obj.name.startswith('Wing mirror')
        if not wing and obj.name!='Interior mirror':continue
        centre=obj.matrix_world.translation.copy()
        sign=1 if centre.x>0 else -1
        label=('Driver' if sign==1 else 'Passenger') if wing else 'Interior'
        target=Vector((.16*sign,1,-.13) if wing else (0,1,-.034)).normalized()
        axis=(target+(eye-centre).normalized()).normalized()
        along=axis.cross(Vector((0,0,1))).normalized()
        up=along.cross(axis)
        rot=Matrix([along,axis,up]).transposed().to_4x4()
        obj.matrix_world=Matrix.Translation(centre)@rot@obj.matrix_world.to_3x3().to_4x4()
        anchor=centre+axis*(.019 if wing else .025)
        obj['reflector']=label
        obj['silver_surface']=[*anchor,*axis]
        if wing:
            # Seat the ball behind the bezel. The donor stalk extended into
            # the silver face after the housing was turned toward the driver.
            foot=next(o for o in scene.objects if o.name.startswith('Mirror foot') and o.location.x*sign>0)
            low=foot.matrix_world@Vector((0,0,-.5*foot.dimensions.z))
            bpy.data.objects.remove(foot,do_unlink=True)
            joint=centre-up*.056-axis*.008
            cyl('Mirror | swept support',low,joint,.011,nickel,obj.parent,24)
            cyl('Mirror | shoe',low-Vector((0,0,.004)),low+Vector((0,0,.006)),.022,steel,obj.parent,32)
            cyl('Mirror | inset',centre+axis*.014,centre+axis*.018,.056,nickel,obj.parent,56)
            for radius,offset,tube,mat in [(.057,.016,.0023,rubber),(.06,.014,.002,nickel)]:
                trim('Mirror | rolled edge',[centre+axis*offset+radius*(along*cos(i*pi/28)+up*sin(i*pi/28)) for i in range(57)],tube,mat,obj.parent)
            cyl('Mirror | ball joint',centre-up*.063,centre-up*.047,.014,nickel,obj.parent,20)
        else:
            backing=scene.objects['Silvered glass']
            backing.matrix_world=Matrix.Translation(centre)@rot@Matrix.Translation(-centre)@backing.matrix_world
            # Day/night dipping tab under the inner mirror.
            box('Mirror | dipping tab',centre-up*.035,(.028,.017,.009),rubber,None,.003,rot.to_euler())
    for obj in [o for o in scene.objects if not o.name.startswith("Mirror foot")]:
        if obj.name.startswith('Pedal'):
            bpy.data.objects.remove(obj,do_unlink=True)
    # A broad brake tread and a long, narrow gas pedal on independent axes.
    for name,x,z,w,h,tilt in [('Brake',.474,.422,.129,.071,.30),('Throttle',.304,.418,.052,.139,.41)]:
        pivot_pos=(x,-.664,.602)
        p=control[name]=pivot(name,pivot_pos)
        y=-.606
        def local(s,t,d):
            return x+s,y+t*sin(tilt)+d*cos(tilt),z+t*cos(tilt)-d*sin(tilt)
        cyl('Pedal | hinge barrel',(x-.032,-.664,.602),(x+.032,-.664,.602),.011,steel,p)
        cyl('Pedal | upper link',pivot_pos,(x,-.650,.514),.009,steel,p)
        cyl('Pedal | lower link',(x,-.650,.514),local(0,0,-.012),.009,steel,p)
        box('Pedal | backing',local(0,0,-.008),(w+.004,.008,h+.004),nickel,p,.003,(-tilt,0,0))
        box('Pedal | face',local(0,0,.001),(w,.014,h),rubber,p,.005,(-tilt,0,0))
        for j in range(-3,4):
            if name=='Brake':
                pos=local(0,j*.008,.009);size=(w-.009,.0035,.0043)
            else:
                pos=local(j*.0066,0,.009);size=(.0035,.0035,h-.014)
            box('Pedal | raised tread',pos,size,rib,p,.0013,(-tilt,0,0))
        for sign in (-1,1):
            cyl('Pedal | pin',local(sign*w*.4,0,.01),local(sign*w*.4,0,.011),.0022,steel,p,10)
    # Sewn binding follows a flattened rounded rectangle, including the toe kick.
    def pad(x,y,w,h,z,mat,r,raised=False):
        a=[]
        for i,(dx,dy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
            for j in range(8):
                angle=pi*(i+j/7)*.5
                u=x+dx*(w/2-r)+r*cos(angle)
                v=y+dy*(h/2-r)+r*sin(angle)
                a.append((u,v,z+(.58*max(0,-v-.617) if raised else 0)))
        # Clip the flat top and the inclined toe region independently.
        if raised:
            import bmesh
            mesh=skin('Mats | carpeting',a,[tuple(range(len(a)))],mat)
            bm=bmesh.new();bm.from_mesh(mesh.data)
            bmesh.ops.bisect_plane(bm,geom=[*bm.verts,*bm.edges,*bm.faces],plane_co=(0,-.617,0),plane_no=(0,1,0))
            for vertex in bm.verts:
                vertex.co.z=z+.58*max(0,-vertex.co.y-.617)
            bm.normal_update()
            bm.to_mesh(mesh.data);bm.free()
        else:
            skin('Mats | insert',a,[tuple(range(len(a)))],mat)
        edge=[]
        for u,v,d in a:
            edge.extend([(u,v,d),(u,v,d-.006)])
        skin('Mats | edge',edge,[(j,j+1,(j+3)%len(edge),(j+2)%len(edge)) for j in range(0,len(edge),2)],rim)
        trim('Mats | piping',a+[a[0]],.004,rim)
        if mat==felt:
            line=[(x+.974*(u-x),y+.976*(v-y),d+.001) for u,v,d in a]
            trim('Mats | stitch',line+[line[0]],.00072,thread)
    for side in (-1,1):
        pad(.49*side,-.431,.586,.608,.337,felt,.043,True)
        pad(.49*side,.516,.566,.309,.337,felt,.043)
        for yy in (-.20,.614):
            for xx in (.244,.733):
                cyl('Mats | eyelet',(xx*side,yy,.337),(xx*side,yy,.339),.009,nickel,None,16)
                cyl('Mats | snap',(xx*side,yy,.339),(xx*side,yy,.341),.006,rubber,None,16)
        # Ribbed anodized threshold and countersunk fasteners.
        for yy,size in [(-.413,.811),(.322,.535)]:
            box('Scuff plate',(side*.836,yy,.368),(.065,size,.003),nickel,None,.001)
            for ix in (-2,-1,0,1,2):
                box('Scuff groove',(side*.836+ix*.009,yy,.370),(.003,size-.034,.0018),steel,None,.0006)
            for j in (-1,1):
                cyl('Scuff fastener',(side*.836,yy+j*(size/2-.023),.37),(side*.836,yy+j*(size/2-.023),.372),.004,nickel,None,10)
    pad(.404,-.425,.349,.207,.343,rubber,.023)
    for j in range(-12,13):
        x=.404+j*.0125
        wear=max(0,1-abs(x-.33)/.058)
        box('Mats | heel ribs',(x,-.426,.344),(.006,.172,.004-.0017*wear),rib,None,.0017)
    # A small brass compass on twin cords, suspended from the mirror stalk.
    charm=control['Pendant']=pivot('Pendant',(.008,-.54,1.225))
    for x in (-.017,.017):
        trim('Pendant | leather cord',[(.008,-.54,1.225),(.008+x,-.524,1.211),(.008,-.52,1.078)],.00135,rubber,charm)
    def ring(z,r,t,m):
        trim('Pendant | bezel',[(.008+r*cos(i*pi/24),-.516,z+r*sin(i*pi/24)) for i in range(49)],t,m,charm)
    ring(1.074,.0055,.0012,brass)
    ring(1.047,.021,.0028,brass)
    cyl('Pendant | face',(.008,-.522,1.047),(.008,-.517,1.047),.021,rim,charm,40)
    for k in range(8):
        a=k*pi/4
        r=.017 if k%2==0 else .011
        def tip(ang,rad,y):return (.008+rad*cos(ang),y,1.047+rad*sin(ang))
        skin('Pendant | compass star',[tip(a-.36,.005,-.515),tip(a,r,-.515),tip(a+.36,.005,-.515),tip(a,0,-.512)],[(0,1,3),(1,2,3)],brass,charm)
    # The front axles are unsprung. Body pitch and roll never tilt the wheels.
    for side in ('L','R'):
        ob=scene.objects['Wheel | F'+side]
        pt=ob.location.copy()
        pin=control['Knuckle_'+side]=pivot('Knuckle_'+side,pt)
        bind(ob,pin)
    return control
