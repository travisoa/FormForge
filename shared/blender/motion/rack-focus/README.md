# `rack-focus`：固定机位切焦

将 `shared/blender` 加入 Blender Python 模块搜索路径后调用。要求传入无父级、无约束且无动画的独立相机，并预先布置好相机位姿与前、后两个静止焦点对象（可为场景模型或专用 Empty）。

```python
from importlib import import_module

rack_focus = import_module("motion.rack-focus.build").build
focus = rack_focus(
    camera,
    source=foreground,
    target=background,
    first=1,
    last=72,
    pullFirst=14,
    pullLast=57,
    fstop=1.4,
    ease=True,
)
```

- **参数与行为**：取值范围与默认值定义于 [params.json](params.json)。`pullFirst` 与 `pullLast` 指定移焦起止帧（移焦前保持 `source` 焦点，移焦后保持 `target` 焦点，支持由近至远或由远至近）。脚本自动开启相机景深并设置 `fstop`，将两焦点世界坐标投影至相机光轴（两点均须在相机裁剪范围内且轴向深度不同），在光轴上创建并返回一个动态对焦 Empty（重新构图或移动焦点位置后须重建）。
- **回归测试**：运行 `npm run test:video` 校验首尾焦点停留、光轴深度插值、机位与焦距恒定性、重复构建与非法输入拦截。
