# 检查点状态 (CHECKPOINT)

- **更新时间**: `2026-12-27 11:13:33 -06:00`
- **START_TIME**: `2026-12-27 08:36:22 -06:00`
- **DEADLINE**: `2026-12-27 18:36:22 -06:00`（已运行 ~2h 37m，剩余 ~7h 23m）
- **分支**: `photoreal-20261227`
- **稳定检查点**: Round 6（阴雨柔和层云 + `960×640` 水反射 + `640×428` 湿地反射 + 20 步体积光 + 40 张 5 天候扩检 + `sky-dome` 通过）
- **当前性能（1920×1080 DPR=1）**:
  - 晴昼: `44.26–60.00 FPS`（`rain22 51.03`、`westGate22 45.45`、`fanBench 46.29` 反超基线）
  - 烟雨: `39.21–60.00 FPS`（`redbridge 60.00`，较基线 +4.24~+7.55 FPS）
  - 夜雨: `38.15–59.81 FPS`（较基线 +3.86~+7.78 FPS）
- **已通过校验**: `lookout-audit --verge`, `borrowed`, `solar-casters --strict`, `solar-step` (MAE `0`), `sky-dome dome` (`drift 0`)
- **下一步（Round 7）**:
  1. 精查水岸微环境（`shallows.js`, `stonebridge.js`, `embankment.js`）、匾额金箔磨损与古建木作包浆（`inscriptions.js`, `timber-age.js`）。
  2. 尝试再优化低帧机位 `meadow22`/`westGate22`/`fanBench` 冲击晴昼 48–60、阴雨夜雨 40–60。
  3. 持续迭代至 ~16:30 进入最终构建、6 天候 `foot-tour` 实走、对照页与离线打包交付。
- **关键环境备忘**: `npm.cmd`、`D:\blender\blender.exe`、`tests/observe.mjs` 参数必须带 `=`、单卡 RTX 3070 GPU 任务严格串行。
