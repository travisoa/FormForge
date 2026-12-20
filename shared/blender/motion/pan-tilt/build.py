"""位置固定，绕世界 Z 轴摇摄并沿相机 X 轴俯仰。"""
import json
from math import radians
from pathlib import Path
from motion.curves import animate, inputs

SCHEMA = json.loads(Path(__file__).with_name('params.json').read_text())


def build(camera, **values):
    p = inputs(SCHEMA, camera, values)
    poses = [(radians(90+tilt), 0, -radians(pan))
             for pan, tilt in zip(p['panDeg'], p['tiltDeg'])]
    if poses[0] == poses[1]:
        raise ValueError('panDeg 和 tiltDeg 不能同时静止')
    camera.rotation_mode = 'XYZ'
    return animate(camera, 'rotation_euler', *poses, p)
