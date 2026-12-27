# 园路、桥面、草地与灰墙的材质来源

源贴图取自 [Poly Haven](https://polyhaven.com/license) 发布的 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 资产。下列链接指向资产介绍与下载页。项目使用可下载的材质贴图，不含网站缩略图或场景样片。

| 资产 | 作者 | 所用通道 |
| --- | --- | --- |
| [Worn Rock Natural 01](https://polyhaven.com/a/worn_rock_natural_01) | Dimitrios Savva、Rob Tuytel | 漫反射、OpenGL 法线 |
| [Concrete Floor Worn 001](https://polyhaven.com/a/concrete_floor_worn_001) | Dimitrios Savva、Rico Cilliers | 漫反射 |
| [Mossy Brick Floor](https://polyhaven.com/a/mossy_brick_floor) | Charlotte Baglioni | 漫反射、OpenGL 法线 |
| [Rock Tile Floor](https://polyhaven.com/a/rock_tile_floor) | Charlotte Baglioni | 漫反射、OpenGL 法线 |
| [White Plaster 02](https://polyhaven.com/a/white_plaster_02) | Rob Tuytel | 漫反射、OpenGL 法线 |
| [Worn Mossy Plasterwall](https://polyhaven.com/a/worn_mossy_plasterwall) | Amal Kumar | 漫反射 |
| [Concrete Moss](https://polyhaven.com/a/concrete_moss) | Rob Tuytel | 漫反射 |
| [Grass Ground](https://polyhaven.com/zh/a/grass_ground) | Charlotte Baglioni | 漫反射 |
| [Leafy Grass](https://polyhaven.com/a/leafy_grass) | Charlotte Baglioni | 漫反射、OpenGL 法线 |

## 离线成品

七套 WebP 文件分别是林下地被 meadow、园路 paving、护岸及墙裙 ashlar、粉墙 lime、花岗石 granite、曲桥长条板石 slab 和厅堂方砖 hall。每套有一张 sRGB 色彩图和一张以 -n 结尾的线性切线空间法线图。游戏从本地加载成品，不需要联网。

原始扫描提供颗粒、叶片、砖石和风化表面。项目用程序重新配色，按构件尺寸绘制梅花卵石边带、人字砖缝、石板接缝和青苔分布，再把凹凸高度烘入法线。铺地纹样与石材磨损是艺术化重建，未经现场测绘。

## 可选的重烘焙

在资产页选择 JPG 1K 规格，将表列通道文件存放到项目的 `screens/stone-study/` 目录。各资产网址最后一段即下式中的 `asset`，通道 `channel` 为 `diff` 或 `nor_gl`。

`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{asset}/{asset}_{channel}_1k.jpg`

安装项目依赖及 Chrome 或 Edge 后，在项目根目录运行 `node src/bake-surfaces.mjs`。脚本接受环境变量 `CHROME_PATH` 指定浏览器二进制文件。仅重烘焙园路时运行 `node src/bake-surfaces.mjs paving`。
