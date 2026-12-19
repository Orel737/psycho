"""Pressings, reveals and independent fixed glass for the hardtop."""
import bpy
import bmesh
from mathutils import Vector
from math import sin, pi


def _bonnet(panel):
    # The scan fused the wiper blades to the hood. Continue each stamped rib
    # from a clean cross section, preserving the original edges and hinge.
    mesh=panel.data
    bm=bmesh.new()
    bm.from_mesh(mesh)
    y0=-1.30
    bmesh.ops.bisect_plane(bm,geom=[*bm.verts,*bm.edges,*bm.faces],
        plane_co=(0,y0,0),plane_no=(0,1,0),clear_outer=True,dist=1e-6)
    rim=[e for e in bm.edges if e.is_boundary and all(abs(v.co.y-y0)<1e-5 for v in e.verts)]
    assert rim, "No stamped hood cross-section"
    uv=bm.loops.layers.uv.active
    for i in range(1,9):
        t=i/8
        new=bmesh.ops.extrude_edge_only(bm,edges=rim)['geom']
        moved={v for v in new if isinstance(v,bmesh.types.BMVert)}
        for v in moved:
            v.co.y=y0+(.137*t)
            v.co.z+=.00094+.0009*t*t
        rim=[e for e in new if isinstance(e,bmesh.types.BMEdge) and all(v in moved for v in e.verts)]
        for f in new:
            if isinstance(f,bmesh.types.BMFace):
                f.smooth=True
                if uv:
                    for l in f.loops:l[uv].uv=l.vert.co.xy
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def _roof_highlights(scene):
    # The header, crown and sails share paint and border positions, but
    # have different grid pitches. Sample by physical distance and area so
    # that each side gets the same normal along a common edge.
    from mathutils.kdtree import KDTree
    parts=('Roof | crown','Roof | header','Roof | rear crown',
           'Pillar C | swept sail','Pillar A | pressing','Deck | apron')
    meshes=[ob.data for ob in scene.objects if ob.name.startswith(parts)]
    tree=KDTree(sum(len(me.vertices) for me in meshes))
    samples=[]
    for me in meshes:
        area=[0.]*len(me.vertices)
        for face in me.polygons:
            for i in face.vertices:area[i]+=face.area
        for v in me.vertices:
            tree.insert(v.co,len(samples))
            samples.append(v.normal*area[v.index])
    tree.balance()
    radius=.097
    for me in meshes:
        normals=[]
        for v in me.vertices:
            n=Vector((0,0,0))
            for _,i,d in tree.find_range(v.co,radius):
                n+=samples[i]*(1-(d/radius)**2)**3
            normals.append(n.normalized() if n.length else v.normal.copy())
        me.normals_split_custom_set_from_vertices(normals)
        me.update()


def build(shell, skin, trim, cyl, thickness, doors, panes):
    scene=bpy.context.scene
    _bonnet(scene.objects["Bonnet skin"])
    paint, chrome, glass, rubber=shell.data.materials[:4]
    # The generated donor's glass is part of the steel, including some of
    # the dashboard, the cowl and the shelf. Clip the canopy at the belt.
    bm=bmesh.new()
    bm.from_mesh(shell.data)
    for point,normal in [((0,-1.16,0),(0,1,0)),((0,1.637,0),(0,1,0)),((0,0,.947),(0,0,1)),
                         ((0,0,.841),(0,0,1)),((0,0,.910),(0,0,1)),((0,-1.023,0),(0,1,0)),
                         ((0,-.50,0),(0,1,0)),
                         ((.79,0,0),(1,0,0)),((-.79,0,0),(1,0,0))]:
        verts={v for v in bm.verts if -1.44<v.co.y<1.89 and v.co.z>.73}
        bmesh.ops.bisect_plane(bm,geom=[*verts,*{e for v in verts for e in v.link_edges},
            *{p for v in verts for p in v.link_faces}],plane_co=point,plane_no=normal,dist=.000001)
    remove=[]
    for f in bm.faces:
        x,y,z=f.calc_center_median()
        shoulder=abs(x)>.79 and z>.841 and (.971<y<1.637 or -1.16<y<-.921)
        if shoulder or (-1.16<y<1.637 and z>.947) or (-1.023<y<-.50 and z>.910 and abs(x)<.79):
            remove.append(f)
        elif f.material_index==2:
            f.material_index=0 if abs(x)>.805 or y< -1.03 or y>1.34 else 4
    bmesh.ops.delete(bm,geom=remove,context='FACES')
    # Dress the fender lips on the cut line. Do not leave a second skin
    # proud of the sill below the rear doors, including with the glass down.
    for v in bm.verts:
        x,y,z=v.co
        # Match the scanned quarter and front wing to the new edge profiles
        # on the transverse cuts. Upper faces join the deck and the plenum.
        ax=abs(x)
        k=1 if x>0 else -1
        if abs(y-1.637)<1e-5 and z>.841:
            if .681<=ax<.9344 and z>.946:
                lo,hi=0.,1.
                for _ in range(16):
                    t=(lo+hi)/2
                    if .681+.255*t+.035*sin(pi*t)<ax:lo=t
                    else:hi=t
                v.co.z=.972-.011*t+sin(pi*t)*(.021+.014*sin(2*pi*t))
            elif ax>.928:
                if z<=.9465:
                    t=(z-.841)/.1055
                    v.co.x=k*(.997-.052*(.59*t+.41*t*t))
                else:
                    t=(.961-z)/.0145
                    v.co.x=k*(.936+.009*t+.0014*sin(pi*t))
        if abs(y+1.16)<1e-5 and z>.841:
            if .735<=ax<.94:
                if ax<.839:
                    t=ax/.839
                    v.co.z=.953-.006*t*t-.015*t**8
                else:v.co.z=.932-.017*((ax-.839)/.101)
            elif ax>=.94:
                t=max(0,min(1,(z-.841)/.074))
                v.co.z=.841+t*.074
                v.co.x=k*(.994-.054*(.51*t+.49*t*t))
        if abs(z-.841)<1e-5 and abs(x)>.947:
            if .97099<=y<=1.63701:
                u=(y-.971)/.666
                v.co.x=(1 if x>0 else -1)*(.999-.002*u+.005*sin(pi*u))
            if -1.16001<=y<=-.92099:
                v.co.x=(1 if x>0 else -1)*(.994+.001*(y+1.16)/.239)
    bm.normal_update()
    bm.to_mesh(shell.data);bm.free()
    shell.data.update()
    # Remove the scan's old outline before rebuilding the two reveals.
    for ob in list(scene.objects):
        if ob.name.startswith('Quarter | folded jamb'):continue
        if ob.name.startswith(('Backlight |','Quarter |','Door reveal','Window molding',
                               'Polished window cap','Front rake','Quarter seal','Vent window rail',
                               'Beltline ','Window channel ','Wiper','Windshield','Windscreen')):
            bpy.data.objects.remove(ob,do_unlink=True)

    def grid(name,n,m,fn,mat=paint,flip=False,par=None):
        pts=[fn(i/n,j/m) for j in range(m+1) for i in range(n+1)]
        faces=[]
        for j in range(m):
            for i in range(n):
                a=j*(n+1)+i
                f=(a,a+1,a+n+2,a+n+1)
                faces.append(f[::-1] if flip else f)
        return skin(name,pts,faces,mat,par,True)

    def line(fn,n=48):return [fn(i/n) for i in range(n+1)]
    def blend(a,b,t):return tuple(x+(y-x)*t for x,y in zip(a,b))
    def rail(name,points,offset,par=None,r=.011):
        trim(name+' | EPDM',points,r,rubber,par)
        trim(name+' | reveal',[tuple(Vector(v)+Vector(offset)) for v in points],.0046,chrome,par)
    def cross(x,t):
        # Bow outwards at the centre of the windshield, not at the posts.
        return ((.813-.119*t)*x,-1.051+.396*t+(.114-.030*t)*x*x-.009*sin(pi*t),
                .977+.340*t-(.010+.035*t)*x**4+.005*sin(pi*t))
    def lower(x):
        return (.839*x,-1.16,.953-.006*x*x-.015*x**8)
    def cowl(x,t):
        a=blend(lower(x),cross(x,0),t)
        return (a[0],a[1],a[2]+.005*sin(pi*t))
    grid('Cowl | closed steel plenum',64,8,lambda u,t:cowl(2*u-1,t))
    grid('Cowl | folded lip',64,2,lambda u,t:tuple(Vector(lower(2*u-1))+Vector((0,0,-.026*t))))
    trim('Cowl | hinge seam',line(lambda u:tuple(Vector(lower(2*u-1))+Vector((0,-.002,-.006)))),.004,rubber)
    # Close the underside on the cabin side down to the dashboard.
    grid('Cowl | padded inner return',64,5,lambda u,t:blend(cross(2*u-1,0),
        (.824*(2*u-1),-.88+.075*(2*u-1)**2,.862),t),rubber)
    wind=grid('Fixed | laminated windshield',64,22,lambda u,v:cross(2*u-1,v),glass)
    thickness(wind,.003)
    rail('Screen bottom',line(lambda u:cross(2*u-1,0)),(0,-.006,.009))
    rail('Screen top',line(lambda u:cross(2*u-1,1)),(0,-.008,.007))
    trim('Screen | cabin welt',line(lambda u:tuple(Vector(cross(2*u-1,0))+Vector((0,.01,-.008)))),.009,rubber)

    # Radiused roof pressing. The same curves define both edges of each
    # aperture, so a transparent pane never continues under a painted triangle.
    def roof(x,t):
        return (.752*x,-.511+1.044*t,
                1.356+.019*t+.025*sin(pi*t)-(.029*x*x+.041*x**8)*(1+.26*t))
    def post(k,t):
        return (k*(.903-.151*t),-.928+.417*t,.953+.333*t)
    for k in [-1,1]:
        grid('Pillar A | pressing',7,22,lambda u,t:blend(cross(k,t),post(k,t),u),paint,k<0)
        rail('Pillar A',line(lambda t:cross(k,t),22),(k*.006,-.007,.004))
        rail('Drip rail front',line(lambda t:post(k,t),22),(k*.009,0,.003))
        def ear(u,t):
            a=cowl(k,t)
            b=blend((.94*k,-1.16,.915),(.903*k,-.921,.953),t)
            return blend(a,b,u)
        grid('Cowl | wing',8,16,ear,paint,k<0)
        def front_wing(u,v):
            a=ear(1,u)
            x0=.994+.001*u
            x=x0+(a[0]*k-x0)*(.51*v+.49*v*v)
            return (k*x,a[1],.841+v*(a[2]-.841))
        grid('Wing | front shoulder',16,8,front_wing,paint,k<0)
        grid('Wing | front return',8,2,lambda u,t:tuple(Vector(front_wing(0,u))+
            Vector((-k*.012*t,-.002*t,0))),paint,k<0)
        grid('Wing | hinge return',8,3,lambda u,t:blend(front_wing(1,u),
            (k*.828,-.921,.841+.112*u),t),paint,k>0)
        grid('Pillar A | wrapped interior',6,20,lambda u,t:blend(
             tuple(Vector(cross(k,t))+Vector((-k*.004,.002,-.004))),
             tuple(Vector(post(k,t))+Vector((-k*.013,.009,-.012))),u),rubber,k>0)
    grid('Roof | header',64,7,lambda u,t:blend(cross(2*u-1,1),roof(2*u-1,0),t))
    grid('Roof | crown',64,24,lambda u,t:roof(2*u-1,t))
    # Backlight and roof return. A shaped sail replaces the entire strip
    # between the rake of the rear door and the fixed rear window.
    def back(x,t):
        return ((.556+.070*t)*x,1.061+.418*t,
                1.281-.263*t-(.013-.008*t)*x*x+.003*sin(pi*t))
    rear=grid('Fixed | backlight',56,18,lambda u,t:back(2*u-1,t),glass)
    thickness(rear,.003)
    def hood(x,t):
        a=blend(roof(x*.75,1),back(x,0),t)
        return (a[0],a[1],a[2]+.026*sin(pi*t))
    grid('Roof | rear crown',48,24,lambda u,t:hood(2*u-1,t))
    def deck(x,t):
        return blend(back(x,1),(.681*x,1.637,.977-.005*x*x),t)
    grid('Deck | apron',56,5,lambda u,t:deck(2*u-1,t))
    rail('Backlight header',line(lambda u:back(2*u-1,0),56),(0,.006,.009))
    rail('Backlight base',line(lambda u:back(2*u-1,1),56),(0,.006,.009))
    for k,tag in [(1,'L'),(-1,'R')]:
        def crease(t):
            return (.752+.156*t,.533+.35*t,1.287-.334*t)
        def inner(t):
            if t<=.5:return hood(k,t*2)
            if t<=.9:return back(k,(t-.5)/.4)
            return deck(k,(t-.9)*10)
        def outer(t):
            y=.533+1.104*t
            if y<.883:
                x,_,z=crease((y-.533)/.35)
                return (k*x,y,z)
            v=(y-.883)/.754
            return (k*(.908+.028*v+.013*sin(pi*v)),y,.953+.008*v)
        def sail(u,t):
            a=inner(t);b=outer(t)
            x,y,z=blend(a,b,u)
            # At the first station the full surface coincides with the roof.
            crown=roof(.75+.25*u,1)[2]-blend(roof(.75,1),roof(1,1),u)[2]
            roll=sin(pi*u)
            return (x+k*roll*(.035*min(1,t*3)),y,z+crown*max(0,1-t*3)+roll*min(t*3,1)*(.076-.06*t)+.014*max(0,(t-.83)/.17)*sin(2*pi*u)*roll+.005*t**16*roll)
        grid('Pillar C | swept sail',18,60,sail,paint,k<0)
        def turn(u,t):
            x,y,z=outer((.35+.754*u)/1.104)
            return (x+k*(.009*t+.0014*sin(pi*t)),y,z+(.9465-z)*t)
        grid('Quarter | turned edge',48,4,turn,paint,k>0)
        def quarter(u,v):
            y=.971+.666*u
            a=turn((y-.883)/.754,1)
            foot=.999-.002*u+.005*sin(pi*u)
            x=foot+(a[0]*k-foot)*(.59*v+.41*v*v)
            return (k*x,y,.841+v*(a[2]-.841))
        grid('Wing | rear shoulder',48,9,quarter,paint,k<0)
        grid('Wing | rear return',9,2,lambda u,t:tuple(Vector(quarter(1,u))+
             Vector((-k*.012*t,.002*t,0))),paint,k>0)
        grid('Wing | lock return',9,3,lambda u,t:blend(quarter(0,u),
             (k*.829,.971,.841+.1055*u),t),paint,k<0)
        grid('Wing | deck fold',18,2,lambda u,v:tuple(Vector(sail(u,1))-
            Vector((0,0,.025*v))),paint,k<0)
        rail('Backlight side',line(lambda u:back(k,u),18),(k*.007,.005,.006))
        rail('Drip rail crown',line(lambda u:roof(k,u),24),(k*.009,0,.003))
        rail('Drip rail rear',line(lambda u:outer(u*.35/1.104),20),(k*.009,0,.003))
        # The straight glass closes into a curved roof channel. Bridge the
        # arch with a pressed flange and an inboard seal fixed to the roof.
        grid('Roof | side return',24,4,lambda u,t:blend(roof(k,u),
             (k*.751,-.511+1.044*u,1.281),t),paint,k>0)
        trim('Roof | window run',[(k*.747,-.511,1.285),(k*.747,.533,1.285)],.008,rubber)
        # One continuous sill on each door. Its end sits under the bottom
        # of the C-pillar and its guide is independent of the sliding pane.
        for row in ('F','R'):
            key=row+tag;door=doors[key];pane=panes[key]
            rearDoor=row=='R'
            l,r=(.037,.877) if rearDoor else (-.915,.027)
            a,b=(.037,.537) if rearDoor else (-.512,.027)
            vs=[(.899*k,l,.947),(.899*k,r,.947),(.747*k,b,1.28),(.747*k,a,1.28)]
            ob=scene.objects['Pane_'+key]
            ob.location=(0,0,0)
            for vert,xyz in zip(ob.data.vertices,vs):vert.co=xyz
            ob.data.update()
            trim('Side | upper bead',[vs[3],vs[2]],.004,chrome,pane)
            trim('Side | rake',[vs[1],vs[2]] if rearDoor else [vs[0],vs[3]],.005,chrome,pane)
            if rearDoor:trim('Quarter | division seal',[vs[0],vs[3]],.006,rubber,pane)
            else:trim('Vent | partition',[(.899*k,-.52,.947),(.747*k,-.463,1.28)],.0057,chrome,pane)
            trim('Side | glazing channel',[(.899*k,l,.954),(.899*k,r,.954)],.011,rubber,door)
            trim('Side | continuous brightwork',[(.916*k,l,.946),(.916*k,r,.946)],.0075,chrome,door)
            grid('Side | sill cap',12,4,lambda u,t:(k*(.88+.034*t),l+(r-l)*u,.945+.009*sin(pi*t)),rubber,k>0,door)
        # Spindles rooted in the plenum and wiper blades following the new crown.
        xx=k*.456
        pos=Vector(cowl(xx,.43))
        cyl('Wiper | spindle',pos-Vector((0,0,.006)),pos+Vector((0,0,.019)),.013,chrome)
        blade=line(lambda t:tuple(Vector(cross(xx-.42+.594*t,.072+.028*t))+Vector((0,-.006,.006))),16)
        trim('Wiper | rubber',blade,.0046,rubber)
        bridge=[tuple(Vector(p)+Vector((0,-.004,.005))) for p in blade[1:-1]]
        trim('Wiper | carrier',bridge,.003,chrome)
        trim('Wiper | arm',[tuple(pos+Vector((0,0,.016))),bridge[7]],.005,rubber)

    _roof_highlights(scene)
