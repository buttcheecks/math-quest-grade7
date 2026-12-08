import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const outDir = join(import.meta.dir, '..', 'src', 'client', 'icons');
mkdirSync(outDir, { recursive: true });

type RGB = [number, number, number];

const BG_TOP: RGB = [0x1b, 0x2a, 0x56];
const BG_BOTTOM: RGB = [0x07, 0x0a, 0x13];
const GOLD_STOPS: Array<[number, RGB]> = [
  [0, [0xff, 0xe2, 0x9a]],
  [0.55, [0xf0, 0xc1, 0x5c]],
  [1, [0xa8, 0x69, 0x1c]],
];
const TEAL: RGB = [0x55, 0xe0, 0xc0];

const OUTER_HEX: Array<[number, number]> = [
  [32, 6],
  [54, 19],
  [54, 45],
  [32, 58],
  [10, 45],
  [10, 19],
];
const INNER_HEX: Array<[number, number]> = [
  [32, 14],
  [46, 22.7],
  [46, 39.3],
  [32, 48],
  [18, 39.3],
  [18, 22.7],
];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function mix(a: RGB, b: RGB, t: number): RGB {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function goldAt(x: number, y: number): RGB {
  const t = clamp((x + y - 16) / 86, 0, 1);
  for (let i = 1; i < GOLD_STOPS.length; i += 1) {
    const [prevT, prevColor] = GOLD_STOPS[i - 1]!;
    const [nextT, nextColor] = GOLD_STOPS[i]!;
    if (t <= nextT) return mix(prevColor, nextColor, (t - prevT) / (nextT - prevT));
  }
  return GOLD_STOPS[GOLD_STOPS.length - 1]![1];
}

function pointInConvexPolygon(x: number, y: number, verts: Array<[number, number]>): boolean {
  let sign = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const [x1, y1] = verts[i]!;
    const [x2, y2] = verts[(i + 1) % verts.length]!;
    const cross = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
    if (cross === 0) continue;
    const current = cross > 0 ? 1 : -1;
    if (sign === 0) sign = current;
    else if (sign !== current) return false;
  }
  return true;
}

function distanceToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : clamp(((px - x1) * dx + (py - y1) * dy) / lengthSq, 0, 1);
  const nx = x1 + t * dx;
  const ny = y1 + t * dy;
  return Math.hypot(px - nx, py - ny);
}

function distanceToPolygon(x: number, y: number, verts: Array<[number, number]>): number {
  let best = Infinity;
  for (let i = 0; i < verts.length; i += 1) {
    const [x1, y1] = verts[i]!;
    const [x2, y2] = verts[(i + 1) % verts.length]!;
    best = Math.min(best, distanceToSegment(x, y, x1, y1, x2, y2));
  }
  return best;
}

function inRoundedRect(x: number, y: number, width: number, height: number, radius: number): boolean {
  const cx = clamp(x, radius, width - radius);
  const cy = clamp(y, radius, height - radius);
  return Math.hypot(x - cx, y - cy) <= radius;
}

const SEGMENTS: Array<[number, number, number, number]> = [
  [23, 24, 41, 24],
  [23, 40, 41, 40],
  [32, 24, 32, 42],
];

function sampleColor(
  x: number,
  y: number,
  maskable: boolean,
): { color: RGB; alpha: number } | null {
  const scale = maskable ? 0.78 : 1;
  const lx = 32 + (x - 32) / scale;
  const ly = 32 + (y - 32) / scale;

  const insideBackground = maskable || inRoundedRect(x, y, 64, 64, 15);
  if (!insideBackground) return null;

  const bgT = clamp(y / 64, 0, 1);
  let color = mix(BG_TOP, BG_BOTTOM, bgT);

  if (pointInConvexPolygon(lx, ly, INNER_HEX)) {
    color = mix(color, goldAt(lx, ly), 0.09);
  }

  let goldAlpha = 0;
  if (distanceToPolygon(lx, ly, OUTER_HEX) <= 1.3) goldAlpha = 1;
  for (const [x1, y1, x2, y2] of SEGMENTS) {
    if (distanceToSegment(lx, ly, x1, y1, x2, y2) <= 1.55) {
      goldAlpha = 1;
      break;
    }
  }
  if (goldAlpha > 0) color = mix(color, goldAt(lx, ly), goldAlpha);

  if (Math.hypot(lx - 32, ly - 32) <= 3.3) color = TEAL;

  return { color, alpha: 1 };
}

function renderIcon(size: number, maskable: boolean): Buffer {
  const samples = 4;
  const pixel = Buffer.alloc(size * size * 4);
  const div = samples * samples;

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let sumA = 0;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const x = ((px + (sx + 0.5) / samples) / size) * 64;
          const y = ((py + (sy + 0.5) / samples) / size) * 64;
          const sample = sampleColor(x, y, maskable);
          if (!sample) continue;
          sumA += sample.alpha;
          sumR += sample.color[0] * sample.alpha;
          sumG += sample.color[1] * sample.alpha;
          sumB += sample.color[2] * sample.alpha;
        }
      }
      const offset = (py * size + px) * 4;
      if (sumA > 0) {
        pixel[offset] = Math.round(sumR / sumA);
        pixel[offset + 1] = Math.round(sumG / sumA);
        pixel[offset + 2] = Math.round(sumB / sumA);
        pixel[offset + 3] = Math.round((sumA / div) * 255);
      }
    }
  }
  return pixel;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width: number, height: number, rgba: Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const targets: Array<{ name: string; size: number; maskable: boolean }> = [
  { name: 'icon-180.png', size: 180, maskable: false },
  { name: 'icon-192.png', size: 192, maskable: false },
  { name: 'icon-512.png', size: 512, maskable: false },
  { name: 'icon-maskable-512.png', size: 512, maskable: true },
];

for (const target of targets) {
  const png = encodePng(target.size, target.size, renderIcon(target.size, target.maskable));
  writeFileSync(join(outDir, target.name), png);
  console.log(`wrote icons/${target.name} (${(png.length / 1024).toFixed(1)} kB)`);
}
