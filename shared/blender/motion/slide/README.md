# `slide`：固定朝向横移与升降

将 `shared/blender` 加入 Blender Python 模块搜索路径后调用。要求传入无父级、无动画且无约束的独立相机，并先行设好相机朝向与焦距（相机局部 `X` 轴朝画面右侧，局部 `Y` 轴朝画面上方）。

```python
import bpy
from motion.slide.build import build

bpy.context.view_layer.update()
action = build(
    camera,
    startMm=[-300, -3200, 1100],
    direction=[1, 0],
    distanceMm=600,
    first=1,
    last=72,
    ease=True,
    focus=subject,
)
```

- **参数与行为**：取值范围与默认值定义于 [params.json](params.json)。`startMm` 为起始世界坐标（毫米），`direction` 为画面平面内的二维方向向量（脚本自动归一化；例如 `[0, 1]` 沿画面上方升降，俯仰机位下画面上方与世界 `Z` 轴存在夹角；负 `distanceMm` 反向平移）。`focus` 可省略，传入时仅绑定为景深对焦目标（景深开关由镜头工程决定）。全程保持相机朝向与焦距不变，返回位置 `Action` 并将当前帧复位至首帧。
- **回归测试**：运行 `npm run test:video` 逐帧校验平移轨迹、焦距与朝向，覆盖带旋转机位、反向升降、重复构建、零向量与无效帧段拦截。
