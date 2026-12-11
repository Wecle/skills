# 2.5D Web Engine, Live Wallpaper & Media Export Reference

Technical reference for `banana3-25d-kit` covering `SCENE_CONFIG` tuning, 3 Preview View Modes, 7 Camera Trajectories (including Dolly Zoom), Hero Architectural Physics, Live Wallpaper packaging, WebP lightweight inlining, and React/HTML integration.

---

## 1. Native Browser & `file://` Compatibility

Both HTML templates (`preview-template.html` and `hero-template.html`) open cleanly via `file://` double-click AND any HTTP server:
- **Pure web standards**: HTML5, CSS 3D, and Vanilla JS.
- **Synchronized first paint**: layer `<img>` tags omit `decoding="async"` so every Base64-inlined layer paints crisply on frame 1 with zero blank flicker.
- **No `fetch()` calls for local JSON**: `window.SCENE_CONFIG` sits inline between `// >>> SCENE_CONFIG_START` and `// <<< SCENE_CONFIG_END`.
- **Self-contained Base64 single-file HTML by default**: Run `export_media.mjs --html <index.html> --inline --webp` after updating `SCENE_CONFIG`. Using `--webp` (when `cwebp` or `ffmpeg` is available) typically shrinks single-file HTML from ~9 MB down to ~1.5–2 MB while preserving clean alpha transparency, and keeps full offline double-click & in-browser export support.

---

## 2. Preview View Modes, Trajectories & Layer Tuning

All rendered frames present the original native RGBA artwork layers (`L1..LN`) with zero procedural particles or artificial vignette overlays.

### Three Switchable Preview View Modes (`viewMode`)
- **`standard`** *(default)*: Clean full-focus 2.5D parallax stage with calm anti-nausea camera defaults.
- **`card` (3D Pop-Out Card)**: Clips `L1` inside an elevated rounded card frame (with optional restrained surface sheen strictly on `L1` only, never washing over foreground subjects), places a hairline inner border in front of `L1`, and elevates `L2..LN` forward in true CSS 3D `translateZ` with `overflow: visible` so subjects physically **pop out beyond the card frame** on hover or orbit drag. Configurable via `cardPop` (`0.4–1.7`) and `cardSheen` (`true/false`).
- **`lockscreen` (Spatial Depth Lockscreen Clock)**: Sandwiches a live minimalist digital clock (`HH:MM` + date) between `layers[lockscreen.insertAfterIndex]` (default `0`, after `L1`) and foreground subjects so the subject naturally overlaps the clock digits. Also exportable inside MP4/GIF via the Export dialog toggle.

### Seven Camera Trajectories (`trajectory`)
- `orbit` *(default)* — gentle single-harmonic elliptical glide (`14s` smooth cycle)
- `horizontal` — cinema slider left-right pan
- `breathe` — subtle Z-axis dolly push-in & pull-out
- `dollyZoom` — **Alfred Hitchcock Vertigo pull**: locks foreground hero scale while zooming `L1` smoothly around `focalPoint` with optional subtle optical rack-focus blur (shines even with just **2 layers**!)
- `figure8` — gentle infinity figure-8 motion
- `arc` — soft pendulum arc sway
- `still` — pointer-reactive only (falls back to `horizontal` during video/GIF export)

### Depth Scale, Edge Locks & Living Micro-Motion
List `SCENE_CONFIG.layers` in **painter's order** (back to front: `L1` first, closest foreground last):
- **`0.12 – 0.18`**: Far sky, horizon, receding corridor (`L1`). Subtle optical DOF `blurPx: 0.4–0.8`.
- **`0.35 – 0.50`**: Midground terrain, architecture, water (`L2`).
- **`0.65 – 0.78`**: Hero subject / focal product / character (`L3`). Keep `blurPx: 0`.
- **`0.90 – 1.00`**: Extreme foreground framing / props (`L4`).
- **`edgeLock: ['left' | 'right' | 'top' | 'bottom']`**: Populated from `check_layers.mjs --layers-dir` edge detection; asymmetrically clamps inward travel so cut foreground edges never drift into frame.
- **`lockX: true` / `lockY: true`**: Anchors a grounded layer along an axis.
- **`motion`**: Subtle organic micro-motion strictly for living/floating elements (`bobX`, `bobY`, `rotDeg`, `rotPivot`, `freq`, `phase`, `alphaPulse`).

### Live Browser Editing, Drag-and-Drop Swap & Alignment QA
- Open **设置 → 图层微调与换层** to adjust each layer's `depth`, `blurPx`, visibility, Z-order (`↑`/`↓`), or swap any layer PNG live, then click **保存当前配置为新单文件 HTML** to persist all edits permanently into a new portable `.html`.
- Open **图层检查** to drag-and-drop replacement PNGs directly onto layer cards, or switch the composite QA card between **回叠 (Re-Composite)**, **卷帘 (Split Curtain)**, and **差异 (Difference)** against `originalSrc` (pitch black = pixel-perfect registration).

---

## 3. Hero Mode: Cinema Cover, Architectural Physics & React Export

### Cinema-First Framing & Height-Aware Typography
- **`navbar.revealOnScroll: true`** *(default)*: hides the header bar at `scrollY = 0` so Frame 1 opens like an unobstructed cinema title card, gliding in smoothly once the user scrolls past `48px`.
- **`hero.showScrollCue: false`** *(default)*: keeps the bottom viewport clean unless explicitly requested.
- **Height-aware `min(vw, dvh)` scaling**: headlines and `backdropTitle` automatically respect both viewport width and short laptop heights (`1366×768`).
- **5 Built-in Font Presets (`theme.fontPreset`)**: `"modern"`, `"editorial"` (serif display), `"architectural"` (light tracked grotesque), `"eastern"` (CJK serif display), `"poster"` (bold condensed).

### Anti-Sticker Architectural Scroll Controls
```js
parallax: {
  intensity: "medium",
  pointerParallax: false,        // Ground architecture/water horizons so buildings never drift like stickers
  autoDrift: false,
  scrollParallax: true,
  l1ScrollFilter: {              // Optional scroll-driven sky/atmosphere grading strictly on L1 (L2..LN untouched)
    hueDeg: 18,
    saturate: 1.15,
    brightness: 0.88
  }
},
hero: {
  backdropTitle: {
    text: "SILENCE\nIN FORM",    // Supports multi-line display typography
    insertAfterIndex: 0,         // Behind L2 architecture
    depth: 0.32,
    topPct: 18,
    riseOnScrollPx: 54           // Rises smoothly upward from behind the roofline on scroll
  }
},
layers: [
  { id: "L1", name: "天空与水面", src: "./layers/L1.png", depth: 0.12 },
  { id: "L2", name: "白色建筑",   src: "./layers/L2.png", depth: 0.45, lockX: true },
  { id: "L3L", name: "左侧门柱",  src: "./layers/L3_left.png",  depth: 1.0, parting: "left",  partingRangePx: 150 },
  { id: "L3R", name: "右侧门柱",  src: "./layers/L3_right.png", depth: 1.0, parting: "right", partingRangePx: 150 }
]
```

### One-Click Frontend Integration (`?debug=1` or `Shift+D`)
Press **`Shift+D`** (or append `?debug=1`) on any generated Hero page to open the debug bar:
- Toggle depth intensity (`低/中/高`), live `鼠标视差` on/off, and `3D 拆层`.
- Click **复制 React 组件** to copy a clean, ready-to-use `ParallaxHero.tsx` (React + Tailwind) wired to `/layers/L1..LN.png` and your exact `SCENE_CONFIG`.
- Click **复制 Hero 代码** to copy the drop-in `<section class="parallax-hero">` snippet.

---

## 4. Live Wallpaper Packaging & Media Exports

- **Wallpaper Engine / Lively / Plash**:
  - `index.html?wallpaper=1` hides all preview chrome cleanly; `window.wallpaperPropertyListener` binds Wallpaper Engine's live controls to `intensity`, `trajectory` (including `dollyZoom`), `amplitude`, `speed`, `autodrift`, and `viewmode`.
  - Generate manifest + preview GIF + all-in-one archive with `export_media.mjs --wallpaper-project --zip`.
- **Seamless-Loop MP4 & GIF**:
  - Desktop 16:9: `--mp4 output/wallpaper_desktop_60fps.mp4 --size 1920x1080 --fps 60 --duration 10`
  - Phone 9:16: `--mp4 output/wallpaper_phone_60fps.mp4 --size 1080x1920 --fps 60 --duration 10`
  - Dolly Zoom GIF: `--gif output/dolly_zoom.gif --trajectory dollyZoom --gif-width 640 --gif-fps 18 --gif-duration 6`
- **Shared Layer Manifest (`--write-manifest`)**:
  - Writes `layers.json` (`schema: "banana3-layers/v1"`) so the exact same `layers/` folder moves seamlessly between `banana3-25d-kit` and `banana3-layer-studio`.
