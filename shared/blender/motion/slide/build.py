"""沿机位的成像平面移动，朝向和焦距固定。"""
import json
from pathlib import Path
from mathutils import Vector
from motion.curves import animate, inputs

SCHEMA = json.loads(Path(__file__).with_name('params.json').read_text())


def build(camera, *, focus=None, **values):
    p = inputs(SCHEMA, camera, values)
    direction = Vector((*p['direction'], 0))
    if direction.length < 1e-7:
        raise ValueError('direction 不能为零')
    axis = camera.matrix_basis.to_quaternion() @ direction.normalized()
    start = Vector(p['startMm']) / 1000
    if focus is not None:
        if focus == camera:
            raise ValueError('focus 不能是相机本身')
        camera.data.dof.focus_object = focus
    end = start + axis * (p['distanceMm'] / 1000)
    return animate(camera, 'location', start, end, p)
