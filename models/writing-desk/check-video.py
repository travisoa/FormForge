"""原生库和迁移链接均按 GLB 坐标约定核对书桌布局。"""
from mathutils import Vector


def check(objects, spec):
    meshes = {obj.get('instanceId'): obj for obj in objects if obj.type == 'MESH'}
    if None in meshes or len(meshes) != spec['video']['meshes']:
        raise ValueError('书桌网格缺少实例标识')
    for key, data in spec['layout'].items():
        if key not in meshes:
            raise ValueError('书桌缺少 ' + key)
        obj = meshes[key]
        x, y, z = obj.matrix_world @ (sum((Vector(v) for v in obj.bound_box), Vector()) / 8)
        actual = [1000*x, 1000*z, -1000*y]
        expected = data['centerMm']
        if any(abs(a-b) > spec['toleranceMm'] for a, b in zip(actual, expected, strict=True)):
            raise ValueError(f"{key} 中心预期 {expected} mm，实测 {actual} mm")
