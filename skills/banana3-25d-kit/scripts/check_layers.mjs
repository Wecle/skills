#!/usr/bin/env node
/**
 * Native Node.js image & RGBA layer inspector for banana3-25d-kit.
 * Built with Node.js standard modules (fs, path, zlib).
 *
 * Usage:
 *   node check_layers.mjs --image path/to/source.png
 *   node check_layers.mjs --layers-dir path/to/task/layers
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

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

function inspectPng(buf) {
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    return null;
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let hasTrns = false;
  let trnsChunk = null;
  const idatChunks = [];

  let offset = 8;
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buf.length) break;

    if (type === 'IHDR' && length >= 13) {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
      interlace = buf[dataStart + 12];
    } else if (type === 'tRNS') {
      hasTrns = true;
      trnsChunk = buf.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4; // skip CRC
  }

  const info = COLOR_TYPE_INFO[colorType] || { name: `Unknown(${colorType})`, channels: 0, hasAlpha: false };
  const result = {
    format: 'PNG',
    width,
    height,
    aspect_ratio: nearestAspectRatio(width, height),
    orientation: orientationFromSize(width, height),
    mode: info.name + (hasTrns && !info.hasAlpha ? '+tRNS' : ''),
    bit_depth: bitDepth,
    has_alpha_channel: info.hasAlpha || hasTrns,
    alpha0_pct: null,
    semi_pct: null,
    opaque_pct: null,
    pixel_scan_note: null,
  };

  if (!result.has_alpha_channel) {
    result.alpha0_pct = 0;
    result.semi_pct = 0;
    result.opaque_pct = 100;
    return result;
  }

  // Decode non-interlaced 8-bit/16-bit RGBA, LA, or 8-bit Indexed+tRNS to get exact alpha percentages.
  if (interlace !== 0) {
    result.pixel_scan_note = 'Interlaced PNG: alpha channel present in header, pixel scan skipped.';
    return result;
  }

  const canDecodeDirectAlpha = (colorType === 6 || colorType === 4) && (bitDepth === 8 || bitDepth === 16);
  const canDecodeIndexedTrns = colorType === 3 && bitDepth === 8 && trnsChunk !== null;

  if (!canDecodeDirectAlpha && !canDecodeIndexedTrns) {
    result.pixel_scan_note = `Skipped pixel scan for colorType=${colorType}, bitDepth=${bitDepth}.`;
    return result;
  }

  try {
    const raw = zlib.inflateSync(Buffer.concat(idatChunks));
    const bytesPerSample = bitDepth === 16 ? 2 : 1;
    const bpp = info.channels * bytesPerSample;
    const stride = width * bpp;
    const expectedLen = height * (stride + 1);
    if (raw.length < expectedLen) {
      result.pixel_scan_note = 'Truncated IDAT payload.';
      return result;
    }

    let prevRow = new Uint8Array(stride);
    let currRow = new Uint8Array(stride);
    let alpha0 = 0;
    let semi = 0;
    let opaque = 0;
    const total = width * height;
    const maxAlpha = bitDepth === 16 ? 65535 : 255;

    for (let y = 0; y < height; y++) {
      const rowOffset = y * (stride + 1);
      const filter = raw[rowOffset];

      for (let i = 0; i < stride; i++) {
        const x = raw[rowOffset + 1 + i];
        const a = i >= bpp ? currRow[i - bpp] : 0;
        const b = prevRow[i];
        const c = i >= bpp ? prevRow[i - bpp] : 0;

        let val;
        if (filter === 0) val = x;
        else if (filter === 1) val = (x + a) & 0xff;
        else if (filter === 2) val = (x + b) & 0xff;
        else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
        else if (filter === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
        else throw new Error(`Unsupported PNG filter ${filter}`);

        currRow[i] = val;
      }

      if (canDecodeDirectAlpha) {
        const alphaOffset = (info.channels - 1) * bytesPerSample;
        if (bitDepth === 8) {
          for (let px = 0; px < width; px++) {
            const av = currRow[px * bpp + alphaOffset];
            if (av === 0) alpha0++;
            else if (av === 255) opaque++;
            else semi++;
          }
        } else {
          for (let px = 0; px < width; px++) {
            const idx = px * bpp + alphaOffset;
            const av = (currRow[idx] << 8) | currRow[idx + 1];
            if (av === 0) alpha0++;
            else if (av === maxAlpha) opaque++;
            else semi++;
          }
        }
      } else if (canDecodeIndexedTrns) {
        for (let px = 0; px < width; px++) {
          const paletteIdx = currRow[px];
          const av = paletteIdx < trnsChunk.length ? trnsChunk[paletteIdx] : 255;
          if (av === 0) alpha0++;
          else if (av === 255) opaque++;
          else semi++;
        }
      }

      const tmp = prevRow;
      prevRow = currRow;
      currRow = tmp;
    }

    result.alpha0_pct = Number(((alpha0 / total) * 100).toFixed(2));
    result.semi_pct = Number(((semi / total) * 100).toFixed(2));
    result.opaque_pct = Number(((opaque / total) * 100).toFixed(2));
  } catch (err) {
    result.pixel_scan_note = `Pixel scan error: ${err.message}`;
  }

  return result;
}

function inspectJpeg(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buf[offset + 1];
    offset += 2;
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const len = buf.readUInt16BE(offset);
    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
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
        semi_pct: 0,
        opaque_pct: 100,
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
  ) {
    return null;
  }
  const chunk = buf.toString('ascii', 12, 16);
  let width = 0;
  let height = 0;
  let hasAlpha = false;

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
  } else {
    return null;
  }

  return {
    format: 'WEBP',
    width,
    height,
    aspect_ratio: nearestAspectRatio(width, height),
    orientation: orientationFromSize(width, height),
    mode: hasAlpha ? 'RGBA' : 'RGB',
    has_alpha_channel: hasAlpha,
    alpha0_pct: null,
    semi_pct: null,
    opaque_pct: null,
    pixel_scan_note: 'WebP header inspected (pixel alpha scan is PNG-only).',
  };
}

function inspectImageFile(filePath) {
  const buf = fs.readFileSync(filePath);
  const info = inspectPng(buf) || inspectJpeg(buf) || inspectWebp(buf);
  if (!info) {
    throw new Error(`Unsupported or unrecognized image format: ${filePath}`);
  }
  return {
    file: path.basename(filePath),
    path: path.resolve(filePath),
    bytes: buf.length,
    ...info,
  };
}

function naturalLayerSort(a, b) {
  const ma = path.basename(a).match(/(\d+)/);
  const mb = path.basename(b).match(/(\d+)/);
  const na = ma ? Number(ma[1]) : 999;
  const nb = mb ? Number(mb[1]) : 999;
  if (na !== nb) return na - nb;
  return a.localeCompare(b);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--image' && argv[i + 1]) out.image = argv[++i];
    else if (arg === '--layers-dir' && argv[i + 1]) out.layersDir = argv[++i];
    else if (arg === '--help' || arg === '-h') out.help = true;
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help || (!args.image && !args.layersDir)) {
    console.log(
      [
        'Native Node.js image & RGBA layer checker.',
        '',
        'Usage:',
        '  node check_layers.mjs --image <path/to/image>',
        '  node check_layers.mjs --layers-dir <path/to/layers>',
      ].join('\n')
    );
    process.exit(args.help ? 0 : 1);
  }

  if (args.image) {
    const meta = inspectImageFile(args.image);
    const recommendedMode = meta.orientation === 'landscape' ? 'hero_or_preview' : 'preview_or_mobile_hero';
    console.log(JSON.stringify({ ok: true, ...meta, recommended_mode: recommendedMode }, null, 2));
    return;
  }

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

  const layers = [];
  let baseWidth = null;
  let baseHeight = null;
  let allOk = true;

  files.forEach((fp, idx) => {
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
      semi_pct: info.semi_pct,
      opaque_pct: info.opaque_pct,
      warnings,
    });
  });

  console.log(
    JSON.stringify(
      {
        ok: allOk,
        layer_count: layers.length,
        base_size: [baseWidth, baseHeight],
        aspect_ratio: nearestAspectRatio(baseWidth, baseHeight),
        layers,
      },
      null,
      2
    )
  );
}

main();
