---
name: banana3-25d-kit
description: >-
  All-in-one 2.5D studio powered by Antigravity's built-in Nano Banana 3
  (`image-generator`) native RGBA layer decomposition and pure native HTML/CSS
  3D/JS + Node.js rendering. Turns either a single flat image OR a text
  concept/brief into: (1) an interactive 2.5D HTML preview with 3D exploded-layer
  inspection and one-click in-browser GIF/Video export, (2) a production-ready
  webpage Hero banner with 3D depth-sandwiched typography and scroll parallax,
  (3) an interactive desktop Live Wallpaper (Wallpaper Engine / Lively / Plash
  with `project.json`) or 60fps seamless-loop MP4 wallpaper for desktop/mobile,
  and (4) a seamless-loop GIF (via `ffmpeg` 2-pass palettegen or built-in pure-JS
  encoder). Use whenever the user wants a 2.5D HTML preview, parallax webpage
  hero / landing banner, live wallpaper, looping 2.5D GIF, or transparent RGBA
  layer decomposition with Nano Banana 3 — even if they only say "首屏大图",
  "动态壁纸", "2.5D GIF", "视差网页", "2.5D 预览", or "帮我把这张图做成会动的立体壁纸/动图".
---

# Banana 3 → 2.5D Kit (Web Preview · Hero · Live Wallpaper · GIF)

All-in-one 2.5D creation kit built on Antigravity's `image-generator` (Nano Banana 3) native 4-channel RGBA layer decomposition, native HTML/CSS 3D/JS rendering, and Node.js standard-library helpers.

One RGBA layer decomposition powers **every** output format simultaneously:
- **Interactive 2.5D HTML Preview (`preview`)** — [preview-template.html](./assets/preview-template.html): clean full-focus viewer presenting pure native RGBA artwork pixels, with calm anti-nausea camera defaults, mouse/gyro parallax, configurable **camera trajectory** (`orbit` / `horizontal` / `breathe` / `figure8` / `arc` / `still`), **amplitude** (`20%–200%`), **speed** (`0.25×–2.0×`), **3D Exploded Layer Stack**, **Checkerboard Layer QA**, and in-browser one-click export for **MP4/WebM video, GIF, Wallpaper Engine `.zip`, and an All-in-One `.zip` bundle**.
- **Webpage Hero Banner (`hero`)** — [hero-template.html](./assets/hero-template.html): production `100svh` landing Hero with optional navbar, directional readability scrim, smooth scroll + mouse parallax, optional **3D Z-interleaved display title** behind foreground subjects, and `?debug=1` (`Shift+D`) QA mode.
- **Live Wallpaper (`wallpaper`)** — interactive HTML wallpaper (`index.html?wallpaper=1` + Wallpaper Engine `project.json` exposing live controls for depth tier, trajectory, amplitude, speed, and auto-drift) **and/or** calm 60fps seamless-loop H.264 MP4 (`1920×1080` desktop / `1080×1920` phone lockscreen, default `10s` smooth loop).
- **Seamless-Loop GIF & All-in-One ZIP (`gif` / `zip`)** — mathematically closed-loop GIF and complete `.zip` delivery bundle exported via [export_media.mjs](./scripts/export_media.mjs) (`ffmpeg` 2-pass `palettegen`+`paletteuse` or built-in pure-JS LZW encoder) and also directly from the browser preview.

## Input Modes

- **Image-to-2.5D**: User supplies a flat image → inspect composition → split into 3–5 pixel-locked native RGBA layers.
- **Text-to-2.5D**: User provides only a text brief/concept → first generate ONE master key visual (`original.png`) engineered for clear depth bands (and clean negative space if `hero` mode) → then split THAT master image into RGBA layers (generating layers independently from text causes lighting/perspective mismatch).

## Task Directory Convention

Create a timestamped workspace (default `./25d-tasks/YYYYMMDD_HHMMSS/`, or user-specified path):

```text
YYYYMMDD_HHMMSS/
├── original.<ext>        # Source image (uploaded or generated master visual)
├── prompts.md            # Depth plan + copy-paste Web & Per-Layer prompts
├── prompts.json          # Structured layer spec (id, name, depth, prompt)
├── layers/               # L1.png (opaque backdrop) + L2.png..LN.png (native RGBA source layers)
├── index.html            # Self-contained Base64 single-file HTML (default output; double-click ready)
├── project.json          # (Wallpaper mode) Wallpaper Engine manifest + live sliders
└── output/               # (Optional exports) parallax_25d.gif, wallpaper_60fps.mp4, banana3_25d_bundle.zip
```

---

## Workflow

*(Below, `<SKILL_DIR>` refers to the folder containing this `SKILL.md`.)*

### Step 1 — Prepare Master Visual (`original.<ext>`) & Aspect Ratio

Read [prompting-and-layering.md](./references/prompting-and-layering.md) before authoring prompts.

- **If the user provided an image**:
  1. Copy it to `<task_dir>/original.<ext>` and inspect visually with `read_file`.
  2. Run the Node.js inspector to read exact size & nearest supported `aspect_ratio` (`16:9`, `3:2`, `4:3`, `1:1`, `3:4`, `2:3`, `9:16`):
     ```bash
     node "<SKILL_DIR>/scripts/check_layers.mjs" --image "<task_dir>/original.<ext>"
     ```
  3. If the uploaded image has solid black/white letterbox or pillarbox borders (common in phone screenshots), trim them cleanly first so `original.png` is full-bleed before splitting; note any watermarks or sharp ground reflections so `L1` removes them cleanly.

- **If the user provided only text (Text-to-2.5D)**:
  1. Choose `aspect_ratio` to match the primary deliverable:
     - Desktop Hero / Desktop Wallpaper → `16:9` (or `3:2`)
     - Mobile Lockscreen Wallpaper / Vertical Card → `9:16` (or `2:3` / `3:4`)
     - Square Preview / Avatar GIF → `1:1`
  2. Invoke `invoke_subagent` (`TypeName: "image-generator"`) to create `<task_dir>/original.png` with 3–5 distinct depth bands, intentional typography negative space (if `hero`), and zero baked-in text/borders/watermarks.
  3. Visually inspect `original.png` via `read_file` before splitting.

### Step 2 — Dynamic Depth Planning & Save Prompts

1. Inspect `original.<ext>` and choose the natural layer count (**3–5 layers** typically; up to 6 for rich scenes with floating micro-elements). Never split one continuous flat surface artificially.
   - **`L1` (`depth: 0.12–0.18`)**: Opaque edge-to-edge background plate with ALL foreground/midground subjects, watermarks, and sharp subject reflections cleanly removed and inpainted.
   - **`L2..LN` (`depth: 0.35 → 1.0`)**: Native 4-channel transparent RGBA PNG planes ordered far → near.
2. Save **both** `<task_dir>/prompts.md` and `<task_dir>/prompts.json` before calling `image-generator` so work is reproducible and resumable if quota-limited.

### Step 3 — Batched Native RGBA Extraction (Max 3 Concurrent)

Invoke `invoke_subagent` (`TypeName: "image-generator"`) referencing `<task_dir>/original.<ext>` with its exact `aspect_ratio`.

- **Rate-limit safety**: Run sequential batches of **at most 3 concurrent calls** (`L1–L3`, wait to finish, then `L4–LN`).
- **Native RGBA rules**:
  - Never mention green screen (`#00FF00`) or solid-color fallback—request `100% true transparent alpha background (RGBA PNG, no solid fill, no white background, no black background, no checkerboard pattern)` so Nano Banana 3 writes genuine RGBA PNGs with soft anti-aliased edges.
  - Always enforce pixel-locked framing: `Preserve the exact original framing, perspective, lighting, brushwork, and exact pixel coordinates—do not crop, zoom, pan, add borders, or shift any element.`
- **Fail-fast quota handling**: On `HTTP 429 RESOURCE_EXHAUSTED` or `HTTP 503 UNAVAILABLE`, immediately stop launching remaining batches, save completed layers to `<task_dir>/layers/`, report the status clearly, and point the user to `<task_dir>/prompts.md` to complete remaining layers on Gemini Web and resume.

Copy outputs to `<task_dir>/layers/L1.png`, `L2.png`, ..., `LN.png`.

### Step 4 — Alpha Channel & Alignment QA

1. Verify every layer with the built-in Node.js checker:
   ```bash
   node "<SKILL_DIR>/scripts/check_layers.mjs" --layers-dir "<task_dir>/layers"
   ```
   Confirm `L1` is opaque (`alpha0_pct <= 0.5%`), `L2..LN` are true RGBA with real transparency (`alpha0_pct >= 1%`), and dimensions align. Re-extract any layer that came back with a solid background.
2. Visually inspect layers via `read_file` to verify **painter's order**: if a framing layer has a silhouette cutout notch around the hero subject, reorder it *behind* the hero in `SCENE_CONFIG.layers` so parallax never reveals an empty gap.

### Step 5 — Generate Single-File Base64 HTML & Export Deliverables

Read [web-parallax-engine.md](./references/web-parallax-engine.md) when customizing Hero typography, Z-interleaving, Wallpaper Engine properties, or GIF/MP4 loop parameters.

1. **Create `<task_dir>/index.html` (Base64 single-file HTML by default)**:
   - For **`preview`**, **`wallpaper`**, or **`gif`-first** workflows: copy [preview-template.html](./assets/preview-template.html) to `<task_dir>/index.html`. (Keep `wallpaperMode: false` by default so `index.html` opens with controls while `index.html?wallpaper=1` runs in full-bleed wallpaper mode.)
   - For **`hero`** workflows: copy [hero-template.html](./assets/hero-template.html) to `<task_dir>/index.html` (or `<task_dir>/hero.html` when generating both Preview and Hero in one task).
   - Use `edit_file` to update ONLY the `// >>> SCENE_CONFIG_START` ... `// <<< SCENE_CONFIG_END` block: calibrate layer `depth`, optional subtle `blurPx` on `L1`, gentle organic `motion` only on floating/living elements, palette-matched accent/theme colors, and (in Hero mode) real domain copy + `layout`/`scrim`/`backdropTitle`. Keep the visuals 100% pure native artwork pixels.
   - **Always inline the RGBA layers as Base64 data URIs directly into the generated HTML** (and do not output a second non-inlined HTML copy):
     ```bash
     node "<SKILL_DIR>/scripts/export_media.mjs" --html "<task_dir>/index.html" --inline
     ```
     *(If you also created `<task_dir>/hero.html`, run `--html "<task_dir>/hero.html" --inline` on it as well.)*
     Why: inlining layers as Base64 makes `index.html` a portable single file where double-clicking directly in any browser supports both smooth 2.5D interaction AND all in-browser Canvas exports (MP4/WebM, GIF, Wallpaper Engine `.zip`, All-in-One `.zip`).

2. **Export Live Wallpaper / GIF / All-in-One ZIP as requested** using [export_media.mjs](./scripts/export_media.mjs):
   - **Seamless-loop GIF** (`ffmpeg` 2-pass palettegen when installed, or built-in pure-JS LZW encoder):
     ```bash
     node "<SKILL_DIR>/scripts/export_media.mjs" --html "<task_dir>/index.html" \
       --gif "<task_dir>/output/parallax_25d.gif" --gif-width 640 --gif-fps 18 --gif-duration 6
     ```
   - **60fps H.264 MP4 Live Wallpaper** (calm `10s` smooth cycle by default; customize `--trajectory`, `--amplitude`, `--duration`, `--size 1920x1080` or `1080x1920`):
     ```bash
     node "<SKILL_DIR>/scripts/export_media.mjs" --html "<task_dir>/index.html" \
       --mp4 "<task_dir>/output/wallpaper_25d_60fps.mp4" --trajectory orbit --amplitude 1.0 --fps 60 --duration 10
     ```
   - **Wallpaper Engine Bundle + All-in-One ZIP** (packages single-file `index.html`, `hero.html` if present, `project.json`, `preview.gif`, GIF & MP4 into one `.zip`):
     ```bash
     node "<SKILL_DIR>/scripts/export_media.mjs" --html "<task_dir>/index.html" \
       --inline \
       --mp4 "<task_dir>/output/wallpaper_25d_60fps.mp4" \
       --gif "<task_dir>/output/parallax_25d.gif" \
       --wallpaper-project \
       --zip "<task_dir>/output/banana3_25d_bundle.zip"
     ```
   *(All flags above can be combined into a single command!)*

### Step 6 — Real Browser / Media QA & Delivery

1. Open `<task_dir>/index.html` in a real browser (using the `browser` subagent or a local preview) to confirm clean rendering, smooth calm parallax, readable Hero copy (desktop `1440×900` + mobile `390×844`), and clean `3D 拆层` separation.
2. If GIF, MP4, or ZIP was exported, verify the file exists and integrity checks pass (`ffprobe` / `unzip -t`).
3. Deliver clickable links to all produced files (`index.html`, `hero.html`, `output/*.gif`, `output/*.mp4`, `output/*.zip`, `project.json`, `prompts.md`) with concise usage notes.
