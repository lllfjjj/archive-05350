# 离线实测记录

Windows 10.0.26300 x64 · Node.js v22.22.2 · Playwright 1.62.1 · pngjs 7.0.0 · 中文环境 · DPR 1

在隔离的桌面浏览器中以断网模式打开本地文件。窄屏为 390 × 844 浏览器视口，未用手机真机。每行各有六个参考帧、五条交互轨迹、63 个中断点，共 635 次测量。另独立核对四次端点显示、控件实点和本地验收页。

| 浏览器与视口 | 设计帧 / 交互 / 中断通过数 | 最大边界误差（设计像素） | 换向最大跳变（设计像素） | 六帧 RGB 平均绝对差（0 至 255） | 图像与读数 |
| --- | --- | ---: | ---: | ---: | --- |
| Chrome 159.0.8154.113 桌面 1280 × 900 | 6 / 5 / 63 | 0.010373 | 0 | 0.347888 | [对照](chrome/comparison/desktop.png) · [测量](chrome/desktop-results.json) · [中断](chrome/desktop-interruptions.csv) |
| Chrome 窄屏 | 6 / 5 / 63 | 0.024299 | 0 | 0.325075 | [对照](chrome/comparison/mobile.png) · [测量](chrome/mobile-results.json) · [中断](chrome/mobile-interruptions.csv) |
| Edge 159.0.4402.78 桌面 1280 × 900 | 6 / 5 / 63 | 0.010373 | 0 | 0.351917 | [对照](edge/comparison/desktop.png) · [测量](edge/desktop-results.json) · [中断](edge/desktop-interruptions.csv) |
| Edge 窄屏 | 6 / 5 / 63 | 0.024299 | 0 | 0.325075 | [对照](edge/comparison/mobile.png) · [测量](edge/mobile-results.json) · [中断](edge/mobile-interruptions.csv) |

四组实测的不透明度最大误差、换向不透明度跳变、外部请求和页面错误均为 0。正向 639.75 ms 仍显示 639 和 7，再推进 0.25 ms 显示 640 和 8。回程余 0.25 ms 时仍显示 1 和 8，到 0 ms 更新为 0 和 7。可在测量记录的 `endpointDisplay` 中核对。

对照图中的左列是渲染后的独立参考稿，右列是实测画板。图像保留了文字边缘、折角和细线上的栅格化差异，RGB 差只辅助定位。两列都与各自的原始位图逐像素核对。几何误差按设计坐标判定。视觉、来源与授权请按 [验收表](../rubric.md) 另行核实。

## 本次执行命令

已在包外配置测试依赖。在仓库根部执行以下四条命令，各输出目录使用空目录或新目录。保存时将结果按浏览器归类，图像对照目录改名为 `comparison`。

```text
node review/run.cjs --browser chrome --out ../final-proof-chrome
node review/compare.cjs --browser chrome --in ../final-proof-chrome --out ../final-compare-chrome
node review/run.cjs --browser msedge --out ../final-proof-edge
node review/compare.cjs --browser msedge --in ../final-proof-edge --out ../final-compare-edge
```

Chrome [回归输出](chrome/run.txt) · [对照输出](chrome/compare.txt) · [桌面全页](chrome/desktop-page.png) · [窄屏全页](chrome/mobile-page.png)  
Edge [回归输出](edge/run.txt) · [对照输出](edge/compare.txt) · [桌面全页](edge/desktop-page.png) · [窄屏全页](edge/mobile-page.png)

详见 [复测方法和失败定位](../testing.md)。
