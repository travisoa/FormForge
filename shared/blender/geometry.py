"""布景小件以米为单位，颜色使用 sRGB。"""
from math import pi, cos, sin
import bpy
from mathutils import Color, Vector


def color(hexcode):
    srgb = tuple(int(hexcode[i:i+2], 16) / 255 for i in (0, 2, 4))
    return tuple(Color(srgb).from_srgb_to_scene_linear())


def finish(name, rgb, rough=.6, metal=0, glow=0):
    m = bpy.data.materials.new(name)
    bs = m.node_tree.nodes['Principled BSDF']
    m.diffuse_color = (*color(rgb),1)
    bs.inputs['Base Color'].default_value = m.diffuse_color
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Metallic'].default_value = metal
    bs.inputs['Emission Color'].default_value = m.diffuse_color
    bs.inputs['Emission Strength'].default_value = glow
    return m


def add(group, name, data=None, at=(0,0,0)):
    obj = bpy.data.objects.new(name, data)
    group.objects.link(obj)
    obj.location = at
    return obj


def mesh(group,name,at,verts,faces,mat,edge=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    obj = add(group,name,data,at)
    data.materials.append(mat)
    if edge:
        mod = obj.modifiers.new('round','BEVEL')
        mod.width, mod.segments, mod.harden_normals = edge,3,True
    return obj


def box(group, name, at, size, mat, edge=.002):
    x,y,z = (s/2 for s in size)
    return mesh(group,name,at,[(a,b,c) for c in (-z,z) for a,b in ((-x,-y),(x,-y),(x,y),(-x,y))],
                [(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)],mat,edge)


def lathe(group,name,at,profile,mat,n=36):
    verts = [(r*cos(2*pi*i/n),r*sin(2*pi*i/n),z) for z,r in profile for i in range(n)]
    faces = [(i+j*n,(i+1)%n+j*n,(i+1)%n+(j+1)*n,i+(j+1)*n)
             for j in range(len(profile)-1) for i in range(n)]
    faces += [tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))]
    obj = mesh(group,name,at,verts,faces,mat)
    for p in list(obj.data.polygons)[:-2]:
        p.use_smooth=True
    return obj


def rod(group,name,a,b,r,mat):
    delta = Vector(b)-Vector(a)
    obj = lathe(group,name,a,[(0,r),(delta.length,r)],mat,20)
    obj.rotation_euler = delta.to_track_quat('Z','Y').to_euler()
    return obj


def area(group,name,at,target,power,size,kelvin):
    light = bpy.data.lights.new(name,'AREA')
    light.energy, light.size = power,size
    light.use_temperature=True
    light.temperature=kelvin
    obj = add(group,name,light,at)
    obj.rotation_euler = (Vector(target)-Vector(at)).to_track_quat('-Z','Y').to_euler()
    return obj
