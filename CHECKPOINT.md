# 检查点状态 (CHECKPOINT)

- **更新时间**: `2026-12-27 17:02:15 -06:00`
- **DEADLINE**: `2026-12-27 18:36:22 -06:00`（剩余约 1h 34m）
- **分支**: `photoreal-20261227`
- **最新检查点**: Round 16（浮翠阁舒展翼角 `climb_scale` 重建 + 枇杷园树皮 UV bug 修复与凹凸裂皮 + 曲桥旧青白石栏杆与驳岸水线返潮）
- **已通过回归（Round 16）**: `estate-check --wear --paths`, `lookout-audit --verge`, `solar-casters --strict`, `sky-dome dome`, `water-depth`, `solar-step shadow_r10h_r16 --light=day`（峰值 MAE `0`）
- **注意**: `拙政园漫游-写实精修版.html` 与 `screens/comparison_r10h.html` 仍对应 Round 14（`4f22972`），未包含 Round 15–16 精修；建议下一轮视剩余时间再精修 1 轮后统一重拍 `final_r10h_*`、重建离线包并完成最终验收！
- **下一步（Round 17）**:
  - 继续审视其他未深挖场景（如 `northGlass`、`rainGlass`、`north22`、`entryCourtyard` 门楣/石鼓、`fanBench`），或直接启动 Round 15–16 终版重拍、`build`、最新离线单文件 HTML + 压缩包与 `embedded`/`estate-offline` 验收。
