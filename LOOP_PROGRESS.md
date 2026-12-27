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

### 阶段三A + 四A + 五(Shader) · 建筑材质、空气透视与太湖石着色（完成于 2026-12-27 09:20 -06:00）
- **改动**:
  - `src/estate-panels.js`: 留听阁荧光绿玻璃调为沉润古绿玻璃 (`jade:[.17,.33,.27,.38]`)；浅浮雕屏门与裙板加入手擦漆面微光泽、雕刻深槽 AO 与相邻扇位色差。
  - `src/architecture.js`: 红灯笼丝绸色调改为沉稳暗红 (`0xa82a1a`) 并压低日间自发光。
  - `src/fired-clay.js`: 强化小青瓦窑变单瓦色差、瓦沟微苔与瓦当/滴水高光釉泽。
  - `src/lime.js`: 减弱粉墙程序化云斑，强化瓦檐垂直雨痕与墙脚返潮。
  - `src/atmosphere.js`: 晴昼空气透视去乳白雾（`mist.density` `.0041 -> .0024`，地平线略偏清冷蓝灰），拉大暖阳/冷天光对比（`sun.intensity 3.92->4.35`, `hemi 1.08->.94`），加深池水基色，微调阴影 bias。
  - `src/contact.js`: 轻提室内外自适应测光目标（`.111->.122`），微调晴昼暗部锚定与暖亮冷暗胶片曲线。
  - `src/mist.js`: 压低晴昼气溶胶雾纱（`.021->.012`）。
  - `src/rock-detail.js`: 强化太湖石暖灰阳面 vs 炭灰溶蚀暗腔对比、增强凹穴法线与湿润光泽带（含 `GARDEN_PEAK` 石英与水蚀沟纹）。
  - `.gitignore`: 忽略 `models/backup_lightcourt/`。
- **验证**:
  - 实拍 `iter_r10h_v34_day`（12 机位 1600×900）及 `dawn`/`dusk`/`rain`/`storm`（各 4 机位 1280×720），全部 0 blocked / 0 faults。
  - 目视确认：留听阁玻璃、红灯笼、远景通透度、晴昼对比度、四天候氛围与太湖石肌理均明显改善；`westGate22.jpg` 墙顶瓦檐阴影锯齿与 `rearRain.jpg` 门扇裙板重复仍待步骤 2 根治。
  - `node tests/timber-age.mjs` 退出码 0（39 组、8 变体通过）；注：`tests/walls.mjs` 是旧单园时期断言（硬编码西廊 22 根柱，未含三园扩建新增东廊/听雨轩柱，属历史测试脚本滞后，非本轮回归）。
- **下一步**: 步骤 2（裙板雕花轮换/镜像去重复、`westGate22` 锯齿阴影、`entryCourtyard` 检票台去对称、浮翠阁翼角核查）→ 步骤 3（Blender 太湖石几何重塑）。
