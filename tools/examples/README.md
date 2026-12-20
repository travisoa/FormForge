# 从源码准备网页预览

示例使用置物架和书桌的参数和建模脚本。在仓库根目录安装锁定依赖，准备 Blender 5.3.1 后执行下列命令。首次预览只需本仓库、Node.js 与 Blender。

```sh
npm ci
# 非 macOS 或自定义安装位置，在当前终端设置可执行文件路径，例如
# export BLENDER=/opt/blender/blender
node tools/examples/prepare.mjs
npm run dev
```

打开终端显示的本地地址。选择「可调置物架」，将架宽改为 900 mm、层数改为 3，导出当前 GLB。切换到「砚台书桌」后，尺寸应为 1300 × 650 × 750 mm，调参面板隐藏。安装 Chrome 后还可运行 `npm run test:viewer` 检查加载、导出和切换回滚。

| 本地文件 | 获取方式 | 检查内容 |
| --- | --- | --- |
| `shared/studio.exr` | [studio.py](studio.py) 从 Blender 自带的环境图目录复制 | [来源与授权](../../shared/license.txt) |
| `models/shelf/exports/foot.glb` | [脚垫建模](../../models/shelf/blender/build.py)与 [导出](../export.py) | 40 × 40 × 30 mm，顶面安装点接受立柱 |
| `models/writing-desk/exports/writing-desk.glb` | [书桌建模](../../models/writing-desk/blender/build.py)与 [导出](../export.py) | 1300 × 650 × 750 mm，底面中心为原点 |

[prepare.mjs](prepare.mjs) 只补缺失项。已有文件只检查格式标识，遇到 LFS 指针或格式错误会停止。新建工程与导出中间件留在 `test-results/example-*/`，检查源文件和 GLB 回读尺寸后才复制到预览目录。修改建模脚本后请在新的源码副本里重新运行。

完整回归使用 `models/<id>/preview/` 与 `preview/render/` 随附的基准图。准备脚本只在本地补齐生成物，保留基准图不变。用[书桌预演](../previs/README.md)试播镜头，或按[安装说明](../../README.md#环境与安装)配置 Chrome 与打印扩展后运行 `npm run check`。
