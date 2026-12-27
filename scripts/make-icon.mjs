// Draws the app icon and writes it as a PNG: the head of a laser, its beam, and the spark where
// the beam lands on a sheet, on an orange tile. It stands for every tool, whatever is made with it.
// Run with: node scripts/make-icon.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const SIZE = 512
const SS = 4 // samples per pixel along each axis

const ORANGE = [255, 138, 61]
const DARK = [27, 20, 14]
const LIGHT = [255, 247, 238]

const MIDDLE = SIZE / 2

function inRoundedRect(x, y, left, top, right, bottom, radius) {
  if (x < left || x > right || y < top || y > bottom) return false
  const cx = Math.min(Math.max(x, left + radius), right - radius)
  const cy = Math.min(Math.max(y, top + radius), bottom - radius)
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2
}

// The head: a body with a slot in it, and a nozzle that narrows towards the work.
const NOZZLE_TOP = 170
const NOZZLE_TIP = 236
function inHead(x, y) {
  if (inRoundedRect(x, y, 170, 62, 342, 178, 26)) return true
  if (y < NOZZLE_TOP || y > NOZZLE_TIP) return false
  return Math.abs(x - MIDDLE) <= 58 - (36 * (y - NOZZLE_TOP)) / (NOZZLE_TIP - NOZZLE_TOP)
}
function inSlot(x, y) {
  return inRoundedRect(x, y, 196, 104, 316, 124, 10)
}

// The sheet under it, and the point on it where the beam lands.
const SPOT_Y = 352
function inSheet(x, y) {
  return inRoundedRect(x, y, 78, 318, 434, 440, 30)
}
function inBeam(x, y) {
  return y >= NOZZLE_TIP - 2 && y <= SPOT_Y && Math.abs(x - MIDDLE) <= 10
}
// The spark: a dot with eight rays around it, each ending in a point. None of them lies along the beam.
const RAYS = 8
const RAY_FROM = 30
const RAY_TO = 78
function inSpark(x, y) {
  const d = Math.hypot(x - MIDDLE, y - SPOT_Y)
  if (d <= 26) return true
  if (d < RAY_FROM || d > RAY_TO) return false
  const angle = Math.atan2(y - SPOT_Y, x - MIDDLE)
  for (let i = 0; i < RAYS; i++) {
    const along = Math.PI / RAYS + (i * 2 * Math.PI) / RAYS
    const off = angle - along
    if (Math.cos(off) > 0 && Math.abs(d * Math.sin(off)) <= 11 * (1 - (d - RAY_FROM) / (RAY_TO - RAY_FROM)) + 1.5) return true
  }
  return false
}

function colourAt(x, y) {
  if (!inRoundedRect(x, y, 16, 16, SIZE - 16, SIZE - 16, 104)) return null
  if (inHead(x, y)) return inSlot(x, y) ? ORANGE : DARK
  if (inBeam(x, y) || inSpark(x, y)) return LIGHT
  return inSheet(x, y) ? DARK : ORANGE
}

const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1))
for (let py = 0; py < SIZE; py++) {
  const row = py * (SIZE * 4 + 1)
  raw[row] = 0 // no filter
  for (let px = 0; px < SIZE; px++) {
    let r = 0
    let g = 0
    let b = 0
    let n = 0
    for (let j = 0; j < SS; j++) {
      for (let i = 0; i < SS; i++) {
        const c = colourAt(px + (i + 0.5) / SS, py + (j + 0.5) / SS)
        if (c) {
          r += c[0]
          g += c[1]
          b += c[2]
          n++
        }
      }
    }
    const o = row + 1 + px * 4
    if (n > 0) {
      raw[o] = Math.round(r / n)
      raw[o + 1] = Math.round(g / n)
      raw[o + 2] = Math.round(b / n)
      raw[o + 3] = Math.round((255 * n) / (SS * SS))
    }
  }
}

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const out = Buffer.alloc(8 + data.length + 4)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), 8 + data.length)
  return out
}

const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8 // bit depth
ihdr[9] = 6 // RGBA

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
])

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
for (const target of ['build/icon.png', 'resources/icon.png']) {
  const file = join(root, target)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, png)
  console.log(`wrote ${target} (${png.length} bytes)`)
}
