# 砚台书桌（`writing-desk`）

采用 Blender `bpy` 脚本建模（`source: "blender"`）的单人书房书桌，交付目标为单件展示网页（`web`）、离线展示图（`render`）与独立影片资产包（`video`）。圆角胡桃木桌面左侧嵌入深绿色书写垫，右侧预留放书与台灯空间；前侧配 23 条竖纹浅抽屉与黄铜拉手，四条外撇锥腿配黄铜脚套，右后方带缺口穿线盖。

| 部位 | 默认尺寸（mm） |
| --- | --- |
| 整桌外廓（宽 × 深 × 高） | 1300 × 650 × 750 |
| 桌面 | 厚 32，平面圆角半径 42 |
| 书写嵌面 | 800 × 445 |
| 抽屉外壳 | 344 × 409 × 132（底面离地 586） |
| 穿线孔 | 直径 64 |

注：抽屉按闭合外观建模，未细化内部滑轨或榫卯结构，未做承重与加工校核，交付范围不含施工图纸、打印网格或骨骼动画。

[![网页斜视预览](preview/angle.png)](preview/angle.png)

[网页正面](preview/front.png)　·　[Cycles 正面](preview/render/front.png)　·　[Cycles 斜面](preview/render/angle.png)

## 预览、构建与验收

在仓库根目录执行 `npm ci`，纯源码副本按[预览示例](../../tools/examples/README.md)补齐 GLB 和环境图。启动 `npm run dev` 后切换至「砚台书桌」（或访问 `?model=writing-desk`）即可旋转查看与下载整模 GLB；预览直接加载 `exports/writing-desk.glb`，无需启动 Blender。

从源完整构建与自动验收依赖独立的网页与渲染基准图、Blender 5.3.1（可通过环境变量 `BLENDER` 指定路径）、本机 Chrome 与项目锁定依赖：

```sh
npm run check -- writing-desk
npm run render -- writing-desk
npm run check
```

- `npm run check -- writing-desk`：运行 [blender/build.py](blender/build.py) 重建临时工程、导出整模并执行全套校验，通过后输出 `dist/writing-desk/web/` 独立静态网页、内嵌程序木纹的 `dist/writing-desk/writing-desk.glb` 及 `960×1200` 双视角展示图 `dist/writing-desk/render/`。
- `npm run render -- writing-desk`：仅基于上次校验通过的整模 GLB 重新执行 Cycles 棚拍渲染并核对基准。
- `npm run check`：遍历全部模型，并在开发预览器中验证 `shelf` 与 `writing-desk` 往返切换时的尺寸显示与参数面板显隐状态。

## 参数与验收标准

- **设计参数**：宽、深、高定义在 [params.json](params.json) 中（均为 `scope: "design"`，网页按 `display` 模式展示，不开放浏览器调参）。模型以底面中心为原点，正面朝 Blender `-Y`（导出 GLB 后朝 Three.js `+Z`），生成几何前统一由毫米换算为米。
- **结构与图像校验**：[spec.json](spec.json) 独立维护预期尺寸（布局向量按 GLB 的 X/Y/Z 即宽/高/深排列），基于 `instanceId` 逐一核对 54 个网格部件、材质、贴图、四脚接地及桌面、抽屉、穿线孔与嵌面位置，同时复验网页下载副本与正式交付副本。网页视口基准 `preview/` 的差异上限为 `0.1%`，Cycles 渲染基准 `preview/render/` 的差异上限为 `0.5%`。

## 影片资产

`npm run check -- writing-desk` 同步构建并验收 `dist/writing-desk/video/v2/`：从脚本重建的原生 `.blend` 工程另存，保留 54 个网格部件、修改器与内嵌木纹贴图，由 [check-video.py](check-video.py) 复核实例与空间布局，随包输出 `asset.blend` 与 `manifest.json` 供 `Video_creation` 整包复制冻结。

## 许可

砚台书桌的建模代码、模型设计、参数、程序纹理、展示图及导出模型中的相应内容均适用项目的 [MIT 许可证](../../LICENSE)。复制全部或实质性部分时，请随副本保留版权声明和 MIT 许可声明。
