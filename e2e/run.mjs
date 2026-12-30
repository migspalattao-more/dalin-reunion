/** Browser tests for the whole workflow. Google is simulated; nothing leaves this computer. */
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildWith, inspect, jpgs, launch, photos, serve, unzip } from './helpers.mjs'

const out = await mkdtemp(join(tmpdir(), 'photobooth-'))
// One after the other: Vite allows a single build of a project at a time.
await buildWith({ VITE_GOOGLE_CLIENT_ID: '' }, join(out, 'plain'))
await buildWith({ VITE_GOOGLE_CLIENT_ID: 'test-id' }, join(out, 'drive'))
const plain = await serve(join(out, 'plain'))
const withDrive = await serve(join(out, 'drive'))
const browsers = { chrome: await launch('chrome'), edge: await launch('msedge') }

const btn = (p, name) => p.getByRole('button', { name })
const card = (p, text) => p.locator('label', { hasText: text }).first()
const camera = { name: 'camera.HIF', mimeType: '', buffer: await readFile('e2e/fixtures/camera.HIF') }
const add = async (p, files) => p.getByLabel('Choose photos').setInputFiles(files)
async function saved(p, action) {
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), action()])
  return { name: d.suggestedFilename(), data: await readFile(await d.path()) }
}
async function choose(p, layout, border = 'Champions Night', size) {
  await btn(p, 'Continue to Select Layout').click()
  await card(p, layout).click()
  if (size) await p.locator('label', { hasText: size }).last().click()
  return async () => {
    await btn(p, 'Continue to Upload Border').click()
    for (const c of await p.locator('label', { hasText: border }).all()) await c.click()
    await btn(p, 'Continue to Generate Photos').click()
    await btn(p, /^Generate All/).click()
    await p.getByRole('heading', { name: '5. Preview Results' }).waitFor()
    await btn(p, 'Continue to Download / Share').waitFor()
  }
}
/** Size of the white circle in an exported picture. Equal width and height means no stretching. */
const circle = (p, data, box) => p.evaluate(async ([b64, o]) => {
  const bmp = await createImageBitmap(await (await fetch(`data:image/*;base64,${b64}`)).blob())
  const x = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d')
  x.drawImage(bmp, 0, 0)
  const cx = Math.round(o.x + o.w / 2), cy = Math.round(o.y + o.h / 2)
  const run = (px) => { let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > 225 && px[i + 1] > 225 && px[i + 2] > 225) n++; return n }
  return { w: run(x.getImageData(o.x, cy, o.w, 1).data), h: run(x.getImageData(cx, o.y, 1, o.h).data) }
}, [data.toString('base64'), box])

const tests = {
  async 'single photos, formats and every download type'(p) {
    const files = await photos(p, [...jpgs(4), { name: 'art.png', w: 800, h: 600 }])
    await add(p, [...files, camera, { name: 'broken.jpg', mimeType: '', buffer: Buffer.from('nope'.repeat(99)) }, { name: 'DSCF0001.RAF', mimeType: '', buffer: Buffer.from('raw') }, { name: 'clip.MOV', mimeType: '', buffer: Buffer.from('mov') }])
    await p.getByText('2 files skipped').waitFor()
    await p.getByText('1 photo could not be opened').waitFor()
    assert.equal(await btn(p, /^Generate All/).count(), 0)
    await p.getByText('Before you can generate').waitFor()
    // On the Track has nothing hanging over the photo, so the circle can be measured cleanly.
    await (await choose(p, 'Single Photo', 'On the Track'))()
    await p.getByText('6 of 7 photos used, 1 could not be opened, 2 files skipped').waitFor()

    const one = await saved(p, () => btn(p, 'Download design 1').click())
    assert.equal(one.name, 'Dalin-Family-Reunion-001.jpg')
    assert.equal(inspect(one.data).type, 'jpg')

    await p.getByLabel('Select design 2').check()
    await p.getByLabel('Select design 3').check()
    const two = unzip((await saved(p, () => btn(p, 'Download Selected (2)').click())).data)
    assert.deepEqual(two.map((f) => f.name), ['Dalin-Family-Reunion-002.jpg', 'Dalin-Family-Reunion-003.jpg'])

    await btn(p, 'Exclude design 2').click()
    await btn(p, 'Continue to Download / Share').click()
    assert.equal(await p.getByText('Google Drive', { exact: true }).count(), 0, 'Drive is hidden without a Client ID')
    const all = await saved(p, () => btn(p, /^Download All \(5 pictures/).click())
    assert.match(all.name, /^Dalin-Family-Reunion-\d{4}-\d\d-\d\d\.zip$/)
    const pics = unzip(all.data)
    assert.equal(pics.length, 5)
    assert.ok(!pics.some((f) => f.name.includes('002')))
    for (const f of pics) {
      const i = inspect(f.data)
      assert.equal(i.type, 'jpg')
      assert.equal(i.dpi, 300)
      const portrait = i.w === 1200
      assert.deepEqual([i.w, i.h], portrait ? [1200, 1800] : [1800, 1200])
      const c = await circle(p, f.data, portrait ? { x: 75, y: 330, w: 1050, h: 1285 } : { x: 90, y: 60, w: 1620, h: 905 })
      assert.ok(c.w > 200 && Math.abs(c.w - c.h) <= 2, `not stretched: ${JSON.stringify(c)}`)
    }
    await card(p, 'Same as original').click()
    await p.getByText('browsers cannot reliably save HEIF').waitFor()
    const same = unzip((await saved(p, () => btn(p, /^Download All/).click())).data)
    assert.deepEqual(same.map((f) => inspect(f.data).type).sort(), ['jpg', 'jpg', 'jpg', 'jpg', 'png'])
    for (const f of same) assert.ok(f.name.endsWith(inspect(f.data).type))
    assert.equal(inspect(same.find((f) => f.name.endsWith('png')).data).dpi, 300)
  },

  async 'groups, leftovers, swaps, out of date and new batch'(p) {
    await add(p, await photos(p, [...jpgs(7), { name: 'z.png', w: 600, h: 600 }]))
    const go = await choose(p, '3-Photo Layout', 'On the Track', '6×4 in')
    await p.getByText('2 photos are left over').waitFor()
    assert.ok(await btn(p, 'Continue to Upload Border').isDisabled())
    await card(p, 'Make Single Photo designs').click()
    // Swap by dragging, between group 1 and group 2.
    await p.getByRole('button', { name: 'DSCF0001.JPG' }).dragTo(p.getByRole('button', { name: 'DSCF0004.JPG' }))
    assert.match(await p.locator('ol li', { hasText: 'Group 1' }).locator('img').first().getAttribute('alt'), /DSCF0004/)
    await go()
    await p.getByText('All 8 photos used.').waitFor()
    assert.equal(await p.getByRole('button', { name: /^Enlarge design/ }).count(), 4)

    // Exchange a photo with another design. Only those two are remade.
    const before = await p.locator('img[alt^="Design "]').evaluateAll((l) => l.map((i) => i.src))
    await btn(p, 'Enlarge design 1').click()
    await btn(p, 'Move, zoom or swap photos').click()
    await btn(p, 'Swap photo').click()
    await p.locator('dialog').getByTitle('DSCF0005.JPG').click()
    await p.getByText('Design 2 will get the photo you replaced').waitFor()
    await btn(p, 'Save changes').click()
    await p.locator('dialog').getByRole('button', { name: 'Download' }).and(p.locator(':enabled')).waitFor()
    await btn(p, 'Close').click()
    await p.getByText('All 8 photos used.').waitFor()
    await p.waitForFunction((b) => [...document.querySelectorAll('img[alt^="Design "]')].filter((im, i) => im.src !== b[i]).length === 2, before)

    // Changing an input keeps the old results and marks them.
    await btn(p, 'Edit Upload Photos').click()
    await btn(p, 'Rotate DSCF0002.JPG').click()
    await btn(p, 'Edit Preview Results').or(btn(p, 'Open Preview Results')).click()
    await p.getByText('Out of date.').waitFor()
    assert.equal(await p.getByRole('button', { name: /^Enlarge design/ }).count(), 4)
    await btn(p, 'Generate Again').click()
    await btn(p, /^Generate Again \(4\)/).click()
    await p.locator('dialog').getByRole('button', { name: 'Generate Again' }).click()
    await btn(p, 'Continue to Download / Share').waitFor()
    assert.equal(await p.getByText('Out of date').count(), 0)

    // Look applies to the whole batch.
    await btn(p, 'Black & White').click()
    await p.waitForFunction(() => !document.querySelector('[role=progressbar]'))
    const grey = await saved(p, () => btn(p, 'Download design 1').click())
    const spread = await p.evaluate(async (b64) => {
      const b = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob())
      const x = new OffscreenCanvas(b.width, b.height).getContext('2d')
      x.drawImage(b, 0, 0)
      const d = x.getImageData(120, 120, 60, 60).data
      return Math.max(...d.filter((_, i) => i % 4 === 0).map((r, i) => Math.abs(r - d[i * 4 + 1])))
    }, grey.data.toString('base64'))
    assert.ok(spread < 6)

    await btn(p, 'Continue to Download / Share').click()
    await btn(p, 'Start New Batch').click()
    await p.getByText('3 pictures have not been saved').waitFor()
    await btn(p, 'Discard and start new').click()
    await add(p, await photos(p, jpgs(3, 20)))
    await btn(p, 'Continue to Select Layout').click()
    assert.ok(await p.locator('input[name=layout][value=triple]').isChecked(), 'layout is kept')
    await btn(p, 'Continue to Upload Border').click()
    assert.ok(await p.locator('input[value=stadium]').isChecked(), 'border is kept')
    await btn(p, 'Continue to Generate Photos').click()
    await btn(p, 'Generate All (1)').click()
    await btn(p, 'Continue to Download / Share').waitFor()
  },

  async 'the adjust screen matches the exported file'(p) {
    await add(p, await photos(p, [{ name: 'a.JPG', w: 1500, h: 1000 }]))
    await (await choose(p, 'Single Photo', 'Victory Ribbons'))()
    await btn(p, 'Enlarge design 1').click()
    await btn(p, 'Move, zoom or swap photos').click()
    const canvas = p.getByRole('application')
    await p.getByLabel('Zoom').fill('1.6')
    const b = await canvas.boundingBox()
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await p.mouse.down()
    await p.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2 - 30, { steps: 4 })
    await p.mouse.up()
    await canvas.press('ArrowLeft')
    await p.waitForTimeout(150)
    const shown = await canvas.evaluate((c) => c.toDataURL('image/png').split(',')[1])
    await btn(p, 'Save changes').click()
    const file = await saved(p, () => p.locator('dialog').getByRole('button', { name: 'Download' }).click())
    const diff = await p.evaluate(async (two) => {
      const px = await Promise.all(two.map(async (s) => {
        const m = await createImageBitmap(await (await fetch(`data:image/*;base64,${s}`)).blob())
        const x = new OffscreenCanvas(m.width, m.height).getContext('2d')
        x.drawImage(m, 0, 0)
        return x.getImageData(0, 0, m.width, m.height).data
      }))
      let sum = 0
      for (let i = 0; i < px[0].length; i++) sum += Math.abs(px[0][i] - px[1][i])
      return px[0].length === px[1].length ? sum / px[0].length : 999
    }, [shown, file.data.toString('base64')])
    assert.ok(diff < 1, `average difference ${diff} of 255`)
  },

  async 'custom borders: detection, warnings, manual areas and memory'(p) {
    const border = (w, h, holes) => p.evaluate(async ([w, h, holes]) => {
      const c = new OffscreenCanvas(w, h), x = c.getContext('2d')
      x.fillStyle = '#a0f'
      x.fillRect(0, 0, w, h)
      for (const o of holes) x.clearRect(...o)
      return btoa(new Uint8Array(await (await c.convertToBlob()).arrayBuffer()).reduce((t, v) => t + String.fromCharCode(v), ''))
    }, [w, h, holes]).then((s) => ({ name: 'mine.png', mimeType: 'image/png', buffer: Buffer.from(s, 'base64') }))
    await add(p, await photos(p, jpgs(3)))
    await btn(p, 'Continue to Select Layout').click()
    await card(p, '3-Photo Layout').click()
    await btn(p, 'Continue to Upload Border').click()
    const up = p.getByLabel(/^Upload a border/)
    const next = btn(p, 'Continue to Generate Photos')
    const tpl = await saved(p, () => btn(p, 'Blank template (600×1800)').click())
    assert.deepEqual([inspect(tpl.data.includes('pHYs') ? tpl.data : Buffer.concat([tpl.data, Buffer.from('pHYs0000')])).w, tpl.data.readUInt32BE(20)], [600, 1800])
    await up.setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: tpl.data })
    await p.getByText('3 photo areas found').waitFor()
    await up.setInputFiles(await border(600, 1800, [[50, 50, 500, 500], [50, 600, 500, 500]]))
    await p.getByText('has 2 photo openings, but this layout needs 3').waitFor()
    assert.ok(await next.isDisabled())
    await up.setInputFiles(await border(900, 900, [[50, 50, 200, 200], [50, 300, 200, 200], [50, 600, 200, 200]]))
    await p.getByText('wrong shape').waitFor()
    await up.setInputFiles(await border(300, 900, [[25, 20, 250, 200], [25, 240, 250, 200], [25, 460, 250, 200]]))
    await p.getByText('may print blurry').waitFor()
    await up.setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not a png') })
    await p.getByText('Please choose a PNG file').waitFor()
    await up.setInputFiles(await border(600, 1800, []))
    await p.getByText('no transparent areas').waitFor()
    await btn(p, 'Adjust photo areas').click()
    await btn(p, 'Use standard areas').click()
    await p.getByRole('button', { name: /^Photo area 1/ }).press('ArrowDown')
    await btn(p, 'Save photo areas').click()
    await p.getByText('3 photo areas found').waitFor()
    await next.click()
    await btn(p, 'Generate All (1)').click()
    await btn(p, 'Continue to Download / Share').waitFor()
    const pic = await saved(p, () => btn(p, 'Download design 1').click())
    assert.deepEqual([inspect(pic.data).w, inspect(pic.data).h], [600, 1800])
    const c = await circle(p, pic.data, { x: 45, y: 55, w: 510, h: 440 })
    assert.ok(c.w > 100 && Math.abs(c.w - c.h) <= 6, 'photo shows through the cut-out')
    await p.reload()
    await add(p, await photos(p, jpgs(3)))
    await btn(p, 'Continue to Select Layout').click()
    await btn(p, 'Continue to Upload Border').click()
    assert.ok(await p.locator('input[value=custom]').isChecked(), 'border is remembered after reopening')
    await p.getByText('3 photo areas found').waitFor()
  },

  async 'works offline, and saves the ZIP straight to disk'(p) {
    await p.evaluate(() => navigator.serviceWorker.ready)
    await p.context().setOffline(true)
    await p.reload()
    await p.evaluate(() => {
      window.showSaveFilePicker = async (o) => {
        window.asked = o.suggestedName
        return (await navigator.storage.getDirectory()).getFileHandle('t.zip', { create: true })
      }
    })
    await add(p, [...(await photos(p, jpgs(3))), camera])
    await (await choose(p, 'Single Photo', 'Torch Relay'))()
    await btn(p, 'Continue to Download / Share').click()
    await btn(p, /^Download All/).click()
    await p.getByText('ZIP saved with 4 pictures').waitFor()
    const size = await p.evaluate(async () => {
      const f = await (await (await navigator.storage.getDirectory()).getFileHandle('t.zip')).getFile()
      return btoa(new Uint8Array(await f.arrayBuffer()).reduce((t, v) => t + String.fromCharCode(v), ''))
    })
    assert.equal(unzip(Buffer.from(size, 'base64')).length, 4)
  },

  async 'cancel, continue, and a file that fails mid-batch'(p) {
    const dir = await mkdtemp(join(tmpdir(), 'photobooth-src-'))
    const files = await photos(p, Array.from({ length: 24 }, (_, i) => ({ name: `P${i + 1}.JPG`, w: 5000, h: 3333 })))
    for (const f of files) await writeFile(join(dir, f.name), f.buffer)
    // Also covers picking a whole folder.
    await p.getByLabel('Choose folder', { exact: true }).and(p.locator('input')).setInputFiles(dir)
    await p.getByText('24 photos', { exact: true }).waitFor()
    await btn(p, 'Continue to Select Layout').and(p.locator(':enabled')).click()
    await rm(join(dir, 'P20.JPG'))
    await card(p, 'Single Photo').click()
    await btn(p, 'Continue to Upload Border').click()
    await card(p, 'Champions Night').click()
    await btn(p, 'Continue to Generate Photos').click()
    await btn(p, 'Generate All (24)').click()
    await btn(p, 'Cancel').click()
    await p.getByText(/designs? not made yet/).waitFor()
    await btn(p, 'Continue').and(p.getByText('Continue', { exact: true })).click()
    await p.getByText('1 design failed.').waitFor()
    await p.getByText(/Design 20: P20.JPG/).waitFor()
    await btn(p, 'See Preview Results').click()
    await p.getByText('23 of 24 photos used, 1 in a failed design').waitFor()
    await btn(p, 'Continue to Download / Share').click()

    // Cancel a ZIP that is being written slowly, then save it properly.
    await p.evaluate(() => {
      window.showSaveFilePicker = async () => ({ createWritable: async () => new WritableStream({ write: () => new Promise((r) => setTimeout(r, 60)) }) })
    })
    await btn(p, /^Download All/).click()
    await btn(p, 'Cancel').click()
    await p.getByText('Download cancelled').waitFor()
    await p.evaluate(() => { delete window.showSaveFilePicker })
    const zip = unzip((await saved(p, () => btn(p, /^Download All \(23/).click())).data)
    assert.equal(zip.length, 23)
    assert.ok(!zip.some((f) => f.name.includes('020')))
    await rm(dir, { recursive: true })
  },

  async 'drag and drop'(p) {
    const [f] = await photos(p, jpgs(1))
    const data = await p.evaluateHandle((b64) => {
      const d = new DataTransfer()
      d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'dropped.JPG'))
      return d
    }, f.buffer.toString('base64'))
    await p.getByText('Drag your photos or a folder here').dispatchEvent('drop', { dataTransfer: data })
    await p.getByText('1 photo', { exact: true }).waitFor()
  },

  async 'keyboard and accessibility basics'(p) {
    await add(p, await photos(p, jpgs(3)))
    await btn(p, 'Continue to Select Layout').waitFor()
    await btn(p, 'Move DSCF0001.JPG later').focus()
    await p.keyboard.press('Enter')
    assert.match(await p.locator('#step-1 li').first().innerText(), /DSCF0002/)
    await btn(p, 'Continue to Select Layout').focus()
    await p.keyboard.press('Enter')
    await p.locator('input[name=layout][value=single]').focus()
    await p.keyboard.press('Space')
    await btn(p, 'Continue to Upload Border').focus()
    await p.keyboard.press('Enter')
    await p.getByRole('heading', { name: '3. Upload Border' }).waitFor()
    const unnamed = await p.evaluate(() => [...document.querySelectorAll('button, input, a')].filter((e) => !(e.innerText || e.getAttribute('aria-label') || e.labels?.[0]?.innerText || e.closest('[aria-label]'))).map((e) => e.outerHTML))
    assert.deepEqual(unnamed, [])
  },
}

const driveTest = async (p) => {
  // Simulated Google sign-in and Drive.
  const drive = { files: new Map(), sessions: new Map(), n: 0, failOn: new Set(['Dalin-Family-Reunion-002.jpg']), down: false, puts: 0 }
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': 'Location' }
  await p.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.google={accounts:{oauth2:{initTokenClient:(o)=>({requestAccessToken(){window.scope=o.scope;setTimeout(()=>o.callback({access_token:'t',expires_in:3600,scope:o.scope}),20)}})}}}` }))
  await p.route('https://www.googleapis.com/**', async (r) => {
    const q = r.request(), u = new URL(q.url()), m = q.method()
    const send = (json, status = 200, headers = {}) => r.fulfill({ status, headers: { ...cors, ...headers }, json })
    if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: cors })
    if (drive.down) return r.abort('internetdisconnected')
    if (u.searchParams.has('session')) {
      const s = drive.sessions.get(u.searchParams.get('session'))
      drive.puts++
      if (drive.failOn.has(s.name)) return send({ error: { message: 'Bad upload' } }, 400)
      drive.files.set(s.id, { name: s.name, parent: s.parent })
      return send({ id: s.id })
    }
    if (u.pathname.endsWith('/generateIds')) return send({ ids: Array.from({ length: +u.searchParams.get('count') }, () => `f${++drive.n}`) })
    if (u.pathname.endsWith('/permissions')) { drive.shared = q.postDataJSON(); return send({}) }
    if (u.pathname.startsWith('/upload')) {
      const d = q.postDataJSON()
      if (drive.files.has(d.id)) return send({ error: {} }, 409)
      drive.sessions.set(String(++drive.n), { id: d.id, name: d.name, parent: d.parents?.[0] })
      return send({}, 200, { Location: `https://www.googleapis.com/upload/x?session=${drive.n}` })
    }
    if (m === 'POST') { drive.folder = q.postDataJSON(); return send({ id: 'FOLDER', webViewLink: 'https://drive.google.com/drive/folders/FOLDER' }) }
    if (u.pathname.endsWith('/FOLDER')) return send({ id: 'FOLDER', trashed: false, webViewLink: 'https://drive.google.com/drive/folders/FOLDER' })
    if (u.searchParams.get('q')?.includes('in parents')) return send({ files: [...drive.files.values()].map((f) => ({ name: f.name })) })
    return send({ files: [] })
  })
  await add(p, await photos(p, jpgs(5)))
  await (await choose(p, 'Single Photo'))()
  await btn(p, 'Continue to Download / Share').click()
  assert.equal(drive.n, 0, 'nothing is sent before the button is pressed')
  await btn(p, 'Upload All to Google Drive (5)').click()
  await btn(p, 'Retry Failed (1)').waitFor()
  assert.equal(await p.evaluate(() => window.scope), 'https://www.googleapis.com/auth/drive.file')
  assert.equal(drive.folder.name, 'Dalin Family Reunion')
  assert.equal(drive.files.size, 4)
  drive.failOn.clear()
  await btn(p, 'Retry Failed (1)').click()
  await p.getByText('5 pictures uploaded').waitFor()
  assert.deepEqual([...drive.files.values()].map((f) => f.name).sort(), [1, 2, 3, 4, 5].map((n) => `Dalin-Family-Reunion-00${n}.jpg`))
  assert.equal(drive.puts, 6, 'finished pictures are not sent again')
  await p.getByText('This folder is private.').waitFor()
  assert.equal(drive.shared, undefined)
  await btn(p, 'Allow anyone with the link to view').click()
  await btn(p, 'Allow viewing').click()
  await p.getByText('Anyone with the link can view').waitFor()
  assert.deepEqual(drive.shared, { type: 'anyone', role: 'reader' })
  await btn(p, 'Enlarge QR code').click()
  await p.getByText('Scan to see the photos').first().waitFor()
  await btn(p, 'Close').click()

  // Next batch: same folder, numbering continues, and it survives losing the internet.
  await btn(p, 'Start New Batch').click()
  await add(p, await photos(p, jpgs(2, 30)))
  await btn(p, 'Continue to Select Layout').click()
  await btn(p, 'Continue to Upload Border').click()
  await btn(p, 'Continue to Generate Photos').click()
  await btn(p, 'Generate All (2)').click()
  await btn(p, 'Continue to Download / Share').click()
  const start = drive.puts
  await p.route('**/upload/drive/v3/files*', async (r) => { if (!drive.dropped) { drive.dropped = drive.down = true; await p.context().setOffline(true) } await r.fallback() })
  await btn(p, 'Upload All to Google Drive (2)').click()
  await p.getByText('Waiting for the internet').waitFor()
  drive.down = false
  await p.context().setOffline(false)
  await p.getByText('2 pictures uploaded').waitFor()
  assert.equal(drive.puts, start + 2)
  assert.equal(drive.files.size, 7)
  assert.ok([...drive.files.values()].some((f) => f.name.endsWith('007.jpg')))
}

let failed = 0
async function run(name, url, test, browser) {
  const context = await browsers[browser].newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  await page.addInitScript(() => { delete window.showSaveFilePicker })
  try {
    await page.goto(url)
    await test(page)
    assert.deepEqual(errors, [])
    console.log(`ok    [${browser}] ${name}`)
  } catch (e) {
    failed++
    console.log(`FAIL  [${browser}] ${name}\n      ${e.stack}\n      ${errors.join('\n      ')}`)
    await page.screenshot({ path: join(tmpdir(), `photobooth-fail-${browser}-${name.replace(/\W+/g, '-')}.png`), fullPage: true }).catch(() => {})
  }
  await context.close()
}
await Promise.all(Object.keys(browsers).map(async (b) => {
  // Four at a time in total keeps the laptop responsive.
  const jobs = [...Object.entries(tests).map(([n, t]) => [n, plain.url, t]), ['Google Drive (simulated)', withDrive.url, driveTest]]
  await Promise.all([0, 1].map(async () => { while (jobs.length) await run(...jobs.shift(), b) }))
}))
await Promise.all(Object.values(browsers).map((b) => b.close()))
plain.close()
withDrive.close()
await rm(out, { recursive: true, force: true })
console.log(failed ? `${failed} failed` : 'All browser tests passed')
process.exit(failed ? 1 : 0)
