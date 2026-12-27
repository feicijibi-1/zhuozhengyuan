# 检查点状态 (CHECKPOINT)

- **更新时间**: `2026-12-27 08:36:22 -06:00`
- **START_TIME**: `2026-12-27 08:36:22 -06:00`
- **DEADLINE**: `2026-12-27 18:36:22 -06:00`
- **分支**: `photoreal-20261227`
- **最近稳定提交**: `82768017bca167db218681733f356fa92b73ce91`
- **当前阶段**: 阶段一（建基准机位、采样 1080p 基准帧率、实景资料检索）
- **已完成**: 分支创建、环境核实、追踪文档建立
- **未完成/下一步**:
  1. 采集 `baseline_r10h_day`（48 机位）及 `dawn`/`dusk`/`rain`/`storm` 抽样截图
  2. 采集 1080p 7 机位帧率基准（day/rain/storm）
  3. 互联网检索真实拙政园资料，完成 `REALISM_AUDIT.md` 10 题与优先级排序
  4. 进入阶段二（植被真实性专项）
- **关键环境备忘**:
  - Blender 必须用 `D:\blender\blender.exe`（WindowsApps 版拒绝访问）
  - npm 必须用 `npm.cmd`（PowerShell 执行策略禁止 `npm.ps1`）
  - TripoSplat Python: `C:\清明上河图\_runtime\splatlab\Scripts\python.exe`
  - 单卡 RTX 3070 8GB，GPU 任务严格串行
