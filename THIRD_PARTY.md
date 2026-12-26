# 第三方代码与素材

| 用途 | 来源 | 许可 |
|---|---|---|
| 渲染、Reflector、HDRLoader、OrbitControls、后处理 | [three.js](https://github.com/mrdoob/three.js) r188 | MIT |
| 环境光遮蔽 | [n8ao](https://github.com/N8python/n8ao) 2.1.2 | CC0-1.0 |
| 踝带求解循环（预测、柔度距离约束、速度回写）| [Ten Minute Physics #14 cloth](https://github.com/matthias-research/pages/blob/master/tenMinutePhysics/14-cloth.html)，© 2022 Matthias Müller | MIT（全文见下）|
| 脚与小腿基础网格 | [Blender Human Base Meshes](https://www.blender.org/download/demo-files/) v1.4.1，`GEO-body_female_realistic`，只取膝上以下 | CC0 |
| 环境贴图 | [Poly Haven studio_small_09](https://polyhaven.com/a/studio_small_09) 1k | CC0 |
| 开发服务器 | [Vite](https://vite.dev) | MIT |
| 离线烘焙 | bpy（GPL，仅作工具，不随产物分发）、NumPy、SciPy、scikit-image | BSD |

## 评估过但没用

- **three-simplecloth**（MIT，读了 0.0.6 源码）：显式弹簧力模型，碰撞体只有球，且依赖 WebGPURenderer 的 compute。球拼不出毫米级的鞋腔和 0.2–3mm 的袜层间隙。
- **three.js 自带 cloth 示例**：three-simplecloth 就是由它改来的，限制相同。
- **three.js SubsurfaceScatteringShader**：r188 已移除，改为给 MeshPhysicalMaterial 打一个逐通道 wrap 补丁。
- **PositionBasedDynamics / CptNemo0/ClothSimulation / XRTailor**：C++/CUDA，进不了浏览器；这里真正需要解布料的只有一条 40×3 的窄带，不值得为它编 WASM。这三个只按任务描述和仓库信息判断，没有实际跑过。

## Ten Minute Physics 许可

Copyright 2022 Matthias Müller - Ten Minute Physics

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
