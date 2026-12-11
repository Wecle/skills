<div align="center">

# banana3-25d-kit

**将单张静态图或一段文字描述，转化为可交互的 2.5D HTML 预览、3D 破框立体卡、希区柯克变焦动效、网页首屏大图、动态壁纸或无缝循环 GIF / MP4。**

[English](README.md) | **简体中文**

<br />

<img src="assets/showcase/demo_parallax.gif" alt="2.5D 视差循环预览" width="760" />

</div>

---

## 核心特性

| 能力 | 说明 |
| :--- | :--- |
| **智能 RGBA 分层与画质净化** | 自动裁切输入图四周纯色黑边/白边，将已有图片或文生主视觉拆解为像素对齐的透明景深图层，并自动清理边缘微弱杂边与缩放白边。 |
| **多形态 2.5D 交互预览** | 默认生成单个便携 HTML 文件，完整保留原画原生像素；支持一键切换 **标准视差**、**3D 破框立体卡** 与 **手机景深锁屏时钟** 三种视图，内置包含 **希区柯克变焦** 在内的 7 种舒缓运镜轨迹。 |
| **浏览器内调层与对齐验收** | 支持连续滑块调节 3D 拆层间距，实时微调每层景深、柔焦与叠放顺序，拖拽本地透明图即可即时换层；内置回叠 / 卷帘 / 差异对比质检，调好参数后可直接保存为新的单文件 HTML。 |
| **电影级网页首屏大图（Hero）** | 首屏默认隐藏厚重导航条（滚动后柔和浮现），提供多套题材字体预设、地平线防漂移锚定、前景门柱随滚动左右退开、立体夹层标题随滚动升起、背景独立色温过渡，以及调试栏一键复制 React / HTML 集成代码。 |
| **动态壁纸与网页内一键导出** | 适配 Wallpaper Engine、Lively Wallpaper 与 Plash，支持壁纸内实时调节参数；支持导出 60fps 舒缓循环 MP4 壁纸（横屏桌面 `1920x1080` / 竖屏手机 `1080x1920`）、无缝循环 GIF、WebP 轻量单文件网页与全套 ZIP 压缩包。 |

---

## 效果展示

### 原生 RGBA 透明分层与合成

![原生 RGBA 图层拆解对比](assets/showcase/showcase_layers.png)

### 多形态交互视图 & 电影级网页首屏

| 3D 破框立体卡 | 手机景深锁屏时钟 |
| :---: | :---: |
| ![3D 破框立体卡](assets/showcase/showcase_3d_card.png) | ![手机景深锁屏时钟](assets/showcase/showcase_lockscreen.png) |

| 3D 拆层透视 & 连续展开滑块 | 电影级网页首屏大图（Hero） |
| :---: | :---: |
| ![3D 拆层透视](assets/showcase/showcase_3d_stack.png) | ![网页首屏大图 Hero](assets/showcase/showcase_hero.png) |

### 希区柯克变焦 & 浏览器内实时调层

| 希区柯克变焦无缝循环 | 单层深度/柔焦微调与单文件保存 |
| :---: | :---: |
| ![希区柯克变焦循环](assets/showcase/demo_dolly_zoom.gif) | ![浏览器内图层微调](assets/showcase/showcase_layer_editor.png) |

---

## 快速开始

### 环境要求

- **Agent 环境**：[Google Antigravity](https://antigravity.google/)（内置 Nano Banana 3 能力）
- **Node.js 18+**：用于运行内置的图层净化校验与媒体导出脚本
- **FFmpeg** *（可选）*：用于命令行导出 60fps MP4 动态壁纸、调色板优化高清 GIF 与 WebP 轻量单文件网页

### 安装方式

**方式一：通过 `npx skills add` 安装（推荐）**

```bash
# 从 Wecle/skills 全局安装
npx skills add Wecle/skills --skill=banana3-25d-kit -g

# 安装到当前工作区
npx skills add Wecle/skills --skill=banana3-25d-kit

# 或直接从本仓库全局安装
npx skills add Wecle/banana3-25d-kit -g
```

**方式二：让 AI Agent 帮你安装**

```text
帮我把 https://github.com/Wecle/banana3-25d-kit 这个 skill 全局安装到 Antigravity 里。
```

**方式三：手动 `git clone` 安装**

```bash
# 全局安装（macOS / Linux）
git clone https://github.com/Wecle/banana3-25d-kit.git ~/.gemini/config/skills/banana3-25d-kit

# 全局安装（Windows PowerShell）
git clone https://github.com/Wecle/banana3-25d-kit.git "$env:USERPROFILE\.gemini\config\skills\banana3-25d-kit"

# 单工作区安装
git clone https://github.com/Wecle/banana3-25d-kit.git .agents/skills/banana3-25d-kit
```

---

## 使用示例

在 Antigravity 对话中拖入图片，或直接用文字描述场景即可：

| 输出形态 | 示例提示词 |
| :--- | :--- |
| **2.5D 预览 / 3D 立体卡** | `用 banana3-25d-kit 把这张图做成可交互的 2.5D HTML 预览和 3D 破框立体卡` |
| **希区柯克变焦动图（仅需 2 层）** | `用 banana3-25d-kit 给这张照片做希区柯克变焦效果，并导出无缝循环 GIF` |
| **手机景深锁屏壁纸** | `把这张竖图做成手机景深锁屏时钟预览，并导出 60fps 竖屏动态壁纸 MP4` |
| **建筑/品牌网页首屏大图** | `用 banana3-25d-kit 做一个极简建筑官网 2.5D 首屏大图，开启地平线防漂移、两侧门柱随滚动退开、大标题从屋顶后升起` |
| **动态壁纸与全套打包** | `把这张图做成 Wallpaper Engine 动态壁纸，同时导出舒缓 60fps 壁纸 MP4、无缝循环 GIF 和全套压缩包` |

> [!NOTE]
> 生成的 HTML 默认将全部图层内联在单个便携文件中，双击打开即可切换标准视差、3D 破框立体卡与手机景深锁屏视图，实时微调图层深度与运镜参数、拖拽替换图层，并直接在浏览器内导出视频、GIF、更新后的单文件 HTML、Wallpaper Engine 壁纸包或全套 ZIP 压缩包。

---

## 仓库结构

```text
banana3-25d-kit/
├── SKILL.md                           # Skill 主流程说明与触发元数据
├── assets/
│   ├── preview-template.html          # 多形态 2.5D 交互预览、实时调层与网页内导出模板
│   ├── hero-template.html             # 电影级网页首屏大图与 React/HTML 代码导出模板
│   ├── wallpaper-project.json         # Wallpaper Engine 壁纸清单模板
│   └── showcase/                      # README 演示动图与效果截图
├── references/
│   ├── prompting-and-layering.md      # 主视觉构图、KEEP+INPAINT 与透明分层指南
│   └── web-parallax-engine.md         # 视图模式、首屏物理控层、壁纸与导出参考
└── scripts/
    ├── check_layers.mjs               # 自动裁黑边、RGBA 杂边净化、散件/门柱拆分与对比度校验脚本
    └── export_media.mjs               # 单文件 HTML（WebP/PNG）、MP4、GIF、壁纸与 ZIP 导出脚本
```
