# 真实感视觉审计 (REALISM_AUDIT)

- **基线版本**: 光庭版 `8276801`
- **基准截图**: `screens/baseline_r10h_day/` (48 张 1600×900)、`baseline_r10h_{dawn,dusk,rain,storm}/` (各 8 张 1280×720)
- **实景参考依据**: 苏州市园林和绿化管理局官方资料、UNESCO 世界文化遗产资料、地方志（远香堂/荷风四面亭/香洲/小飞虹/见山楼/梧竹幽居/卅六鸳鸯馆/兰雪堂/缀云峰/听雨轩/东园草坪比例、粉墙黛瓦栗壳色体系、太湖石瘦皱漏透审美与四时植物配置）

## 10 大核心视觉缺陷逐项诊断

1. **哪些地方最像游戏？**
   - `ridge.jpg` 中右侧古松树干出现明显的**半透明/Alpha 溶解点阵噪点（dither speckles）**，破坏真实树干实体感（严重 Bug 级问题！）。
   - `bananaNear.jpg` 近看芭蕉叶存在规则网格斜纹/阶梯状法线波纹与亮黄绿塑料光泽。
   - `meadow22.jpg`、`lawnBack.jpg` 东园草坡是大片均匀平滑绿毯，缺层次、枯叶、微起伏与植被群落过渡。
   - `westGlass.jpg` 留听阁绿色玻璃饱和度偏高且略显玩具塑料膜感，缺少古琉璃/旧平板玻璃的微浊与真实反射层次。
2. **哪些材质最假？**
   - **太湖石**（`stonework.jpg`, `hallwater.jpg`, `eastbend.jpg`）：光滑灰泥/橡皮泥块，缺少锐利溶蚀棱面、层理折面、深腔暗部与暖灰石灰岩风化色泽。
   - **芭蕉叶**（`bananaNear.jpg`, `banana.jpg`, `rearLeaves.jpg`）：亮黄绿高饱和、枯边橙黄渐变偏人工喷漆感。
   - **东园草坪**（`meadow22.jpg`, `lawnBack.jpg`）：均匀程序化平铺绿毯。
   - **石桌石凳**（`bench22.jpg`）：大理石纹理对比偏花、像贴图包裹的圆柱体，缺石面颗粒风化与苔痕。
   - **花窗绿色玻璃**（`westGlass.jpg`）：过于荧光翡翠绿，反光弱。
3. **哪些树从远处看仍像纸片？**
   - `meadow22.jpg`、`eastbend.jpg`、`dawnbridge.jpg` 中远景乔木树冠外缘偏平碎，缺乏大团块球体感明暗（macro canopy normal volume）与树冠内部深 AO。
   - `ridge.jpg` 树根爪状结构过分规则张开且像“套在草地上的硬壳”，与土地过渡不够自然。
4. **哪些建筑比例不正确？**
   - `loftSide.jpg` 浮翠阁翼角起翘尖角略显陡直尖锐（略像“尖角刺天”），苏州园林翼角应更舒展流畅。
   - `entryCourtyard.jpg` 正门双检票台占比偏大、过于崭新对称。
   - `redbridge.jpg`、`dawnbridge.jpg`、`isle22.jpg`、`fan22.jpg`、`furongRound.jpg` 整体比例与实景接近，表现良好。
5. **哪些空间过于开阔、整齐或空旷？**
   - `meadow22.jpg`、`lawnBack.jpg` 东园草坡大面积开阔空旷，缺乏苏州园林“平冈远山、松林竹坞、移步换景”的柔和遮挡与景深层次。
   - `laneShops.jpg` 东北街地面过于空旷干净，缺乏街巷生活气息与自然磨损。
6. **哪些地方缺乏接触阴影？**
   - `bench22.jpg` 石凳/石桌底缘、树脚根际接触暗部偏弱。
   - `lanPost.jpg` 台基石与草地接缝处缺少贴地深暗缝隙与杂草落叶过渡。
   - `entryCourtyard.jpg`、`rearRain.jpg` 石板铺地墙脚处接地 AO 可进一步扎实。
7. **哪些地方重复感最明显？**
   - `rearRain.jpg` 门扇裙板花卉雕刻逐扇完全复制。
   - `loftSide.jpg`、`entryCourtyard.jpg` 室内外方形青石板颜色与亮度过于整齐均一。
   - `westGate22.jpg` 粉墙上 `limeField` 斑驳噪点呈相似尺度的云团分布。
8. **哪些构件缺乏真实结构？**
   - `westGate22.jpg` 别有洞天墙面顶部“小青瓦屋檐阴影”在斜阳下呈现出明显的锯齿状像素阴影（shadow map aliasing/acne）。
   - `ridge.jpg` 树皮裂纹深度与断枝细节不足，大枝转折偏折线化。
   - `redbridge.jpg` 牌匾两侧红灯笼材质略偏均亮橙红塑料感，缺乏丝绸/灯纸透光纹理与灯骨轮廓。
9. **哪些颜色过于饱和？**
   - `westGlass.jpg` 留听阁绿色玻璃（偏荧光青绿）。
   - `bananaNear.jpg`、`banana.jpg` 芭蕉叶（偏亮黄绿）。
   - `redbridge.jpg` 红灯笼（偏鲜艳橘红）。
   - 晴昼下部分白粉墙/雾气整体略偏灰绿（`FogExp2(0xeaf2e9)`），削弱蓝天暖阳冷影的自然清透感。
10. **哪些细节与拙政园实际场景不符？**
    - 东园大草坡实际植物群落更自然饱满，包含松林、竹丛与低矮灌木层次；本场景中景雾气过白（`FogExp2 .0165`），导致 25–50m 即明显发灰发白，远不像晴朗江南午后的通透空气。
    - 晴昼 `hallwater.jpg`/`dawnbridge.jpg` 暗部（深檐、树冠内）偏平发灰，缺少实景阳光强烈的明暗反差。

## 问题优先级排序（视觉影响 × 出现频率 × 修复收益 / 性能成本）

| 优先级 | 问题 | 根因定位 | 计划阶段 |
| --- | --- | --- | --- |
| P0 | 晴昼中景发白发灰、缺明暗反差与冷暖色温分离 | `FogExp2(0xeaf2e9,.0165)` 过浓且色偏灰绿 + Tone Mapping/雾效耦合 | 阶段四（可在阶段二先协同止血验证） |
| P0 | `ridge.jpg` 树干 Alpha 溶解点阵噪点 + 树冠纸片感/缺体积 AO | `src/tree-assets.js` (`dissolveBranches` + `windMaterial`) | 阶段二 |
| P0 | 太湖石“橡皮泥块”感 | `tools/limestone.py` / `src/rock-detail.js` | 阶段五 |
| P1 | 芭蕉叶亮黄绿与规则斜纹波纹 | `src/plantain.js` / `src/leaf-surface.js` | 阶段二 |
| P1 | 东园草坡平滑绿毯 & 树脚/石凳缺过渡 | `src/terrain.js` / `src/paving.js` / `src/groundcover.js` | 阶段二 + 七 |
| P1 | 留听阁荧光绿玻璃 & 红灯笼塑料感 | `src/patina.js` / `src/lanterns.js` | 阶段三 |
| P1 | 墙面云斑噪点与压瓦阴影锯齿（`westGate22.jpg`） | `src/lime.js` + shadow bias/filter | 阶段三 + 四 |
| P2 | 门扇裙板雕花重复、青石板过于整齐 | `src/paving-pixels.js` / `src/timber-age.js` / `src/estate-carving.js` | 阶段三 + 五 |
| P2 | 池水波纹与反射分区均匀 | `src/atmosphere.js` water shader | 阶段五 |
| P3 | 浮翠阁翼角偏陡直、检票台对称崭新、东北街偏空 | `tools/estate.py` / `src/estate-forecourt.js` | 阶段三 + 七 |

## 阶段六 · Gaussian Splatting（TripoSplat）RTX 3070 实测评估结论
- **测试对象**: `public/models/xiuyun.splat`（32,768 高斯点，1.00 MiB，输入源为本地 Blender `tools/splat-reference.py` 渲染的 `screens/splat-rock/view0.png`，**非现场多视角扫描**）。
- **本机推理数据**（RTX 3070 Laptop GPU，20 步）: 总耗时 `88.31 s`（提取 0.79s / 编码 21.31s / 采样 57.67s / 解码 7.77s），峰值显存 `3,008.2 MiB`。
- **四角度轮廓交并比（IoU）**: 正面 `77.9%` / 90° `74.9%` / 180° `77.8%` / 270° `73.3%`。
- **浏览器实机同景对照（`screens/iter_r10h_splat/`，1280×720）**:
  - 晴昼网格版 (`mesh_day.jpg`, 1,363,722 tris / 100 calls)：具有真实法线溶蚀细节、苔藓斑驳、锐利阳光受光面与深腔 AO、真实投影。
  - 晴昼高斯版 (`splat_day.jpg`, 1,356,958 tris / 100 calls)：**严重发雾、发平滑塑胶灰块感**，丢失石灰岩高频颗粒与棱角；因使用烘焙颜色与透明椭圆片，无法接收动态日光阴影与雨天湿润反射（`splat_rain.jpg`/`splat_night.jpg` 下明显与周围动态光照脱节）。
- **工程决策**: 主漫游**坚决保留精修后的可碰撞网格**（`scholar_rock.glb` 1.25 MB 与 `limestone.glb` 0.85 MB），**不以单图高斯泼溅替换网格**；仅保留 `?view=stone-lab&splat=1` 作为按需实验试样。若未来获取真实多视角高分辨率实拍数据（COLMAP/3DGS 现场扫描）并接入动态重光照与深度排序管线，才值得进一步投入。

## Round 3 视觉复审与新增问题（2026-12-27 10:38）
- **已验证解决**:
  - `ridge.jpg` 右侧古松 Alpha 溶解噪点完全消除，`bark_tile()` 重建后树皮裂纹与苔斑层次清晰。
  - `westGlass.jpg` 留听阁玻璃褪去荧光翡翠绿，呈自然青灰古玻璃反光。
  - `rearLeaves.jpg` / `bananaNear.jpg` 芭蕉叶转深江南青绿、枯鞘转风化灰褐、顶部强光侧脉条纹显著柔和。
  - `bench22.jpg` 枇杷老树皮告别平滑 `granite` 管状外观（并修复 `sway()` 覆盖 `onBeforeCompile`），根际暗部扎实。
  - `lily22.jpg` 荷花粉尖收敛柔和，融入池水与太湖石真实色调。
  - `tableLan.jpg` 髹蜡红木长桌顶面呈现柔和天光高光。
  - `redbridge.jpg`（夜/夜雨）小飞虹山墙顶部灯晕收敛自然。
  - `meadow22.jpg` / `lawnBack.jpg` 东园草坡色温明暗对比增强。
- **待 Round 4 重点攻关**:
  1. `laneShops.jpg` / `entryCourtyard.jpg`：东北街及正门广场青石方砖铺地仍偏干净规整，缺乏行人中心磨损光泽与墙根返潮层次。
  2. `daoyingWood.jpg`：倒影楼竹屏六扇木板色泽偏均一，可增加轻微纵向包浆与每扇冷暖油润差异。
  3. `ridge.jpg` 前景树根爪部与 `lawnBack.jpg` 右侧大树脚部：根际过渡偏裸露，可在严格不碰路径/视线前提下增强林下地被与苔藓融入。
  4. `meadow22.jpg` 晴昼中景及 `rain`/`storm` 云层纹理：继续推进晴昼 50–60 FPS 性能优化与剩余 8 个重点机位（`loftSide`, `woodLiu`, `fanBench`, `stonework`, `lanPost`, `hallwater`, `westGate22`, `redbridge`）逐图精检。

## Round 4 视觉复审（2026-12-27 10:48）
- **全部 26 个重点晴昼机位已完成高清原图逐张审阅**（`loftSide`, `woodLiu`, `fanBench`, `stonework`, `lanPost`, `hallwater`, `westGate22`, `redbridge` 整体达到准照片级：浮翠阁翼角流畅、见山楼/荷风四面亭水面倒影与锦鲤生动、别有洞天压瓦阴影自然、与谁同坐轩扇形窗框景扎实）。
- **已验证解决**:
  - `laneShops.jpg` / `entryCourtyard.jpg`：青石方砖返潮斑驳、宽尺度磨损与墙脚苔痕显著提升，打破机械砖格感。
  - `daoyingWood.jpg`：六扇竹屏增加纵向油润包浆渐变与每扇冷暖微差。
  - `ridge.jpg` / `lanPost.jpg` / `bench22.jpg`：根际与台基暗部更扎实，与草地衔接自然。
  - Round 4A 倒影剔除在 `dawnbridge`/`hallwater`/`eastbend`/`isle22`/`lily22` 及 `entryCourtyard` 烟雨中零缺漏。
- **下一轮（Round 5）可继续突破**:
  1. 分通道精确剖析 1080p `day` 距 60 Hz (`16.67 ms`) 仅差的 2–4 ms 瓶颈（如 `叠石与驳岸` 1.65M tris 按距离分批/视锥剔除、`mist.js` 体积光采样、`contact.js` 后处理）。
  2. 东园/中园细节生态：`rain`/`storm` 天空高云纹理自然度、`lawnBack.jpg` 远端大树基部点缀、以及剩余 30 导览点全覆盖抽检（`shuxiang`, `tianquan`, `linglong`, `canglang`, `yiliang`, `taying`, `wave`, `bonsai`, `haitang`, `pipa`）。

## Round 5 视觉复审（2026-12-27 11:00）
- **全部 30 个导览点重点晴昼机位已 100% 完成高清原图审阅**（本轮补检 `shuxiang`, `tianquan`, `bonsai`, `boat`, `canglang`, `yiliang`, `taying`, `wave`, `linglong`, `haitang`, `pipa`, `zhuiyun`）。
- **已验证解决**:
  - `tianquan.jpg` & `taying.jpg`：Blender 重建 `estate.glb` 柔化天泉亭（`.443/.491→.340/.370`）与塔影亭（`.608→.455`）陡直翼角，轮廓更舒展流畅。
  - `boat.jpg`：香洲二层橙色横板（`boat_upper`）收敛为温润栗壳色，融入梁柱体系。
  - `bonsai.jpg`：盆景园浅釉盆增加窑变釉斑驳、口沿微旧与盆脚返潮暗部。
  - `pipa.jpg`：复核 Round 3B 枇杷老树皮修复在远景构图中同样扎实自然。
  - Round 5A（`1152×768` 平面水反射 + `0.58×` 双边 SSAO）在 `dawnbridge`/`hallwater`/`isle22`/`canglang`/`lily22` 零肉眼退化，全 21 组提速 +1.0~2.6 FPS。
- **下一轮（Round 6）可突破方向**:
  1. 尝试在 1080p `day` 再压 1–2 ms（如 `pavement-mirror.js`、`mist.js`、`atmosphere.js` 天空云层条纹与性能、`contact.js` 后处理）。
  2. 核查 6 天候全景一致性（`dawn`/`dusk`/`night`/`rain`/`storm` 新增 `shuxiang`, `tianquan`, `boat`, `canglang`, `taying`, `bonsai`, `zhuiyun`, `loftSide` 等机位抽检）。
  3. 进一步提升东园大草坡远景过渡、水岸碎石与枯叶微细节。

## Round 6 视觉复审（2026-12-27 11:13）
- **烟雨/夜雨高云彻底自然化**: `src/atmosphere.js` 柔和层云（`stratusA`/`stratusB`）完全消除 `meadow22` 阴雨/夜雨天际对角梳状条纹，如真实江南梅雨。
- **水/湿地反射降采样验证**: `960×640` 水反射与 `640×428` 湿地反射在 `dawnbridge`/`isle22`/`canglang`/`entryCourtyard` 原图中锐利自然零退化，同时拉动全 21 组 FPS 继续上涨。
- **扩检 8 个主要景点 5 天候（40 张，0 阻挡）**: `shuxiang`, `tianquan`, `boat`, `canglang`, `taying`, `bonsai`, `zhuiyun`, `loftSide` 在 `dawn`/`dusk`/`night`/`rain`/`storm` 全线协调；复核 `boat`/`tianquan` 夜景大图确认星空、灯晕、木作与玻璃透光均衡自然。
- **待 Round 7+ 深挖方向**（仍有 ~7h 23m）:
  - 精细打磨水岸微环境（`shallows.js` 浅水底石/苔藻过渡、`drift.js` 落叶浮萍聚集自然度、`rain.js` 近景雨丝与荷叶/水面击打表现）。
  - 精细审查建筑室内外接驳与微细节（`inscriptions.js` 匾额金箔磨损、`timber-age.js` 梁架/栏杆接触包浆、`embankment.js` 驳岸青石接缝、`stonebridge.js` 曲桥石板磨损）。
  - 进一步优化 `1080p` `day`/`rain`/`storm` 低帧机位（`meadow22`, `westGate22`, `fanBench`），力争晴昼全线稳 48–60、烟雨夜雨全线稳 40–60。

## Round 7 近景微材质复审（2026-12-27 11:30）
- **已验证解决**:
  - `doorKnocker.jpg`：新增真实金属 `仿古黄铜五金` PBR 材质（`metalness .82, roughness .33`），门环、铺首与门钉告别哑光土黄泥感，泛出真实古铜天光高光。
  - `curtain.jpg`：仰视柏树细枝由刺眼橙红转为自然橄榄褐，与树干和叶簇无缝过渡。
  - `rafter.jpg`（昼/夜）& `westGlass.jpg` & `tianquan.jpg`（夜）：晴昼宫灯呈温润陈旧油纸奶油色，消除亮黄灯塑料感；夜间与薄暮仍保留温暖明亮的琥珀灯辉。
  - Round 7B 5-tap 交叉双边体积光上采样：在 `dawnbridge`/`meadow22`/`hallwater` 晨光与烟雨原图中零条纹、零边缘渗色，夜雨全 7 机位创 FPS 新高。
- **待 Round 8+ 继续推进**（仍有 ~7h 06m）:
  - 审阅并打磨其余近景与空间体验机位（`bridge`, `bridgeClay`, `rainLotus`, `rainGlass`, `wetland`, `gallerySeat`, `insideLan`, `sand22`, `eastPond22`, `stepPond`, `moon`, `borrow22`）。
  - 重点排查水岸过渡、雨滴击水、远景借景北寺塔（`borrow22`/`tower`）以及 `eastcourt`/`street` 的层次感与微细节。

## Round 8 中盘验收汇总（2026-12-27 11:42）
- 审阅 `borrow22`, `gallerySeat`, `wetland`, `sand22`, `eastPond22`, `exit-east`, `exit-south`, `tower`, `rainLotus`, `bridge` 等 10 张原图，全部呈现极高完整度与自然光影。
- 生产构建与官方三园 10 项测试全部 exit 0（含 `1,860/1,860` 导航路线、桌面与手机 `solar-casters --strict`、`preview` 零错误零警告）。
- 下一阶段（~11:42–16:30）仍有 **~4h 48m 精修窗口** + **~2h 终极验收打包窗口（~16:30–18:36）**，聚焦：`garden_trees.glb` 外景树种/远景层次、水岸与荷塘雨天细节、全套 36–48 组新旧对照图册、以及后续 `foot-tour` 6 天候连续实走。

## Round 9 深度复审（2026-12-27 11:58）
- **`estate-r10h-mid` 32 张全园联系表**: 30 导览点 + `stone-lab` + `welcome` 全线协调自然，无悬浮、无破面、无过曝。
- **植被放大特写** (`groveNear`, `willow12`, `pine12`, `obliquePine`): 分叉自然、树皮苔纹真实、柳丝垂落流畅、无纸片感。
- **雨天细节与借景** (`rainGlass`, `rainLotus`, `rainSide`, `runoff`, `borrow22`, `window`): 窗格蓝玻璃、北寺塔框景、屋檐雨水与荷塘雨意极佳。
- **新发现待 Round 10 根治**:
  - `rainLotus.jpg`（烟雨）与 `hallwater.jpg`（晨光）前景平静浅色水面仍出现约 5–7 px 间距的极细微水平条纹（排除 `sin(11*q.y)` / `sin(22*q.x)`，待 Round 10 逐项开关 `mirrorDepth` / `airTarget` / `shadowBias` / `contact` `compose` 精确定位根因并根除！）。


## Round 10 视觉复审（2026-12-27 13:56）
- **前景水面水平条纹彻底根除**: 经单变量 A/B 确认根因为 `src/contact.js` `0.58×` 降采样 `mask` 与 `zMap` 像素网格错位；恢复 1:1 全分辨率 `mask`（保留 16-tap）后，`rainLotus`/`hallwater`/`canglang`（烟雨）与 `hallwater`/`dawnbridge`（晨光）5 机位全分辨率水面丝滑自然，零水平条纹。
- **昼间未审机位复核**: `bridgeClay`、`endTile`、`moon`、`street`、`eastArch`、`westArch`、`farPine`、`willow12` 表现极佳（瓦当滴水苔斑、椽头木纹、月洞门墙脚青苔极具实拍质感）。
- **夜景与东门精修通过**:
  - `redbridge`（夜）与 `gate`（夜）：山墙粉白墙不再被灯晕烤成平橘红，宫灯保留灯筋透光纹理。
  - `boat`（夜）与 `hallwater`（夜）：香洲二层纸窗透出温和室内暖光，树冠月色更清冷自然。
  - `eastcourt`（昼）：检票台压沉青石台座并收敛机箱明度，与兰雪堂门庭融为一体。
- **待后续阶段推进**: Round 11 室内/驳岸/东园草坡/街巷精修、六天候全量 `solar-step` + `foot-tour` 全动线实走验收、48 组新旧同机位对照库、实景照片对照报告、最终发布验收与离线单文件/压缩包交付。


## Round 11 视觉复审（2026-12-27 14:07）
- **东园开阔草坡 (`lawnBack`, `meadow22`, `nextHill`)**: 域扭曲与土窝斑块彻底消除斜向条带感，浅橄榄色“游戏草皮”转为层次扎实的江南熟草坪。
- **室内漆雕屏门 (`daoyingWood`, `insideLan`)**: 竹画与园景浮雕屏门增加上下边框包浆、细微竖纹与凹刻阴影，缎面漆光更真实。
- **前街铺装 (`laneShops`)**: 日照区青石板个体色差与宽尺磨损更丰富，降低重复平铺感。
- **后续焦点**: 剩余 ~4h 29m，转入六天候 `solar-step`（192 组）+ 剩余 5 天候 `foot-tour` 全动线实走 + 48 组同机位新旧对照库、实景照片对照报告及最终验收打包。


## Round 12 视觉复审（2026-12-27 15:00）
- **末轮 9 个未补审昼间机位**（`furongRound`, `frameGate`, `lanCarve`, `lanPost`, `bananaNear`, `bench22`, `lily22`, `ridge`, `ticket`）：全部达到一致写实水准。芙蓉榭圆洞框景水波与荷叶层次自然，荷塘锦鲤与蜻蜓微生态生动，芭蕉近景叶脉透光与焦边细节自然，东园土坡草苔与古树树根接地扎实，东门检票台与青石板比例沉稳。无投机性修改。
- **动态稳定性复核**: 6 天候 `solar-step` 192/192 零闪烁 + 7 组 `foot-tour`（`11.76 km` / `113,729` 帧）连续漫游全绿通过。
- **后续阶段**: 进入交付准备期（剩余 ~3h 36m）——48 组新旧对照库、5 非昼间天候对照、交互式 HTML 对照页、实景照片对照报告、最终生产构建、全套发布验收、离线单文件版与压缩包。


## Round 13 终审汇总（2026-12-27 15:48）
- 已建立完整可交互对照图库 `screens/comparison_r10h.html`（昼间 48 组、四天候 32 组、夜色 8 张、植被专项 12 张、建筑专项 12 张），全部 9 张联系表审阅通过，零控制台错误、零阻挡。
- 关键高清前后对照确认：`hallwater`（透亮天空与池水反射、昼间奶油色油纸宫灯）、`meadow22`（去乳白雾霾与草坡斜条）、`doorKnocker`（真实金属仿古黄铜高光）、`stonework`（太湖石岩腔 AO 与远景锐度）、`rain22`（温润翡翠芭蕉叶、江南柔和层云与零条纹水面）。
- 完整实景对照及诚实局限说明见 `REAL_PHOTO_COMPARISON_R10H.md`。


## Round 15 视觉复审（2026-12-27 16:47）
- **`westGlass`（留听阁 昼/夜）**: 修复 `jadeGlass` 分类 bug 后成为本轮最大视觉突破——白天古瓶绿玻璃自然映射窗外树影与天空并保留微弱手吹波纹，夜晚透出柔和室内灯意并带月光反射。
- **`loftSide`（浮翠阁 昼/夜）**: 翼角与角脊尖更收敛，夜间明瓦窗扇呈现细微片间珠光与月光掠影（注：角尖仍略偏直黑，留作 Round 16 可选再调）。
- **`redbridge`（小飞虹 昼/夜）**: 前景杜鹃灌木受光不再发白，晴昼红丝宫灯纹理与边框暗部更扎实。
- **`groveNear` / `obliquePine` / `bridgeClay`**: 树冠内腔体积感加深、仰面蜡质天光掠射自然；中景瓦面窑变斑块与苔斑明显消除平面灰板感。


## Round 16 视觉复审（2026-12-27 17:02）
- **`loftSide`（浮翠阁 昼/夜）**: 引入 `climb_scale` 后八角重檐翼角呈舒展外扬曲线，彻底告别“竖直黑角”感，夜景轮廓尤显古雅。
- **`bench22`（枇杷园）**: 修复世界坐标 `atan` bug 后，树干告别平滑巧克力圆柱，显现清晰纵裂皮纹、皮孔、青苔与斜射凹凸光影。
- **`eastbend` / `borrow22` / `fan22` / `rainEast`**: 曲桥栏杆去粉白转为旧青白石，池岸垂向砖石水线返潮自然接地。


## Round 17 视觉复审（2026-12-27 17:13）
- **`rainCourt` / `banana` / `bananaNear`（昼 & 烟雨）**: 芭蕉茎秆与叶背褪去荧光黄绿，阳光下粉墙竹蕉投影层次细腻，烟雨中叶片湿润翠绿不通体发暗。
- **`north22` / `fan22`**: 卅六鸳鸯馆古蓝花窗色泽更沉稳真实；`westGlass` 古瓶绿玻璃反射无回归。
