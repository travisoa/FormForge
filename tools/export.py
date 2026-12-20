"""从已打开的 Blender 工程导出一个零件，输出目录由调用方提供。"""
import argparse
import json
from pathlib import Path
import sys

import bpy

parser = argparse.ArgumentParser()
parser.add_argument("--spec", type=Path, required=True)
parser.add_argument("--part", required=True)
parser.add_argument("--out", type=Path, required=True)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
spec = json.loads(args.spec.read_text())
part = args.part
if not bpy.data.filepath or part not in spec["parts"]:
    raise ValueError(f"工程未加载或零件未声明 {part}")
root = bpy.context.scene.collection.children["export"]
collection = root if len(spec["parts"]) == 1 else root.children[part]
if not any(obj.type == "MESH" for obj in collection.all_objects):
    raise ValueError(f"{part}: {collection.name} 集合中没有网格")
args.out.mkdir(parents=True, exist_ok=True)


def export(operator, suffix, **options):
    path = args.out.resolve() / (part + suffix)
    if path.exists():
        raise FileExistsError(path)
    status = operator(filepath=str(path), collection=collection.name, **options)
    if "FINISHED" not in status or not path.is_file() or not path.stat().st_size:
        raise RuntimeError(f"{part}: 导出失败 {path}")


export(bpy.ops.export_scene.gltf, ".glb", export_format="GLB", export_apply=True,
       export_yup=True, export_extras=True, export_draco_mesh_compression_enable=False)
if "print" in spec["targets"] and part in spec["print"]["parts"]:
    export(bpy.ops.wm.stl_export, ".stl", apply_modifiers=True,
           global_scale=1000, use_scene_unit=False)
