#!/usr/bin/env node
/**
 * Native Node.js 2.5D media exporter & packager for banana3-25d-kit.
 * Built with Node.js standard modules (fs, path, zlib, vm, child_process) + optional ffmpeg.
 *
 * Capabilities:
 *   1. --inline [--webp]        Inline local layers as Base64 data URIs directly into --html (optional WebP compression)
 *   2. --mp4 <out.mp4>          Render seamless-loop 60fps H.264 MP4 live wallpaper (requires ffmpeg)
 *   3. --gif <out.gif>          Render seamless-loop GIF (uses ffmpeg 2-pass palettegen when available,
 *                               otherwise uses built-in pure-JS Median-Cut + LZW GIF89a encoder)
 *   4. --wallpaper-project      Write Wallpaper Engine project.json alongside index.html
 *   5. --zip <out.zip>          Package single-file HTML, Wallpaper Engine manifest, GIF & MP4 into one .zip
 *   6. --write-manifest         Write shared layers.json compatible with banana3-layer-studio
 *
 * Usage examples:
 *   node export_media.mjs --html ./index.html --inline
 *   node export_media.mjs --html ./index.html --inline --gif ./output/parallax_25d.gif --mp4 ./output/wallpaper_60fps.mp4
 *   node export_media.mjs --html ./index.html --inline --mp4 ./output/wallpaper_60fps.mp4 --gif ./output/parallax_25d.gif --wallpaper-project --zip ./output/banana3_25d_bundle.zip
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import vm from 'node:vm';
import { spawn, spawnSync } from 'node:child_process';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const PRESETS = {
  low:    { shiftRelX: 0.010, shiftRelY: 0.0055, overscan: 1.05 },
  medium: { shiftRelX: 0.018, shiftRelY: 0.0095, overscan: 1.08 },
  high:   { shiftRelX: 0.030, shiftRelY: 0.0155, overscan: 1.13 },
};

function sampleTrajectory(type, theta) {
  const mode = type === 'still' ? 'horizontal' : (type || 'orbit');
  if (mode === 'dollyZoom') {
    // Alfred Hitchcock Vertigo pull: foreground locked, background smoothly zooms around focal point
    return { x: Math.sin(theta) * 0.14, y: 0, dolly: 0, vertigo: 0.5 * (1 - Math.cos(theta)) };
  }
  if (mode === 'horizontal') {
    return { x: Math.sin(theta), y: 0, dolly: 0.005 * (1 - Math.cos(theta)), vertigo: 0 };
  }
  if (mode === 'breathe') {
    return { x: Math.sin(theta) * 0.32, y: Math.cos(theta) * 0.16, dolly: 0.014 * (1 - Math.cos(theta)), vertigo: 0 };
  }
  if (mode === 'figure8') {
    return { x: Math.sin(theta), y: Math.sin(2 * theta) * 0.36, dolly: 0.005 * (1 - Math.cos(theta)), vertigo: 0 };
  }
  if (mode === 'arc') {
    return { x: Math.sin(theta), y: (1 - Math.cos(2 * theta)) * 0.22 - 0.22, dolly: 0.005 * (1 - Math.cos(theta)), vertigo: 0 };
  }
  // Default: gentle elliptical orbit (single harmonic, calm & anti-nausea)
  return { x: Math.sin(theta), y: Math.cos(theta) * 0.42, dolly: 0.006 * (1 - Math.cos(theta)), vertigo: 0 };
}

function hasFfmpeg() {
  const res = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  return res.status === 0;
}

function hasCwebp() {
  const res = spawnSync('cwebp', ['-version'], { stdio: 'ignore' });
  return res.status === 0;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--html' && argv[i + 1]) out.html = argv[++i];
    else if (a === '--config' && argv[i + 1]) out.config = argv[++i];
    else if (a === '--task-dir' && argv[i + 1]) out.taskDir = argv[++i];
    else if (a === '--mp4' && argv[i + 1]) out.mp4 = argv[++i];
    else if (a === '--gif' && argv[i + 1]) out.gif = argv[++i];
    else if (a === '--inline') out.inline = true;
    else if (a === '--webp') out.webp = true;
    else if (a === '--webp-quality' && argv[i + 1]) out.webpQuality = Number(argv[++i]);
    else if (a === '--write-manifest') out.writeManifest = true;
    else if (a === '--bundle-html' && argv[i + 1]) out.bundleHtml = argv[++i];
    else if (a === '--zip' && argv[i + 1]) out.zip = argv[++i];
    else if (a === '--wallpaper-project') out.wallpaperProject = true;
    else if (a === '--size' && argv[i + 1]) out.size = argv[++i];
    else if (a === '--gif-width' && argv[i + 1]) out.gifWidth = Number(argv[++i]);
    else if (a === '--fps' && argv[i + 1]) out.fps = Number(argv[++i]);
    else if (a === '--gif-fps' && argv[i + 1]) out.gifFps = Number(argv[++i]);
    else if (a === '--duration' && argv[i + 1]) out.duration = Number(argv[++i]);
    else if (a === '--gif-duration' && argv[i + 1]) out.gifDuration = Number(argv[++i]);
    else if (a === '--intensity' && argv[i + 1]) out.intensity = argv[++i];
    else if (a === '--trajectory' && argv[i + 1]) out.trajectory = argv[++i];
    else if (a === '--amplitude' && argv[i + 1]) out.amplitude = Number(argv[++i]);
    else if (a === '--speed' && argv[i + 1]) out.speed = Number(argv[++i]);
    else if (a === '--crf' && argv[i + 1]) out.crf = Number(argv[++i]);
    else if (a === '--no-ffmpeg') out.noFfmpeg = true;
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

// =============================================================================
// 1. Config Extraction (from index.html SCENE_CONFIG or standalone JSON)
// =============================================================================
function loadSceneConfig(args) {
  if (args.config) {
    const cfgPath = path.resolve(args.config);
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    return { cfg, baseDir: path.resolve(args.taskDir || path.dirname(cfgPath)), htmlPath: args.html ? path.resolve(args.html) : null };
  }
  if (args.html) {
    const htmlPath = path.resolve(args.html);
    const html = fs.readFileSync(htmlPath, 'utf8');
    const startIdx = html.indexOf('// >>> SCENE_CONFIG_START');
    const endIdx = html.indexOf('// <<< SCENE_CONFIG_END');
    let block;
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      block = html.slice(startIdx, endIdx);
    } else {
      const m = html.match(/window\.SCENE_CONFIG\s*=\s*\{[\s\S]*?\};/);
      if (!m) throw new Error(`Could not locate window.SCENE_CONFIG in ${htmlPath}`);
      block = m[0];
    }
    const sandbox = { window: {} };
    vm.runInNewContext(block, sandbox, { timeout: 500 });
    if (!sandbox.window.SCENE_CONFIG) {
      throw new Error(`Failed to evaluate window.SCENE_CONFIG in ${htmlPath}`);
    }
    return { cfg: sandbox.window.SCENE_CONFIG, baseDir: path.resolve(args.taskDir || path.dirname(htmlPath)), htmlPath };
  }
  throw new Error('Provide --html <path/to/index.html> or --config <path/to/scene.json>');
}

// =============================================================================
// 2. Native PNG RGBA Decoder (+ optional ffmpeg fallback for JPG/WebP)
// =============================================================================
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngRgba(buf) {
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;

  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  let plte = null, trns = null;
  const idatChunks = [];
  let offset = 8;

  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const ds = offset + 8;
    const de = ds + len;
    if (de > buf.length) break;
    if (type === 'IHDR' && len >= 13) {
      width = buf.readUInt32BE(ds);
      height = buf.readUInt32BE(ds + 4);
      bitDepth = buf[ds + 8];
      colorType = buf[ds + 9];
      interlace = buf[ds + 12];
    } else if (type === 'PLTE') plte = buf.subarray(ds, de);
    else if (type === 'tRNS') trns = buf.subarray(ds, de);
    else if (type === 'IDAT') idatChunks.push(buf.subarray(ds, de));
    else if (type === 'IEND') break;
    offset = de + 4;
  }

  if (interlace !== 0 || (bitDepth !== 8 && bitDepth !== 16)) {
    return null; // fall back to ffmpeg if available
  }

  const chMap = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const ch = chMap[colorType];
  if (!ch) return null;

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bps = bitDepth === 16 ? 2 : 1;
  const bpp = ch * bps;
  const stride = width * bpp;
  let prev = new Uint8Array(stride);
  let curr = new Uint8Array(stride);
  const rgba = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    const rowOff = y * (stride + 1);
    const filter = raw[rowOff];
    for (let i = 0; i < stride; i++) {
      const x = raw[rowOff + 1 + i];
      const a = i >= bpp ? curr[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v;
      if (filter === 0) v = x;
      else if (filter === 1) v = (x + a) & 0xff;
      else if (filter === 2) v = (x + b) & 0xff;
      else if (filter === 3) v = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) v = (x + paeth(a, b, c)) & 0xff;
      else throw new Error(`Unsupported PNG filter ${filter}`);
      curr[i] = v;
    }

    const dstRow = y * width * 4;
    if (colorType === 6 && bitDepth === 8) {
      rgba.set(curr, dstRow);
    } else if (colorType === 2 && bitDepth === 8) {
      for (let x = 0; x < width; x++) {
        const s = x * 3, d = dstRow + x * 4;
        rgba[d] = curr[s]; rgba[d + 1] = curr[s + 1]; rgba[d + 2] = curr[s + 2]; rgba[d + 3] = 255;
      }
    } else if (colorType === 6 && bitDepth === 16) {
      for (let x = 0; x < width; x++) {
        const s = x * 8, d = dstRow + x * 4;
        rgba[d] = curr[s]; rgba[d + 1] = curr[s + 2]; rgba[d + 2] = curr[s + 4]; rgba[d + 3] = curr[s + 6];
      }
    } else if (colorType === 2 && bitDepth === 16) {
      for (let x = 0; x < width; x++) {
        const s = x * 6, d = dstRow + x * 4;
        rgba[d] = curr[s]; rgba[d + 1] = curr[s + 2]; rgba[d + 2] = curr[s + 4]; rgba[d + 3] = 255;
      }
    } else if (colorType === 4) {
      for (let x = 0; x < width; x++) {
        const s = x * bpp, d = dstRow + x * 4;
        const g = curr[s], a = curr[s + bps];
        rgba[d] = g; rgba[d + 1] = g; rgba[d + 2] = g; rgba[d + 3] = a;
      }
    } else if (colorType === 0) {
      for (let x = 0; x < width; x++) {
        const g = curr[x * bps], d = dstRow + x * 4;
        rgba[d] = g; rgba[d + 1] = g; rgba[d + 2] = g; rgba[d + 3] = 255;
      }
    } else if (colorType === 3 && plte) {
      for (let x = 0; x < width; x++) {
        const pi = curr[x], d = dstRow + x * 4;
        rgba[d] = plte[pi * 3] || 0;
        rgba[d + 1] = plte[pi * 3 + 1] || 0;
        rgba[d + 2] = plte[pi * 3 + 2] || 0;
        rgba[d + 3] = trns && pi < trns.length ? trns[pi] : 255;
      }
    }

    const tmp = prev; prev = curr; curr = tmp;
  }

  return { width, height, data: rgba };
}

function decodeImageRgba(filePath, allowFfmpeg) {
  let buf;
  const isDataUri = filePath.startsWith('data:');
  if (isDataUri) {
    const b64 = filePath.split(',')[1] || '';
    buf = Buffer.from(b64, 'base64');
  } else {
    buf = fs.readFileSync(filePath);
  }
  const png = decodePngRgba(buf);
  if (png) return png;

  if (!allowFfmpeg) {
    throw new Error(`Image is not an 8/16-bit non-interlaced PNG and ffmpeg decode unavailable: ${isDataUri ? '[data URI]' : filePath}`);
  }
  // Probe dimensions & decode via ffmpeg for JPEG/WebP/interlaced PNG (including Base64 WebP/JPEG data URIs)
  let tmpPath = null;
  let targetPath = filePath;
  try {
    if (isDataUri) {
      const ext = filePath.includes('image/webp') ? '.webp' : filePath.includes('image/jpeg') ? '.jpg' : '.img';
      tmpPath = path.join(os.tmpdir(), `banana3_dec_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}${ext}`);
      fs.writeFileSync(tmpPath, buf);
      targetPath = tmpPath;
    }
    const probe = spawnSync('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', targetPath,
    ], { encoding: 'utf8' });
    if (probe.status !== 0) throw new Error(`ffprobe failed on ${isDataUri ? '[data URI]' : filePath}`);
    const [w, h] = probe.stdout.trim().split('x').map(Number);
    const dec = spawnSync('ffmpeg', [
      '-v', 'error', '-i', targetPath, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-',
    ], { maxBuffer: w * h * 4 + 2 * 1024 * 1024 });
    if (dec.status !== 0) throw new Error(`ffmpeg decode failed on ${isDataUri ? '[data URI]' : filePath}`);
    return { width: w, height: h, data: new Uint8Array(dec.stdout.buffer, dec.stdout.byteOffset, w * h * 4) };
  } finally {
    if (tmpPath && fs.existsSync(tmpPath)) {
      try { fs.unlinkSync(tmpPath); } catch (_) {}
    }
  }
}

// =============================================================================
// 3. Cover-Resize, Optional Box Blur (Gaussian Approx), and Opaque BBox
// =============================================================================
function resampleCover(src, targetW, targetH, focalX = 50, focalY = 50) {
  const sw = src.width, sh = src.height, sd = src.data;
  const scale = Math.max(targetW / sw, targetH / sh);
  const cropW = targetW / scale;
  const cropH = targetH / scale;
  const offX = (sw - cropW) * (focalX / 100);
  const offY = (sh - cropH) * (focalY / 100);

  const dst = new Uint8Array(targetW * targetH * 4);
  for (let y = 0; y < targetH; y++) {
    const fy = Math.max(0, Math.min(sh - 1.0001, offY + (y + 0.5) / scale - 0.5));
    const y0 = fy | 0;
    const y1 = Math.min(sh - 1, y0 + 1);
    const wy = fy - y0;
    const wy0 = 1 - wy;

    for (let x = 0; x < targetW; x++) {
      const fx = Math.max(0, Math.min(sw - 1.0001, offX + (x + 0.5) / scale - 0.5));
      const x0 = fx | 0;
      const x1 = Math.min(sw - 1, x0 + 1);
      const wx = fx - x0;
      const wx0 = 1 - wx;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const w00 = wx0 * wy0, w10 = wx * wy0, w01 = wx0 * wy, w11 = wx * wy;

      const d = (y * targetW + x) * 4;
      dst[d]     = (sd[i00] * w00 + sd[i10] * w10 + sd[i01] * w01 + sd[i11] * w11 + 0.5) | 0;
      dst[d + 1] = (sd[i00 + 1] * w00 + sd[i10 + 1] * w10 + sd[i01 + 1] * w01 + sd[i11 + 1] * w11 + 0.5) | 0;
      dst[d + 2] = (sd[i00 + 2] * w00 + sd[i10 + 2] * w10 + sd[i01 + 2] * w01 + sd[i11 + 2] * w11 + 0.5) | 0;
      dst[d + 3] = (sd[i00 + 3] * w00 + sd[i10 + 3] * w10 + sd[i01 + 3] * w01 + sd[i11 + 3] * w11 + 0.5) | 0;
    }
  }
  return dst;
}

function boxBlurRgb(rgba, w, h, radius) {
  const r = Math.max(1, Math.round(radius));
  const tmp = new Uint8Array(rgba.length);
  const inv = 1 / (r * 2 + 1);

  for (let pass = 0; pass < 2; pass++) {
    // Horizontal
    for (let y = 0; y < h; y++) {
      let sr = 0, sg = 0, sb = 0;
      const row = y * w;
      for (let k = -r; k <= r; k++) {
        const cx = Math.max(0, Math.min(w - 1, k));
        const idx = (row + cx) * 4;
        sr += rgba[idx]; sg += rgba[idx + 1]; sb += rgba[idx + 2];
      }
      for (let x = 0; x < w; x++) {
        const d = (row + x) * 4;
        tmp[d] = (sr * inv + 0.5) | 0;
        tmp[d + 1] = (sg * inv + 0.5) | 0;
        tmp[d + 2] = (sb * inv + 0.5) | 0;
        tmp[d + 3] = rgba[d + 3];
        const rx = Math.min(w - 1, x + r + 1);
        const lx = Math.max(0, x - r);
        const ri = (row + rx) * 4, li = (row + lx) * 4;
        sr += rgba[ri] - rgba[li];
        sg += rgba[ri + 1] - rgba[li + 1];
        sb += rgba[ri + 2] - rgba[li + 2];
      }
    }
    // Vertical
    for (let x = 0; x < w; x++) {
      let sr = 0, sg = 0, sb = 0;
      for (let k = -r; k <= r; k++) {
        const cy = Math.max(0, Math.min(h - 1, k));
        const idx = (cy * w + x) * 4;
        sr += tmp[idx]; sg += tmp[idx + 1]; sb += tmp[idx + 2];
      }
      for (let y = 0; y < h; y++) {
        const d = (y * w + x) * 4;
        rgba[d] = (sr * inv + 0.5) | 0;
        rgba[d + 1] = (sg * inv + 0.5) | 0;
        rgba[d + 2] = (sb * inv + 0.5) | 0;
        const by = Math.min(h - 1, y + r + 1);
        const ty = Math.max(0, y - r);
        const bi = (by * w + x) * 4, ti = (ty * w + x) * 4;
        sr += tmp[bi] - tmp[ti];
        sg += tmp[bi + 1] - tmp[ti + 1];
        sb += tmp[bi + 2] - tmp[ti + 2];
      }
    }
  }
}

function computeOpaqueBounds(rgba, w, h) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (rgba[row + x * 4 + 3] > 2) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX) return { minX: 0, minY: 0, maxX: 0, maxY: 0, empty: true };
  return { minX, minY, maxX, maxY, empty: false };
}

// =============================================================================
// 4. Seamless-Loop 2.5D Frame Compositor (Pure Native RGBA Layers)
// =============================================================================
function createRenderer(cfg, baseDir, outW, outH, opts, allowFfmpeg) {
  const focal = (cfg.theme && cfg.theme.focalPoint) || cfg.focalPoint || [50, 50];
  const intensity = opts.intensity || (cfg.parallax && cfg.parallax.intensity) || cfg.intensity || 'medium';
  const trajectory = opts.trajectory || cfg.trajectory || 'orbit';
  const amplitude = opts.amplitude ?? (typeof cfg.amplitude === 'number' ? cfg.amplitude : 1.0);
  const preset = PRESETS[intensity] || PRESETS.medium;
  const baseOverscan = 1 + (preset.overscan - 1) * Math.max(0.65, amplitude) + 0.015;

  const layers = cfg.layers.map((meta, idx) => {
    const srcPath = meta.src.startsWith('data:') ? meta.src : path.resolve(baseDir, meta.src);
    const decoded = decodeImageRgba(srcPath, allowFfmpeg);
    const data = resampleCover(decoded, outW, outH, focal[0], focal[1]);
    if (meta.blurPx && meta.blurPx > 0) {
      boxBlurRgb(data, outW, outH, meta.blurPx * (Math.min(outW, outH) / 900));
    }
    const bounds = idx === 0 ? { minX: 0, minY: 0, maxX: outW - 1, maxY: outH - 1, empty: false } : computeOpaqueBounds(data, outW, outH);
    return { meta, data, bounds };
  });

  const frameBuf = new Uint8Array(outW * outH * 3);

  const cx = trajectory === 'dollyZoom' ? outW * (focal[0] / 100) : outW * 0.5;
  const cy = trajectory === 'dollyZoom' ? outH * (focal[1] / 100) : outH * 0.5;
  const shiftXMax = outW * preset.shiftRelX * amplitude;
  const shiftYMax = outH * preset.shiftRelY * amplitude;
  const motionScale = (outW / 1280) * Math.min(1.5, Math.max(0.4, amplitude));

  function renderFrame(frameIdx, totalFrames, durationSec) {
    const u = frameIdx / totalFrames;
    const theta = 2 * Math.PI * u;
    const traj = sampleTrajectory(trajectory, theta);

    for (let li = 0; li < layers.length; li++) {
      const { meta, data, bounds } = layers[li];
      if (bounds.empty) continue;

      const depth = meta.depth ?? 0.5;
      const m = meta.motion || {};
      const cycles = Math.max(1, Math.round((m.freq ?? 0.3) * durationSec * 0.5));
      const phase = m.phase ?? 0;

      const bx = (m.bobX || 0) * motionScale * Math.cos(theta * cycles + phase);
      const by = (m.bobY || 0) * motionScale * Math.sin(theta * cycles + phase);
      const rotRad = ((m.rotDeg || 0) * Math.min(1.5, amplitude) * Math.sin(theta * cycles + phase)) * (Math.PI / 180);
      const hasRot = Math.abs(rotRad) > 1e-4;
      const rp = Array.isArray(m.rotPivot) ? m.rotPivot : [50, 50];
      const pivX = outW * (rp[0] / 100);
      const pivY = outH * (rp[1] / 100);

      let tx = (meta.lockX ? 0 : -traj.x * shiftXMax * depth) + bx;
      let ty = (meta.lockY ? 0 : -traj.y * shiftYMax * depth) + by;
      const vertigoMul = traj.vertigo > 0
        ? (1 + Math.max(0, 1 - depth) * 0.26 * amplitude * traj.vertigo)
        : (1 + traj.dolly * amplitude * (0.45 + depth * 0.85));
      const scale = baseOverscan * vertigoMul;
      const invScale = 1 / scale;

      // Asymmetric edge-lock clamping so cut foreground borders never drift inward into frame
      if (Array.isArray(meta.edgeLock) && meta.edgeLock.length > 0) {
        const marginX = outW * Math.max(0, scale - 1) * 0.42;
        const marginY = outH * Math.max(0, scale - 1) * 0.42;
        if (meta.edgeLock.includes('left')) tx = Math.min(marginX, tx);
        if (meta.edgeLock.includes('right')) tx = Math.max(-marginX, tx);
        if (meta.edgeLock.includes('top')) ty = Math.min(marginY, ty);
        if (meta.edgeLock.includes('bottom')) ty = Math.max(-marginY, ty);
      }

      const aPulse = m.alphaPulse || 0;
      const alphaMul = aPulse > 0 ? ((1 - aPulse) + aPulse * (0.5 + 0.5 * Math.sin(theta * Math.max(1, cycles) + phase))) : 1.0;

      const cosR = hasRot ? Math.cos(-rotRad) : 1;
      const sinR = hasRot ? Math.sin(-rotRad) : 0;

      // Compute tight destination bounds for transparent layers
      let dx0 = 0, dy0 = 0, dx1 = outW - 1, dy1 = outH - 1;
      if (li > 0) {
        const fCos = hasRot ? Math.cos(rotRad) : 1;
        const fSin = hasRot ? Math.sin(rotRad) : 0;
        const corners = [
          [bounds.minX, bounds.minY],
          [bounds.maxX, bounds.minY],
          [bounds.maxX, bounds.maxY],
          [bounds.minX, bounds.maxY],
        ];
        let xMin = outW, yMin = outH, xMax = -1, yMax = -1;
        for (const [sx, sy] of corners) {
          let rx = sx, ry = sy;
          if (hasRot) {
            const dpx = sx - pivX, dpy = sy - pivY;
            rx = pivX + dpx * fCos - dpy * fSin;
            ry = pivY + dpx * fSin + dpy * fCos;
          }
          const ox = (rx - cx) * scale + cx + tx;
          const oy = (ry - cy) * scale + cy + ty;
          if (ox < xMin) xMin = ox;
          if (ox > xMax) xMax = ox;
          if (oy < yMin) yMin = oy;
          if (oy > yMax) yMax = oy;
        }
        dx0 = Math.max(0, Math.floor(xMin) - 1);
        dy0 = Math.max(0, Math.floor(yMin) - 1);
        dx1 = Math.min(outW - 1, Math.ceil(xMax) + 1);
        dy1 = Math.min(outH - 1, Math.ceil(yMax) + 1);
        if (dx1 < dx0 || dy1 < dy0) continue;
      }

      const maxSX = outW - 1.0001;
      const maxSY = outH - 1.0001;

      for (let y = dy0; y <= dy1; y++) {
        const uy = (y - ty - cy) * invScale + cy;
        const dstRow = y * outW;

        for (let x = dx0; x <= dx1; x++) {
          const ux = (x - tx - cx) * invScale + cx;
          let sx = ux, sy = uy;
          if (hasRot) {
            const rx = ux - pivX, ry = uy - pivY;
            sx = pivX + rx * cosR - ry * sinR;
            sy = pivY + rx * sinR + ry * cosR;
          }

          if (li === 0) {
            if (sx < 0) sx = 0; else if (sx > maxSX) sx = maxSX;
            if (sy < 0) sy = 0; else if (sy > maxSY) sy = maxSY;
          } else {
            if (sx < bounds.minX || sx > bounds.maxX || sy < bounds.minY || sy > bounds.maxY) continue;
            if (sx < 0 || sx > maxSX || sy < 0 || sy > maxSY) continue;
          }

          const x0 = sx | 0;
          const y0 = sy | 0;
          const x1 = x0 + 1 < outW ? x0 + 1 : x0;
          const y1 = y0 + 1 < outH ? y0 + 1 : y0;
          const wx = sx - x0;
          const wy = sy - y0;
          const wx0 = 1 - wx;
          const wy0 = 1 - wy;

          const i00 = (y0 * outW + x0) * 4;
          const i10 = (y0 * outW + x1) * 4;
          const i01 = (y1 * outW + x0) * 4;
          const i11 = (y1 * outW + x1) * 4;

          const w00 = wx0 * wy0, w10 = wx * wy0, w01 = wx0 * wy, w11 = wx * wy;
          const d = (dstRow + x) * 3;

          if (li === 0) {
            frameBuf[d]     = (data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11) | 0;
            frameBuf[d + 1] = (data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11) | 0;
            frameBuf[d + 2] = (data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11) | 0;
          } else {
            const a = (data[i00 + 3] * w00 + data[i10 + 3] * w10 + data[i01 + 3] * w01 + data[i11 + 3] * w11) * (alphaMul / 255);
            if (a <= 0.002) continue;
            const sr = data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11;
            const sg = data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11;
            const sb = data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11;
            const invA = 1 - a;
            frameBuf[d]     = (sr * a + frameBuf[d] * invA) | 0;
            frameBuf[d + 1] = (sg * a + frameBuf[d + 1] * invA) | 0;
            frameBuf[d + 2] = (sb * a + frameBuf[d + 2] * invA) | 0;
          }
        }
      }
    }

    return frameBuf;
  }

  return { renderFrame };
}

// =============================================================================
// 5. Built-in Pure-JS GIF89a Encoder (Fallback when ffmpeg is unavailable)
// =============================================================================
function buildMedianCutPalette(sampleRgb, maxColors = 256) {
  const step = Math.max(1, Math.floor((sampleRgb.length / 3) / 16000));
  const pixels = [];
  for (let i = 0; i < sampleRgb.length; i += step * 3) {
    pixels.push([sampleRgb[i], sampleRgb[i + 1], sampleRgb[i + 2]]);
  }
  const boxes = [pixels];
  while (boxes.length < maxColors) {
    let bestIdx = -1, bestRange = -1, bestCh = 0;
    for (let b = 0; b < boxes.length; b++) {
      const box = boxes[b];
      if (box.length < 2) continue;
      let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
      for (let i = 0; i < box.length; i++) {
        const p = box[i];
        if (p[0] < rMin) rMin = p[0]; if (p[0] > rMax) rMax = p[0];
        if (p[1] < gMin) gMin = p[1]; if (p[1] > gMax) gMax = p[1];
        if (p[2] < bMin) bMin = p[2]; if (p[2] > bMax) bMax = p[2];
      }
      const rr = rMax - rMin, gr = gMax - gMin, br = bMax - bMin;
      const range = Math.max(rr, gr, br);
      if (range > bestRange) {
        bestRange = range;
        bestIdx = b;
        bestCh = rr >= gr && rr >= br ? 0 : gr >= br ? 1 : 2;
      }
    }
    if (bestIdx === -1 || bestRange === 0) break;
    const box = boxes.splice(bestIdx, 1)[0];
    box.sort((a, b) => a[bestCh] - b[bestCh]);
    const mid = box.length >> 1;
    boxes.push(box.slice(0, mid), box.slice(mid));
  }
  const palette = new Uint8Array(256 * 3);
  for (let b = 0; b < boxes.length && b < 256; b++) {
    const box = boxes[b];
    let sr = 0, sg = 0, sb = 0;
    for (let i = 0; i < box.length; i++) { sr += box[i][0]; sg += box[i][1]; sb += box[i][2]; }
    const n = Math.max(1, box.length);
    palette[b * 3] = Math.round(sr / n);
    palette[b * 3 + 1] = Math.round(sg / n);
    palette[b * 3 + 2] = Math.round(sb / n);
  }
  return { palette, count: Math.min(256, boxes.length) };
}

function quantizeFrameToIndices(rgb, w, h, palette, count) {
  // Fast 5-bit RGB LUT cache + ordered Bayer 2x2 dithering
  const lut = new Int16Array(32768).fill(-1);
  const bayer = [[-6, 6], [4, -4]];
  const out = new Uint8Array(w * h);

  for (let y = 0; y < h; y++) {
    const by = bayer[y & 1];
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const d = (row + x) * 3;
      const dm = by[x & 1];
      const r = Math.max(0, Math.min(255, rgb[d] + dm));
      const g = Math.max(0, Math.min(255, rgb[d + 1] + dm));
      const b = Math.max(0, Math.min(255, rgb[d + 2] + dm));
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let idx = lut[key];
      if (idx === -1) {
        let best = 0, bestDist = Infinity;
        for (let c = 0; c < count; c++) {
          const dr = r - palette[c * 3];
          const dg = g - palette[c * 3 + 1];
          const db = b - palette[c * 3 + 2];
          const dist = dr * dr * 2 + dg * dg * 4 + db * db;
          if (dist < bestDist) { bestDist = dist; best = c; }
        }
        idx = best;
        lut[key] = idx;
      }
      out[row + x] = idx;
    }
  }
  return out;
}

function lzwEncode(indices, minCodeSize = 8) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  const maxCode = 4096;

  // Trie stored in flat Int32Array: key = (prefix << 8) | suffix via open hash table
  const tableSize = 8192;
  const keys = new Int32Array(tableSize).fill(-1);
  const vals = new Int16Array(tableSize);

  const bytes = [];
  let bitBuf = 0, bitCount = 0;
  function emit(code) {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  }
  function resetTable() {
    keys.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  }

  emit(clearCode);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    let h = ((key * 2654435761) >>> 19) & (tableSize - 1);
    let found = -1;
    while (keys[h] !== -1) {
      if (keys[h] === key) { found = vals[h]; break; }
      h = (h + 1) & (tableSize - 1);
    }
    if (found !== -1) {
      prefix = found;
    } else {
      emit(prefix);
      if (nextCode < maxCode) {
        keys[h] = key;
        vals[h] = nextCode++;
        if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        emit(clearCode);
        resetTable();
      }
      prefix = k;
    }
  }
  emit(prefix);
  emit(eoiCode);
  if (bitCount > 0) bytes.push(bitBuf & 0xff);

  // Split into GIF sub-blocks (max 255 bytes each)
  const blocks = [minCodeSize];
  for (let i = 0; i < bytes.length; i += 255) {
    const slice = bytes.slice(i, i + 255);
    blocks.push(slice.length, ...slice);
  }
  blocks.push(0); // block terminator
  return Buffer.from(blocks);
}

function writePureJsGif(outPath, w, h, fps, framesRgb) {
  const { palette, count } = buildMedianCutPalette(framesRgb[0], 256);
  const delayCs = Math.max(2, Math.round(100 / fps));
  const chunks = [];

  // Header + Logical Screen Descriptor (Global Color Table 256 colors)
  const hdr = Buffer.alloc(13);
  hdr.write('GIF89a', 0, 'ascii');
  hdr.writeUInt16LE(w, 6);
  hdr.writeUInt16LE(h, 8);
  hdr[10] = 0xf7; // GCT flag=1, colorRes=7, sort=0, size=7 (256 colors)
  hdr[11] = 0;
  hdr[12] = 0;
  chunks.push(hdr, Buffer.from(palette));

  // NETSCAPE2.0 Infinite Loop Application Extension
  chunks.push(Buffer.from([0x21, 0xff, 0x0b, 0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30, 0x03, 0x01, 0x00, 0x00, 0x00]));

  for (let f = 0; f < framesRgb.length; f++) {
    const gce = Buffer.alloc(8);
    gce[0] = 0x21; gce[1] = 0xf9; gce[2] = 0x04; gce[3] = 0x04;
    gce.writeUInt16LE(delayCs, 4);
    gce[6] = 0; gce[7] = 0;

    const desc = Buffer.alloc(10);
    desc[0] = 0x2c;
    desc.writeUInt16LE(0, 1); desc.writeUInt16LE(0, 3);
    desc.writeUInt16LE(w, 5); desc.writeUInt16LE(h, 7);
    desc[9] = 0x00;

    const indices = quantizeFrameToIndices(framesRgb[f], w, h, palette, count);
    chunks.push(gce, desc, lzwEncode(indices, 8));
  }

  chunks.push(Buffer.from([0x3b])); // GIF Trailer
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.concat(chunks));
}

// =============================================================================
// 6. FFmpeg Piping Helpers (MP4 & 2-Pass Palette-Optimized HD GIF)
// =============================================================================
async function pipeFramesToFfmpeg(ffmpegArgs, totalFrames, renderFn) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', ffmpegArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-500)}`));
    });

    (async () => {
      try {
        for (let i = 0; i < totalFrames; i++) {
          const frame = Buffer.from(renderFn(i));
          if (!proc.stdin.write(frame)) {
            await new Promise((r) => proc.stdin.once('drain', r));
          }
        }
        proc.stdin.end();
      } catch (err) {
        proc.kill();
        reject(err);
      }
    })();
  });
}

// =============================================================================
// 7. Standalone Self-Contained HTML Bundler (+ Optional WebP) & Manifest
// =============================================================================
function encodeWebpDataUri(fullPath, quality, allowFfmpeg) {
  const q = Math.max(50, Math.min(100, quality || 90));
  const rawBytes = fs.readFileSync(fullPath);
  const tmpOut = path.join(os.tmpdir(), `banana3_webp_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}.webp`);

  try {
    if (hasCwebp()) {
      const res = spawnSync('cwebp', ['-quiet', '-q', String(q), '-alpha_q', '100', fullPath, '-o', tmpOut], { stdio: 'ignore' });
      if (res.status === 0 && fs.existsSync(tmpOut)) {
        const outBuf = fs.readFileSync(tmpOut);
        if (outBuf.length > 0 && outBuf.length < rawBytes.length) {
          return { uri: `data:image/webp;base64,${outBuf.toString('base64')}`, codec: 'webp', bytes: outBuf.length };
        }
      }
    }
    if (allowFfmpeg) {
      const res = spawnSync('ffmpeg', [
        '-v', 'error', '-y', '-i', fullPath,
        '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(q), '-compression_level', '5',
        tmpOut,
      ], { stdio: 'ignore' });
      if (res.status === 0 && fs.existsSync(tmpOut)) {
        const outBuf = fs.readFileSync(tmpOut);
        if (outBuf.length > 0 && outBuf.length < rawBytes.length) {
          return { uri: `data:image/webp;base64,${outBuf.toString('base64')}`, codec: 'webp', bytes: outBuf.length };
        }
      }
    }
  } finally {
    if (fs.existsSync(tmpOut)) {
      try { fs.unlinkSync(tmpOut); } catch (_) {}
    }
  }
  return null;
}

function bundleStandaloneHtml(htmlPath, baseDir, outPath, opts = {}) {
  let html = fs.readFileSync(htmlPath, 'utf8');
  const mimeMap = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
  let webpConverted = 0;

  html = html.replace(/((?:originalSrc|src)\s*:\s*["'])(\.[^"']+)(["'])/g, (match, pre, relPath, post) => {
    const fullPath = path.resolve(baseDir, relPath);
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) return match;
    if (opts.webp) {
      const encoded = encodeWebpDataUri(fullPath, opts.webpQuality || 90, opts.allowFfmpeg);
      if (encoded) {
        webpConverted++;
        return `${pre}${encoded.uri}${post}`;
      }
    }
    const ext = path.extname(fullPath).toLowerCase();
    const mime = mimeMap[ext] || 'image/png';
    const b64 = fs.readFileSync(fullPath).toString('base64');
    return `${pre}data:${mime};base64,${b64}${post}`;
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
  return { outPath, webpConverted };
}

function writeSharedLayersManifest(baseDir, cfg) {
  const manifest = {
    schema: 'banana3-layers/v1',
    title: cfg.title || cfg.pageTitle || '2.5D Scene',
    aspectRatio: cfg.aspectRatio || (16 / 9),
    focalPoint: (cfg.theme && cfg.theme.focalPoint) || cfg.focalPoint || [50, 50],
    original: cfg.originalSrc && !cfg.originalSrc.startsWith('data:') ? cfg.originalSrc : './original.png',
    layers: (cfg.layers || []).map((l, idx) => ({
      id: l.id || `L${idx + 1}`,
      name: l.name || `Layer ${idx + 1}`,
      file: l.src && !l.src.startsWith('data:') ? l.src : `./layers/${l.id || `L${idx + 1}`}.png`,
      role: idx === 0 ? 'background' : 'object',
      depth: l.depth ?? 0.5,
      blurPx: l.blurPx || 0,
      edgeLock: l.edgeLock || [],
      motion: l.motion || null,
    })),
  };
  const dest = path.join(baseDir, 'layers.json');
  fs.writeFileSync(dest, JSON.stringify(manifest, null, 2), 'utf8');
  return dest;
}

function writeWallpaperProjectJson(baseDir, cfg, previewRelPath, opts = {}) {
  const title = cfg.title || cfg.pageTitle || '2.5D Parallax Live Wallpaper';
  const intensity = opts.intensity || (cfg.parallax && cfg.parallax.intensity) || cfg.intensity || 'medium';
  const trajectory = opts.trajectory || cfg.trajectory || 'orbit';
  const amplitude = opts.amplitude ?? (typeof cfg.amplitude === 'number' ? cfg.amplitude : 1.0);
  const speed = opts.speed ?? (typeof cfg.speed === 'number' ? cfg.speed : 1.0);
  const project = {
    title,
    description: 'Interactive 2.5D native RGBA parallax live wallpaper created with banana3-25d-kit.',
    file: 'index.html?wallpaper=1',
    type: 'web',
    preview: previewRelPath || 'original.png',
    general: {
      supportsaudioprocessing: false,
      properties: {
        intensity: {
          order: 1,
          text: '景深档位 / Depth Tier',
          type: 'combo',
          value: intensity,
          options: [
            { label: '低 / Low', value: 'low' },
            { label: '中 / Medium', value: 'medium' },
            { label: '高 / High', value: 'high' },
          ],
        },
        trajectory: {
          order: 2,
          text: '运镜轨迹 / Camera Motion',
          type: 'combo',
          value: trajectory,
          options: [
            { label: '柔和椭圆 / Gentle Orbit', value: 'orbit' },
            { label: '水平滑轨 / Horizontal Pan', value: 'horizontal' },
            { label: '呼吸推拉 / Dolly Breathe', value: 'breathe' },
            { label: '希区柯克变焦 / Dolly Zoom', value: 'dollyZoom' },
            { label: '8 字缓游 / Figure-8', value: 'figure8' },
            { label: '弧形摇移 / Pendulum Arc', value: 'arc' },
            { label: '仅跟随鼠标 / Pointer Only', value: 'still' },
          ],
        },
        amplitude: {
          order: 3,
          text: '晃动幅度 / Amplitude (%)',
          type: 'slider',
          min: 20,
          max: 200,
          value: Math.round(amplitude * 100),
        },
        speed: {
          order: 4,
          text: '运镜速度 / Speed (%)',
          type: 'slider',
          min: 25,
          max: 200,
          value: Math.round(speed * 100),
        },
        autodrift: {
          order: 5,
          text: '自动运镜 / Auto Drift',
          type: 'bool',
          value: cfg.autoDrift !== false,
        },
      },
    },
  };
  const dest = path.join(baseDir, 'project.json');
  fs.writeFileSync(dest, JSON.stringify(project, null, 2), 'utf8');
  return dest;
}

// Pure-JS Standard ZIP Archive Writer (STORE method 0, UTF-8 filenames)
const zipCrcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  zipCrcTable[n] = c >>> 0;
}
function zipCrc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = zipCrcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function writeZipArchive(outPath, entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const crc = zipCrc32(data);

    const lh = Buffer.alloc(30 + nameBuf.length);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(0, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(lh, 30);
    locals.push(lh, data);

    const ch = Buffer.alloc(46 + nameBuf.length);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(0, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    nameBuf.copy(ch, 46);
    centrals.push(ch);

    offset += lh.length + data.length;
  }

  const cdSize = centrals.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.concat([...locals, ...centrals, eocd]));
}

// =============================================================================
// Main CLI Entry
// =============================================================================
async function main() {
  const args = parseArgs(process.argv);
  if (args.help || (!args.inline && !args.mp4 && !args.gif && !args.bundleHtml && !args.wallpaperProject && !args.zip && !args.writeManifest)) {
    console.log([
      'Native Node.js 2.5D media exporter & packager (+ optional ffmpeg/cwebp).',
      '',
      'Usage:',
      '  node export_media.mjs --html <index.html> [--inline [--webp]] [--mp4 out.mp4] [--gif out.gif] [--wallpaper-project] [--zip out.zip]',
      '',
      'Options:',
      '  --inline             Inline local layer PNGs as Base64 data URIs directly into --html',
      '  --webp               Convert inlined layers to lightweight RGBA WebP when cwebp/ffmpeg is available',
      '  --webp-quality N     WebP quality 50..100 (default: 90)',
      '  --write-manifest     Write shared layers.json manifest (compatible with banana3-layer-studio)',
      '  --size WxH           Target MP4 size (e.g. 1920x1080 or 1080x1920)',
      '  --fps N              MP4 frame rate (default: 60)',
      '  --duration S         MP4 loop duration in seconds (default: 10, calm seamless glide)',
      '  --gif-width N        GIF width in pixels (default: 640)',
      '  --gif-fps N          GIF frame rate (default: 18)',
      '  --gif-duration S     GIF loop duration in seconds (default: 6)',
      '  --intensity TIER     Depth tier: low | medium | high',
      '  --trajectory TYPE    Camera motion: orbit | horizontal | breathe | dollyZoom | figure8 | arc',
      '  --amplitude N        Motion amplitude multiplier (0.2 ~ 2.0, default: 1.0)',
      '  --speed N            Speed multiplier when duration is not explicitly set (0.25 ~ 2.0)',
      '  --crf N              H.264 CRF quality (default: 17)',
      '  --no-ffmpeg          Use built-in pure-JS GIF encoder',
    ].join('\n'));
    process.exit(args.help ? 0 : 1);
  }

  const { cfg, baseDir, htmlPath } = loadSceneConfig(args);
  const ffmpegOk = !args.noFfmpeg && hasFfmpeg();
  const motionOpts = {
    intensity: args.intensity,
    trajectory: args.trajectory,
    amplitude: args.amplitude,
    speed: args.speed,
  };
  const effSpeed = Math.max(0.25, args.speed ?? (typeof cfg.speed === 'number' ? cfg.speed : 1.0));
  const report = { ok: true, ffmpeg_used: false, outputs: {} };

  // Infer default artwork aspect ratio
  let ratio = cfg.aspectRatio || (16 / 9);
  if (!cfg.aspectRatio && cfg.layers && cfg.layers[0]) {
    const firstPath = cfg.layers[0].src.startsWith('data:') ? cfg.layers[0].src : path.resolve(baseDir, cfg.layers[0].src);
    const probe = decodeImageRgba(firstPath, ffmpegOk);
    ratio = probe.width / probe.height;
  }

  // 1. Export MP4 Live Wallpaper
  if (args.mp4) {
    if (!ffmpegOk) {
      throw new Error('MP4 export requires ffmpeg in PATH (or use the in-browser video export button).');
    }
    let W, H;
    if (args.size) {
      [W, H] = args.size.toLowerCase().split('x').map(Number);
    } else if (ratio >= 1) {
      W = 1920;
      H = Math.round(W / ratio / 2) * 2;
    } else {
      W = 1080;
      H = Math.round(W / ratio / 2) * 2;
    }
    W = Math.max(64, Math.round(W / 2) * 2);
    H = Math.max(64, Math.round(H / 2) * 2);

    const fps = args.fps || 60;
    const duration = args.duration || Math.max(4, Math.round((10 / effSpeed) * 2) / 2);
    const totalFrames = Math.round(fps * duration);
    const outMp4 = path.resolve(args.mp4);
    fs.mkdirSync(path.dirname(outMp4), { recursive: true });

    const { renderFrame } = createRenderer(cfg, baseDir, W, H, motionOpts, ffmpegOk);
    await pipeFramesToFfmpeg([
      '-y', '-f', 'rawvideo', '-vcodec', 'rawvideo',
      '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', String(args.crf ?? 17),
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outMp4,
    ], totalFrames, (i) => renderFrame(i, totalFrames, duration));

    report.ffmpeg_used = true;
    report.outputs.mp4 = {
      path: outMp4,
      size: [W, H],
      fps,
      duration,
      trajectory: motionOpts.trajectory || cfg.trajectory || 'orbit',
      amplitude: motionOpts.amplitude ?? cfg.amplitude ?? 1.0,
      mb: Number((fs.statSync(outMp4).size / 1024 / 1024).toFixed(2)),
    };
  }

  // 2. Export Seamless-Loop GIF
  if (args.gif) {
    const gw = Math.max(120, Math.round((args.gifWidth || 640) / 2) * 2);
    const gh = Math.max(120, Math.round((gw / ratio) / 2) * 2);
    const gfps = args.gifFps || 18;
    const gdur = args.gifDuration || Math.max(3, Math.round((6 / effSpeed) * 2) / 2);
    const totalFrames = Math.round(gfps * gdur);
    const outGif = path.resolve(args.gif);
    fs.mkdirSync(path.dirname(outGif), { recursive: true });

    const { renderFrame } = createRenderer(cfg, baseDir, gw, gh, motionOpts, ffmpegOk);
    if (ffmpegOk) {
      await pipeFramesToFfmpeg([
        '-y', '-f', 'rawvideo', '-vcodec', 'rawvideo',
        '-pix_fmt', 'rgb24', '-s', `${gw}x${gh}`, '-r', String(gfps), '-i', '-',
        '-vf', 'split[s0][s1];[s0]palettegen=max_colors=256:stats_mode=diff[p];[s1][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle',
        '-loop', '0', outGif,
      ], totalFrames, (i) => renderFrame(i, totalFrames, gdur));
      report.ffmpeg_used = true;
    } else {
      const frames = [];
      for (let i = 0; i < totalFrames; i++) {
        frames.push(new Uint8Array(renderFrame(i, totalFrames, gdur)));
      }
      writePureJsGif(outGif, gw, gh, gfps, frames);
    }

    report.outputs.gif = {
      path: outGif,
      size: [gw, gh],
      fps: gfps,
      duration: gdur,
      encoder: ffmpegOk ? 'ffmpeg-palettegen' : 'pure-js-lzw',
      mb: Number((fs.statSync(outGif).size / 1024 / 1024).toFixed(2)),
    };
  }

  // 3. Inline Layers as Base64 Single-File HTML (in-place --inline or explicit --bundle-html)
  if (args.inline || args.bundleHtml) {
    if (!htmlPath) throw new Error('--inline / --bundle-html requires --html <path/to/index.html>');
    const outHtml = args.bundleHtml ? path.resolve(args.bundleHtml) : htmlPath;
    const bundled = bundleStandaloneHtml(htmlPath, baseDir, outHtml, {
      webp: Boolean(args.webp),
      webpQuality: args.webpQuality || 90,
      allowFfmpeg: ffmpegOk,
    });
    report.outputs.html = {
      path: outHtml,
      inlined_base64: true,
      webp_layers: bundled.webpConverted,
      mb: Number((fs.statSync(outHtml).size / 1024 / 1024).toFixed(2)),
    };
  }

  if (args.writeManifest) {
    report.outputs.layers_manifest = writeSharedLayersManifest(baseDir, cfg);
  }

  // 4. Write Wallpaper Engine project.json
  let projPath = null;
  if (args.wallpaperProject || args.zip) {
    const previewCandidate = fs.existsSync(path.join(baseDir, 'preview.gif'))
      ? 'preview.gif'
      : (args.gif ? path.relative(baseDir, path.resolve(args.gif)) : null);
    projPath = writeWallpaperProjectJson(baseDir, cfg, previewCandidate, motionOpts);
    report.outputs.wallpaper_project = projPath;
  }

  // 5. All-in-One ZIP Archive (Single-file HTML + Wallpaper Engine + Hero if present + GIF + MP4)
  if (args.zip) {
    const outZip = path.resolve(args.zip);
    const zipEntries = [];
    const htmlIsInlined = Boolean(args.inline) || (cfg.layers || []).every((l) => l.src && l.src.startsWith('data:'));
    if (htmlPath && fs.existsSync(htmlPath)) {
      zipEntries.push({ name: 'index.html', data: fs.readFileSync(htmlPath) });
    }
    const heroPath = path.join(baseDir, 'hero.html');
    if (fs.existsSync(heroPath)) {
      zipEntries.push({ name: 'hero.html', data: fs.readFileSync(heroPath) });
    }
    if (projPath && fs.existsSync(projPath)) {
      zipEntries.push({ name: 'project.json', data: fs.readFileSync(projPath) });
    }
    // Include separate layers/ only if index.html still references external files
    if (!htmlIsInlined) {
      for (const layer of (cfg.layers || [])) {
        if (layer.src && !layer.src.startsWith('data:')) {
          const lp = path.resolve(baseDir, layer.src);
          if (fs.existsSync(lp) && fs.statSync(lp).isFile()) {
            zipEntries.push({ name: `layers/${path.basename(lp)}`, data: fs.readFileSync(lp) });
          }
        }
      }
    }
    const previewGifPath = path.join(baseDir, 'preview.gif');
    if (fs.existsSync(previewGifPath)) {
      zipEntries.push({ name: 'preview.gif', data: fs.readFileSync(previewGifPath) });
    } else if (args.gif && fs.existsSync(path.resolve(args.gif))) {
      zipEntries.push({ name: 'preview.gif', data: fs.readFileSync(path.resolve(args.gif)) });
    }
    const seenExports = new Set();
    const addExportFile = (fp) => {
      if (!fp || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) return;
      const name = `exports/${path.basename(fp)}`;
      if (seenExports.has(name) || path.resolve(fp) === outZip) return;
      seenExports.add(name);
      zipEntries.push({ name, data: fs.readFileSync(fp) });
    };
    if (args.gif) addExportFile(path.resolve(args.gif));
    if (args.mp4) addExportFile(path.resolve(args.mp4));
    // Also include existing mp4/gif exports in the output directory if present
    const outDir = path.join(baseDir, 'output');
    if (fs.existsSync(outDir) && fs.statSync(outDir).isDirectory()) {
      for (const f of fs.readdirSync(outDir).sort()) {
        if (/\.(mp4|webm|gif)$/i.test(f)) addExportFile(path.join(outDir, f));
      }
    }
    writeZipArchive(outZip, zipEntries);
    report.outputs.zip = {
      path: outZip,
      files: zipEntries.map((e) => e.name),
      mb: Number((fs.statSync(outZip).size / 1024 / 1024).toFixed(2)),
    };
  }

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err.message }, null, 2));
  process.exit(1);
});
