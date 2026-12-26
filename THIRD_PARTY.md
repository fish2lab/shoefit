# 第三方代码、数据与素材

## 运行时代码

| 来源 | 许可 | 实际用途 |
|---|---|---|
| [mrdoob/three.js r188](https://github.com/mrdoob/three.js/tree/r188) | [MIT](src/vendor/LICENSE.three) | WebGLRenderer、Reflector、OrbitControls、HDR、后处理。[官方 WebGPU cloth](https://github.com/mrdoob/three.js/blob/r188/examples/webgpu_compute_cloth.html) 的横纵和两条对角连接移入 clothGrid，沿用 0.99 阻尼基值 |
| [bandinopla/three-simplecloth](https://github.com/bandinopla/three-simplecloth/blob/f829b8d8f633d2d180aeb564c0c2aa1540deb190/src/SimpleCloth.ts) 0.0.6 | [MIT](src/vendor/LICENSE.simplecloth) | 移植 addSpring 去重、computeSpringForces 和顶点有符号力累加。厚袜沿用 stiffness 0.2、dampening 0.96 |
| [Matthias Müller / Ten Minute Physics #14](https://github.com/matthias-research/pages/blob/master/tenMinutePhysics/14-cloth.html) | [MIT](src/vendor/LICENSE.physics) | 向量数组操作和 solveStretching 内循环，用于带子的柔度距离约束 |
| [N8python/n8ao](https://github.com/N8python/n8ao) 2.1.2 | CC0-1.0 | 屏幕空间遮蔽 |

移植代码见 [cloth.js](src/vendor/cloth.js)。三个示例中，前两个原本使用 WebGPU，现用 CPU 类型化数组，让弹簧和鞋腔接触共享同一帧的坐标。刚性扣、可打开连接、脚面接触、针织层法向位移限制和鞋腔仍是项目实现。没有运行上游 WebGPU 内核。

## 素材

- Claudiane Fukuchi, Reginaldo Fukuchi, Marcos Duarte. [A public data set of overground and treadmill walking kinematics and kinetics of healthy individuals, v5](https://doi.org/10.6084/m9.figshare.5722711.v5)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，[DataCite 许可记录](https://api.datacite.org/dois/10.6084/m9.figshare.5722711.v5)。取 [WBDSascii.zip](https://ndownloader.figshare.com/files/10058986) 的 WBDS40walkT05mkr.txt 和 WBDS40walkT05grf.txt。截取左右脚周期、对齐、平均并低通滤波，结果在 src/gait_data.js。运行时调整步长、步频、足部俯仰和摆动高度。
- [Blender Human Base Meshes v1.4.1](https://www.blender.org/download/demo-files/)，CC0。GEO-body_female_realistic 膝上以下部分，生成皮肤、袜壳和两款鞋楦。鞋的外壳、内衬、鞋底和扣件由项目生成，没有引入外部成鞋模型。
- [Poly Haven studio_small_09](https://polyhaven.com/a/studio_small_09)，CC0。1k HDR 环境光。
- 开发工具 Vite（MIT）、bpy（GPL，仅离线烘焙）、NumPy、SciPy、scikit-image（BSD 系列）。

## 视觉对照

- [Sakura Rabbit 原视频](https://x.com/Sakura_Rabbiter/status/2136005830495608841) 的用户提供截图用于估计取景、投影和高光。没有提取 Unity 资产。
- [官方布料截图](https://github.com/mrdoob/three.js/blob/r188/examples/screenshots/webgpu_compute_cloth.jpg)、[three-simplecloth 封面](https://github.com/bandinopla/three-simplecloth/blob/f829b8d8f633d2d180aeb564c0c2aa1540deb190/cover.jpg)、[three-procedural-locomotion 步态图](https://github.com/PabloMesquida/three-procedural-locomotion/blob/main/media/walk.png) 只看图，未随仓库分发。
