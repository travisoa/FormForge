# 共享室内模板与相机预设

运行 `npm run test:video` 可在 `test-results/video/motion-*/` 下构建共享模板库 `templates.blend` 并输出相机轨迹采样校验记录。默认使用本仓库的 [推拉](../../tools/video/fixtures/dolly.json)、[横移与环绕](../../tools/video/fixtures/track.json)、[摇摄、跟拍与切焦](../../tools/video/fixtures/action.json) 参数。可复制后修改，再按以下顺序指定三个文件。

```sh
samples=tools/video/fixtures
npm run test:video -- "$samples/dolly.json" "$samples/track.json" "$samples/action.json"
```

库内集合均采用米制单位、Z 轴向上，不含具体模型或外部贴图依赖，可按需追加（Append）至影片布景工程。六类运镜脚本均要求传入已链接至当前场景、且自身无动画与约束的独立相机。

| 集合名 | 内容与用法 |
| --- | --- |
| `room` | 包含后墙、格窗、护墙板与地板（定义于 `sets/window.py`）；提供 `near`、`far` 两个可移动的 Empty 槽位，由影片布景绑定片内冻结资产库的 `export` 集合 |
| `daylight` | 三点日光灯组（定义于 `lighting/day.py`）：左前上方主光（`4350 K`、`470 W`）、窗边天光（`6800 K`、`60 W`）、右前反射补光（`5600 K`、`96 W`），位置、面积与能量可独立微调 |
| `wide`、`normal` | `35 mm` 与 `50 mm` 透视机位预设（`36 mm` 传感器，沿 `+Y` 平视，定义于 `cameras/presets.py`），可配合 [dolly](motion/dolly/README.md)、[slide](motion/slide/README.md)、[orbit](motion/orbit/README.md)、[pan-tilt](motion/pan-tilt/README.md)、[follow](motion/follow/README.md) 或 [rack-focus](motion/rack-focus/README.md) 生成相机动作 |

注：影片工程将模板集合 Append 到本地布景后，应清空已本地化数据块的 `library_weak_reference` 模板绝对路径，仅保留指向片内冻结模型库（`sets/_lib/`）的相对路径链接。
