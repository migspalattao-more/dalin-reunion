/**
 * Times real batches and watches memory.
 *   npm run build
 *   npm run test:batch -- "C:/path/to/photos" 1 3 4 50 200
 */
import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { inspect, launch, serve, unzip } from './helpers.mjs'

const [folder, ...counts] = process.argv.slice(2)
if (!folder) {
  console.log('Give the folder with your test photos, for example: npm run test:batch -- "C:/photos" 50 200')
  process.exit(1)
}
const run = promisify(execFile)
const all = (await readdir(folder)).filter((f) => /\.(jpe?g|png|hif|heic|heif)$/i.test(f)).map((f) => join(folder, f))
const server = await serve('dist')
let problems = 0

for (const n of counts.length ? counts.map(Number) : [1, 3, 4, 50, 200]) {
  for (const layout of ['Single Photo', '3-Photo Layout']) {
    const browser = await launch()
    const cdp = await browser.newBrowserCDPSession()
    let peak = 0
    let watching = true
    const watch = (async () => {
      while (watching) {
        const ids = (await cdp.send('SystemInfo.getProcessInfo')).processInfo.map((x) => x.id)
        const { stdout } = await run('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum`]).catch(() => ({ stdout: '0' }))
        peak = Math.max(peak, +stdout)
        await new Promise((r) => setTimeout(r, 700))
      }
    })()
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
    page.setDefaultTimeout(280000)
    page.on('crash', () => { problems++; console.log('PAGE CRASHED') })
    await page.addInitScript(() => { delete window.showSaveFilePicker })
    await page.goto(server.url)
    const button = (name) => page.getByRole('button', { name })
    let t = performance.now()
    const lap = () => { const s = ((performance.now() - t) / 1000).toFixed(1); t = performance.now(); return s }
    await page.getByLabel('Choose photos').setInputFiles(all.slice(0, n))
    await button('Continue to Select Layout').and(page.locator(':enabled')).click()
    const load = lap()
    await page.locator('label', { hasText: layout }).first().click()
    if (layout !== 'Single Photo' && n % 3) await page.locator('label', { hasText: 'Repeat a photo' }).click()
    await button('Continue to Upload Border').click()
    for (const c of await page.locator('label', { hasText: 'Opening Ceremony' }).all()) await c.click()
    await button('Continue to Generate Photos').click()
    lap()
    await button(/^Generate All/).click()
    await page.getByRole('heading', { name: '5. Preview Results' }).and(page.locator('.text-4xl')).waitFor()
    const make = lap()
    const failed = await page.getByText(/designs? failed/).count()
    await button('Continue to Download / Share').click()
    const [download] = await Promise.all([page.waitForEvent('download'), button(/^Download All/).click()])
    const path = await download.path()
    const zip = lap()
    const data = await readFile(path)
    const single = data.readUInt32LE(0) !== 0x04034b50
    const pics = single ? [{ data }] : unzip(data)
    const expected = layout === 'Single Photo' ? n : Math.ceil(n / 3)
    const good = pics.length === expected && !failed && pics.every((f) => ['1200x1800', '1800x1200', '600x1800'].includes(((i) => `${i.w}x${i.h}`)(inspect(f.data))))
    if (!good) problems++
    watching = false
    await watch
    console.log(`${good ? 'ok  ' : 'FAIL'} ${String(n).padStart(3)} photos  ${layout.padEnd(14)}  load ${load}s  generate ${make}s  save ${zip}s  ${pics.length} pictures, ${(data.length / 1e6).toFixed(0)} MB  peak browser memory ${(peak / 1e9).toFixed(1)} GB`)
    await browser.close()
  }
}
server.close()
process.exit(problems ? 1 : 0)
