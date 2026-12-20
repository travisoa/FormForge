"""从原生工程或整模 GLB 制作可跨目录链接的独立库，或在空场景验证链接。"""
import json
import sys
from runpy import run_path
from pathlib import Path
import bpy
from mathutils import Vector


def done(result):
    if 'FINISHED' not in result:
        raise RuntimeError(str(result))


def validate(collection, spec):
    bpy.context.view_layer.update()
    objects = list(collection.all_objects)
    if bpy.data.libraries and any(lib.is_missing for lib in bpy.data.libraries):
        raise ValueError("缺失外部库")
    if any(obj.type not in ('EMPTY', 'MESH') or obj.hide_render or obj.is_missing for obj in objects):
        raise ValueError("export 中有缺失、隐藏或非模型对象")
    meshes = [obj for obj in objects if obj.type == 'MESH']
    ids = [obj['instanceId'] for obj in objects if 'instanceId' in obj]
    if len(ids) != len(set(ids)):
        raise ValueError("instanceId 重复")
    video = spec['video']
    if len(meshes) != video['meshes']:
        raise ValueError(f"网格数预期 {video['meshes']}，实测 {len(meshes)}")
    wanted = spec.get('assembled') or next(iter(spec['parts'].values()))
    size = [wanted[k+'Mm'] for k in ('width', 'depth', 'height')]
    corners = [obj.matrix_world @ Vector(p) for obj in meshes for p in obj.bound_box]
    lo = [round(min(p[i] for p in corners)*1000, 3) for i in range(3)]
    hi = [round(max(p[i] for p in corners)*1000, 3) for i in range(3)]
    def near(a, b):
        if any(abs(x-y) > spec['toleranceMm'] for x,y in zip(a,b,strict=True)):
            raise ValueError(f"{spec['id']} 预期 {b} mm，实测 {a} mm")
    near(lo, [-size[0]/2, -size[1]/2, 0])
    near(hi, [size[0]/2, size[1]/2, size[2]])
    if any(not obj.material_slots for obj in meshes):
        raise ValueError("模型存在无材质网格")
    used = {o.material_slots[p.material_index].material for o in meshes for p in o.data.polygons}
    if None in used or {m.name for m in used} != set(video['materials']):
        raise ValueError(f"材质不符 {used}")
    textures = {n.image for m in used if m.node_tree for n in m.node_tree.nodes if n.type == 'TEX_IMAGE'}
    if len(textures) != video['textures'] or any(
            not i or not i.packed_file or min(i.size) <= 0 or not i.filepath.startswith('//')
            or '..' in Path(i.filepath).parts for i in textures):
        raise ValueError(f"贴图数量不符、未内嵌或仍含外部路径 {textures}")
    if check_model:
        check_model(objects, spec)
    return dict(meshes=len(meshes), ids=sorted(ids), materials=sorted(m.name for m in used),
                textures=sorted(i.name for i in textures), minMm=lo,maxMm=hi)


mode, spec_path, path, *args = sys.argv[sys.argv.index('--')+1:]
spec = json.loads(Path(spec_path).read_text())
checks = Path(spec_path).with_name('check-video.py')
check_model = run_path(str(checks))['check'] if checks.is_file() else None
file = Path(path).resolve()
if bpy.app.version_string != spec['blender']:
    raise ValueError("Blender 版本不符")
if mode == 'create':
    if file.exists():
        raise FileExistsError(file)
    if args:
        done(bpy.ops.wm.read_homefile(use_empty=True))
        done(bpy.ops.import_scene.gltf(filepath=str(Path(args[0]).resolve())))
        scene = bpy.context.scene
        group = bpy.data.collections.new('export')
        scene.collection.children.link(group)
        for obj in list(scene.objects):
            for old in list(obj.users_collection):
                old.objects.unlink(obj)
            group.objects.link(obj)
    else:
        group = bpy.context.scene.collection.children['export']
    if bpy.data.libraries or bpy.data.fonts or bpy.data.movieclips or bpy.data.sounds or bpy.data.volumes:
        raise ValueError("资产必须先本地化所有外部依赖")
    for image in bpy.data.images:
        if image.type in {'RENDER_RESULT','COMPOSITING'}:
            continue
        if not image.packed_file:
            image.pack()
        image.filepath_raw = '//textures/' + Path(image.name).name + '.png'
        for entry in image.packed_files:
            entry.filepath = image.filepath
    validate(group, spec)
    bpy.context.preferences.filepaths.file_preview_type = 'NONE'
    done(bpy.ops.wm.save_as_mainfile(filepath=str(file), relative_remap=False, copy=True))
elif mode == 'link':
    done(bpy.ops.wm.read_homefile(use_empty=True))
    with bpy.data.libraries.load(str(file), link=True) as (available, result):
        if 'export' not in available.collections:
            raise ValueError(f"{file} 缺少 export")
        result.collections = ['export']
    group = result.collections[0]
    bpy.context.scene.collection.children.link(group)
    if len(bpy.data.libraries) != 1 or Path(group.library.filepath).resolve() != file:
        raise ValueError(f"{file} 外链不独立")
    report = validate(group, spec)
    print('OK', spec['id'], report['meshes'], report['minMm'], report['maxMm'], report['textures'])
    Path(args[0]).write_text(json.dumps(report, indent=2)+'\n')
else:
    raise ValueError(mode)
