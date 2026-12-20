"""生成各自可独立追加的布景、灯组和机位集合。"""
from pathlib import Path
import sys
import bpy

sys.path.insert(0,str(Path(__file__).resolve().parent))
from sets import window
from lighting import day
from cameras import presets

out=Path(sys.argv[sys.argv.index('--')+1]).resolve()
if out.exists():
    raise FileExistsError(out)
if 'FINISHED' not in bpy.ops.wm.read_homefile(use_empty=True):
    raise RuntimeError("无法创建模板")
for name, builder, args in [('room',window.build,()),('daylight',day.build,()),
                            ('normal',presets.build,(50,)),('wide',presets.build,(35,))]:
    group=bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(group)
    builder(group,*args)
bpy.context.preferences.filepaths.file_preview_type='NONE'
if 'FINISHED' not in bpy.ops.wm.save_as_mainfile(filepath=str(out)):
    raise RuntimeError("模板保存失败")
