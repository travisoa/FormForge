"""用 Blender 后台渲染已装配的米制 GLB。只向空的候选目录写入 PNG。"""
import argparse
import json
from math import cos, pi, sin
from pathlib import Path
import sys

import bpy
from mathutils import Vector

SHARED = Path(__file__).resolve().parents[1] / "shared"
VIEWS = json.loads((SHARED / "views.json").read_text())
SAMPLES = 24


def import_model(path):
    if not path.is_file() or path.suffix != ".glb":
        raise ValueError(f"需要完整 GLB：{path}")
    if "FINISHED" not in bpy.ops.wm.read_homefile(use_empty=True):
        raise RuntimeError("无法清空后台场景")
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=str(path)):
        raise RuntimeError(f"导入失败：{path}")
    bpy.context.view_layer.update()
    corners = []
    for obj in scene.objects:
        if obj.type in {"LIGHT", "CAMERA"}:
            raise ValueError(f"装配 GLB 包含非模型对象：{obj.name}")
        if obj.type == "MESH" and obj.data.polygons and not obj.hide_render:
            corners.extend(obj.matrix_world @ Vector(p) for p in obj.bound_box)
    if not corners:
        raise ValueError(f"缺少可渲染网格：{path}")
    low = Vector(min(v[i] for v in corners) for i in range(3))
    high = Vector(max(v[i] for v in corners) for i in range(3))
    if min(high - low) <= 0 or abs(low.z) > 0.0005:
        raise ValueError(f"模型退化或未接地：{low} 至 {high}")
    return scene, (high + low) / 2, max(high - low), corners


def configure(scene, width, height):
    scene.render.engine = "CYCLES"
    cycles = scene.cycles
    cycles.device = "CPU"
    cycles.samples = SAMPLES
    cycles.use_adaptive_sampling = False
    cycles.seed = 42
    cycles.use_animated_seed = False
    cycles.use_denoising = True
    cycles.denoiser = "OPENIMAGEDENOISE"
    cycles.max_bounces = 5
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    if (scene.render.resolution_x, scene.render.resolution_y) != (width, height):
        raise ValueError(f"Blender 不支持此分辨率 {width}×{height}")
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.film_transparent = False
    scene.render.dither_intensity = 0
    scene.world = bpy.data.worlds.new("studio")
    tree = scene.world.node_tree
    env = tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(SHARED / "studio.exr"))
    if min(env.image.size) <= 0:
        raise ValueError("无法解码 shared/studio.exr，请检查环境图或按 tools/examples/README.md 在新副本准备资源")
    tree.nodes["Background"].inputs["Strength"].default_value = 0.60
    tree.links.new(env.outputs["Color"], tree.nodes["Background"].inputs["Color"])


def add_object(scene, data, position):
    obj = bpy.data.objects.new(data.name, data)
    scene.collection.objects.link(obj)
    obj.location = position
    return obj


def studio(scene, center, size):
    # 斜视时用无缝背景承接地面阴影。
    profile = [(-6, 0)]
    for step in range(49):
        a = step * pi / 96
        profile.append((0.9 + 1.25 * sin(a), 1.25 * (1 - cos(a))))
    profile.append((2.15, 6))
    vertices = [(x * size, y * size, z * size) for y, z in profile for x in (-8, 8)]
    mesh = bpy.data.meshes.new("sweep")
    mesh.from_pydata(vertices, [], [(i, i + 1, i + 3, i + 2) for i in range(0, len(vertices) - 2, 2)])
    for poly in mesh.polygons:
        poly.use_smooth = True
    material = bpy.data.materials.new("porcelain")
    bsdf = material.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.68, 0.70, 0.73, 1)
    bsdf.inputs["Roughness"].default_value = 0.87
    bsdf.inputs["Emission Color"].default_value = (0.83, 0.89, 1, 1)
    bsdf.inputs["Emission Strength"].default_value = 0.30
    mesh.materials.append(material)
    sweep = add_object(scene, mesh, (center.x, center.y, 0))
    # 纯正投影下地面与视线平行，会露出地板的背面。改用同材质竖直背景。
    backdrop = bpy.data.meshes.new("backdrop")
    quad = [(-4, -4), (4, -4), (4, 4), (-4, 4)]
    backdrop.from_pydata([(x * size, 0.7 * size, z * size) for x, z in quad], [], [(0, 1, 2, 3)])
    backdrop.materials.append(material)
    wall = add_object(scene, backdrop, center)

    key = bpy.data.lights.new("softbox", "AREA")
    key.shape = "DISK"
    key.size = 1.2 * size
    key.energy = 380 * size**2
    key.color = (1, 0.94, 0.86)
    lamp = add_object(scene, key, center + Vector((-2.0, -1.6, 2.4)) * size)
    lamp.rotation_euler = (center - lamp.location).to_track_quat("-Z", "Y").to_euler()
    return sweep, wall


def render(path, out, settings):
    width, height = settings["width"], settings["height"]
    views = settings["views"]
    if not isinstance(views, list) or sorted(views) != ["angle", "front"]:
        raise ValueError("render.views 需要 angle 和 front 两个渲染视角")
    if not all(type(n) is int and n > 0 for n in (width, height)):
        raise ValueError("render.width 和 render.height 必须为正整数")
    scene, center, size, corners = import_model(path)
    configure(scene, width, height)
    sweep, wall = studio(scene, center, size)
    camera = bpy.data.cameras.new("product")
    camera.type = "ORTHO"
    camera.clip_start, camera.clip_end = 0.01 * size, 20 * size
    scene.camera = add_object(scene, camera, center)
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise FileExistsError(f"渲染目录须为空：{out}")
    for name in views:
        # Three.js (X,Y,Z) → Blender (X,-Z,Y)。固定视角，按最长边统一留白。
        sweep.hide_render = name == "front"
        wall.hide_render = name != "front"
        x, y, z = VIEWS[name]
        offset = Vector((x, -z, y)).normalized()
        scene.camera.location = center + offset * (4 * size)
        rotation = (-offset).to_track_quat("-Z", "Y")
        scene.camera.rotation_euler = rotation.to_euler()
        # Blender 的自动传感器适配沿画面长边取 ortho_scale。
        local = [rotation.inverted() @ (point - center) for point in corners]
        extent = max(max(abs(p.x) * max(width, height) / width,
                         abs(p.y) * max(width, height) / height) for p in local)
        camera.ortho_scale = max((1.40 if name == "angle" else 1.22) * size, extent * 2.2)
        target = out / f"{name}.png"
        scene.render.filepath = str(target)
        status = bpy.ops.render.render(write_still=True)
        if "FINISHED" not in status or not target.is_file() or not target.stat().st_size:
            raise RuntimeError(f"{name} 渲染失败 {status}：{target}")
        print(f"OK {target.name} {width}x{height} Cycles CPU {SAMPLES} samples")


parser = argparse.ArgumentParser()
parser.add_argument("--spec", type=Path)
parser.add_argument("--glb", type=Path, required=True)
parser.add_argument("--out", type=Path, required=True)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
spec = args.spec or SHARED.parent / "models" / args.glb.stem / "spec.json"
render(args.glb.resolve(), args.out.resolve(), json.loads(spec.read_text())["render"])
