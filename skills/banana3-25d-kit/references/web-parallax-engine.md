# 2.5D Web Engine, Live Wallpaper & GIF/MP4 Export Reference

Technical reference for `banana3-25d-kit` covering `SCENE_CONFIG` tuning, Hero Z-interleaving, Live Wallpaper packaging, seamless-loop math, and website integration.

---

## 1. Native Browser & `file://` Compatibility

Both HTML templates (`preview-template.html` and `hero-template.html`) open cleanly via `file://` double-click AND any HTTP server:
- **Pure web standards**: HTML5, CSS 3D, and Vanilla JS.
- **No `fetch()` calls for local JSON**: `window.SCENE_CONFIG` sits inline inside `<script>` between `// >>> SCENE_CONFIG_START` and `// <<< SCENE_CONFIG_END`.
- **Classic inline `<script>` IIFE** (not `type="module"`), avoiding Chrome/Safari `file://` module CORS blocks.
- **Pixel-locked responsive framing**: every `L1..LN` shares identical dimensions and `object-fit: cover; object-position: var(--focal-x) var(--focal-y);`, so layers never drift apart across ultrawide, laptop, tablet, and mobile screens.
- **Note on in-browser Canvas GIF/Video export under `file://`**: Browsers taint Canvas when drawing external `./layers/*.png` over `file://`. To make the in-browser "导出 GIF / 导出循环视频" buttons work directly on `file://` double-click, generate a base64-inlined single file via `export_media.mjs --bundle-html <out.html>` (or serve the folder on `http://localhost`).

---

## 2. Pure Native Artwork & Depth Tuning (`SCENE_CONFIG`)

All rendered frames consist exclusively of the original native RGBA artwork layers (`L1..LN`) with zero procedural particles or artificial vignette overlays.

### Depth Scale (`depth`: `0.12` → `1.0`)
List `SCENE_CONFIG.layers` in **painter's order** (back to front: `L1` first, closest foreground last):
- **`0.12 – 0.18`**: Far sky, horizon, studio backdrop (`L1`). Subtle optical DOF `blurPx: 0.4–0.8` deepens separation.
- **`0.35 – 0.50`**: Midground terrain, architecture, water (`L2`).
- **`0.65 – 0.78`**: Hero subject / focal product / character (`L3`). Keep `blurPx: 0` for tack-sharp focus.
- **`0.90 – 1.00`**: Extreme foreground framing (leaves, flowers, railing, bokeh props). Optional `blurPx: 0.4–1.0` simulates near-lens bokeh.

### Intensity Presets & Motion Tuning (`low` / `medium` / `high`)
Default presets are tuned for **calm, comfortable viewing** (smooth `14s` live cycle, `10s` default MP4 loop, `6s` default GIF loop), and users can fine-tune `trajectory`, `amplitude` (`0.2`–`2.0`), and `speed` (`0.25`–`2.0`) live in the preview toolbar or via CLI flags:

| Tier | Base Overscan | Best For |
| :--- | :--- | :--- |
| **`low`** | `1.05` | Tightly cropped portraits, SaaS product heroes, ultra-calm ambient desktop wallpapers |
| **`medium`** *(default)* | `1.08` | Balanced smooth 2.5D parallax for most illustrations, heroes, and daily live wallpapers |
| **`high`** | `1.13` | Deeper stereoscopic showcase scenes with generous outer margins |

Supported camera trajectories (`trajectory`):
- `orbit` *(default)* — gentle single-harmonic elliptical glide (smooth & comfortable)
- `horizontal` — cinema slider left-right pan
- `breathe` — subtle Z-axis dolly push-in & pull-out
- `figure8` — gentle infinity figure-8 motion
- `arc` — soft pendulum arc sway
- `still` — pointer-reactive only (falls back to `horizontal` during video/GIF export)

### Per-Layer Living Micro-Motion (`motion`)
Use on floating/living elements (clouds, lanterns, fairies, foliage, floating hardware); never wobble static ground or rigid buildings:
```js
motion: {
  bobX: 3,              // Horizontal sway (px at 1280px reference width)
  bobY: 5,              // Vertical float (px)
  rotDeg: 0.6,          // Gentle rotation sway (degrees)
  rotPivot: [50, 100],  // Pivot [x%, y%] — e.g. [50, 100] anchors swaying foliage at the base
  freq: 0.45,           // Cycles/sec (keep gentle: 0.25–0.6; CLI exporter rounds to integer cycles per loop)
  phase: 0.8,           // Phase offset (radians) so adjacent layers move organically
  alphaPulse: 0.15      // Optional opacity glow breathing (0–0.25)
}
```

---

## 3. Hero Mode: Layout, Scrim & Z-Interleaved Typography

Match `hero.layout` + `hero.scrim` to the artwork's negative space:
- Subject right-of-center → `layout: "left"`, `scrim: "left"`, `focalPoint: [60, 50]`
- Subject centered with calm lower zone → `layout: "bottom-left"` or `"bottom-center"`, `scrim: "bottom"`
- Symmetrical dramatic backdrop → `layout: "center"`, `scrim: "radial"`

**3D Z-Interleaved `backdropTitle`**:
Inserts giant display typography *between* `layers[insertAfterIndex]` and the next foreground layer so the hero subject physically overlaps the headline:
```js
backdropTitle: {
  text: "SOLARIS",            // Short & bold (2–10 Latin chars or 2–4 CJK chars)
  insertAfterIndex: 1,        // 1 = after L2, behind L3
  depth: 0.46,                // Between L2 and L3 depth
  topPct: 16,                 // Vertical anchor (svh)
  fontSize: "clamp(4.5rem, 17vw, 15rem)",
  color: "rgba(255, 255, 255, 0.88)",
  tracking: "0.08em"
}
```
Set `backdropTitle: null` when the subject has no clean upper silhouette contrast or foreground copy already occupies the center.

**Gap-Free Scroll Parallax**: `hero-template.html` shifts layers by `+clampedScrollY * scrollFactor * (1 - depth)`, so the closest foreground (`depth = 1.0`) scrolls 1:1 with the page boundary while farther layers lag smoothly without ever revealing top or bottom gaps.

---

## 4. Live Wallpaper Packaging (Desktop & Mobile)

### Interactive HTML Live Wallpaper (Zero Video Compression, Mouse-Reactive)
1. **Wallpaper Engine (Windows)**:
   - Run `export_media.mjs --html <task_dir>/index.html --wallpaper-project --gif <task_dir>/preview.gif` to generate `project.json` + animated thumbnail.
   - In Wallpaper Engine → Open Wallpaper → select `project.json` (or `index.html?wallpaper=1`).
   - Built-in `window.wallpaperPropertyListener` automatically binds Wallpaper Engine's right-hand UI controls to `intensity`, `trajectory`, `amplitude`, `speed`, and `autodrift`!
2. **Lively Wallpaper (Windows)**: drag-and-drop `index.html` (with `wallpaperMode: true` or open `?wallpaper=1`) or `standalone_25d.html`.
3. **Plash (macOS)**: point Plash to `file://<task_dir>/index.html?wallpaper=1` (enable "Allow Browsing" if mouse parallax is desired).

### Seamless-Loop Video Wallpaper (MP4 / WebM)
For macOS Aerial/video wallpaper apps, Android video wallpapers, or iOS Live Photo converters:
- Desktop 16:9: `--mp4 output/wallpaper_desktop_60fps.mp4 --size 1920x1080 --fps 60 --duration 10 --trajectory orbit`
- Phone 9:16: `--mp4 output/wallpaper_phone_60fps.mp4 --size 1080x1920 --fps 60 --duration 10 --trajectory horizontal`
- All-in-one `.zip` bundle (includes HTML preview, `hero.html` if present, `layers/`, `project.json`, `preview.gif`, GIF & MP4): `--zip output/banana3_25d_bundle.zip`
- All exported loops quantize camera orbit (`sin(θ)`, `sin(2θ)`, `1 - cos(θ)`) and layer micro-motion harmonics to exact integer cycles over `duration`, delivering a **smooth seamless loop** built purely from the native RGBA layers.

---

## 5. Seamless-Loop GIF Best Practices

- **CLI HD GIF (`export_media.mjs --gif`)**:
  - When `ffmpeg` is available, uses 2-pass `palettegen=stats_mode=diff` + `paletteuse=dither=sierra2_4a` for clean gradients and compact size.
  - When `ffmpeg` is absent (or `--no-ffmpeg`), automatically falls back to the built-in pure-JS Median-Cut 256-color + LZW GIF89a encoder.
  - Recommended presets:
    - README / Docs / Social preview: `--gif-width 640 --gif-fps 20 --gif-duration 4` (usually 1.5–4 MB)
    - Lightweight thumbnail / chat sticker: `--gif-width 480 --gif-fps 15 --gif-duration 4` (< 1.5 MB)
- **In-Browser One-Click GIF**: Click `导出 GIF/视频` in `preview-template.html` (use `standalone_25d.html` or `http://localhost` so Canvas pixel reads aren't blocked by `file://` CORS).

---

## 6. Embedding Hero into an Existing Website

1. Copy `layers/` into your site's static assets folder and update `src` paths in `SCENE_CONFIG.layers`.
2. Copy everything between `<!-- BEGIN DROP-IN 2.5D PARALLAX HERO -->` and `<!-- END DROP-IN 2.5D PARALLAX HERO -->`, its `.parallax-hero` / `.hero-*` CSS rules, and the inline parallax IIFE.
3. Set `navbar.enabled: false` and `belowFoldCards: []` when your host layout provides its own navbar and sections.
