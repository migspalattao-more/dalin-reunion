import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** Writes a small service worker that stores every built file, so the app opens offline. */
function offline(): Plugin {
  return {
    name: 'offline-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html')
      files.push('index.html', 'icon.svg')
      const hash = createHash('sha256').update(files.join('|'))
      const html = bundle['index.html']
      if (html?.type === 'asset') hash.update(html.source)
      const source = readFileSync('src/service-worker.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), offline()],
  worker: { format: 'es' },
  build: { target: 'chrome120', chunkSizeWarningLimit: 3000 },
})
