import { deflateSync } from 'node:zlib'

/** Test PNGs, built byte by byte so their size and content are exactly what a test needs. */

function crc32(bytes: Uint8Array): number {
  let crc = ~0
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
  }
  return ~crc >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

/** Just a PNG's signature and header, claiming any size: enough to test checks that read only the header. */
export function pngHeaderDataUrl(width: number, height: number): string {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return `data:image/png;base64,${Buffer.concat([signature, chunk('IHDR', header), chunk('IEND', Buffer.alloc(0))]).toString('base64')}`
}

/**
 * An RGBA PNG data URL. `noise` fills it with random pixels, stored without compression: the largest PNG a canvas of
 * that size can produce.
 */
export function pngDataUrl(width: number, height: number, { noise = false } = {}): string {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bits per channel
  header[9] = 6 // RGBA
  const rowBytes = 1 + width * 4
  const pixels = Buffer.alloc(rowBytes * height)
  if (noise) {
    for (let index = 0; index < pixels.length; index++) {
      pixels[index] = index % rowBytes === 0 ? 0 : Math.floor(Math.random() * 256)
    }
  }
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const png = Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(pixels, { level: noise ? 0 : 9 })), chunk('IEND', Buffer.alloc(0))])
  return `data:image/png;base64,${png.toString('base64')}`
}
