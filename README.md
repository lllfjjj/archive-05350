# 归档到一半，点了撤销

一张纸卡飞向归档盒，用户却在半路改变主意。卡片该从哪里回去？盒上的 07 何时才可以变成 08？

**Visual Coding · 参考设计复刻 · 动效复刻 · 中等**　单题 05350，设计版本 1.0

![潮汐档案桌面版实测](review/evidence/chrome/desktop-page.png)

## 先试一次

下载并完整解压本仓库，用 Chrome 或 Edge 双击打开 [web/index.html](web/index.html)。无需构建或联网。GitHub 文件预览只显示源码。

1. 点「演示半程撤销」。卡片从工作台左侧出发，在 320 ms 处折返，计数一直是 7。
2. 连点三次「归档」。卡片完全入盒后只加 1。点「撤销」，回到原位才恢复 7。切到 0.25× 可以看清盒口附近的淡出。
3. 点「渐隐过半」观察 560 ms 的姿态。这里可以拖动时间轴，或用方向键细调。
4. 打开 [review/checks.html](review/checks.html) 点「运行全部检查」，对照 [验收表](review/rubric.md) 核实结果。

## 如何拆分题目和答案

| 用途 | 交给谁 | 内容 |
| --- | --- | --- |
| 原始需求 | 解题者 | [brief.md](brief.md) 产品目标、交互补充、误差上限和交付边界 |
| 设计输入 | 解题者 | [inputs](inputs/README.md) 纸卡、两张底图、六幅独立设计稿和时间表 |
| 参考成品 | 复核者 | [web](web/README.md) 完整网页、运行方法和实现说明，运行时也需要 inputs |
| 验收标准 | 复核者 | [逐项判定](review/rubric.md) · [复测命令](review/testing.md) · [实测数据和截图](review/evidence/README.md) |

盲测时仅分发 `brief.md` 和 `inputs/`。保留全包供复核，避免把参考实现、测试答案和本页预览提前发给解题者。

## 三个值得核对的细节

- 320 ms 是飞行途中，卡片没有在这里减速停下。六张设计稿中只有四张定义分段端点。
- 从终点撤回到一半与从起点走到一半，卡片姿态相同，计数却不同。前者是 8，后者是 7。
- 直接定位看的是正向参考帧。要观察回程中的 8，请先归档到底，再撤销并暂停。

[桌面六帧对照](review/evidence/chrome/comparison/desktop.png) · [窄屏六帧对照](review/evidence/chrome/comparison/mobile.png) · [题源和制作过程](SOURCES.md) · [使用权利](RIGHTS.md) · [校验清单](SHA256SUMS)

本题为本次委托制作的 AI 辅助原创原型。文件名、容量和库存均为模拟数据。题源适用性和权利范围由接收方结合委托记录核验。
