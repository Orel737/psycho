"""Run with Blender --background art/ashen/Threshold_03.blend --python-exit-code 1 --python tools/check_ashen_clearance.py."""
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree


def positions(obj, graph):
    evaluated = obj.evaluated_get(graph)
    verts = evaluated.data.vertices
    xyz = np.empty((len(verts), 3), dtype=np.float32)
    verts.foreach_get('co', xyz.ravel())
    world = np.asarray(evaluated.matrix_world)
    return xyz @ world[:3, :3].T + world[:3, 3]


def regions(obj):
    # Ignore shoulder seams and the part of each sleeve that moves with its arm.
    labels = []
    for group in obj.vertex_groups:
        name = group.name.split(':')[-1]
        side = next((key for key in ('Left', 'Right') if name.startswith(key)), '')
        labels.append(side if 'Arm' in name or 'Hand' in name else '')
    return [labels[max(v.groups, key=lambda g: g.weight).group] if v.groups else ''
            for v in obj.data.vertices]


def triangles(obj, offset=0):
    return [tuple(i + offset for i in face.vertices) for face in obj.data.polygons]


def region_faces(faces, labels, region=''):
    return [face for face in faces if all(labels[i] == region for i in face)]


def check():
    scene = bpy.context.scene
    rig = scene.objects['AshenRig']
    skin, nails, dress = [scene.objects['Wraith • ' + name]
                          for name in ('Pallor', 'Talons', 'Ivory rag')]
    faces = triangles(skin) + triangles(nails, len(skin.data.vertices))
    labels = regions(skin) + regions(nails)
    arms = {side: region_faces(faces, labels, side) for side in ('Left', 'Right')}
    torso = region_faces(triangles(skin), regions(skin))
    skirt = region_faces(triangles(dress), regions(dress))
    assert all(arms.values()) and torso and skirt
    errors = []
    for frame in range(scene.frame_start, scene.frame_end + 1):
        scene.frame_set(frame)
        graph = bpy.context.evaluated_depsgraph_get()
        actor = np.vstack((positions(skin, graph), positions(nails, graph)))
        assert len(actor) == len(labels), 'Check the skinned cage before subdivision'
        body = BVHTree.FromPolygons(actor.tolist(), torso)
        cloth = BVHTree.FromPolygons(positions(dress, graph).tolist(), skirt)
        for side, limb in arms.items():
            shoulder = np.array(rig.matrix_world @ rig.pose.bones['mixamorig:' + side + 'Arm'].head)
            arm = BVHTree.FromPolygons(actor.tolist(), limb)
            for label, other in [('torso', body), ('dress', cloth)]:
                # The sleeve and upper arm intentionally join at the shoulder.
                for index, _ in arm.overlap(other):
                    if np.linalg.norm(actor[limb[index][0]] - shoulder) > .104:
                        errors.append((frame, side, label))
                        break
    assert not errors, errors[:20]
    print('Arm clearance passed for both arms on', scene.frame_end - scene.frame_start + 1, 'frames')


check()
