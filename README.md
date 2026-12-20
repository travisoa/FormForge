# 3D_Modelling

基于 Blender 与 Three.js（TypeScript / Vite）的参数化三维资产构建、自动化验收与短片三维工具库。项目在同一仓库内管理多件三维作品，按 `spec.json` 声明的目标自动构建并校验独立交互网页（`web`）、3D 打印网格（`print`）、Blender 离线展示图（`render`）与独立影片资产包（`video`），同时为配套项目 [Video_creation](https://github.com/travisoa/Video_creation_public) 提供室内布景模板、六类相机运镜脚本及 Three.js 刚体镜头预演。

| [砚台书桌](models/writing-desk/README.md) | [可调置物架](models/shelf/README.md) |
| :--- | :--- |
| [![胡桃木书桌、深绿色嵌面与黄铜配件](models/writing-desk/preview/render/angle.png)](models/writing-desk/preview/render/angle.png) | [![四层橡木置物架](models/shelf/preview/render/angle.png)](models/shelf/preview/render/angle.png) |
| 1300 × 650 × 750 mm，54 个网格部件 | 架宽 600–1200 mm，2–6 层 |

[从源码启动预览](tools/examples/README.md) · [试播书桌推镜](tools/previs/README.md) · [了解六类运镜](shared/blender/README.md)

## 架构与交付流水线

```mermaid
flowchart TD
  subgraph Source["1. 单一可编辑源 (models/<id>/)"]
    Params["参数定义 params.json (design / web 作用域)"]
    BlendSrc["Blender 源 (build.py 或手工 .blend)"]
    ThreeSrc["Three.js 源 (three/index.ts 生成与装配)"]
    Params --> BlendSrc
    Params --> ThreeSrc
    BlendSrc -->|tools/export.py 导出零件或整模| Exports["预览资产 exports/*.glb (含 socket 安装点)"]
    Exports --> ThreeSrc
  end

  subgraph Build["2. 多目标构建与打包 (tools/)"]
    ThreeSrc -->|Vite 静态单件隔离打包| WebOut["单件网页 dist/<id>/web/ + 优化整模 <id>.glb"]
    BlendSrc -->|毫米缩放与应用修改器| PrintOut["打印网格 dist/<id>/*.stl"]
    WebOut -->|tools/render.py Cycles 棚拍| RenderOut["离线展示图 dist/<id>/render/*.png"]
    BlendSrc & WebOut -->|收齐依赖与 SHA-256 清单| VideoPkg["影片资产包 dist/<id>/video/<版本>/"]
  end

  subgraph Verify["3. 独立验收网关 (npm run check)"]
    Spec["独立验收标准 spec.json + 人工确认基准 preview/"]
    WebOut & PrintOut & RenderOut & VideoPkg --> Checker{"tools/check.mjs"}
    Spec --> Checker
    Checker -->|"包围盒公差 / 安装点标识 / glTF 预算"| Report["验收报告 test-results/<id>/"]
    Checker -->|"STL 回读壁厚与拓扑 / 网页与 Cycles 像素对比"| Report
  end

  subgraph Film["4. 短片三维协作 (对接 Video_creation)"]
    Templates["共享布景、日光灯组与六类运镜 (shared/blender/)"]
    Previs["Three.js 刚体镜头预演 (tools/previs/)"]
    VideoPkg & Templates --> FilmStage["Video_creation 片内冻结资产与镜头工程"]
    FilmStage -->|"只读提取相机投影与刚体运动"| Previs
  end
```

### Blender 与 Three.js 的协同分工

- **资产建模与配置器**：每个部件仅保留单一可编辑来源。自由曲面或设计期确定的规则形体以 Blender（`blender/build.py` 或 `.blend`）为源；需在浏览器内实时调参的几何以及基于 Empty 安装点（`instanceId` + `socketId`）的动态组合以 Three.js（`three/index.ts`）为源。两端统一采用米制场景单位（输入参数按毫米定义并在建模前换算一次）、AgX 色调映射与共享 `shared/studio.exr` 环境光，减少跨端色差，最终外观以各端独立基准复核。
- **短片资产与预演**：从同一模型导出自带资源的 `asset.blend` 与 `manifest.json`。影片端将资产包复制到片内版本目录，再追加室内布景、灯光和机位。六类 `bpy` 运镜脚本可直接驱动镜头。Three.js 预演页支持播放和逐帧检查，正式镜头修改与渲染由影片端负责。详见 [AGENTS.md](AGENTS.md)。

## 目录结构

```text
3D_Modelling/
├── AGENTS.md                 # 代理协作规范、建模导出协议、验收指标与同步边界
├── CLAUDE.md                 # Claude Code 入口（引入 AGENTS.md）
├── package.json              # Node 脚本与锁定依赖（Three.js、Vite、glTF Transform、Playwright）
├── tsconfig.json             # TypeScript 编译配置
├── vite.config.ts            # 共用预览器与 @models 别名配置
├── models/
│   ├── shelf/                # 混合建模样例：可调置物架（web / print / render / video）
│   └── writing-desk/         # Blender 脚本建模作品：砚台书桌（web / render / video）
├── viewer/                   # 多模型开发切换与单件交付共用的 Three.js 预览器
├── shared/
│   ├── studio.exr            # 两端共用的棚拍 HDRI 环境图（本地准备）
│   ├── views.json            # 网页截图与 Blender 渲染共用的标准相机视角
│   ├── load-glb.ts           # GLB 加载与解码封装
│   └── blender/              # 跨片复用的室内布景、日光灯组、相机预设与六类运镜脚本
├── tools/
│   ├── check.mjs             # 多目标全链路构建与自动化验收入口
│   ├── check/                # glTF 预算、单件网页隔离、截图对比与壁厚检查模块
│   ├── video/                # 影片资产打包、跨目录迁移与六类运镜回归测试
│   ├── previs/               # 从 Blender 提取刚体轨迹并生成离线 Three.js 预演页
│   └── *.py / *.mjs          # Blender 无头导出、包围盒校验、STL 回读与 Cycles 渲染脚本
├── dist/                     # [本地] 构建产出的单件网页、GLB、STL 与影片资产包（不入库）
└── test-results/             # [本地] 自动验收报告、差异对比图与调镜试验输出（不入库）
```

## 环境与安装

### 系统与硬件要求

- **操作系统**：支持 macOS 与主流 Linux 发行版（macOS 默认读取 `/Applications/Blender.app/Contents/MacOS/Blender`，Linux 或自定义路径通过环境变量 `BLENDER` 指定）。
- **硬件建议**：仅运行 `npm run dev` 浏览网页预览或 `npm run typecheck` 时，支持 WebGL 2 的集成显卡与 8 GB 内存即可；执行 `npm run check` 全量构建、Cycles 后台固定种子 CPU 渲染及预演导出时，建议使用 6 核以上 CPU 与 16 GB+ 内存。

### 从源码开始

```sh
npm ci
npm run typecheck
```

网页预览需要两份 GLB 和一张环境图。安装 Blender 5.3.1 后可在本机从源码生成这三个文件，详见[预览示例](tools/examples/README.md)。已有预览文件时可直接运行 `npm run dev`。

```sh
node tools/examples/prepare.mjs
npm run dev
```

两件模型各附网页与 Cycles 的正面、斜面基准图，供 `npm run check` 做像素比较。完成准备后可用 `node tools/previs/preview.mjs` 生成书桌推镜。运行 `npm run test:video` 使用仓库内的[三组样例参数](shared/blender/README.md)，无需另备影片工程。

### 基础依赖

- **Node.js**：推荐 22.12+。
- **Google Chrome**：供项目内锁定的 Playwright 以 `channel: "chrome"` 和开启沙箱模式执行网页加载校验、整模导出与视口截图对比。

可在启动前参考[环境变量示例](.env.example)指定 Blender 路径。依赖由 `package-lock.json` 锁定。`package.json` 的 `private: true` 用于防止将工程误发到 npm。

### Blender 与可选组件

仅运行 `npm run dev` 浏览已有模型与交互调参时无需安装 Blender；执行从源构建、打印校验、离线渲染或影片测试时需配置以下环境：

- **Blender**：两件样例的 [check_model.py](tools/check_model.py) 会严格核对 `spec.json` 中的版本号（均为 `5.3.1`）。macOS 默认读取 `/Applications/Blender.app/Contents/MacOS/Blender`，可通过环境变量 `BLENDER` 指定其他路径。
- **3D Print Toolbox 扩展（1.5+）**：在 Blender 用户偏好中启用，供 `print` 目标回读最终毫米 STL 并检查非流形边、自相交面与最小壁厚。
- **可选辅助工具**：
  - `STEP Importer` 扩展：需要导入外部 `.step` / `.stp` 参考几何时在 Blender 中启用。
  - **Blender MCP**：供编码代理只读检查 `.blend` 场景结构（通过 `uv tool install --python 3.13 'git+https://projects.blender.org/lab/blender_mcp.git#subdirectory=mcp'` 独立安装并配合 Blender `mcp` 扩展使用，不写入本项目依赖）。

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发预览器，支持切换全部模型、实时调参与下载当前配置 GLB |
| `npm run check` | 从源文件构建全部模型并执行全套目标验收及开发页往返切换测试 |
| `npm run check -- <id>` | 单独构建并验收指定模型（如 `shelf` 或 `writing-desk`），通过后原子更新 `dist/<id>/` |
| `npm run render -- <id>` | 基于已通过校验的 `dist/<id>/<id>.glb` 重新运行 Cycles 棚拍渲染并比对基准图 |
| `npm run typecheck` | 执行 TypeScript 类型检查（`tsc --noEmit`） |
| `npm run test:viewer` | 测试预览器异步乱序构建、失败回滚、安装点旋转与参数边界 |
| `npm run test:render` | 在置物架基准图的临时副本上测试渲染检查器的缺图、坏图、透明与色差拦截逻辑 |
| `npm run test:video` | 构建共享室内模板并回归测试六类相机运镜脚本（默认使用 `tools/video/fixtures/`） |

单件静态网页构建完成后，可在脱离项目源码的任意静态服务器上独立预览：

```bash
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/shelf/web
```

## 现有模型与共享模块

### 模型列表

| 模型 ID | 建模模式（`source`） | 交付目标（`targets`） | 说明 |
| --- | --- | --- | --- |
| [shelf](models/shelf/README.md) | `hybrid` | `web`、`print`、`render`、`video` | 可调置物架：Blender 生成倒角脚垫与安装点，Three.js 实时生成立柱与橡木层板（架宽 600–1200 mm、2–6 层） |
| [writing-desk](models/writing-desk/README.md) | `blender` | `web`、`render`、`video` | 砚台书桌：Blender `bpy` 脚本生成圆角胡桃木桌面、深绿书写嵌面、竖纹抽屉、黄铜配件与穿线孔 |

每个模型目录（`models/<id>/`）通过两份 JSON 解耦输入参数与独立验收标准：

- **`params.json`（参数输入）**：数组结构，声明 `key`、`type`、`unit`（毫米 `mm` 或角度 `deg`）、`default`、`min`/`max` 与 `scope`（`"design"` 仅构建期生效，`"web"` 自动在浏览器生成实时调参控件）。
- **`spec.json`（独立验收）**：声明 `source`（`blender` / `three` / `hybrid`）、锁定 `blender` 版本、`targets`（`web` / `print` / `render` / `video`）、尺寸公差 `toleranceMm`、零件与安装点位姿 `parts`、整模尺寸 `assembled` 以及各目标的预算或壁厚阈值（示例见 `models/shelf/spec.json`）。

### 短片共享模块与预演

- **室内与灯光模板**（[shared/blender/README.md](shared/blender/README.md)）：包含带格窗与资产槽位的 `room` 室内集合、三点色温 `daylight` 灯组，以及 35 mm / 50 mm 透视机位预设。
- **可编辑运镜脚本**（`shared/blender/motion/`）：提供 [dolly](shared/blender/motion/dolly/README.md)（推拉）、[slide](shared/blender/motion/slide/README.md)（固定朝向横移/升降）、[orbit](shared/blender/motion/orbit/README.md)（支点水平环绕）、[pan-tilt](shared/blender/motion/pan-tilt/README.md)（定点摇摄/俯仰）、[follow](shared/blender/motion/follow/README.md)（世界坐标偏移跟拍）与 [rack-focus](shared/blender/motion/rack-focus/README.md)（轴向双焦点切焦）。
- **Three.js 预演**（[书桌示例](tools/previs/README.md)）从 Blender 工程逐帧提取相机、对焦距离和刚体轨迹，生成可离线播放的网页。

## 版本控制与示例范围

- 版本库收录两件模型的建模源码、参数、通用工具、测试和八张基准图。GLB、STL、Blender 工程、环境图、打包网页与回归报告均在本地生成。
- `shared/license.txt` 说明 Blender 自带环境图的来源和许可，仅适用于相应环境图。
- 新模型的尺寸、程序纹理、预览图和测试输入都可能包含作品细节。生成的预演 HTML 内嵌几何与轨迹，请勿随日志上传。

## 常见问题

- **首次克隆后直接运行 `npm run dev`、`npm run check` 或 `npm run render` 提示缺少 GLB 或环境图**
  仓库收录了两件模型的建模脚本与八张基准图，但未直接收录二进制预览 GLB 与 HDRI 环境图。首次克隆后先执行 `npm ci`，安装 Blender `5.3.1` 后运行 `node tools/examples/prepare.mjs` 即可在本地从源码生成预览所需的两份 GLB 与 `shared/studio.exr`（详见 [tools/examples/README.md](tools/examples/README.md)），随后即可启动 `npm run dev`。
- **Playwright 执行报错找不到浏览器**
  项目的网页验收与整模自动导出固定配置 `channel: "chrome"` 与 `chromiumSandbox: true`，直接调用本机安装的正式版 Google Chrome，不使用 Playwright 自带 Chromium。请确认本机已安装 Google Chrome。
- **Blender 版本校验不通过或 `print` 目标壁厚检查异常**
  `tools/check_model.py` 会严格核对本机 Blender 版本与模型 `spec.json` 中的 `blender` 字段一致（当前两件样例均为 `5.3.1`）。此外，毫米 STL 回读验收依赖 Blender 中已启用的 `3D Print Toolbox` 扩展（1.5+）内部 `report.get()` 接口；升级 Blender 或扩展版本后，建议先运行 `npm run check -- shelf` 验证 `0.6 mm` / `2.0 mm` 布尔薄壁测试件检出正常。

## 许可

本项目采用 [MIT 许可证](LICENSE)。许可中的“软件”（Software）包括本仓库内的代码（含 Blender Python 脚本）、配置、文档、测试、砚台书桌与可调置物架的模型设计、参数、程序纹理及展示图。按本库脚本导出的模型中属于上述设计的部分也适用 MIT。

允许使用、修改、再分发和商业使用。复制全部或实质性部分时，请随副本保留版权声明和 MIT 许可声明。

许可范围限于项目作者有权授予的部分。Blender、第三方依赖及[棚拍环境图](shared/license.txt)沿用各自的许可。
