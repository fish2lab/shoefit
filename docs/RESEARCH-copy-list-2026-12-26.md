# shoefit 参考实现 / 数据照搬清单

调研时间 2026-12-26。所有 ★ / 许可 / 日期为当日 GitHub API、Sketchfab API、Poly Haven API、HF 仓库实查；标「实测」的是本机跑出来的数字，标「建议」的是没实测过的设定值。
对象：`~/Project/shoefit` 工作区（未提交状态）与 `~/Downloads/shoefit-src/xref/heel.mp4`（Sakura Rabbit 参考片）。

---

## 0. 先看：现在差在哪（客观可测的）

| 项 | 现状（实测） | 参考 / 应有 | 差多少 |
|---|---|---|---|
| 步态周期 | `src/gait_data.js`: Fukuchi WBDS40walkT05，PERIOD **0.86896 s**，STANCE 0.59265，stride 0.905 m，速度 **1.042 m/s** → **138 步/分** | 参考片 `heel.mp4` 帧差自相关：主周期 **0.70 s**（一步），谐波 1.37 s → 周期 **1.37–1.40 s**，≈86 步/分；100STYLE `Neutral_FW` 实测周期 **1.40 s**、速度 **0.75 m/s** | 现在快约 60% |
| 步长 | stride 0.905 m | 100STYLE Neutral：0.75 m/s × 1.40 s = 1.05 m | 短 14% |
| 贴图 | `public/assets` 只有 `shoefit.bin/json` + HDR；`materials.js` 的皮肤/厚袜/薄袜/皮全是 `color + roughness + sheen/clearcoat` 常量，**0 张图片贴图** | 至少 albedo + normal + roughness，薄袜走 transmission/Beer–Lambert | — |
| 相机 | `CAMS.hero`: offset (0.96, 0.112, 0.35)，target (0, 0.112, 0.085)，fov **23°**(竖) → 距离 1.02 m、高 11.2 cm、偏侧前 20°、16:9 下 ≈ **50mm 等效**；参考片 1280×720 60fps 18.85 s | 同左（这一版已对过参考机位） | 保持 |
| 鞋跟离垫 | `SLIP = {maryjane: 5.2°, loafer: 5.6°}`，厚袜 +1.3°；绕 MTP 转 5.2° | 见 §4 数值 | — |

---

## 1. WebGL / three.js 布料、蒙皮变形：能抄什么

| 仓库 | ★ | 许可 | 语言 / 成立条件 | 关键文件 | 抄什么 |
|---|---|---|---|---|---|
| [mrdoob/three.js](https://github.com/mrdoob/three.js) `examples/webgpu_compute_cloth.html` | 122,739 | MIT | WebGPU compute（TSL），有 WebGL fallback（PBO） | `examples/webgpu_compute_cloth.html` | 官方 verlet 布料：30×30 顶点、结构 + 两条对角剪切弹簧、`stiffness 0.2`、`dampening 0.99`、`wind 1.0`、球碰撞 `radius 0.15` |
| [bandinopla/three-simplecloth](https://github.com/bandinopla/three-simplecloth) | 70 | MIT | three ≥0.182 WebGPU compute，**蒙皮网格**上用顶点色 mask 变布 | `src/SimpleCloth.ts`（1073 行） | 蒙皮 + 布混合的思路、球碰撞体、配置默认值（下） |
| [jspdown/cloth](https://github.com/jspdown/cloth) | 23 | MIT | WebGPU，**XPBD small-steps**，并行 Gauss–Seidel（图着色） | `src/physic/shaders/apply_constraint.compute.wgsl` 等 4 个 WGSL | XPBD 距离约束公式与默认参数（下） |
| [ccincotti3/webgpu_cloth_simulator](https://github.com/ccincotti3/webgpu_cloth_simulator) | 71 | **无 LICENSE 文件**（默认全权利保留 → 只读不抄） | WebGPU XPBD，配套 carmencincotti.com 教程 | `src/Constraint.ts`, `src/Cloth.ts` | 只可读思路 |
| [Yuu6883/WebGPUDemo](https://github.com/Yuu6883/WebGPUDemo) | 23 | MIT | TS + WGSL，延迟渲染 + 布料 | `src/` | 渲染管线参考 |
| [wrong-nebula/tinyNeDO](https://github.com/wrong-nebula/tinyNeDO) | 460 | Apache-2.0 | WebGPU + three.js TSL 包 `packages/three`（`tinynedo-three`），**胶囊体 + glb/obj 烘焙 64³ SDF 碰撞体 + 布 + Neo-Hookean 软体 tet** | `packages/three/README.md`, `examples/three/index.html` | 最接近「袜子贴在会动的脚/鞋上 + 软组织」的现成 web 栈；示例：1,015 顶点披风 + 7 个动态胶囊体、自碰撞（VT+EE Planar-DAT） |
| [matthias-research/pages](https://github.com/matthias-research/pages) Ten Minute Physics #14 | 934 | 见下注 | 纯 JS，CPU，XPBD | `14-cloth.html`（本地 `~/Downloads/shoefit-src/tmp-physics/`） | 向量化 XPBD 写法（现在工程 `src/vendor/cloth.js` 就来自它） |
| [InteractiveComputerGraphics/PositionBasedDynamics](https://github.com/InteractiveComputerGraphics/PositionBasedDynamics) | 2,315 | MIT | C++（可选 CUDA） | — | 离线参考；浏览器用不上（要 WASM 自己编） |
| [openxrlab/xrtailor](https://github.com/openxrlab/xrtailor) | 89 | Apache-2.0 | CUDA + C++，GPU XPBD，大批量数据生成 | — | 离线；stretch / bend / anisotropy / 自碰撞的模型定义 |
| [CptNemo0/ClothSimulation](https://github.com/CptNemo0/ClothSimulation) | 19 | MIT | C++ / HLSL（DX11） | — | 离线参考 |
| [steampower33/XPBD-Cloth](https://github.com/steampower33/XPBD-Cloth) | 30 | MIT | C++ / GLSL（Vulkan compute）+ 空间哈希 | — | 离线参考 |

> Ten Minute Physics：本地那份 `LICENSE` 取下来是 404；仓库里的代码文件通常各自带 MIT 头，抄前核对文件头。shoefit `THIRD_PARTY.md` 里按 MIT 记了。

### 可直接照抄的参数 / 片段

**three.js `webgpu_compute_cloth`**（弹簧力，TSL）
```js
// 30×30 顶点网格；每顶点连 4 条结构边 + 4 条对角剪切边；顶部每 5 个固定 1 个
dampening = 0.99; stiffness = 0.2; wind = 1.0; sphere radius = 0.15;
const delta = p1.sub(p0); const dist = delta.length().max(EPS);
const force = dist.sub(restLength).mul(stiffness).mul(delta).mul(0.5).div(dist);
```

**jspdown/cloth**（XPBD 距离约束，WGSL；可照搬到 compute 或 JS）
```wgsl
alphaTilde = compliance / (dt*dt);          // 先预计算
p1p2 = p1 - p2; dist = length(p1p2); grad = p1p2 / dist;
C = dist - rest;                            // 约束残差
lambda = -C / (w1 + w2 + alphaTilde);       // 拉格朗日乘子（单步、无累积）
p1 += grad * lambda * w1;  p2 -= grad * lambda * w2;
```
```js
// src/app.ts
solver: { deltaTime: 1/60, subSteps: 15, relaxation: 1, gravity: [0,-9.8,0] }
cloth:  { unit: 0.01, density: 0.270, stretchCompliance: 0, bendCompliance: 0.3 }   // 10×10 m 展开成 30×30 格
```

**three-simplecloth**（`src/SimpleCloth.ts` 默认配置）
```js
{ stiffness: 0.2, dampening: 0.96, gravityPerSecond: new Vector3(0, -9.8, 0),
  windPerSecond: 0, colliderRadiusMultiplier: 1, magnets: 0, maskMultiplier: 1, teleportDistance: 2 }
// 用法：SimpleCloth.onSkinnedMesh(clothingSkinnedMesh, renderer, cfg); 每帧 cloth.update(delta)
// 顶点色（color attribute，红色通道）当 mask：1 = 完全布料，0 = 完全蒙皮
```

**Ten Minute Physics #14**（`14-cloth.html`）
```js
gravity: [0, -10, 0]; dt: 1/60; numSubsteps: 15;
stretchingCompliance: 0.0; bendingCompliance: 1.0;      // 滑条 0..10
alpha = compliance / dt / dt;
// 每个子步：preSolve → 速度/位置积分 → solveStretching → solveBending → postSolve（v = (p - pPrev)/dt）
```

**tinyNeDO 的 three.js 用法**（`packages/three/README.md`，CDN 一行可用）
```js
import { TinyNedoPhysics } from "https://cdn.jsdelivr.net/gh/wrong-nebula/tinyNeDO@v0.3.0/packages/three/dist/index.js";
const physics = await TinyNedoPhysics(renderer, THREE, TSL);
await physics.addCloth(clothMesh, { pinTop: true, wind: [0, 0, -3.2] });
physics.addCollider(sphereMesh);          // 或 .glb/.obj 烘焙 64³ SDF 当碰撞体
physics.step(1 / 60);
// 低层：TinyNedoThreeCloth.fromBufferGeometry(...)；cloth.setAnisotropy(3.0, 1.0); cloth.setCapsules(capsules)
```
注意：它是「神经优化器（多层 V-cycle）」实现，不是标准 PBD，调参手感与上表不同；要 WebGPU。

---

## 2. 真实脚 / 鞋模型与数据

### 足部
| 来源 | 许可 | 地址 / 备注 |
|---|---|---|
| Blender Human Base Meshes v1.4.1（现在用的） | CC0 | https://www.blender.org/download/demo-files/ ，本地 `~/Downloads/shoefit-src/hbm/` |
| Sketchfab「Foot Skeleton&Skin」Novaky | CC-BY 4.0，11,190 顶点 | https://sketchfab.com/3d-models/none-47acc754a2754d73902dab2ec46fd416 ，适合剖面/骨架层 |
| Sketchfab「Normal Foot Anatomy」IRevans | CC-BY 4.0，580,326 顶点 | https://sketchfab.com/3d-models/none-eec7918028db41808255030915c9f15d |
| Sketchfab「Foot Topology Study」Johnson-Martin | CC-BY 4.0，19,328 | https://sketchfab.com/3d-models/none-4aa96c9b0a9b4cb1b3740f8e0558ffbc |
| Sketchfab「Foot」szilla.mini | CC-BY 4.0，39,978 | https://sketchfab.com/3d-models/none-6848e7fada624bd9bfa80730b90ab04d |
| BodyParts3D / Anatomography | CC BY-SA 2.1 Japan | https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html ；镜像 https://github.com/Kevin-Mattheus-Moerman/BodyParts3D |
| Z-Anatomy | CC-BY-SA 4.0（模型），435★ | https://github.com/LluisV/Z-Anatomy |
| MakeHuman MPFB2 + 官方 asset packs | 代码 AGPL；**素材 CC0**（含「natural female」皮肤包） | https://github.com/makehumancommunity/mpfb2 ；https://static.makehumancommunity.org/assets/assetpacks.html |

> Sketchfab 的「downloadable」模型要登录免费账号才能下（API 下载要 OAuth）。

### 鞋
| 来源 | 许可 | 面数 | 链接 |
|---|---|---|---|
| Sketchfab「Mary Jane shoe」dummbassolive | CC-BY 4.0 | 8,444 | https://sketchfab.com/3d-models/none-ca9934e2f760431d9e9547852cda334e |
| Sketchfab「Burgundy Mary Jane Shoes」mangoon14 | CC-BY 4.0 | 114,234 | https://sketchfab.com/3d-models/none-f76677f9923346ba960d4693d0a09fdc |
| Sketchfab「Mary Jane shoes」borkowskiaddison377 | CC-BY 4.0 | 596,304 | https://sketchfab.com/3d-models/none-0722e845e9864a54bdadc9ad2ef32f39 |
| Sketchfab「Mary Jane Shoes 3d Model(1)」mangoon14 | CC-BY 4.0 | 928,612 | https://sketchfab.com/3d-models/none-d17122e3a8f6431798c6b1c6ce146127 |
| Sketchfab「Mary Jane Heels」hiirusama | CC-BY-SA 4.0 | 4,760 | https://sketchfab.com/3d-models/none-e2bf5e0e470f4528b7cced2a9c4a2e4e |
| Sketchfab「women's loafer shoe」kienanm | CC-BY 4.0 | 50,000 | https://sketchfab.com/3d-models/none-97585d236e054b6a8e6530686e071bb8 |

- Poly Haven（522 个模型）只有 `rubber_boots`，没有玛丽珍/乐福；Smithsonian / Khronos 样件也没有可用鞋款。
- 鞋楦：没找到许可干净的免费鞋楦（Printables/Thingiverse/Cults3D 的 "shoe last" 多为 CC BY-NC-SA）。**继续用 `tools/bake.py` 从脚生楦**，Sketchfab 那几只只当外观/比例参照。
- 「穿鞋自动对脚」的开源规则：[TimeZ250/KK-AutoFit](https://github.com/TimeZ250/KK-AutoFit)（3★，**无 LICENSE**，只读）：按鞋跟高自动调踝角、脚趾弯度、站位高度，且有 `HeelMath.cs / Contact.cs / ShoeClearance.cs`，思路可借。

### 步态
| 来源 | 许可 | 实测 / 关键数 | 下载 |
|---|---|---|---|
| **100STYLE**（Mason et al. 2022） | **CC-BY 4.0** | Neutral_FW：118.636 s、7,118 帧、60 fps；root 位移 88.43 m → **0.75 m/s**；foot 旋转自相关 **1.40 s/周期**（0.70 s/步），≈82–86 步/分 | 原站 https://www.ianxmason.com/100style/ ；GLB 镜像 https://huggingface.co/datasets/rxr1/100style-glb （810 段、100 风格、UE 骨骼名 `root/pelvis/thigh_l/calf_l/foot_l/ball_l`；`objects/Neutral_FW/Neutral_FW.glb` 1.2 MB meshopt；`engine/Neutral_FW/Neutral_FW.glb` 9.3 MB 未压缩）。其它可用风格：`Proud_FW`、`Strutting_FW`、`GracefulArms_FW` |
| [PabloMesquida/three-procedural-locomotion](https://github.com/PabloMesquida/three-procedural-locomotion) | MIT，24★ | 默认（1.83 m 参考人）：`walkSpeed 1.4`、`stepFrequency 1.9` 步/s、`stepLength 0.8`、`stepHeight 0.045`、`dutyFactor 0.61`、`walkLandingLead 0.8`、`heelStrikeAngle 20°`、`heelLiftAngle 55°`、`toeClearance 0.02`。preset `tired`：`walkSpeed 0.8, stepFrequency 1.7, stepLength 0.55, heelLiftAngle 15°, heelStrikeAngle 6°`。`src/locomotion/FootRoll.ts`：脚跟/脚趾接触点、绕跖趾关节抬跟 + `bendToe`（脚趾留在地面） | npm / GitHub |
| LAFAN1（Ubisoft） | **CC-BY-NC-ND 4.0**（不能用） | — | https://github.com/ubisoft/ubisoft-laforge-animation-dataset |
| opensim-models（之前用的） | 仓库**无 LICENSE** | Gait2354 subject01（1.8 m 男性，跑步机） | 弃用 |
| CMU Mocap | 条款页本机连不上（`mocap.cs.cmu.edu` 无响应），没核对 | — | 不建议再引 |
| 本地 `~/Downloads/shoefit-src/peers/walkToy` | MIT（© andreaint） | `baseHeight = 1.8` 的程序化走路 | 可借 |

### 袜子 / 丝袜材质
- **贴图（全部 CC0）** Poly Haven：`cotton_jersey`、`jersey_melange`、`crepe_satin`（丝光）、`knitted_fleece`、`terry_cloth`、`stretch_poplin`、`ribbed_corduroy`、`fabric_leather_01/02`（皮）。页面 `https://polyhaven.com/a/<id>`，1k JPG 直链 `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/<id>/<id>_diff_1k.jpg`（附 `_nor_gl_`、`_rough_`）。
- **three.js 官方例里的参数**：
  - `webgl_materials_physical_transmission`：`transmission 1, ior 1.5, thickness 0.01, roughness 0`；
  - `webgpu_materials_sss`（皮肤次表面）：`thicknessDistortion 0.1, thicknessAmbient 0.4, thicknessAttenuation 0.8, thicknessPower 2.0, thicknessScale 16.0, roughness 0.3`，`thicknessColorNode = tex * vec3(0.5, 0.3, 0.0)`；
  - `webgl_loader_gltf_sheen` / `webgpu_loader_gltf_sheen`（KHR_materials_sheen）：`sheen`、`sheenRoughness`、`sheenColor`。
- **薄袜的 denier 混合**（[LastSipahi/PantyhoseShader](https://github.com/LastSipahi/PantyhoseShader)，**无 LICENSE** → 只抄公式）：
  ```hlsl
  rim     = pow(1 - dot(viewDir, normal), rimPower/10);      // 边缘更实
  fresnel = pow(1 - max(0, dot(viewDir, normal)), fresnelScale);
  denier  = (_Denier - 5) / 115;                             // 5–120 D 归一
  density = max(rim, denier * (1 - denierTex));              // 0=透出皮肤
  albedo  = lerp(skinColor, stockingColor, density) * (1 - fresnel);
  ```
  默认：`_Denier 25, _Smoothness 0.1, _Metallic 0.1, _RimPower 12, _FresnelScale 1`。厚白袜对应 60–120 D，薄白丝 10–20 D。

---

## 3. Sakura Rabbit「Real-Time Shoe Fitting / Shoe Studio」可查细节

- X（@Sakura_Rabbiter）原话：*"Added another useless little feature. As she walks, her heel lifts slightly off the insole, and the shoe buckle moves as the strap tightens."* 帖：https://x.com/Sakura_Rabbiter/status/2136005830495608841 ；另两帖 status/2135777107284549736、/2135766720711399452。完整 Unity 工程在 Fanbox `sakura-rabbit.fanbox.cc/posts/13148794` / Patreon `posts/shoe-studio-179144642`（付费，无开源）。
- 80.lv 报道（唯一可查技术描述，2026-12-24）：https://80.lv/articles/pick-your-favorite-shoes-try-them-on-this-girl-in-real-time
  - 可拾起鞋、旋转、靠近脚，角色会调整站姿、靠近鞋、把脚伸进去；
  - 鞋型有平底 / 中跟 / 高跟，**每双各有鞋底厚度、跟高与 deformation 设置**；脚自动适配鞋型，**软组织受压自然压缩、铺开**；
  - 可抓住松开的带子拉向搭扣，**带子受重力、运动、脚部接触**；可拉伸脚踝处的丝袜，看织物与带子/鞋面互动；黑/白丝切换、腿型可调；
  - 工程带**鞋类导入与校准工具、lattice 变形调节、strap physics 配置**。
- 她的其它相关 demo（都无源码）：丝袜拉伸/勾丝/撕破物理（2026-11-11 80.lv 报道）；Instagram reel `DhTE9slBRHd`「把鞋放旁边，脚自己会找到并穿上，包括鞋带」。
- 其它做鞋/袜贴合的高质量片段（无源码，无可谈许可）：azakhary 脚部解剖分层（x.com/azakhary/status/2133998121222836352）、dimsomedim 鞋带结（status/2135134260402987335）、以及之前调研里的 GPT-6.3 Astra 鞋带/Opus 5.6+Blender+Tripo 滑雪靴。
- **结论不变**：没有任何开源项目做到「鞋内腔 mm 级接触 + 跟离垫 + 搭扣收紧」，能照搬的是模拟底座 + 参数化步态 + 贴图/材质。

---

## 4. 照搬清单（逐块）

| 部位 | 直接拿 | 参数怎么设 | 必须自写 |
|---|---|---|---|
| 步态曲线 | **100STYLE `Neutral_FW` GLB（CC-BY 4.0）** 取 `foot_l / ball_l / calf_l / thigh_l / pelvis` 四元数，60 fps 取一个稳定周期平均；或换 `Strutting_FW`/`Proud_FW` 提气质 | 周期 **1.37–1.40 s**（步 0.70 s、≈86 步/分），速度 **0.75 m/s**，stride **1.05 m**（0.75×1.40）；duty factor 0.59–0.63（现在 0.593 在范围里）。按身高缩放：线性 ×(身高/1.70)。对照 three-procedural-locomotion 默认：`stepFrequency 1.9、stepLength 0.8、duty 0.61`（那是 1.83 m 的常速走，1.4 m/s；要慢走用 preset `tired` 那一档） | 周期平均、身高缩放；脚底着地约束（防滑步） |
| 脚滚动（heel→ball→toe） | three-procedural-locomotion `FootRoll.ts`（MIT）：脚跟/脚趾接触点、绕跖趾关节抬跟、`bendToe` 让脚趾贴地 | 落地脚尖上翘 `heelStrikeAngle` 20°（常速）～6°（慢走/疲惫）；离地抬跟 `heelLiftAngle` 55°（常速）～15°；踝背屈/跖屈峰值见 `heelStrikeAngle/heelLiftAngle` 两参数 | 跟离垫那一段（下面） |
| 脚跟离垫（跟还踩地、脚跟从鞋垫抬） | 无现成；形状照 `gait.js heelSlip`：`0.285→0.425` 起、约 0.50 峰、`0.465→0.645` 收 68%、`0.85→0.992` 合拢（依据 Biomechanisms 20:77, 2010：浅口鞋跟离垫发生在鞋跟离地之前） | **建议**峰值：玛丽珍 4–6°（有带子拉住，跟部间隙约 4–8 mm）；乐福 6–8°（约 6–12 mm）；厚袜吃掉 1.3°（约 2–3 mm 回弹）。现在 `SLIP = {maryjane 5.2, loafer 5.6, none 0}` 可取上限一侧 | 离垫幅度随鞋型/袜厚的映射、跟垫受压下沉（现在 `sink = 0.0016*ld`） |
| 踝带 / 搭扣 | jspdown XPBD 距离约束（WGSL 上面那段）或 `src/vendor/cloth.js`（TMP #14）；40×3 网格保持不变 | `subSteps 15, dt 1/60, stretchCompliance 0, bendCompliance 0.3`（jspdown 布的参数；窄带不要弯曲约束）；张力是归一化应变，不是牛顿 | 带子贴脚背、搭扣刚体簇、解开/扣上约束开关、带尾弹性段 |
| 袜 / 皮肤 / 皮材质 | three.js `webgpu_materials_sss`（皮肤）、`sheen`（棉袜）、`transmission alpha`（薄袜）；贴图 Poly Haven CC0 上面 8 张；皮肤贴图 MakeHuman CC0 skins | 皮肤：`thicknessAmbient .4, thicknessAttenuation .8, thicknessPower 2.0, thicknessScale 16`（SSS 例）+ 贴图；厚袜：`sheen .7, sheenRoughness .65`；薄袜：`transmission ≈ 0.55–0.75, ior 1.4–1.5, thickness 0.0002–0.0005 m, attenuation` 或 denier 公式（15–20 D）；皮：`clearcoat 1, clearcoatRoughness .15, roughness .26–.36` + leather normal | 薄袜双层 Beer–Lambert、罗纹/线圈程序化、袜口卷边 |
| 布料求解（若要上真解） | three.js `webgpu_compute_cloth`（MIT，参数见上）；要胶囊体/SDF 碰撞就 `tinyNeDO`（Apache-2.0）；只是参考读 `jspdown/cloth`（MIT） | 见 §1 各段 | 鞋腔 3 mm SDF 接触、2–3 mm 袜壳双层、软组织压缩/回弹、乐福鞋面隆起（FFD/形态键）、鞋口挤压 |
| 脚 / 鞋模型 | 脚继续用 Blender Human Base Meshes（CC0）；剖面骨架加 Sketchfab `Foot Skeleton&Skin`（CC-BY，11k 顶点，需署名）；鞋外观参照 Sketchfab CC-BY 的 6 只 | 保留 `tools/bake.py` 生楦 | 鞋腔内壁 SDF、鞋面可变形区权重 |
| 机位 | 保持 `CAMS`：hero offset (0.96, 0.112, 0.35) / target (0, 0.112, 0.085)、fov 23°（≈50mm 等效）；heel (0.23, 0.215, −0.30)→(0.004, 0.096, 0.040)；buckle (0.44, 0.175, 0.25)→(0.010, 0.092, 0.085)；top (0.30, 0.235, 0.40)→(0.004, 0.080, 0.100) | 参考片 1280×720 60fps 18.85 s，主周期 0.70 s；hero 机位跟近侧鞋、`z*0.88` | 跟拍阻尼 |

### 许可提醒
- 可抄代码：three.js、three-simplecloth、jspdown/cloth、Yuu6883/WebGPUDemo、tinyNeDO、PositionBasedDynamics、xrtailor、CptNemo0/ClothSimulation、steampower33/XPBD-Cloth、three-procedural-locomotion、walkToy（均 MIT / Apache-2.0）。
- **只读不抄**：ccincotti3/webgpu_cloth_simulator、KK-AutoFit、PantyhoseShader（都无 LICENSE）。
- 可抄数据：100STYLE（CC-BY 4.0，需署名）、Poly Haven（CC0）、MakeHuman 素材（CC0）、BodyParts3D（CC BY-SA 2.1 JP）、Z-Anatomy（CC BY-SA 4.0）、Blender base meshes（CC0）；Sketchfab 模型 CC-BY/CC-BY-SA（需署名、要登录下载）。
- 不要用：LAFAN1（NC-ND）、opensim-models（无许可）、CMU（条款未核实）。

---

## 5. 补充：用 GPT-6.3 Astra / Codex 做的鞋袜布料项目（2026-12-26）

没有找到明确标注用 Opus 5.6 做的鞋袜或内衣布料项目，只查了 GitHub、X 和网页搜索，不能说不存在。

| 项目 | 许可 | 看什么 | 这里怎么用 |
|---|---|---|---|
| [Humanoit](https://github.com/azakhary/humanoit)，作者称用 Astra-6.3 做 | MIT | `night/moto-leather.js`：同一高度场驱动斜率、染色、粗糙度，外加清漆下的宽蜡光。`night/boots.js`：带尾、扣环、短针分件建模，带边单独包边。`ankle-strain.js`：沿袜子纵向量压缩，刚性转动不起褶 | 皮革照搬并把颗粒缩小约 3 倍；搭扣按同样的分件思路重做；袜褶只跟踝前压缩走 |
| [VESPER Cloth Lab](https://github.com/Yasei-no-otoko/vesper-cloth-lab)，用 OpenAI Codex 做 | MIT | `textiles.wgsl`：纱线按投影频率衰减、掠射绒光、粗节噪声 | 横纹衰减式照搬 |
| [stocking-tears-web](https://github.com/FizzEat/stocking-tears-web) | 无 LICENSE | 未采用 | 只看不抄 |

参考片 1080p 原片量到的细节：搭扣是六瓣外圈加圆内圈，外径约为带宽 2.2 倍，带子从圈内穿过；带尾约为带宽 60%，露出约 9 mm，圆头；踝部几乎没有褶；针织横纹间距约 1.3 mm。
