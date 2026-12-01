// Genera los íconos PNG de la PWA (mismo dibujo que public/icon.svg) sin dependencias externas.
// Uso: node scripts/make-icons.mjs
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const TEAL = [15, 118, 110, 255]
const WHITE = [255, 255, 255, 255]
const CLEAR = [0, 0, 0, 0]

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function png(size, paint) {
  const stride = size * 4 + 1
  const raw = Buffer.alloc(size * stride)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const color = paint((x + 0.5) / size, (y + 0.5) / size)
      raw.set(color, y * stride + 1 + x * 4)
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // bits por canal
  header[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const inRect = (u, v, x, y, w, h) => u >= x && u < x + w && v >= y && v < y + h

// Coordenadas en una cuadrícula de 64, igual que el SVG.
function ticket(u, v) {
  const [x, y] = [u * 64, v * 64]
  if (inRect(x, y, 24, 21, 16, 3) || inRect(x, y, 24, 29, 16, 3) || inRect(x, y, 24, 37, 11, 4)) {
    return TEAL
  }
  if (inRect(x, y, 19, 13, 26, 38)) return WHITE
  return null
}

function roundedSquare(u, v) {
  const r = 13 / 64
  const cx = Math.min(Math.max(u, r), 1 - r)
  const cy = Math.min(Math.max(v, r), 1 - r)
  return (u - cx) ** 2 + (v - cy) ** 2 <= r * r
}

const icon = (u, v) => ticket(u, v) ?? (roundedSquare(u, v) ? TEAL : CLEAR)
// Versión "maskable": fondo completo; el dibujo cabe en la zona segura del 80 %.
const maskable = (u, v) => ticket(u, v) ?? TEAL

const out = new URL('../public/', import.meta.url)
writeFileSync(new URL('icon-192.png', out), png(192, icon))
writeFileSync(new URL('icon-512.png', out), png(512, icon))
writeFileSync(new URL('icon-512-maskable.png', out), png(512, maskable))
console.log('Íconos generados en public/')
