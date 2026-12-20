# 三维建模与交付完整流程

[返回流程概览](../README.md#架构与交付流水线)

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
