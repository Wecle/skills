---
name: banana3-25d-kit
description: >-
  All-in-one 2.5D studio powered by Antigravity's built-in Nano Banana 3
  (`image-generator`) native RGBA layer decomposition and native HTML/CSS
  3D/JS + Node.js rendering. Turns either a single flat image OR a text
  concept/brief into: (1) an interactive 2.5D HTML preview featuring Standard
  Parallax, 3D Pop-Out Card, Spatial Lockscreen Clock, Dolly Zoom (Hitchcock
  vertigo pull), continuous 3D exploded-layer inspection, live per-layer
  depth/blur/order editing, drag-and-drop layer swap, Difference alignment QA,
  and one-click in-browser GIF/Video/HTML/ZIP export, (2) a cinema-grade
  webpage Hero banner with Z-interleaved typography, horizon lock, parting
  doorway flanks, scroll-graded sky atmosphere, and one-click React/HTML code
  copy, (3) interactive desktop Live Wallpapers (Wallpaper Engine / Lively /
  Plash with `project.json`) or 60fps seamless-loop MP4 wallpapers for
  desktop/mobile, and (4) seamless-loop GIFs. Use whenever the user wants a
  2.5D HTML preview, 3D pop-out card, Dolly Zoom effect, depth lockscreen
  wallpaper, parallax webpage hero / landing banner, live wallpaper, looping
  2.5D GIF, or transparent RGBA layer decomposition with Nano Banana 3 — even
  if they only say "首屏大图", "动态壁纸", "2.5D GIF", "希区柯克变焦",
  "3D 立体卡", "破框卡", "锁屏景深壁纸", "视差网页", or "帮我把这张图做成会动的立体壁纸/动图".
---

# Banana 3 → 2.5D Kit (Preview · 3D Card · Dolly Zoom · Hero · Live Wallpaper · GIF)

All-in-one 2.5D creation kit built on Antigravity's `image-generator` (Nano Banana 3) native 4-channel RGBA layer decomposition, native HTML/CSS 3D/JS rendering, and Node.js standard-library helpers.

One RGBA layer decomposition powers **every** output format simultaneously:
- **Interactive 2.5D HTML Preview (`preview`)** — [preview-template.html](./assets/preview-template.html): clean full-focus viewer presenting pure native RGBA artwork pixels with calm anti-nausea camera defaults, 3 switchable view modes (**Standard Parallax**, **3D Pop-Out Card**, **Spatial Lockscreen Clock**), 7 camera trajectories (including **Dolly Zoom / 希区柯克变焦**), continuous **3D Exploded Layer Spread**, live per-layer `depth` / `blurPx` / layer-order editor, drag-and-drop layer replacement, **Original Split & Difference Alignment QA**, and in-browser export for **MP4/WebM video, GIF, updated single-file HTML, Wallpaper Engine `.zip`, and All-in-One `.zip`**.
- **Webpage Hero Banner (`hero`)** — [hero-template.html](./assets/hero-template.html): cinema-cover `100svh` landing Hero with scroll-revealed navbar, height-aware `min(vw, dvh)` typography, 5 subject-matched font presets, gap-free scroll + pointer parallax, **anti-sticker horizon lock**, **parting foreground doorway flanks**, **rising Z-interleaved display title**, **independent `L1` sky atmosphere scroll grading**, and `?debug=1` (`Shift+D`) **one-click React + Tailwind / HTML snippet copy**.
- **Live Wallpaper (`wallpaper`)** — interactive HTML wallpaper (`index.html?wallpaper=1` + Wallpaper Engine `project.json` exposing live controls for depth tier, trajectory including Dolly Zoom, amplitude, speed, and auto-drift) **and/or** calm 60fps seamless-loop H.264 MP4 (`1920×1080` desktop / `1080×1920` phone lockscreen, default `10s` smooth loop).
- **Seamless-Loop GIF & All-in-One ZIP (`gif` / `zip`)** — mathematically closed-loop GIF and complete `.zip` delivery bundle exported via [export_media.mjs](./scripts/export_media.mjs) (`ffmpeg` 2-pass `palettegen`+`paletteuse` or built-in pure-JS LZW encoder) and also directly from the browser preview.

## Input Modes & Fast Reuse

- **Image-to-2.5D**: User supplies a flat image → inspect & auto-crop any solid letterbox/pillarbox borders → split into 2–5 pixel-locked native RGBA layers (`2` layers suffice for **Dolly Zoom**; `3–5` layers for full spatial parallax).
- **Text-to-2.5D**: User provides only a text brief/concept → first generate ONE master key visual (`original.png`) engineered for clear depth bands (and clean negative space if `hero` mode) → **confirm composition & sightline visually** before spending layer calls → then split THAT master image into RGBA layers.
- **Reuse Existing `layers/` (Zero Re-Generation)**: If a task directory already contains verified `layers/L1..LN.png` (or a shared `layers.json` from `banana3-layer-studio`), reuse them directly to generate new formats (e.g., turning a finished Preview into a Webpage Hero, 3D Pop-Out Card, Mobile Lockscreen MP4, or re-extracting only one imperfect layer).

## Task Directory Convention

Create a timestamped workspace (default `./25d-tasks/YYYYMMDD_HHMMSS/`, or user-specified path):

```text
YYYYMMDD_HHMMSS/
├── original.<ext>        # Source image (full-bleed; cropped cleanly if input had solid borders)
├── prompts.md            # Depth plan (explicit KEEP + INPAINT) + copy-paste prompts
├── prompts.json          # Structured layer spec + per-layer completion status (resumable)
├── layers.json           # Shared layer manifest compatible with banana3-layer-studio
├── layers/               # L1.png (opaque backdrop) + L2.png..LN.png (cleaned native RGBA layers)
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
  2. Run the Node.js inspector with automatic solid-border detection & trimming:
     ```bash
     node "<SKILL_DIR>/scripts/check_layers.mjs" --image "<task_dir>/original.<ext>" --auto-crop --out "<task_dir>/original_clean.png"
     ```
     If `detected_borders.has_borders` is `true`, use `original_clean.png` (replace `original.png`) as the full-bleed source for splitting so black/white screenshot bars never enter parallax.
  3. Adapt the default presentation automatically to orientation (without tedious follow-up questions):
     - Landscape (`16:9` / `3:2` / `4:3`) → desktop-friendly preview / Hero / `1920×1080` wallpaper.
     - Portrait (`9:16` / `3:4` / `2:3`) → portrait card / mobile lockscreen preview (`lockscreen` or `card` view ready) / `1080×1920` wallpaper.

- **If the user provided only text (Text-to-2.5D)**:
  1. Choose `aspect_ratio` to match the primary deliverable (`16:9` desktop Hero/wallpaper, `9:16` / `3:4` mobile lockscreen/card, `1:1` square showcase).
  2. Invoke `invoke_subagent` (`TypeName: "image-generator"`) to create `<task_dir>/original.png` with distinct depth bands, intentional typography negative space (if `hero`), and zero baked-in text/borders/watermarks.
  3. **Visual Composition Gate**: Inspect `original.png` via `read_file` to verify clean depth separation and open hero sightline (and vertical clearance on `1366×768` if Hero). If the user is iterating interactively on a brand Hero, show `original.png` first or regenerate once before committing layer extraction calls.

### Step 2 — Dynamic Depth Planning (`KEEP` + `INPAINT`) & Save Prompts

1. Inspect `original.<ext>` and choose the natural layer count:
   - **2 Layers** for pure **Dolly Zoom (希区柯克变焦)** (`L1` deep receding clean plate + `L2` foreground hero).
   - **3–5 Layers** (up to 6 for panoramic scenes) for standard 2.5D parallax, 3D Pop-Out Cards, and Heroes.
   - Never artificially split one continuous flat surface.
2. For **every** layer (`L1..LN`), explicitly specify both **KEEP** (exact elements on this plane) and **INPAINT** (what occluded area must be reconstructed seamlessly—not only on `L1`, but also occluded mid-layer shapes like a circle/backdrop/blade partially hidden behind a foreground subject!).
3. For dense foreground overlaps, consider **Peel-Back** extraction (extract nearest layer first and clean-plate behind it, or pad neutral grey `#E4E0D8` / `#525866` when recursively sub-splitting an already-isolated cutout).
4. Save **both** `<task_dir>/prompts.md` and `<task_dir>/prompts.json` (with `"status": "pending"` per layer) before calling `image-generator` so interrupted runs resume cleanly without redoing completed layers.

### Step 3 — Batched Native RGBA Extraction (Adaptive Concurrency + Resumable)

Invoke `invoke_subagent` (`TypeName: "image-generator"`) referencing `<task_dir>/original.<ext>` with its exact `aspect_ratio`.

- **Rate-limit safety**: Start with batches of **at most 3 concurrent calls** (`L1–L3`, wait, then `L4–LN`).
- **Adaptive 503 fallback & resumability**:
  - If any call returns `HTTP 503 UNAVAILABLE`, immediately drop from 3 concurrent calls to **1 sequential call at a time** for remaining pending layers, updating `prompts.json` `"status": "done"` as each layer succeeds.
  - On persistent `HTTP 429 RESOURCE_EXHAUSTED` or repeated `503`, stop launching further calls, preserve completed layers in `<task_dir>/layers/`, report exact progress, and point the user to `<task_dir>/prompts.md` (they can generate remaining layers on Gemini Web and drop them directly into `index.html` or `<task_dir>/layers/` to resume).
- **Native RGBA rules**:
  - Never mention green screen (`#00FF00`) or solid-color fallback—request `100% true transparent alpha background (RGBA PNG, no solid fill, no white background, no black background, no checkerboard pattern)` and `natural dark ambient edges, no white rim light or matte halo`.
  - Always enforce pixel-locked framing: `full-canvas, pixel-registered aligned layer — preserve the exact original framing, camera perspective, lighting, brushwork, and exact pixel coordinates (zero cropping, zero zooming, zero shifting, zero borders).`

Copy outputs to `<task_dir>/layers/L1.png`, `L2.png`, ..., `LN.png`.

### Step 4 — RGBA Cleanup, Optional Auto-Splitting & Alignment QA

1. Run the built-in Node.js verifier **with `--clean`** on `<task_dir>/layers`:
   ```bash
   node "<SKILL_DIR>/scripts/check_layers.mjs" --layers-dir "<task_dir>/layers" --clean
   ```
   This automatically:
   - Clears faint semi-transparent haze (`alpha < 14`) and stray isolated noise speckles on `L2..LN`;
   - Fills transparent (`alpha = 0`) pixel RGB channels with the scene's dark tone (Edge Bleed) to prevent white scaling fringes;
   - Verifies `L1` is opaque (`alpha0_pct <= 0.5%`), `L2..LN` have real transparency (`alpha0_pct >= 1%`), and reports **`edge_locks`** (`left` / `right` / `top` / `bottom`) for edge-cut foreground layers.
2. **Optional geometric auto-splits (zero extra AI calls)**:
   - **Symmetrical doorway/pillar framing (`L4`)** for Hero parting-frame scroll reveal:
     ```bash
     node "<SKILL_DIR>/scripts/check_layers.mjs" --split-flanks "<task_dir>/layers/L4.png" --out-dir "<task_dir>/layers"
     ```
     Produces `L4_left.png` (`parting: "left"`) and `L4_right.png` (`parting: "right"`).
   - **Floating disconnected foreground objects (`L4`)** for independent multi-object scatter/float:
     ```bash
     node "<SKILL_DIR>/scripts/check_layers.mjs" --split-sprites "<task_dir>/layers/L4.png" --out-dir "<task_dir>/layers/sprites"
     ```
3. **Hero WCAG Contrast QA** (when building a webpage Hero):
   ```bash
   node "<SKILL_DIR>/scripts/check_layers.mjs" --check-contrast "<task_dir>/layers/L1.png" --region 0.05,0.58,0.46,0.32 --fg "#f8fafc"
   ```
   Verify readable text contrast (`median_ratio >= 4.5` normal / `>= 3.0` display) or adjust `hero.layout` / `hero.scrim` accordingly.
4. Visually inspect layers via `read_file` to verify **painter's order** (reorder any framing prop with a silhouette notch *behind* the hero).

### Step 5 — Generate Single-File Base64 HTML & Export Deliverables

Read [web-parallax-engine.md](./references/web-parallax-engine.md) when tuning view modes, Hero architectural physics, Wallpaper Engine properties, or GIF/MP4 loops.

1. **Create `<task_dir>/index.html` (Base64 single-file HTML by default)**:
   - For **`preview`**, **`card`**, **`lockscreen`**, **`dollyZoom`**, **`wallpaper`**, or **`gif`-first** workflows: copy [preview-template.html](./assets/preview-template.html) to `<task_dir>/index.html`.
   - For **`hero`** workflows: copy [hero-template.html](./assets/hero-template.html) to `<task_dir>/index.html` (or `<task_dir>/hero.html` when generating both Preview and Hero).
   - Use `edit_file` to update ONLY the `// >>> SCENE_CONFIG_START` ... `// <<< SCENE_CONFIG_END` block:
     - Set `aspectRatio`, `focalPoint`, `originalSrc: "./original.png"` (for Difference alignment QA), `viewMode` (`"standard"` / `"card"` / `"lockscreen"`), `trajectory` (`"orbit"` default, or `"dollyZoom"` when requested), layer `depth`, `blurPx`, detected `edgeLock`, and subtle `motion` only on floating/living elements.
     - In Hero mode: pick a subject-matched `theme.fontPreset`, set `navbar.revealOnScroll: true` (clean cinema first frame), disable `pointerParallax` (or set `lockX: true` on architectural/water layers so structures never float like stickers), configure `backdropTitle` (with optional `riseOnScrollPx`), `parting` flanks, and optional `l1ScrollFilter`.
     - Keep visuals 100% pure native artwork pixels (no synthetic particles or artificial vignettes).
   - **Always inline the RGBA layers as Base64 data URIs directly into the generated HTML** (and write shared `layers.json` for `banana3-layer-studio` interoperability; pass `--webp` to shrink single-file HTML from ~9 MB down to ~1.5–2 MB while preserving crisp alpha when `cwebp`/`ffmpeg` is available):
     ```bash
     node "<SKILL_DIR>/scripts/export_media.mjs" --html "<task_dir>/index.html" --inline --webp --write-manifest
     ```
     *(If you also created `<task_dir>/hero.html`, run `--html "<task_dir>/hero.html" --inline --webp` on it too.)*

2. **Export Live Wallpaper / GIF / All-in-One ZIP as requested** using [export_media.mjs](./scripts/export_media.mjs):
   - **Seamless-loop GIF** (`--trajectory dollyZoom` works here too!):
     ```bash
     node "<SKILL_DIR>/scripts/export_media.mjs" --html "<task_dir>/index.html" \
       --gif "<task_dir>/output/parallax_25d.gif" --gif-width 640 --gif-fps 18 --gif-duration 6
     ```
   - **60fps H.264 MP4 Live Wallpaper** (`1920x1080` desktop / `1080x1920` mobile, calm `10s` cycle):
     ```bash
     node "<SKILL_DIR>/scripts/export_media.mjs" --html "<task_dir>/index.html" \
       --mp4 "<task_dir>/output/wallpaper_25d_60fps.mp4" --trajectory orbit --amplitude 1.0 --fps 60 --duration 10
     ```
   - **Wallpaper Engine Bundle + All-in-One ZIP**:
     ```bash
     node "<SKILL_DIR>/scripts/export_media.mjs" --html "<task_dir>/index.html" \
       --inline --webp --write-manifest \
       --mp4 "<task_dir>/output/wallpaper_25d_60fps.mp4" \
       --gif "<task_dir>/output/parallax_25d.gif" \
       --wallpaper-project \
       --zip "<task_dir>/output/banana3_25d_bundle.zip"
     ```

### Step 6 — Real Browser / Media QA & Delivery

1. Open `<task_dir>/index.html` in a real browser to verify synchronized first paint (no flash), clean calm parallax, readable Hero typography (desktop `1440×900` + short laptop `1366×768` + mobile `390×844`), and clean `3D 拆层` / `差异` alignment QA.
2. Verify any exported GIF, MP4, or ZIP passes integrity checks (`ffprobe` / `unzip -t`).
3. Deliver clickable links to all produced files along with a concise QA summary line (layer count, resolution, alpha cleanup status, single-file HTML size).
