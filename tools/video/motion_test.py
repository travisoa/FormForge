"""从接收方给定的机位输入复测推拉，不复制影片的镜头参数。"""
import sys
import json
from pathlib import Path
import bpy
from mathutils import Vector

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'shared/blender'))
from motion.dolly.build import build
from geometry import add, color

templates, inputs, report, mode = sys.argv[sys.argv.index('--')+1:]
cases=json.loads(Path(inputs).read_text())
assert abs(color('0a0a0a')[0] - 10 / 255 / 12.92) < 1e-7


def append(name):
    with bpy.data.libraries.load(templates,link=False) as (src,dst):
        if name not in src.collections:
            raise RuntimeError(name)
        dst.collections=[name]
    collection=dst.collections[0]
    bpy.context.scene.collection.children.link(collection)
    return collection


def trial(key, settings):
    if 'FINISHED' not in bpy.ops.wm.read_homefile(use_empty=True):
        raise RuntimeError('清空场景失败')
    scene=bpy.context.scene
    group=append(settings['preset'])
    lights=append('daylight')
    room=append('room')
    cam=next(o for o in group.objects if o.type=='CAMERA')
    assert cam.data.lens==settings['lens']
    assert all(o.library is None for o in scene.objects), '追加对象意外外链'
    scene.camera=cam
    lamp=lights.objects['sunlight']
    assert lamp.data.energy==470
    lamp.data.energy=77
    slot=next(o for o in room.objects if o.get('slot')=='near')
    slot.instance_type='COLLECTION'
    for variant in ['local-one','local-two']:
        slot.instance_collection=bpy.data.collections.new(variant)
        assert slot.instance_collection.name==variant
    args={k:settings[k] for k in ['first','last','startMm','distanceMm','track','ease']}
    start=Vector(args['startMm'])/1000
    aim=Vector(settings['targetMm'])/1000
    target=add(group,'target',None)
    scene.frame_set(args['last'])
    target.location = aim
    if mode=='bad-frames':
        args['first']=args['last']
    if mode=='zero':
        args['direction']=[0,0,0]
    if mode=='missing':
        target=None
        args['track']=True
    if mode=='animated-lens':
        assert cam.data.keyframe_insert(data_path='lens', frame=args['first'])
    try:
        action=build(cam,target=target,**args)
    except ValueError as exc:
        raise ValueError(f'{key}/{mode} {exc}') from exc
    scene.frame_start=args['first']
    scene.frame_end=args['last']
    assert scene.frame_current == args['first'] and (cam.matrix_world.translation-start).length < 1e-6
    assert list(action.frame_range)==[args['first'],args['last']]
    frames={}
    axis=(aim-start).normalized()
    last_distance=-1
    for f in range(scene.frame_start,scene.frame_end+1):
        scene.frame_set(f)
        matrix=cam.matrix_world
        offset=matrix.translation-start
        distance=offset.dot(axis)*1000
        assert distance>=last_distance and offset.cross(axis).length<1e-5
        assert cam.data.lens==settings['lens']
        assert (matrix.to_quaternion()@Vector((0,0,-1))).dot(axis)>.999999
        assert cam.data.dof.focus_object==target
        last_distance=distance
        if f in (scene.frame_start,(scene.frame_start+scene.frame_end)//2,scene.frame_end):
            frames[f]=[list(row) for row in matrix]
        if f==scene.frame_start:
            assert abs(distance)<.001
    assert abs(last_distance-args['distanceMm'])<.001
    cam.data.lens=70
    print('OK',key,settings['lens'],'mm',scene.frame_end,'frames',round(last_distance,3),'mm')
    return frames


results={}
for name,settings in cases.items():
    results[name]=trial(name,settings)
    assert results[name]==trial(name,settings), name+' 重建机位不一致'
Path(report).write_text(json.dumps(results,indent=2)+'\n')
