"""用本地生成的砚台书桌 GLB 建立两秒的临时预演工程。"""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / 'shared/blender'))
from motion.dolly.build import build

dest = Path(sys.argv[sys.argv.index('--') + 1])
if dest.exists():
    raise FileExistsError(dest)
bpy.ops.wm.read_factory_settings(use_empty=True)
src = root / 'models/writing-desk/exports/writing-desk.glb'
if 'FINISHED' not in bpy.ops.import_scene.gltf(filepath=str(src)):
    raise RuntimeError('请先运行 node tools/examples/prepare.mjs')
scene = bpy.context.scene
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
scene.render.resolution_percentage = 100
scene.render.fps = 24
scene.frame_start, scene.frame_end = 1, 48

def add(name, data, location):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = location
    return obj

target = add('center', None, (0, 0, .32))
light = add('softbox', bpy.data.lights.new('softbox', 'AREA'), (-1, -1.6, 2.6))
light.data.energy, light.data.size = 180, 1.6
light.rotation_euler = (Vector(target.location) - light.location).to_track_quat('-Z', 'Y').to_euler()
cam = scene.camera = add('close', bpy.data.cameras.new('close'), (0, 0, 0))
cam.data.lens = 45
cam.data.dof.use_dof = True
build(cam, target=target, first=1, last=48, track=True, ease=True,
      startMm=[1980, -3060, 1950], distanceMm=400)
if 'FINISHED' not in bpy.ops.wm.save_as_mainfile(filepath=str(dest)):
    raise RuntimeError('无法写入预演工程')
