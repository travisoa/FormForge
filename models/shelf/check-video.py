"""在导入和迁移链接后复核完整装配体与前后左右朝向。"""


def check(objects, spec):
    expected = {f'{kind}-{end}-{side}' for kind in ('foot', 'post')
                for end in ('front', 'back') for side in ('left', 'right')}
    expected.update(f"board-{i+1}" for i in range(spec['layout']['boards']))
    instances = {obj['instanceId']: obj for obj in objects if 'instanceId' in obj}
    if instances.keys() != expected:
        raise ValueError(f"置物架实例不符 {instances.keys() ^ expected}")
    for name, obj in instances.items():
        if name.startswith(('foot-', 'post-')):
            x, y, _ = obj.matrix_world.translation
            if (y < 0) != ('front' in name) or (x < 0) != ('left' in name):
                raise ValueError('置物架朝向错误 ' + name)
