# X @MENGYIZHANG10（Zack Z）调研 — 2026-12-27

来源：twitter-cli（登录态）抓取主页 + 15 条推文；14 条带视频已下载抽帧查看；
演示站 https://foot-study-ten.vercel.app/ 直接抓了 HTML / app.js / model.js / rig.json 看实现。

## 账号

- name：Zack Z，@MENGYIZHANG10，id 1461715237439041539，2021-11-19 注册；bio / location / url 全空。
- 859 followers / 15 following / 16 tweets（全部为 2026-12-13 → 12-26 所发）。无 GitHub 账号（搜过 0 命中）。
- 每条都挂 #GPT63Astra（少数 #GPT-6.3），即「用 GPT-6.3 Astra 生成代码做出来的 demo」届的展示账号。
- 演示站页面底部印着 "Designed with GPT 6.3"；NEVER 开源自己代码，只放出 Foot Study 一个线上 demo。

## 五条主线

| # | 主题 | 帖子数 | 代表推 |
|---|---|---|---|
| 1 | Foot Study：Three.js 实时脚部/脚趾 rig（皮肤、皱褶、静脉、肌腱、连裤袜、油、冰淇淋融化、鞋带扣） | 10 | 2132812747528376501（开篇）、2136169060845191585、2136340144638824503 |
| 2 | MetaHuman 高跟换鞋 rig | 2 | 2133782369677304220、2134704629997019265 |
| 3 | UE 5.8 MetaCloth：NeDO GPU 布 + Chaos Cloth + CPU 软体回馈 | 2 | 2132206822094434306、2136532959763300701 |
| 4 | 3DGS 高斯头像 + 面部动捕（GNM / SHARP / FACS） | 2 | 2134895581780906021（Ciri）、2135091741300793639（Tony Stark） |
| 5 | 演示站链接 | 1 | 2132853323204370505 → https://foot-study-ten.vercel.app/ |

## 1. Foot Study（核心）

- 开篇 2132812747528376501（12-15，43 likes，50s）：「I saw @korodesign's GPT-6.3 Astra hand demo and thought… what about feet?」——在 Blender + Three.js 里建了 10 个独立脚趾、动态皱褶、肌腱、静脉，实时。
- 演示站 https://foot-study-ten.vercel.app/ （12-15 发的，11 likes，26 书签）是纯静态 Vercel 站 + three.js **r187**，无框架打包（原生 ES module）。
  - 页面 UI：Skin / Clay / Wireframe 三种材质；Tendons / Legs / Profile 分组；
    Lift·Curl 5 趾 × 左右独立滑杆；预设 Relax / Open / Curl / Split / Lift；
    Seated loop 1/900 帧、0.25×–1×；Light angle；Skin detail / Vein tint / Vein relief / Knee shape 滑杆。
  - 资源（均为公开 fetch）：`rig.json`（37 根骨：thigh/calf/foot/ball + 每脚 5 趾 × 2–3 节，共 10 趾关节链）、
    `motion.json`（900 帧循环动画）、`skin.bin` / `surface.bin`（网格，抽帧看状态栏 ≈137,641 verts / 461,778 tris）、
    `extensors.bin` / `flexion.bin` / `folds.bin`（肌腱、屈曲、皱褶）、
    `vascular.bin` + `veins.png`（静脉）、`joint_band.bin` / `joint_uv.bin` / `knee.bin`、
    `T_Body_D.webp` / `T_Body_N.webp`（MetaHuman 风格的 T_Body 贴图命名）、`epidermis.png`、
    `lilac.png`（影棚）、`index.bin`。
  - JS 模块：`app.js`（UI/状态）、`model.js`（装配 + 蒙皮 + 形态）、`solve.mjs`（滑杆解算）、
    `dermis.js`（皮肤着色，带 wrap 光）、`mat.js`（材质/影棚）、`studio.js`（灯光）。
  - 结论：自写皮肤 shader + 程序化皱褶/肌腱/静脉贴图通道 + 37 骨蒙皮。值得注意：整站轻量、无打包、资源全可 curl。
- 其他 Foot Study 推（都看过了）：
  - 2136169060845191585（12-24，415 likes，15s）：脚趾卷曲时动态皱褶；末尾切到 Skinning weights / Stocking stretch / Toe bone influence 热力图。
  - 2136546287181029429（12-25，180 likes，18s）：白针织袜下透出脚趾；同一动作重放给 toe joints + skinning weights 图。
  - 2136340144638824503（12-25，1218 likes，22s）：油滴在皱褶上流动，脚跟拉丝；末尾 oil coverage map。
  - 2136337647895515155（12-25，12 likes，22s）：油的另一版（同一演示）。
  - 2136548029402693768（12-25，365 likes，45s）：视频内标 "Melt — Foot Study Lab · Three.js"，连裤袜脚踩冰棍，压力驱动局部融化、糖水染色；注明「Ice and melting adapted from Theo Tillberg's 03 Melt」。
  - 2136929941732429861（12-26，875 likes，43s）/ 2136934029266214929（12-26，791 likes，17s）：Foot Study 圣诞版——高跟 + 可动搭扣，脚穿高跟鞋走上木地板。
- （抽帧核过画面：健康的脚模、紫罗兰影棚、UI 完整，不是 PPT 吹牛。）

## 2. MetaHuman 高跟 rig

- 2133782369677304220（12-18，694 likes，30s）：三双高跟一个 MetaHuman rig，14s 处换鞋，按鞋跟高度 blend 脚形，一个 toe blend shape 适配三双。
- 2134704629997019265（12-20，751 likes，30s）：同 rig 裸足；每脚 7 个接触区，脚趾肉垫落地压平展开；注明「Anatomy adapted from @azakhary's Humanoit demo (BodyParts3D)」。
- （抽帧：黑高跟/绑带鞋/袜口等三款鞋真实在脚上，脚不塌平；UI 仍是 Foot Study 那套。）

## 3. UE 5.8 MetaCloth（NeDO GPU 布 + Chaos Cloth + CPU 软体）

- 2132206822094434306（12-13，12 likes，54s）：WebGPU 版 NeDO 舞裙 → UE 5.8 版对比；自述「Inspired by @scottstts's NeDO-Web-Sim，在做把 Chaos Cloth Assets 和 NeDO 神经求解器合起来的布插件」，180 Hz GPU 模拟、直接渲染、可拖拽；画面左上 "Designed with GPT 6.3"。
- 2136532959763300701（12-25，1028 likes，18s，竖屏）：片名 "Does cloth push back? / One motion, two runs / 8.7% less vertical travel / Peak gap of 24.3 mm"，黑色吊带胸颈布料 vs 软体 对比 A/B（Feedback off/on），把 NeDO GPU 布的力回馈给 CPU 软体。片里写 "UE 5.8 / 120 Hz offline capture / 38 points / 7.42 s"。（评论区：有工程师质疑每 substep GPU→CPU 拷贝会爆 RAM/线程；作者没公开代码。）
- 实测抓帧：视频是胸衣/锁骨颈部布料下落对比，不是全身衣服。

## 4. 3DGS 高斯头像 + 面部动捕

- 2134895581780906021（12-21，66 likes，33s）：一个高斯头，4 组表演（《巫师 4》Ciri 脸）；GNM 网格多视角重拟合，SHARP 补皮肤细节，网格保持固定；驱动片段来自 Google GNM 样本；有 Gaze direction 控制条。
- 2135091741300793639（12-21，23 likes，40s）：RDJ → Tony Stark，3DGS + 面部动捕；自述表情还不完美。
- 标签 #MetaFACS 无相关技术资料可查（作者自造词？）。

## 5. 逐条帖子表（含 metrics，2026-12-27 抓取）

| id | 日期(UTC) | likes | views | bookmarks | 时长 | 摘要 |
|---|---|---|---|---|---|---|
| 2136934029266214929 | 12-26 21:15 | 791 | 42,106 | 511 | 17s | Foot Study 圣诞高跟+搭扣 |
| 2136929941732429861 | 12-26 20:59 | 875 | 63,247 | 516 | 43s | Foot Study 圣诞场景 |
| 2136548029402693768 | 12-25 19:42 | 365 | 14,784 | 219 | 45s | 冰棍融化 Melt |
| 2136546287181029429 | 12-25 19:35 | 180 | 18,867 | 112 | 18s | 透袜脚趾 + skinning weights |
| 2136532959763300701 | 12-25 18:42 | 1028 | 50,875 | 964 | 18s | UE5 MetaCloth A/B |
| 2136340144638824503 | 12-25 05:55 | 1218 | 39,629 | 702 | 22s | 油流 + 皱褶 |
| 2136169060845191585 | 12-24 18:36 | 415 | 41,627 | 245 | 15s | 皱褶 + rig heatmap |
| 2136337647895515155 | 12-25 05:46 | 12 | 3,052 | 13 | 22s | 油版二 |
| 2135091741300793639 | 12-21 19:15 | 23 | 4,882 | 14 | 40s | Tony Stark 3DGS |
| 2134895581780906021 | 12-21 06:15 | 66 | 6,948 | 46 | 33s | Ciri 高斯头 4 表演 |
| 2134704629997019265 | 12-20 17:36 | 751 | 31,467 | 523 | 30s | MetaHuman 裸脚接触区 |
| 2133782369677304220 | 12-18 04:32 | 694 | 26,045 | 479 | 30s | MetaHuman 三双高跟 |
| 2132812747528376501 | 12-15 12:19 | 43 | 4,443 | 33 | 50s | 开篇 Foot Study |
| 2132853323204370505 | 12-15 15:00 | 11 | 3,092 | 26 | — | 演示站链接 |
| 2132206822094434306 | 12-13 20:11 | 12 | 3,170 | 11 | 54s | WebGPU→UE5.8 NeDO 舞裙 |

## 6. 类似开源实现（2026-12-27 star 数）

### A. 实时脚/手 rig + 皮肤（对应 Foot Study）
- **azakhary/humanoit** — MIT，★8,101（2026-12-15 建），JavaScript/Three.js，浏览器里的 3D 角色编辑器（身体/脸雕塑、发丝、2D 服装版、动画）；手/脚的解剖身份来自 BodyParts3D；作者本人说脚部解剖借自此。差距：通用编辑器，无脚趾 900 帧循环、无皱褶/油/搭扣，实时精度低于 Foot Study。
- **creategamecharacters/metahuman-to-glb** — MIT，★55，Python：MetaHuman → GLB（UE/Blender/Three.js）管线。差距：只导静态资产；没有脚型 blend、鞋跟切换、脚趾骨解算。
- **miazhang2025/dna-three** — MIT，★0，TS：MetaHuman DCC 导出 → 网页资产 + three.js 驱动。
- **mrdoob/three.js** — MIT，★122,873：Foot Study 的底座（r187）；MeshPhysicalMaterial 自带 sheen/clearcoat 等可拼皮肤/丝袜。
- **bandinopla/three-simplecloth** — MIT，★70，TS/WebGPU：three.js 变形网格布。差距：布不是弹性织物，无 tights 的 0.2–2mm 壳层、罗纹刚度、脚趾接触；但底座最接近。
- **ccincotti3/webgpu_cloth_simulator** — 无 LICENSE，★71，TS/WebGPU XPBD。差距同上，且无授权。
- 丝袜专用 shader：未找到有 LICENSE 的合格开源（之前记的 ccincotti3/PantyhoseShader 现在 404；只有 0★ 无授权 Unity ShaderLab 散件）。
- 皮肤 SSS：开源多为 Unity/HLSL(URP matang/CP_SSSSS 等，175★/57★，授权乱)，three.js 侧没有可直接抄的「表皮+血管+wrap」完整实现 → dermis.js 这类东西得自写。

### B. 布料/软体神经求解（对应 UE5 MetaCloth）
- **zhojyu/nedo** — Apache-2.0，★2,675，Python：NeDO（Neural Deformable Optimizer，无监督学出来的迭代布料求解器，2026-12-15 论文）。差距：离线研究代码；UE 插件没有官方的。
- **scottstts/NeDO-Web-Sim** — Apache-2.0，★253，TS，three.js 内 drop-in NeDO（npm `nedo-web-sim`）。差距：作者 UE 那条线的灵感出处但它本身只做 Web；无 Chaos Cloth 互通、无软体回馈。
- **serdarozturk/three-drape** — Apache-2.0，★29，TS/WebGPU：Three.js 实时 NeDO 布。
- **Ni-zav/nedo-blender** — NOASSERTION，★340，Python：Blender 里的 NeDO 布/软体。
- **jethac/nedo-strix** — Apache-2.0，★18，Rust+wgpu Vulkan 版 NeDO。
- **LUKE-hyungjin/newton-blender** — Apache-2.0，★16：Blender 里 Newton/NeDO 布料。
- **kumi0708/nedo-deformable-physics-lab** — Apache-2.0，★1，TS：WebGPU NeDO 布+软体（非官方实验）。
- **ig-shadow-walker/openClothSim** — Apache-2.0，★46，C#：three.js + Unity + UE 实时角色服装。
- **openxrlab/xrtailor** — Apache-2.0，★90，CUDA：GPU XPBD 布料引擎。
- **InteractiveComputerGraphics/PositionBasedDynamics** — MIT，★2,317，C++：XPBD 经典库。
- **vitalight/Velvet** — MIT，★227，C++/CUDA：XPBD 布料引擎。
- **Habrador/Ten-Minute-Physics-Unity** — MIT，★365，C#：教学向 XPBD/软体。
- 差距总结：NeDO 本身开源但「UE5 插件 + Chaos Cloth 资产互通 + 布→软体力回馈」没有任何公开仓；而且这是作者独创论题，也没人复现 8.7% 这个数。

### C. 3DGS 头像 / 面部动捕（对应 Ciri 与 Tony Stark）
- **google/GNM** — Apache-2.0，★10,290，Python：Google 的生成式测颅人模型（GNM Head，17,821 顶点拓扑，250+ 控制，2026-12-17 开源）；作者用的就是它。
- **apple-aiml-research/ml-sharp** — NOASSERTION，★9,886，Python：SHARP，单图→3DGS，亚秒级；作者用 SHARP 补皮肤细节。
- **graphdeco-inria/gaussian-splatting** — NOASSERTION（非商用研究条款），★24,821，Python：3DGS 原版。
- **nerfstudio-project/gsplat** — Apache-2.0，★6,136，Python/CUDA：3DGS 光栅化库。
- **sparkjsdev/spark** — MIT，★4,204，TS：three.js 3DGS 渲染器。
- **playcanvas/supersplat** — MIT，★10,893，TS：3DGS 编辑器。
- **xg-chu/GAGAvatar** — MIT，★632，Python；**ShenhanQian/GaussianAvatars** — NOASSERTION，★1,092；**aigc3d/LAM** — Apache-2.0，★1,134；**YuelangX/Gaussian-Head-Avatar** — NOASSERTION，★875：拟合式高斯头像+表情驱动。
- **KlingAIResearch/LivePortrait** — NOASSERTION（自定义协议），★19,931，Python：单图人像动画，表情/眼神可驱动。
- **facemoji/mocap4face** — NOASSERTION，★614：实时面部动捕 SDK（blendshape）。
- **derQwertzus/GNM-Head-Add-on-for-Blender** — GPL-3.0，★34：GNM → Blender。
- 差距总结：开源路线是「每个头训练/拟合一个网络」，没有作者这种「GNM 网格多视角重拟合 + SHARP 细节 + 4 段表演驱动」现成一支就一把跑通的 pipeline；而且作者也没开源码（只有 disclose 这个方法名）。

## 7. 对 shoefit 的直接意义

- Foot Study 的公开演示几乎就是 shoefit 想要的效果：37 骨脚趾蒙皮、皱褶/血管/肌腱贴图通道、skin wrap shader、热力图调试、连裤袜、高跟鞋搭扣、实时 Web。
- 可 curl 资产：https://foot-study-ten.vercel.app/{rig.json,motion.json,skin.bin,surface.bin,extensors.bin,flexion.bin,folds.bin,vascular.bin,...}，以及 dermis.js / solve.mjs / mat.js 等源码（无明示 LICENSE，只可读，别直接搬）。
- 开源可直接用：humanoit(MIT)、three-simplecloth(MIT)、NeDO-Web-Sim(Apache-2.0)、PBD(MIT)；3DGS/头像是另一条线可不碰。
