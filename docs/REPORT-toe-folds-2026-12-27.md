# 趾区折叠复测，2026-12-27

对象是 `b5e692e`（趾缝细节按织物厚度过滤），对照 `c809eab`。读数是非相邻三角形相交对数，84 帧全采样，随机姿态用固定种子 7。

| 厚袜，步态和坐姿 × 三种鞋 × 七种趾姿，共 42 组 | 改前 | 改后 |
|---|---:|---:|
| 相交对数合计 | 10202 | 4 |
| 单帧最多 | 60 | 1 |

剩下的 4 对都在无鞋 `wave`，步态和坐姿各 2 对，最坏帧都是第 66 帧。

## 还没修：裸足和薄袜

`b5e692e` 没有改变这两类的读数（21 帧对照，84 组合计都是 61 对）。84 帧全采样，84 组里 7 组有相交，合计 239 对，单帧最多 42；其中裸足 238 对，薄袜 1 对。

| 裸足，`any` 和 `split`，84 帧，12 组 | `b4da06e` 之前 | `b4da06e` |
|---|---:|---:|
| 相交对数合计 | 92 | 238 |
| 有相交的组数 | 3 | 6 |

收窄趾缝的 `b4da06e` 把它加重了，但之前已有 92 对，更早的来源没有定位。`15be63e` 和 `d620f54` 只按 21 帧测过 `any`、`wave`，都是 0，不能证明 84 帧也是 0。

## 基线

`tools/readings.mjs` 重放的四组贴合读数与 `docs/fit.json` 相差不超过：长度 0.06 mm，峰压 0.7 kPa，面积 0.14 cm²。`docs/metrics.json` 的旧快照没有逐项比较。

## 复现

```sh
node tools/measure.mjs --frames 84 --only thick --toes rest,curl,lift,open,split,wave,any
node tools/measure.mjs --frames 84 --only 'thin|bare' --toes rest,curl,lift,open,split,wave,any
node tools/readings.mjs
```
