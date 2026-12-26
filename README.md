# shoefit

[行走演示](docs/walk.mp4) · [贴合分析](docs/fit.mp4) · [湿地面](docs/wet.mp4) · [与参考片并排](docs/compare.mp4) · [八相位对照](docs/comparison.jpg) · [特写对照](docs/closeup.jpg) · [来源和许可](THIRD_PARTY.md)

![左为参考片，右为本项目，同机位同相位](docs/comparison.jpg)

Node 20+、pnpm、WebGL2。`pnpm start` 启动。默认薄白丝配玛丽珍，左右箭头或面板切换六个组合。拖动旋转，滚轮缩放。顶部标签切换场景，也可用 `?scene=walk|fit|wet` 直达。

![每行依次为站立、蹬地、剖视、特写](docs/six.jpg)

原图在 [docs/shots](docs/shots)，读数在 [docs/metrics.json](docs/metrics.json)，控制面板见 [docs/controls.jpg](docs/controls.jpg)。

## 场景

- **行走**：原演示。
- **贴合分析**：玛丽珍、乐福各配薄白丝、厚白袜，四只并排。鞋透明，袜面按到鞋腔的间隙或被鞋腔推回的深度着色；左侧给出足底图、鞋头余量、足弓离垫、前掌侧压入和一个周期的跟离垫曲线。

  ![间隙](docs/shots/fit-gap.jpg)

  | 组合 | 鞋头余量 mm | 足弓离垫 mm | 前掌侧压入 mm | 跟离垫峰值 mm |
  |---|---:|---:|---:|---:|
  | 玛丽珍 薄 | 7.2 | 4.4 | 1.8 | 8.9 |
  | 玛丽珍 厚 | 5.4 | 4.0 | 2.2 | 7.5 |
  | 乐福 薄 | 9.0 | 5.3 | 0.2 | 10.1 |
  | 乐福 厚 | 7.2 | 4.8 | 1.8 | 4.3 |

  前三项取站立中期。鞋腔网格 3 mm，小于 1 mm 的差别不要当真。压入是深度，没有标定成压强。读数在 [docs/fit.json](docs/fit.json)。
- **湿地面**：两只鞋走过积水。水面是 768×512 的 GPU 高度场，鞋底轮廓从地板下方正交渲染得到，压入时把水推开。溅水量由鞋底触水瞬间的下压速度决定，因此集中在跟着地那一下（实测约 0.5 m/s，前掌约 0.06 m/s）。湿鞋底在干处留下花纹印，逐渐变干；皮面挂水珠。水不会反过来影响步态，袜子不会变湿。

  ![跟着地](docs/shots/wet-strike.jpg)

## 组件

| 目录 | 内容 |
|---|---|
| `src/core` | `Stage` 渲染器、后处理和布景；`rig` 跟踪机位；`lens` 景深；`assets` 资源 |
| `src/foot` | `Leg` 一条腿的脚、袜、鞋整体；`layer` 蒙皮与鞋腔接触；`gait` 步态；`slip` 离垫；`fit` 贴合测量 |
| `src/sock` `src/shoe` | `SOCKS`、`SHOES` 参数表；鞋楦、带子、扣件 |
| `src/materials` | 皮肤、针织、皮革（可选湿态）、热图；`patch` 统一的着色器插入点 |
| `src/env` | 灯光；地板，地面着色可替换（抛光、湿） |
| `src/fx` | `Water` 水面、水膜和脚印；`Splash` 飞溅 |
| `src/scenes` | 场景与登记表；`stride` 是双腿跑步带，行走和湿地面共用 |

加场景：在 `src/scenes` 写一个文件，登记到 `src/scenes/index.js`。接口写在登记表的注释里，标签、机位按钮和 `check.js` 的场景检查从登记表读取。

## 做法

- **步态**：100STYLE `Neutral_FW`，取直行规则周期的中位数。相位用一条单调曲线对齐到参考片里量出的鞋底俯仰，周期 1.40 s（84 帧，60 fps）。
- **脚跟离垫**：绕前掌的单自由度力矩平衡（`src/foot/slip.js`）。鞋后部的重量、惯性和鞋底弯折回弹把间隙拉开；鞋口接触、带子和足跟承重把它合上；鞋帮库仑摩擦带来滞回，带子向后的分力把脚跟压在后帮上，也计入摩擦。着地时脚以有限速度落回鞋里。接触力矩由脚/袜网格对鞋腔距离场积分得到。旧的预设曲线保留，在面板「细调与读数」里切换，或用 `?fit=curve`。

  ![上：参考片、预设曲线、受力；中：后口特写与六组合离垫曲线；下：剖视，上排曲线、下排受力](docs/slip.jpg)

  材料常数是估计值，按参考片的幅度调过，没有实测标定；除鞋重和鞋底刚度按鞋型给，其余六组合共用。鞋的运动仍取自步态数据，离垫不会反过来影响它。
- **带子**：40×3 粒子 XPBD。脚背顶起时带子拉紧，把搭扣沿带子方向拖动 2.6–3.8 mm。带子是一整条，穿过扣环后成为带尾。
- **袜子**：贴身，不会自由堆叠。带子压痕浅而宽，褶皱只在踝前受压时出现。针织横纹按投影频率衰减，远看不出摩尔纹。
- **皮面**：漫反射底色带云状深浅，中间一层宽而弱的蜡光，最外层清漆。斜率、颜色、粗糙度由同一个高度场驱动。
- **鞋型**：约 34 码，圆头。

## 实测

M5 Pro，ego lite。每帧含仿真、渲染和一次 `readPixels` 同步，单位 ms，中位数 / p95。

| 场景 | 组合 | 1440×900 | 2880×1800 |
|---|---|---:|---:|
| 行走 | 玛丽珍 薄 | 10.9 / 21.9 | 17.5 / 26.2 |
| 行走 | 玛丽珍 厚 | 7.7 / 19.0 | 13.3 / 24.2 |
| 行走 | 玛丽珍 裸 | 7.4 / 18.6 | 13.3 / 24.8 |
| 行走 | 乐福 薄 | 9.7 / 19.9 | 16.2 / 26.8 |
| 行走 | 乐福 厚 | 6.7 / 17.7 | 12.4 / 24.4 |
| 行走 | 乐福 裸 | 6.4 / 17.6 | 12.3 / 24.8 |
| 湿地面 | 玛丽珍 薄 | 14.1 / 24.9 | 21.3 / 32.2 |
| 湿地面 | 玛丽珍 厚 | 10.0 / 22.4 | 16.4 / 26.1 |
| 湿地面 | 玛丽珍 裸 | 10.1 / 21.1 | 16.6 / 27.3 |
| 湿地面 | 乐福 薄 | 11.6 / 20.4 | 19.0 / 27.6 |
| 湿地面 | 乐福 厚 | 8.1 / 19.6 | 14.5 / 25.5 |
| 湿地面 | 乐福 裸 | 8.2 / 19.1 | 14.7 / 26.9 |
| 贴合分析 | 四只并排 | 12.5 / 25.7 | 16.5 / 29.1 |

以上是离线逐帧耗时，没有测真实窗口里的持续播放帧率。

| 行走，受力模式 | 离垫峰值 mm | 搭扣位移 mm | 最大穿出 mm |
|---|---:|---:|---:|
| 玛丽珍 薄 | 9.44 | −0.15…3.83 | 0 |
| 玛丽珍 厚 | 8.33 | −0.21…2.56 | 0.21 |
| 玛丽珍 裸 | 9.18 | −0.13…3.82 | 0 |
| 乐福 薄 | 10.11 | — | 0 |
| 乐福 厚 | 4.35 | — | 0.19 |
| 乐福 裸 | 10.69 | — | 0 |

穿出指袜面或皮肤越过鞋腔的距离，鞋面厚 1.8 mm。检查只看顶点，不含三角形内部、鞋口边缘和扣件。

## 复现

```sh
pnpm dev --port 5188
# 另开终端，先运行 ego-browser skill
ego-browser nodejs < tools/check.js     # 接触、带子、场景切换与资源释放
ego-browser nodejs < tools/bench.js     # 耗时，单独跑
(echo "globalThis.ARGS={out:'/abs/tmp'}"; cat tools/capture.js) | ego-browser nodejs && tools/encode.sh /abs/tmp
(echo "globalThis.ARGS={out:'/abs/cmp'}"; cat tools/compare.js) | ego-browser nodejs && tools/compare.sh /abs/cmp docs/comparison.jpg
(echo "globalThis.ARGS={out:'/abs/new',root:'$PWD'}"; cat tools/lib.js tools/record.js) | ego-browser nodejs && tools/encode.sh /abs/new   # 贴合分析、湿地面
```

重新烘焙需要 bpy、NumPy、SciPy、scikit-image：

```sh
python tools/bake_gait.py Neutral_FW.glb src/foot/gait_data.js
python tools/dump_body.py <工作目录> human_base_meshes_bundle.blend
ONLY=maryjane python tools/bake.py <工作目录> public/assets
```
