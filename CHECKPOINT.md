# 检查点状态 (CHECKPOINT)

- **更新时间**: `2026-12-27 20:10:00 -06:00`
- **分支**: `photoreal-20261227`
- **终版锁版代码**: `1f9ba35`（含 Round 1–18 精修、Round 19 GPU 优化 `2170ddd` 与窗景/屋檐遮蔽重烘 `1f9ba35`；未推送远端 `main`）
- **常驻本地预览**: `http://127.0.0.1:4173/`（`vite preview` 守护进程运行中，HTTP 200）
- **最新交付产物**:
  - 工程分支与更新后 `.blend`/`.glb`（`models/{estate,garden_trees,limestone}.blend` & `public/models/{estate,garden_trees,limestone}.glb`）
  - 重烘光照资源：`public/light/shelter.volume`（`129,754 B`）与 6 天候 `public/light/garden*.webp`（72 组窗景探针）；保留原 8 组 × 9 分区 × 5 反弹三园高精度间接光体积（`sky`/`bounce`/`first-light`/`last-light`）
  - 离线单文件 HTML：`拙政园漫游-写实精修版.html`（`192,048,162 B`, SHA-256 `28195184706068F0BB4D933F1338600E33D8A24976D4B0D9DFAAE2BE31FFFAAC`）
  - 精简离线压缩包：`拙政园漫游-写实精修版-离线包.zip`（`101,187,136 B`, SHA-256 `79297AFF79F3724FDF379D9210FD806ADFD27B47249D58F065BE5B03701095B2`）
  - 交互式对照图库：`screens/comparison_r10h.html`
  - 报告文档：`REAL_PHOTO_COMPARISON_R10H.md`、`VERIFICATION_R10H.md`、`BENCHMARKS.md`、`LOOP_PROGRESS.md`、`REALISM_AUDIT.md`
- **终版性能（1920×1080 DPR=1，Round 19 `perf_r10h_v2_*`）**:
  - 晴昼: `43.52–60.01 FPS`（较 Round 18 `+0.21~+1.78 FPS`）
  - 烟雨: `37.79–59.67 FPS`（较基线 `+2.90~+7.22 FPS`）
  - 夜雨: `37.25–56.69 FPS`（较基线 `+2.86~+4.84 FPS`）
  - 控制台: `0 errors`, `0 warnings`
- **关键测试结果**: 全部验收 exit 0（`1,860/1,860` 导航、`192/192` 阴影、`7/7` 全六天候+逆向 `foot-tour` = `11.76 km / 113,729` 连续帧、`eyeErr: 2.22e-16`、`drift: ≤1.21e-13`、`estate-offline` 桌面+触控零错误零外链）
- **当前阻塞**: 无（未安装 `ffmpeg`，未生成 MP4 录像）
