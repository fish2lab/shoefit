# shoefit

[36 秒演示](docs/walk.mp4) · [六组合对照](docs/comparison.jpg) · [控制台](docs/controls.jpg) · [来源和许可](THIRD_PARTY.md)

![薄白袜、玛丽珍，一个周期八相位](docs/gait.jpg)

Node 20+、pnpm、WebGL2。运行 `pnpm start`。默认是薄白袜和玛丽珍，低机位跟拍近侧鞋。右上角可隐藏控制台，拖画面旋转，滚轮缩放。所有几何随仓库提供。

## 看脚与鞋的相对运动

暂停后把相位从 **0.18** 拖到 **0.43**。剖视机位只移除近侧后帮，保留鞋垫、对侧内衬、鞋底以及脚和袜子，碰撞仍按完整鞋腔解算。近景保留鞋帮，可以观察后口开合。玛丽珍用「搭扣」看带尾、扣框和压痕，乐福鞋用「鞋口」看脚背顶起鞋面。另可单独调松紧、开扣、脱鞋。

![依次为行走、落座、离垫、松弛、收紧](docs/comparison.jpg)

每行从左到右为行走、落座、离垫、松弛、收紧。每款鞋依次是薄白袜、厚白袜、裸足。原图在 [docs/shots](docs/shots)，每张 1920×1080。视频每组 6 秒，先走两周期，再慢放局部和剖视，采用固定时间步离线采集。

| 组合 | 离垫 mm | 搭扣沿带位移 mm | 鞋口中央形变参数 mm |
|---|---:|---:|---:|
| 玛丽珍 薄 | 10.81 | 5.14 | 1.64 |
| 玛丽珍 厚 | 9.87 | 6.44 | 3.54 |
| 玛丽珍 裸 | 10.47 | 4.20 | 1.65 |
| 乐福 薄 | 9.98 | — | 4.23 |
| 乐福 厚 | 9.64 | — | 5.90 |
| 乐福 裸 | 10.02 | — | 3.92 |

[截图读数](docs/metrics.json) 取剖视 0.43，六组在 0.18 均为 0 mm 离垫。离垫量取跟骨下方外层网格到鞋垫的最小高度差，扣位移相对预紧后的静止点，鞋口数值为接触驱动的形变场幅度。最大压入是投影前需要纠正的距离。张力是相对应变指标，没有牛顿标定。

## 运动与接触

- WBDS40walkT05 的 67 个左右脚周期经测力阈值分段、相位对齐、缺测点忽略和低通滤波。支撑期占 59.3%。按鞋型缩小俯仰，支撑期用鞋底接地点约束前后位置，摆动期接回动捕的足跟轨迹。默认每秒 0.83 个周期。
- 鞋内抬跟由预设曲线控制，先于鞋跟抬离地面。它是为了展示相对运动设定的幅度，动捕来自赤足试走，不能据此推断真实鞋码或受力。
- 在鞋楦空间用 3 mm 网格的有符号距离场投影皮肤和袜层。接触量驱动鞋舌和鞋口两侧的形变。前掌弯曲函数由各层共享。厚袜踝部 25×144 节点的弹簧网按 120 Hz 更新，限制在表面法线方向。薄袜按视角和纱线密度透光。袜子不支持任意堆叠和大范围滑移。
- 带子用 40×3 粒子、每帧 10 子步、每子步 4 次约束迭代。扣框连接到刚性簇，带尾的柔度允许脚背升高时拉动扣件。形变有历史依赖，拖相位与连续播放结果可略有不同。
- 六组各采样 100 相位，鞋口下方至少 2 mm 的外层顶点相对鞋腔加形变场最大越界 0.29 mm，皮革厚 1.8 mm。检查不覆盖鞋口边界、着色器折痕、三角形内部、双脚互碰或扣件。

## 画面对照

[旧版](docs/review/old.jpg) · [第一轮](docs/review/v1.jpg) · [第二轮](docs/review/v2.jpg) · [最终](docs/comparison.jpg)

参考 Sakura Rabbit 的画面调整主体占比、浅俯角、反光地面和漆皮高光。第一轮鞋底剖切漏空、地面太亮，第二轮保留鞋垫并压低地面高光，之后校正剖切投影、缩短腿影、补入带边缝线和袜踝弹簧。与 [three.js 布料](https://github.com/mrdoob/three.js/blob/r188/examples/screenshots/webgpu_compute_cloth.jpg) 和 [three-simplecloth](https://github.com/bandinopla/three-simplecloth/blob/f829b8d8f633d2d180aeb564c0c2aa1540deb190/cover.jpg) 的截图对照看，贴身袜的褶皱范围更小，依然缺少自由布料的翻卷和自碰撞。不同场景的截图不能证明逐项达到或超过上游。

## 性能

M5 Pro，ego lite。第一列为 [播放测试页](tools/foreground.html) 在 3840×1948 缓冲区下的动画回调率，预热 60 帧、采集 120 帧，[现场截图](docs/performance.jpg)。后两列是 1440×900 下连续提交 90 帧，每帧用 readPixels 同步 GPU，包含仿真和渲染。

| 组合 | 播放回调 fps | 同步吞吐 帧/秒 | 同步中位 / p95 ms |
|---|---:|---:|---:|
| 玛丽珍 薄 | 119.6 | 88.4 | 11.2 / 12.1 |
| 玛丽珍 厚 | 172.2 | 119.2 | 8.3 / 9.1 |
| 玛丽珍 裸 | 157.3 | 123.5 | 8.1 / 8.6 |
| 乐福 薄 | 128.4 | 106.5 | 9.3 / 10.2 |
| 乐福 厚 | 154.5 | 162.7 | 6.2 / 6.4 |
| 乐福 裸 | 146.8 | 164.6 | 6.1 / 6.4 |

自动化浏览器的调度波动很大。页面可见但窗口未获得焦点，另一次独立页面持续播放中，薄袜玛丽珍首秒约 120 fps，随后连续 11 秒仅 10 fps。回调率不等于显示器呈现率。未验证实体笔记本前台的持续帧率。

## 复现

```sh
pnpm exec vite --port 5188
# 另一个终端，先运行 ego-browser skill
ego-browser nodejs < tools/check_contact.js
ego-browser nodejs < tools/bench.js
ego-browser nodejs < tools/playback.js
ego-browser nodejs < tools/capture.js && sh tools/encode.sh
# 打开 http://localhost:5188/tools/foreground.html 可复测播放
```

录制脚本默认项目在 ~/Project/shoefit，可设 SHOEFIT_DIR 覆盖。编码用 macOS VideoToolbox。重新烘焙需 NumPy，重建几何还需 bpy 5.2、SciPy、scikit-image。源数据见 [THIRD_PARTY.md](THIRD_PARTY.md)。

```sh
python tools/bake_gait.py <WBDS两份文本所在目录> src/gait_data.js
node tools/check_gait.mjs
python tools/dump_body.py <工作目录> human_base_meshes_bundle.blend
python tools/bake.py <工作目录> public/assets
```
