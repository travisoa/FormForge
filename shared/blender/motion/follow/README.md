# `follow`：世界坐标偏移跟拍

将 `shared/blender` 加入 Blender Python 模块搜索路径后调用。要求传入无父级、无约束且无动画的独立相机；`target` 对象须已链接至当前场景并在指定帧段内具备位移（不依赖该相机）。

```python
from motion.follow.build import build

offset, track = build(
    camera,
    target=subject,
    offsetMm=[-150, -600, 245],
    first=1,
    last=72,
)
```

- **参数与行为**：取值范围与默认值定义于 [params.json](params.json)。`offsetMm` 为从目标指向相机的世界坐标矢量（单位：毫米，水平分量须非零）。相机通过带偏移的 `Copy Location` 约束维持相对世界位移（不受目标自身旋转影响），通过 `Track To` 约束将局部 `-Z` 对准目标、`+Y` 朝上，并将目标绑定为景深对焦对象（景深开关、时间线与工程保存由调用方控制）。运动速度、缓动与停顿完全跟随目标曲线。
- **回归测试**：运行 `npm run test:video` 验证带父级闭合轨迹跟随、视线朝向、焦距恒定性、重复构建与非法输入拦截。
