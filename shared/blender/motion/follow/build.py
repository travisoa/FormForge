"""以世界坐标偏移跟随运动目标，目标的动画决定移动节奏。"""
import json
from pathlib import Path
import bpy
from mathutils import Vector
from motion.curves import inputs

SCHEMA = json.loads(Path(__file__).with_name('params.json').read_text())


def build(camera, *, target=None, **values):
    p = inputs(SCHEMA, camera, values)
    scene = bpy.context.scene
    if (target is None or target == camera or target in camera.children_recursive
            or target not in scene.objects.values()):
        raise ValueError('target 缺失、未入场或会产生循环依赖')
    offset = Vector(p['offsetMm']) / 1000
    if offset.xy.length < 1e-6 or not camera.data.clip_start < offset.length < camera.data.clip_end:
        raise ValueError('offsetMm 水平距离为零或超出裁剪范围')
    previous = scene.frame_current
    try:
        scene.frame_set(p['first'])
        start = target.matrix_world.translation.copy()
        scene.frame_set(p['last'])
        if (target.matrix_world.translation-start).length < 1e-6:
            # 闭合路径的首尾可以重合。
            for frame in range(p['first']+1, p['last']):
                scene.frame_set(frame)
                if (target.matrix_world.translation-start).length >= 1e-6:
                    break
            else:
                raise ValueError('target 在指定帧段内没有位移')
    finally:
        scene.frame_set(previous)
    camera.location = offset
    copy = camera.constraints.new('COPY_LOCATION')
    copy.target = target
    copy.use_offset = True
    copy.target_space = copy.owner_space = 'WORLD'
    track = camera.constraints.new('TRACK_TO')
    track.target = target
    track.track_axis = 'TRACK_NEGATIVE_Z'
    track.up_axis = 'UP_Y'
    camera.data.dof.focus_object = target
    scene.frame_set(p['first'])
    return copy, track
