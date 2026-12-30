import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { chromium } from 'playwright-core'

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }

/** Serves a build folder on a free port. */
export function serve(dir) {
  return new Promise((ok) => {
    const server = createServer(async (req, res) => {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^[\\/]+/, '') || 'index.html'
      try {
        const body = await readFile(join(dir, path))
        res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body)
      } catch {
        res.writeHead(404).end()
      }
    })
    server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections(); server.close() } }))
  })
}

export const launch = (channel = 'chrome', args = []) => chromium.launch({ channel, headless: true, args })

export function buildWith(env, outDir) {
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'], { env: { ...process.env, ...env }, stdio: 'inherit' })
    p.on('exit', (c) => (c ? no(new Error('build failed')) : ok()))
  })
}

/** Lists the files in an uncompressed ZIP. */
export function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  let at = buf.readUInt32LE(end + 16)
  const out = []
  for (let i = buf.readUInt16LE(end + 10); i > 0; i--) {
    const [size, n, e, c, start] = [buf.readUInt32LE(at + 24), buf.readUInt16LE(at + 28), buf.readUInt16LE(at + 30), buf.readUInt16LE(at + 32), buf.readUInt32LE(at + 42)]
    const from = start + 30 + buf.readUInt16LE(start + 26) + buf.readUInt16LE(start + 28)
    out.push({ name: buf.toString('utf8', at + 46, at + 46 + n), data: buf.subarray(from, from + size) })
    at += 46 + n + e + c
  }
  return out
}

/** Real pixel size, format and print density of a picture. */
export function inspect(b) {
  if (b[0] === 0x89) return { type: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20), dpi: Math.round(b.readUInt32BE(b.indexOf('pHYs') + 4) * 0.0254) }
  const dpi = b.readUInt16BE(14)
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return { type: 'jpg', w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5), dpi }
}

/** Makes test photos in the browser: a white circle on color, so stretching is easy to measure. */
export async function photos(page, list) {
  const made = await page.evaluate(async (specs) => {
    const out = []
    for (const [i, s] of specs.entries()) {
      const c = new OffscreenCanvas(s.w, s.h)
      const x = c.getContext('2d')
      x.fillStyle = `hsl(${(i * 47) % 360} 60% 35%)`
      x.fillRect(0, 0, s.w, s.h)
      x.fillStyle = '#fff'
      x.beginPath()
      x.arc(s.w / 2, s.h / 2, Math.min(s.w, s.h) * 0.25, 0, 7)
      x.fill()
      const b = new Uint8Array(await (await c.convertToBlob({ type: s.name.endsWith('png') ? 'image/png' : 'image/jpeg', quality: 0.9 })).arrayBuffer())
      out.push(b.toBase64 ? b.toBase64() : btoa(b.reduce((t, v) => t + String.fromCharCode(v), '')))
    }
    return out
  }, list)
  return list.map((s, i) => ({ name: s.name, mimeType: '', buffer: Buffer.from(made[i], 'base64') }))
}
export const jpgs = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ name: `DSCF${String(from + i).padStart(4, '0')}.JPG`, w: (from + i) % 4 ? 900 : 600, h: (from + i) % 4 ? 600 : 900 }))
