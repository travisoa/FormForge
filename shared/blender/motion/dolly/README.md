# `dolly`：推拉运镜

将 `shared/blender` 加入 Blender Python 模块搜索路径后调用。要求传入已链接至当前场景、无动画且无约束的独立相机；可选传入 `target` 对象以绑定初始朝向与景深焦点。脚本在读取目标位置前自动刷新视图层，写入关键帧后将当前帧复位至起始帧。

```python
from motion.dolly.build import build

action = build(
    camera,
    startMm=[100, -2700, 1200],
    distanceMm=400,
    first=1,
    last=72,
    ease=True,
    target=focus,
    track=True,
)
```

- **参数与行为**：取值范围、单位与默认值定义于 [params.json](params.json)。`direction` 采用世界坐标向量，省略时沿目标视线或相机当前光轴平移（正距离推进、负距离后拉）；空间坐标与距离由毫米换算为米一次，镜头焦距保持原值。启用 `track=True` 时须传入 `target`；`ease=False` 时改用线性插值。函数返回 Blender 原生 `Action`，由调用方设置时间线、帧率并保存工程。
- **回归测试**：运行 `npm run test:video` 验证追加隔离性、逐帧位移与朝向、重复构建矩阵一致性，以及无效帧段、零向量与缺失目标时的非零退出。
