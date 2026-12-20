# 3D_Modelling 工作流与协作规范

开始任务前先阅读 [README.md](README.md) 及目标模型目录下的 `README.md`。跨模型分工、接口或验收标准变更时，同步更新本文档。

## 公开示例与工作文件

- 提交通用源码、参数、文档、测试以及书桌和置物架的八张基准图。基准图由人独立确认，回归测试不得自动更新。
- 本地生成的 GLB、Blender 工程、环境图、STL、内嵌场景的网页、调镜记录与影片资料均不提交。禁止嵌入密钥或私人数据。
- 新增文件先审查路径、内容与元数据，再更新白名单。逐项暂存并检查 `git diff --cached`，不要使用 `git add -f`。

## 模型来源与参数约定

- **单一可编辑来源**：每件作品独立存放在 `models/<id>/`（模型 ID 与资产文件名使用英文小写、数字和连字符），按 `spec.json` 的 `source` 区分构建模式：
  - `blender`：自由曲面或仅在设计期调参的规则形体，以手工 `.blend` 或 `blender/build.py` 为唯一源。
  - `three`：需在浏览器实时生成几何的模型，以 `three/index.ts` 为唯一源。
  - `hybrid`：精细零件在 Blender 生成并导出未压缩 `exports/*.glb`（本地构建），浏览器端布局与装配在 `three/index.ts` 实现。
  - 后续需交付精确 STEP 实体的精密加工零件，改以 `build123d` 或 `CadQuery`（OpenCascade）脚本为唯一源，同源导出 STEP 与展示网格。通过 Blender MCP 只读检查或试做的结构改动须回写对应源文件，后台脚本不覆盖手工源工程或 GUI 中已打开的文件。
- **参数与独立验收分离**：`params.json` 统一向两端提供参数定义（`scope: "design"` 仅构建期修改，`scope: "web"` 允许浏览器运行时覆盖但不回写源文件；尺寸默认 `> 0`，有符号偏移须显式声明 `min`，`step` 自 `min` 或 `default` 起算）。`spec.json` 与人工确认的 `preview/` 基准图独立维护，自动化检查不自动改写验收值或覆盖基准图。

## 建模、导出与前端隔离规范

- **单位、坐标系与色彩**：输入参数采用毫米（如 `widthMm`），生成几何前一次性换算为米；Blender 与 Three.js 场景均以 `1 单位 = 1 米` 建模。宽、深、高在 Blender 中对应 X、Y、Z（Z 向上、正面朝 `-Y`），在 Three.js 中对应 X、Z、Y（Y 向上、正面朝 `+Z`）。落地物件原点设在底面中心，可动件设在转轴中心。两端统一使用 AgX 色调映射（`THREE.AgXToneMapping`）、共享 `shared/studio.exr` 环境图与相同曝光值；glTF 不支持的程序化纹理节点须在导出网页版前烘焙为贴图。
- **Blender 无头调用**：标准后台任务统一使用 `-b --factory-startup --python-exit-code 1 -P`（读取已有 `.blend` 时在 `-P` 前传入工程路径）；依赖第三方扩展（如 `3D Print Toolbox`、`STEP Importer`）的任务在独立进程中省略 `--factory-startup`。初始化空白场景统一调用 `bpy.ops.wm.read_homefile(use_empty=True)`，**不得调用 `read_factory_settings`**（该函数会重置用户偏好并删除已安装扩展的本地依赖包）。脚本异常须直接抛错终止。
- **GLB 与 STL 导出**：`tools/export.py` 仅导出 `export` 集合或目标子集合。GLB 开启 `export_apply`、`export_yup`、`export_extras`，保留 Empty 安装点且中间文件不压缩；毫米 STL 按 `spec.json` 的 `print.parts` 开启 `apply_modifiers` 并设置 `global_scale=1000`、`use_scene_unit=False`。
- **安装点协议与整模导出**：预览与整模导出共用 `models/<id>/three/index.ts` 导出的 `ModelDef.build(params)`。装配时先按全局唯一的 `userData.instanceId` 定位零件实例，再在子树内匹配唯一的 `socketId` 并校验 `accepts` 类型（不按节点名称或遍历顺序猜测）；导出整模时仅复制模型根节点至独立场景调用 `GLTFExporter`。
- **预览器单件隔离与优化**：Vite 根目录为 `viewer/`（`@models` 指向 `models/`）。开发入口通过 `import.meta.glob` 发现全部模型并支持异步构建原子切换与失败回滚；单件交付动态生成仅静态导入目标模型的入口输出至 `dist/<id>/web/`，严禁混入其他模型代码或资产。交付 GLB 优化按 `web.mode` 区分：`interactive` 模式保留完整层级、安装点与 `extras`（禁用层级扁平化、节点合并与空节点清理），`display` 模式默认仅执行 `weld()` 无损顶点去重以保留 `instanceId` 验收结构。

## 构建、验收指标与命令

在项目根目录执行 `npm ci` 安装锁定依赖。纯源码副本按[示例](tools/examples/README.md)补齐预览文件后，用 `npm run dev` 启动开发预览。完整验收须使用 `spec.json` 声明的 Blender 精确版本与独立基准。Playwright 固定使用项目锁定版本与本机 Chrome（`channel: "chrome"`、`chromiumSandbox: true`）。

- **全量与单件验收（`npm run check [-- <id>]`）**：在临时目录从源完整构建，校验通过后原子更新 `dist/<id>/`，失败时返回非零退出码，保留上次通过的交付物并注明本轮未通过：
  - **几何与网页预算**：尺寸公差默认 `toleranceMm = 0.5 mm`；网页默认性能预算为单模型最终 GLB `≤ 5 MB`、三角面 `≤ 50 万`、单张贴图边长 `≤ 2048 px`（可在 `spec.json` 的 `web` 字段覆盖）；Playwright 视口截图与 `preview/` 基准比对（`pixelmatch` 差异上限 `0.1%`），并重载交付 GLB 逐一复核 `(instanceId, socketId)` 位姿。
  - **毫米 STL 回读打印验收**：针对 `dist/<id>/*.stl`（避免未应用布尔修改器漏报薄壁），在启用 `3D Print Toolbox` 的独立空白米制进程中以 `global_scale=0.001`、`use_scene_unit=False` 逐件导入激活，写入 `thickness_min = minWallMm / 1000`，读取 `print3d_toolbox.report.get()` 确保非流形边、自相交面、过薄面均为 `0` 且壳体数达标，并用 `bmesh` 复核法线朝外。
  - **Cycles 离线渲染校验（`npm run render -- <id>` / `npm run test:render`）**：基于已校验的完整 GLB 以固定种子渲染正视与斜视 PNG 至 `dist/<id>/render/`，与 `models/<id>/preview/render/` 独立基准比对（差异上限 `0.5%`，不得用网页截图替代 Blender 成图基准）。
- **分步调试**：可单独执行 `npm run typecheck`、`npm run test:viewer`、`npm run build:foot`、`npm run export:shelf`、`npm run bbox`；正式交付前须重新运行 `npm run check`。详见 [shelf](models/shelf/README.md) 与 [writing-desk](models/writing-desk/README.md) 说明。

## 短片三维协作

- **独立影片资产包（`video` 目标）**：输出至 `dist/<id>/video/<版本>/`（已存在版本仅校验复用，变更造型或构建输入时递增 `spec.video.version`）。包内生成 `asset.blend`（通过 `export` 集合暴露几何，打包贴图并清空嵌套外链与 `library_weak_reference` 确保包外零依赖）与 `manifest.json`（记录模型 ID、版本、源哈希、构建参数、Blender 版本及所有文件的 SHA-256），并在跨层级隔离目录验证独立链接。影片工程仅链接片内冻结副本，不直接外链本仓库。
- **共享模板与运镜回归**：`npm run test:video` 构建室内布景、日光灯组、机位预设并回归验证推拉、横移、环绕、摇摄、跟拍与切焦六类运镜脚本（默认使用 `tools/video/fixtures/` 示例参数，输出仅写本项目 `test-results/`，详见 [shared/blender/README.md](shared/blender/README.md)）。

### Three.js 镜头预演

- [预演示例](tools/previs/README.md)只读提取已保存的相机、刚体轨迹与静态场景。对复杂变形、动态灯光或特殊约束请用 Blender 原生预演。试验工程、轨迹和内嵌场景数据的 HTML 仅留在本地。
- 正式镜头按影片工程的约定管理。调镜方案经用户明确确认后，核对镜头号、基准版本与依赖哈希，才可在新版本目录中同步参数或正式出图。保留原版与确认记录。预演成功不能代替确认。
