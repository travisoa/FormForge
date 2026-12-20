# `pan-tilt`：定点摇摄与俯仰

将 `shared/blender` 加入 Blender Python 模块搜索路径后调用。要求传入无父级、无约束且无动画的独立相机（调用方先行设定相机位置、焦距与景深）。

```python
from importlib import import_module

pan_tilt = import_module("motion.pan-tilt.build").build
action = pan_tilt(
    camera,
    panDeg=[-20, 15],
    tiltDeg=[-4, -6],
    first=1,
    last=72,
    ease=True,
)
```

- **参数与行为**：取值范围与默认值定义于 [params.json](params.json)。`panDeg` 与 `tiltDeg` 均为绝对角度（`0°` 朝向世界 `+Y`，水平向右为正，俯仰向上为正，横滚角固定为 `0°`）。仅单轴转动时将另一轴的起止角设为相同数值；插值直接按所给起止数值连续过渡（例如 `170°` 至 `190°` 为向右摇摄 `20°`）。相机位置保持固定，返回相机的 `XYZ` 欧拉旋转 `Action`。
- **回归测试**：运行 `npm run test:video` 复核定点机位、逐帧朝向与焦距，覆盖组合摇摄、纯俯仰、线性/缓动插值、重复构建与非法输入拦截。
