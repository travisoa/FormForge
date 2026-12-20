"""在独立空场景检验固定摇摄、世界偏移跟拍和光轴切焦。"""
from importlib import import_module
import json
from math import atan2, degrees, radians
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'shared/blender'))
pan, follow, rack = [import_module(f'motion.{name}.build').build
                     for name in ('pan-tilt','follow','rack-focus')]
inputs, output, mode = sys.argv[sys.argv.index('--')+1:]
cases = json.loads(Path(inputs).read_text())


def fixture():
    if 'FINISHED' not in bpy.ops.wm.read_homefile(use_empty=True):
        raise RuntimeError('空场景创建失败')
    scene = bpy.context.scene
    cam = bpy.data.objects.new('camera', bpy.data.cameras.new('lens'))
    near = bpy.data.objects.new('near', None)
    far = bpy.data.objects.new('far', None)
    for obj in (cam, near, far):
        scene.collection.objects.link(obj)
    cam.location = (.1,-.95,.92)
    cam.rotation_euler = (radians(90),0,0)
    near.location, far.location = (-.12,.09,.76), (.45,1.52,1.12)
    bpy.context.view_layer.update()
    return scene, cam, near, far


def check(cfg):
    scene, cam, near, far = fixture()
    kind = cfg['motion']
    p = cfg['params']
    first, last = p['first'], p['last']
    cam.data.lens = cfg['lens']
    original = cam.matrix_world.copy()
    if kind == 'pan-tilt':
        action = pan(cam, **p)
        assert tuple(action.frame_range) == (first, last)
    elif kind == 'follow':
        # 目标在父级的局部坐标中运动，首尾重合也应允许跟拍。
        far.parent = near
        for f,x in [(first,.1), ((first+last)//2,.85), (last,.1)]:
            far.location.x = x
            assert far.keyframe_insert(data_path='location',frame=f)
        constraints = follow(cam, target=far, **p)
        assert all(c.target == far for c in constraints) and cam.data.dof.focus_object == far
    else:
        if cfg.get('reverse'):
            near,far = far,near
        focus = rack(cam,source=near,target=far,**p)
        assert tuple(focus.animation_data.action.frame_range)==(p['pullFirst'],p['pullLast'])
        dof = cam.data.dof
        assert dof.use_dof and dof.focus_object==focus and abs(dof.aperture_fstop-p['fstop'])<1e-5
    samples, progress = {}, []
    assert scene.frame_current == first
    for f in range(first,last+1):
        scene.frame_set(f)
        view = cam.matrix_world
        pos = view.translation
        gaze = view.to_quaternion() @ Vector((0,0,-1))
        assert cam.data.lens == cfg['lens']
        sample = {'matrix':[list(row) for row in view]}
        if kind == 'pan-tilt':
            assert (pos-original.translation).length<1e-6
            angles = [degrees(atan2(gaze.x,gaze.y)), degrees(atan2(gaze.z,gaze.xy.length))]
            for angle,(a,b) in zip(angles, (p['panDeg'],p['tiltDeg'])):
                if a==b:
                    assert abs(angle-a)<.001
                else:
                    t = (angle-a)/(b-a)
            assert all(abs(a+(b-a)*t-ang)<.001 for ang,(a,b) in zip(angles,(p['panDeg'],p['tiltDeg'])))
            progress.append(t)
        elif kind == 'follow':
            arm = pos-far.matrix_world.translation
            assert (arm*1000-Vector(p['offsetMm'])).length<.002
            assert gaze.dot(-arm.normalized())>.999999
        else:
            assert view == original
            delta = focus.matrix_world.translation-pos
            assert delta.cross(gaze).length<1e-5
            sample['depthM'] = depth = delta.dot(gaze)
            a,b = [(o.location-pos).dot(gaze) for o in (near,far)]
            t = (depth-a)/(b-a)
            if f<=p['pullFirst']:
                assert abs(t)<1e-5
            if f>=p['pullLast']:
                assert abs(1-t)<1e-5
            if p['pullFirst']<=f<=p['pullLast']:
                progress.append(t)
        if f in (first,(first+last)//2,last):
            samples[f] = sample
    if progress:
        assert abs(progress[0])<1e-5 and abs(progress[-1]-1)<1e-5
        speeds = [b-a for a,b in zip(progress,progress[1:])]
        assert min(speeds)>0
        if p['ease']:
            assert max(speeds[0],speeds[-1]) < speeds[len(speeds)//2]
        else:
            assert max(speeds)-min(speeds)<1e-5
    return samples


def invalid():
    scene, cam, near, far = fixture()
    if mode == 'rack-unlinked':
        scene.collection.objects.unlink(cam)
    else:
        far.location.y = near.location.y
    count = len(bpy.data.objects)
    actions = {
        'rack-unlinked': lambda: rack(cam,source=near,target=far),
        'pan-static': lambda: pan(cam,panDeg=[0,0]),
        'pan-tilt-range': lambda: pan(cam,tiltDeg=[0,90]),
        'pan-frames': lambda: pan(cam,first=9,last=8),
        'follow-target': lambda: follow(cam),
        'follow-static': lambda: follow(cam,target=near),
        'follow-offset': lambda: follow(cam,target=near,offsetMm=[0,0,500]),
        'rack-target': lambda: rack(cam,source=near),
        'rack-plane': lambda: rack(cam,source=near,target=far),
        'rack-frames': lambda: rack(cam,source=near,target=far,pullFirst=65),
        'rack-fstop': lambda: rack(cam,source=near,target=far,fstop=0),
    }
    try:
        actions[mode]()
    except ValueError as e:
        assert not (cam.animation_data or cam.constraints or cam.data.dof.focus_object)
        assert len(bpy.data.objects) == count
        raise ValueError(f'{mode} {e}') from e
    raise AssertionError('未拦截 '+mode)


if mode!='valid':
    invalid()
assert {c['motion'] for c in cases.values()} == {'pan-tilt','follow','rack-focus'}
cases['vertical'] = dict(motion='pan-tilt',lens=36,params=dict(first=3,last=17,ease=False,
                         panDeg=[17,17],tiltDeg=[12,-28]))
cases['reverse'] = dict(motion='rack-focus',lens=70,reverse=True,params=dict(first=4,last=50,
                        pullFirst=8,pullLast=47,ease=False,fstop=2))
results = {}
for name, cfg in cases.items():
    results[name] = check(cfg)
    assert results[name] == check(cfg), name+' 重建不一致'
Path(output).write_text(json.dumps(results,indent=2)+'\n')
