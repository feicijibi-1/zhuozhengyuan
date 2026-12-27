# 拙政园 · 光庭版

用 Three.js 和 Blender 重建的第一人称苏州园林。沿东北街穿过正门，在兰雪堂的屏风间看缀云峰，循曲桥去荷风四面亭，或在听雨轩停下听雨打芭蕉。东园、中园和西园共有 30 个导览点，可切换晨光、晴昼、薄暮、夜色、烟雨和夜雨。

![隔水望远香堂一带的实机画面](screens/gardenBook22/hallwater.jpg)

## 本机运行

安装 Node.js 24 和支持 WebGL 2 的浏览器。仓库已包含运行所需的模型、光照和贴图，游览时无需启动 Blender。

```sh
git clone https://github.com/feicijibi-1/zhuozhengyuan.git
cd zhuozhengyuan
npm ci
npm run build
npm run preview
```

在浏览器打开终端显示的本机地址，默认是 [http://127.0.0.1:4173/](http://127.0.0.1:4173/)。从源码开发时可以运行 `npm run dev`。在 Windows 上，构建后也可双击 [启动漫游.cmd](启动漫游.cmd)。

| 从哪里开始 | 看什么 |
| --- | --- |
| [曲桥晨光](http://127.0.0.1:4173/?view=scene-dawnbridge&light=dawn) | 顺着桥走到亭边，看荷叶和柳影 |
| [烟雨听雨轩](http://127.0.0.1:4173/?view=scene-rain22&light=rain) | 打开右下角声音，沿东廊走到北池边 |
| [梧竹幽居](http://127.0.0.1:4173/?view=scene-borrow22) | 站在圆门前按住 Z 看树梢间的北寺塔 |
| [夜雨小飞虹](http://127.0.0.1:4173/?view=scene-redbridge&light=storm) | 在廊桥内外观察檐下灯光和湿地倒影 |

以上链接需要先启动本机预览。若端口不同，将地址中的 4173 换成终端显示的端口。

## 漫游操作

| 操作 | 方法 |
| --- | --- |
| 行走 | WASD 移动，Shift 快走，C 切换慢行 |
| 环顾 | 鼠标拖动或双击锁定视角，Esc 释放。触屏使用左下摇杆移动，单指环顾 |
| 细看 | 按住 Z 临时放大，滚轮或双指连续变焦 |
| 导览 | M 打开地图，选“步行”沿红线前进，或选“直达”。“出入”列出正门和两处出口 |
| 环境 | 右下角切换天气和声音，默认静音 |
| 界面 | V 隐藏界面，H 打开帮助，P 显示帧率，F 切换全屏 |

## 同景对照和离线版

构建时会用仓库内的两套原图生成 [16 组同景对照](http://127.0.0.1:4173/journal.html)。拖动分界线比较三园版和光庭版，点“进入此景”从当前机位游览。

| 三园版 | 光庭版 |
| --- | --- |
| ![三园版兰雪堂](screens/gardenBook21/lanCarve.jpg) | ![光庭版兰雪堂](screens/gardenBook22/lanCarve.jpg) |
| ![三园版东园草坡](screens/gardenBook21/meadow22.jpg) | ![光庭版东园草坡](screens/gardenBook22/meadow22.jpg) |

需要完全离线游览时，在 `npm run build` 之后运行 `npm run standalone:light`。把生成的 `拙政园漫游-光庭版.html` 和 `拙政园漫游-光庭对照.html` 放在同一文件夹即可双击打开。详见[离线漫游说明](离线漫游说明.txt)。

## 工程与复原范围

- [src](src) 包含场景、碰撞、环境声和导览系统。[public](public) 包含运行资源。[models](models) 保留 14 份 Blender 工程。
- [tools](tools) 包含建模、烘焙和打包工具。[tests](tests) 包含路线和浏览器检查。构建离线版后，可用 `npm run check:light-offline` 在安装了 Chrome 的机器上验证离线行走和导览。
- [空间设计](SPEC.md)与[光庭版验收](光庭版验收.md)记录了设计取舍和测试结果。仓库保留生成同景对照所需的原图。验收记录和[历史说明](本机版本记录.md)中提及的其他本机截图、历史包、影片、长周期烘焙缓存未随源码提交。
- 园林依据公开资料重建，部分开间、陈设和出入口为虚拟游览设计。上层楼面和部分私院未开放，实地通行请以景区指引为准。常规漫游使用网格，[盆景园高斯试样](http://127.0.0.1:4173/?view=stone-lab&splat=1)基于本地模型生成。

## 许可与来源

项目许可证见 [LICENSE](LICENSE)。第三方资源另附[贴图来源](public/surfaces/SOURCES.md)、[Three.js](public/Three-MIT.txt)、[Meshoptimizer](public/Meshoptimizer-MIT.txt) 和[马善政字体](public/Ma-Shan-Zheng-OFL.txt)的许可及说明。
