# 可调置物架（`shelf`）

混合建模（`hybrid`）基准样例，覆盖网页实时调参、整架装配 GLB 导出、脚垫毫米级 STL 打印导出、Cycles 离线展示图渲染与独立影片资产包交付。默认外廓（含脚垫）为宽 800 × 深 350 × 高 1200 mm、共 4 层。所有几何部件均由代码生成；本样例未细化紧固件连接，未作物理承重校核。

[![网页斜视预览](preview/angle.png)](preview/angle.png)

[网页正面](preview/front.png)　·　[Cycles 正面](preview/render/front.png)　·　[Cycles 斜面](preview/render/angle.png)

## 预览与交互导出

在仓库根目录执行下列命令。纯源码副本先按[预览示例](../../tools/examples/README.md)用 Blender 5.3.1 补齐预览文件。已有 GLB 和环境图时只需 Node.js 及锁定依赖。

```sh
npm ci
npm run dev
```

在开发预览页选择「可调置物架」，可通过参数面板调整架宽（`600–1200 mm`，步长 `1 mm`）与层数（`2–6`），支持轨道旋转、缩放、平移与右上角「导出 GLB」下载当前配置（预览相机、灯光、地面与辅助线框不写入导出文件）。

## 从源构建与全量验收

完整构建与自动验收依赖本地网页与渲染基准图、本机 Chrome、项目锁定的 `gltf-transform` 以及启用了 `3D Print Toolbox`（1.5+）的 Blender（本模型锁定 5.3.1，macOS 默认读取应用路径，可通过环境变量 `BLENDER` 覆盖）：

```sh
npm run check -- shelf
```

省略 `-- shelf` 时遍历校验 `models/` 下全部作品。构建与校验均在独立临时目录执行，全部通过后才替换 `dist/shelf/` 下的交付物；失败时以非零退出码终止并保留上次通过的产物。

| 路径 | 说明 |
| --- | --- |
| `exports/foot.glb` | 未压缩的 Blender 脚垫零件 GLB（含 `top` 安装点），供预览器加载装配 |
| `dist/shelf/web/` | 可独立托管的单件静态网页，支持调参与导出当前配置 GLB |
| `dist/shelf/shelf.glb` | 默认参数整架装配 GLB（已执行 `weld()` 无损顶点去重，无需额外解码器） |
| `dist/shelf/foot.stl` | 毫米单位的可打印脚垫 STL |
| `dist/shelf/render/angle.png`、`front.png` | Cycles 离线渲染的斜视与正视展示图（960×1200） |
| `dist/shelf/video/v2/` | 独立影片资产包（`asset.blend` + `manifest.json`） |

单独验证单件交付网页（仅依赖 `dist/shelf/web/` 目录内文件）：

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/shelf/web
```

### 自动验收覆盖项

- **尺寸与 STL 回读**：独立读取 [spec.json](spec.json) 核对源工程、GLB 与毫米 STL；在启用 `3D Print Toolbox` 的独立进程中回读最终 STL 并结合 `bmesh` 校验壳体数、非流形边、自相交面、最小壁厚（`1.2 mm`，同时用 `0.6 mm` 与 `2.0 mm` 布尔测试件验证检出能力）及外法线朝向。
- **单件打包与性能预算**：校验模块清单与输出目录未混入其他模型资源；按单模型 `≤ 5 MB`、`≤ 50 万`三角面、贴图最长边 `≤ 2048 px` 核对零件与整架 GLB（可在 `spec.json` 的 `web` 字段覆盖）。
- **参数矩阵与安装点校验**：[check.mjs](check.mjs) 遍历 `600 / 800 / 1000 / 1200 mm` 架宽与 `2 / 4 / 6` 层的全部组合，检查顶点范围、实例数量与坐标、几何/材质共享、层板等距关系及安装点朝向；并在临时副本上覆盖 35 mm 脚垫高度联动、节点重命名、缺失/重复标识与脚本异常中止用例。
- **视口像素回归**：固定 Chrome 视口 `1360×880`（`devicePixelRatio = 1`），仅裁切三维视口与人工确认基准 `preview/front.png`、`preview/angle.png` 比对（`pixelmatch` 单像素阈值 `0.1`，面积差异上限 `0.1%`），分别校验在线网页与独立重载的最终整架 GLB。报告与差异图写入 `test-results/shelf/`。

## Blender 离线渲染

`npm run check -- shelf` 会自动从本轮通过校验的默认整架 GLB 渲染展示图。若 `dist/shelf/shelf.glb` 已存在，可单独重跑渲染或检查器自测：

```sh
npm run render -- shelf
npm run test:render
```

- [tools/render.py](../../tools/render.py) 使用 Cycles CPU（24 采样、固定种子 `42`、OpenImageDenoise）、正交相机、[共享视角配置](../../shared/views.json)、`shared/studio.exr`、AgX 色调映射与 `0 EV` 曝光，仅在渲染场景添加棚拍柔光灯与背景面，不改动 GLB 模型与材质。
- [tools/check/render.mjs](../../tools/check/render.mjs) 校验 PNG 分辨率、不透明度与亮度标准差（`≥ 5`），并与 `preview/render/angle.png`、`preview/render/front.png` 逐像素对比（差异上限 `0.5%`），结果写入 `test-results/shelf/render/report.json`。

生成新视角的待确认候选图示例：

```sh
"${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}" -b --factory-startup --python-exit-code 1 \
  -P tools/render.py -- --spec models/shelf/spec.json --glb dist/shelf/shelf.glb --out test-results/shelf/candidate
```

## 分步调试

需要单独定位某一环节时可按序运行（正式交付前仍须运行 `npm run check -- shelf`）：

```sh
npm run typecheck
npm run build:foot
npm run export:shelf -- --screenshots
npm run bbox
```

- `build:foot`：在后台建模并导出 `exports/foot.glb` 与 `dist/shelf/foot.stl`。
- `export:shelf`：通过临时 Vite 服务与 Chrome 导出默认整架 `dist/shelf/shelf.glb`（加 `--screenshots` 同步输出视口截图）。
- `bbox`：通过 Blender 回读 GLB 逐轴核对尺寸（容差 `0.5 mm`）；可单独指定 `-- --part foot models/shelf/exports/foot.glb` 或 `-- dist/shelf/shelf.glb`。

## 部件来源与影片资产

| 部件 | 可编辑来源 | 结构与装配说明 |
| --- | --- | --- |
| 脚垫 | [blender/build.py](blender/build.py) | `40 × 40 × 30 mm` 实心件，`3 mm` 倒角，底面中心为原点；顶面中心 Empty 安装点 `socketId="top"`、`accepts="post"` |
| 立柱 | [three/index.ts](three/index.ts) | 四角各一根 `32 mm` 深色方柱，自对应脚垫安装点向上延伸至架顶（默认高 `1170 mm`） |
| 层板 | [three/index.ts](three/index.ts)、[three/oak.ts](three/oak.ts) | 程序生成浅橡木纹理（导出时内嵌），厚 `28 mm`，首层底面离地 `100 mm`，顶层齐架顶，中间层等距分布 |

棚拍环境图 `shared/studio.exr` 取自 Blender 内置 `studiolights/world/studio.exr`（作者 Greg Zaal / Poly Haven，详见 [CC0 授权说明](../../shared/license.txt)）。

影片资产包 `dist/shelf/video/v2/` 由默认整架 GLB 构建并通过 [check-video.py](check-video.py) 复核四脚、四柱、四层板实例与朝向，交付 `asset.blend` 与 `manifest.json` 供 `Video_creation` 整包复制冻结。

## 许可

可调置物架的建模代码、模型设计、参数、程序纹理、展示图及导出模型中的相应内容均适用项目的 [MIT 许可证](../../LICENSE)。复制全部或实质性部分时，请随副本保留版权声明和 MIT 许可声明。
