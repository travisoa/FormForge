"""在空白机位上建立可编辑的推拉轨迹。"""
import json
from pathlib import Path
import bpy
from mathutils import Vector
from motion.curves import animate, inputs

SCHEMA = json.loads(Path(__file__).with_name("params.json").read_text())


def build(camera, *, target=None, **values):
    p = inputs(SCHEMA, camera, values)
    if target is not None and (target == camera or target in camera.children_recursive):
        raise ValueError("target 会产生循环依赖")
    if p['track'] and target is None:
        raise ValueError("track 缺少 target")
    bpy.context.view_layer.update()
    start = Vector(p['startMm']) / 1000
    gaze = target.matrix_world.translation - start if target else camera.matrix_basis.to_quaternion() @ Vector((0,0,-1))
    direction = Vector(p['direction']) if p['direction'] is not None else gaze
    if direction.length < 1e-7:
        raise ValueError("direction 不能为零")
    delta = direction.normalized() * (p['distanceMm']/1000)
    if delta.length < 1e-7:
        raise ValueError("distanceMm 不能为零")
    if target:
        t = max(0, min(1, gaze.dot(delta)/delta.length_squared))
        if (gaze-t*delta).length < camera.data.clip_start:
            raise ValueError("target 与相机轨迹相交")
        camera.rotation_euler = gaze.to_track_quat('-Z','Y').to_euler()
        camera.data.dof.focus_object = target
        if p['track']:
            constraint = camera.constraints.new('TRACK_TO')
            constraint.target = target
            constraint.track_axis = 'TRACK_NEGATIVE_Z'
            constraint.up_axis = 'UP_Y'
    return animate(camera, 'location', start, start + delta, p)
