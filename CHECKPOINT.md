# 检查点状态 (CHECKPOINT)

- **更新时间**: `2026-12-27 11:58:34 -06:00`
- **START_TIME**: `2026-12-27 08:36:22 -06:00`
- **DEADLINE**: `2026-12-27 18:36:22 -06:00`（已运行 ~3h 22m，剩余 ~6h 38m）
- **分支**: `photoreal-20261227`
- **稳定检查点**: Round 9（`estate-r10h-mid` 32 张审阅 + 植被/雨天/借景原图 + `foot-tour day` 31 站 `1,680.07 m` / `16,247` 帧 6m02s 全通过）
- **当前性能（1920×1080 DPR=1）**:
  - 晴昼: `44.25–60.00 FPS`
  - 烟雨: `38.22–60.00 FPS`
  - 夜雨: `38.47–60.01 FPS`（`redbridge` 夜雨锁死满帧 `60.01 FPS` / `17.0 ms`）
- **已通过校验**: `build`, `distribution`, `preview`, `scene-entry`, `acoustics`, `solar-casters` (desk+phone), `estate-check`, `lookout-audit`, `estate-survey` (1860/1860), `solar-step` (MAE `0`), `foot-tour day` (`1680.07 m`, 0 errors)
- **已知待根除问题**:
  - `rainLotus.jpg`（烟雨）与 `hallwater.jpg`（晨光）前景平静浅色水面存在约 5–7 px 水平细纹（已排除 `sin(11*q.y)` / `sin(22*q.x)`，待 Round 10 二分定位根因）。
- **下一步（Round 10）**:
  1. 精确定位并根除前景水面水平细纹（测试 `water` `mirrorDepth`/`airTarget`/`shadow`/`contact`）。
  2. 继续推进真实感打磨并规划其余 5 天候 `foot-tour`（每套约 6 分钟）与最终 36–48 组新旧对照图册、离线单文件版与压缩包。
- **关键环境备忘**: `npm.cmd`、`D:\blender\blender.exe`、`tests/observe.mjs` 参数必须带 `=`、单卡 RTX 3070 GPU 任务严格串行。
