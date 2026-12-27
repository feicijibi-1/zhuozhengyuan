# 10 小时自主迭代进度日志 (LOOP_PROGRESS)

- **分支**: `photoreal-20261227`
- **基线提交**: `82768017bca167db218681733f356fa92b73ce91`
- **START_TIME**: `2026-12-27 08:36:22 -06:00`
- **DEADLINE**: `2026-12-27 18:36:22 -06:00`

## 迭代记录

### 阶段一 · 基线建立与诊断（启动于 2026-12-27 08:36:22 -06:00）
- **已完成**:
  - 核实 Git 工作区干净，创建分支 `photoreal-20261227`。
  - 核实工具链：Node v24.24.0、`npm.cmd` 11.21.3、Blender 5.3.1（`D:\blender\blender.exe`）、RTX 3070 Laptop 8192 MiB、C 盘可用 95.78 GB、TripoSplat 环境位于 `C:\清明上河图\_runtime\splatlab`。
  - 初步目视 `screens/gardenBook22/` 7 张既有截图，形成初始视觉诊断。
### 阶段二 · 植被真实性与自然生态（完成于 2026-12-27 08:59 -06:00）
- **改动**:
  - `src/tree-assets.js`: 修复 `ridge.jpg` 树干 Alpha 溶解点阵噪点（跳过不透明树皮的 `dissolveBranches`，按树整档取整 LOD 避免 z-fight 与噪点）；加入树冠质心径向体积法线 (`vCrown`) 与冠内自遮蔽 (`canopyAO`)，微调绿叶饱和度与背光透光次表面散射。
  - `src/leaf-surface.js`: 将 `bananaNear.jpg` 芭蕉叶从亮黄绿拉向沉润江南翠绿，减弱斜向规则法线波纹。
  - `src/wind.js`: 升级为双非共线行进阵风波 + 涡流包络，消除全园同频摇晃。
  - `src/terrain.js`: 为东园草坡材质注入世界空间多尺度枯草/青苔/冷暖色块与微颗粒着色，打破 3.7m 平铺感。
  - `tools/garden_trees.py` + `models/garden_trees.blend` + `public/models/garden_trees.glb`: 柔和化露根入土曲线（7 根贴土渐消），提高 `Pine` 主干与大枝样条细分（`samples=4`），重新通过 Blender 5.3.1 导出（47.81 MB）。
- **验证**:
  - 目视对照 `iter_r10h_v1` / `v2a` / `v2b` vs `baseline_r10h_day`：`ridge.jpg` 古松点阵彻底消失、根部贴地自然很多、松枝更顺滑；`bananaNear.jpg` 色相与叶脉大幅自然化；`meadow22.jpg` 草坡打破绿毯重复感；树冠立体层次明显提升。
  - `tests/solar-casters.mjs --strict`: 495 株树全部通过（0 changed/duplicates/badPairs）。
  - `tests/solar-step.mjs shadow_r10h_v2`: 32 处晴昼机位全部通过，最大通道差 0.0000023。
  - 1080p 晴昼 7 机位：`41.53–60.00 FPS`（较基线 -2.6 至 -3.1 FPS，处于正常范围；将在阶段八整体优化拉回 50–60 FPS）。
- **下一步**: 阶段三（建筑、屋顶、木作、粉墙、留听阁玻璃与红灯笼）。
