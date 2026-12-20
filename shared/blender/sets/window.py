"""带窗室内模板。两个空物体仅作布局锚点，可改位置或重绑库。"""
from geometry import add, box, finish


def build(group):
    plaster = finish('mineral','818f83')
    paint = finish('wainscot','355457')
    trim = finish('ivory','efdfbd')
    dark = finish('floor-gap','362619')
    floors = [finish('ash',s) for s in ['aa7853','b7815b','ae7b55','a47350','b9835d']]
    box(group,'underlay',(0,-1,-.045),(6,7,.06),dark)
    for i in range(36):
        for j in range(4):
            box(group,'parquet',(-3.1+j*1.85+(i%3)*.60,1.41-i*.17,-.01),(1.85,.17,.02),
                floors[(i*3+j*2)%5],.001)
    for x,w,z,h in [(-2.55,.9,1.6,3.2),(1.15,3.7,1.6,3.2),(-1.4,1.4,.34,.68),(-1.4,1.4,2.76,.88)]:
        box(group,'plaster',(x,1.52,z),(w,.16,h),plaster,0)
    for z,h,d in [(.31,.62,.05),(.06,.12,.10),(.62,.044,.095),(.58,.018,.082),(.137,.014,.075)]:
        box(group,'panelling',(0,1.44-d/2,z),(6,d,h),paint,.005)
    for i in range(-6,7):
        box(group,'stile',(i*.48,1.38,.35),(.04,.04,.46),paint,.004)
    for x in [-2.10,-.70,-1.40]:
        box(group,'mullion',(x,1.48,1.50),(.065,.22,1.67),trim,.005)
    for z in [.68,1.48,2.32]:
        box(group,'sash',(-1.40,1.48,z),(1.51,.215,.062),trim,.004)
    box(group,'sill',(-1.40,1.41,.68),(1.63,.39,.06),trim,.009)
    for x in [-2.14,-.66]:
        box(group,'casing',(x,1.405,1.50),(.082,.077,1.71),trim,.004)
    for name,at in [('near',(-.59,.12,0)),('far',(.98,1.115,0))]:
        obj=add(group,'slot-'+name,None,at)
        obj['slot']=name
        obj.empty_display_size=.14
