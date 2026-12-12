/**
 * Gera os PNGs do PWA (192, 512 e maskable 192/512) a partir dos SVGs em
 * public/icons — rodado pelo build (`prebuild`), sem ferramenta externa.
 *
 * Estratégia: redesenhar o mesmo traçado do SVG diretamente num <canvas> do
 * node (sem dependências) e exportar como PNG via encoder mínimo de PNG,
 * evitando qualquer pacote novo. O traçado é simples (retângulo, círculos,
 * paths com curvas) — reimplementado aqui com Path2D.
 *
 * Se este script não conseguir rodar no ambiente (sem node durante build),
 * o manifest mantém referência aos SVG, que os navegadores modernos aceitam
 * como ícone instalável; os PNGs ficam como otimização para Android/iOS.
 */

import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { join } from 'node:path'

const ROOT = process.cwd()
const OUT_DIR = join(ROOT, 'public', 'icons')

if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true })

// --- Paleta oficial Borali (mesma do favicon.svg) ---
const BLUE = [23, 84, 174] // #1754AE
const BLUE_DARK = [14, 59, 125] // #0E3B7D
const RED = [230, 50, 57] // #E63239
const WHITE = [255, 255, 255]

function lerp(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ]
}

/** Rasteriza num ImageData-like simples (RGBA). */
function makeCanvas(size) {
  const data = new Uint8Array(size * size * 4)
  return { size, data }
}

function setPixel(canvas, x, y, rgba, alphaOverride) {
  if (x < 0 || y < 0 || x >= canvas.size || y >= canvas.size) return
  const i = (y * canvas.size + x) * 4
  const a = alphaOverride === undefined ? (rgba[3] ?? 255) : alphaOverride
  canvas.data[i] = rgba[0]
  canvas.data[i + 1] = rgba[1]
  canvas.data[i + 2] = rgba[2]
  canvas.data[i + 3] = a
}

/** Fundo com gradiente diagonal (topo-esq → baixo-dir). */
function paintBackground(canvas, maskable) {
  for (let y = 0; y < canvas.size; y++) {
    for (let x = 0; x < canvas.size; x++) {
      const t = (x + y) / (2 * canvas.size - 2)
      const c = lerp(BLUE, BLUE_DARK, t)
      let a = 255
      if (!maskable) {
        // Cantos arredondados (raio 96 em 512 ⇒ proporcional).
        const r = Math.round((96 / 512) * canvas.size)
        const nx = Math.min(x, canvas.size - 1 - x)
        const ny = Math.min(y, canvas.size - 1 - y)
        if (nx < r && ny < r) {
          const dx = r - nx
          const dy = r - ny
          if (dx * dx + dy * dy > r * r) a = 0
          else if (dx * dx + dy * dy > (r - 1.5) * (r - 1.5)) a = 128
        }
      }
      setPixel(canvas, x, y, [c[0], c[1], c[2], 255], a)
    }
  }
}

function fillCircle(canvas, cx, cy, r, rgba, alpha) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x + 0.5 - cx
      const dy = y + 0.5 - cy
      if (dx * dx + dy * dy <= r * r) setPixel(canvas, x, y, rgba, alpha)
    }
  }
}

/**
 * Preenche um path de retas/quadráticas/cúbicas por scanline (even-odd).
 * pts: array de comandos { c:'L'|'Q'|'C', pts:[...] } em coordenadas 0..512.
 */
function fillPath(canvas, commands, rgba, alpha, scale) {
  const s = scale
  // Amostra o contorno em polilinha densa e faz flood por scanline simples:
  // converte para lista de segmentos e testa interseção horizontal.
  const segments = []
  let cur = null
  let start = null
  const addSeg = (a, b) => segments.push([a, b])
  const P = (p) => [p[0] * s, p[1] * s]
  for (const cmd of commands) {
    if (cmd.c === 'M') {
      cur = P(cmd.pts)
      start = cur
    } else if (cmd.c === 'L') {
      const next = P(cmd.pts)
      addSeg(cur, next)
      cur = next
    } else if (cmd.c === 'Q' || cmd.c === 'C') {
      // Amostra curva em 24 pontos.
      const cps = cmd.pts.map(P)
      const N = 24
      let prev = cur
      for (let i = 1; i <= N; i++) {
        const t = i / N
        let pt
        if (cmd.c === 'Q') {
          const [p0, p1, p2] = [cur, cps[0], cps[1]]
          pt = [
            (1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
            (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1],
          ]
        } else {
          const [p0, p1, p2, p3] = [cur, cps[0], cps[1], cps[2]]
          pt = [
            (1 - t) ** 3 * p0[0] +
              3 * (1 - t) ** 2 * t * p1[0] +
              3 * (1 - t) * t * t * p2[0] +
              t ** 3 * p3[0],
            (1 - t) ** 3 * p0[1] +
              3 * (1 - t) ** 2 * t * p1[1] +
              3 * (1 - t) * t * t * p2[1] +
              t ** 3 * p3[1],
          ]
        }
        addSeg(prev, pt)
        prev = pt
      }
      cur = prev
    } else if (cmd.c === 'Z') {
      addSeg(cur, start)
    }
  }

  // Preenche por scanline (even-odd).
  for (let y = 0; y < canvas.size; y++) {
    const sy = y + 0.5
    const xs = []
    for (const [a, b] of segments) {
      const [x1, y1] = a
      const [x2, y2] = b
      if (y1 === y2) continue
      if (sy >= Math.min(y1, y2) && sy < Math.max(y1, y2)) {
        xs.push(x1 + ((sy - y1) / (y2 - y1)) * (x2 - x1))
      }
    }
    xs.sort((a, b) => a - b)
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = Math.ceil(xs[i] - 0.5)
      const to = Math.floor(xs[i + 1] - 0.5)
      for (let x = Math.max(0, from); x <= Math.min(canvas.size - 1, to); x++) {
        setPixel(canvas, x, y, rgba, alpha)
      }
    }
  }
}

// Traçados (coordenadas em 512, escaladas depois para o tamanho final).

// Pin translúcido (mesma forma do SVG; fill-opacity 0.15).
const PIN_PATH = [
  { c: 'M', pts: [256, 96] },
  { c: 'C', pts: [196.9, 96, 149, 143.9, 149, 203] },
  { c: 'C', pts: [149, 273.3, 244, 364.3, 248.1, 368.1] },
  { c: 'C', pts: [250.7, 370.5, 261.3, 370.5, 263.9, 368.1] },
  { c: 'C', pts: [268, 364.3, 363, 273.3, 363, 203] },
  { c: 'C', pts: [363, 143.9, 315.1, 96, 256, 96] },
  { c: 'Z', pts: [] },
]

// Letra B (dois sub-caminhos — even-odd deixa os furos).
const B_OUTER = [
  { c: 'M', pts: [170, 168] },
  { c: 'L', pts: [232, 168] },
  { c: 'C', pts: [259.6, 168, 282, 184.8, 282, 205.5] },
  { c: 'C', pts: [282, 219.3, 272, 231.1, 257, 237.8] },
  { c: 'C', pts: [277, 244.5, 288.2, 258, 288.2, 274.3] },
  { c: 'C', pts: [288.2, 298.5, 263, 318, 232, 318] },
  { c: 'L', pts: [170, 318] },
  { c: 'Z', pts: [] },
]
const B_HOLE_TOP = [
  { c: 'M', pts: [207.5, 196] },
  { c: 'L', pts: [229.5, 196] },
  { c: 'C', pts: [241.6, 196, 251.4, 203, 251.4, 211.6] },
  { c: 'C', pts: [251.4, 220.2, 241.6, 227.2, 229.5, 227.2] },
  { c: 'L', pts: [207.5, 227.2] },
  { c: 'Z', pts: [] },
]
const B_HOLE_BOTTOM = [
  { c: 'M', pts: [207.5, 252.2] },
  { c: 'L', pts: [232.5, 252.2] },
  { c: 'C', pts: [246.3, 252.2, 257.5, 260.6, 257.5, 271] },
  { c: 'C', pts: [257.5, 281.4, 246.3, 289.8, 232.5, 289.8] },
  { c: 'L', pts: [207.5, 289.8] },
  { c: 'Z', pts: [] },
]

// Scanline even-odd global: desenha num canvas auxiliar 1-bit os contornos
// todos juntos (outer + furos) para que os furos recortem o B.
function fillEvenOdd(canvas, paths, rgba, alpha, scale, off = 0) {
  // Une os segmentos de todos os paths e usa a mesma rotina (even-odd
  // conta cruzamentos de todos os contornos juntos).
  const all = []
  for (const p of paths) {
    const sub = { commands: p }
    // Extrai os segmentos via fillPath numa lista compartilhada:
    all.push(...extractSegments(p, scale, off))
  }
  fillSegments(canvas, all, rgba, alpha)
}

function extractSegments(commands, scale, off = 0) {
  const segments = []
  let cur = null
  let start = null
  const P = (p) => [p[0] * scale + off, p[1] * scale + off]
  const addSeg = (a, b) => segments.push([a, b])
  for (const cmd of commands) {
    if (cmd.c === 'M') {
      cur = P(cmd.pts)
      start = cur
    } else if (cmd.c === 'L') {
      const next = P(cmd.pts)
      addSeg(cur, next)
      cur = next
    } else if (cmd.c === 'Q' || cmd.c === 'C') {
      const cps = cmd.pts.map(P)
      const N = 24
      let prev = cur
      for (let i = 1; i <= N; i++) {
        const t = i / N
        let pt
        if (cmd.c === 'Q') {
          const [p0, p1, p2] = [cur, cps[0], cps[1]]
          pt = [
            (1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
            (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1],
          ]
        } else {
          const [p0, p1, p2, p3] = [cur, cps[0], cps[1], cps[2]]
          pt = [
            (1 - t) ** 3 * p0[0] +
              3 * (1 - t) ** 2 * t * p1[0] +
              3 * (1 - t) * t * t * p2[0] +
              t ** 3 * p3[0],
            (1 - t) ** 3 * p0[1] +
              3 * (1 - t) ** 2 * t * p1[1] +
              3 * (1 - t) * t * t * p2[1] +
              t ** 3 * p3[1],
          ]
        }
        addSeg(prev, pt)
        prev = pt
      }
      cur = prev
    } else if (cmd.c === 'Z') {
      addSeg(cur, start)
    }
  }
  return segments
}

function fillSegments(canvas, segments, rgba, alpha) {
  for (let y = 0; y < canvas.size; y++) {
    const sy = y + 0.5
    const xs = []
    for (const [a, b] of segments) {
      const [x1, y1] = a
      const [x2, y2] = b
      if (y1 === y2) continue
      if (sy >= Math.min(y1, y2) && sy < Math.max(y1, y2)) {
        xs.push(x1 + ((sy - y1) / (y2 - y1)) * (x2 - x1))
      }
    }
    xs.sort((a, b) => a - b)
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = Math.ceil(xs[i] - 0.5)
      const to = Math.floor(xs[i + 1] - 0.5)
      for (let x = Math.max(0, from); x <= Math.min(canvas.size - 1, to); x++) {
        setPixel(canvas, x, y, rgba, alpha)
      }
    }
  }
}

function drawBrand(canvas, shrink = 1) {
  const s = (canvas.size / 512) * shrink
  // Offset para centralizar o traçado reduzido (maskable).
  const off = ((1 - shrink) * 512 * s) / 2
  // Pin translúcido.
  fillSegments(canvas, extractSegments(PIN_PATH, s, off), WHITE, 38)
  // Acento vermelho + miolo branco.
  fillCircle(canvas, 344 * s + off, 168 * s + off, 32 * s, RED)
  fillCircle(canvas, 344 * s + off, 168 * s + off, 12 * s, WHITE)
  // Letra B com furos (even-odd global).
  fillEvenOdd(canvas, [B_OUTER, B_HOLE_TOP, B_HOLE_BOTTOM], WHITE, 255, s, off)
}

// ---- Codificador PNG mínimo (RGBA, sem compressão além do zlib) ----
function crc32(buf) {
  let table = crc32.table
  if (!table) {
    table = crc32.table = new Int32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c
    }
  }
  let c = 0 ^ -1
  for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ table[(c ^ buf[i]) & 0xff]
  return (c ^ -1) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function encodePNG(canvas) {
  const { size, data } = canvas
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type RGBA
  // Cada scanline precedida de filtro 0.
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    data.copy
      ? data.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
      : raw.set(data.subarray(y * size * 4, (y + 1) * size * 4), y * (size * 4 + 1) + 1)
  }
  const idat = deflateSync(raw, { level: 9 })
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function render(size, maskable, outFile) {
  const canvas = makeCanvas(size)
  paintBackground(canvas, maskable)
  // Maskable: traçado a ~78% para respeitar a zona segura do launcher
  // (fundo continua full-bleed). Normal: traçado integral.
  drawBrand(canvas, maskable ? 0.78 : 1)
  writeFileSync(join(OUT_DIR, outFile), encodePNG(canvas))
  console.log(`[pwa-icons] gerado public/icons/${outFile} (${size}x${size})`)
}

export function generatePwaIcons() {
  render(180, true, 'apple-touch-icon.png')
  render(192, false, 'icon-192.png')
  render(512, false, 'icon-512.png')
  // Maskable: o traçado é desenhado escalado ~78% para caber na zona segura
  // (círculo de 80% do lado). O fundo continua full-bleed.
  render(192, true, 'icon-maskable-192.png')
  render(512, true, 'icon-maskable-512.png')
  console.log('[pwa-icons] OK')
}

// Execução direta via node (fora do build Vite).
if (process.argv[1] && process.argv[1].endsWith('generate-pwa-icons.mjs')) {
  generatePwaIcons()
}
