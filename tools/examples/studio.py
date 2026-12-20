"""从 Blender 安装目录定位自带的棚拍环境贴图，只在本地补齐缺失文件。"""
from pathlib import Path
import shutil
import sys

import bpy

source = Path(bpy.utils.system_resource("DATAFILES")) / "studiolights/world/studio.exr"
if not source.is_file():
    raise FileNotFoundError(f"未找到 Blender 内置棚拍环境图 {source}，请手动补齐 shared/studio.exr")
destination = Path(sys.argv[sys.argv.index("--") + 1])
with source.open("rb") as src, destination.open("xb") as dst:
    shutil.copyfileobj(src, dst)
