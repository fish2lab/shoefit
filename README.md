# shoefit

[行走演示](docs/walk.mp4) · [与参考片并排](docs/compare.mp4) · [八相位对照](docs/comparison.jpg) · [特写对照](docs/closeup.jpg) · [来源和许可](THIRD_PARTY.md)

![左为参考片，右为本项目，同机位同相位](docs/comparison.jpg)

Node 20+、pnpm、WebGL2。`pnpm start` 启动。默认薄白丝配玛丽珍，左右箭头或面板切换六个组合。拖动旋转，滚轮缩放。

![每行依次为站立、蹬地、剖视、特写](docs/six.jpg)

原图在 [docs/shots](docs/shots)，读数在 [docs/metrics.json](docs/metrics.json)，控制面板见 [docs/controls.jpg](docs/controls.jpg)。

## 做法

- **步态**：100STYLE `Neutral_FW`，取直行规则周期的中位数。相位用一条单调曲线对齐到参考片里量出的鞋底俯仰，周期 1.40 s（84 帧，60 fps）。
- **脚跟离垫**：绕前掌的单自由度力矩平衡（`src/slip.js`）。鞋后部的重量、惯性和鞋底弯折回弹把间隙拉开；鞋口接触、带子和足跟承重把它合上；鞋帮库仑摩擦带来滞回，带子向后的分力把脚跟压在后帮上，也计入摩擦。着地时脚以有限速度落回鞋里。接触力矩由脚/袜网格对鞋腔距离场积分得到。旧的预设曲线保留，在面板「细调与读数」里切换，或用 `?fit=curve`。

  ![上：参考片、预设曲线、受力；中：后口特写与六组合离垫曲线；下：剖视，上排曲线、下排受力](docs/slip.jpg)

  材料常数是估计值，按参考片的幅度调过，没有实测标定；除鞋重和鞋底刚度按鞋型给，其余六组合共用。鞋的运动仍取自步态数据，离垫不会反过来影响它。
- **带子**：40×3 粒子 XPBD。脚背顶起时带子拉紧，把搭扣沿带子方向拖动 2.6–3.8 mm。带子是一整条，穿过扣环后成为带尾。
- **袜子**：贴身，不会自由堆叠。带子压痕浅而宽，褶皱只在踝前受压时出现。针织横纹按投影频率衰减，远看不出摩尔纹。
- **皮面**：漫反射底色带云状深浅，中间一层宽而弱的蜡光，最外层清漆。斜率、颜色、粗糙度由同一个高度场驱动。
- **鞋型**：约 34 码，圆头。

## 实测

M5 Pro，ego lite。每帧含仿真、渲染和一次 `readPixels` 同步，单位 ms，中位数 / p95。

| 组合 | 1440×900 | 2880×1800 | 离垫峰值 mm | 搭扣位移 mm | 最大穿出 mm |
|---|---:|---:|---:|---:|---:|
| 玛丽珍 薄 | 10.6 / 11.4 | 17.1 / 19.1 | 9.44 | −0.15…3.83 | 0 |
| 玛丽珍 厚 | 7.5 / 7.9 | 13.4 / 14.2 | 8.33 | −0.21…2.56 | 0.21 |
| 玛丽珍 裸 | 7.3 / 7.8 | 13.3 / 14.0 | 9.18 | −0.13…3.82 | 0 |
| 乐福 薄 | 9.4 / 10.2 | 15.9 / 18.0 | 10.11 | — | 0 |
| 乐福 厚 | 6.5 / 7.0 | 12.6 / 13.0 | 4.35 | — | 0.19 |
| 乐福 裸 | 6.4 / 6.8 | 12.2 / 12.5 | 10.69 | — | 0 |

穿出指袜面或皮肤越过鞋腔的距离，鞋面厚 1.8 mm。检查只看顶点，不含三角形内部、鞋口边缘和扣件。以上是离线逐帧耗时，没有测真实窗口里的持续播放帧率。

## 复现

```sh
pnpm dev --port 5188
# 另开终端，先运行 ego-browser skill
ego-browser nodejs < tools/check.js     # 接触与带子
ego-browser nodejs < tools/bench.js     # 耗时，单独跑
(echo "globalThis.ARGS={out:'/abs/tmp'}"; cat tools/capture.js) | ego-browser nodejs && tools/encode.sh /abs/tmp
(echo "globalThis.ARGS={out:'/abs/cmp'}"; cat tools/compare.js) | ego-browser nodejs && tools/compare.sh /abs/cmp docs/comparison.jpg
```

重新烘焙需要 bpy、NumPy、SciPy、scikit-image：

```sh
python tools/bake_gait.py Neutral_FW.glb src/gait_data.js
python tools/dump_body.py <工作目录> human_base_meshes_bundle.blend
ONLY=maryjane python tools/bake.py <工作目录> public/assets
```
