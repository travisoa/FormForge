# `orbit`：支点水平环绕

将 `shared/blender` 加入 Blender Python 模块搜索路径后调用。要求传入已链接至当前场景、无动画且无约束的独立相机与静止目标对象（目标可来自外链布景，脚本读取位置前自动刷新视图层）。

```python
from motion.orbit.build import build

pivot = build(
    camera,
    center=subject,
    radiusMm=1000,
    heightMm=180,
    startDeg=-25,
    sweepDeg=50,
    first=1,
    last=72,
    ease=True,
)
```

- **参数与行为**：取值范围与默认值定义于 [params.json](params.json)。`0°` 位于目标世界坐标 `-Y` 侧，正角度自 `-Y` 向 `+X` 绕世界 `Z` 轴旋转（负 `sweepDeg` 为反向环绕），`radiusMm` 为水平半径，`heightMm` 为相对目标的高度差。脚本在目标位置创建原生 Empty 支点并返回，旋转曲线写入支点的 `Z` 旋转通道，相机在支点局部坐标系下固定于 `(0, -半径, 高度)`（在 Blender 中直接编辑支点旋转曲线不会改变环绕半径；移动目标位置后须同步移动支点或重建新版本）。镜头保持原焦距，自动绑定跟踪约束与景深对焦对象。
- **回归测试**：运行 `npm run test:video` 逐帧校验半径、高度、角度、视线与焦距，覆盖跨越 `±180°` 的反向轨迹以及无效半径、零行程、缺失目标与非法帧段拦截。
