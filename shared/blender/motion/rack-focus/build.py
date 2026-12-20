"""把静态焦点投影到相机光轴，在两段停留之间移动景深对焦对象。"""
import json
from pathlib import Path
import bpy
from mathutils import Vector
from motion.curves import animate, inputs

SCHEMA = json.loads(Path(__file__).with_name('params.json').read_text())


def build(camera, *, source=None, target=None, **values):
    p = inputs(SCHEMA, camera, values)
    if not p['first'] <= p['pullFirst'] < p['pullLast'] <= p['last']:
        raise ValueError('pullFirst 与 pullLast 必须顺序落在镜头帧段内')
    if source is None or target is None or source == target:
        raise ValueError('source 和 target 需要两个不同的焦点')
    scene = bpy.context.scene
    bpy.context.view_layer.update()
    origin = camera.matrix_world.translation
    axis = camera.matrix_world.to_quaternion() @ Vector((0,0,-1))
    depths = [(obj.matrix_world.translation-origin).dot(axis) for obj in (source,target)]
    if not all(camera.data.clip_start < d < camera.data.clip_end for d in depths):
        raise ValueError('source 或 target 位于相机裁剪范围外')
    if abs(depths[0]-depths[1]) < .0001:
        raise ValueError('depth 两个焦点在同一焦平面')
    focus = bpy.data.objects.new(camera.name+'-focus', None)
    camera.users_collection[0].objects.link(focus)
    focus.empty_display_type = 'SPHERE'
    focus.empty_display_size = .012
    camera.data.dof.use_dof = True
    camera.data.dof.aperture_fstop = p['fstop']
    camera.data.dof.focus_object = focus
    animate(focus, 'location', origin+axis*depths[0], origin+axis*depths[1],
            dict(p, first=p['pullFirst'], last=p['pullLast']))
    scene.frame_set(p['first'])
    return focus
