# 第三方代码、数据与素材

## 运行时代码

| 来源 | 许可 | 实际用途 |
|---|---|---|
| [mrdoob/three.js r188](https://github.com/mrdoob/three.js/tree/r188) | [MIT](src/vendor/LICENSE.three) | WebGLRenderer、Reflector、OrbitControls、后处理。[PCSS 软阴影示例](https://github.com/mrdoob/three.js/blob/r170/examples/webgl_shadowmap_pcss.html)移植为 src/vendor/pcss.js。[官方 WebGPU cloth](https://github.com/mrdoob/three.js/blob/r188/examples/webgpu_compute_cloth.html) 的横纵和两条对角连接移入 clothGrid，沿用 0.99 阻尼基值 |
| [bandinopla/three-simplecloth](https://github.com/bandinopla/three-simplecloth/blob/f829b8d8f633d2d180aeb564c0c2aa1540deb190/src/SimpleCloth.ts) 0.0.6 | [MIT](src/vendor/LICENSE.simplecloth) | 移植 addSpring 去重、computeSpringForces 和顶点有符号力累加。厚袜沿用 stiffness 0.2、dampening 0.96 |
| [Matthias Müller / Ten Minute Physics #14](https://github.com/matthias-research/pages/blob/master/tenMinutePhysics/14-cloth.html) | [MIT](src/vendor/LICENSE.physics) | 向量数组操作和 solveStretching 内循环，用于带子的柔度距离约束 |
| [azakhary/humanoit](https://github.com/azakhary/humanoit) @36021fa | [MIT](src/vendor/LICENSE.humanoit) | 皮革：night/moto-leather.js 的 hideGrain 噪声与系数（高度场同时驱动斜率、颜色、粗糙度）和清漆下的宽蜡光。颗粒频率按特写提高约 3 倍。ankle-strain.js 只借思路，未抄代码：褶皱只跟踝前压缩走 |
| [Yasei-no-otoko/vesper-cloth-lab](https://github.com/Yasei-no-otoko/vesper-cloth-lab) @60e04c5 | [MIT](src/vendor/LICENSE.vesper) | textiles.wgsl 的纱线衰减式 exp2(-4.1·footprint²)，用于袜子横纹防摩尔纹 |
| [evanw/webgl-water](https://github.com/evanw/webgl-water) @73eda8b | [MIT](src/vendor/LICENSE.webgl-water) | src/vendor/water.js：高度更新、余弦水滴，以及「加回旧体积、减去新体积」推水的做法。改动：波速可调，干处反射波，速度加扩散以压掉网格尺度的驻波，物体改用鞋底高度图 |
| [N8python/n8ao](https://github.com/N8python/n8ao) 2.1.2 | CC0-1.0 | 屏幕空间遮蔽 |

移植代码见 [cloth.js](src/vendor/cloth.js)。三个示例中，前两个原本使用 WebGPU，现用 CPU 类型化数组，让弹簧和鞋腔接触共享同一帧的坐标。刚性扣、可打开连接、脚面接触、针织层法向位移限制和鞋腔仍是项目实现。没有运行上游 WebGPU 内核。

## 素材

- Ian Mason, Sebastian Starke, Taku Komura. [100STYLE](https://www.ianxmason.com/100style/)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。取 Neutral_FW，经 [rxr1/100style-glb](https://huggingface.co/datasets/rxr1/100style-glb) 的 GLB 转换版读取。改动：截取周期、取中位数、滤波、相位对齐到参考片，结果在 src/foot/gait_data.js。
- [Blender Human Base Meshes v1.4.1](https://www.blender.org/download/demo-files/)，CC0。GEO-body_female_realistic 膝上以下部分，生成皮肤、袜壳和两款鞋楦。鞋的外壳、内衬、鞋底和扣件由项目生成，没有引入外部成鞋模型。
- [Poly Haven](https://polyhaven.com) 贴图与模型，CC0：cotton_jersey、jersey_melange、crepe_satin、fabric_leather_01、fabric_leather_02、croissant。
- 开发工具 Vite（MIT）、bpy（GPL，仅离线烘焙）、NumPy、SciPy、scikit-image（BSD 系列）。

## 视觉对照

- [Sakura Rabbit 原视频](https://x.com/Sakura_Rabbiter/status/2136003992476082177)，版权归作者。docs/ref/heel.mp4、docs/compare.mp4、docs/comparison.jpg、docs/closeup.jpg 和 docs/review/ref-round*.jpg 含原片画面，只作本地对照，公开仓库前应移除。没有使用其 Unity 工程或资产。
- [官方布料截图](https://github.com/mrdoob/three.js/blob/r188/examples/screenshots/webgpu_compute_cloth.jpg)、[three-simplecloth 封面](https://github.com/bandinopla/three-simplecloth/blob/f829b8d8f633d2d180aeb564c0c2aa1540deb190/cover.jpg)、[three-procedural-locomotion 步态图](https://github.com/PabloMesquida/three-procedural-locomotion/blob/main/media/walk.png) 只看图，未随仓库分发。
