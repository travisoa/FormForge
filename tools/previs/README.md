# 书桌推镜预演

从 Blender 提取相机和刚体运动，生成一个可以离线播放、暂停和拖动定位的 Three.js 页面。这个例子在 48 帧内推进 400 mm，观察桌边、黄铜拉手与桌腿在画面中的位置。

先按[预览准备说明](../examples/README.md)安装依赖和 Blender 5.3.1。在仓库根目录执行。

```sh
node tools/examples/prepare.mjs
node tools/previs/preview.mjs
```

用支持 WebGL 2 的 Chrome 打开终端打印的 `index.html`。每次运行都新建 `test-results/previs-*/`，其中包含临时工程、GLB、相机采样与内嵌场景的网页。要比较不同推镜幅度，可以在 [desk.py](desk.py) 中修改 `distanceMm` 后再运行第二条命令。

也可运行 `node tools/previs/preview.mjs path/to/shot.blend` 读取自己信任的本地工程。只使用相对链接，确保所有依赖都存在。

- 透视相机，从第 1 帧开始，1280 × 720，固定焦距，指定景深对焦物体。
- 至少两个静态网格，另支持最多 12 个独立运动的刚体。灯光使用静态面光源。
- 预演只采样首帧几何与灯光，近似显示材质、景深与阴影。变形、动态材质和最终画质需在 Blender 复核。

页面不回写工程，预演数据保留在本地。
