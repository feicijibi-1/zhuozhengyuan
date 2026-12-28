# 10 小时自主迭代进度日志 (LOOP_PROGRESS)

- **分支**: `photoreal-20261227`
- **基线提交**: `82768017bca167db218681733f356fa92b73ce91`
- **START_TIME**: `2026-12-27 08:36:22 -06:00`
- **DEADLINE**: `2026-12-27 18:36:22 -06:00`

## 迭代记录

### 阶段一 · 基线建立与诊断（启动于 2026-12-27 08:36:22 -06:00）
- **已完成**:
  - 核实 Git 工作区干净，创建分支 `photoreal-20261227`。
  - 核实工具链：Node v24.24.0、`npm.cmd` 11.21.3、Blender 5.3.1（`D:\blender\blender.exe`）、RTX 3070 Laptop 8192 MiB、C 盘可用 95.78 GB、TripoSplat 环境位于 `C:\清明上河图\_runtime\splatlab`。
  - 初步目视 `screens/gardenBook22/` 7 张既有截图，形成初始视觉诊断。
### 阶段二 · 植被真实性与自然生态（完成于 2026-12-27 08:59 -06:00）
- **改动**:
  - `src/tree-assets.js`: 修复 `ridge.jpg` 树干 Alpha 溶解点阵噪点（跳过不透明树皮的 `dissolveBranches`，按树整档取整 LOD 避免 z-fight 与噪点）；加入树冠质心径向体积法线 (`vCrown`) 与冠内自遮蔽 (`canopyAO`)，微调绿叶饱和度与背光透光次表面散射。
  - `src/leaf-surface.js`: 将 `bananaNear.jpg` 芭蕉叶从亮黄绿拉向沉润江南翠绿，减弱斜向规则法线波纹。
  - `src/wind.js`: 升级为双非共线行进阵风波 + 涡流包络，消除全园同频摇晃。
  - `src/terrain.js`: 为东园草坡材质注入世界空间多尺度枯草/青苔/冷暖色块与微颗粒着色，打破 3.7m 平铺感。
  - `tools/garden_trees.py` + `models/garden_trees.blend` + `public/models/garden_trees.glb`: 柔和化露根入土曲线（7 根贴土渐消），提高 `Pine` 主干与大枝样条细分（`samples=4`），重新通过 Blender 5.3.1 导出（47.81 MB）。
- **验证**:
  - 目视对照 `iter_r10h_v1` / `v2a` / `v2b` vs `baseline_r10h_day`：`ridge.jpg` 古松点阵彻底消失、根部贴地自然很多、松枝更顺滑；`bananaNear.jpg` 色相与叶脉大幅自然化；`meadow22.jpg` 草坡打破绿毯重复感；树冠立体层次明显提升。
  - `tests/solar-casters.mjs --strict`: 495 株树全部通过（0 changed/duplicates/badPairs）。
  - `tests/solar-step.mjs shadow_r10h_v2`: 32 处晴昼机位全部通过，最大通道差 0.0000023。
  - 1080p 晴昼 7 机位：`41.53–60.00 FPS`（较基线 -2.6 至 -3.1 FPS，处于正常范围；将在阶段八整体优化拉回 50–60 FPS）。
- **下一步**: 阶段三（建筑、屋顶、木作、粉墙、留听阁玻璃与红灯笼）。

### 阶段三A + 四A + 五(Shader) · 建筑材质、空气透视与太湖石着色（完成于 2026-12-27 09:20 -06:00）
- **改动**:
  - `src/estate-panels.js`: 留听阁荧光绿玻璃调为沉润古绿玻璃 (`jade:[.17,.33,.27,.38]`)；浅浮雕屏门与裙板加入手擦漆面微光泽、雕刻深槽 AO 与相邻扇位色差。
  - `src/architecture.js`: 红灯笼丝绸色调改为沉稳暗红 (`0xa82a1a`) 并压低日间自发光。
  - `src/fired-clay.js`: 强化小青瓦窑变单瓦色差、瓦沟微苔与瓦当/滴水高光釉泽。
  - `src/lime.js`: 减弱粉墙程序化云斑，强化瓦檐垂直雨痕与墙脚返潮。
  - `src/atmosphere.js`: 晴昼空气透视去乳白雾（`mist.density` `.0041 -> .0024`，地平线略偏清冷蓝灰），拉大暖阳/冷天光对比（`sun.intensity 3.92->4.35`, `hemi 1.08->.94`），加深池水基色，微调阴影 bias。
  - `src/contact.js`: 轻提室内外自适应测光目标（`.111->.122`），微调晴昼暗部锚定与暖亮冷暗胶片曲线。
  - `src/mist.js`: 压低晴昼气溶胶雾纱（`.021->.012`）。
  - `src/rock-detail.js`: 强化太湖石暖灰阳面 vs 炭灰溶蚀暗腔对比、增强凹穴法线与湿润光泽带（含 `GARDEN_PEAK` 石英与水蚀沟纹）。
  - `.gitignore`: 忽略 `models/backup_lightcourt/`。
- **验证**:
  - 实拍 `iter_r10h_v34_day`（12 机位 1600×900）及 `dawn`/`dusk`/`rain`/`storm`（各 4 机位 1280×720），全部 0 blocked / 0 faults。
  - 目视确认：留听阁玻璃、红灯笼、远景通透度、晴昼对比度、四天候氛围与太湖石肌理均明显改善；`westGate22.jpg` 墙顶瓦檐阴影锯齿与 `rearRain.jpg` 门扇裙板重复仍待步骤 2 根治。
  - `node tests/timber-age.mjs` 退出码 0（39 组、8 变体通过）；注：`tests/walls.mjs` 是旧单园时期断言（硬编码西廊 22 根柱，未含三园扩建新增东廊/听雨轩柱，属历史测试脚本滞后，非本轮回归）。
- **下一步**: 步骤 2（裙板雕花轮换/镜像去重复、`westGate22` 锯齿阴影、`entryCourtyard` 检票台去对称、浮翠阁翼角核查）→ 步骤 3（Blender 太湖石几何重塑）。

### 阶段三深化 + 五A · 裙板去重复、阴影锯齿柔化、Blender 太湖石重塑（完成于 2026-12-27 09:27 -06:00）
- **改动**:
  - `src/estate-panels.js`: 在同类裙板（`flower`/`orchid`/`garden`/`landscape`）内按扇位哈希轮换 6 款图样并交替水平翻转 UV，消除 `rearRain.jpg` 连续门扇完全克隆感。
  - `src/penumbra.js`: 将最小 PCF 阴影采样半径从 `1.19` 扩至 `1.68`（上限 `2.85`），柔化 `westGate22.jpg` 斜射瓦檐在白粉墙上的锯齿阴影。
  - `tools/limestone.py` + `models/limestone.blend` + `public/models/limestone.glb`: 缩小 `smooth_union` 圆角半径（`.126/.097 -> .074/.062`，峰石 `.082 -> .052`），加深喀斯特溶蚀凹槽与纵向褶皱，平滑次数 3→2 保留锐利断棱，面数 `Ledge 1400 / Peak 6800`；导出 851,392 字节，全 12 块石体闭合无自交（峰石孔洞 13/13/13/15）。
- **验证**:
  - `node tests/observe.mjs iter_r10h_v5a`：12 机位全部通过（0 blocked, 0 faults）。
  - `node tests/stone-bed.mjs stone_r10h`：4,197 件石体（2,044,320 面）全通过，`ground 1485 / submerged 2712 / bed hits 2712 / shelf 0 / air 0`；假山 177 块、`miss: 0`。
  - 目视确认：`rearRain.jpg` 门扇裙板花卉各异且朝向自然；`westGate22.jpg` 锯齿阴影大幅柔化；`stonework.jpg`/`eastbend.jpg`/`hallwater.jpg` 太湖石与驳岸石棱面更锐利、孔穴深邃、水岸石色与倒影衔接扎实。
- **下一步**: 交回阶段复审，推进步骤：池塘水体静水/风纹分区与青石板铺装精修 → 入口前庭细节 → TripoSplat 评估 → 空间布局复核 → 1080p 性能优化（28M 三角面与湿地反射瓶颈）与全动线验收。

### 阶段五B · 池塘静风分区、青石铺地与石桌精修（完成于 2026-12-27 09:33 -06:00）
- **改动**:
  - `src/atmosphere.js`: 水面加入低频平静斑块 (`calmPatch`)，加大岸边/岛侧遮蔽对波纹的压制（`1.-.74*cover`）与湿润暗带，强化“檐下静镜、池心微澜”对比。
  - `src/paving.js`: 适度拓宽单块青石板明暗与冷暖微差（`warm: ±0.043`, `light: 0.80–1.14`），打破室内外铺装展厅瓷砖感。
  - `src/estate-forecourt.js`: 轻度加深灰缝与墙脚接地阴影对比。
  - `src/loquat.js`: 收敛石桌石凳过花的大理石纹对比，加入底部接地暗部与轻度青苔过渡。
- **验证**:
  - `node tests/observe.mjs iter_r10h_v5b`: 9 机位全部通过（0 blocked / 0 faults）。
  - `node tests/water-depth.mjs water_r10h`: 7 水岸视角全通过，P95 几何误差 `0.024–0.473 mm`。
  - 目视确认：`hallwater.jpg` 水面静水镜面区与开阔波纹对照自然；`rearRain.jpg` 青石板色阶温润丰富；`bench22.jpg` 石桌石凳接地更稳重。
- **下一步**: 阶段三C（浮翠阁翼角核修与正门细节验证）→ 阶段六（TripoSplat RTX 3070 实测评估）→ 阶段七（东园生态与空间验收）。

### 阶段三C · 浮翠阁翼角收柔与正门检票台去机械对称（完成于 2026-12-27 09:38 -06:00）
- **改动**:
  - `tools/estate.py` + `models/estate.blend` + `public/models/estate.glb`: 收柔浮翠阁上下双层八角翼角起翘 (`sweep: .416 -> .325`, `.678 -> .515`)，重导 GLB 16,432,756 字节。
  - `src/estate-arrival.js`: 打破正门左右检票台镜面对称（微调刷卡机、导览折页偏移与竖板色阶轮换，不改碰撞体）。
- **验证**:
  - `node tests/observe.mjs iter_r10h_v3c`: 4 机位全通过（0 blocked / 0 faults）。
  - `node tests/estate-layout.mjs` 与 `node tests/estate-gates.mjs`: 全部通过（21 新目标、14 建筑、21 内门、46 树、217,764 面）。
  - 目视确认：`loftSide.jpg` 双层翼角轮廓更舒展自然；`entryCourtyard.jpg` 检票台轻微非对称且铺地石板色阶更真实。
- **下一步**: 阶段六（TripoSplat RTX 3070 实测评估）。

### 阶段六 · TripoSplat 高斯泼溅实测评估（完成于 2026-12-27 09:42 -06:00）
- 复核 `xiuyun.splat`（32,768 点，1.00 MiB，RTX 3070 推理 88.31s / 峰值显存 3,008.2 MiB，基于本地 Blender `view0.png` 渲染输入）。
- `tests/splat-rock.mjs 32768`: 轮廓 IoU `[77.9%, 74.9%, 77.8%, 73.3%]`。
- 浏览器同景对照（`screens/iter_r10h_splat/`）：单图高斯版发雾偏平滑塑胶感、无法接收动态日光阴影与雨夜照明。决策：**保留精修可碰撞网格为主，高斯泼溅仅保留可选实验试样**。

### 阶段七修复 + 第二轮精修 + 阶段八A/B 性能优化（完成于 2026-12-27 10:08 -06:00）
- **碰撞回归根治**: 查明阶段二调整 `garden_trees.py` 根部几何改变了 `StemClearance` 轮廓，导致 `lookout-audit.mjs --verge` 在 `(179.25, -30.2)` 阻塞。恢复 `8276801` 精确 `garden_trees.blend`/`.glb` 几何（保留全部树冠体积法线/SSS/抗点阵/双阵风/草坡着色升级），保留 `bark_tile` 纹理对比度增强代码。
- **材质精修**: `src/groundcover.js` 深化树下湿土/青苔对比；`src/patina.js` 增强窗玻璃 Fresnel 倒影；`src/bamboo.js` 强化竹青蜡质微光与白粉节环；`src/lotus.js` 柔和荷叶色相。
- **1080p 零损性能优化**:
  - `src/tree-assets.js` & `src/pavement-mirror.js`: 池水倒影单 LOD（近 1 / 远 2）、湿地模糊倒影强制 `LOD 2` 且剔除 `林下 · ` 与 `lotus-`，桌面轻微转头 <34ms 复用湿地反射。
  - `src/contact.js`: SSAO 改为 `0.67×` 分辨率配合全分辨率双边保边上采样；`src/penumbra.js`: 最小 PCF 半径回缩至 `1.24`。
- **验证**:
  - `tests/lookout-audit.mjs --verge`: **PASS**（67,542 地被 0 悬浮、341 入口 / 154 点 / 0 阻塞）。
  - `tests/borrowed.mjs`: **PASS**（北寺塔借景完整）。
  - `tests/solar-casters.mjs --strict`（桌面 + `--phone`）: **PASS**（495 树 0 异常）。
  - 1080p 烟雨/夜雨全 7 机位提速 **+1.1 至 +5.6 FPS**（砍掉 **4.1–5.2M 三角面/帧**）；晴昼 `41.47–60.00 FPS`。
- **下一步**: 全套验证（`estate-eye-cpu`、`acoustics`、`distribution`、`solar-step`）→ 阶段八C 生产构建与对照页 → 终极 6 天候 `foot-tour` 实走与离线打包。

## Round 3（2026-12-27 10:14 – 10:38）
- **核心改动**:
  - 仅更新 `tools/garden_trees.py` 的 `bark_tile()` 贴图对比度并重建 `models/garden_trees.blend` / `public/models/garden_trees.glb`（49,925,768 bytes，39s，零几何变更）。
  - `src/tree-assets.js`：将 `vCrown` 计算移至顶点着色器，补全 `mat3(modelMatrix*instanceMatrix)` 实例旋转，合并片元多余 `normalize()`。
  - `src/penumbra.js`：半影 `width` 由 `0.0072` 收敛至 `0.0058`（上限 `2.46`）。
  - `src/contact.js`：SSAO 采样由 24 降至 16，等强度缩放 `.087→.1305`。
  - `src/plantain.js`、`src/leaf-surface.js`：枯鞘褪为风化灰褐，柔和强光芭蕉侧脉条纹。
  - `src/lotus.js`：荷花粉尖与背光散射收敛自然。
  - `src/loquat.js`：修复 `sway()` 覆盖 `onBeforeCompile`，为枇杷老皮添加裂纹/皮孔/根际苔藓着色，微调果皮色泽。
  - `src/terrain.js`、`src/accents.js`、`src/lanterns.js`：强化东园草坡多尺度色温明暗、增强红木桌面髹蜡柔和反光、收敛小飞虹夜间山墙灯晕。
- **验证证据**:
  - `lookout-audit.mjs --verge`、`solar-casters.mjs --strict`、`borrowed.mjs`、`estate-check.mjs --wear --paths` 均 exit 0。
  - `solar-step.mjs shadow_r10h_r3b`：32 机位峰值每通道 MAE `0.000002`，`>12/255` 占比 `0`。
  - 确诊 `tests/trails.mjs:95` 探针 `(-37.8047, 12.6160)` 撞到既有 `bamboo(-37.5, 13)` 竹竿（非本轮回归）。
  - 1080p DPR=1 7 机位：`day 42.66–60.00 FPS`，`rain 37.15–58.81 FPS`（+2.2~6.4 vs 基线），`storm 36.56–58.21 FPS`（+2.4~6.2 vs 基线）。
  - 已目视核验 `perf_r10h_r3a_day`（14 晴昼原图 + `laneShops`/`marbleLan`/`furongRound`/`isle22`）、`iter_r10h_r3a_{dawn,dusk,night,rain,storm}` 5 天候联系表、`iter_r10h_r3b_{day,night,storm}` 对照原图。
- **下一轮方向**: Round 4 平面水反射微米网格安全剔除冲刺晴昼 50–60 FPS + 精查剩余 8 个重点机位 + 铺装/竹屏/树根林下地被精修。

## Round 4（2026-12-27 10:38 – 10:48）
- **核心改动**:
  - Round 4A：`src/atmosphere.js` 平面水反射隐藏 `园路 · 细草与落叶`/`背风水湾 · 浮萍`/`荷梗 · 弯月水线`（`try/finally` 恢复）；`src/pavement-mirror.js` 同步隐藏上述网格及 `临水菖蒲`；`src/tree-assets.js` 水反射 LOD 阈值 `dist>16 → dist>12`。
  - Round 4B：`src/estate-forecourt.js` 增强街巷与正门广场青石方砖矿色差、宽尺度磨损、缝隙深度与墙脚苔痕；`src/estate-panels.js` 增加竹屏纵向油润包浆与每扇冷暖微差；`src/groundcover.js` 增强树根/台基接触暗部（`exposure.a .56→.66`, `exposure.r .13→.20`）。
- **验证证据**:
  - `lookout-audit.mjs --verge`、`borrowed.mjs`、`solar-casters.mjs --strict`、`solar-step.mjs shadow_r10h_r4`（MAE `0`，`>12/255: 0`）、`estate-check.mjs --wear --paths` 全绿 exit 0。
  - 逐图审阅全部剩余 8 个重点晴昼机位 + Round 4A 6 张倒影对照 + Round 4B 6 张精修原图（0 缺漏、0 阻挡）。
  - `perf_r10h_r4a` 1080p：再砍 100–355k tris/帧，`fanBench` 晴昼最差帧 `50.0→33.5 ms`、夜雨 `66.4→50.3 ms`；确诊剩余瓶颈为距 60 Hz 仅差 2–4 ms 的像素/通道开销。
- **下一轮方向**: Round 5 覆盖其余 10+ 导览点（香洲/秫香馆/天泉亭/玲珑馆/沧浪亭/宜两亭/塔影亭/海棠春坞/枇杷园/盆景园等）视觉精检 + 精确剖析 2–4 ms 渲染通道冲击 1080p 晴昼 50–60 FPS。

## Round 5（2026-12-27 10:50 – 11:00）
- **核心改动**:
  - Round 5A：`src/atmosphere.js` 平面水反射 `1536×1024 → 1152×768`（像素减 43.75%）；`src/tree-assets.js` 顶点着色器复用 `mat3 basis` 避免重复 `mat4*mat4`；`src/contact.js` 双边 SSAO `0.67 → 0.58`。
  - Round 5B：`tools/estate.py` 柔化天泉亭（`.443/.491→.340/.370`）与塔影亭（`.608→.455`）陡直翼角，重建 `models/estate.blend` & `public/models/estate.glb`（16.43 MB，40s）；`src/joinery.js` 收敛香洲 `boat_upper` 横板亮度与饱和度；`src/penjing.js` 增加盆景窑变釉斑驳与盆脚返潮暗部。
- **验证证据**:
  - 7/7 回归全绿：`estate-layout`, `estate-gates`, `estate-check --wear --paths`, `lookout-audit --verge`, `borrowed`, `solar-casters --strict`, `solar-step shadow_r10h_r5`（MAE `0`, `>12/255: 0`）。
  - 全部 30 个导览点晴昼高清原图已 100% 审阅；Round 5A 5 张倒影/SSAO 对照零退化；Round 5B 5 张原图（`tianquan`, `taying`, `boat`, `bonsai`, `pipa`）逐图验收通过。
  - `perf_r10h_r5a` 1080p：全 21 行提速 +1.00~+2.55 FPS；晴昼 `43.66–60.00`、烟雨 `38.55–59.81`（+3.58~+7.36 vs 基线）、夜雨 `37.88–59.41`（+3.86~+7.38 vs 基线）。
- **下一轮方向**: Round 6 冲刺晴昼 50–60 FPS + `rain`/`storm` 高云柔和度 + 扩检其余导览点的晨/暮/夜/雨/夜雨表现。

## Round 6（2026-12-27 11:02 – 11:13）
- **核心改动**:
  - `src/atmosphere.js`：阴雨/夜雨新增柔和近各向同性层云（`stratusA`/`stratusB`）消除对角条纹；桌面平面水反射 `1152×768 → 960×640`。
  - `src/pavement-mirror.js`：湿地反射 `768×512 → 640×428`。
  - `src/mist.js`：桌面体积光步数 `26 → 20`。
- **验证证据**:
  - 5/5 回归全绿：`lookout-audit --verge`, `borrowed`, `solar-casters --strict`, `solar-step shadow_r10h_r6`（MAE `0`）, `sky-dome dome`（`drift 0`, `0` clipping）。
  - 审阅 Round 6A 6 张 1600×900 原图（雨/夜雨云层自然、水/湿地倒影锐利无退化）+ Round 6B 8 景点 5 天候 40 张联系表与 `boat`/`tianquan` 夜景大图。
  - `perf_r10h_r6a` 1080p：晴昼 `44.26–60.00`（`rain22 51.03`、`westGate22 45.45`、`fanBench 46.29` 反超基线），烟雨 `39.21–60.00`（`redbridge 60.00`！+4.24~+7.55 vs 基线），夜雨 `38.15–59.81`（+3.86~+7.78 vs 基线）。
- **下一轮方向**: Round 7 深挖水岸微环境（`shallows.js`/`pond.js`/`stonebridge.js`）、匾额金箔与木作包浆细节（`inscriptions.js`/`timber-age.js`）、以及冲击低帧机位 `meadow22`/`westGate22`/`fanBench` 晴昼 48–60 / 阴雨 40–60 FPS。

## Round 7（2026-12-27 11:16 – 11:30）
- **核心改动**:
  - `src/estate-gate-workshop.js`：新增 `仿古黄铜五金` 金属材质（`metalness .82, roughness .33`），按 `mat.uuid|geo.uuid` 分批渲染门环、铺首、门钉与灯饰铜圈。
  - `src/pavilion.js`、`src/architecture.js`、`src/atmosphere.js`：晴昼宫灯油纸调为陈旧暖奶油色并降低日间自发光（`.068→.028`），保留并微提夜间/薄暮琥珀暖光（`n: 2.62`, `evening: .58`）。
  - `src/cypress.js`：仰视柏枝过渡色由橙红收敛为自然橄榄褐（`.52/.44/.32`）。
  - `src/mist.js`：`reconstructAir` 由 3×3（9-tap）升级为保持中心深度权重的 5-tap 交叉双边滤波。
- **验证证据**:
  - 6/6 回归全绿：`lookout-audit --verge`, `borrowed`, `solar-casters --strict`, `solar-step shadow_r10h_r7`（MAE `0`）, `estate-gates`（`materials: 17`）, `estate-check --wear --paths`。
  - 视觉复核 Round 7A 6 张原图（`doorKnocker`, `curtain`, `rafter` 昼/夜, `westGlass`, `tianquan` 夜）与 Round 7B 5 张晨光/烟雨原图（零条纹、零渗色）。
  - `perf_r10h_r7b` 1080p：夜雨全 7 机位创新高 `38.47–60.01 FPS`（`redbridge` 夜雨锁死 **60.01 FPS** / 最差帧 `17.0 ms`！较基线 +4.18~+7.98 FPS）；烟雨 `gate`/`meadow22`/`westGate22` 尾帧抖动显著收敛。
- **下一轮方向**: Round 8 审阅剩余微环境与借景机位（`bridge`, `bridgeClay`, `rainLotus`, `wetland`, `gallerySeat`, `insideLan`, `sand22`, `eastPond22`, `borrow22`, `tower`），继续深挖真实感细节。

## Round 8（2026-12-27 11:33 – 11:42）
- **核查结论**: 确认 14 座园内大厅门环本就为独立金属铜件材质（`timber-age.js:360` 已豁免 `metalness>.1`），`shallows.js` 卵石河床与水下折射完好，无需强改。
- **中盘全套生产构建与官方三园验收（10/10 exit 0，零报错零警告）**:
  - `npm.cmd run build`（2.30s，16 pairs 1920px）
  - `tests/distribution.mjs`（55 public assets / 142,868,810 B / 14 Blender+GLB pairs / 8 compressed fields / 6 window atlases / 19 lookouts 全匹配）
  - `tests/preview.mjs`（WebGL2 / GLBs / 地图 / 行走 / 天气 / 音效 / 触控，零错误零警告）
  - `tests/scene-entry.mjs`（6 组 web vs offline 入口一致）
  - `tests/acoustics.mjs`（离线音频/空间混响/脚步/天气/静音 OK）
  - `tests/solar-casters.mjs --strict`（桌面与 `--phone` 均 exit 0）
  - `tools/estate-check.mjs --wear --paths`、`tests/lookout-audit.mjs --verge`、`tests/estate-survey.mjs estate-r10h-mid`（**1,860/1,860 导航路线全过**，31 机位全达标）
- **下一轮方向**: Round 9+ 继续围绕剩余视觉上限深挖（如 `eastArch`/`westArch`/`moon`、荷塘微细节、6 天候对照图册、最终全动线 6 天候 `foot-tour` 实走与离线打包准备）。

## Round 9（2026-12-27 11:45 – 11:58）
- **审阅完成**:
  - `estate-r10h-mid` 32 张全园联系表（30 导览点 + `stone-lab` + `welcome`）全线通过。
  - 放大植被特写（`groveNear`, `willow12`, `pine12`, `obliquePine`）及雨天/借景（`rainGlass`, `rainLotus`, `rainSide`, `runoff`, `borrow22`, `window`）。
- **代码改动**: `src/atmosphere.js` 为中频水波（`11*q.y`、`22*q.x`）补加 `pixelSpan` 衰减与 `a`/`b` 域扭曲。
- **验证证据**:
  - `foot-tour tour_r10h_day --light=day`：**PASS (exit 0)** — 31 站、`1,680.07 m`、`16,247` 帧、墙钟 `6m 02s`、`largest mean change 17.38`、最大离地 `0.111 m`。
  - `lookout-audit --verge`、`borrowed`、`solar-casters --strict`、`solar-step shadow_r10h_r9`（MAE `0`）全绿 exit 0。
  - 复核 `rainLotus.jpg` / `hallwater.jpg`：发现前景平静水面约 5–7 px 水平细纹仍存在，排除中频正弦波，列为 **Round 10 首要排查项**。
- **下一轮方向**: Round 10 精确定位并根除水面水平细纹（二分测试 `water` `mirrorDepth`/`airTarget`/`shadow`/`contact`）+ 继续精修微环境细节并跑其余 5 天候 `foot-tour` 前置测试。


## Round 10（2026-12-27 12:03 – 13:56）
- **水面条纹根因定位与根除**:
  - 单变量 A/B 测试证实：`src/mist.js` 5-tap `reconstructAir` 并非条纹来源；根因是 `src/contact.js` `0.58×` 降采样 `mask` 与全分辨率 `zMap` 像素网格错位在掠射平静水面上产生的水平周期条纹。
  - 修复：恢复 `mask` 为全分辨率 1:1 对齐（保留 16-tap 采样），在 `rainLotus`/`hallwater`/`canglang`（烟雨）与 `hallwater`/`dawnbridge`（晨光）5 机位全分辨率实测彻底消除所有水面水平条纹。
- **未深审昼间/黄昏/夜间全景审查与定点精修**:
  - 抓取并审查昼间 12 张未深审机位（`eastArch`, `westArch`, `wallPine`, `eastcourt`, `street`, `moon`, `farPine`, `fineElm`, `bridgeClay`, `endTile`, `willow12`, `pine12`）、黄昏 8 张、夜间 6 张原图及联系表。
  - `src/lanterns.js`：收敛 `bakeLight()` 高度层溢出并微调 `illuminate()` 粉墙漫反射吸收与 `softHalo` 羽化透明度，消除小飞虹山墙与正门灯笼过曝平光；小幅提升窗棂纸光基底（`.19→.23`）让香洲二层夜景透出温和室内灯意。
  - `src/atmosphere.js`：微调夜间月光天光/地光色温（更自然清冷蓝灰，降低树冠偏绿感）并收敛灯笼夜/暮自发光峰值（`2.62→2.28`, `.58→.52`）。
  - `src/estate-arrival.js`：收敛东门检票机反光与指示灯亮度，压沉石座接地色度，使前台检票台自然融入院落。
- **验证证据**:
  - 4/4 回归全绿：`lookout-audit --verge`（`bad: 0`, `floating: 0`）、`solar-casters --strict`（495 树 `0` 漂移）、`sky-dome dome`（`drift 0`）、`water-depth`（全线 P95 ≤ 0.793 mm）。
  - `perf_r10h_r10_{day,rain,storm}` 1080p DPR=1：晴昼 `43.26–60.00`、烟雨 `38.27–59.80`（+3.59~+7.35 vs 基线）、夜雨 `37.35–59.41`（+3.59~+7.38 vs 基线），0 error / 0 warning。
- **下一轮方向**: Round 11 深审室内工艺、驳岸青石、东园草坡与街巷微细节（12 机位），实施前 3 项定点写实优化并验证回归。


## Round 11（2026-12-27 13:56 – 14:07）
- **12 机位室内/木作/驳岸/东园草坡/街巷审查与前 3 项精修**:
  - 抓取并审查 `insideLan`, `tableLan`, `marbleLan`, `daoyingWood`, `woodLiu`, `stonework`, `eastPond22`, `sand22`, `lawnBack`, `meadow22`, `nextHill`, `laneShops` 联系表与高清原图。
  - `src/terrain.js`：为 `lawnPatch` 东园草坡加入域扭曲（`warpX`/`warpY`）与土窝（`earthPocket`），彻底消除斜向正弦条带，并深化苔斑/枯草与成熟冷绿草色层次。
  - `src/estate-panels.js`：为屏门竹画/漆雕补充纵向细木漆纹、上下边框包浆渐变与更扎实的凹刻 AO 及高光粗糙度对比。
  - `src/estate-forecourt.js`：强化前街青石板个体矿物色差、宽尺踩踏磨损与湿苔接触过渡。
- **验证证据**:
  - 6 张前后对照原图复核（`lawnBack`, `meadow22`, `nextHill`, `daoyingWood`, `insideLan`, `laneShops`）均获肉眼可见提升，零伪影。
  - 5/5 回归全绿：`lookout-audit --verge`（`bad: 0`, `floating: 0`）、`solar-casters --strict`（495 树 `0` 漂移）、`sky-dome dome`（`drift 0`）、`water-depth`（全线 P95 ≤ 0.793 mm）、`solar-step shadow_r10h_r11 --light=day`（32 组峰值 MAE `0.00000226`，跳变 `0%`）。
  - `perf_r10h_r11_{day,rain,storm}` 1080p DPR=1：晴昼 `43.26–60.00`、烟雨 `37.88–59.61`（+3.25~+7.16 vs 基线）、夜雨 `36.56–58.02`（+3.29~+5.99 vs 基线），0 error / 0 warning。
- **下一轮方向**: Round 12 启动全 6 天候 `solar-step`（192 组阴影刷新校验）与剩余 5 天候 `foot-tour` 连续全动线实走（`dawn`/`dusk`/`night`/`rain`/`storm`），随后制作 48 组同机位新旧对照库与实景照片对照报告。


## Round 12（2026-12-27 14:09 – 15:00）
- **末轮 9 机位昼间补审**: 抓取并审查 `furongRound`, `frameGate`, `lanCarve`, `lanPost`, `bananaNear`, `bench22`, `lily22`, `ridge`, `ticket` 联系表与 6 张高清原图；画面均协调自然、零明显 CG 缺陷，遵循不强改原则未做投机性代码修改。
- **六天候全量阴影刷新稳定性（`solar-step`）**: `day`/`dawn`/`dusk`/`night`/`rain`/`storm` 共 **192/192** 全通过（`2m 13s`），5 天候峰值 MAE `0.000000`、`night` `0.000002`、超 12/255 像素占比全部 `0.000000`。
- **全六天候 + 逆向连续实走马拉松（`foot-tour`）**:
  - 7 组全过（Batch 3A `18m 07s` + Batch 3B `27m 08s`），累计 **`11.76 km`**、**`113,729` 帧**（较上轮 `10.08 km / 97,482 帧` 多跑一圈 `day --reverse` 逆向实走）。
  - 全程 `eyeErr 0.00000`、`drift 0.0000`、`maxDrop 0.1115 m`、`peakHeight 0.1200 m`、控制台 `0 errors / 0 warnings`。
- **下一轮方向**: Round 13 生成 48 组同机位新旧昼间对照图（`final_r10h_day` vs `baseline_r10h_day`）+ 5 组非昼间天候对照（`dawn`/`dusk`/`night`/`rain`/`storm`）、交互式 HTML 对照页、`REAL_PHOTO_COMPARISON_R10H.md` 与最终 1080p 基准。


## Round 13（2026-12-27 15:40 – 15:48）
- **最终版全量匹配对照图库（0 error / 0 warning / 0 blocked）**:
  - `screens/final_r10h_day/`：**48 组**昼间最终图（与 `baseline_r10h_day/` 逐一匹配）+ `contact_sheet_{1,2}.jpg`。
  - `screens/final_r10h_{dawn,dusk,rain,storm}/`：**32 组**非昼间天候匹配对照（各 8 机位）+ 联系表。
  - `screens/final_r10h_night/`：**8 张**夜色实机图 + 联系表。
  - `screens/final_r10h_foliage/`：**12 张**近/中/远景植被专项 + 联系表。
  - `screens/final_r10h_arch/`：**12 张**建筑屋檐与年代感专项 + 联系表。
- **交互式离线对比页与实景对照报告**:
  - 新增 `tools/make-comparison.mjs`，生成零外部依赖的 `screens/comparison_r10h.html`（`55,801 B`，5 分类页签 + 点击放大）。
  - 编写 `REAL_PHOTO_COMPARISON_R10H.md`，按东/中/西三园、植被近/中/远景、建筑屋檐年代感、实验功能与缺失素材逐项记录。
- **视觉复核**: 检查全部 9 张联系表及 5 组关键前后高清对照（`hallwater`/`meadow22`/`doorKnocker`/`stonework` 昼、`rain22` 雨），零破面、零闪烁、零条纹、提升显著。
- **下一轮方向**: Round 14（最终交付阶段）——执行 `npm.cmd run build`、全套发布验收（`distribution`/`preview`/`scene-entry`/`acoustics`/`solar-casters` 桌面+手机/`estate-check`/`lookout-audit`/`estate-survey`/`estate-eye-cpu`/`estate-release`）、生成离线单文件版 `拙政园漫游-写实精修版.html` 与压缩包 + SHA-256、离线测试 `embedded`/`estate-offline`、编写 `VERIFICATION_R10H.md` 并完成最终检查点提交。


## Round 14（2026-12-27 16:02 – 16:25）
- **最终生产构建与全套发布验收（18/18 exit 0，0 errors / 0 warnings）**:
  - `npm.cmd run build`（`3.24s`）、`tests/distribution.mjs`（55 资源 / `142,868,810 B` / 14 Blender+GLB 配对）。
  - `npm.cmd run check:light`（`estate-check` 6,806 检查、`lookout-audit --verge` `bad: 0`、`estate-survey` `1,860/1,860` 路线）。
  - `tests/estate-eye-cpu.mjs --pitch=.18 --parity`（`1,787,686` 采样、`6,205,145` 射线、`discrepancies: 0`、`parity 1,055,461` 项 `missed: 0, ghost: 0`）。
  - `tests/preview.mjs`、`tests/estate-release.mjs`（`entrance`/`mesh`/`hybrid` 全过，`error: 0`, `splat: 0/0/1`）、`tests/scene-entry.mjs`（6 对差异 `≤7.08`）、`tests/acoustics.mjs`、`tests/solar-casters.mjs --strict`（桌面+手机 495 树 0 漂移）、`tests/sky-dome.mjs dome`（桌面+触控 `drift 0`）、`tests/water-depth.mjs`（P95 `≤0.793 mm`）、`tests/corner-replay.mjs`（14 拐角平滑）。
- **离线单文件 HTML 与精简压缩包交付**:
  - 放行 `tools/standalone.mjs` 中的 `写实精修版` 文件名。
  - 生成 `拙政园漫游-写实精修版.html`（`191,897,790 B`，SHA-256 `716135c5faaf7607beb592b297b0e82cc7bf44f4a4eb9820658b072f01d33301`），通过 `tests/embedded.mjs`（55 资源 + 2 字体字节一致）与 `tests/estate-offline.mjs`（桌面 `1280×800` + 触控 `390×844` 双端 `file://` 全离线 `ok: true, faults: 0, external: 0`）。
  - 生成 `拙政园漫游-写实精修版-离线包.zip`（`101,079,197 B`，SHA-256 `2559760FF98A05556D4518679A28EEE06087895AB73B5308B9031AE4345F2CE1`）。
- **验收报告**: 完成 `VERIFICATION_R10H.md`，区分已验证完成项、实验性功能（`xiuyun.splat`）与诚实局限。
- **剩余时间**: 约 2h 11m（`DEADLINE 18:36:22 -06:00`），全部最终交付物已完整锁版通过验收。


## Round 15（2026-12-27 16:32 – 16:47）
- **核心真实感突破（针对 `final_r10h_day/` 高清批判）**:
  - `tools/estate.py` → 重建 `models/estate.blend` & `public/models/estate.glb`（`16,432,716 B`）：新增 `crown(..., horn=.209)`，柔化浮翠阁双层翼角与角脊尖（下层 `.325/.209 → .220/.145`，上层 `.515/.209 → .345/.150`）。
  - `src/patina.js`：修复 `jadeGlass`（`alpha=.38`）被误判为哑光贝壳明瓦的 bug，恢复手吹玻璃波纹与完整菲涅尔园林探针反射（昼/夜惊艳提升！），并给贝壳明瓦增加片间珠光微变。
  - `src/tree-assets.js`：深化树冠内腔 `canopyAO`（`.56 → .48`）、补充新梢/老叶叶色差异与仰面蜡质角质层天光掠射。
  - `src/fired-clay.js`：新增无混叠大尺度窑变斑块（`broadPatch`）并强化坡谷苔斑与粗糙度起伏。
  - `src/groundcover.js`：压深杜鹃前景灌木叶色并柔化叶尖提亮与粗糙度（`.56→.64`），告别受光发白。
  - `src/lanterns.js`：加重晴昼红丝宫灯未点灯纱织纹与边框暗度（`.81/.27/.28 → .73/.31/.30`）。
- **验证证据**:
  - 高清复核 Round 15 昼间 9 张（`loftSide`, `westGlass`, `isle22`, `redbridge`, `groveNear`, `obliquePine`, `hallwater`, `meadow22`, `bridgeClay`）与夜间 3 张（`westGlass`, `loftSide`, `redbridge`），零伪影、显著逼近实拍。
  - 6/6 回归全绿：`estate-check --wear --paths`（6,806 项检查）、`lookout-audit --verge`、`solar-casters --strict`（495 树 0 漂移）、`sky-dome dome`（`drift 0`）、`water-depth`、`solar-step shadow_r10h_r15 --light=day`（峰值 MAE `0.00000452`，跳变 `0%`）。
  - `perf_r10h_r15_{day,rain,storm}` 1080p DPR=1：晴昼 `42.92–60.00`、烟雨 `37.28–58.81`（+2.52~+6.36 vs 基线）、夜雨 `36.76–58.61`（+2.32~+6.58 vs 基线），0 error / 0 warning。
- **下一轮方向**: Round 16 继续深挖剩余最像 CG 的细节（如浮翠阁下层 `turned_corner` 深黑角尖、近景树枝拼缝着色柔化、水岸卵石与荷叶微细节、或更新 `拙政园漫游-写实精修版.html` 与对照图库）。


## Round 16（2026-12-27 16:52 – 17:02）
- **核心写实突破**:
  - `tools/garden_roofs.py` & `tools/estate.py` → 重建 `models/estate.blend` & `public/models/estate.glb`（`16,432,632 B`）：新增 `climb_scale`，根治浮翠阁（`fucui`）角脊公式 `climb=.50+extent*1.99` 造成的竖直尖角问题（下层 `.44` / `horn=.215`，上层 `.48` / `horn=.225`，远近 LOD 同步）。
  - `src/loquat.js`：修复 `atan(vLoqBark.z, vLoqBark.x)` 误用世界坐标导致角度恒定的 bug，改用 `vLoqUV.x` 还原灰褐纵裂皮纹、浅色皮孔、苔痕与 `dFdx/dFdy` 凹凸法线（`bench22` 树干质感质变）。
  - `src/terrain.js`：为垂向驳岸砖石（`brick`）补充水线返潮暗带，并将 `extraBridges` 粉白栏杆收敛为温润旧青白石色泽。
- **验证证据**:
  - 高清复核昼间 7 张（`loftSide`, `bench22`, `eastbend`, `borrow22`, `rainEast`, `hallwater`, `fan22`）及 `loftSide` 夜景，全部提升显著且零伪影。
  - 6/6 回归 exit 0：`estate-check --wear --paths`（6,806 项）、`lookout-audit --verge`、`solar-casters --strict`（495 树 0 漂移）、`sky-dome dome`（`drift 0`）、`water-depth`、`solar-step shadow_r10h_r16 --light=day`（峰值 MAE **`0`**，跳变 `0%`）。
- **下一轮方向**: 距 `18:36:22` 剩余约 1h 34m——继续打磨 1 轮细节（或开始终版重新打包：`final_r10h_*` 全 112 张重拍、更新 `comparison_r10h.html`、`build`、`拙政园漫游-写实精修版.html`、离线双端实测与压缩包更新）。


## Round 17（2026-12-27 17:05 – 17:13）
- **核心写实提升**:
  - `src/plantain.js` & `src/leaf-surface.js`：收敛听雨轩芭蕉假茎（`sheath`）、嫩叶（`frond`）、叶柄高光与背光透射亮度（`.063→.042`），并去掉叶背过亮的黄绿增益（`1.06/1.08/1.16→.96/1.01/1.03`），晴昼与烟雨下均呈现温润自然的江南芭蕉翠色。
  - `src/patina.js`：深化卅六鸳鸯馆古蓝花窗（`blue`）透光色泽（`.78/1.11/.91→.68/.92/.96`），消除正午过亮的淡紫粉感；留听阁古瓶绿玻璃零回归。
- **验证证据**:
  - 高清复核昼间 6 张（`rainCourt`, `banana`, `bananaNear`, `north22`, `fan22`, `westGlass`）与烟雨 2 张（`banana`, `rain22`），全部自然协调、零伪影。
  - 5/5 回归 exit 0：`lookout-audit --verge`、`solar-casters --strict`（495 树 0 漂移）、`sky-dome dome`（`drift 0`）、`water-depth`、`solar-step shadow_r10h_r17 --light=day`（峰值 MAE `0.00000226`，跳变 `0%`）。
- **下一轮方向**: 距 `18:36:22` 剩余约 1h 23m——建议启动 **Round 18 终版总打包与完整验收**（重拍含 Round 15–17 全部精修的 112 张 `final_r10h_*` 与 `comparison_r10h.html`、最终 1080p 基准、`npm.cmd run build`、`estate-release`、`拙政园漫游-写实精修版.html` + `embedded` + `estate-offline` 双端 `file://`、更新压缩包与 SHA-256 及报告）。


## Round 18（2026-12-27 17:15 – 18:06）
- **终版全量刷新与完整发布验收（锁版代码 `39609f4`，包含 Round 1–17 全部精修）**:
  - 重拍全部 **112 张** `screens/final_r10h_*`（昼间 48、晨/暮/夜/烟雨/夜雨 40、植被 12、建筑 12，`0 blocked`）并重建 `screens/comparison_r10h.html`。
  - 终版 1080p DPR=1 基准（`perf_r10h_final_*`）：晴昼 `41.92–59.80`、烟雨 `35.17–52.65`（`+0.20~+2.92` vs 基线）、夜雨 `36.68–57.21`（`+1.58~+5.18` vs 基线），**`0 errors / 0 warnings`**。
  - 终版 `solar-step`（`shadow_r10h_final_*`）：**`192/192` PASS**（5 天候 MAE `0.000000`，`night` `0.000002`）。
  - 终版 `foot-tour`（`tour_r10h_final_{day,rain}`）：2/2 PASS（`3.36 km / 32,494` 帧）；叠加 Round 12 累计 **`9 轮 / 15.12 km / 146,223 帧`** 零异常。
  - 完整发布验收套件 exit 0（`12m 09s`）：`build`、`distribution`（55 资源 / `142,866,750 B` / 14 Blender+GLB）、`check:light`（`1,860/1,860` 路线）、`estate-eye-cpu`（`1,787,686` 采样 / `parity 1,055,461` 零漏零鬼）、`preview`、`estate-release`、`scene-entry`、`acoustics`、`solar-casters`（桌面+手机）、`sky-dome`（桌面+触控）、`water-depth`、`corner-replay`。
  - 重建离线单文件 `拙政园漫游-写实精修版.html`（`191,897,373 B`，SHA-256 `c1590dd11575bdc2dd1e23a0f4a0a79cb784ea07fe43b4a20bbeff3bcc6dacd4`），通过 `embedded.mjs`（55 资源+2 字体字节一致）与 `estate-offline.mjs`（桌面+触控双端 `file://` 全离线 `ok: true, faults: 0, external: 0`）。
- **同步文档与压缩包**: 更新 `BENCHMARKS.md`、`REAL_PHOTO_COMPARISON_R10H.md`、`VERIFICATION_R10H.md`、`CHECKPOINT.md` 并重建 `拙政园漫游-写实精修版-离线包.zip`。


## Round 19（2026-12-27 18:26 – 20:06）
- **闭环收口（用户确认执行 4 项缺口修复）**:
  - **GPU 着色器零损优化（`2170ddd`）**：`src/atmosphere.js` 按 `rain`/`night` 跳过未用云层噪声并调整静止水面刷新间隔（`.11/.16`）；`src/contact.js` 保持 1:1 全分辨率 `mask` 下改为 8-tap SSAO（`.261`）、5-tap 交叉双边、6-tap 湿地模糊；`src/pavement-mirror.js` 桌面反射 `576×384`；`src/tree-assets.js` 用显式乘法替换 `pow(...,3.)`/`pow(...,3.2)`。复核 `redbridge`/`meadow22`/`fanBench`/`rain22` 截图零水面条纹、零噪点。
  - **窗景与屋檐遮蔽重烘（`1f9ba35`）**：重烘 `public/light/shelter.volume`（`129,754 B`）与 6 天候 `garden*.webp`（72 组窗景探针），通过 `tests/window.mjs glazing`、`tests/contact-atlas.mjs`、`tests/distribution.mjs`；实测发现 `tools/skylight.mjs`/`bounce.mjs` 为旧单园脚本，已从 git 恢复原 8 组 × 9 分区 × 5 反弹三园高精度间接光体积（`sky`/`bounce`/`first-light`/`last-light`）。
  - **全六天候+逆向终版实走（`1f9ba35`）**：`tour_r10h_v2_{day,day_rev,dawn,dusk,night,rain,storm}` **7/7 PASS**（`11.76 km / 113,729` 连续帧，`eyeErr: 2.22e-16`、`drift: ≤1.21e-13`、`faults: 0`）。
  - **终版全套回归 exit 0**：`solar-step` **`192/192` PASS**；`perf_r10h_v2_*`（晴昼 `43.52–60.01`、烟雨 `37.79–59.67`、夜雨 `37.25–56.69`、`0 faults`）；`check:light`（`1,860/1,860` 路线、`6,806` 立面检查、`67,542` 地被 `floating: 0`）、`estate-release`、`solar-casters --strict`（495 树 0 漂移）、`sky-dome`、`water-depth`、`corner-replay`、`acoustics`、`preview`、`scene-entry`。
  - **离线打包与双端实测**：重建 `拙政园漫游-写实精修版.html`（`192,048,162 B`，SHA-256 `28195184706068f0bb4d933f1338600e33d8a24976d4b0d9dfaae2be31fffaac`），`embedded.mjs` 与 `estate-offline.mjs`（桌面+触控）全过。
  - **常驻本地预览**：`http://127.0.0.1:4173/`（`vite preview` 后台守护运行）。
