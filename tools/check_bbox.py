"""在空场景回读 GLB，测量世界空间的实际网格顶点。"""
import argparse
import json
import math
from pathlib import Path
import sys

import bpy

parser = argparse.ArgumentParser()
parser.add_argument("--spec", type=Path, required=True)
parser.add_argument("--part", help="不指定时检查默认装配体")
parser.add_argument("glb", type=Path)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
spec = json.loads(args.spec.read_text())
expected = spec["parts"][args.part] if args.part else spec["assembled"]
tol = spec["toleranceMm"]
if not math.isfinite(tol) or tol < 0:
    raise ValueError("无效 toleranceMm")
if "FINISHED" not in bpy.ops.wm.read_homefile(use_empty=True):
    raise RuntimeError("无法清空场景")
if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=str(args.glb.resolve())):
    raise RuntimeError(f"导入失败 {args.glb}")
bpy.context.view_layer.update()
low, high = [math.inf] * 3, [-math.inf] * 3
for obj in bpy.context.scene.objects:
    if obj.type != "MESH":
        continue
    matrix = obj.matrix_world
    for vertex in obj.data.vertices:
        for axis, value in enumerate(matrix @ vertex.co):
            if not math.isfinite(value):
                raise ValueError(f"{obj.name}: 无效顶点")
            low[axis] = min(low[axis], value)
            high[axis] = max(high[axis], value)
errors = []
for axis, key in enumerate(("widthMm", "depthMm", "heightMm")):
    actual = (high[axis] - low[axis]) * 1000
    target = expected[key]
    print(f"{args.glb} {key}: {actual:.4f} mm (预期 {target} ± {tol})")
    if not math.isfinite(actual) or not math.isfinite(target) or abs(actual - target) > tol:
        errors.append(f"{key} 预期 {target} 实测 {actual:.4f} mm")
if errors:
    raise ValueError(f"{spec['id']}/{args.part or 'assembled'} 尺寸不符: {', '.join(errors)}")
