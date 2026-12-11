<div align="center">

# banana3-25d-kit

**Turn a single flat image or text prompt into a 2.5D HTML preview, 3D pop-out card, Dolly Zoom reel, webpage Hero banner, live wallpaper, or seamless-loop GIF/MP4.**

**English** | [简体中文](README.zh-CN.md)

<br />

<img src="assets/showcase/demo_parallax.gif" alt="2.5D Parallax Loop Preview" width="760" />

</div>

---

## Features

| Capability | Description |
| :--- | :--- |
| **Smart RGBA Layering & Cleanup** | Splits an existing image (with automatic solid-border trimming) or a text-generated key visual into pixel-aligned transparent depth layers, cleaning faint edge haze and scaling halos automatically. |
| **Multi-Mode 2.5D Preview** | Self-contained portable HTML preserving native artwork pixels, with switchable **Standard Parallax**, **3D Pop-Out Card**, and **Spatial Depth Lockscreen Clock** views, plus **7 camera trajectories** including **Dolly Zoom**. |
| **Live Layer Tuning & Alignment QA** | Fine-tune each layer's depth, blur, visibility, and stacking order directly in the browser, drag-and-drop PNGs to swap any layer, scrub the continuous **3D Exploded Spread** slider, inspect pixel alignment via Split/Difference comparison, and save your tuned configuration as a new single-file HTML. |
| **Cinema-Grade Webpage Hero** | Full-screen responsive landing Hero with scroll-revealed header, subject-matched typography presets, horizon lock for grounded architecture, parting foreground frames, rising depth-sandwiched headlines, background-only atmosphere scroll grading, and one-click React/HTML code copy. |
| **Live Wallpapers & One-Click Export** | Ready for Wallpaper Engine, Lively Wallpaper, and Plash with live sliders, plus calm 60fps looping MP4 wallpapers (`1920x1080` desktop / `1080x1920` mobile), seamless GIFs, lightweight WebP-inlined HTML, and an all-in-one ZIP bundle right from the browser. |

---

## Showcase

### Native RGBA Layer Decomposition

![Native RGBA Layer Breakdown](assets/showcase/showcase_layers.png)

### Interactive View Modes & Webpage Hero

| 3D Pop-Out Card | Spatial Depth Lockscreen Clock |
| :---: | :---: |
| ![3D Pop-Out Card](assets/showcase/showcase_3d_card.png) | ![Spatial Depth Lockscreen Clock](assets/showcase/showcase_lockscreen.png) |

| Continuous 3D Exploded Layer Stack | Cinema-Grade Webpage Hero |
| :---: | :---: |
| ![3D Exploded Layer Stack](assets/showcase/showcase_3d_stack.png) | ![2.5D Webpage Hero Banner](assets/showcase/showcase_hero.png) |

### Dolly Zoom & Live Layer Tuning

| Dolly Zoom Seamless Loop | Live Per-Layer Tuning & Save HTML |
| :---: | :---: |
| ![Dolly Zoom Loop](assets/showcase/demo_dolly_zoom.gif) | ![Live Layer Editor](assets/showcase/showcase_layer_editor.png) |

---

## Quick Start

### Requirements

- **Agent**: [Google Antigravity](https://antigravity.google/) with built-in Nano Banana 3
- **Node.js 18+**: Powers the included layer cleanup, verification, and media export helpers
- **FFmpeg** *(optional)*: Enables CLI 60fps MP4 wallpapers, palette-optimized HD GIFs, and lightweight WebP single-file HTML compression

### Installation

**Option 1 — Install via `npx skills add` (Recommended)**

```bash
# Install globally from Wecle/skills
npx skills add Wecle/skills --skill=banana3-25d-kit -g

# Install into the current project workspace
npx skills add Wecle/skills --skill=banana3-25d-kit

# Or install directly from this repository
npx skills add Wecle/banana3-25d-kit -g
```

**Option 2 — Ask Your AI Agent**

```text
Please install the banana3-25d-kit skill globally from https://github.com/Wecle/banana3-25d-kit into my Antigravity skills directory.
```

**Option 3 — Manual `git clone`**

```bash
# Global install (macOS / Linux)
git clone https://github.com/Wecle/banana3-25d-kit.git ~/.gemini/config/skills/banana3-25d-kit

# Global install (Windows PowerShell)
git clone https://github.com/Wecle/banana3-25d-kit.git "$env:USERPROFILE\.gemini\config\skills\banana3-25d-kit"

# Single workspace install
git clone https://github.com/Wecle/banana3-25d-kit.git .agents/skills/banana3-25d-kit
```

---

## Usage

Drop an image into Antigravity—or start directly with a text description:

| Output | Example Prompt |
| :--- | :--- |
| **2.5D Preview / 3D Card** | `Use banana3-25d-kit to turn this image into an interactive 2.5D HTML preview and 3D pop-out card.` |
| **Dolly Zoom Reel (2 Layers)** | `Use banana3-25d-kit to turn this photo into a Hitchcock Dolly Zoom 2.5D preview and seamless looping GIF.` |
| **Spatial Lockscreen Wallpaper** | `Turn this portrait image into a mobile depth-clock lockscreen preview and calm 60fps vertical MP4 wallpaper.` |
| **Webpage Hero Banner** | `Use banana3-25d-kit to create a 2.5D architectural Hero banner with horizon lock, parting foreground pillars, and a rising layered title.` |
| **Live Wallpaper & Bundle** | `Turn this artwork into a Wallpaper Engine live wallpaper, a calm 60fps MP4 wallpaper, a seamless-loop GIF, and an all-in-one ZIP bundle.` |

> [!NOTE]
> Every generated HTML embeds all depth layers inside a single portable file—double-click to preview, switch between Standard Parallax, 3D Pop-Out Card, and Lockscreen Clock modes, tune layer depth/motion, swap layers by drag-and-drop, and export video, GIF, updated HTML, Wallpaper Engine packages, or a complete ZIP bundle right in your browser.

---

## Repository Structure

```text
banana3-25d-kit/
├── SKILL.md                           # Main skill workflow & trigger metadata
├── assets/
│   ├── preview-template.html          # Multi-mode 2.5D preview, live layer tuner & browser exporter
│   ├── hero-template.html             # Cinema-grade webpage Hero banner & React/HTML code export
│   ├── wallpaper-project.json         # Wallpaper Engine manifest template
│   └── showcase/                      # README demo GIF & showcase screenshots
├── references/
│   ├── prompting-and-layering.md      # Composition, KEEP+INPAINT & RGBA layering guide
│   └── web-parallax-engine.md         # View modes, Hero physics, wallpaper & export reference
└── scripts/
    ├── check_layers.mjs               # Auto-crop, RGBA halo cleanup, sprite/flank split & contrast QA
    └── export_media.mjs               # Single-file HTML (WebP/PNG), MP4, GIF, Wallpaper & ZIP exporter
```
