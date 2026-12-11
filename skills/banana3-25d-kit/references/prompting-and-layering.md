# Nano Banana 3 Prompting, Composition & Layering Guide

Reference for creating pixel-locked native RGBA depth layers with Antigravity's built-in `image-generator` (Nano Banana 3), covering both **Text-to-2.5D** (master image generation first) and **Image-to-2.5D** (splitting an existing image).

---

## 1. Text-to-2.5D: Composing the Master Key Visual First

When the user provides only a text concept or product brief (no source image), **always generate ONE master key visual (`original.png`) first**, inspect it, and then split THAT image into layers.

Why: generating layers independently from text produces mismatched lighting, camera focal lengths, brushwork, and scale. Splitting one master image guarantees 100% unified lighting, color grading, and pixel-locked alignment.

### Aspect Ratio Selection
- **Webpage Hero Banner / Desktop Live Wallpaper**: default to `16:9` (or `3:2` for taller editorial heroes).
- **Mobile Lockscreen Wallpaper / Vertical Card Preview**: `9:16` (or `2:3` / `3:4`).
- **Square Showcase Card / Avatar GIF**: `1:1`.

### Master Prompt Formula for 2.5D-Ready Scenes
Include three explicit ingredients so the artwork splits cleanly and works effortlessly on the web:
1. **Distinct Physical Depth Bands (3–5 clear planes)**:
   - Far horizon / sky / atmospheric backdrop
   - Midground terrain, architecture, or environmental stage
   - Clearly separated hero subject (product, character, landmark, sculpture) with clean silhouette edges
   - Subtle near-camera framing elements (soft foreground foliage, stone ledge, mist, architectural frame) near the corners/bottom — never blocking the hero's face/focal core
2. **Hero Composition & Negative Space** (critical in Hero mode):
   - Reserve clean visual breathing room where headline/CTA will live:
     - For `left` / `bottom-left` copy: place the main subject slightly right-of-center (`rule of thirds`), leaving calm darker/softer atmospheric space on the left.
     - For `center` / `bottom-center` or **Z-interleaved giant backdrop typography**: leave generous open sky or clean backdrop space across the upper-middle third (`top 12%–42%`) so giant display letters can sit cleanly *behind* the rising top silhouette of the hero subject (`L3`)!
3. **Zero Baked-In Text, UI, Borders, or Watermarks**:
   - Explicitly specify: `No text, no typography, no logos, no watermarks, no UI overlays, no picture frame or solid border; edge-to-edge full-bleed composition.`

---

## 2. Dynamic Layer Count Planning (3–5 Layers)

Never force a fixed layer count. Inspect `original.png` and let real physical depth planes determine `N` (typically **3 to 5 layers**, up to 6 for rich panoramic illustrations):

| Layer Count | Typical Web Use Case | Depth Plane Breakdown (`depth` range `0.12` → `1.0`) |
| :--- | :--- | :--- |
| **3 Layers** | Clean SaaS/product hero, minimal portrait, floating hardware shot | `L1` Opaque studio/horizon backdrop (`0.14`) → `L2` Hero product/subject (`0.65`) → `L3` Near floating accents/bokeh frame (`1.0`) |
| **4 Layers** *(most common)* | Cinematic landing hero, scenic illustration, architectural showcase | `L1` Far sky/horizon (`0.14`) → `L2` Midground terrain/environment (`0.40`) → `L3` Hero subject (`0.72`) → `L4` Extreme foreground framing (`1.0`) |
| **5–6 Layers** | Complex fantasy/anime illustration with living micro-elements | `L1` Far sky (`0.12`) → `L2` Distant peaks/city (`0.30`) → `L3` Midground stage (`0.52`) → `L4` Hero subject (`0.74`) → `L5` Independent floating micro-elements (birds/lanterns/fairies, `0.86`) → `L6` Close foreground frame (`1.0`) |

**Splitting discipline**:
- Never split one continuous flat surface (e.g. an unbroken floor) into two layers—that creates tearing seams when the camera pans.
- Never merge two objects separated by a huge real-world distance into one layer.
- Isolating small floating elements (lanterns, birds, petals, drones, sparkles) onto their own layer enables subtle `bobY`/`bobX`/`alphaPulse` micro-motion with zero AI morphing.

---

## 3. Native RGBA Layer Prompting Rules (`image-generator`)

### Critical Rules
1. **NO Green Screen or Solid Fallback Color**:
   - Never mention `#00FF00`, chroma key, green screen, or "if transparency isn't supported use white/black".
   - When you strictly request true alpha transparency with no fallback, Antigravity's built-in Nano Banana 3 outputs a genuine **4-channel RGBA PNG** with clean anti-aliased hair, glass, smoke, and glow edges.
   - Standard transparency clause for `L2..LN`:
     > `Output a PNG with a 100% true transparent alpha background (RGBA PNG, no solid fill, no white background, no black background, no checkerboard pattern).`
2. **Pixel-Lock Alignment Invariant (Every Layer `L1..LN`)**:
   - Always pass `original.png` as the reference image AND pass its exact `aspect_ratio` (`16:9`, `3:2`, `4:3`, `1:1`, `3:4`, `2:3`, `9:16`).
   - Standard alignment clause:
     > `Preserve the exact original framing, camera perspective, lighting, color palette, brushwork, and exact pixel coordinates from the reference image—do not crop, zoom, pan, reframe, add borders, or shift any element.`
3. **Seamless Background Inpainting (`L1`, and occluded `L2` surfaces)**:
   - `L1` MUST be a **100% opaque, edge-to-edge background plate** with zero transparent holes.
   - Explicitly list EVERY foreground element to remove AND describe the exact continuous texture that replaces the hidden area behind it (e.g., `"completely remove the foreground woman, umbrella, railing, and hanging blossoms; seamlessly inpaint continuous twilight clouds, distant mountain ridge, and calm shimmering horizon water all the way to all four edges"`).

### Prompt Templates

**L1 (Opaque Background Plate):**
> Using the reference image as the exact pixel-locked source, generate ONLY the far background layer (`L1`): keep `[far sky / distant mountains / ocean / studio gradient]`. Completely remove `[explicit list of all midground & foreground subjects, props, floating items, sharp ground reflections, and any corner logos/watermarks]`. Seamlessly inpaint continuous `[specific background textures/lighting]` behind all removed regions all the way to the four frame edges. Output a fully opaque edge-to-edge PNG with zero transparent gaps. Preserve the exact original framing, perspective, lighting, brushwork, and exact pixel coordinates—do not crop, zoom, pan, add borders, or shift any element.

**L2..LN (Native RGBA Transparent Plane):**
> Using the reference image as the exact pixel-locked source, isolate ONLY `[exact visual elements belonging to this depth plane]`. Remove every other background, midground, and foreground element cleanly. `[If partially occluded by a closer layer, add: Seamlessly reconstruct any portion of this layer hidden behind <closer element>.]` Output a PNG with a 100% true transparent alpha background (RGBA PNG, no solid fill, no white background, no black background, no checkerboard pattern), preserving delicate soft edges, hair, translucency, and rim lighting. Preserve the exact original framing, perspective, lighting, brushwork, and exact pixel coordinates—do not crop, zoom, pan, add borders, or shift any element.

---

## 4. Common VFX & Web Pitfalls to Avoid

1. **Solid Outer Borders in Uploaded Images**:
   - If the user's uploaded image has a white/gray/black picture frame or screenshot bar, ask `L1` (or note it cleanly) — or better, if a wide solid border exists, crop/clean the reference first so `object-fit: cover` and parallax overscan never drag a border strip into view.
2. **Sliding Ground Reflections / Cast Shadows**:
   - If a character or product casts a sharp reflection on wet pavement or a mirror floor, remove that sharp subject reflection in `L1`/`L2` and replace it with soft ambient floor reflections, OR keep the subject and its immediate contact shadow/floor anchored together in the same layer and keep `intensity: "low"` or `"medium"`.
3. **Cutout Notches vs. Painter's Order**:
   - Inspect every RGBA layer carefully! If a foreground framing prop (e.g. overhanging leaves) was extracted with a hard silhouette notch cut out around the hero subject, placing it *in front* of the hero in `SCENE_CONFIG.layers` will expose that cutout notch when the mouse moves. Fix: reorder that layer *behind* the hero in `SCENE_CONFIG.layers`, or re-extract the prop with its occluded part completed.
4. **Hero Readability vs. 3D Text Interleaving (`backdropTitle`)**:
   - Only enable `backdropTitle` (sandwiched behind `L3`) when the top 30–50% of the hero subject has a crisp silhouette rising into open sky/background so the display wordmark remains recognizable even when partially overlapped by the subject!
   - Never put essential CTA copy, pricing, or small body text *behind* an opaque foreground layer—keep actionable UI in the foreground `.hero-content-wrap` plane with an appropriate directional `scrim`.
