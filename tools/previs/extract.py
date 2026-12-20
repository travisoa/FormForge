"""只读取已选镜头。在内存中生成实时预演专用的静态网格与刚体变换。"""
import json
import sys
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix

out = Path(sys.argv[sys.argv.index('--') + 1])
src = bpy.context.scene
cam = src.camera
size = (src.render.resolution_x, src.render.resolution_y)
if any(lib.is_missing or not lib.filepath.startswith('//') for lib in bpy.data.libraries):
    raise ValueError('链接库缺失或使用绝对路径')
if cam is None or cam.type != 'CAMERA' or not cam.data.dof.focus_object:
    raise ValueError('请指定活动相机及其景深对焦物体')
if cam.data.type != 'PERSP' or src.frame_start != 1 or size != (1280, 720):
    raise ValueError('需要从 1 开始的 720p 透视镜头')
# Blender 世界坐标转 Three.js 世界坐标。两端相机局部均沿 -Z 观察。
axis = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def flat(m):
    return [x for col in m.col for x in col]


def instance_key(item):
    # 依赖图实例没有固定顺序，使用原始数据块与实例路径。
    return (item.object.original.as_pointer(),
            item.parent.original.as_pointer() if item.is_instance else None,
            tuple(item.persistent_id))


def meshes(graph):
    for item in graph.object_instances:
        ob = item.object
        if ob.type == 'MESH' and ob.visible_camera and not ob.hide_render:
            if ob.data.shape_keys or ob.data.animation_data:
                raise ValueError('只支持刚体运动')
            yield instance_key(item), ob, item.matrix_world.copy()


def sample(point):
    u, v, z = world_to_camera_view(src, cam, point)
    if z <= 0 or not (0 < u < 1 and 0 < v < 1):
        return None
    return [u*size[0], (1-v)*size[1]]


src.frame_set(1)
lens = cam.data.lens
graph = bpy.context.evaluated_depsgraph_get()
snapshots = {}
lights = []
# 复制求值后的几何和材质引用，场景中的原件不改动。
for key, obj, m in meshes(graph):
    assert key not in snapshots
    mesh = bpy.data.meshes.new_from_object(obj, preserve_all_data_layers=True, depsgraph=graph)
    snapshots[key] = (mesh, m)
for ob in src.objects:
    if ob.type == 'LIGHT':
        light = ob.data
        if light.type != 'AREA':
            raise ValueError('预演只支持面光源')
        lights.append(dict(matrix=flat(axis @ ob.matrix_world), power=light.energy,
                           size=light.size, kelvin=light.temperature))
frames = []
tracks = {}
# 几何采样点用于验证相机投影。额外跟踪动态部件上的局部点。
keys = list(snapshots)
markers = [snapshots[k][1] @ snapshots[k][0].vertices[0].co for k in keys[::13]]
for i in range(1, src.frame_end + 1):
    src.frame_set(i)
    graph = bpy.context.evaluated_depsgraph_get()
    if lens != cam.data.lens:
        raise ValueError('预演仅支持固定焦距')
    projection = cam.calc_matrix_camera(graph, x=size[0], y=size[1],
                                        scale_x=src.render.pixel_aspect_x,
                                        scale_y=src.render.pixel_aspect_y)
    current = {k: m for k, ob, m in meshes(graph)}
    if current.keys() != snapshots.keys():
        raise ValueError('预演不支持可见网格集合随时间变化')
    for k, m in current.items():
        if k in tracks or m != snapshots[k][1]:
            tracks.setdefault(k, [snapshots[k][1]]*(i-1)).append(m)
    checks = []
    for point in markers:
        uv = sample(point)
        if uv:
            checks.append([list(axis @ point), uv])
    target = cam.data.dof.focus_object
    focus = -((cam.matrix_world.inverted() @ target.matrix_world.translation).z)
    if focus <= lens/1000:
        raise ValueError('对焦物体须在相机前且距离大于焦距')
    frames.append(dict(camera=flat(axis @ cam.matrix_world), projection=flat(projection),
                       target=list(axis @ target.matrix_world.translation),
                       focus=focus, checks=checks, transforms={}))
    if len(tracks) > 12:
        raise ValueError('本试验限少量独立运动的刚体')
# 在独立场景中合并静态网格，保留独立的动态对象。仅作预演，绝不回写或替代交付 GLB。
tmp = bpy.data.scenes.new('previs')
export = bpy.data.collections.new('export')
tmp.collection.children.link(export)
bpy.context.window.scene = tmp
static = []
points = {}
rigid_vertices = {}
for n, (key, (mesh, m)) in enumerate(snapshots.items()):
    ob = bpy.data.objects.new('preview', mesh)
    export.objects.link(ob)
    if key in tracks:
        uid = 'rigid-' + str(n)
        ob['previsId'] = uid
        if len(mesh.vertices) <= 128:
            rigid_vertices[uid] = [list(axis @ v.co) for v in mesh.vertices]
        v = mesh.vertices[0].co.copy()
        points[uid] = [movement @ v for movement in tracks[key]]
        for frame, movement in zip(frames, tracks[key], strict=True):
            frame['transforms'][uid] = dict(matrix=flat(axis @ movement @ axis.transposed()),
                                             point=list(axis @ v), uv=None)
    else:
        mesh.transform(m)
        static.append(ob)
# 在源相机对应的帧验证动态点，不能沿用末帧相机。
if tracks:
    bpy.context.window.scene = src
    for i, frame in enumerate(frames, 1):
        src.frame_set(i)
        for uid, rec in frame['transforms'].items():
            rec['uv'] = sample(points[uid][i-1])
    bpy.context.window.scene = tmp
bpy.context.view_layer.update()
if len(static) < 2:
    raise ValueError('至少需要两个静态网格')
for ob in static:
    ob.select_set(True)
bpy.context.view_layer.objects.active = static[0]
if 'FINISHED' not in bpy.ops.object.join():
    raise RuntimeError('合并预演网格失败')
bpy.context.view_layer.objects.active['previsId'] = 'stage'
if 'FINISHED' not in bpy.ops.export_scene.gltf(
        filepath=str(out/'scene.glb'), export_format='GLB', collection=export.name,
        export_apply=True, export_yup=True, export_extras=True, export_animations=False,
        export_cameras=False, export_lights=False):
    raise RuntimeError('预演 GLB 导出失败')
track = dict(lens=lens, frames=frames, lights=lights, meshes=len(snapshots), moving=len(tracks),
             rigidVertices=rigid_vertices,
             fps=src.render.fps/src.render.fps_base, version=bpy.app.version_string,
             sensor=cam.data.sensor_width, fstop=cam.data.dof.aperture_fstop)
with (out/'track.json').open('x') as f:
    json.dump(track, f, separators=(',', ':'), allow_nan=False)
print('OK', len(frames), len(tracks), len(snapshots), len(lights))
