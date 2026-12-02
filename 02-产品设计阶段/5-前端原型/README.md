# FuWrite · 前端可交互原型（Web Demo）

> 本目录是 `02-产品设计阶段` 交付的高保真纯 Web 交互原型，用于评审确认视觉双模、物理微动效、微音效及 4 大模块全链路交互，并作为 `03-产品开发阶段` 的直接交互与代码参考资产。

## 快速启动

```bash
npm install
npm run dev
# 打开 http://127.0.0.1:5173/
```

生产构建校验：

```bash
npm run build
```

## 交接至 `03-产品开发阶段/Raw/` 提示

- 拷贝本目录时建议**跳过 `node_modules/` 和 `dist/`**，仅保留源码、`package.json`、`design-system/`、`MOTION_SPEC.md` 与本说明；
- 顶部 `28px` 仿 macOS 菜单栏左侧的「演示态 / 深色浅色切换」仅用于 Web 评审切换场景，进入原生 macOS 开发时保留右侧**极简小毛笔状态栏图标**与下拉菜单（`输入灵感 / 打开主窗口 / 退出`），主窗口本身保持 100% 零调试杂质；
- 可直接复用的核心模块：
  - `src/types/domain.ts`（对齐四模块 SSOT 字段清单）
  - `src/index.css`（浅色极简 / 深邃石墨暗色双模 Token、同心圆角、跨行闭合高亮、毛玻璃聚光灯）
  - `src/utils/graph.ts`（拓扑阅读序、图谱指纹、本地关键词匹配）
  - `src/utils/sound.ts`（Web Audio 纯代码微音效）
  - `design-system/fuwrite/MASTER.md` & `MOTION_SPEC.md`（V1.1 视觉双模设计系统、页面级防挤压红线、物理弹簧与微音效规格）
