# 第三方代码、数据与素材

## 运行时代码

| 来源 | 许可 | 实际用途 |
|---|---|---|
| [mrdoob/three.js r188](https://github.com/mrdoob/three.js/tree/r188) | [MIT](src/vendor/LICENSE.three) | WebGLRenderer、Reflector、OrbitControls、后处理。[PCSS 软阴影示例](https://github.com/mrdoob/three.js/blob/r170/examples/webgl_shadowmap_pcss.html)移植为 src/vendor/pcss.js。[官方 WebGPU cloth](https://github.com/mrdoob/three.js/blob/r188/examples/webgpu_compute_cloth.html) 的横纵和两条对角连接移入 clothGrid，沿用 0.99 阻尼基值 |
| [bandinopla/three-simplecloth](https://github.com/bandinopla/three-simplecloth/blob/f829b8d8f633d2d180aeb564c0c2aa1540deb190/src/SimpleCloth.ts) 0.0.6 | [MIT](src/vendor/LICENSE.simplecloth) | 移植 addSpring 去重、computeSpringForces 和顶点有符号力累加。厚袜沿用 stiffness 0.2、dampening 0.96 |
| [Matthias Müller / Ten Minute Physics #14](https://github.com/matthias-research/pages/blob/master/tenMinutePhysics/14-cloth.html) | [MIT](src/vendor/LICENSE.physics) | 向量数组操作和 solveStretching 内循环，用于带子的柔度距离约束 |
| [azakhary/humanoit](https://github.com/azakhary/humanoit) @36021fa | [MIT](src/vendor/LICENSE.humanoit) | 皮革：night/moto-leather.js 的 hideGrain 噪声与系数（高度场同时驱动斜率、颜色、粗糙度）和清漆下的宽蜡光。颗粒频率按特写提高约 3 倍。皮肤改写了 [foot-skin.js](https://github.com/azakhary/humanoit/blob/36021fa/src/extremities/foot-skin.js) 的末端充血、微色斑和灌注公式，换成 HBM 左足静止坐标和本地噪声。踝前褶皱借鉴 ankle-strain.js。袜口勒痕（src/sock/cuff.js）参考 docs/calf-mechanics.md 的软组织受压描述，公式自写。相邻脚趾沿趾列互相推开的做法参考 foot-rig.js 的链式投影，代码自写（src/foot/toes.js） |
| [Yasei-no-otoko/vesper-cloth-lab](https://github.com/Yasei-no-otoko/vesper-cloth-lab) @60e04c5 | [MIT](src/vendor/LICENSE.vesper) | textiles.wgsl 的纱线衰减式 exp2(-4.1·footprint²)，用于袜子横纹防摩尔纹 |
| [evanw/webgl-water](https://github.com/evanw/webgl-water) @73eda8b | [MIT](src/vendor/LICENSE.webgl-water) | src/vendor/water.js：高度更新、余弦水滴，以及「加回旧体积、减去新体积」推水的做法。改动：波速可调，干处反射波，速度加扩散以压掉网格尺度的驻波，物体改用鞋底高度图 |
| [790395245/stocking-tension](https://github.com/790395245/stocking-tension) | [MIT](src/vendor/LICENSE.stocking-tension)，其模型 CC BY，未使用 | 薄袜「逐顶点应变决定透光」的思路：织物被拉开，纱线占比下降，alpha 和粗糙度下降，掠射光增强。公式和系数在 src/materials/knit.js、src/sock/tension.js 里重写，应变从袜筒网格算出。没有搬它的 Verlet 布和 SDF 碰撞 |
| [m2-md/subsurface-scattering-wax-skin](https://github.com/m2-md/subsurface-scattering-wax-skin) @56d3cf7 | [MIT](src/vendor/LICENSE.wax-skin) | 皮肤透光：backTranslucency() 的「光线向法线偏折后与视线相对」波瓣，和离线烘焙厚度（余弦加权 Hammersley 半球采样）的流程。改动：厚度存成逐顶点毫米数，按光线方向折成弦长，RGB 各用一个衰减长度；烘焙用 NumPy 重写，见 tools/toes.py |
| [N8python/n8ao](https://github.com/N8python/n8ao) 2.1.2 | CC0-1.0 | 屏幕空间遮蔽 |
| [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) 6.39.6 | Zlib | n8ao 的传递依赖，由 pnpm-lock.yaml 锁定；本项目源码不直接引用，也没有打进网页构建 |

移植代码见 [cloth.js](src/vendor/cloth.js)。三个示例中，前两个原本使用 WebGPU，现用 CPU 类型化数组，让弹簧和鞋腔接触共享同一帧的坐标。刚性扣、可打开连接、脚面接触、针织层法向位移限制和鞋腔仍是项目实现。没有运行上游 WebGPU 内核。

瓷砖、镜子、湿痕和坐姿摆腿的代码由本项目编写，方法来自公开资料：

- 棋盘格按像素足迹求平均，公式来自 Inigo Quilez 的文章 [filtering the checkerboard pattern](https://iquilezles.org/articles/checkerfiltering/)。[网站首页](https://iquilezles.org/)写明，站内实现算法的代码按 MIT 授权。
- 每块砖、每滴水的随机数用 Dave Hoskins 的 [Hash without Sine](https://www.shadertoy.com/view/4djSRW) 写法（patch.js、leather.js、tiles.js、wetfloor.js、chair.js、film/camera.js）。2026-12-27 再次检索，仍没有找到许可原文。换掉它会改变皮肤、皮革和瓷砖的随机花纹，所以先保留；公开发布前应确认或换掉。
- 小腿和脚的质量、质心、回转半径按 David A. Winter《Biomechanics and Motor Control of Human Movement》的常用比例取约数，踝关节刚度和阻尼为估计值。

## 各产物带走了什么

- **网页构建**（`dist/`）：`vite build` 按实际打进包的模块生成 `LICENSES.txt`，并附上本文件；缺许可原文就中止构建。
- **演示片**（`docs/closeup.mp4`、`docs/promo.mp4` 等逐帧渲染的片子）：画面含下面两种字体的字形，有声版含 Salamander 采样。出片目录的 `manifest.json` 记录字体文件、对应的 OFL 文本和摘要。
- **截图和读数**：只含本项目渲染的画面；视觉对照中的参考片画面另见文末。

## 只读过、没有使用的来源

下列项目只看了效果和做法，没有复制代码、模型、动作或贴图；镜像放在 docs/refs，已从仓库排除。

- mengyizhang10/foot-study：MIT。脚趾逐节转动、弯折处出现褶皱是看过它之后决定做的；铰链、权重、褶皱公式和姿态都是本项目自写（src/foot/toes.js、tools/toes.py）。
- ccincotti3/webgpu_cloth_simulator：MIT。
- gdevsnack-ai-labs/stocking-tear：MIT / CC0。src/sock/tension.js 的勾丝是自写的一维扩展模型。
- FizzEat/stocking-tears-web：MIT。交互式杏仁形解析 SDF 撕裂破洞 + 卷边 + 垂向抽丝（src/interact/tear.js、src/materials/knit.js）和程序化 WebAudio 拟音（src/interact/audio.js）借鉴其思路，全部代码自写。
- oxfanrex 的尼龙袜视频：MIT，可自由参考复用。

scottstts/NeDO-Web-Sim 和 serdarozturk/three-drape 是 Apache-2.0，读过但没有引入。

液体部分（src/fx/soak.js、damp.js、physics.js）是按论文公式自写的，没有复制代码。读过但没有使用：PavelDoGreat/WebGL-Fluid-Simulation、amandaghassaei/FluidSimulation、JustinRaver/wet-paper、arsena21/writing-on-water（均为 MIT），libWetCloth（MPL-2.0）。它们解的是不可压缩二维流、纸面晕染或离线布料，没有实时薄膜和针织芯吸。引用的论文列在 docs/DESIGN-liquid-2026-12-27.md 第 6 节。

`docs/ref/feet-32-34/` 里的照片来源和许可没有核实，没有加入仓库。

## 素材

- Ian Mason, Sebastian Starke, Taku Komura. [100STYLE](https://www.ianxmason.com/100style/)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。取 Neutral_FW，经 [rxr1/100style-glb](https://huggingface.co/datasets/rxr1/100style-glb) 的 GLB 转换版读取。改动：截取周期、取中位数、滤波、相位对齐到参考片，结果在 src/foot/gait_data.js。
- [Blender Human Base Meshes v1.4.1](https://www.blender.org/download/demo-files/)，CC0。GEO-body_female_realistic 膝上以下部分，生成皮肤、袜壳和两款鞋楦。鞋的外壳、内衬、鞋底和扣件由项目生成，没有引入外部成鞋模型。
- [Poly Haven](https://polyhaven.com) 贴图与模型，CC0：cotton_jersey、jersey_melange、crepe_satin、fabric_leather_01、fabric_leather_02、croissant。
- 演示片配乐：Modest Mussorgsky《图画展览会》「漫步」（1874，公有领域），本项目自行编配。钢琴采样 [Salamander Grand Piano V3](https://sfzinstruments.github.io/pianos/salamander)，Alexander Holm，[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)，改动：变调、截短、混音；采样本身不在仓库里。
- 演示片字体：[Cormorant Garamond](src/film/fonts/)、[IBM Plex Mono](src/film/fonts/)，SIL OFL 1.1，许可全文在同一目录。Cormorant 是改过的版本（等高数字）。
- 开发工具 Vite（MIT）、bpy（GPL，仅离线烘焙）、NumPy、SciPy、scikit-image（BSD 系列）。

## 34 码的测量与视觉参考

- Jurca、Žabkar、Džeroski，[Analysis of 1.2 million foot scans from North America, Europe and Asia](https://www.nature.com/articles/s41598-019-55432-z)，2019。按图 1 取截面，按图 3D–F 估计 220 mm 女足平均尺寸范围。只引用统计结果。
- 对照足弓侧面、趾序和甲床的实拍照片见 [UXGO](https://www.uxgo.de/Ratgeber/UEbungen/Plattfuss-UEbungen/)、[SmartFeet](https://smartfeet.fr/es-es/blogs/todo-lo-que-debe-saber-sobre-los-pies/el-pie-egipcio)、[Lejan](https://lejanbrand.com/blogs/lejan-blogs/tipos-de-pie-y-como-identificar-el-tuyo-en-tres-minutos)。鞋头、沿条、高光和缝线对照 [Francesco Donni 玛丽珍](https://www.lamoda.ru/p/mp002xw1k5az/shoes-francescodonni-tufli/) 和 [G.H.BASS Weejuns](https://www.ghbass-eu.com/products/weejuns-penny-loafers-wine-leather)。照片仅供观察，未打包进项目。
- [Humanoit 许可范围](https://github.com/azakhary/humanoit/blob/36021fa/LICENSES.md) 将原创代码、特定可再分发贴图和受单独条款约束的模型数据分开。只复用了上表中的 MIT 代码。未引入 Petite、Footsie 拟合数据、原生 UV、Stocking 资源或任何上游角色贴图。

## 视觉对照

- [Sakura Rabbit 原视频](https://x.com/Sakura_Rabbiter/status/2136003992476082177)，MIT。docs/ref/heel.mp4、docs/compare.mp4、docs/comparison.jpg、docs/closeup.jpg 和 docs/review/ref-round*.jpg 为其画面，按 MIT 使用。没有使用其 Unity 工程或资产。
- [官方布料截图](https://github.com/mrdoob/three.js/blob/r188/examples/screenshots/webgpu_compute_cloth.jpg)、[three-simplecloth 封面](https://github.com/bandinopla/three-simplecloth/blob/f829b8d8f633d2d180aeb564c0c2aa1540deb190/cover.jpg)、[three-procedural-locomotion 步态图](https://github.com/PabloMesquida/three-procedural-locomotion/blob/main/media/walk.png) 只看图，未随仓库分发。
