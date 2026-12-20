"""在独立场景中验证横移、升降、正反向环绕以及错误输入。"""
import json
import sys
from math import atan2, degrees, radians
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'shared/blender'))
from motion.slide.build import build as slide
from motion.orbit.build import build as orbit

inputs, output, mode = sys.argv[sys.argv.index('--')+1:]
cases = json.loads(Path(inputs).read_text())


def fixture():
    if 'FINISHED' not in bpy.ops.wm.read_homefile(use_empty=True):
        raise RuntimeError('无法创建测试场景')
    scene = bpy.context.scene
    cam = bpy.data.objects.new('test-camera', bpy.data.cameras.new('test-lens'))
    focus = bpy.data.objects.new('test-focus', None)
    for obj in (cam,focus):
        scene.collection.objects.link(obj)
    focus.location = (.34, .57, .92)
    bpy.context.view_layer.update()
    return scene, cam, focus


def check(name, cfg):
    scene, cam, focus = fixture()
    p = cfg['params']
    first, last = p['first'], p['last']
    cam.data.lens = cfg['lens']
    cam.rotation_euler = (radians(90+cfg.get('pitchDeg',0)),0,radians(21))
    bpy.context.view_layer.update()
    rotation = cam.matrix_world.to_quaternion()
    if cfg['motion']=='slide':
        action = slide(cam, focus=focus, **p)
        start = Vector(p['startMm'])/1000
        right = rotation @ Vector((1,0,0))
        up = rotation @ Vector((0,1,0))
        axis = (right*p['direction'][0] + up*p['direction'][1]).normalized()
    else:
        focus.location.x += .2
        pivot = orbit(cam, center=focus, **p)
        action = pivot.animation_data.action
        assert cam.parent == pivot and cam.constraints[0].target == focus
    assert tuple(action.frame_range)==(first,last)
    samples = {}
    progress = []
    for f in range(first,last+1):
        scene.frame_set(f)
        view = cam.matrix_world
        gaze = view.to_quaternion() @ Vector((0,0,-1))
        assert cam.data.lens == cfg['lens'] and cam.data.dof.focus_object == focus
        if cfg['motion']=='slide':
            delta = view.translation-start
            assert abs(rotation.dot(view.to_quaternion()))>.999999
            assert delta.cross(axis).length < 1e-5 and abs(delta.dot(gaze))<1e-5
            t = delta.dot(axis)*1000 / p['distanceMm']
        else:
            arm = view.translation-focus.matrix_world.translation
            assert abs(arm.xy.length*1000-p['radiusMm']) < .002
            assert abs(arm.z*1000-p['heightMm']) < .002
            assert gaze.dot(-arm.normalized()) > .999999
            angle = degrees(atan2(arm.x,-arm.y))
            raw = degrees(pivot.rotation_euler.z)
            assert abs((angle-raw+180)%360-180) < .001
            t = (raw-p['startDeg']) / p['sweepDeg']
        progress.append(t)
        if not p['ease']:
            assert abs(t-(f-first)/(last-first)) < 1e-5
        if f in (first, (first+last)//2,last):
            samples[f] = [list(row) for row in view]
    assert abs(progress[0])<1e-5 and abs(progress[-1]-1)<1e-5
    speeds = [b-a for a,b in zip(progress, progress[1:])]
    assert min(speeds)>0
    if p['ease']:
        assert max(speeds[0],speeds[-1]) < speeds[len(speeds)//2]
    print('OK',name,cfg['motion'],first,last,cfg['lens'],'mm')
    return samples


def invalid(key):
    scene, cam, focus = fixture()
    if key == 'orbit-unlinked':
        scene.collection.objects.unlink(cam)
    count = len(bpy.data.objects)
    actions = {
        'orbit-unlinked': lambda: orbit(cam,center=focus),
        'slide-zero': lambda: slide(cam,direction=[0,0]),
        'slide-frames': lambda: slide(cam,first=10,last=9),
        'orbit-radius': lambda: orbit(cam,center=focus,radiusMm=-2),
        'orbit-sweep': lambda: orbit(cam,center=focus,sweepDeg=0),
        'orbit-target': lambda: orbit(cam),
        'orbit-frames': lambda: orbit(cam,center=focus,first=15,last=15),
    }
    try:
        actions[key]()
    except ValueError as e:
        if cam.parent or cam.constraints or cam.animation_data or len(bpy.data.objects) != count:
            raise RuntimeError('无效输入留下了部分动画')
        raise ValueError(f'{key} {e}') from e
    raise AssertionError('未拦截 '+key)


if mode!='valid':
    invalid(mode)
assert {c['motion'] for c in cases.values()} == {'orbit','slide'}
cases['lift'] = dict(motion='slide',lens=42,params=dict(first=12,last=50,ease=False,
                     startMm=[0,-2300,500],direction=[0,1],distanceMm=-310))
cases['reverse'] = dict(motion='orbit',lens=65,params=dict(first=10,last=60,ease=False,
                        radiusMm=1400,heightMm=-100,startDeg=-155,sweepDeg=-260))
results = {}
for name, config in cases.items():
    results[name] = check(name,config)
    assert results[name] == check(name,config),name+' 重建变换不一致'
Path(output).write_text(json.dumps(results,indent=2)+'\n')
