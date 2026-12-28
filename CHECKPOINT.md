# 检查点状态 (CHECKPOINT)

- **更新时间**: `2026-12-27 18:05:50 -06:00`
- **DEADLINE**: `2026-12-27 18:36:22 -06:00`
- **分支**: `photoreal-20261227`
- **终版锁版代码**: `39609f4`（包含 Round 1–17 全部视觉精修与 Blender 模型重建，Round 18 完成全量重拍、验收、离线打包与文档同步；未推送远端 `main`）
- **最新交付产物**:
  - 工程分支与更新后 `.blend`/`.glb`（`models/{estate,garden_trees,limestone}.blend` & `public/models/{estate,garden_trees,limestone}.glb`）
  - 离线单文件 HTML：`拙政园漫游-写实精修版.html`（`191,897,373 B`, SHA-256 `c1590dd11575bdc2dd1e23a0f4a0a79cb784ea07fe43b4a20bbeff3bcc6dacd4`）
  - 精简离线压缩包：`拙政园漫游-写实精修版-离线包.zip`（见 `VERIFICATION_R10H.md` 附录）
  - 交互式对照图库：`screens/comparison_r10h.html`（基于 `39609f4` 刷新：昼间 48 组、四天候 32 组、夜色 8 张、植被 12 张、建筑 12 张）
  - 报告文档：`REAL_PHOTO_COMPARISON_R10H.md`、`VERIFICATION_R10H.md`、`BENCHMARKS.md`、`LOOP_PROGRESS.md`、`REALISM_AUDIT.md`
- **终版性能（1920×1080 DPR=1，Round 18）**:
  - 晴昼: `41.92–59.80 FPS`
  - 烟雨: `35.17–52.65 FPS`（较基线 +0.20~+2.92 FPS）
  - 夜雨: `36.68–57.21 FPS`（较基线 +1.58~+5.18 FPS）
  - 控制台: `0 errors`, `0 warnings`
- **关键测试结果**: 全部发布与离线验收 exit 0（`1,860/1,860` 导航、`192/192` 阴影、`15.12 km / 146,223` 帧实走、`estate-offline` 桌面+触控零错误零外链）
- **当前阻塞**: 无（未安装 `ffmpeg`，未生成 MP4 录像）
