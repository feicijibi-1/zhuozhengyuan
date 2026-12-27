# 检查点状态 (CHECKPOINT)

- **更新时间**: `2026-12-27 14:07:01 -06:00`
- **START_TIME**: `2026-12-27 08:36:22 -06:00`
- **DEADLINE**: `2026-12-27 18:36:22 -06:00`（已运行 ~5h 31m，剩余 ~4h 29m）
- **分支**: `photoreal-20261227`
- **稳定检查点**: Round 11（东园草坡域扭曲/土窝层次 + 屏门漆雕包浆/凹刻 AO + 前街青石板色差/磨损精修）
- **当前性能（1920×1080 DPR=1）**:
  - 晴昼: `43.26–60.00 FPS`
  - 烟雨: `37.88–59.61 FPS`（较基线 +3.25~+7.16 FPS）
  - 夜雨: `36.56–58.02 FPS`（较基线 +3.29~+5.99 FPS）
  - 控制台: `0 errors`, `0 warnings`
- **已通过校验**: `lookout-audit --verge`, `solar-casters --strict`, `sky-dome dome`, `water-depth`, `solar-step shadow_r10h_r11 --light=day`（峰值 MAE `0.00000226`）, `foot-tour day`（1,680.07 m / 16,247 帧）, Round 8 生产构建与 `estate-survey` (1,860/1,860)
- **当前视觉阻塞**: 无
- **下一步（Round 12）**:
  1. 执行全 6 天候 `solar-step`（剩余 `dawn`/`dusk`/`night`/`rain`/`storm` = 合计 192 组阴影稳定性校验）。
  2. 串行执行剩余 5 天候 `foot-tour` 连续实走（`dawn`/`dusk`/`night`/`rain`/`storm`，累计 ≥ 10.08 km），随后产出 48 组新旧同机位对照库、实景照片对照报告与最终离线打包交付。
- **关键环境备忘**: `npm.cmd`、`D:\blender\blender.exe`、`tests/observe.mjs` 参数必须带 `=`、单卡 RTX 3070 GPU 任务严格串行。
