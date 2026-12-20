"""生成置物架的脚垫，所有坐标单位为米。"""
import argparse
import json
import math
import os
from pathlib import Path
import sys

import bpy

model = Path(__file__).resolve().parents[1]


def dimensions():
    values = {}
    for entry in json.loads((model / "params.json").read_text()):
        key, value = entry["key"], entry["default"]
        if key in values or type(value) not in (float, int) or not math.isfinite(value):
            raise ValueError(f"{key}: 重复或无效的默认值 {value}")
        if entry["type"] not in ("number", "integer") or (
            entry["type"] == "integer" and not float(value).is_integer()
        ):
            raise ValueError(f"{key}: 类型错误")
        if key.endswith("Mm") and (entry.get("unit") != "mm" or ("min" not in entry and value <= 0)):
            raise ValueError(f"{key}: 毫米数或单位无效")
        if not entry.get("min", -math.inf) <= value <= entry.get("max", math.inf):
            raise ValueError(f"{key}: 超出范围")
        if "step" in entry:
            if not math.isfinite(entry["step"]) or entry["step"] <= 0:
                raise ValueError(f"{key}: 步长错误")
            n = (value - entry.get("min", value)) / entry["step"]
            if not math.isclose(n, round(n), rel_tol=0, abs_tol=1e-7):
                raise ValueError(f"{key}: 步长错误")
        values[key] = value
    return [values[f"foot{axis}Mm"] / 1000 for axis in ("Width", "Depth", "Height")]


def build(out):
    if "FINISHED" not in bpy.ops.wm.read_homefile(use_empty=True):
        raise RuntimeError("无法清空场景")
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0
    scene.world = bpy.data.worlds.new("studio")
    tree = scene.world.node_tree
    env = tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(model.parents[1] / "shared/studio.exr"))
    env.image.filepath = "//" + os.path.relpath(env.image.filepath, out.parent)
    tree.links.new(env.outputs["Color"], tree.nodes.get("Background").inputs["Color"])

    collection = bpy.data.collections.new("export")
    scene.collection.children.link(collection)
    x, y, h = dimensions()
    mesh = bpy.data.meshes.new("foot")
    mesh.from_pydata(
        [(i * x / 2, j * y / 2, z) for z in (0, h)
         for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]],
        [], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4),
             (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    mesh.update()
    foot = bpy.data.objects.new("foot", mesh)
    collection.objects.link(foot)
    bevel = foot.modifiers.new("edge-radius", "BEVEL")
    bevel.width = 0.003
    bevel.segments = 6
    bevel.harden_normals = True
    material = bpy.data.materials.new("graphite-rubber")
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (0.024, 0.029, 0.036, 1)
    shader.inputs["Roughness"].default_value = 0.74
    mesh.materials.append(material)

    socket = bpy.data.objects.new("socket-top", None)
    socket.parent = foot
    socket.empty_display_size = 0.012
    socket.location.z = h
    socket["socketId"] = "top"
    socket["accepts"] = "post"
    collection.objects.link(socket)
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        raise FileExistsError(f"请指定未使用的工程文件名：{out}")
    bpy.context.preferences.filepaths.file_preview_type = "NONE"
    if "FINISHED" not in bpy.ops.wm.save_as_mainfile(filepath=str(out), relative_remap=False) or not out.is_file():
        raise RuntimeError(f"工程保存失败 {out}")


parser = argparse.ArgumentParser()
parser.add_argument("--out", required=True, type=Path)
build(parser.parse_args(sys.argv[sys.argv.index("--") + 1:]).out.resolve())
