"""为相机和支点生成可编辑的两端关键帧。"""
import math
import bpy


def inputs(schema, camera, values):
    if (getattr(camera, 'type', None) != 'CAMERA' or camera.parent or camera.constraints
            or camera.animation_data or camera.data.animation_data):
        raise ValueError('camera 必须是独立、无约束和动画的相机')
    if camera not in bpy.context.scene.objects.values():
        raise ValueError('camera 未链接到当前场景')
    if extra := values.keys() - schema.keys():
        raise ValueError(f'未知参数 {extra}')
    p = {k: values.get(k, rule['default']) for k, rule in schema.items()}
    for k, rule in schema.items():
        value = p[k]
        if value is None and rule['default'] is None:
            continue
        if rule['unit'] == 'bool':
            if type(value) is not bool:
                raise ValueError(k)
            continue
        if rule['unit'] == 'frame' and type(value) is not int:
            raise ValueError(k)
        if 'length' in rule:
            if not isinstance(value, (tuple, list)) or len(value) != rule['length']:
                raise ValueError(k)
            items = value
        else:
            items = [value]
        for n in items:
            if (type(n) not in (int, float) or not math.isfinite(n)
                    or not rule.get('min', -math.inf) <= n <= rule.get('max', math.inf)
                    or rule.get('nonzero') and not n):
                raise ValueError(f'{k} 数值无效或超界')
    if p['first'] >= p['last']:
        raise ValueError('first 必须早于 last')
    return p


def animate(obj, channel, start, end, p, index=-1):
    for frame, value in [(p['first'], start), (p['last'], end)]:
        setattr(obj, channel, value)
        if not obj.keyframe_insert(data_path=channel, index=index, frame=frame):
            raise RuntimeError(f'{obj.name} 写入 {channel} 失败')
    anim = obj.animation_data
    bag = anim.action.layers[0].strips[0].channelbag(anim.action_slot)
    for curve in bag.fcurves:
        for key in curve.keyframe_points:
            key.interpolation = 'BEZIER' if p['ease'] else 'LINEAR'
            key.handle_left_type = key.handle_right_type = 'AUTO_CLAMPED'
        curve.update()
    bpy.context.scene.frame_set(p['first'])
    return anim.action
