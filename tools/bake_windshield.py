"""Blender 5.4 / Quick Water Drops 3.1, via blender -b --factory-startup -P tools/bake_windshield.py

Bake a repeating 32 cm tile. PNG is RGB data: normal XY (+V up) around 128,
local cap height in blue. The shader reconstructs Z. No glass, alpha or colour transform.
"""
from pathlib import Path
import struct
import zlib

import addon_utils
import bpy
import numpy as np

SIZE = 512
TILE = 0.32
AA = 6
OUT = (Path(__file__).resolve().parents[1] / "assets_data/investigation/expedition"
       / "impala-1967/terrain/glass-beads.png")


def scatter():
    if not bpy.app.background:
        raise RuntimeError("Run in a separate background Blender process")
    addon = addon_utils.enable("Quick_Waterdrop_V3_(5_2)", default_set=False, persistent=False)
    if not addon:
        raise RuntimeError("Install Quick Water Drops 3.1 in Blender's scripts/addons first")
    bpy.ops.mesh.primitive_plane_add(size=TILE, location=(0, 0, 0))
    obj = bpy.context.object
    bpy.ops.object.add_water_drops()
    mod = obj.modifiers["Water Drops"]
    tree = mod.node_group
    # Tap the add-on's evaluated high-detail point geometry before voxelization.
    # At 0.625 mm per texel the volume-to-mesh step would erase small beads.
    def node(kind):
        return next(n for n in tree.nodes if n.bl_idname == kind)

    convert = tree.nodes.new("GeometryNodePointsToVertices")
    source = node("GeometryNodePointsToVolume").inputs["Points"].links[0].from_socket
    tree.links.new(source, convert.inputs["Points"])
    tree.links.new(convert.outputs["Mesh"], node("NodeGroupOutput").inputs["Geometry"])
    # In this add-on the seed varies the radii only. Seed the placement per size class too.
    for n in tree.nodes:
        if n.bl_idname == "GeometryNodeDistributePointsOnFaces" and not n.inputs["Seed"].is_linked:
            tree.links.new(node("NodeGroupInput").outputs["Seed"], n.inputs["Seed"])
    names = {s.name: s.identifier for s in tree.interface.items_tree
             if s.item_type == "SOCKET" and s.in_out == "INPUT"}

    def set_input(name, value):
        addon.gn_set_input(mod, names[name], value)

    for option in ["Animate Drops", "Enable Falling Drips", "Use Condensation", "Use Camera LOD"]:
        set_input(option, False)
    set_input("Trail Chance", 0.0)
    drops = []
    for seed, density, radius_mm, variation in [
            (19, 74, 3.55, 0.14), (737, 1310, 1.9, 0.57), (157, 3300, 0.525, 0.45)]:
        set_input("Seed", seed)
        set_input("Density", float(density))
        set_input("Base Radius", radius_mm * 0.001)
        set_input("Scale Randomness", variation)
        obj.update_tag()
        bpy.context.view_layer.update()
        mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        radii = mesh.attributes["drop_radius"].data
        start = len(drops)
        for v in mesh.vertices:
            x, y, _ = v.co
            r = radii[v.index].value
            # Maintain clearance across *opposite* edges as well as within the tile.
            if any(min(abs(x-u), TILE-abs(x-u))**2 + min(abs(y-w), TILE-abs(y-w))**2
                   < (r+s+0.00045)**2 for u, w, s in drops):
                continue
            drops.append((x, y, r))
        print("GN size class", radius_mm, "accepted", len(drops)-start, "of", len(mesh.vertices))
    return drops


def raster(drops):
    # Supersample spherical caps with a shallow contact angle and subtle gravity stretch.
    pixels = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    jitter = (np.arange(AA) + 0.5) / AA
    for x, y, r in drops:
        cx, cy = (x/TILE+0.5)*SIZE, (y/TILE+0.5)*SIZE
        radius = r * SIZE / TILE
        stretch = 1 + 0.15 * (r / 0.004)**2
        size = int(np.ceil(radius*stretch)) + 1
        offsets = np.arange(-size, size+1)
        ix, iy = int(cx)+offsets, int(cy)+offsets
        u = (ix[None, :, None, None] + jitter[None, None, None, :] - cx) / radius
        v = (iy[:, None, None, None] + jitter[None, None, :, None] - cy) / (radius*stretch)
        d2 = u*u + v*v
        cap = np.sqrt(np.maximum(0.0, 1.0 - 0.86*d2))
        height = np.maximum(0, (cap - np.sqrt(0.14)) / (1 - np.sqrt(0.14)))
        scale = (d2 < 1) * np.sqrt(0.86) / np.sqrt(1 - 0.86*v*v*(1 - stretch**-2))
        sample = np.stack((u*scale, v*scale/stretch, height), axis=-1).mean(axis=(2, 3))
        pixels[np.ix_(iy % SIZE, ix % SIZE)] += sample
    pixels[:, :, :2] = pixels[:, :, :2]*127 + 128
    pixels[:, :, 2] *= 255
    return np.clip(np.rint(pixels[::-1]), 0, 255).astype(np.uint8)


def write_data_png(pixels):
    # Raw RGB8 so Blender display/view settings never affect the encoded normals.
    def chunk(tag, data):
        return struct.pack(">I", len(data))+tag+data+struct.pack(">I", zlib.crc32(tag+data))
    scanlines = b"".join(b"\x00"+row.tobytes() for row in pixels)
    header = struct.pack(">IIBBBBB", SIZE, SIZE, 8, 2, 0, 0, 0)
    blob = b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR", header)+chunk(b"IDAT", zlib.compress(scanlines, 9))+chunk(b"IEND", b"")
    OUT.write_bytes(blob)
    print("Saved", OUT, len(blob), "bytes")


if __name__ == "__main__":
    drops = scatter()
    normal = sum(0.0008 <= r <= 0.003 for _, _, r in drops)
    print("Total", len(drops), "regular", normal)
    assert 100 <= normal <= 160
    write_data_png(raster(drops))
