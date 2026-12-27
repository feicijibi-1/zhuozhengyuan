# 检查点状态 (CHECKPOINT)

- **更新时间**: `2026-12-27 16:46:33 -06:00`
- **DEADLINE**: `2026-12-27 18:36:22 -06:00`（继续精修中，当前剩余 ~1h 50m）
- **分支**: `photoreal-20261227`
- **最新检查点**: Round 15（留听阁古瓶绿玻璃反射修复 + 浮翠阁翼角 Blender 重建 + 叶片蜡质角质层天光 + 瓦面窑变 + 前景杜鹃与晴昼宫灯）
- **当前性能（1920×1080 DPR=1，Round 15）**:
  - 晴昼: `42.92–60.00 FPS`（`gate` 尾帧抖动收至 `33.5 ms`）
  - 烟雨: `37.28–58.81 FPS`（较基线 +2.52~+6.36 FPS）
  - 夜雨: `36.76–58.61 FPS`（较基线 +2.32~+6.58 FPS）
  - 控制台: `0 errors`, `0 warnings`
- **注意**: `拙政园漫游-写实精修版.html` 与 `screens/comparison_r10h.html` 仍对应 Round 14（`4f22972`）；后续 Round 16+ 完成所有视觉精修后统一重新打包与刷新 `final_r10h_*`、`estate-offline`、`foot-tour`！
- **已通过回归（Round 15）**: `estate-check --wear --paths`, `lookout-audit --verge`, `solar-casters --strict`, `sky-dome dome`, `water-depth`, `solar-step shadow_r10h_r15 --light=day`（峰值 MAE `0.00000452`）
- **下一步（Round 16）**:
  1. 继续围绕真实感打磨（如浮翠阁下层 `hip_edge` 角脊曲线与色泽、建筑粉墙/台基接缝微细节、水面浅底卵石与落叶/浮萍分布、远景北寺塔与天际空气层次）。
  2. 精修告一段落后重新导出最新 `拙政园漫游-写实精修版.html`、压缩包与最终对照图库并完成验收。
