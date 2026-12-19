"""Period five-spoke alloys. All profiles use millimetres relative to axle."""
import math
from math import pi, sin, cos, tau
import bpy
import numpy as np


def finish(name, color, rough, metallic=0):
    m=bpy.data.materials.new("Wheel | "+name)
    m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF').inputs
    m.diffuse_color=(*color,1)
    p['Base Color'].default_value=m.diffuse_color
    p['Metallic'].default_value=metallic
    p['Roughness'].default_value=rough
    return m


def emboss(height, ink):
    """Vector-stamped tyre dimensions. V advances inward on the outer shoulder."""
    glyphs={
        'A':'06103046/1343','D':'06003041453606','G':'41301001051636454323',
        'I':'0040/2026/0646','L':'000646','N':'06004640','O':'103041453616050110',
        'R':'06003041423303/2346','T':'0040/2026','U':'000516364540',
        '0':'103041453616050110','1':'022026/0646','2':'01103041420646',
        '5':'400003334445361605','6':'30100105163645443303','/':'0640'
    }
    for center,label,sign,scale in [(512,'GRAND TOURING',-1,1.),
                                    (1536,'225/65 R15',1,.86),
                                    (1024,'RADIAL',-1,.68)]:
        for i,letter in enumerate(label):
            if letter==' ':continue
            x0=int(center+sign*scale*27*(i-(len(label)-1)/2))
            v,u=np.mgrid[437:465,x0-14:x0+14]
            dist=np.full(v.shape,15.)
            for stroke in glyphs[letter].split('/'):
                points=[(x0+sign*(int(q)-2)*3.5*scale,451-sign*(int(r)-3)*2.69*scale)
                        for q,r in zip(stroke[::2],stroke[1::2])]
                for (x1,y1),(x2,y2) in zip(points,points[1:]):
                    a,b=x2-x1,y2-y1
                    t=np.clip(((u-x1)*a+(v-y1)*b)/max(1,a*a+b*b),0,1)
                    dist=np.minimum(dist,np.hypot(u-x1-t*a,v-y1-t*b))
            mask=np.clip(2.35*scale-dist,0.,1.)
            height[v,u]+=mask*.20
            ink[v,u]+=.022*mask


def compound():
    """Pack the raised shoulder ribs, cross grooves and dust into reusable UV maps."""
    m=finish('Vulcanised sidewall',(.017,.018,.019),.59)
    w,h=2048,512
    x=np.arange(w,dtype=np.float32)[None,:]/w
    v=np.arange(h,dtype=np.float32)[:,None]/h
    d=abs(v-.5)
    rng=np.random.default_rng(1967)
    grain=rng.normal(0,.025,(h,w)).astype(np.float32)
    warp=(x*64+d*4.73+np.sin(d*105)*.088)%1
    cut=(np.minimum(warp,1-warp)<.074)*(d<.253)
    rib=(np.sin(x*tau*448+d*9)*.5+.5)*((d>.277)&(d<.314))
    bead=(np.cos(d*174)*.5+.5)*((d>.414)&(d<.475))
    grooves=sum(np.exp(-((d-center)/.004)**2) for center in [.068,.167,.25,.318,.412,.48])
    profile=grain*.85+rib*.179+bead*.178-cut*.51-grooves*.27
    ink=.106+.024*(d<.25)+grain*.64-rib*.016-cut*.051-.041*grooves+bead*.016
    emboss(profile,ink)
    dx,dy=np.gradient(-profile,axis=1),np.gradient(-profile,axis=0)
    n=np.stack([dx*5,dy*5,np.ones_like(dx)],axis=-1)
    n=.5+.5*n/np.linalg.norm(n,axis=-1,keepdims=True)
    tint=np.stack([ink*.962,ink,ink*1.046],axis=-1)
    nt=m.node_tree
    for data,kind in [(n,'Normal'),(tint,'Base Color')]:
        normal=kind=='Normal'
        im=bpy.data.images.new('Radial 67 '+kind,width=w,height=h,alpha=False,is_data=normal)
        rgba=np.ones((h,w,4),np.float32);rgba[:,:,:3]=data
        im.pixels.foreach_set(rgba.ravel())
        im.update();im.pack()
        tex=nt.nodes.new('ShaderNodeTexImage')
        tex.image=im
        tex.location=(-590,-220 if normal else 180)
        output=tex.outputs[0]
        if normal:
            nm=nt.nodes.new('ShaderNodeNormalMap')
            nm.location=(-302,-195)
            nt.links.new(output,nm.inputs['Color'])
            nm.inputs['Strength'].default_value=.83
            output=nm.outputs[0]
        nt.links.new(output,nt.nodes.get('Principled BSDF').inputs[kind])
    return m


def build():
    s=bpy.context.scene
    old={'Tire','Sidewall','Wheel bright lip','Pinstripe','Deep steel rim','Hub','Hub ring','Slot','Stud'}
    centers=[o.location.copy() for o in s.objects if o.name.split('.')[0]=='Tire']
    assert len(centers)==4
    for o in list(s.objects):
        if o.name.split('.')[0] in old:bpy.data.objects.remove(o,do_unlink=True)
    tread=compound()
    rubber=finish('Tread shoulder',(.015,.016,.018),.607)
    black=finish('Wheel well oxide',(.021,.021,.020),.45,.68)
    machined=finish('Machined alloy',(.531,.567,.604),.186,.92)
    forged=finish('Cast channels',(.17,.185,.194),.34,.83)
    white=finish('Faded ivory',(.417,.397,.335),.544)
    vertices=[];faces=[];mats=[];uv=[];smooth=[]
    def face(indices,material,sm=True):
        faces.append(indices);mats.append(material);smooth.append(sm)
    def vertex(x,y,z,u=0,v=0):
        i=len(vertices)
        vertices.append((x*.001,y*.001,z*.001))
        uv.append((u,v))
        return i
    def turn(profile,m,n=56,y=0,z=0,phase=0,sm=True):
        # Follow the section from the inner wall, over the crown and toward the hub.
        track=[0]
        for a,b in zip(profile,profile[1:]):track.append(track[-1]+math.dist(a,b))
        for i,(ax,r) in enumerate(profile):
            for j in range(n+1):
                t=tau*j/n+phase
                a=vertex(ax,y+r*cos(t),z+r*sin(t),j/n,track[i]/track[-1])
                if i and j:face((a-n-2,a-n-1,a,a-1),m,sm)
    # Axial grooves and a thin, raised stripe on the side wall.
    half=[(0,335),(19,335),(22,334),(24,329),(28,329),(31,334),
          (58,334),(60,329),(65,329),(68,333),(80,333),(93,328),
          (102,315),(111,298),(116,273),(116,254),(113,230),(106,207),(99,192)]
    turn([(-a,r) for a,r in half[:0:-1]]+half,tread,72)
    turn([(115,270),(117,269),(117,266),(115,265)],white,72)
    turn([(113,290),(115,289),(115,287),(113,286)],rubber,72)
    turn([(113,234),(115,233),(115,231),(113,230)],rubber,72)
    # Individual sloping tread blocks wrap over the shoulders.
    for k in [-1,1]:
        for j in range(64):
            base=tau*(j+.12*k)/64
            pairs=[]
            for x,r,offset in [(68,331,0),(72,334,.002),(88,332,.008),(102,321,.017),(110,306,.026),(108,304,.026)]:
                a=base+offset
                pairs.append([vertex(k*x,r*cos(t),r*sin(t)) for t in (a,a+.081)])
            for prev,nxt in zip(pairs,pairs[1:]):
                f=prev+nxt[::-1];face(f if k>0 else f[::-1],rubber)
            for i in [0,1]:
                f=[pair[i] for pair in pairs];face(f if (k>0)==(i==1) else f[::-1],rubber,False)
    # Deep barrel and rolled rim, with a separately machined annular recess.
    turn([(-83,194),(96,196),(107,203),(113,206),(119,205),(122,202),(122,198),
          (119,195),(113,195),(110,192),(111,187),(106,184),(70,177),(57,171)],machined,72)
    turn([(119,199),(122.5,199),(122.5,198),(119,198)],forged,72)
    turn([(70,177),(26,167),(-71,165),(-79,161),(-79,1)],black)
    turn([(-22,123),(1,139),(23,138),(29,133),(29,5)],forged)
    turn([(29,139),(31,139),(31,133),(32,131),(32,125),(28,122)],black)
    # Cast alloy flares: five independent webbed spokes with domed faces.
    for i in range(5):
        angle=pi*.5+tau*i/5
        def radial(x,r,lat):return vertex(x,r*cos(angle)-lat*sin(angle),r*sin(angle)+lat*cos(angle))
        previous=None
        for r,x,width in [(47,92,33),(65,95,36),(85,99,33),(114,98,27),(146,93,24),
                          (163,87,25),(174,83,29),(182,80,35)]:
            perimeter=[(-.7,-37),(-.94,-25),(-1,-14),(-.947,-8),(-.812,-5),(-.64,-2),
                       (0,0),(.64,-2),(.812,-5),(.947,-8),(1,-14),(.94,-25),(.7,-37)]
            row=[radial(x+dx,r,width*w) for w,dx in perimeter]
            if previous:
                for j in range(len(row)):
                    t=(j+1)%len(row)
                    face([previous[j],row[j],row[t],previous[t]],machined if 3<=j<9 else forged)
            previous=row
        angle+=pi/5
        y,z=60.3*cos(angle),60.3*sin(angle)
        turn([(83,15),(95,15),(97,13),(97,1)],black,16,y,z)
        turn([(95,12),(98,12),(99,10)],machined,16,y,z)
        turn([(98,10.4),(112,10.4),(114,9),(114,1)],machined,6,y,z,angle,False)
    turn([(30,71),(62,82),(81,83),(88,81),(91,77),(92,69),(92,1)],forged,52)
    turn([(91,45),(95,46),(100,44),(103,40),(120,36),(124,34),(125,30),(123,27),(122,.01)],machined,40)
    turn([(122,27),(124,26),(125,20),(125,.01)],black,40)
    turn([(125,19),(126,19),(126,17),(125,16)],machined,36)
    # Rubber valve body with a fluted alloy cap below the outboard lip.
    y,z=172*cos(-.389),172*sin(-.389)
    turn([(62,7),(81,7),(86,4),(106,4)],rubber,12,y,z)
    turn([(103,4.7),(113,4.7),(114,4),(114,.1)],machined,10,y,z,0,False)
    me=bpy.data.meshes.new('Wheel | 15 inch deep dish')
    me.from_pydata(vertices,[],faces);me.update()
    layers=list(dict.fromkeys(mats))
    for m in layers:me.materials.append(m)
    for f in me.polygons:
        f.material_index=layers.index(mats[f.index])
        f.use_smooth=smooth[f.index]
    uvdata=me.uv_layers.new().data
    for i,loop in enumerate(me.loops):uvdata[i].uv=uv[loop.vertex_index]
    for p in centers:
        k=1 if p.x>0 else -1
        tag=('F' if p.y<0 else 'R')+('L' if k>0 else 'R')
        ob=bpy.data.objects.new('Wheel | '+tag,me)
        s.collection.objects.link(ob)
        ob.location=(k*.879,p.y,p.z)
        ob.rotation_euler.z=0 if k>0 else pi
        ob.rotation_euler.x=(.079 if p.y>0 else -.195)*k
    bpy.context.view_layer.update()
