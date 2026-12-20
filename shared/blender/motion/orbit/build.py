"""绕静态中心的世界 Z 轴旋转，半径由子相机的局部偏移确定。"""
import json
from math import radians, hypot
from pathlib import Path
import bpy
from mathutils import Matrix
from motion.curves import animate, inputs

SCHEMA = json.loads(Path(__file__).with_name('params.json').read_text())


def build(camera, *, center=None, **values):
    p = inputs(SCHEMA, camera, values)
    if center is None or center == camera or center in camera.children_recursive:
        raise ValueError('center 缺失或会生成循环依赖')
    radius, height = p['radiusMm']/1000, p['heightMm']/1000
    if not camera.data.clip_start < hypot(radius, height) < camera.data.clip_end:
        raise ValueError('radiusMm 和 heightMm 将目标置于裁剪范围外')
    bpy.context.view_layer.update()
    pivot = bpy.data.objects.new(camera.name + '-orbit', None)
    camera.users_collection[0].objects.link(pivot)
    pivot.empty_display_type = 'CIRCLE'
    pivot.empty_display_size = radius
    pivot.location = center.matrix_world.translation
    camera.parent = pivot
    camera.matrix_parent_inverse = Matrix.Identity(4)
    camera.location = (0, -radius, height)
    track = camera.constraints.new('TRACK_TO')
    track.target = center
    track.track_axis = 'TRACK_NEGATIVE_Z'
    track.up_axis = 'UP_Y'
    camera.data.dof.focus_object = center
    a, b = radians(p['startDeg']), radians(p['startDeg'] + p['sweepDeg'])
    animate(pivot, 'rotation_euler', (0,0,a), (0,0,b), p, index=2)
    return pivot
