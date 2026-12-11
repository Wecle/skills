#!/usr/bin/env node
/**
 * Native Node.js image & RGBA layer inspector, cleaner & utility pipeline for banana3-25d-kit.
 * Built with Node.js standard modules (fs, path, zlib, child_process).
 *
 * Usage:
 *   node check_layers.mjs --image path/to/source.png [--auto-crop] [--out path/to/cropped.png]
 *   node check_layers.mjs --layers-dir path/to/task/layers [--clean] [--alpha-threshold 14] [--bleed-rgb 12,18,28]
 *   node check_layers.mjs --split-sprites path/to/L4.png --out-dir path/to/sprites [--min-area 400] [--gap 6]
 *   node check_layers.mjs --split-flanks path/to/L4.png --out-dir path/to/layers [--split-x 704]
 *   node check_layers.mjs --check-contrast path/to/L1.png --region 0.05,0.58,0.46,0.32 --fg "#f8fafc"
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';

const SUPPORTED_RATIOS = {
  '16:9': 16 / 9,
  '3:2': 3 / 2,
  '4:3': 4 / 3,
  '1:1': 1.0,
  '3:4': 3 / 4,
  '2:3': 2 / 3,
  '9:16': 9 / 16,
};

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const COLOR_TYPE_INFO = {
  0: { name: 'Grayscale', channels: 1, hasAlpha: false },
  2: { name: 'RGB', channels: 3, hasAlpha: false },
  3: { name: 'Indexed', channels: 1, hasAlpha: false },
  4: { name: 'LA', channels: 2, hasAlpha: true },
  6: { name: 'RGBA', channels: 4, hasAlpha: true },
};

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}

const LIN_LUT = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function nearestAspectRatio(width, height) {
  const ratio = width / height;
  let best = '16:9';
  let minDiff = Infinity;
  for (const [label, val] of Object.entries(SUPPORTED_RATIOS)) {
    const diff = Math.abs(val - ratio);
    if (diff < minDiff) {
      minDiff = diff;
      best = label;
    }
  }
  return best;
}

function orientationFromSize(width, height) {
  if (width > height * 1.1) return 'landscape';
  if (height > width * 1.1) return 'portrait';
  return 'square';
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function hasFfmpeg() {
  return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
}

// =============================================================================
// 1. Pure Node.js PNG RGBA Decoder & Lossless Encoder (+ ffmpeg decode fallback)
// =============================================================================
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

  if (interlace !== 0 || (bitDepth !== 8 && bitDepth !== 16)) return null;
  const info = COLOR_TYPE_INFO[colorType];
  if (!info || !info.channels) return null;

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bps = bitDepth === 16 ? 2 : 1;
  const bpp = info.channels * bps;
  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) return null;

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
      else if (filter === 4) v = (x + paethPredictor(a, b, c)) & 0xff;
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

  return {
    width,
    height,
    data: rgba,
    colorType,
    bitDepth,
    hasAlphaChannel: info.hasAlpha || Boolean(trns),
    mode: info.name + (trns && !info.hasAlpha ? '+tRNS' : ''),
  };
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const crcVal = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crcVal, 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(rgba, width, height) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const dstOff = y * (stride + 1);
    const srcOff = y * stride;
    raw[dstOff] = 1; // Sub filter for strong lossless PNG compression
    for (let i = 0; i < stride; i++) {
      const cur = rgba[srcOff + i];
      const left = i >= 4 ? rgba[srcOff + i - 4] : 0;
      raw[dstOff + 1 + i] = (cur - left) & 0xff;
    }
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    PNG_SIG,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function decodeAnyImageRgba(filePath) {
  const buf = fs.readFileSync(filePath);
  const png = decodePngRgba(buf);
  if (png) return png;

  if (!hasFfmpeg()) return null;
  const probe = spawnSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', filePath,
  ], { encoding: 'utf8' });
  if (probe.status !== 0) return null;
  const [w, h] = probe.stdout.trim().split('x').map(Number);
  if (!w || !h) return null;
  const dec = spawnSync('ffmpeg', [
    '-v', 'error', '-i', filePath, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-',
  ], { maxBuffer: w * h * 4 + 2 * 1024 * 1024 });
  if (dec.status !== 0) return null;
  return {
    width: w,
    height: h,
    data: new Uint8Array(dec.stdout.buffer, dec.stdout.byteOffset, w * h * 4),
    hasAlphaChannel: false,
    mode: 'RGBA(decoded)',
  };
}

// =============================================================================
// 2. Fast Header + Pixel Inspection (PNG / JPEG / WebP)
// =============================================================================
function analyzeAlphaAndEdges(rgba, width, height) {
  const total = width * height;
  let alpha0 = 0, faintHaze = 0, semi = 0, opaque = 0;
  let bL = 0, bR = 0, bT = 0, bB = 0;
  const edgeStrip = 4;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const a = rgba[(row + x) * 4 + 3];
      if (a === 0) alpha0++;
      else if (a === 255) opaque++;
      else {
        semi++;
        if (a < 14) faintHaze++;
      }
      if (a > 180) {
        if (x < edgeStrip) bL++;
        if (x >= width - edgeStrip) bR++;
        if (y < edgeStrip) bT++;
        if (y >= height - edgeStrip) bB++;
      }
    }
  }

  const edgeLocks = [];
  if (bL / (height * edgeStrip) > 0.06) edgeLocks.push('left');
  if (bR / (height * edgeStrip) > 0.06) edgeLocks.push('right');
  if (bT / (width * edgeStrip) > 0.06) edgeLocks.push('top');
  if (bB / (width * edgeStrip) > 0.06) edgeLocks.push('bottom');

  return {
    alpha0_pct: Number(((alpha0 / total) * 100).toFixed(2)),
    faint_haze_pct: Number(((faintHaze / total) * 100).toFixed(3)),
    semi_pct: Number(((semi / total) * 100).toFixed(2)),
    opaque_pct: Number(((opaque / total) * 100).toFixed(2)),
    edge_locks: edgeLocks,
  };
}

function inspectPng(buf) {
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
  const decoded = decodePngRgba(buf);
  if (decoded) {
    const result = {
      format: 'PNG',
      width: decoded.width,
      height: decoded.height,
      aspect_ratio: nearestAspectRatio(decoded.width, decoded.height),
      orientation: orientationFromSize(decoded.width, decoded.height),
      mode: decoded.mode,
      bit_depth: decoded.bitDepth,
      has_alpha_channel: decoded.hasAlphaChannel,
    };
    if (!decoded.hasAlphaChannel) {
      return { ...result, alpha0_pct: 0, faint_haze_pct: 0, semi_pct: 0, opaque_pct: 100, edge_locks: [] };
    }
    return { ...result, ...analyzeAlphaAndEdges(decoded.data, decoded.width, decoded.height) };
  }

  // Fallback header-only parse for interlaced PNG
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  const info = COLOR_TYPE_INFO[colorType] || { name: `Unknown(${colorType})`, hasAlpha: false };
  return {
    format: 'PNG',
    width,
    height,
    aspect_ratio: nearestAspectRatio(width, height),
    orientation: orientationFromSize(width, height),
    mode: info.name,
    bit_depth: bitDepth,
    has_alpha_channel: info.hasAlpha,
    alpha0_pct: null,
    faint_haze_pct: null,
    semi_pct: null,
    opaque_pct: null,
    edge_locks: [],
    pixel_scan_note: 'Interlaced or non-standard PNG: header checked only.',
  };
}

function inspectJpeg(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) { offset++; continue; }
    const marker = buf[offset + 1];
    offset += 2;
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const len = buf.readUInt16BE(offset);
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && offset + 7 < buf.length) {
      const height = buf.readUInt16BE(offset + 3);
      const width = buf.readUInt16BE(offset + 5);
      return {
        format: 'JPEG',
        width,
        height,
        aspect_ratio: nearestAspectRatio(width, height),
        orientation: orientationFromSize(width, height),
        mode: 'RGB',
        has_alpha_channel: false,
        alpha0_pct: 0,
        faint_haze_pct: 0,
        semi_pct: 0,
        opaque_pct: 100,
        edge_locks: [],
      };
    }
    offset += len;
  }
  return null;
}

function inspectWebp(buf) {
  if (
    buf.length < 30 ||
    buf.toString('ascii', 0, 4) !== 'RIFF' ||
    buf.toString('ascii', 8, 12) !== 'WEBP'
  ) return null;

  const chunk = buf.toString('ascii', 12, 16);
  let width = 0, height = 0, hasAlpha = false;
  if (chunk === 'VP8X' && buf.length >= 30) {
    hasAlpha = Boolean(buf[20] & 0x10);
    width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
  } else if (chunk === 'VP8 ' && buf.length >= 30) {
    width = buf.readUInt16LE(26) & 0x3fff;
    height = buf.readUInt16LE(28) & 0x3fff;
  } else if (chunk === 'VP8L' && buf.length >= 25) {
    const bits = buf.readUInt32LE(21);
    width = (bits & 0x3fff) + 1;
    height = ((bits >> 14) & 0x3fff) + 1;
    hasAlpha = Boolean((bits >> 28) & 1);
  } else return null;

  return {
    format: 'WEBP',
    width,
    height,
    aspect_ratio: nearestAspectRatio(width, height),
    orientation: orientationFromSize(width, height),
    mode: hasAlpha ? 'RGBA' : 'RGB',
    has_alpha_channel: hasAlpha,
    alpha0_pct: null,
    faint_haze_pct: null,
    semi_pct: null,
    opaque_pct: null,
    edge_locks: [],
    pixel_scan_note: 'WebP header inspected.',
  };
}

function inspectImageFile(filePath) {
  const buf = fs.readFileSync(filePath);
  const info = inspectPng(buf) || inspectJpeg(buf) || inspectWebp(buf);
  if (!info) throw new Error(`Unsupported or unrecognized image format: ${filePath}`);
  return {
    file: path.basename(filePath),
    path: path.resolve(filePath),
    bytes: buf.length,
    ...info,
  };
}

// =============================================================================
// 3. Auto Solid Border Detection & Cropping (Letterbox / Pillarbox Trimmer)
// =============================================================================
function detectSolidBorders(rgba, width, height) {
  const maxXCrop = Math.floor(width * 0.35);
  const maxYCrop = Math.floor(height * 0.35);

  function lineStats(isRow, idx) {
    const len = isRow ? width : height;
    const step = Math.max(1, Math.floor(len / 240));
    let sr = 0, sg = 0, sb = 0, n = 0;
    for (let k = 0; k < len; k += step) {
      const p = (isRow ? (idx * width + k) : (k * width + idx)) * 4;
      sr += rgba[p]; sg += rgba[p + 1]; sb += rgba[p + 2]; n++;
    }
    const mr = sr / n, mg = sg / n, mb = sb / n;
    let outlier = 0;
    for (let k = 0; k < len; k += step) {
      const p = (isRow ? (idx * width + k) : (k * width + idx)) * 4;
      const dist = Math.abs(rgba[p] - mr) + Math.abs(rgba[p + 1] - mg) + Math.abs(rgba[p + 2] - mb);
      if (dist > 22) outlier++;
    }
    return { mr, mg, mb, uniform: (outlier / n) <= 0.03 };
  }

  function isNeutralBarColor(r, g, b) {
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const maxCh = Math.max(r, g, b);
    const minCh = Math.min(r, g, b);
    return luma < 20 || luma > 238 || (maxCh - minCh <= 10);
  }

  function scanSide(isRow, start, dir, maxSpan) {
    const ref = lineStats(isRow, start);
    if (!ref.uniform || !isNeutralBarColor(ref.mr, ref.mg, ref.mb)) return 0;
    let count = 0;
    for (let s = 0; s < maxSpan; s++) {
      const idx = start + s * dir;
      const cur = lineStats(isRow, idx);
      const diff = Math.abs(cur.mr - ref.mr) + Math.abs(cur.mg - ref.mg) + Math.abs(cur.mb - ref.mb);
      if (!cur.uniform || diff > 24) break;
      count++;
    }
    return count >= 4 ? count : 0;
  }

  const top = scanSide(true, 0, 1, maxYCrop);
  const bottom = scanSide(true, height - 1, -1, maxYCrop);
  const left = scanSide(false, 0, 1, maxXCrop);
  const right = scanSide(false, width - 1, -1, maxXCrop);

  return {
    top,
    right,
    bottom,
    left,
    has_borders: (top + right + bottom + left) > 0,
    cropped_size: [width - left - right, height - top - bottom],
  };
}

function cropRgba(rgba, width, height, crop) {
  const newW = width - crop.left - crop.right;
  const newH = height - crop.top - crop.bottom;
  const out = new Uint8Array(newW * newH * 4);
  for (let y = 0; y < newH; y++) {
    const srcStart = ((y + crop.top) * width + crop.left) * 4;
    out.set(rgba.subarray(srcStart, srcStart + newW * 4), y * newW * 4);
  }
  return { width: newW, height: newH, data: out };
}

// =============================================================================
// 4. RGBA Cleanup: Alpha < 14 Haze Removal, Speckle Pruning & Dark Edge Bleed
// =============================================================================
function boxSum2d(mask, width, height, radius) {
  const pad = radius + 1;
  const pw = width + 2 * radius + 2;
  const ph = height + 2 * radius + 2;
  const csum = new Int32Array(pw * ph);

  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const dst = (y + pad) * pw;
    const prev = (y + pad - 1) * pw;
    for (let x = 0; x < width; x++) {
      rowSum += mask[y * width + x];
      csum[dst + x + pad] = csum[prev + x + pad] + rowSum;
    }
    for (let x = width; x < width + radius; x++) {
      csum[dst + x + pad] = csum[prev + x + pad] + rowSum;
    }
  }
  for (let y = height; y < height + radius; y++) {
    const dst = (y + pad) * pw;
    csum.copyWithin(dst, dst - pw, dst);
  }

  const win = 2 * radius + 1;
  const out = new Int32Array(width * height);
  for (let y = 0; y < height; y++) {
    const r1 = (y + win) * pw;
    const r0 = y * pw;
    for (let x = 0; x < width; x++) {
      out[y * width + x] = csum[r1 + x + win] - csum[r0 + x + win] - csum[r1 + x] + csum[r0 + x];
    }
  }
  return out;
}

function estimateDarkBleedRgb(l1FilePath) {
  const decoded = decodeAnyImageRgba(l1FilePath);
  if (!decoded) return [12, 18, 28];
  const { data, width, height } = decoded;
  const samples = [];
  const step = Math.max(1, Math.floor((width * height) / 4000));
  for (let i = 0; i < width * height; i += step) {
    const p = i * 4;
    const luma = 0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2];
    samples.push([luma, data[p], data[p + 1], data[p + 2]]);
  }
  samples.sort((a, b) => a[0] - b[0]);
  const pick = samples[Math.floor(samples.length * 0.15)] || [20, 12, 18, 28];
  return [pick[1], pick[2], pick[3]];
}

function cleanRgbaFile(filePath, { alphaThreshold = 14, windowRadius = 10, minNeighbors = 36, bleedRgb = [12, 18, 28] } = {}) {
  const buf = fs.readFileSync(filePath);
  const decoded = decodePngRgba(buf);
  if (!decoded || !decoded.hasAlphaChannel) {
    return { cleaned: false, reason: 'not_rgba_png' };
  }
  const { width, height, data } = decoded;
  const total = width * height;
  const mask = new Uint8Array(total);
  let hazeRemoved = 0;
  let specklesRemoved = 0;

  // Step 1: clear faint semi-transparent haze (alpha < alphaThreshold)
  for (let i = 0; i < total; i++) {
    const a = data[i * 4 + 3];
    if (a > 0 && a < alphaThreshold) {
      data[i * 4 + 3] = 0;
      hazeRemoved++;
    }
    mask[i] = data[i * 4 + 3] >= alphaThreshold ? 1 : 0;
  }

  // Step 2: prune isolated stray noise speckles
  const scaledMinNeighbors = Math.max(12, Math.round(minNeighbors * Math.min(1.4, (width * height) / (1280 * 720))));
  const neighbors = boxSum2d(mask, width, height, windowRadius);
  const [br, bg, bb] = bleedRgb;
  let bleedFilled = 0;

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    if (data[idx + 3] > 0 && neighbors[i] < scaledMinNeighbors) {
      data[idx + 3] = 0;
      specklesRemoved++;
    }
    if (data[idx + 3] === 0) {
      data[idx] = br;
      data[idx + 1] = bg;
      data[idx + 2] = bb;
      bleedFilled++;
    }
  }

  fs.writeFileSync(filePath, encodePngRgba(data, width, height));
  return {
    cleaned: true,
    haze_removed_px: hazeRemoved,
    speckles_removed_px: specklesRemoved,
    bleed_filled_px: bleedFilled,
    bleed_rgb: bleedRgb,
  };
}

// =============================================================================
// 5. Connected-Component Sprite Splitter & Symmetrical Flank Splitter
// =============================================================================
function splitConnectedSprites(filePath, outDir, { minArea = 400, gap = 6, alphaThreshold = 20, bleedRgb = [12, 18, 28] } = {}) {
  const decoded = decodeAnyImageRgba(filePath);
  if (!decoded) throw new Error(`Unable to decode RGBA image: ${filePath}`);
  const { width, height, data } = decoded;
  const total = width * height;

  // Build binary foreground mask + optional gap dilation so tiny internal gaps don't fragment one object
  const rawMask = new Uint8Array(total);
  for (let i = 0; i < total; i++) rawMask[i] = data[i * 4 + 3] >= alphaThreshold ? 1 : 0;

  let connMask = rawMask;
  if (gap > 0) {
    const dilated = new Uint8Array(total);
    const sums = boxSum2d(rawMask, width, height, gap);
    for (let i = 0; i < total; i++) dilated[i] = sums[i] > 0 ? 1 : 0;
    connMask = dilated;
  }

  const labels = new Int32Array(total);
  const queue = new Int32Array(total);
  const comps = [];
  let nextLabel = 1;

  for (let i = 0; i < total; i++) {
    if (!connMask[i] || labels[i] !== 0) continue;
    const curLabel = nextLabel++;
    let head = 0, tail = 0;
    queue[tail++] = i;
    labels[i] = curLabel;

    let rawArea = 0;
    let minX = width, minY = height, maxX = -1, maxY = -1;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;
      if (rawMask[idx]) {
        rawArea++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (x > 0 && connMask[idx - 1] && labels[idx - 1] === 0) { labels[idx - 1] = curLabel; queue[tail++] = idx - 1; }
      if (x + 1 < width && connMask[idx + 1] && labels[idx + 1] === 0) { labels[idx + 1] = curLabel; queue[tail++] = idx + 1; }
      if (y > 0 && connMask[idx - width] && labels[idx - width] === 0) { labels[idx - width] = curLabel; queue[tail++] = idx - width; }
      if (y + 1 < height && connMask[idx + width] && labels[idx + width] === 0) { labels[idx + width] = curLabel; queue[tail++] = idx + width; }
    }

    if (rawArea >= minArea && maxX >= minX) {
      comps.push({ label: curLabel, area: rawArea, minX, minY, maxX, maxY });
    }
  }

  comps.sort((a, b) => b.area - a.area);
  fs.mkdirSync(outDir, { recursive: true });
  const baseName = path.basename(filePath, path.extname(filePath));
  const [br, bg, bb] = bleedRgb;
  const manifest = [];

  comps.forEach((comp, idx) => {
    const outBuf = new Uint8Array(total * 4);
    for (let i = 0; i < total; i++) {
      const p = i * 4;
      if (labels[i] === comp.label && data[p + 3] > 0) {
        outBuf[p] = data[p];
        outBuf[p + 1] = data[p + 1];
        outBuf[p + 2] = data[p + 2];
        outBuf[p + 3] = data[p + 3];
      } else {
        outBuf[p] = br;
        outBuf[p + 1] = bg;
        outBuf[p + 2] = bb;
        outBuf[p + 3] = 0;
      }
    }
    const fileName = `${baseName}_sprite_${idx + 1}.png`;
    const outPath = path.join(outDir, fileName);
    fs.writeFileSync(outPath, encodePngRgba(outBuf, width, height));
    manifest.push({
      id: `${baseName}_S${idx + 1}`,
      file: fileName,
      path: path.resolve(outPath),
      area_px: comp.area,
      bbox: [comp.minX, comp.minY, comp.maxX - comp.minX + 1, comp.maxY - comp.minY + 1],
      center_pct: [
        Number((((comp.minX + comp.maxX) * 0.5 / width) * 100).toFixed(1)),
        Number((((comp.minY + comp.maxY) * 0.5 / height) * 100).toFixed(1)),
      ],
    });
  });

  const manifestPath = path.join(outDir, `${baseName}_sprites.json`);
  fs.writeFileSync(manifestPath, JSON.stringify({ source: path.basename(filePath), size: [width, height], sprites: manifest }, null, 2));
  return { ok: true, count: manifest.length, manifest: path.resolve(manifestPath), sprites: manifest };
}

function splitFlanks(filePath, outDir, { splitX = null, bleedRgb = [12, 18, 28] } = {}) {
  const decoded = decodeAnyImageRgba(filePath);
  if (!decoded) throw new Error(`Unable to decode RGBA image: ${filePath}`);
  const { width, height, data } = decoded;
  const mid = splitX ? Math.max(1, Math.min(width - 1, splitX)) : Math.floor(width / 2);
  const leftBuf = new Uint8Array(data);
  const rightBuf = new Uint8Array(data);
  const [br, bg, bb] = bleedRgb;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = mid; x < width; x++) {
      const p = (row + x) * 4;
      leftBuf[p] = br; leftBuf[p + 1] = bg; leftBuf[p + 2] = bb; leftBuf[p + 3] = 0;
    }
    for (let x = 0; x < mid; x++) {
      const p = (row + x) * 4;
      rightBuf[p] = br; rightBuf[p + 1] = bg; rightBuf[p + 2] = bb; rightBuf[p + 3] = 0;
    }
  }

  fs.mkdirSync(outDir, { recursive: true });
  const baseName = path.basename(filePath, path.extname(filePath));
  const leftPath = path.join(outDir, `${baseName}_left.png`);
  const rightPath = path.join(outDir, `${baseName}_right.png`);
  fs.writeFileSync(leftPath, encodePngRgba(leftBuf, width, height));
  fs.writeFileSync(rightPath, encodePngRgba(rightBuf, width, height));
  return {
    ok: true,
    split_x: mid,
    size: [width, height],
    left: path.resolve(leftPath),
    right: path.resolve(rightPath),
  };
}

// =============================================================================
// 6. WCAG Pixel-Contrast Auditor (Hero Typography Readability QA)
// =============================================================================
function parseHexColor(hex) {
  const m = String(hex || '#f8fafc').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return [248, 250, 252];
  let h = m[1];
  if (h.length === 3) h = h.replace(/(.)/g, '$1$1');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbLuma(r, g, b) {
  return 0.2126 * LIN_LUT[r] + 0.7152 * LIN_LUT[g] + 0.0722 * LIN_LUT[b];
}

function wcagRatio(l1, l2) {
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function checkContrast(filePath, regionStr, fgHex, minRatio = 4.5) {
  const decoded = decodeAnyImageRgba(filePath);
  if (!decoded) throw new Error(`Unable to decode image for contrast check: ${filePath}`);
  const { width, height, data } = decoded;
  const parts = (regionStr || '0.05,0.58,0.46,0.32').split(',').map(Number);
  if (parts.length !== 4 || parts.some((v) => !Number.isFinite(v))) {
    throw new Error(`Invalid --region "${regionStr}". Expected x,y,w,h (0..1 fractions or pixels).`);
  }
  const isNorm = parts.every((v) => v >= 0 && v <= 1);
  const rx = Math.max(0, Math.min(width - 1, Math.round(isNorm ? parts[0] * width : parts[0])));
  const ry = Math.max(0, Math.min(height - 1, Math.round(isNorm ? parts[1] * height : parts[1])));
  const rw = Math.max(1, Math.min(width - rx, Math.round(isNorm ? parts[2] * width : parts[2])));
  const rh = Math.max(1, Math.min(height - ry, Math.round(isNorm ? parts[3] * height : parts[3])));

  const [fr, fg, fb] = parseHexColor(fgHex);
  const fgLuma = rgbLuma(fr, fg, fb);
  const ratios = [];
  const lumas = [];
  const stepX = Math.max(1, Math.floor(rw / 80));
  const stepY = Math.max(1, Math.floor(rh / 60));

  for (let y = ry; y < ry + rh; y += stepY) {
    for (let x = rx; x < rx + rw; x += stepX) {
      const p = (y * width + x) * 4;
      const bgL = rgbLuma(data[p], data[p + 1], data[p + 2]);
      lumas.push(bgL);
      ratios.push(wcagRatio(fgLuma, bgL));
    }
  }
  ratios.sort((a, b) => a - b);
  const meanL = lumas.reduce((s, v) => s + v, 0) / Math.max(1, lumas.length);
  const stdL = Math.sqrt(lumas.reduce((s, v) => s + (v - meanL) ** 2, 0) / Math.max(1, lumas.length));
  const p10 = ratios[Math.floor(ratios.length * 0.1)] || 1;
  const median = ratios[Math.floor(ratios.length * 0.5)] || 1;
  const minR = ratios[0] || 1;

  return {
    ok: median >= minRatio,
    fg_hex: fgHex || '#f8fafc',
    region_px: [rx, ry, rw, rh],
    min_ratio: Number(minR.toFixed(2)),
    p10_ratio: Number(p10.toFixed(2)),
    median_ratio: Number(median.toFixed(2)),
    bg_luma_mean: Number(meanL.toFixed(3)),
    bg_clutter_std: Number(stdL.toFixed(3)),
    pass_aa_large: median >= 3.0,
    pass_aa_normal: median >= 4.5,
    recommendation:
      median >= 4.5 && stdL < 0.16
        ? 'Natural contrast is strong; minimal or no scrim needed.'
        : median >= 3.0
          ? 'Display headline passes AA Large; use a gentle directional scrim for subtitle/body readability.'
          : 'Low text contrast in this region; shift hero layout to darker negative space or enable a stronger directional scrim.',
  };
}

// =============================================================================
// CLI Argument Parser & Entrypoint
// =============================================================================
function naturalLayerSort(a, b) {
  const ma = path.basename(a).match(/(\d+)/);
  const mb = path.basename(b).match(/(\d+)/);
  const na = ma ? Number(ma[1]) : 999;
  const nb = mb ? Number(mb[1]) : 999;
  if (na !== nb) return na - nb;
  return a.localeCompare(b);
}

function parseRgbArg(str) {
  if (!str) return null;
  const arr = str.split(',').map((s) => Math.max(0, Math.min(255, Number(s.trim()))));
  return arr.length === 3 && arr.every(Number.isFinite) ? arr : null;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--image' && argv[i + 1]) out.image = argv[++i];
    else if (arg === '--auto-crop') out.autoCrop = true;
    else if (arg === '--out' && argv[i + 1]) out.out = argv[++i];
    else if (arg === '--layers-dir' && argv[i + 1]) out.layersDir = argv[++i];
    else if (arg === '--clean') out.clean = true;
    else if (arg === '--alpha-threshold' && argv[i + 1]) out.alphaThreshold = Number(argv[++i]);
    else if (arg === '--min-neighbors' && argv[i + 1]) out.minNeighbors = Number(argv[++i]);
    else if (arg === '--bleed-rgb' && argv[i + 1]) out.bleedRgb = parseRgbArg(argv[++i]);
    else if (arg === '--split-sprites' && argv[i + 1]) out.splitSprites = argv[++i];
    else if (arg === '--split-flanks' && argv[i + 1]) out.splitFlanks = argv[++i];
    else if (arg === '--split-x' && argv[i + 1]) out.splitX = Number(argv[++i]);
    else if (arg === '--out-dir' && argv[i + 1]) out.outDir = argv[++i];
    else if (arg === '--min-area' && argv[i + 1]) out.minArea = Number(argv[++i]);
    else if (arg === '--gap' && argv[i + 1]) out.gap = Number(argv[++i]);
    else if (arg === '--check-contrast' && argv[i + 1]) out.checkContrast = argv[++i];
    else if (arg === '--region' && argv[i + 1]) out.region = argv[++i];
    else if (arg === '--fg' && argv[i + 1]) out.fg = argv[++i];
    else if (arg === '--min-ratio' && argv[i + 1]) out.minRatio = Number(argv[++i]);
    else if (arg === '--help' || arg === '-h') out.help = true;
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help || (!args.image && !args.layersDir && !args.splitSprites && !args.splitFlanks && !args.checkContrast)) {
    console.log([
      'Native Node.js image & RGBA layer inspector, cleaner & splitter.',
      '',
      'Usage:',
      '  node check_layers.mjs --image <path> [--auto-crop] [--out <cropped.png>]',
      '  node check_layers.mjs --layers-dir <dir> [--clean] [--alpha-threshold 14] [--bleed-rgb r,g,b]',
      '  node check_layers.mjs --split-sprites <L4.png> --out-dir <dir> [--min-area 400] [--gap 6]',
      '  node check_layers.mjs --split-flanks <L4.png> --out-dir <dir> [--split-x px]',
      '  node check_layers.mjs --check-contrast <L1.png> --region x,y,w,h --fg "#f8fafc"',
    ].join('\n'));
    process.exit(args.help ? 0 : 1);
  }

  // Mode A: Single Image Inspect (+ Solid Border Detection & Optional Auto-Crop)
  if (args.image) {
    const imgPath = path.resolve(args.image);
    const meta = inspectImageFile(imgPath);
    const decoded = decodeAnyImageRgba(imgPath);
    let borders = null;
    let croppedOut = null;

    if (decoded) {
      borders = detectSolidBorders(decoded.data, decoded.width, decoded.height);
      if (args.autoCrop && borders.has_borders) {
        const cropped = cropRgba(decoded.data, decoded.width, decoded.height, borders);
        const dest = args.out
          ? path.resolve(args.out)
          : path.join(path.dirname(imgPath), `${path.basename(imgPath, path.extname(imgPath))}_cropped.png`);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, encodePngRgba(cropped.data, cropped.width, cropped.height));
        croppedOut = {
          path: dest,
          width: cropped.width,
          height: cropped.height,
          aspect_ratio: nearestAspectRatio(cropped.width, cropped.height),
          orientation: orientationFromSize(cropped.width, cropped.height),
        };
      }
    }

    const effOrientation = croppedOut ? croppedOut.orientation : meta.orientation;
    const recommendedMode =
      effOrientation === 'landscape'
        ? 'hero_or_desktop_preview'
        : effOrientation === 'portrait'
          ? 'mobile_lockscreen_or_card_preview'
          : 'card_or_preview';

    console.log(JSON.stringify({
      ok: true,
      ...meta,
      detected_borders: borders,
      cropped_output: croppedOut,
      recommended_mode: recommendedMode,
    }, null, 2));
    return;
  }

  // Mode B: Connected-Component Sprite Splitter
  if (args.splitSprites) {
    const outDir = path.resolve(args.outDir || path.join(path.dirname(args.splitSprites), 'sprites'));
    const res = splitConnectedSprites(path.resolve(args.splitSprites), outDir, {
      minArea: args.minArea ?? 400,
      gap: args.gap ?? 6,
      alphaThreshold: args.alphaThreshold ?? 20,
      bleedRgb: args.bleedRgb || [12, 18, 28],
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  // Mode C: Symmetrical Flank Splitter (Left/Right Doorway Pillars)
  if (args.splitFlanks) {
    const outDir = path.resolve(args.outDir || path.dirname(args.splitFlanks));
    const res = splitFlanks(path.resolve(args.splitFlanks), outDir, {
      splitX: args.splitX || null,
      bleedRgb: args.bleedRgb || [12, 18, 28],
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  // Mode D: WCAG Pixel-Contrast Audit
  if (args.checkContrast) {
    const res = checkContrast(path.resolve(args.checkContrast), args.region, args.fg || '#f8fafc', args.minRatio ?? 4.5);
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  // Mode E: Layers Directory QA (+ Optional --clean RGBA Halo & Haze Purification)
  const dir = path.resolve(args.layersDir);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    console.error(JSON.stringify({ ok: false, error: `Directory not found: ${dir}` }, null, 2));
    process.exit(1);
  }

  const exts = new Set(['.png', '.jpg', '.jpeg', '.webp']);
  const files = fs
    .readdirSync(dir)
    .filter((f) => exts.has(path.extname(f).toLowerCase()))
    .sort(naturalLayerSort)
    .map((f) => path.join(dir, f));

  if (files.length === 0) {
    console.error(JSON.stringify({ ok: false, error: `No image files found in ${dir}` }, null, 2));
    process.exit(1);
  }

  const bleedRgb = args.bleedRgb || estimateDarkBleedRgb(files[0]);
  const layers = [];
  let baseWidth = null, baseHeight = null, allOk = true;

  files.forEach((fp, idx) => {
    let cleanupReport = null;
    if (args.clean && idx > 0 && path.extname(fp).toLowerCase() === '.png') {
      cleanupReport = cleanRgbaFile(fp, {
        alphaThreshold: args.alphaThreshold ?? 14,
        minNeighbors: args.minNeighbors ?? 36,
        bleedRgb,
      });
    }

    const info = inspectImageFile(fp);
    if (baseWidth === null) {
      baseWidth = info.width;
      baseHeight = info.height;
    }

    const warnings = [];
    if (info.width !== baseWidth || info.height !== baseHeight) {
      warnings.push(
        `Size mismatch (${info.width}x${info.height} vs L1 ${baseWidth}x${baseHeight}). CSS object-fit will align only if aspect ratios match.`
      );
    }
    if (idx === 0) {
      if (info.alpha0_pct !== null && info.alpha0_pct > 0.5) {
        warnings.push(
          `Background plate L1 has ${info.alpha0_pct}% transparent pixels — parallax shift may expose empty gaps. Re-inpaint as opaque background.`
        );
      }
    } else {
      if (!info.has_alpha_channel) {
        warnings.push('No alpha channel! Re-extract with true RGBA transparency (never use green screen).');
      } else if (info.alpha0_pct !== null && info.alpha0_pct < 1.0) {
        warnings.push(
          `Only ${info.alpha0_pct}% transparent pixels — likely opaque solid background instead of isolated RGBA layer.`
        );
      } else if (!args.clean && info.faint_haze_pct !== null && info.faint_haze_pct > 0.25) {
        warnings.push(
          `Detected ${info.faint_haze_pct}% faint alpha (<14) fringe pixels — run with --clean to remove halo haze and apply dark edge bleed.`
        );
      }
    }

    if (warnings.length > 0) allOk = false;
    layers.push({
      index: idx + 1,
      file: info.file,
      format: info.format,
      size: [info.width, info.height],
      aspect_ratio: info.aspect_ratio,
      mode: info.mode,
      has_alpha: info.has_alpha_channel,
      alpha0_pct: info.alpha0_pct,
      faint_haze_pct: info.faint_haze_pct,
      semi_pct: info.semi_pct,
      opaque_pct: info.opaque_pct,
      edge_locks: idx === 0 ? [] : info.edge_locks,
      cleanup: cleanupReport,
      warnings,
    });
  });

  console.log(JSON.stringify({
    ok: allOk,
    cleaned: Boolean(args.clean),
    bleed_rgb: bleedRgb,
    layer_count: layers.length,
    base_size: [baseWidth, baseHeight],
    aspect_ratio: nearestAspectRatio(baseWidth, baseHeight),
    layers,
  }, null, 2));
}

main();
