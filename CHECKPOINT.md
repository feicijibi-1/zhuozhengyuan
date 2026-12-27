# 检查点状态 (CHECKPOINT)

- **更新时间**: `2026-12-27 11:30:33 -06:00`
- **START_TIME**: `2026-12-27 08:36:22 -06:00`
- **DEADLINE**: `2026-12-27 18:36:22 -06:00`（已运行 ~2h 54m，剩余 ~7h 06m）
- **分支**: `photoreal-20261227`
- **稳定检查点**: Round 7（仿古黄铜五金 PBR + 晴昼油纸宫灯 + 柏枝过渡色 + 5-tap 交叉双边体积光 + 近景微材质验收）
- **当前性能（1920×1080 DPR=1）**:
  - 晴昼: `44.25–60.00 FPS`（`rain22 51.03`, `westGate22 45.45`, `redbridge 60.00`）
  - 烟雨: `38.22–60.00 FPS`（`redbridge 60.00`，`gate`/`meadow22`/`westGate22` 尾帧收敛至 66.7 ms）
  - 夜雨: `38.47–60.01 FPS`（全 7 机位创新高，`redbridge` 夜雨锁死 **60.01 FPS** / `17.0 ms`）
- **已通过校验**: `lookout-audit --verge`, `borrowed`, `solar-casters --strict`, `solar-step` (MAE `0`), `estate-gates`, `estate-check --wear --paths`
- **下一步（Round 8）**:
  1. 审阅剩余微环境、廊下、水岸与借景机位（`bridge`, `bridgeClay`, `rainLotus`, `wetland`, `gallerySeat`, `insideLan`, `sand22`, `eastPond22`, `borrow22`, `tower`）。
  2. 精修发现的细节瑕疵（如北寺塔远景空气透视、雨滴荷叶水珠、池岸细石落叶、廊凳木作包浆）。
  3. 持续迭代至 ~16:30 进入最终构建、6 天候 `foot-tour` 实走、对照页与离线打包交付。
- **关键环境备忘**: `npm.cmd`、`D:\blender\blender.exe`、`tests/observe.mjs` 参数必须带 `=`、单卡 RTX 3070 GPU 任务严格串行。
