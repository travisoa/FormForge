import bpy
from geometry import add


def build(group, lens):
    data=bpy.data.cameras.new(group.name)
    data.lens=lens
    data.sensor_width=36
    data.clip_start=.01
    data.dof.use_dof=True
    data.dof.aperture_fstop=5.6
    data.dof.aperture_blades=8
    obj=add(group,'camera',data,(0,-3,1.15))
    obj.rotation_euler.x=1.57079632679
