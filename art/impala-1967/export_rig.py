"""Export the cinematic Impala with local pivots, material batches and packed maps.

Run Blender in a disposable process from the project root:
blender -b art/impala-1967/Cinematic.blend --python-exit-code 1 -P art/impala-1967/export_rig.py -- assets_data/investigation/expedition/impala-1967/Cinematic.glb

The separate render-only wet surface, temporary set and lighting stay in Blender.
"""
from collections import defaultdict
from pathlib import Path
import json
import struct
import sys
import tempfile

import math
import bpy
from mathutils import Matrix
import numpy as np


def link(socket):
    return socket.links[0].from_node if socket.is_linked else None


def padded(data, fill=b"\0"):
    return data + fill * (-len(data) % 4)


def smaller_ring(mesh):
    # Standard Blender torus generated with 56 major and 10 minor steps.
    # Keep full resolution on the wheel rim and steering silhouette.
    if len(mesh.vertices) != 560 or len(mesh.polygons) != 560:
        return
    if mesh.polygons[0].vertices[:] != (0, 10, 11, 1):
        return
    major = (mesh.vertices[0].co.x + mesh.vertices[5].co.x) / 2
    minor = mesh.vertices[0].co.x - major
    if major <= minor or minor <= 0:
        return
    nu = 56 if major > .15 else 28
    nv = 8 if minor > .012 else 5
    u, v = np.meshgrid(np.linspace(0., 1., nu+1), np.linspace(0., 1., nv+1))
    u, v = u.ravel(), v.ravel()
    t, p = 2*np.pi*u, 2*np.pi*v
    n = np.column_stack((np.cos(t)*np.cos(p), np.sin(t)*np.cos(p), np.sin(p)))
    xyz = n * minor + major * np.column_stack((np.cos(t), np.sin(t), np.zeros_like(t)))
    uv = np.column_stack((u, 1-v))
    # Use the actual UV mapping when the source ring was tiled across its width.
    if mesh.uv_layers.active:
        orig = np.empty(len(mesh.loops)*2, np.float32)
        mesh.uv_layers.active.data.foreach_get("uv", orig)
        orig = orig.reshape(-1,2)
        uv = orig.min(axis=0) + uv * (orig.max(axis=0) - orig.min(axis=0))
    i = np.arange(len(t)).reshape(nv+1,nu+1)[:-1,:-1].ravel()
    tri = np.column_stack((i, i+1, i+nu+2, i, i+nu+2, i+nu+1)).reshape(-1,3)
    return xyz, n, uv, tri, np.zeros(len(tri),np.int32)


def field(seq, name, count, dtype=np.float32):
    data = np.empty(len(seq)*count, dtype=dtype)
    seq.foreach_get(name, data)
    return data.reshape(-1, count)


def full_mesh(mesh):
    indices = field(mesh.loops, "vertex_index", 1, np.int32).ravel()
    xyz = field(mesh.vertices, "co", 3)[indices]
    normals = field(mesh.corner_normals, "vector", 3)
    uv = (field(mesh.uv_layers.active.data, "uv", 2)
          if mesh.uv_layers.active else np.zeros((len(indices), 2)))
    tri = field(mesh.loop_triangles, "loops", 3, np.int32)
    mat = field(mesh.loop_triangles, "material_index", 1, np.int32).ravel()
    return xyz, normals, uv, tri, mat


# The GLB coordinate system is +Y up, +Z forwards and +X on the driver's side.
# mesh coordinates are in controller-local space. The static steering-column
# bearing orientation is preserved as its controller's bind quaternion.
Y_UP = Matrix.Rotation(-math.pi/2, 4, 'X')
TAGS = ('FL','FR','RL','RR')
PIVOTS = {
    'Suspension': ('slideY',-.011),
    'Brake':('rotateX',-11), 'Throttle':('rotateX',-9),
    'Knuckle_L':('rotateY',16), 'Knuckle_R':('rotateY',16),
    'Pendant':('rotateZ',9),
    **{'Door_'+tag:('rotateY',-57.75 if tag=='FL' else 57.75 if tag=='FR'
                     else -42 if tag=='RL' else 42) for tag in TAGS},
    **{'Glass_'+tag:('slideY',-.383) for tag in TAGS},
    'Hood':('rotateX',-42), 'Trunk':('rotateX',64), 'FalseFloor':('rotateX',43),
    'Steering':('rotateY',93), 'Shifter':('rotateY',-38.58), 'Key':('rotateZ',68.75),
    'RangeIndex':('slideX',-.088),
    'Cassette':('slideZ',-.05),'RadioButton':('slideZ',.005),
    'Tach':('rotateZ',63.26),'Dome':('emit',1),
    'Volume':('rotateZ',286),'Tuning':('rotateZ',284),'Dial':('slideX',-.099),
    **{'Tape'+str(i):('insertTape',1) for i in range(1,4)}
}

def controller(o):
    while o:
        if o.name in PIVOTS:
            return o.name
        o=o.parent
    return None

def hierarchy(asset):
    optics={}
    for o in bpy.context.scene.objects:
        if 'reflector' in o:
            x,y,z,nx,ny,nz=o['silver_surface']
            optics[o['reflector']]=[x,z,-y,nx,nz,-ny]
    assert set(optics)=={'Driver','Passenger','Interior'}
    asset.g['nodes'][0]['extras']={'reflectors':optics}
    indexes={None:0}
    rest={None:Matrix.Identity(4)}
    for name,(operation,amount) in PIVOTS.items():
        pivot=bpy.context.scene.objects[name]
        parent=controller(pivot.parent)
        rest[name]=pivot.matrix_world.copy()
        local=Y_UP @ rest[parent].inverted() @ rest[name] @ Y_UP.inverted()
        t,q,scale=local.decompose()
        if any(abs(1-x)>1e-4 for x in scale):
            raise ValueError('Scale on control '+name)
        opts=dict(operation=operation, travel=amount, units='degrees' if operation.startswith('rotate') else
                  ('metres' if operation.startswith('slide') else 'factor'))
        idx=asset.append('nodes',dict(name=name,translation=list(t),rotation=[q.x,q.y,q.z,q.w],
                                      extras={'impala':opts}))
        asset.g['nodes'][indexes[parent]].setdefault('children',[]).append(idx)
        indexes[name]=idx
    return indexes,rest


def geometry(rest):
    parts = defaultdict(list)
    objs = [o for o in bpy.context.scene.objects
            if o.type in {"MESH","FONT","CURVE"} and not o.hide_render
            and not o.name.startswith(("Studio ground","Set |","Rain |"))]
    for o in objs:
        for mod in o.modifiers:
            if mod.type == "BEVEL":
                # Tiny grille rails and seats are much cheaper at game distance.
                mod.segments = min(mod.segments, 2 if mod.width >= .022 else 1)
        if o.type == "MESH" and o.name.startswith("Glass ridges") and len(o.data.vertices)==24:
            mod = o.modifiers.new("Thin ridge", "DECIMATE")
            mod.ratio = .39
    dg = bpy.context.evaluated_depsgraph_get()
    zup = np.array([[1.,0,0],[0,0,1],[0,-1,0]])
    for o in objs:
        src = o.evaluated_get(dg)
        mesh = src.to_mesh()
        try:
            if not mesh or not mesh.polygons:
                continue
            xyz, n, uv, tri, mat = smaller_ring(mesh) or full_mesh(mesh)
            owner=controller(o.parent)
            world=np.array(rest[owner].inverted() @ src.matrix_world)
            linear = zup @ world[:3,:3]
            xyz = xyz @ linear.T + zup @ world[:3,3]
            n = n @ np.linalg.inv(linear)
            lengths = np.linalg.norm(n, axis=1)
            n /= np.maximum(lengths, 1e-12)[:,None]
            n[lengths<1e-12] = (0.,1.,0.)
            uv[:,1] = 1.-uv[:,1]
            if np.linalg.det(linear) < 0:
                tri = tri[:,::-1]
            pts = np.column_stack((xyz,n,uv)).astype("<f4")
            if not np.isfinite(pts).all():
                raise ValueError(f"Invalid geometry on {o.name}")
            for idx in np.unique(mat):
                material = mesh.materials[int(idx)] if idx<len(mesh.materials) else None
                if material is None or material.name == "Floor":
                    continue
                parts[owner,material].append(pts[tri[mat==idx]])
        finally:
            src.to_mesh_clear()
    return parts


class Asset:
    def __init__(self, dest):
        self.dest = dest
        self.blob = bytearray()
        self.cache = {}
        self.materials = {}
        self.g = {
            "asset":{"version":"2.0","generator":"1967 Impala cinematic rig"},
            "scene":0,"scenes":[{"nodes":[0]}],
            "nodes":[{"name":"Impala1967"}],
            "meshes":[],
            "materials":[],"accessors":[],"bufferViews":[],"images":[],"textures":[]
        }

    def append(self, name, value):
        i = len(self.g[name])
        self.g[name].append(value)
        return i

    def view(self, data, target=None):
        v = dict(buffer=0,byteOffset=len(self.blob),byteLength=len(data))
        if target:
            v["target"]=target
        self.blob.extend(padded(data))
        return self.append("bufferViews",v)

    def accessor(self, arr, kind, position=False):
        scalar = kind == "SCALAR"
        dtype = 5123 if arr.dtype.itemsize==2 else (5125 if scalar else 5126)
        acc = dict(bufferView=self.view(arr.tobytes(), 34963 if scalar else 34962),
                   count=len(arr), type=kind, componentType=dtype)
        if position:
            acc.update(min=arr.min(axis=0).tolist(), max=arr.max(axis=0).tolist())
        return self.append("accessors",acc)

    def texture(self, image, kind, scale=1., offset=0.):
        key = (image.name,kind,scale,offset)
        if key in self.cache:
            return dict(index=self.cache[key])
        limit = 512 if kind == "rough" else 1024
        if image.name.startswith("LacquerWear_4K"):limit=4096
        if image.name.startswith(("LoopPile_4K","Radial 67")):limit=2048
        src = image.copy()
        try:
            if max(src.size) < 1:
                raise RuntimeError(f"Missing image {image.name}")
            if max(src.size)>limit:
                ratio = limit/max(src.size)
                src.scale(*(max(1,round(ratio*e)) for e in src.size))
            if kind=="rough" or (kind=="base" and (scale!=1. or offset!=0.)):
                pixels = np.empty(src.size[0]*src.size[1]*4,np.float32)
                src.pixels.foreach_get(pixels)
                a = pixels.reshape(-1,4)
                if kind=="rough":
                    # glTF uses G for roughness, B for the metallic multiplier.
                    a[:,1] = np.clip(a[:,0]*scale+offset,0,1)
                    a[:,0],a[:,2],a[:,3] = 1.,1.,1.
                    # A source greyscale JPEG retains its single-channel encoder
                    # even after modifying its RGBA pixels. Allocate true RGB.
                    rgb_map=bpy.data.images.new("Packed roughness",*src.size,alpha=False,is_data=True)
                    bpy.data.images.remove(src)
                    src=rgb_map
                else:
                    # Blender stores bytes in the image's own color space.
                    # MixRGB multiplies in linear space before sRGB encoding.
                    rgb=a[:,:3]
                    linear=np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
                    mixed=np.clip(linear*scale+offset,0.,1.)
                    rgb[:]=np.where(mixed<=.0031308,mixed*12.92,1.055*mixed**(1/2.4)-.055)
                src.pixels.foreach_set(pixels)
                src.update()
            with tempfile.TemporaryDirectory(dir=self.dest.parent) as d:
                file = Path(d)/"map.jpg"
                src.file_format="JPEG"
                src.save(filepath=str(file),quality=91 if kind=="normal" else 88)
                content=file.read_bytes()
        finally:
            bpy.data.images.remove(src)
        if not content.startswith(b"\xff\xd8"):
            raise RuntimeError("Failed to encode JPEG")
        src_idx=self.append("images",dict(name=image.name,bufferView=self.view(content),mimeType="image/jpeg"))
        texture=self.append("textures",dict(source=src_idx))
        self.cache[key]=texture
        return dict(index=texture)

    def material(self, mat):
        if mat.name in self.materials:
            return self.materials[mat.name]
        bs = next(n for n in mat.node_tree.nodes if n.type=="BSDF_PRINCIPLED")
        p = bs.inputs
        color = link(p["Base Color"])
        if color and color.label=='Damp road dust':
            color=link(color.inputs[1])
        factor = p["Base Color"].default_value[:3] if color is None else (1.,1.,1.)
        base_scale,base_bias=1.,0.
        if color and color.type == "MIX_RGB" and color.blend_type=="MULTIPLY":
            fac=color.inputs[0].default_value
            first,second=color.inputs[1:3]
            if link(first) and not link(second):
                factor=[1.-fac+fac*c for c in second.default_value[:3]]
                color=link(first)
            elif not link(first) and link(second):
                factor=first.default_value[:3]
                color=link(second)
                base_scale,base_bias=fac,1.-fac
        metal = p["Metallic"].default_value
        rough = p["Roughness"].default_value
        if mat.name=='01_Obsidian':rough=.172
        if mat.name=='02_Brightwork':rough=.133
        alpha = p["Alpha"].default_value
        pbr = dict(baseColorFactor=[*factor,alpha],metallicFactor=metal,roughnessFactor=rough)
        desc = dict(name=mat.name,pbrMetallicRoughness=pbr,doubleSided=not mat.use_backface_culling)
        if mat.name=='01_Obsidian':
            wear=self.texture(bpy.data.images['LacquerWear_4K.jpg'],'rough')
            pbr.update(metallicRoughnessTexture=wear,roughnessFactor=1.)
            desc['extensions']={'KHR_materials_clearcoat':dict(clearcoatFactor=.89,clearcoatRoughnessFactor=.64,clearcoatRoughnessTexture=wear)}
            self.g['extensionsUsed']=['KHR_materials_clearcoat']
        if mat.name.startswith(('Instrument |','Radio | silk','Radio | dial bed','Interior | opal','Lens','Bulb |')):
            desc['emissiveFactor']=[0.,0.,0.]
        if alpha<.999:
            desc["alphaMode"]="BLEND"
        if color and color.type=="TEX_IMAGE":
            pbr["baseColorTexture"]=self.texture(color.image,"base",base_scale,base_bias)
        elif color:
            raise ValueError("Unsupported color network on "+mat.name+": "+color.type)
        normal = link(p["Normal"])
        if normal and normal.type=="NORMAL_MAP":
            tex = link(normal.inputs["Color"])
            if tex and tex.type=="TEX_IMAGE":
                desc["normalTexture"]=dict(**self.texture(tex.image,"normal"),scale=normal.inputs["Strength"].default_value)
        rm = link(p["Roughness"])
        scale,offset = 1.,0.
        if rm and rm.type=="MATH" and rm.operation=="MULTIPLY_ADD":
            scale,offset = rm.inputs[1].default_value,rm.inputs[2].default_value
            if link(rm.inputs[2]):offset=.203
            rm = link(rm.inputs[0])
        if rm and rm.type=="TEX_IMAGE":
            pbr["metallicRoughnessTexture"]=self.texture(rm.image,"rough",scale,offset)
            pbr["roughnessFactor"]=1.
        self.materials[mat.name]=self.append("materials",desc)
        return self.materials[mat.name]

    def add(self, mesh_index, mat, chunks):
        triangles = np.concatenate(chunks)
        # Remove degenerates from font outlines and keep UV and normal seams.
        a,b,c = triangles[:,:,:3].transpose(1,0,2)
        mask = np.linalg.norm(np.cross(b-a,c-a),axis=1)>1e-12
        if not np.any(mask):
            return 0
        vertices,indices = np.unique(triangles[mask].reshape(-1,8),axis=0,return_inverse=True)
        indices=indices.ravel().astype("<u2" if len(vertices)<65535 else "<u4")
        attrs=dict(POSITION=self.accessor(vertices[:,:3],"VEC3",True),
                   NORMAL=self.accessor(vertices[:,3:6],"VEC3"),
                   TEXCOORD_0=self.accessor(vertices[:,6:8],"VEC2"))
        primitive=dict(attributes=attrs,indices=self.accessor(indices,"SCALAR"),material=self.material(mat))
        self.g["meshes"][mesh_index]["primitives"].append(primitive)
        return len(indices)//3

    def save(self):
        self.g["buffers"]=[dict(byteLength=len(self.blob))]
        if not self.g["images"]:
            del self.g["images"],self.g["textures"]
        data=padded(json.dumps(self.g, allow_nan=False, separators=(",",":")).encode(),b" ")
        with self.dest.open("wb") as f:
            f.write(struct.pack("<4sIII4s",b"glTF",2,28+len(data)+len(self.blob),len(data),b"JSON"))
            f.write(data)
            f.write(struct.pack("<I4s",len(self.blob),b"BIN\0"))
            f.write(self.blob)


def main():
    dest=Path(sys.argv[sys.argv.index("--")+1]).resolve()
    if dest.suffix.lower()!=".glb":
        raise ValueError("Expected output.glb")
    dest.parent.mkdir(exist_ok=True,parents=True)
    model=Asset(dest)
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    indexes,rest=hierarchy(model)
    groups=geometry(rest)
    tris=0
    for owner,idx in indexes.items():
        mats=sorted((m for parent,m in groups if parent==owner),key=lambda m:m.name)
        if not mats:
            raise ValueError('Missing geometry for '+str(owner))
        mi=model.append('meshes',dict(name=(owner or 'Body')+'_surface',primitives=[]))
        model.g['nodes'][idx]['mesh']=mi
        for mat in mats:
            tris+=model.add(mi,mat,groups[owner,mat])
        if not model.g['meshes'][mi]['primitives']:
            raise ValueError('Empty surface on '+str(owner))
    model.save()
    print(f"{dest.name}: {tris:,} triangles, {len(groups)} batches, {len(model.cache)} maps, {dest.stat().st_size:,} bytes")


if __name__=="__main__":
    main()

