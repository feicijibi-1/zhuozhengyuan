# 检查点状态 (CHECKPOINT)

- **更新时间**: `2026-12-27 10:38:49 -06:00`
- **START_TIME**: `2026-12-27 08:36:22 -06:00`
- **DEADLINE**: `2026-12-27 18:36:22 -06:00`（已运行 ~2h 02m，剩余 ~7h 58m）
- **分支**: `photoreal-20261227`
- **稳定检查点**: Round 3（`garden_trees.glb` 树皮贴图重建 + 树冠/半影/SSAO 优化 + 芭蕉/荷花/枇杷/草坡/红木/灯晕精修）
- **当前性能（1920×1080 DPR=1）**:
  - 晴昼: `42.66–60.00 FPS`（最差帧 17.2–66.6 ms）
  - 烟雨: `37.15–58.81 FPS`（较基线 +2.19~+6.36 FPS）
  - 夜雨: `36.56–58.21 FPS`（较基线 +2.38~+6.18 FPS）
- **已通过校验**: `lookout-audit --verge`, `borrowed`, `solar-casters --strict`, `solar-step` (MAE 2.26e-6), `estate-check --wear --paths`, `estate-eye-cpu`, `acoustics`
- **已知备注**:
  - `tests/trails.mjs:95` 探针 `(-37.8047, 12.6160)` 撞既有 `bamboo(-37.5, 13)`；`tests/walls.mjs` / `tests/clearance.mjs` 亦为旧单园硬编码断言。
  - `tests/distribution.mjs` 需待最终 `npm.cmd run build` 更新 `dist/` 后复测。
- **下一步（Round 4）**:
  1. 排查 `water.onBeforeRender` 反射通道内可安全隐藏的亚像素/内陆地面网格，冲刺晴昼 50–60 FPS。
  2. 精查剩余 8 个重点机位（`loftSide`, `woodLiu`, `fanBench`, `stonework`, `lanPost`, `hallwater`, `westGate22`, `redbridge`）。
  3. 精修东北街/正门铺地磨损、倒影楼竹屏包浆、树根/东园草坡林下过渡。
  4. 持续迭代至 ~16:30 进入最终构建、全动线 6 天候 `foot-tour` 与离线打包交付。
- **关键环境备忘**:
  - Blender: `D:\blender\blender.exe`
  - npm: `npm.cmd`
  - `tests/observe.mjs` 参数必须带 `=`（如 `--only=... --light=... --width=... --height=... --dpr=... --seconds=...`）
  - 单卡 RTX 3070 8GB，GPU 任务严格串行
