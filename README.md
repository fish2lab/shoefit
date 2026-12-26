# shoefit

**[演示片](docs/promo.mp4)**（54 秒，有声）

## 34 码足型

[足部与脚趾](docs/foot34/anatomy.jpg) · [鞋型和鞋底](docs/foot34/shoes.jpg) · [材质近景](docs/foot34/materials.jpg) · [两轮对照](docs/foot34/iterations.jpg) · [六组合与三场景](docs/foot34/scenes.jpg)

![同机位，左为 8277a97，右为新足型](docs/foot34/shoes.jpg)

前三张左列为 `8277a97`，右列为当前版本。两轮对照从上到下是原版、第一版和最终版。均由 `tools/foot34.js` 固定相位和机位截取，关闭景深。下方旧视频、原片对照和 `docs/shots` 保留作历史参考。

| 静止网格，mm | 足长 | 前掌宽 | 跟宽 | 脚背高 |
|---|---:|---:|---:|---:|
| 原版 | 221.0 | 86.9 | 55.0 | 59.3 |
| 34 码 | 220.0 | 90.1 | 56.8 | 53.8 |

参考 [Jurca 等，2019，图 1、图 3D–F](https://www.nature.com/articles/s41598-019-55432-z)。220 mm 组各地区女足均值从图上约读，前掌宽约 87–89 mm、跟宽约 56–57 mm、脚背高约 52–54 mm。这里选稍宽前掌，五趾从拇趾到小趾的前端距跟约 220、216、209、200、190 mm。趾序是单一造型选择。烘焙时沿模型纵轴取跟后 15%、55% 附近截面，在 50%–80% 区间估计掌宽。模型轴、截面采样和承重状态与扫描研究有差别，表中数值只用于检查模型。

- `tools/anatomy.py` 分区塑形，分开控制内侧纵弓、外侧支撑缘、两踝和跟腱。用网格上的最短路径区分互相贴近的第四、五趾。袜壳和鞋楦从同一个高精度足型生成，圆头向拇趾侧偏，乐福鞋的鞋头更方，围裙针脚有独立几何。
- 脱鞋时，皮肤和袜壳都按步态载荷改变足弓和足垫形状，按弯折后的世界高度压平接触区。一个周期的第 22 和第 65 帧（从 0 数）相比较，裸足趾区宽 82.0 和 79.4 mm，内侧弓下缘高 8.5 和 13.0 mm。宽度取跟后 183 mm 以远，高度取跟后 90–100 mm、内侧超过 12 mm 的最低点，均在足局部坐标下测量。这些是动画变形量，未做人体压力标定。
- 皮肤沿用分色通道的包裹光照近似次表面散射，红润、毛孔、趾褶、甲床和粗糙度跟随静止坐标。趾甲通过材质表现。薄丝脚尖与后跟加密，厚袜有罗纹。皮革分区控制抛光程度，橡胶底的凹凸着色和湿地脚印共享花纹函数。

[行走演示](docs/walk.mp4) · [贴合分析](docs/fit.mp4) · [湿地面](docs/wet.mp4) · [与参考片并排](docs/compare.mp4) · [八相位对照](docs/comparison.jpg) · [特写对照](docs/closeup.jpg) · [来源和许可](THIRD_PARTY.md)

![左为参考片，右为本项目，同机位同相位](docs/comparison.jpg)

Node 20+、pnpm、WebGL2。`pnpm start` 启动。默认薄白丝配玛丽珍，左右箭头或面板切换六个组合。拖动旋转，滚轮缩放。顶部标签切换场景，也可用 `?scene=walk|fit|wet` 直达。

![六种搭配及贴合分析、湿地场景](docs/foot34/scenes.jpg)

历史截图在 [docs/shots](docs/shots)，读数在 [docs/metrics.json](docs/metrics.json)，控制面板见 [docs/controls.jpg](docs/controls.jpg)。

## 场景

- **行走**：原演示。
- **贴合分析**：玛丽珍、乐福各配薄白丝、厚白袜，四只并排。鞋透明，袜面按到鞋腔的间隙或被鞋腔推回的深度着色；左侧给出足底图、鞋头余量、足弓离垫、前掌侧压入和一个周期的跟离垫曲线。

  ![间隙](docs/shots/fit-gap.jpg)

  | 组合 | 鞋头余量 mm | 足弓离垫 mm | 前掌侧压入 mm | 跟离垫峰值 mm |
  |---|---:|---:|---:|---:|
  | 玛丽珍 薄 | 10.4 | 4.2 | 2.8 | 9.1 |
  | 玛丽珍 厚 | 9.0 | 4.0 | 2.6 | 7.7 |
  | 乐福 薄 | 14.0 | 4.7 | 1.8 | 11.5 |
  | 乐福 厚 | 12.6 | 4.4 | 1.6 | 5.0 |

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

## 演示片

`src/film` 只编排已有的脚、袜、鞋和场景，不另做模型。`shots.js` 是分镜表：一拍等于一步（0.70 秒，21 帧），每个切点都落在脚步上。镜头是带焦距、光圈和焦点的真实取景；每帧由 24 次完整渲染累加，每次取快门内的不同时刻和镜头上的不同点，运动模糊和景深都来自累加，不是后期模糊。

`film.html?play` 可低采样预览（无声）。重新出片，先在 5192 端口起 Vite：

```sh
node tools/cues.mjs > cues.json                       # 从分镜表算出每一声脚步的时刻
uv run --with numpy --with scipy --with soundfile python tools/score.py cues.json score.wav ~/Downloads/salamander
(echo "globalThis.ARGS={out:'/abs/frames',port:5192,w:1920,h:1080,dpr:2,n:24,pages:3}"; cat tools/film.js) | ego-browser nodejs      # 4K，断点续渲；中途停下用 touch /abs/frames/STOP
ffmpeg -framerate 30 -i /abs/frames/%05d.jpg -i score.wav -shortest -c:v hevc_videotoolbox -b:v 60M -tag:v hvc1 -pix_fmt yuv420p -c:a aac -b:a 256k -movflags +faststart film.mp4
```

配乐是穆索尔斯基《图画展览会》的「漫步」，一音一步，用 Salamander 钢琴采样演奏；脚步、水声和零件声由同一份分镜表合成。

## 做法

- **步态**：100STYLE `Neutral_FW`，取直行规则周期的中位数。相位用一条单调曲线对齐到参考片里量出的鞋底俯仰，周期 1.40 s（84 帧，60 fps）。
- **脚跟离垫**：绕前掌的单自由度力矩平衡（`src/foot/slip.js`）。鞋后部的重量、惯性和鞋底弯折回弹把间隙拉开；鞋口接触、带子和足跟承重把它合上；鞋帮库仑摩擦带来滞回，带子向后的分力把脚跟压在后帮上，也计入摩擦。着地时脚以有限速度落回鞋里。接触力矩由脚/袜网格对鞋腔距离场积分得到。旧的预设曲线保留，在面板「细调与读数」里切换，或用 `?fit=curve`。

  ![上：参考片、预设曲线、受力；中：后口特写与六组合离垫曲线；下：剖视，上排曲线、下排受力](docs/slip.jpg)

  材料常数是估计值，按参考片的幅度调过，没有实测标定；除鞋重和鞋底刚度按鞋型给，其余六组合共用。鞋的运动仍取自步态数据，离垫不会反过来影响它。
- **带子**：40×3 粒子 XPBD。脚背顶起时带子拉紧，拖动搭扣，受力模式下最大正向位移为 3.21–4.03 mm。带子是一整条，穿过扣环后成为带尾。
- **袜子**：贴身，不会自由堆叠。带子压痕浅而宽，褶皱只在踝前受压时出现。针织横纹按投影频率衰减，远看不出摩尔纹。
- **皮面**：漫反射底色带云状深浅，中间一层宽而弱的蜡光，最外层清漆。斜率、颜色、粗糙度由同一个高度场驱动。
- **鞋型**：约 34 码，圆头。

## 实测

M5 Pro，ego lite，WebGL2 / ANGLE Metal，Vite 生产构建。每帧含仿真、绘制和一次 `readPixels` 等待 GPU。预热 10 帧，取 80 帧总时间计算吞吐量。下表为 fps，包含长帧。窗口合成和显示器刷新不在计时内。

| 场景 | 组合 | 1440×900 | 2880×1800 |
|---|---|---:|---:|
| 行走 | 玛丽珍 薄 | 91.6 | 31.6 |
| 行走 | 玛丽珍 厚 | 128.2 | 74.1 |
| 行走 | 玛丽珍 裸 | 71.7 | 56.3 |
| 行走 | 乐福 薄 | 103.2 | 61.4 |
| 行走 | 乐福 厚 | 144.9 | 34.1 |
| 行走 | 乐福 裸 | 89.6 | 34.3 |
| 湿地面 | 玛丽珍 薄 | 23.6 | 47.9 |
| 湿地面 | 玛丽珍 厚 | 99.3 | 28.3 |
| 湿地面 | 玛丽珍 裸 | 73.2 | 60.3 |
| 湿地面 | 乐福 薄 | 87.0 | 42.8 |
| 湿地面 | 乐福 厚 | 123.7 | 68.7 |
| 湿地面 | 乐福 裸 | 122.5 | 37.4 |
| 贴合分析 | 四只并排 | 78.6 | 51.2 |

首轮 26 项中有两项低于 30 fps，均为湿地玛丽珍。1440×900 薄丝和 2880×1800 厚袜分别追加五个步态周期（420 帧），平均为 50.9、43.7 fps，p95 帧时为 52.6、54.1 ms。把首轮 80 帧也计入总耗时，两项分别约为 43.0、40.2 fps。最慢单周期为 26.9、29.9 fps。测试时主屏锁定且休眠，未验证前台持续播放帧率。

| 行走，受力模式 | 离垫峰值 mm | 搭扣位移 mm | 最大穿出 mm | 单帧最大回落 mm |
|---|---:|---:|---:|---:|
| 玛丽珍 薄 | 9.09 | 0.49…4.03 | 0 | 1.73 |
| 玛丽珍 厚 | 7.65 | −0.50…3.21 | 0.24 | 1.63 |
| 玛丽珍 裸 | 8.84 | −0.32…3.92 | 0 | 1.66 |
| 乐福 薄 | 11.47 | — | 0 | 1.92 |
| 乐福 厚 | 4.99 | — | 0.18 | 1.38 |
| 乐福 裸 | 11.45 | — | 0 | 1.82 |

穿出指袜面或皮肤越过鞋腔的距离，鞋面厚 1.8 mm。检查只看顶点，不含三角形内部、鞋口边缘和扣件。

## 复现

```sh
pnpm build && pnpm exec vite preview --port 5188  # 生产构建的检查与性能测试
# 另开终端，先运行 ego-browser skill
ego-browser nodejs < tools/check.js     # 接触、带子、场景切换与资源释放
ego-browser nodejs < tools/bench.js     # 耗时，单独跑
# 以下截图工具依赖源文件，录制前改用 pnpm dev --port 5188
(echo "globalThis.ARGS={out:'$PWD/node_modules/.foot34/shots'};"; cat tools/lib.js tools/foot34.js) | ego-browser nodejs
(echo "globalThis.ARGS={out:'/abs/tmp'}"; cat tools/capture.js) | ego-browser nodejs && tools/encode.sh /abs/tmp
(echo "globalThis.ARGS={out:'/abs/cmp'}"; cat tools/compare.js) | ego-browser nodejs && tools/compare.sh /abs/cmp docs/comparison.jpg
(echo "globalThis.ARGS={out:'/abs/new',root:'$PWD'}"; cat tools/lib.js tools/record.js) | ego-browser nodejs && tools/encode.sh /abs/new   # 贴合分析、湿地面
```

重新烘焙需要 bpy、NumPy、SciPy、scikit-image：

```sh
python tools/bake_gait.py Neutral_FW.glb src/foot/gait_data.js
python tools/dump_body.py <工作目录> human_base_meshes_bundle.blend
python tools/bake.py <工作目录> public/assets
```
