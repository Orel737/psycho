"""Receiver shaft pivots and a removable three-tape carrier for the Impala.

Call build() after cinematic_cabin.build(). Coordinates in metres. Viewed
from the seat the two controls turn clockwise about negative Blender Y.
The tuner carriage runs from X +.045 (88 MHz) to -.054 (108 MHz).
"""
from math import cos, sin, pi, radians
import bpy
from mathutils import Vector, Matrix
from cinematic_cabin import box, pivot, attach, rod, legend, solid, turn, shape


ANGLE = radians(-24)
ORIGIN = Vector((0, -.410, .502))
ROT = Matrix.Rotation(ANGLE, 4, 'X')


def receiver():
    obs = list(bpy.context.scene.objects)
    controls = {}
    shafts = ('Receiver | knob edge', 'Receiver | knob face',
              'Receiver | knob cap', 'Receiver | knurl', 'Receiver | knob index')
    for name, x in (('Volume', .082), ('Tuning', -.082)):
        shaft = controls[name] = pivot(name, (x, -.516, .741))
        for ob in obs:
            if ob.name.split('.')[0] in shafts and x * ob.location.x > 0:
                attach(ob, shaft)
        # The fixed chrome collar and its scale must not turn with the grip.
        assert len(shaft.children) == 48
    index = controls['Dial'] = pivot('Dial', (-.018, -.5143, .766))
    for ob in obs:
        if ob.name.startswith('Receiver | carriage'):
            attach(ob, index)
    assert len(index.children) == 2
    return controls


def build():
    s = bpy.context.scene
    result = receiver()
    mats = bpy.data.materials
    dark = mats['Radio | dark dial']
    bakelite = mats['Interior | satin black bakelite']
    metal = mats['Polished nickel']
    felt = mats['Interior | tape felt']
    bright = mats['Interior | engraved ivory ink']
    bronze = mats['Interior | oxidised bronze']
    oxide = solid('Tape | ferric oxide', (.059, .023, .013), .36)
    grey = mats['Radio | graphite enamel']
    orange = solid('Tape | faded persimmon', (.83, .149, .043), .43)
    blue = solid('Tape | faded lagoon', (.036, .336, .519), .44)
    ivory = solid('Tape | warm acetate', (.687, .574, .385), .48)
    accent = (orange, blue, ivory)
    # Raised just clear of the tunnel. Two pressed cheeks end below the
    # tray lip and sit clear of both the bench cushion and the pedals.
    for k in (-1, 1):
        x = k * .095
        box('Carrier | foot', (x, -.412, .417), (.039, .082, .004), dark, .001)
        top = ORIGIN + ROT @ Vector((x, 0, -.014))
        rod('Carrier | pedestal', (x, -.412, .419), top, .011, grey, 16)
        for sign in (-1, 1):
            y = -.412 + sign * .029
            rod('Carrier | bolt', (x, y, .419), (x, y, .421), .003, metal, 8)

    # Use local tape coordinates for the folded carrier, then orient its
    # fixed parts once. The cassette tilt is baked under neutral controls.
    tray = []
    def fixed(label, at, dims, mat, bevel=.0007):
        ob = box('Carrier | ' + label, at, dims, mat, bevel)
        tray.append(ob)
        return ob
    fixed('flocked base', (0,0,-.010), (.337,.078,.008), bakelite, .003)
    fixed('backstop', (0,-.037,.001), (.337,.005,.025), grey, .002)
    fixed('return lip', (0,.036,-.002), (.338,.004,.019), dark, .001)
    fixed('satin edge', (0,.038,-.001), (.334,.001,.0021), metal, .0004)
    for x in (-.165, -.0545, .0545, .165):
        fixed('divider', (x,0,-.001), (.004,.073,.021), grey, .0014)
        fixed('top edge', (x,0,.0094), (.002,.070,.0009), metal, .00037)
    for x in (.109, 0, -.109):
        fixed('pad', (x,0,-.006), (.101,.066,.0008), felt, .0003)
        fixed('thumb indent', (x,.037,.002), (.034,.003,.011), bakelite, .001)

    for ob in tray:
        ob.location = ORIGIN + ROT @ ob.location
        ob.rotation_euler.x = ANGLE

    for i, (cx,title) in enumerate(zip((.109, 0, -.109), ('NIGHT DRIVE', 'DEAD AIR', 'SIDE B'))):
        name='Tape'+str(i+1)
        center = ORIGIN + ROT @ Vector((cx, 0, 0))
        tape = result[name] = pivot(name, center)
        tape['Recording']=title
        carrier=pivot(name+' | rest slope',(0,0,0))
        carrier.parent=tape
        carrier.rotation_euler.x=ANGLE
        def child(ob):
            # Geometry is authored in tape-local coordinates, origin at centre.
            ob.parent=carrier
            return ob
        def block(label, p, dims, mat, bevel=.00024):
            return child(box(name+' | '+label, p, dims, mat, bevel))
        def disk(label, x, y, z, r, mat, edges=22):
            return child(rod(name+' | '+label,(x,y,z-.00021),(x,y,z),r,mat,edges))
        def print_line(text, p, size, mat):
            return child(legend(text,p,size,mat,(0,0,pi)))
        body=(dark,grey,ivory)[i]
        paper=(ivory,bright,bakelite)[i]
        ink=dark if i!=2 else ivory
        color=accent[i]
        block('body',(0,0,-.0001),(.100,.063,.0112),body,.0018)
        block('mould seam',(0,0,0),(.1004,.0634,.0006),felt)
        block('paper',(0,.0037,.00559),(.093,.043,.00038),paper,.00016)
        block('stripe',(0,.0147,.00588),(.092,.0016,.00018),color)
        block('index',(0,-.0148,.00588),(.091,.0036,.00018),color if i!=2 else bronze)
        block('window',(0,.002,.0060),(.068,.0185,.0006),bakelite,.00029)
        block('counter',(0,.002,.00635),(.024,.0105,.00032),oxide,.0001)
        for j in range(-4,5):
            block('ticks',(j*.0026,-.0018,.00656),(.00026,.002 if j%2==0 else .001,.00015),ivory)
        for k in (-1,1):
            # The spools are at standard compact cassette spacing.
            x = k*.02125
            disk('hollow',x,.002,.00664,.0081,oxide)
            disk('reel',x,.002,.00685,.00645,bright,20)
            disk('drive',x,.002,.00706,.00468,dark,18)
            for j in range(6):
                a=j*pi/3+.24*i
                tooth=block('spline',(x+.00416*cos(a),.002+.00416*sin(a),.00711),
                            (.00145,.00124,.0003),bright,0)
                tooth.rotation_euler.z=a
            for y in (-.0275,.0275):
                disk('screw',k*.046,y,.0058,.00124,metal,10)
                sl=block('screw slot',(k*.046,y,.00585),(.00175,.00031,.0001),felt,0)
                sl.rotation_euler.z=.46+k*.24
            for j in range(5):
                block('relief',(k*(.0357+j*.0016),.0018,.00593),
                      (.00059,.010,.00024),color if j%2 else ink,0)
        # Trapezoidal pressure pad band at the recording head.
        corners=[(-.034,-.0315),(.034,-.0315),(.031,-.020),(-.031,-.020)]
        pts=[(x,y,z) for z in (.00525,.0069) for x,y in corners]
        child(shape(name+' | head guide',pts,[(3,2,1,0),(4,5,6,7),(0,1,5,4),
             (1,2,6,5),(2,3,7,6),(3,0,4,7)],body,.00035))
        for x in (-.026,-.011,.011,.026):
            disk('capstan',x,-.025,.0071,.00223 if abs(x)>.02 else .00139,felt,12)
        print_line(title,(.0065,.0202,.0060),.0062,ink)
        print_line(('60','90','46')[i],(-.037,.0202,.0060),.0062,ink)
        block('spine label',(0,.03155,.00032),(.079,.00035,.0076),paper)
        block('end stripe',(.036,.03176,.00036),(.004,.00025,.0074),color)
    bpy.context.view_layer.update()
    return result
