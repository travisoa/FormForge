"""依赖本机 3D Print Toolbox。每个进程只回读一个最终的毫米 STL。"""
import importlib
import json
import math
from pathlib import Path
import re
import sys
import tomllib

import bmesh
import bpy


def require_finished(result, operation):
    if "FINISHED" not in result:
        raise RuntimeError(f"{operation} 失败 {result}")


def check(spec, part, path):
    require_finished(bpy.ops.wm.read_homefile(use_empty=True), "清空场景")
    scene = bpy.context.scene
    if not hasattr(scene, "print3d_toolbox") or not hasattr(bpy.ops.mesh, "print3d_check_all"):
        raise RuntimeError("未启用 3D Print Toolbox，打印检查不能使用 --factory-startup")
    report = importlib.import_module("bl_ext.blender_org.print3d_toolbox.report")
    manifest = Path(report.__file__).with_name("blender_manifest.toml")
    version = tomllib.loads(manifest.read_text())["version"]
    print(f"3D Print Toolbox {version}")
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    require_finished(bpy.ops.wm.stl_import(filepath=str(path.resolve()), global_scale=0.001,
                                            use_scene_unit=False), "STL 回读")
    objects = list(scene.objects)
    if len(objects) != 1 or objects[0].type != "MESH":
        raise ValueError(f"预期 1 个网格，实测 {len(objects)} 个对象")
    obj = objects[0]
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.context.view_layer.update()
    target = spec["parts"][part]
    for key, value in zip(("widthMm", "depthMm", "heightMm"), obj.dimensions):
        actual = value * 1000
        if not math.isfinite(actual) or abs(actual - target[key]) > spec["toleranceMm"]:
            raise ValueError(f"{key} 预期 {target[key]} 实测 {actual} mm")
    scene.print3d_toolbox.thickness_min = spec["print"]["minWallMm"] / 1000
    require_finished(bpy.ops.mesh.print3d_check_all(), "Toolbox")
    counts = {}
    for item in report.get():
        name, value = item.name, item.value
        if name in counts or not re.fullmatch(r"[0-9]+", value):
            raise ValueError(f"报告重复或无法解析 {name}={value!r}")
        counts[name] = int(value)
    required = {"Non-manifold Edges": 0, "Bad Contiguous Edges": 0, "Intersect Faces": 0,
                "Thin Faces": 0, "Shells": target.get("shells", 1)}
    for name, expected in required.items():
        if counts.get(name) != expected:
            raise ValueError(f"{name} 预期 {expected} 实测 {counts.get(name, '缺失')}")
    mesh = bmesh.new()
    try:
        mesh.from_mesh(obj.data)
        if not mesh.faces or any(not e.is_manifold or not e.is_contiguous for e in mesh.edges):
            raise ValueError("bmesh 非闭合或法线方向不一致")
        mesh.normal_update()
        before = {f: f.normal.copy() for f in mesh.faces}
        bmesh.ops.recalc_face_normals(mesh, faces=list(mesh.faces))
        mesh.normal_update()
        if any(f.normal.dot(n) < 0.999 for f, n in before.items()) or not mesh.calc_volume(signed=True) > 0:
            raise ValueError("bmesh 法线未全部朝外")
    finally:
        mesh.free()
    print(f"OK {path} mm {[round(d*1000, 4) for d in obj.dimensions]} "
          f"minWall={spec['print']['minWallMm']} mm {counts} outward")


spec_file, part_id, filename = sys.argv[sys.argv.index("--") + 1:]
try:
    check(json.loads(Path(spec_file).read_text()), part_id, Path(filename))
except Exception as exc:
    raise RuntimeError(f"{part_id} {filename}: {exc}") from exc
