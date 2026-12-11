# Nano Banana 3 Prompting, Composition & Layering Guide

Reference for creating pixel-locked native RGBA depth layers with Antigravity's built-in `image-generator` (Nano Banana 3), covering **Text-to-2.5D**, **Image-to-2.5D**, **Dolly Zoom (2-layer)**, **Peel-Back dense occlusion**, and **recursive sub-layering**.

---

## 1. Text-to-2.5D: Composing the Master Key Visual First

When the user provides only a text concept or product brief (no source image), **always generate ONE master key visual (`original.png`) first**, pass the visual gate, and then split THAT image into layers.

Why: generating layers independently from text produces mismatched lighting, focal lengths, brushwork, and scale. Splitting one master image guarantees 100% unified lighting, color grading, and pixel-locked alignment.

### Aspect Ratio Selection
- **Webpage Hero Banner / Desktop Live Wallpaper**: default to `16:9` (or `3:2` for taller editorial heroes).
- **Mobile Lockscreen Wallpaper / 3D Pop-Out Card**: `9:16` (or `2:3` / `3:4`).
- **Square Showcase Card / Avatar GIF**: `1:1`.

### Master Prompt Formula & 2-Gate Visual Audit
Include three explicit ingredients so the artwork splits cleanly and works effortlessly on the web:
1. **Distinct Physical Depth Bands (2–5 clear planes)**:
   - Far horizon / sky / receding corridor / studio backdrop
   - Midground terrain, architecture, or environmental stage
   - Clearly separated hero subject (product, character, landmark, sculpture) with clean silhouette edges
   - Optional near-camera framing elements (doorway pillars, foliage, stone ledge, floating props) near the outer edges — never blocking the hero's face/focal core
2. **Hero Composition & Negative Space** (critical in Hero mode):
   - Reserve calm negative space where copy will sit (`left` / `bottom-left` or open upper sky for Z-interleaved `backdropTitle`).
   - **2-Gate Audit before splitting**: check (a) open hero sightline & natural layer separation, and (b) vertical clearance for Hero copy on a short `1366×768` viewport.
3. **Zero Baked-In Text, UI, Borders, or Watermarks**:
   - Explicitly specify: `No text, no typography, no logos, no watermarks, no UI overlays, no picture frame or solid border; edge-to-edge full-bleed composition.`

---

## 2. Dynamic Layer Count Planning (2–6 Layers)

Never force a fixed layer count. Inspect `original.png` and let physical depth planes + intended effect determine `N`:

| Layer Count | Best Use Case | Depth Plane Breakdown (`depth` range `0.12` → `1.0`) |
| :--- | :--- | :--- |
| **2 Layers** | **Dolly Zoom (希区柯克变焦)**, minimal portrait card | `L1` Opaque deep receding corridor/environment (`0.12`) → `L2` Foreground hero subject (`0.90`) |
| **3 Layers** | **3D Pop-Out Card**, editorial magazine Hero, architectural Hero | `L1` Opaque backdrop/sky/water (`0.14`) → `L2` Main subject or architecture (`0.62`) → `L3` Foreground accent or doorway frame (`0.98`) |
| **4 Layers** *(most common)* | Cinematic landing Hero, scenic illustration, live wallpaper | `L1` Far sky/horizon (`0.14`) → `L2` Midground terrain/environment (`0.40`) → `L3` Hero subject (`0.72`) → `L4` Extreme foreground framing (`1.0`) |
| **5–6 Layers** | Complex fantasy/anime illustration with living micro-elements | `L1` Far sky (`0.12`) → `L2` Distant peaks/city (`0.30`) → `L3` Midground stage (`0.52`) → `L4` Hero subject (`0.74`) → `L5` Independent floating props (`0.86`, optionally split via `--split-sprites`) → `L6` Close foreground frame (`1.0`) |

**Splitting discipline**:
- Never split one continuous flat surface (e.g., an unbroken floor) into two layers—that creates tearing seams when the camera pans.
- For **multiple disconnected floating foreground objects** (petals, acrylic geometry, sparks, lanterns), extract them all into **one RGBA layer** and run `check_layers.mjs --split-sprites` to isolate each object automatically with zero extra model calls.
- For **symmetrical doorway pillars / curtains** framing the left and right edges, extract them in one `L4` layer and run `check_layers.mjs --split-flanks` to generate `L4_left.png` and `L4_right.png` for Hero parting-frame scroll transitions.

---

## 3. Native RGBA Layer Prompting Rules (`image-generator`)

### Four Golden Rules
1. **Pixel-Registered Full-Canvas Alignment (First Sentence of Every Prompt)**:
   - Always pass `original.png` as reference AND pass its exact `aspect_ratio`.
   - Standard clause:
     > `Output a full-canvas, pixel-registered aligned layer (identical dimensions, exact original framing, camera perspective, lighting, brushwork, and exact pixel coordinates — zero cropping, zero zooming, zero shifting, zero borders).`
2. **Explicit `KEEP` + `INPAINT` on EVERY Layer (Including Midground Layers!)**:
   - Not only `L1` needs inpainting: whenever a **midground layer (`L2` / `L3`)** has a geometric shape, backdrop disc, architecture wing, weapon blade, or garment partially occluded by a closer layer, explicitly instruct Nano Banana 3 to **reconstruct the occluded section into a 100% continuous unbroken shape** so parallax, Dolly Zoom, or parting scroll never exposes hollow cutouts!
3. **True RGBA Transparency + Anti-Halo Clause (NO Green Screen Fallback)**:
   - Never mention `#00FF00`, chroma key, green screen, or white/black fallback.
   - Standard clause for `L2..LN`:
     > `Output a full-canvas PNG with a 100% true transparent alpha background (RGBA PNG, no solid fill, no white background, no black background, no checkerboard pattern). Keep natural dark ambient edges with ultra-clean alpha transitions around hair, glass, and delicate silhouettes, with zero white rim light or bright matte halo.`
4. **Peel-Back & Neutral Grey Pad for Dense Overlap / Recursive Sub-Splitting**:
   - **Peel-Back strategy**: When multiple subjects overlap heavily front-to-back, extract the frontmost layer first, generate a clean plate with that subject removed, then extract the next depth band from the clean plate to prevent silhouette bleed.
   - **Recursive sub-splitting**: If cropping an already-isolated transparent character/object to feed back into Nano Banana 3 for finer sub-layers (e.g., head/expression parts), composite the crop over a **plain neutral grey backdrop (`#E4E0D8` warm grey or `#525866` cool slate)** and instruct the model to ignore the studio backdrop — this yields dramatically cleaner hair/edge alpha than white or black backgrounds.

### Prompt Templates

**L1 (Opaque Clean-Plate Background):**
> Perform pixel-registered background clean-plate extraction on the reference image. Output a full-canvas, pixel-registered opaque RGB/PNG image containing ONLY `[far sky / distant mountains / receding corridor / studio wall]` (`L1`). COMPLETELY remove `[explicit list of all midground & foreground subjects, props, floating items, sharp ground reflections, and any watermarks]`. Seamlessly inpaint continuous `[specific background textures, floor perspective, lighting gradient]` behind all removed regions all the way to all four edges, leaving zero ghosting, silhouette traces, or transparent holes. Preserve the exact original framing, perspective, lighting, color grading, brushwork, and pixel coordinates — zero cropping, zero zooming, zero shifting, zero borders.

**L2..LN (Native RGBA Transparent Plane with Explicit KEEP + INPAINT):**
> Perform pixel-registered RGBA layer extraction on the reference image. Output a full-canvas, pixel-registered transparent RGBA PNG containing ONLY `[exact visual elements belonging to this depth plane]`. OMIT every other background, midground, and foreground element cleanly. `[If partially occluded by a closer layer: Seamlessly inpaint and reconstruct the portion of <this element> occluded behind <closer element> so it forms a complete, unbroken shape.]` Keep everything outside these elements 100% pure transparent alpha (RGBA PNG, no solid fill, no white/black background, no checkerboard), with natural dark ambient edges, ultra-clean alpha around fine details, and zero white halo fringe. Preserve the exact original framing, perspective, lighting, brushwork, and exact pixel coordinates — zero cropping, zero zooming, zero shifting, zero borders.

---

## 4. Common VFX & Web Pitfalls to Avoid

1. **Solid Outer Borders in Uploaded Images**:
   - Always run `check_layers.mjs --image <path> --auto-crop` first to trim phone screenshot letterbox/pillarbox bars cleanly before splitting.
2. **Faint Alpha Haze (`alpha < 14`) & White Scaling Fringe**:
   - Always run `check_layers.mjs --layers-dir <task_dir>/layers --clean` after extraction. It strips faint semi-transparent dust/haze (`alpha < 14`), prunes stray isolated speckles, fills transparent RGB with the scene's dark tone (Edge Bleed), and detects `edge_locks`.
3. **Sliding Ground Reflections / Architectural "Floating Sticker" Feel**:
   - Remove sharp subject reflections in `L1` (or keep subject + immediate contact shadow together).
   - For architectural / water-horizon Hero pages, disable mouse wobble (`pointerParallax: false` or `lockX: true` on the architecture layer) so buildings remain physically grounded while scroll depth, parting pillars, and Z-interleaved titles drive the spatial reveal.
4. **Cutout Notches vs. Painter's Order**:
   - Verify with `图层检查` → `差异 (Difference)` mode against `original.png`. If a framing prop has a cutout notch around the hero subject, move it *behind* the hero in `SCENE_CONFIG.layers` or re-extract with occluded regions completed.
5. **Hero Readability vs. 3D Text Interleaving (`backdropTitle`)**:
   - Only enable `backdropTitle` when the hero subject rises cleanly into open sky/backdrop so the title remains legible while partially overlapped.
   - Verify foreground copy regions with `check_layers.mjs --check-contrast` (`median_ratio >= 4.5` body / `>= 3.0` display).
