"""砚台书桌。轮廓和定位按图纸毫米数计算，在创建网格时统一换算成米。"""
import argparse
import json
from math import pi, sin, cos, radians, inf, isfinite
from pathlib import Path
import sys

import bpy
import numpy as np

MODEL = Path(__file__).resolve().parents[1]


def dimensions():
    values = {}
    for p in json.loads((MODEL / "params.json").read_text()):
        key, value = p["key"], p["default"]
        if (key in values or p["scope"] != "design" or p["type"] != "number"
                or p["unit"] != "mm" or type(value) not in (int, float)
                or not isfinite(value) or value <= 0
                or not p.get("min", -inf) <= value <= p.get("max", inf)):
            raise ValueError(f"{key}: 设计参数无效 {value}")
        values[key] = value
    return values["widthMm"], values["depthMm"], values["heightMm"]


def finish(name, color, roughness, metallic=0):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def walnut():
    """合成纵切木纹，烘焙成一张可由 glTF 内嵌的 sRGB 贴图。"""
    w, h = 1024, 512
    y, x = np.mgrid[:h, :w]
    rng = np.random.default_rng(279)
    grain = y + 7 * np.sin(x / 270 + y / 74) + 1.8 * np.cos(x / 87 + y / 36)
    grain += 15 * np.exp(-((x - 340) / 230)**2 - ((y - 370) / 60)**2)
    grain -= 10 * np.exp(-((x - 790) / 190)**2 - ((y - 148) / 43)**2)
    rings = grain / 2.3 + 1.5 * np.sin(grain / 9) + 0.9 * np.sin(x / 170 + y / 28)
    value = 0.034 * np.sin(grain / 16) + 0.020 * np.cos(grain / 4)
    value -= 0.065 * ((1 + np.cos(rings)) / 2)**8
    value += 0.022 * np.sin(grain * 2) + rng.normal(0, 0.012, (h, w))
    pixels = np.ones((h, w, 4), dtype=np.float32)
    pixels[:, :, :3] = [0.47, 0.275, 0.162] + value[:, :, None] * [1.0, 0.86, 0.59]
    image = bpy.data.images.new("walnut-grain", width=w, height=h, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.pack()
    mat = finish("black-walnut", (1, 1, 1), 0.39)
    tree = mat.node_tree
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = image
    tree.links.new(texture.outputs["Color"], tree.nodes["Principled BSDF"].inputs["Base Color"])
    return mat


def rounded(w, d, radius, steps=10):
    if not 0 < radius < min(w, d) / 2:
        raise ValueError(f"圆角半径 {radius} mm 必须大于零且小于短边的一半，轮廓 {w} × {d} mm")
    points = []
    for k, (sx, sy) in enumerate(((1, -1), (1, 1), (-1, 1), (-1, -1))):
        for i in range(steps + 1):
            a = (k - 1 + i / steps) * pi / 2
            points.append((sx * (w / 2 - radius) + radius * cos(a),
                           sy * (d / 2 - radius) + radius * sin(a)))
    return points


def circle(radius, steps=48):
    return [(radius * cos(2*pi*i/steps), radius * sin(2*pi*i/steps)) for i in range(steps)]


def loft(name, sections, material, bevel=0, closed=False):
    """沿等顶点数的横截面放样；截面闭合时形成有孔的环。"""
    n = len(sections[0])
    vertices = [(x / 1000, y / 1000, z / 1000) for section in sections for x, y, z in section]
    faces = []
    for i in range(len(sections) if closed else len(sections) - 1):
        a, b = i * n, ((i + 1) % len(sections)) * n
        for j in range(n):
            k = (j + 1) % n
            faces.append((a + j, a + k, b + k, b + j))
    if not closed:
        faces.extend([tuple(reversed(range(n))), tuple(range(len(vertices) - n, len(vertices)))])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.data.collections["export"].objects.link(obj)
    obj["instanceId"] = name
    if material:
        mesh.materials.append(material)
    for face in mesh.polygons:
        face.use_smooth = abs(face.normal.z) < 0.95
    if bevel:
        edge = obj.modifiers.new("edge-radius", "BEVEL")
        edge.width = bevel / 1000
        edge.segments = 4
        edge.angle_limit = radians(29)
        edge.harden_normals = True
    return obj


def section(points, x, y, z):
    return [(x + a, y + b, z) for a, b in points]


def solid(name, points, x, y, bottom, top, material, bevel=0):
    return loft(name, [section(points, x, y, z) for z in (bottom, top)], material, bevel)


def border(name, outer, inner, x, y, bottom, top, material, bevel=0):
    return loft(name, [section(p, x, y, z) for p, z in
                       ((outer, bottom), (outer, top), (inner, top), (inner, bottom))],
                material, bevel, closed=True)


def cut(obj, tool):
    modifier = obj.modifiers.new("recess", "BOOLEAN")
    modifier.operation = "DIFFERENCE"
    modifier.object = tool
    bpy.context.view_layer.objects.active = obj
    if "FINISHED" not in bpy.ops.object.modifier_move_to_index(modifier=modifier.name, index=0):
        raise RuntimeError(f"{obj.name} 无法在倒角前开槽")
    if "FINISHED" not in bpy.ops.object.modifier_apply(modifier=modifier.name):
        raise RuntimeError(f"{obj.name} 开槽失败")
    bpy.data.objects.remove(tool, do_unlink=True)


def map_wood(obj, length, grain_axis):
    # 台面沿长边、侧板沿深度、立腿沿高度走纹；窄面取同一张木纹的局部。
    mesh = obj.data
    uv = mesh.uv_layers.new(name="grain")
    start = min(v.co[grain_axis] for v in mesh.vertices)
    offset = sum(map(ord, obj.name)) % 41 / 100
    for face in mesh.polygons:
        normal = max(range(3), key=lambda i: abs(face.normal[i]))
        cross = next(i for i in range(3) if i not in (normal, grain_axis))
        for index in face.loop_indices:
            p = mesh.vertices[mesh.loops[index].vertex_index].co
            u = (p[grain_axis] - start) / length
            if normal == grain_axis:
                u = p[(cross + 1) % 3] + 0.5
            uv.data[index].uv = (u, p[cross] / 0.9 + (0.5 if grain_axis == 0 else offset))


def build(out):
    if out.exists():
        raise FileExistsError(out)
    if "FINISHED" not in bpy.ops.wm.read_homefile(use_empty=True):
        raise RuntimeError("无法初始化场景")
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    scene.view_settings.view_transform = "AgX"
    collection = bpy.data.collections.new("export")
    scene.collection.children.link(collection)
    wood = walnut()
    leather = finish("pine-leather", (0.014, 0.084, 0.071), 0.66)
    piping = finish("saddle-stitch", (0.36, 0.227, 0.102), 0.68)
    brass = finish("satin-brass", (0.76, 0.442, 0.16), 0.29, 0.87)
    dark = finish("ebony", (0.022, 0.015, 0.011), 0.52)
    w, d, h = dimensions()
    base = h - 32
    top = solid("desktop", rounded(w, d, 42), 0, 0, base, h, wood, 5)
    pad_w, pad_d = w - 500, d - 205
    px, py = -134, -30
    cut(top, solid("inset-cut", rounded(pad_w + 1, pad_d + 1, 24), px, py, h-4, h+5, None))
    solid("writing-inlay", rounded(pad_w, pad_d, 23.5), px, py, h-4, h-0.2, leather, 1.1)
    border("inlay-border", rounded(pad_w-17, pad_d-17, 15), rounded(pad_w-19, pad_d-19, 14),
           px, py, h-0.3, h-0.1, piping)
    # 穿线孔放在抽屉后沿与后围板之间，孔套中空。
    gx, gy = w / 2 - 153, d / 2 - 138
    cut(top, solid("cable-cut", circle(32), gx, gy, base-1, h+1, None))
    border("cable-ring", circle(32), circle(28), gx, gy, base, h, brass, 0.75)
    border("cable-liner", circle(28), circle(25), gx, gy, h-8, h-2, dark, 0.5)
    cover = solid("cable-cover", circle(26.5), gx, gy, h-2, h-0.35, brass, 0.45)
    cut(cover, solid("notch", rounded(23, 24, 7), gx, gy+21, h-4, h+2, None))

    # 后围板、侧围板和四条向外收分的实木腿。
    lx, ly = w / 2 - 88, d / 2 - 82
    solid("back-rail", rounded(2*lx, 21, 5), 0, ly, base-72, base, wood, 2)
    for sx, side in ((-1, "left"), (1, "right")):
        solid(side+"-rail", rounded(21, 2*ly, 5), sx*lx, 0, base-72, base, wood, 2)
        for sy, end in ((-1, "front"), (1, "back")):
            suffix = end + "-" + side

            def leg_section(z, radius):
                taper = (base-z) / base
                return section(circle(radius, 32), sx*(lx+43*taper), sy*(ly+34*taper), z)

            for kind, profile, material, bevel in (
                ("glide", [(0, 12), (4, 13)], dark, 0.8),
                ("ferrule", [(4, 14.5), (55, 15.7)], brass, 1),
                ("leg", [(55, 15.7), (base-85, 28), (base, 28)], wood, 0.85),
                ("collar", [(base-88, 28.4), (base-82, 28.4)], brass, 0.65),
            ):
                loft(kind+"-"+suffix, [leg_section(z,r) for z,r in profile], material, bevel)

    # 右侧悬挂抽屉，竖向半圆木条形成连续凹凸的面板，预留周边阴缝。
    drawer_x = lx - 208
    front = -d/2 + 39
    solid("drawer-case", rounded(344, d-241, 14), drawer_x, -57.5, base-132, base, wood, 5)
    solid("drawer-reveal", rounded(338, 9, 3), drawer_x, front+20, base-128, base-4, dark, 2)
    solid("drawer-face", rounded(332, 17, 5), drawer_x, front+8, base-124, base-8, wood, 2.5)
    for i in range(23):
        solid(f"flute-{i+1}", circle(7, 20), drawer_x+(i-11)*14, front+1.5,
              base-120, base-12, wood, 1.4)
    for i in (-1, 1):
        solid("pull-"+("left" if i < 0 else "right"), rounded(10, 29, 4),
              drawer_x+i*52, front-14, base-70, base-60, brass, 2)
    solid("drawer-pull", rounded(143, 14, 6), drawer_x, front-29, base-71, base-59, brass, 3)

    for obj in collection.objects:
        if obj.data.materials[0] == wood:
            axis = 0
            if obj.name.startswith(("leg-", "flute-")):
                axis = 2
            elif obj.name in ("left-rail", "right-rail", "drawer-case"):
                axis = 1
            map_wood(obj, w/1000, axis)
    out.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.file_preview_type = "NONE"
    if "FINISHED" not in bpy.ops.wm.save_as_mainfile(filepath=str(out)):
        raise RuntimeError("书桌工程保存失败")


parser = argparse.ArgumentParser()
parser.add_argument("--out", required=True, type=Path)
build(parser.parse_args(sys.argv[sys.argv.index("--") + 1:]).out.resolve())
