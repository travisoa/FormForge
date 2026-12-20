"""生成两件外廓不变的开口盒。布尔修改器只在 STL 导出时应用。"""
from pathlib import Path
import sys

import bpy

out = Path(sys.argv[sys.argv.index("--")+1])


def block(x, y, z, bottom):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, (bottom+z/2)/1000))
    obj = bpy.context.object
    obj.dimensions = (x/1000, y/1000, z/1000)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return obj


for wall in (0.6, 2.0):
    bpy.ops.wm.read_homefile(use_empty=True)
    box = block(40, 40, 30, 0)
    cutter = block(40-2*wall, 40-2*wall, 32, wall)
    boolean = box.modifiers.new("cavity", "BOOLEAN")
    boolean.operation = "DIFFERENCE"
    boolean.object = cutter
    cutter.select_set(False)
    box.select_set(True)
    bpy.context.view_layer.objects.active = box
    result = bpy.ops.wm.stl_export(filepath=str(out / f"wall-{wall:.1f}.stl"),
                                  export_selected_objects=True, apply_modifiers=True,
                                  global_scale=1000, use_scene_unit=False)
    if "FINISHED" not in result:
        raise RuntimeError(f"{wall} mm 样件生成失败")
