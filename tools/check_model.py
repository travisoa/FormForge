"""在有修改器的源工程里核对导出边界、原点和安装点。"""
import json
from pathlib import Path
import re
import sys

import bpy
from mathutils import Vector

spec = json.loads(Path(sys.argv[sys.argv.index("--") + 1]).read_text())
scene = bpy.context.scene
if bpy.app.version_string != spec["blender"]:
    raise ValueError(f"Blender 预期 {spec['blender']} 实测 {bpy.app.version_string}")
if scene.unit_settings.system != "METRIC" or scene.unit_settings.scale_length != 1:
    raise ValueError("源工程应为米制，scale_length=1")
root = scene.collection.children.get("export")
if root is None:
    raise ValueError("缺少 export 集合")
tol = spec["toleranceMm"] / 1000

for part, expected in spec["parts"].items():
    collection = root if len(spec["parts"]) == 1 else root.children.get(part)
    if not collection or not collection.all_objects:
        raise ValueError(f"{part}: 缺少导出集合或集合为空")
    meshes = []
    sockets = {}
    for obj in collection.all_objects:
        if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", obj.name):
            raise ValueError(f"{part}: 非法对象名 {obj.name}")
        if obj.type == "MESH":
            meshes.append(obj)
        elif obj.type == "EMPTY":
            key = obj.get("socketId")
            if not key or key in sockets or key not in expected.get("sockets", {}):
                raise ValueError(f"{part}/{obj.name}: socketId 缺失、重复或未声明 {key}")
            sockets[key] = obj
        else:
            raise ValueError(f"{part}: 不允许导出 {obj.name} ({obj.type})")
    if not meshes:
        raise ValueError(f"{part}: 缺少网格")
    if len(meshes) == 1:
        mesh = meshes[0]
        if mesh.matrix_world.translation.length > 1e-6:
            raise ValueError(f"{part}: 对象原点不在世界原点")
    if expected.get("requireBevel"):
        for mesh in meshes:
            if not any(m.type == "BEVEL" and m.width > 0 and m.show_viewport for m in mesh.modifiers):
                raise ValueError(f"{part}/{mesh.name}: 缺少有效的倒角修改器")
    corners = [obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
    lo = [min(p[i] for p in corners) for i in range(3)]
    hi = [max(p[i] for p in corners) for i in range(3)]
    center = Vector(((lo[0]+hi[0])/2, (lo[1]+hi[1])/2, lo[2]))
    if center.length > tol:
        raise ValueError(f"{part}: 底面中心预期原点，实测 {center}")
    for key, target in expected.get("sockets", {}).items():
        if key not in sockets:
            raise ValueError(f"{part}/{key}: 缺少安装点")
        obj = sockets[key]
        x, y, z = obj.matrix_world.translation
        position = Vector((x, z, -y)) * 1000
        if obj.get("accepts") != target["accepts"] or (position - Vector(target["positionMm"])).length > tol * 1000:
            raise ValueError(f"{part}/{key}: 预期 {target} 实测 {obj.get('accepts')} {position} mm")
    print(f"OK {part}: source, origin, sockets {list(sockets)}")
