// Starts the built app, drives it through its debugging port and reports what it finds.
// It checks the things unit tests cannot: that the window loads from disk, that the desktop
// bridge works, that the menu bar, the side panels and the settings work, that a project is
// opened, saved and guarded against closing, that an image is warped by the background worker,
// that a pattern wrap is drawn, and that the updater is in place.
//
// The app runs in a profile folder of its own, made for this run, so the settings, presets and
// recent projects of the person using this computer are never read or changed.
//
// Run with: npm run smoke            (builds first, then checks the app in out/)
//           on Linux without a screen: xvfb-run -a npm run smoke
//       or: node scripts/smoke-check.mjs "dist/win-unpacked/Laser Tools.exe"
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { deflateSync, inflateSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const port = 9333
const packaged = process.argv[2]
const windows = process.platform === 'win32'
const exe = packaged ? resolve(packaged) : join(root, 'node_modules/electron/dist', windows ? 'electron.exe' : 'electron')
// Elsewhere than Windows the check usually runs in a container: Chromium's sandbox cannot start
// there and there is no graphics card, so the 3D preview is drawn in software.
const container = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
const work = mkdtempSync(join(tmpdir(), 'engraving-tools-smoke-'))
const profile = join(work, 'profile')
// Saving a file or a batch of files asks where; the app takes this folder instead of showing the dialog.
const exportDir = join(work, 'names')
mkdirSync(exportDir)
// A window that is covered or minimised has its timers slowed to one a second, which makes the
// waits below take many times longer; the three switches keep it running at full speed.
const args = [
  ...(packaged ? [] : ['.']),
  ...(windows ? [] : container),
  `--user-data-dir=${profile}`,
  `--remote-debugging-port=${port}`,
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows'
]

// The search for a place asks a server on the internet. Answers to three questions are put where the app keeps
// the answers it got, so that the search runs here as it does with the internet, without asking anybody.
const keptAnswer = (key, body) => {
  mkdirSync(join(profile, 'map-cache'), { recursive: true })
  writeFileSync(join(profile, 'map-cache', `${createHash('sha256').update(key).digest('hex').slice(0, 32)}.bin`), JSON.stringify(body))
}
const found = (lon, lat, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties })
keptAnswer('address smoke town', {
  type: 'FeatureCollection',
  features: [
    found(150.3119, -33.7139, { name: 'Katoomba', type: 'city', state: 'New South Wales', country: 'Australia', countrycode: 'AU' }),
    found(150.3115, -33.7146, { type: 'house', housenumber: '12', street: 'Katoomba Street', city: 'Katoomba', state: 'New South Wales', country: 'Australia', countrycode: 'AU' })
  ]
})
keptAnswer('address smoke prague', { type: 'FeatureCollection', features: [found(14.4212, 50.0875, { name: 'Prague', type: 'city', country: 'Czechia', countrycode: 'CZ' })] })
keptAnswer('address smoke nowhere', { type: 'FeatureCollection', features: [] })

// The map a place is fine tuned on is made of tiles from a server on the internet. During this check the
// app asks that server nothing: it shows only tiles that are kept already. So plain grey tiles round Prague
// are put where the app keeps tiles, at the zooms the check looks at.
const PRAGUE = { lat: 50.0875, lon: 14.4212 }
/** The point of the world's square map a place is at, in pixels of a zoom: the sums of every tiled map, done here on their own. */
const worldPoint = (at, zoom) => {
  const size = 256 * 2 ** zoom
  const s = Math.sin((at.lat * Math.PI) / 180)
  return { x: ((at.lon + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size }
}
const placeAt = (p, zoom) => {
  const size = 256 * 2 ** zoom
  return { lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * p.y) / size))) * 180) / Math.PI, lon: (p.x / size) * 360 - 180 }
}
const GREY_TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGO4BgAA2ADX6XTNSQAAAABJRU5ErkJggg==', 'base64')
mkdirSync(join(profile, 'map-cache', 'tiles'), { recursive: true })
for (let z = 12; z <= 15; z++) {
  const middle = worldPoint(PRAGUE, z)
  for (let x = Math.floor(middle.x / 256) - 3; x <= Math.floor(middle.x / 256) + 3; x++) {
    for (let y = Math.floor(middle.y / 256) - 3; y <= Math.floor(middle.y / 256) + 3; y++) {
      writeFileSync(join(profile, 'map-cache', 'tiles', `${createHash('sha256').update(`tile ${z} ${x} ${y}`).digest('hex').slice(0, 32)}.bin`), GREY_TILE)
    }
  }
}

// A project to open, listed as a recent one so that no file dialog is needed. It leaves most
// settings out, as a file from an older version would.
const projectFile = join(work, 'Smoke badge.ltproj')
const badge =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80mm" height="40mm" viewBox="0 0 80 40"><rect x="5" y="5" width="70" height="30" fill="none" stroke="#000"/><circle cx="40" cy="20" r="12"/></svg>'
writeFileSync(
  projectFile,
  JSON.stringify({
    format: 'engraving-tools-project',
    version: 1,
    tool: 'tapered-tumbler',
    data: {
      settingsVersion: 2,
      settings: { variant: 'logo', profile: { rimD: 95, baseD: 72, height: 160 }, logo: { width: 80, height: 40, top: 30 }, rotary: 'roller' },
      artwork: [{ name: 'badge.svg', scale: 1, data: Buffer.from(badge).toString('base64') }]
    }
  })
)
// A project of another tool, with the artwork that was opened in it, and one of a tool that is no longer there.
// Both carry the ending that project files had until 0.9.0: such files still open, and are saved where they are.
const outlineFile = join(work, 'Smoke outline.etproj')
writeFileSync(
  outlineFile,
  JSON.stringify({
    format: 'engraving-tools-project',
    version: 1,
    tool: 'cut-outline',
    data: { settings: { distance: 5, hanger: 'hole' }, artwork: { name: 'badge.svg', data: Buffer.from(badge).toString('base64'), with: { width: 60 } } }
  })
)
// A tumbler project saved while a chuck still had a choice of diameters, with one typed in for it.
const olderFile = join(work, 'Smoke older chuck.etproj')
writeFileSync(
  olderFile,
  JSON.stringify({
    format: 'engraving-tools-project',
    version: 1,
    tool: 'tapered-tumbler',
    data: {
      settingsVersion: 2,
      settings: { variant: 'logo', profile: { rimD: 76, baseD: 91, height: 140 }, logo: { width: 50, height: 30, top: 60 }, rotary: 'chuck', machine: { dRefMode: 'custom', dRefCustom: 64 } },
      artwork: []
    }
  })
)
const goneFile = join(work, 'Smoke trace.etproj')
writeFileSync(goneFile, JSON.stringify({ format: 'engraving-tools-project', version: 1, tool: 'image-trace', data: { settings: {} } }))

// A project for every other tool, to open and save again: one setting that is not as the tool
// starts, and a file in every place a tool takes one. `pieces` is what the project holds besides
// its settings; after saving, the file has to hold the same again.
const b64 = (data) => Buffer.from(data).toString('base64')
const drawing = (name) => ({ name, data: b64(badge) })
/** The check sum the parts of a PNG file end with. */
function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  return (crc ^ 0xffffffff) >>> 0
}
/** A grey picture that goes from dark to light, as a PNG file. */
function greyPng(width, height) {
  const rows = Buffer.alloc((width + 1) * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rows[y * (width + 1) + 1 + x] = Math.round((255 * (x + y)) / (width + height - 2))
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head[8] = 8 // bits a sample; the rest stays 0: grey, no interlace
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}
/** A tone that swells and fades, as a WAV file. */
function toneWav(seconds, rate = 22050) {
  const n = Math.round(seconds * rate)
  const out = Buffer.alloc(44 + n * 2)
  out.write('RIFF', 0)
  out.writeUInt32LE(36 + n * 2, 4)
  out.write('WAVEfmt ', 8)
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(rate, 24)
  out.writeUInt32LE(rate * 2, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36)
  out.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(20000 * Math.sin((Math.PI * i) / n) * Math.sin((2 * Math.PI * 440 * i) / rate)), 44 + i * 2)
  return out
}
/** A pyramid, as an STL file in text. */
const pyramid = (() => {
  const corners = [[0, 0, 0], [40, 0, 0], [20, 35, 0], [20, 12, 30]]
  const facet = (a, b, c) => `facet normal 0 0 0\n outer loop\n${[a, b, c].map((i) => `  vertex ${corners[i].join(' ')}`).join('\n')}\n endloop\nendfacet`
  return `solid pyramid\n${[facet(0, 2, 1), facet(0, 1, 3), facet(1, 2, 3), facet(2, 0, 3)].join('\n')}\nendsolid pyramid\n`
})()
/** Heights of a slope with a hill on it, as a project keeps them. */
const hill = (() => {
  const nx = 24
  const ny = 18
  const values = Buffer.alloc(nx * ny * 4)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) values.writeFloatLE(200 + 10 * i + 300 * Math.exp(-((i - 12) ** 2 + (j - 9) ** 2) / 30), (j * nx + i) * 4)
  return { nx, ny, across: 8000, down: 6000, values: values.toString('base64'), key: '-33.73000 150.31000 8000 6000', from: 'round the smoke check' }
})()
const streets = JSON.stringify({
  elements: [
    { type: 'way', id: 1, tags: { highway: 'primary' }, geometry: [{ lat: -33.875, lon: 151.2 }, { lat: -33.865, lon: 151.22 }] },
    { type: 'way', id: 2, tags: { highway: 'residential' }, geometry: [{ lat: -33.868, lon: 151.205 }, { lat: -33.872, lon: 151.215 }] }
  ]
})
const EVERY_TOOL = [
  { tool: 'pattern-maker', short: 'Pattern', settings: { width: 251 } },
  { tool: 'photo-prep', short: 'Photo', settings: { width: 81 }, pieces: { photo: { name: 'grey.png', data: b64(greyPng(64, 48)), with: { crop: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } } } } },
  { tool: 'generated-art', short: 'Art', settings: { mandalaDiameter: 101 }, pieces: { motif: drawing('motif.svg') } },
  { tool: 'monogram-maker', short: 'Monogram', settings: { diameter: 61, frame: 'own' }, pieces: { frame: drawing('frame.svg') } },
  { tool: 'sound-wave', short: 'Wave', settings: { bars: 65 }, pieces: { recording: { name: 'tone.wav', data: b64(toneWav(1)), with: { from: 0.25, to: 0.75 } } } },
  { tool: 'star-map', short: 'Stars', settings: { diameter: 201 } },
  {
    tool: 'street-map',
    short: 'Streets',
    settings: { radius: 1001, shape: 'outline' },
    pieces: {
      streets: { name: 'streets.json', data: b64(streets), with: { box: { south: -33.88, west: 151.2, north: -33.86, east: 151.22 }, from: 'the smoke check' } },
      outline: drawing('outline.svg')
    }
  },
  { tool: 'sheet-nesting', short: 'Nesting', settings: { margin: 6 }, pieces: { parts: { files: [{ ...drawing('part.svg'), separate: false }], parts: [{ file: 0, index: 0, count: 3 }] } } },
  { tool: 'inlay-maker', short: 'Inlay', settings: { fit: 0.01 }, pieces: { design: { ...drawing('design.svg'), with: { width: 70 } } } },
  { tool: 'layered-art', short: 'Layers', settings: { frameWidth: 9 }, pieces: { design: { ...drawing('design.svg'), with: { width: 90 } } } },
  { tool: 'stencil-maker', short: 'Stencil', settings: { capHeight: 41, source: 'artwork' }, pieces: { artwork: { ...drawing('letters.svg'), with: { width: 70 } } } },
  { tool: 'tag-maker', short: 'Tags', settings: { count: 11 } },
  { tool: 'stand-maker', short: 'Stand', settings: { signWidth: 201 } },
  { tool: 'crate-maker', short: 'Crate', settings: { length: 281 } },
  { tool: 'box-maker', short: 'Box', settings: { length: 151 } },
  { tool: 'divider-maker', short: 'Dividers', settings: { length: 201 } },
  { tool: 'hinge-maker', short: 'Hinge', settings: { radius: 16 } },
  { tool: 'frame-maker', short: 'Frame', settings: { photoWidth: 103 } },
  { tool: 'gear-maker', short: 'Gears', settings: { module: 4 } },
  { tool: 'slice-form', short: 'Slices', settings: { size: 151, shape: 'file' }, pieces: { model: { name: 'pyramid.stl', data: b64(pyramid) } } },
  { tool: 'sign-splitter', short: 'Big sign', settings: { margin: 11 }, pieces: { design: drawing('sign.svg') } },
  { tool: 'dieline-maker', short: 'Dielines', settings: { length: 61 }, pieces: { logo: drawing('logo.svg') } },
  { tool: 'name-puzzle', short: 'Name puzzle', settings: { height: 61 } },
  { tool: 'topo-map', short: 'Topo map', settings: { width: 201 }, pieces: { heights: hill } },
  { tool: 'ornament-maker', short: 'Ornament', settings: { height: 81, shape: 'artwork' }, pieces: { artwork: drawing('ornament.svg') } },
  { tool: 'puzzle-maker', short: 'Puzzle', settings: { width: 201 }, pieces: { picture: { name: 'grey.png', data: b64(greyPng(64, 48)) } } },
  { tool: 'jig-layout', short: 'Jig', settings: { bedW: 401, shape: 'outline' }, pieces: { outline: { ...drawing('item.svg'), with: { width: 55 } } } },
  { tool: 'kerf-gauge', short: 'Kerf', settings: { thickness: 4 } }
].map((entry) => ({ ...entry, name: `Smoke all ${entry.tool}.ltproj`, file: join(work, `Smoke all ${entry.tool}.ltproj`) }))
for (const entry of EVERY_TOOL) {
  writeFileSync(entry.file, JSON.stringify({ format: 'engraving-tools-project', version: 1, tool: entry.tool, data: { settings: entry.settings, ...entry.pieces } }))
}
/** True when `actual` holds everything `expected` does: a file written by the app may say more, never less or other. */
function covers(actual, expected) {
  if (expected === null || typeof expected !== 'object') return actual === expected
  if (actual === null || typeof actual !== 'object') return false
  if (Array.isArray(expected)) return Array.isArray(actual) && actual.length === expected.length && expected.every((e, i) => covers(actual[i], e))
  return Object.keys(expected).every((key) => covers(actual[key], expected[key]))
}
const failures = []
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures.push(label)
}

let app
let exited
function start() {
  app = spawn(exe, args, { cwd: root, stdio: 'ignore', env: { ...process.env, ENGRAVING_TOOLS_EXPORT_DIR: exportDir } })
  exited = new Promise((done) => app.on('exit', done))
}

async function connect() {
  let page
  for (let i = 0; i < 60 && !page; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      page = list.find((t) => t.type === 'page')
    } catch {
      // not listening yet
    }
    if (!page) await new Promise((r) => setTimeout(r, 500))
  }
  if (!page) throw new Error('The app did not start.')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((ok, fail) => {
    ws.onopen = ok
    ws.onerror = fail
  })
  let id = 0
  const pending = new Map()
  const problems = []
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
    } else if (msg.method === 'Runtime.exceptionThrown') {
      problems.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text)
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      problems.push(msg.params.args.map((a) => a.value ?? a.description).join(' '))
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      problems.push(msg.params.entry.text)
    }
  }
  const send = (method, params = {}) =>
    new Promise((ok) => {
      const n = ++id
      pending.set(n, ok)
      ws.send(JSON.stringify({ id: n, method, params }))
    })
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'evaluation failed')
    return r.result?.result?.value
  }
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(work, `${name}.png`), Buffer.from(r.result.data, 'base64'))
  }
  /** A click of the real mouse at a place in the window, for what only listens to the pointer. */
  const click = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  }
  /** A drag of the real mouse from one place in the window to another, in a few steps. */
  const drag = async (from, to) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y })
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', clickCount: 1 })
    for (let i = 1; i <= 5; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + ((to.x - from.x) * i) / 5, y: from.y + ((to.y - from.y) * i) / 5, button: 'left', buttons: 1 })
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', clickCount: 1 })
  }
  await send('Runtime.enable')
  await send('Log.enable')
  await send('Page.enable')
  await new Promise((r) => setTimeout(r, 1500))
  return { evaluate, shot, click, drag, problems }
}

/** Ask the window to close, as its X button and Alt+F4 do. window.close() from the page is not the same: it is not asked about. */
function pressClose() {
  if (!windows) {
    // Electron answers this signal by asking every window to close, which the window may still refuse.
    app.kill('SIGTERM')
    return Promise.resolve()
  }
  return new Promise((done) => {
    spawn('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${app.pid}).CloseMainWindow() | Out-Null`], { stdio: 'ignore' }).on('exit', done)
  })
}
const closedWithin = (ms) => Promise.race([exited.then(() => true), new Promise((r) => setTimeout(() => r(false), ms))])

// Pieces of page script shared by the checks.
const WAIT = (ms) => `await new Promise((r) => setTimeout(r, ${ms}))`
// Wait in a page script until something is so, for fifteen seconds at most.
const UNTIL = (test) => `for (let i = 0; i < 60 && !(${test}); i++) { ${WAIT(250)} }`
// The tumbler's artwork check is worked out in the background: wait until it has looked at the artwork that is loaded now.
const CHECKED = `${WAIT(400)}; ${UNTIL(`document.querySelector('[data-artwork-check]')?.dataset.artworkCheck === 'done'`)}`
// (Array.from and not [...]: a line that starts with a bracket continues the line before it.)
const RADIO = (group, label) =>
  `Array.from(document.querySelectorAll('[role="radiogroup"][aria-label=${JSON.stringify(group)}] button')).find((b) => b.textContent === ${JSON.stringify(label)})`
const MENU_ITEM = (menu, label) => `(async () => {
    document.querySelector('[data-menu=${JSON.stringify(menu)}]').click()
    ${WAIT(200)}
    const item = [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].find((b) => b.textContent.startsWith(${JSON.stringify(label)}))
    if (!item) return false
    item.click()
    ${WAIT(300)}
    return true
  })()`
const KEY = (init) => `window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...${JSON.stringify(init)} }))`
const FIELD = (label) =>
  `[...document.querySelectorAll('label')].find((e) => e.textContent.trim() === ${JSON.stringify(label)})?.parentElement.querySelector('input')?.value`
// What a line of results, or a figure in a box, shows beside its label.
const READOUT = (label) =>
  `([...document.querySelectorAll('div, span')].find((e) => e.children.length === 0 && e.textContent === ${JSON.stringify(label)})?.nextElementSibling?.textContent ?? '')`
const TOOL = (short) => `Array.from(document.querySelectorAll('nav[aria-label="Tools"] button[data-tool-id]')).find((b) => b.textContent.trim() === ${JSON.stringify(short)}).click()`
const BUTTON = (text) => `Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === ${JSON.stringify(text)})`
// Type into a text box or pick from a list the way a person would, so that the page hears of it.
// (They start with a semicolon for the reason given above.)
const TYPE = (label, value) => `;(() => {
    const input = document.querySelector(':is(input, textarea)[aria-label=${JSON.stringify(label)}]')
    const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, ${JSON.stringify(value)})
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })()`
const CHOOSE = (label, value) => `;(() => {
    const select = document.querySelector('select[aria-label=${JSON.stringify(label)}]')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${JSON.stringify(value)})
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })()`
// Type into a field that takes what was typed on Enter, as number fields do.
const ENTER = (label, value) => `;(() => {
    const input = document.querySelector('input[aria-label=${JSON.stringify(label)}]')
    input.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(String(value))})
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    input.blur()
  })()`
const PANELS = `[...document.querySelectorAll('aside[data-panel]')].map((p) => p.dataset.panel + ':' + p.dataset.open).join(' ')`
const TOOL_NOW = `document.querySelector('nav[aria-label="Tools"] [aria-current="page"]')?.textContent.trim()`
const PROJECT = `({
    name: document.querySelector('[data-project-name]')?.textContent,
    changed: !!document.querySelector('[data-project-name] [aria-label="Changes not saved"]'),
    notice: document.querySelector('[data-notice]')?.textContent ?? '',
    dialog: document.querySelector('dialog[open] h2')?.textContent ?? ''
  })`

try {
  // ---------------------------------------------------------------- first run: the tool
  start()
  let { evaluate, shot, click, drag, problems } = await connect()

  const url = await evaluate('location.href')
  check('loads from disk', url.startsWith('file:'), url)
  const menus = await evaluate(`[...document.querySelectorAll('[role="menubar"] [data-menu]')].map((b) => b.textContent).join(',')`)
  check('menu bar rendered', menus === 'File,Edit,View,Help', menus)
  const layout = await evaluate(`${PANELS} + ' | ' + [...document.querySelectorAll('section[data-section]')].map((s) => s.dataset.section.split('.')[1]).join(',')`)
  check('side panels rendered', layout === 'left:true right:true | tumbler,zones,design,rotary,artwork,names,template,check,export,proof', layout)
  check('flat preview drawn', await evaluate(`!!document.querySelector('svg[role="img"] path')`))

  const bridge = await evaluate('window.desktop ? Object.keys(window.desktop).sort().join(",") : ""')
  check(
    'desktop bridge present',
    bridge ===
      'cancelUpdate,checkForUpdates,chooseFolder,clearRecentProjects,downloadUpdate,fetchMap,installUpdate,loadData,loadPresets,onCloseRequest,onUpdateStatus,openDownloadPage,openFile,openFiles,openProject,openRecentProject,recentProjects,saveData,saveFile,savePresets,saveProject,setUnsaved,updateStatus,writeToFolder',
    bridge
  )
  // A copy started from the source code has nothing to update. A packed one must have found its updater:
  // "broken" would mean the updater library did not come along in the build. What a check answers depends
  // on the network and on what is published, so any answer is fine here.
  const updater = await evaluate(`window.desktop.updateStatus().then((s) => s.mode + ':' + s.state.kind + ':' + s.version)`)
  const appVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
  check(
    'updater in place',
    packaged
      ? new RegExp(`^installed:(idle|checking|current|available|error):${appVersion.replaceAll('.', '\\.')}$`).test(updater)
      : updater === `dev:idle:${appVersion}`,
    updater
  )
  if (packaged) {
    // the licence and the notices of the libraries travel with the app
    const beside = ['LICENSE.txt', 'THIRD-PARTY-NOTICES.txt', 'LICENSE.electron.txt'].filter((f) => !existsSync(join(dirname(exe), f)))
    check('the licence and the third-party notices are next to the app', beside.length === 0, beside.length ? `missing: ${beside.join(', ')}` : '')
  }
  check('page has no Node access', (await evaluate('typeof require + typeof process')) === 'undefinedundefined')

  const presets = await evaluate(`(async () => {
    const before = await window.desktop.loadPresets()
    const test = JSON.stringify({ version: 1, presets: [{ id: 'smoke', name: 'smoke', profile: { rows: [] } }] })
    await window.desktop.savePresets(test)
    const after = await window.desktop.loadPresets()
    await window.desktop.savePresets(JSON.stringify({ version: 1, presets: [] }))
    return String(before === null) + ':' + String(after === test)
  })()`)
  check('presets file reads and writes, in its own profile', presets === 'true:true', presets)
  await shot('1-start')

  // The checks below are written for one artwork, so they run as a logo.
  const designBefore = await evaluate(`(async () => {
    const before = document.querySelector('[role="radiogroup"][aria-label="Design type"] [aria-checked="true"]')?.textContent ?? ''
    ${RADIO('Design type', 'Logo')}.click()
    ${WAIT(300)}
    return before
  })()`)
  check('design type can be chosen', designBefore === 'Logo', designBefore)

  const qr = await evaluate(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    // the code is made first; the image dropped in the next check takes its place
    const click = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text)?.click()
    click('Make a QR code…')
    await wait(300)
    const input = document.querySelector('input[aria-label="Link or text"]')
    if (!input) return 'no text field'
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'https://example.com/smoke')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await wait(300)
    click('Use this code')
    for (let i = 0; i < 20; i++) {
      await wait(250)
      if (document.querySelector('.border-dashed span[title="QR code.svg"]')) break
    }
    const name = document.querySelector('.border-dashed span[title]')?.title
    const drawn = document.querySelectorAll('svg[role="img"] path').length > 0
    const follows = document.body.textContent.includes('The code is the artwork')
    return [name, drawn, follows].join(',')
  })()`)
  check('a QR code becomes the artwork', qr === 'QR code.svg,true,true', qr)
  await shot('1-qr')

  // The artwork check: a drawing with one of each fault it looks for. Two discs that cross, a star
  // pasted twice, a rule thinner than the laser's line, a filled shape left open, and a line.
  const FAULTY = `<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="60mm" viewBox="0 0 60 60">
    <circle cx="22" cy="18" r="10"/><circle cx="34" cy="18" r="10"/>
    <path d="M45 36 l2 5 5 0 -4 3 2 5 -5 -3 -5 3 2 -5 -4 -3 5 0z"/><path d="M45 36 l2 5 5 0 -4 3 2 5 -5 -3 -5 3 2 -5 -4 -3 5 0z"/>
    <rect x="6" y="33" width="26" height="0.06"/>
    <path d="M6 40 C 12 36, 20 44, 28 40 L 28 46 C 20 50, 12 44, 6 47"/>
    <path d="M6 55 H 54" fill="none" stroke="#000" stroke-width="0.5"/></svg>`
  const MARKS = `[...document.querySelectorAll('svg[role="img"] g[data-check-marks]')].map((g) => g.dataset.checkMarks + '=' + g.dataset.count).join(' ')`
  const faulty = await evaluate(`(async () => {
    const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(FAULTY)}], 'faulty.svg', { type: 'image/svg+xml' }))
    document.querySelector('.border-dashed').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
    ${UNTIL(`document.querySelector('[data-check-summary]')`)}
    const summary = document.querySelector('[data-check-summary]')?.dataset.checkSummary
    const heading = document.querySelector('section[data-section="tapered-tumbler.check"] button[aria-expanded]')
    const title = heading.textContent.trim()
    if (heading.getAttribute('aria-expanded') !== 'true') heading.click()
    ${UNTIL(`document.querySelector('button[data-finding]')`)}
    const found = [...document.querySelectorAll('button[data-finding]')].map((b) => b.dataset.finding).join(',')
    return [summary, title, found, ${MARKS}].join('|')
  })()`)
  await shot('1b-artwork-check')
  // a finding that is clicked is shown on its own, and a second click brings the warnings back
  const picked = await evaluate(`(async () => {
    document.querySelector('button[data-finding="stroke"]').click()
    ${WAIT(300)}
    const alone = ${MARKS}
    document.querySelector('button[data-finding="stroke"]').click()
    ${WAIT(300)}
    const back = ${MARKS}
    return alone + '|' + back
  })()`)
  check(
    'the artwork check lists what will not engrave as drawn and marks it in the preview',
    faulty === '4|Artwork check · 4|duplicate,overlap,open-fill,thin,stroke|duplicate=2 overlap=2 open-fill=4 thin=2' &&
      picked === 'stroke=2|duplicate=2 overlap=2 open-fill=4 thin=2',
    `${faulty} then ${picked}`
  )
  // one press repairs what can be repaired: only the line, which is left as drawn, is still listed. Another press takes it back.
  const FOUND = `Array.from(document.querySelectorAll('button[data-finding]')).map((b) => b.dataset.finding).join(',')`
  const SUMMARY = `(document.querySelector('[data-check-summary]')?.dataset.checkSummary ?? 'none')`
  const quickFix = await evaluate(`(async () => {
    const offered = document.querySelector('[data-quick-fix] button')?.textContent
    document.querySelector('[data-quick-fix] button').click()
    ${UNTIL(`document.querySelector('[data-fix-done]')`)}
    ${CHECKED}
    ${UNTIL(`${FOUND} === 'stroke'`)}
    const said = document.querySelector('[data-fix-done]')?.textContent ?? ''
    const fixed = [offered, ${FOUND}, ${SUMMARY}, !!document.querySelector('[data-quick-fix]'), said.includes('an extra copy of a shape taken out') && said.includes('an open shape closed') && said.includes('parted in 1 place') && said.includes('1 thin part widened') && said.includes('The file you opened is not changed')].join(',')
    return fixed
  })()`)
  await shot('1c-quick-fix')
  const unfixed = await evaluate(`(async () => {
    const offered = document.querySelector('[data-undo-fix] button')?.textContent
    document.querySelector('[data-undo-fix] button').click()
    ${CHECKED}
    ${UNTIL(`document.querySelectorAll('button[data-finding]').length === 5`)}
    const back = [offered, ${FOUND}.replaceAll(',', ' '), ${SUMMARY}, !!document.querySelector('[data-fix-done]'), document.querySelector('[data-quick-fix] button')?.textContent].join(',')
    document.querySelector('section[data-section="tapered-tumbler.check"] button[aria-expanded]').click()
    return back
  })()`)
  check(
    'the quick fix of the artwork check repairs what it can in one press, and is undone in another',
    quickFix === 'Quick fix,stroke,none,false,true' && unfixed === 'Undo the fix,duplicate overlap open-fill thin stroke,4,false,Quick fix',
    `${quickFix} then ${unfixed}`
  )

  // Undo and redo. The quick fix and its undo above were two steps: the way back leads through them, to the
  // artwork with the fix and then to the artwork as it was opened, and forward again. Then a setting is
  // changed and taken back by the buttons, the keys and the Edit menu; a number that is being typed is
  // taken first; and where text is typed, Ctrl+Z is left to the field.
  const STEPS = `document.querySelector('[data-history]').dataset.history`
  const BACK = `Number(${STEPS}.split(',')[0])`
  const FORWARD = `Number(${STEPS}.split(',')[1])`
  const DESIGN = `document.querySelector('[role="radiogroup"][aria-label="Design type"] [aria-checked="true"]')?.textContent`
  const FIXED = `(document.querySelector('[data-fix-done]') ? 'fixed' : 'as opened')`
  const undoing = await evaluate(`(async () => {
    const seen = []
    const back = ${BACK}
    const undo = document.querySelector('button[aria-label="Undo"]')
    const redo = document.querySelector('button[aria-label="Redo"]')
    document.querySelector('section[data-section="tapered-tumbler.check"] button[aria-expanded]').click()
    ${WAIT(200)}
    seen.push(${FIXED} + ' ' + redo.disabled)
    // back through the undo of the fix, and through the fix
    undo.click()
    ${WAIT(300)}
    seen.push(${FIXED})
    undo.click()
    ${WAIT(300)}
    seen.push(${FIXED} + ' ' + (${BACK} - back) + ' ' + ${FORWARD})
    redo.click()
    ${WAIT(300)}
    redo.click()
    ${WAIT(300)}
    seen.push(${FIXED} + ' ' + (${BACK} - back) + ' ' + redo.disabled)
    document.querySelector('section[data-section="tapered-tumbler.check"] button[aria-expanded]').click()
    // a setting, by the keys
    const design = ${DESIGN}
    const other = design === 'Logo' ? 'Continuous wrap' : 'Logo'
    Array.from(document.querySelectorAll('[role="radiogroup"][aria-label="Design type"] button')).find((b) => b.textContent === other).click()
    ${WAIT(400)}
    seen.push((${DESIGN} === other) + ' ' + (${BACK} - back))
    ${KEY({ key: 'z', ctrlKey: true })}
    ${WAIT(300)}
    seen.push(String(${DESIGN} === design))
    ${KEY({ key: 'y', ctrlKey: true })}
    ${WAIT(300)}
    seen.push(String(${DESIGN} === other))
    ${KEY({ key: 'z', ctrlKey: true })}
    ${WAIT(300)}
    ${KEY({ key: 'Z', ctrlKey: true, shiftKey: true })}
    ${WAIT(300)}
    seen.push((${DESIGN} === other) + ' ' + redo.disabled)
    // and by the Edit menu
    await ${MENU_ITEM('edit', 'Undo')}
    seen.push((${DESIGN} === design) + ' ' + (${BACK} - back) + ' ' + ${FORWARD})
    return seen.join(' | ')
  })()`)
  const typing = await evaluate(`(async () => {
    const seen = []
    const back = ${BACK}
    const press = (on) => !on.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }))
    // a number typed and not yet taken: Ctrl+Z takes it as a step and takes that step back
    const rim = [...document.querySelectorAll('label')].find((e) => e.textContent.trim() === 'Rim diameter').parentElement.querySelector('input')
    const was = rim.value
    rim.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(rim, '77')
    rim.dispatchEvent(new Event('input', { bubbles: true }))
    const taken = press(rim)
    ${WAIT(300)}
    seen.push([taken, rim.value === was, document.activeElement !== rim, ${BACK} - back].join(' '))
    ${KEY({ key: 'y', ctrlKey: true })}
    ${WAIT(300)}
    seen.push(rim.value)
    ${KEY({ key: 'z', ctrlKey: true })}
    ${WAIT(300)}
    seen.push(String(rim.value === was))
    // where text is typed, Ctrl+Z is the field's own and the project is left alone
    const steps = ${STEPS}
    const left = []
    for (const tag of ['input', 'textarea']) {
      const field = document.body.appendChild(document.createElement(tag))
      field.focus()
      left.push(!press(field))
      field.remove()
    }
    ${WAIT(300)}
    seen.push(left.join(' ') + ' ' + (${STEPS} === steps))
    return seen.join(' | ')
  })()`)
  check(
    'undo and redo go back and forward through the changes, by the buttons, the keys and the Edit menu',
    undoing === 'as opened true | fixed | as opened -2 2 | as opened 0 true | true 1 | true | true | true true | true 0 1' &&
      typing === 'true true true 0 | 77 | true | true true true',
    `${undoing} then ${typing}`
  )

  const images = await evaluate(`(async () => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 600
    const g = c.getContext('2d')
    const grad = g.createLinearGradient(0, 0, 900, 600); grad.addColorStop(0, '#111'); grad.addColorStop(1, '#eee')
    g.fillStyle = grad; g.fillRect(0, 0, 900, 600)
    g.fillStyle = '#d22'; g.beginPath(); g.arc(450, 300, 200, 0, 7); g.fill()
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'smoke.png', { type: 'image/png' }))
    document.querySelector('.border-dashed').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 250))
      const n = document.querySelectorAll('svg[role="img"] image').length
      if (n >= 2) return n
    }
    return document.querySelectorAll('svg[role="img"] image').length
  })()`)
  check('image artwork is warped by the worker', images >= 2, `${images} images drawn`)
  await shot('2-image')

  const canvas = await evaluate(`(async () => {
    ${RADIO('Preview', 'On tumbler')}.click()
    ${WAIT(2500)}
    const c = document.querySelector('canvas')
    return c ? c.width * c.height : 0
  })()`)
  check('3D preview draws', canvas > 0)
  await shot('3-tumbler')

  const ready = await evaluate(`(() => {
    const save = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save distorted SVG')
    return !!save && !save.disabled
  })()`)
  check('export is ready to save', ready)

  // Names in bulk: a list of names in an installed font, each saved as its own file with the artwork behind it.
  const named = await evaluate(`(async () => {
    const paths = () => document.querySelectorAll('svg[role="img"] path').length
    const toggle = () => [...document.querySelectorAll('label')].find((l) => l.textContent.trim() === 'Add a name from a list')
    ${RADIO('Preview', 'Flat')}.click()
    // the section is folded away at first
    const heading = document.querySelector('section[data-section="tapered-tumbler.names"] button[aria-expanded]')
    const folded = heading.getAttribute('aria-expanded') === 'false'
    if (folded) heading.click()
    ${WAIT(400)}
    const before = paths()
    if (!toggle().querySelector('input').checked) toggle().click()
    ${WAIT(300)}
    ${TYPE('Names', 'Anna\nBen | Best man\nAnna')}
    let font = ''
    for (let i = 0; i < 40; i++) {
      ${WAIT(250)}
      font = document.querySelector('select[aria-label="Font"]')?.selectedOptions[0]?.textContent ?? ''
      if (paths() > before && document.body.textContent.includes('3 names')) break
    }
    const drawn = paths() > before
    const counted = document.body.textContent.includes('3 names')
    const save = [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Save a file for every name (3)'))
    if (!save || save.disabled) return ['no save button', font, drawn, counted].join('|')
    save.click()
    let status = ''
    for (let i = 0; i < 80; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
      if (status) break
    }
    return [folded, font !== '', drawn, counted, status.startsWith('Saved 3 files in ')].join('|')
  })()`)
  const savedNames = readdirSync(exportDir).sort()
  const nameFiles = savedNames.map((f) => readFileSync(join(exportDir, f), 'utf8'))
  check(
    'names in bulk saves one file per name',
    named === 'true|true|true|true|true' &&
      savedNames.join(',') === 'Anna (2).svg,Anna.svg,Ben.svg' &&
      nameFiles.every((f) => f.includes('<path')) &&
      nameFiles[1] !== nameFiles[2] &&
      nameFiles[0].replace('Anna (2)', 'Anna') === nameFiles[1],
    `${named}; ${savedNames.join(', ')}`
  )
  await shot('3-names')
  // put the job back as it was for the checks that follow
  await evaluate(`(async () => {
    Array.from(document.querySelectorAll('label')).find((l) => l.textContent.trim() === 'Add a name from a list').click()
    ${WAIT(300)}
    ${RADIO('Preview', 'On tumbler')}.click()
    ${WAIT(300)}
  })()`)

  const band = await evaluate(`(async () => {
    const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
    ${RADIO('Rotary type', 'Roller')}.click()
    ${WAIT(300)}
    button('Check it with a test band…')?.click()
    ${WAIT(300)}
    const offered = !!button('Save test band') && document.body.textContent.includes('Pointer reads')
    ${RADIO('Rotary type', 'Chuck')}.click()
    ${WAIT(300)}
    return offered
  })()`)
  check('roller rotary offers the seam test band', band)

  // A chuck has no choice of diameters any more: the file is made for the tumbler's largest one,
  // and that is the one shown to type in, under Rotary and under Export. A roller keeps its own.
  const chuck = await evaluate(`(async () => {
    const largest = '⌀ ' + Math.max(Number(${FIELD('Rim diameter')}), Number(${FIELD('Base diameter')})).toFixed(2) + ' mm'
    const shown = ${READOUT('Type into xTool Studio')}
    const choice = !!document.querySelector('select[aria-label="Diameter in software"]')
    const atLaser = ${READOUT('Rotary diameter to type in')}
    ${RADIO('Rotary type', 'Roller')}.click()
    ${WAIT(300)}
    const roller = [!!document.querySelector('select[aria-label="Diameter from"]'), ${READOUT('Effective rotary diameter')} !== '', ${READOUT('Type into xTool Studio')} === ''].join(',')
    ${RADIO('Rotary type', 'Chuck')}.click()
    ${WAIT(300)}
    return [shown === largest, choice, atLaser === shown, roller, ${READOUT('Type into xTool Studio')} === largest, shown].join('|')
  })()`)
  check('a chuck works from the largest diameter of the tumbler and shows it to type in', chuck.startsWith('true|false|true|true,true,true|true|'), chuck)

  // Size sets: two saved tumblers, the second taller, and the badge saved for both at once.
  const sizeSet = await evaluate(`(async () => {
    const savePreset = async (name) => {
      document.querySelector('button[title="Save these dimensions as a preset"]').click()
      ${WAIT(200)}
      const input = document.querySelector('input[aria-label="Preset name"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, name)
      input.dispatchEvent(new Event('input', { bubbles: true }))
      ${WAIT(100)}
      ${BUTTON('Save')}.click()
      ${WAIT(300)}
    }
    await savePreset('Smoke 20 oz')
    ${ENTER('Height', 240)}
    ${WAIT(300)}
    await savePreset('Smoke 40 oz')
    const pick = (name) => {
      const select = document.querySelector('select[aria-label="Saved tumblers"]')
      const value = [...select.options].find((o) => o.textContent === name).value
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value)
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
    pick('Smoke 20 oz')
    ${WAIT(300)}
    const label = (text) => Array.from(document.querySelectorAll('[data-size-set] label')).find((l) => l.textContent.trim() === text)
    if (!label('Smoke 20 oz') || !label('Smoke 40 oz')) return 'no tumblers to pick'
    label('Smoke 20 oz').click()
    label('Smoke 40 oz').click()
    ${CHOOSE('Design size on other tumblers', 'height')}
    ${WAIT(200)}
    const save = ${BUTTON('Save a file for each tumbler (2)')}
    if (!save || save.disabled) return 'no save button'
    save.click()
    let status = ''
    for (let i = 0; i < 80; i++) {
      ${WAIT(250)}
      status = Array.from(document.querySelectorAll('[role="status"]')).map((e) => e.textContent).find((t) => t.startsWith('Saved 2 files')) ?? ''
      if (status) break
    }
    document.querySelector('[data-size-set]')?.scrollIntoView({ block: 'center' })
    return status
  })()`)
  await shot('size-sets')
  // tidy up: the presets go again, and the tumbler is the one the job started with
  await evaluate(`(async () => {
    for (const name of ['Smoke 40 oz', 'Smoke 20 oz']) {
      const select = document.querySelector('select[aria-label="Saved tumblers"]')
      const value = [...select.options].find((o) => o.textContent === name).value
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value)
      select.dispatchEvent(new Event('change', { bubbles: true }))
      ${WAIT(200)}
      document.querySelector('button[title="Delete the selected preset"]').click()
      ${WAIT(200)}
    }
  })()`)
  // the files start with the artwork's name and end with the tumbler's
  const sizeFiles = [' Smoke 20 oz.svg', ' Smoke 40 oz.svg'].map((end) => join(exportDir, readdirSync(exportDir).find((f) => f.endsWith(end)) ?? 'missing'))
  const sizeWidths = sizeFiles.map((f) => (existsSync(f) ? Number(/width="([\d.]+)mm"/.exec(readFileSync(f, 'utf8'))?.[1] ?? 0) : 0))
  check(
    'size sets save the design for every chosen tumbler, each its own size',
    sizeSet.startsWith('Saved 2 files') && sizeWidths[0] > 0 && sizeWidths[1] > sizeWidths[0] * 1.2,
    `${sizeSet}; widths ${sizeWidths.join(', ')}`
  )

  // Pattern wrap: the image loaded above becomes the shape that is repeated. The count the app
  // states is the reference. A copy cut at the seam is drawn as two groups, the second with
  // "-b" after its name.
  const copies = await evaluate(`(async () => {
    ${RADIO('Design type', 'Pattern wrap')}.click()
    ${RADIO('Preview', 'Flat')}.click()
    const drawn = () => new Set(
      [...document.querySelectorAll('svg[role="img"] g[id^="copy-"]')].filter((g) => g.querySelector('image')).map((g) => g.id.replace(/-b$/, ''))
    ).size
    const stated = () => Number(
      [...document.querySelectorAll('div')].find((e) => e.children.length === 0 && e.textContent === 'Shapes on the tumbler')?.nextElementSibling?.textContent
    )
    let n = 0
    let want = NaN
    for (let i = 0; i < 80; i++) {
      await new Promise((r) => setTimeout(r, 250))
      n = drawn()
      want = stated()
      if (want >= 1 && n === want && !document.body.textContent.includes('warping image')) break
    }
    return n + ' of ' + want
  })()`)
  const [drawn, stated] = copies.split(' of ').map(Number)
  check('pattern repeats an image shape', stated >= 1 && drawn === stated, `${copies} copies drawn`)
  await shot('4-pattern-image')

  const motif = await evaluate(`(async () => {
    const listed = document.querySelectorAll('button[title="Remove shape"]').length
    document.querySelector('button[title="Remove shape"]')?.click()
    ${WAIT(800)}
    const groups = document.querySelectorAll('svg[role="img"] g[id^="copy-"]').length
    const paths = document.querySelectorAll('svg[role="img"] g[id^="copy-"] path').length
    return listed + ':' + (groups >= 1) + ':' + (paths >= 3 * groups)
  })()`)
  check('pattern repeats the test shape when nothing is loaded', motif === '1:true:true', motif)

  // Keep-out zones: a handle at the back takes shapes out of the pattern and is marked in the
  // picture of the file, in two pieces because the file is cut there. Taking it away again
  // brings the shapes back, and leaves the tumbler as the next run expects it.
  const zoned = await evaluate(`(async () => {
    const before = ${READOUT('Shapes on the tumbler')}
    const heading = document.querySelector('section[data-section="tapered-tumbler.zones"] button[aria-expanded]')
    if (heading.getAttribute('aria-expanded') !== 'true') heading.click()
    ${WAIT(200)}
    ${BUTTON('Handle')}.click()
    ${UNTIL(`document.querySelector('svg[role="img"] g[data-zone]') && ${READOUT('Left out at a keep-out zone')} !== ''`)}
    const marks = [...document.querySelectorAll('svg[role="img"] g[data-zone]')].map((g) => g.dataset.zone + ' in ' + (g.querySelector('path').getAttribute('d').split('Z').length - 1))
    return [before, ${READOUT('Shapes on the tumbler')}, ${READOUT('Left out at a keep-out zone')}, marks.join(',')].join('|')
  })()`)
  await shot('4b-pattern-zone')
  const unzoned = await evaluate(`(async () => {
    document.querySelector('button[aria-label="Remove Handle"]').click()
    ${UNTIL(`!document.querySelector('svg[role="img"] g[data-zone]')`)}
    ${WAIT(400)}
    const heading = document.querySelector('section[data-section="tapered-tumbler.zones"] button[aria-expanded]')
    heading.click()
    return ${READOUT('Shapes on the tumbler')} + '|' + ${READOUT('Left out at a keep-out zone')} + '|' + document.querySelectorAll('[data-zone-card]').length
  })()`)
  const [shapesBefore, shapesWith, shapesOut, zoneMarks] = zoned.split('|')
  check(
    'a keep-out zone takes shapes out of the pattern and is marked in the picture',
    +shapesOut > 0 && +shapesWith < +shapesBefore && zoneMarks === 'Handle in 2' && unzoned === `${shapesBefore}||0`,
    `${zoned} then ${unzoned}`
  )

  const patternCanvas = await evaluate(`(async () => {
    ${RADIO('Preview', 'On tumbler')}.click()
    ${WAIT(2500)}
    const c = document.querySelector('canvas')
    return c ? c.width * c.height : 0
  })()`)
  check('3D preview draws the pattern', patternCanvas > 0)
  await shot('5-pattern-tumbler')

  // ---------------------------------------------------------------- panels and settings
  const hidden = await evaluate(`(async () => {
    document.querySelector('button[aria-label="Hide the left panel"]').click()
    ${WAIT(200)}
    const one = ${PANELS}
    ${KEY({ key: '2', code: 'Digit2', ctrlKey: true })}
    ${WAIT(200)}
    return one + ' | ' + ${PANELS}
  })()`)
  check('panels hide, by button and by Ctrl+2', hidden === 'left:false right:true | left:false right:false', hidden)
  await shot('6-panels-hidden')
  const shown = await evaluate(`(async () => {
    document.querySelector('aside[data-panel="left"] > button').click()
    ${WAIT(200)}
    const one = ${PANELS}
    await ${MENU_ITEM('view', 'Right panel')}
    return one + ' | ' + ${PANELS}
  })()`)
  check('panels come back, by their strip and by the View menu', shown === 'left:true right:false | left:true right:true', shown)

  const settings = await evaluate(`(async () => {
    const opened = await ${MENU_ITEM('file', 'Settings')}
    const title = document.querySelector('dialog[open] h2')?.textContent
    const mm = ${FIELD('Rim diameter')}
    ;[...document.querySelectorAll('dialog [role="radiogroup"][aria-label="Units"] button')].find((b) => b.textContent === 'Inches').click()
    ${WAIT(300)}
    const inches = ${FIELD('Rim diameter')}
    ;[...document.querySelectorAll('dialog button')].find((b) => b.textContent === 'Restore defaults').click()
    ${WAIT(300)}
    const back = ${FIELD('Rim diameter')}
    ;[...document.querySelectorAll('dialog button')].find((b) => b.textContent === 'Done').click()
    ${WAIT(300)}
    return [opened, title, mm, inches, back, !!document.querySelector('dialog[open]')].join(',')
  })()`)
  check('settings window changes the units and restores them', settings === 'true,Settings,89,3.504,89,false', settings)

  const updates = await evaluate(`(async () => {
    await ${MENU_ITEM('file', 'Settings')}
    const toggle = document.querySelector('dialog[open] [data-settings="updates"] input[type="checkbox"]')
    const on = toggle?.checked
    toggle?.click()
    ${WAIT(200)}
    const off = document.querySelector('dialog[open] [data-settings="updates"] input[type="checkbox"]')?.checked
    const saved = JSON.parse(localStorage.getItem('engraving-tools:app')).state.checkOnStart
    document.querySelector('dialog[open] [data-settings="updates"] input[type="checkbox"]')?.click()
    ${WAIT(200)}
    ;[...document.querySelectorAll('dialog button')].find((b) => b.textContent === 'Done').click()
    ${WAIT(300)}
    const opened = await ${MENU_ITEM('help', 'Check for updates')}
    const title = document.querySelector('dialog[open] h2')?.textContent
    const shown = document.querySelector('dialog[open] [data-update-state]')?.dataset.updateState ?? ''
    document.querySelector('dialog[open] button[aria-label="Close"]')?.click()
    ${WAIT(300)}
    return [on, off, saved, opened, title, shown.split(':')[0], !!document.querySelector('dialog[open]')].join(',')
  })()`)
  check(
    'updates: the switch in Settings is kept, and Help > Check for updates opens its window',
    updates === `true,false,false,true,Updates,${packaged ? 'installed' : 'dev'},false`,
    updates
  )

  // The tool bar: tools in groups that fold, a tool opened by typing its name, and tools pinned and hidden.
  const bar = await evaluate(`(async () => {
    const rail = 'nav[aria-label="Tools"]'
    const groups = [...document.querySelectorAll(rail + ' button[data-group]')].map((b) => b.dataset.group).join(',')
    document.querySelector(rail + ' button[data-group="workshop"]').click()
    ${WAIT(200)}
    const folded = !document.querySelector(rail + ' button[data-tool-id="kerf-gauge"]') && document.querySelector(rail + ' button[data-group="workshop"]').textContent.includes('+2')
    document.querySelector(rail + ' button[data-group="workshop"]').click()
    ${WAIT(200)}
    const unfolded = !!document.querySelector(rail + ' button[data-tool-id="kerf-gauge"]')

    ${KEY({ key: 'k', code: 'KeyK', ctrlKey: true })}
    ${WAIT(300)}
    const finder = document.querySelector('dialog[open] h2')?.textContent
    ${TYPE('Tool to open', 'night sky')}
    ${WAIT(200)}
    const found = [...document.querySelectorAll('dialog[open] [role="option"]')].map((o) => o.id.replace('tool-finder-', '')).join(',')
    document.querySelector('input[aria-label="Tool to open"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    ${WAIT(600)}
    const opened = document.querySelector(rail + ' [aria-current="page"]')?.dataset.toolId + ':' + !!document.querySelector('dialog[open]')

    const menuOf = async (id) => {
      const b = document.querySelector(rail + ' button[data-tool-id="' + id + '"]')
      const box = b.getBoundingClientRect()
      b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 10, clientY: box.top + 10 }))
      ${WAIT(200)}
    }
    const choose = async (label) => {
      ;[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((b) => b.textContent.includes(label)).click()
      ${WAIT(200)}
    }
    await menuOf('puzzle-maker')
    await choose('Pin to the top')
    const top = [...document.querySelectorAll(rail + ' button')].slice(0, 2).map((b) => b.dataset.group ?? b.dataset.toolId).join(',')
    await menuOf('jig-layout')
    await choose('Hide from the bar')
    const hidden = !document.querySelector(rail + ' button[data-tool-id="jig-layout"]')

    // Settings shows the choices, and puts the bar back
    ${KEY({ key: ',', code: 'Comma', ctrlKey: true })}
    ${WAIT(400)}
    const inSettings = !document.querySelector('[data-show-tool="jig-layout"]').checked + ':' + document.querySelector('[data-pin-tool="puzzle-maker"]').getAttribute('aria-pressed')
    ;[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent === 'Show every tool, none pinned').click()
    ${WAIT(200)}
    ;[...document.querySelectorAll('dialog button')].find((b) => b.textContent === 'Done').click()
    ${WAIT(300)}
    const back = !!document.querySelector(rail + ' button[data-tool-id="jig-layout"]') + ':' + !document.querySelector(rail + ' button[data-group="pinned"]')
    ${TOOL('Tumbler')}
    ${WAIT(400)}
    return [groups, folded, unfolded, finder, found, opened, top, hidden, inSettings, back].join(' | ')
  })()`)
  check(
    'tool bar: groups fold, Ctrl+K opens a tool by name, tools are pinned and hidden and come back in Settings',
    bar === 'tumbler,artwork,maps,cut,workshop | true | true | Open a tool | star-map | star-map:false | pinned,puzzle-maker | true | true:true | true:true',
    bar
  )

  // ---------------------------------------------------------------- the other tools
  // The kerf tool: draw the test piece, enter a result, save it as a material and remove it again.
  const kerf = await evaluate(`(async () => {
    ${TOOL('Kerf')}
    ${WAIT(500)}
    const drawn = document.querySelectorAll('svg[aria-label="Kerf test piece"] path').length
    const sections = [...document.querySelectorAll('section[data-section]')].map((s) => s.dataset.section).join(',')
    ${TYPE('Material', 'Smoke check material')}
    ${CHOOSE('Top row, X', '4')}
    ${CHOOSE('Side row, Y', '5')}
    ${WAIT(300)}
    const kerfs = [...document.querySelectorAll('aside .tabular.text-accent')].map((e) => e.textContent).join(',')
    ${BUTTON('Save kerf for this material')}.click()
    ${WAIT(500)}
    const stored = JSON.parse((await window.desktop.loadData('materials')) ?? '{}').materials ?? []
    const saved = stored.some((m) => m.name === 'Smoke check material' && m.kerfX === 0.15 && m.kerfY === 0.2)
    return [drawn, sections, kerfs, saved].join('|')
  })()`)
  check(
    'kerf tool draws its test piece and saves a material',
    kerf === '3|kerf-gauge.piece,kerf-gauge.fit,kerf-gauge.materials|0.15 mm,0.20 mm|true',
    kerf
  )
  await shot('tool-kerf')
  await evaluate(`(async () => {
    document.querySelector('button[title="Remove Smoke check material"]')?.click()
    ${WAIT(300)}
  })()`)

  // The jig tool: a bed full of pockets, and a different number of them for another shape.
  const jig = await evaluate(`(async () => {
    const fits = () => [...document.querySelectorAll('aside .tabular')].map((e) => e.textContent).find((t) => /^\\d+ items?$/.test(t))
    ${TOOL('Jig')}
    ${WAIT(500)}
    ${BUTTON('Circle')}.click()
    ${WAIT(300)}
    const paths = document.querySelectorAll('svg[aria-label="Jig layout on the bed"] path').length
    const full = fits()
    ${BUTTON('Rectangle')}.click()
    ${WAIT(300)}
    const rect = fits()
    return [paths >= 4, !!full, !!rect && rect !== full].join('|')
  })()`)
  check('jig tool lays pockets out on the bed', jig === 'true|true|true', jig)
  await shot('tool-jig')

  // The cut outline tool: the sample artwork gets a cut line with a tab, and the piece is shorter without the tab.
  const outline = await evaluate(`(async () => {
    const size = () => [...document.querySelectorAll('aside .tabular')].map((e) => e.textContent).find((t) => t.includes('×'))
    const height = () => Number(/× ([\\d.]+)/.exec(size() ?? '')?.[1])
    ${TOOL('Outline')}
    ${WAIT(500)}
    document.querySelector('button[data-sample]').click()
    ${WAIT(500)}
    ${BUTTON('Tab with a hole')}.click()
    ${WAIT(300)}
    const svg = document.querySelector('svg[aria-label="Artwork with its cut line"]')
    const red = svg ? svg.querySelectorAll('#cut path[stroke="#ff0000"]').length : 0
    const closed = svg ? (svg.querySelector('#cut path').getAttribute('d').match(/Z/g) ?? []).length : 0
    const withTab = height()
    ${BUTTON('None')}.click()
    ${WAIT(300)}
    const plain = height()
    ${BUTTON('Tab with a hole')}.click()
    ${WAIT(300)}
    return [red, closed, withTab > plain, plain > 30].join('|')
  })()`)
  check('cut outline tool draws a cut line with a hanging tab', outline === '1|2|true|true', outline)
  await shot('tool-cut-outline')

  // The inlay maker: the sample design becomes a pocket and a plug a colour, saved as one file for the base and one a colour.
  const inlaid = await evaluate(`(async () => {
    const pieces = () => [...document.querySelectorAll('aside .tabular')].map((e) => e.textContent).find((t) => / in \\d+ colours?$/.test(t)) ?? ''
    ${TOOL('Inlay')}
    ${WAIT(500)}
    document.querySelector('button[data-sample]').click()
    ${WAIT(800)}
    const whole = document.querySelectorAll('svg[aria-label="The finished inlay"] path').length
    const all = pieces()
    ${CHOOSE('Show', 'base')}
    ${WAIT(400)}
    const base = document.querySelectorAll('svg[aria-label="The file for the base"] #cut path[stroke="#ff0000"]').length
    const map = document.querySelectorAll('svg[aria-label="The file for the base"] #guide path[stroke="#00a651"]').length
    ${CHOOSE('Material for colour 3', 'base')}
    ${WAIT(500)}
    const fewer = pieces()
    ${CHOOSE('Material for colour 3', '')}
    ${WAIT(500)}
    ${CHOOSE('Show', 'part:1')}
    ${WAIT(400)}
    const plug = document.querySelectorAll('svg[aria-label="The file for colour 2"] #cut path[stroke="#ff0000"]').length
    const save = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Save 4 files…')
    if (!save || save.disabled) return ['no save button', whole, all, base, map, fewer, plug].join('|')
    save.click()
    let status = ''
    for (let i = 0; i < 80; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
      if (status) break
    }
    ${CHOOSE('Show', 'whole')}
    ${WAIT(300)}
    return [whole >= 3, all, base, map, fewer, plug, status.startsWith('Saved 4 files in ')].join('|')
  })()`)
  const inlayFiles = readdirSync(exportDir).filter((f) => f.includes(' inlay ')).sort()
  const inlayTexts = inlayFiles.map((f) => readFileSync(join(exportDir, f), 'utf8'))
  check(
    'inlay maker makes a pocket and a plug a colour, and saves a file for each',
    inlaid === 'true|3 in 3 colours|1|2|2 in 2 colours|1|true' &&
      inlayFiles.join(',') === 'sample-medallion inlay base.svg,sample-medallion inlay colour 1.svg,sample-medallion inlay colour 2.svg,sample-medallion inlay colour 3.svg' &&
      inlayTexts.every((f) => f.includes('id="cut"') && f.includes('#ff0000')) &&
      inlayTexts[0].includes('id="guide"'),
    `${inlaid}; ${inlayFiles.join(', ')}`
  )
  await shot('tool-inlay')

  // The stencil tool: every island of the lettering and of the sample artwork gets two bridges, and a click in the
  // picture takes a bridge away or adds one.
  const STENCIL = `([...document.querySelectorAll('aside .tabular')].map((e) => e.textContent).find((t) => /^\\d+ islands?, \\d+ bridges?$/.test(t)) ?? '')`
  // The stencil is worked out in the background: wait until what it shows has stopped changing.
  const STENCIL_SETTLED = `${WAIT(300)}; for (let i = 0, last = null; i < 30; i++) { const now = ${STENCIL} + document.querySelectorAll('svg[aria-label="The stencil"] path').length; if (now === last) break; last = now; ${WAIT(200)} }`
  // where a point of the drawing, in its millimetres, is in the window
  const ON_STENCIL = (x, y) => `(() => {
    const m = document.querySelector('svg[aria-label="The stencil"]').getScreenCTM()
    return { x: m.a * ${x} + m.e, y: m.d * ${y} + m.f }
  })()`
  const lettering = await evaluate(`(async () => {
    ${TOOL('Stencil')}
    let text = ''
    for (let i = 0; i < 40 && !text; i++) {
      ${WAIT(250)}
      text = ${STENCIL}
    }
    ${RADIO('What to cut out', 'Artwork')}.click()
    ${WAIT(300)}
    document.querySelector('button[data-sample]').click()
    ${STENCIL_SETTLED}
    const blue = document.querySelectorAll('svg[aria-label="The stencil"] path[fill="#3b82f6"]').length
    return [text, ${STENCIL}, blue].join('|')
  })()`)
  // the sample's ring is 40 across with a band 9 wide: its bridges stand in the top and the bottom of the band
  const top = await evaluate(ON_STENCIL(20, 4.5))
  await click(top.x, top.y)
  const one = await evaluate(`(async () => {
    ${STENCIL_SETTLED}
    return ${STENCIL} + '|' + document.body.textContent.includes('One island hangs by a single bridge')
  })()`)
  const bottom = await evaluate(ON_STENCIL(20, 35.5))
  await click(bottom.x, bottom.y)
  const none = await evaluate(`(async () => {
    ${STENCIL_SETTLED}
    const red = document.querySelectorAll('svg[aria-label="The stencil"] path[fill="#e5484d"]').length
    return ${STENCIL} + '|' + document.body.textContent.includes('One island is not held') + '|' + red
  })()`)
  const side = await evaluate(ON_STENCIL(4.5, 20))
  await click(side.x, side.y)
  const added = await evaluate(`(async () => {
    ${STENCIL_SETTLED}
    const held = ${STENCIL} + '|' + document.body.textContent.includes('is not held')
    ${BUTTON('Place them automatically again')}.click()
    ${STENCIL_SETTLED}
    return held + '|' + ${STENCIL}
  })()`)
  check(
    'stencil tool bridges every island, and a click removes or adds a bridge',
    lettering === '2 islands, 4 bridges|2 islands, 4 bridges|1' &&
      one === '2 islands, 3 bridges|true' &&
      none === '2 islands, 2 bridges|true|1' &&
      added === '2 islands, 3 bridges|false|2 islands, 4 bridges',
    [lettering, one, none, added].join('; ')
  )
  await shot('tool-stencil')
  await evaluate(`(async () => {
    ${RADIO('What to cut out', 'Lettering')}.click()
    ${WAIT(300)}
  })()`)

  // The monogram maker: the three styles are drawn from a font on the computer, with a frame around.
  const SIZE = `(document.querySelector('svg[aria-label="The monogram"] text')?.textContent ?? '')`
  const monogram = await evaluate(`(async () => {
    ${TOOL('Monogram')}
    let drawn = 0
    for (let i = 0; i < 40 && !drawn; i++) {
      ${WAIT(250)}
      drawn = document.querySelectorAll('svg[aria-label="The monogram"] path').length
    }
    const circle = ${SIZE}
    ${TYPE('Letters', 'ABCDE')}
    ${WAIT(400)}
    const tooMany = document.body.textContent.includes('holds up to 4 letters')
    ${TYPE('Letters', 'ABC')}
    ${WAIT(400)}
    ${CHOOSE('Frame', 'none')}
    ${WAIT(400)}
    const bare = ${SIZE}
    ${CHOOSE('Frame', 'wreath')}
    ${WAIT(600)}
    const wreath = parseFloat(${SIZE}) > 70
    ${RADIO('Style', 'Interlocking')}.click()
    ${WAIT(600)}
    const lock = ${SIZE}
    ${RADIO('Where letters cross', 'Joined')}.click()
    ${WAIT(600)}
    const joined = ${SIZE} === lock && !document.querySelector('input[aria-label="Clear line"]')
    ${RADIO('Where letters cross', 'Woven')}.click()
    ${RADIO('Style', 'Split')}.click()
    ${WAIT(600)}
    const split = ${SIZE}
    ${TYPE('Name', '')}
    ${WAIT(400)}
    const noName = document.body.textContent.includes('Type the name that goes across the middle.')
    ${TYPE('Name', 'ANDERSON')}
    // back to how the tool starts
    ${CHOOSE('Frame', 'ring')}
    ${RADIO('Style', 'Circle')}.click()
    ${WAIT(400)}
    return [drawn > 0, circle, tooMany, bare, wreath, lock !== '' && lock !== circle, joined, split !== '' && split !== lock, noName, ${SIZE}].join('|')
  })()`)
  check('monogram maker draws a circle, interlocking and split monogram, with a frame', monogram === 'true|66.4 × 66.4 mm|true|60.0 × 60.0 mm|true|true|true|true|true|66.4 × 66.4 mm', monogram)
  await shot('tool-monogram')

  // The tag maker: a list gives one tag per line, laid out on sheets and saved as one file a sheet.
  const tagList = Array.from({ length: 26 }, (_, i) => `Guest ${i + 1} | Table ${(i % 6) + 1}`).join('\n')
  const tags = await evaluate(`(async () => {
    ${TOOL('Tags')}
    ${WAIT(500)}
    const panels = ${PANELS}
    ${TYPE('List', tagList)}
    let drawn = 0
    for (let i = 0; i < 40; i++) {
      ${WAIT(250)}
      drawn = document.querySelectorAll('svg[aria-label="The tag"] path').length
      if (drawn >= 2 && document.body.textContent.includes('26 tags on 2 sheets')) break
    }
    const laidOut = document.body.textContent.includes('26 tags on 2 sheets')
    ${RADIO('Preview', 'Sheet')}.click()
    ${WAIT(500)}
    const sheet = document.querySelectorAll('svg[aria-label="The sheet of tags"] path').length
    const save = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Save 2 sheets')
    if (!save || save.disabled) return ['no save button', panels, drawn, laidOut, sheet].join('|')
    save.click()
    let status = ''
    for (let i = 0; i < 80; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
      if (status) break
    }
    return [panels, drawn >= 2, laidOut, sheet > drawn, status.startsWith('Saved 2 files in ')].join('|')
  })()`)
  const tagFiles = readdirSync(exportDir).filter((f) => f.startsWith('tags sheet')).sort()
  const tagSheets = tagFiles.map((f) => readFileSync(join(exportDir, f), 'utf8'))
  check(
    'tag maker lays a list out on sheets and saves one file a sheet',
    tags === 'left:true right:true|true|true|true|true' &&
      tagFiles.join(',') === 'tags sheet 1.svg,tags sheet 2.svg' &&
      tagSheets.every((f) => f.includes('id="engrave"') && f.includes('id="cut"') && f.includes('#ff0000')) &&
      tagSheets[0].length > tagSheets[1].length,
    `${tags}; ${tagFiles.join(', ')}`
  )
  await shot('tool-tags')
  // back to a single tag with no list, as the tool starts
  await evaluate(`(async () => {
    ${TYPE('List', '')}
    ${RADIO('Preview', 'One tag')}.click()
    ${WAIT(300)}
  })()`)

  // The stand maker: slots are drawn for the thickness and the kerf, and a base for a sign with a tongue saves the sign too.
  const SLOT = `document.querySelector('aside').textContent.match(/Slots drawn([\\d.]+ mm) wide/)?.[1]`
  const stand = await evaluate(`(async () => {
    ${TOOL('Stand')}
    ${WAIT(500)}
    const side = document.querySelectorAll('svg[aria-label="The stand from the side"] path').length
    const feet = document.body.textContent.includes('2 × foot') + ' ' + ${SLOT}
    ${RADIO('Show', 'Parts')}.click()
    ${WAIT(300)}
    const parts = document.querySelectorAll('svg[aria-label="The parts to cut"] path').length
    ${RADIO('Stand', 'Easel')}.click()
    ${WAIT(300)}
    const easel = document.body.textContent.includes('2 × side') && document.body.textContent.includes('1 × bar')
    ${RADIO('Stand', 'Base')}.click()
    ${WAIT(300)}
    const tongue = Array.from(document.querySelectorAll('aside label')).find((l) => l.textContent.trim() === 'The sign has a tongue')
    tongue.click()
    ${WAIT(300)}
    const save = ${BUTTON('Save 2 files…')}
    if (!save || save.disabled) return ['no save button', side, feet, parts, easel].join('|')
    save.click()
    let status = ''
    for (let i = 0; i < 80; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
      if (status) break
    }
    // back to how the tool starts
    tongue.click()
    ${RADIO('Stand', 'Feet')}.click()
    ${WAIT(300)}
    return [side > 0, feet, parts > 0, easel, status.startsWith('Saved 2 files in ')].join('|')
  })()`)
  const standFiles = readdirSync(exportDir).filter((f) => f === 'stand slotted base.svg' || f === 'sign with tongue.svg').sort()
  const standTexts = standFiles.map((f) => readFileSync(join(exportDir, f), 'utf8'))
  check(
    'stand maker draws slots for the kerf, and saves a base and the sign with its tongue',
    stand === 'true|true 2.85 mm|true|true|true' &&
      standFiles.join(',') === 'sign with tongue.svg,stand slotted base.svg' &&
      standTexts.every((f) => f.includes('id="cut"') && f.includes('#ff0000')) &&
      standTexts[1].includes('Slots are drawn 2.85 mm wide'),
    `${stand}; ${standFiles.join(', ')}`
  )
  await shot('tool-stand')

  // The crate maker: crates in 3D, stacked, one and pulled apart, and the parts of two crates saved as one file a sheet.
  const PANELS3D = `document.querySelector('[aria-label="The crate in 3D"]')?.dataset.panels`
  const crate = await evaluate(`(async () => {
    ${TOOL('Crate')}
    ${WAIT(500)}
    ${UNTIL(`${PANELS3D}`)}
    const stacked = ${PANELS3D}
    ${RADIO('Crates', 'One')}.click()
    ${WAIT(300)}
    const one = ${PANELS3D}
    ${RADIO('Crates', 'Apart')}.click()
    ${WAIT(300)}
    const apart = ${PANELS3D}
    const holds = document.querySelector('aside').textContent.includes('6.0 litres')
    ${RADIO('Show', 'Sheets')}.click()
    ${WAIT(400)}
    const lines = document.querySelectorAll('svg[aria-label="The parts on sheets"] path').length
    ${ENTER('Crates to cut', 2)}
    ${WAIT(400)}
    const save = ${BUTTON('Save 3 files…')}
    if (!save || save.disabled) return ['no save button', stacked, one, apart, holds, lines].join('|')
    save.click()
    let status = ''
    for (let i = 0; i < 80; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
      if (status) break
    }
    // back to how the tool starts
    ${ENTER('Crates to cut', 1)}
    ${RADIO('Show', '3D')}.click()
    ${WAIT(300)}
    ${RADIO('Crates', 'Stacked')}.click()
    ${WAIT(300)}
    return [stacked, one, apart, holds, lines > 5, status.startsWith('Saved 3 files in ')].join('|')
  })()`)
  const crateFiles = readdirSync(exportDir).filter((f) => /^crate sheet \d of 3\.svg$/.test(f)).sort()
  const crateTexts = crateFiles.map((f) => readFileSync(join(exportDir, f), 'utf8'))
  check(
    'crate maker shows crates stacked, one and apart, and saves two crates as three sheets',
    crate === '10|5|5|true|true|true' &&
      crateFiles.length === 3 &&
      crateTexts.every((f) => f.includes('id="cut"') && f.includes('#ff0000') && f.includes('Parts for 2 stackable crates') && f.includes('width="498mm"')),
    `${crate}; ${crateFiles.join(', ')}`
  )
  await shot('tool-crate')

  // The box maker: a box with a lift-off and a sliding lid, a carcass with drawers and a lantern in 3D, worked out
  // in the background, and the parts of a box saved.
  const BOX3D = `document.querySelector('[aria-label$=" in 3D"]')?.dataset.panels`
  const boxes = await evaluate(`(async () => {
    ${TOOL('Box')}
    const tap = (b, what) => { if (!b) throw new Error('box maker has no ' + what); b.click() }
    ${WAIT(500)}
    ${UNTIL(`${BOX3D} === '7'`)}
    const lift = ${BOX3D}
    tap(${RADIO('Lid', 'Sliding')}, 'Lid Sliding')
    ${UNTIL(`${BOX3D} === '12'`)}
    const slide = ${BOX3D}
    tap(${RADIO('What to make', 'Drawers')}, 'What to make Drawers')
    ${UNTIL(`${BOX3D} === '20'`)}
    const drawers = ${BOX3D} + ':' + (document.querySelector('[data-box-parts]')?.textContent ?? 'none').includes('3 × drawer front')
    tap(${RADIO('What to make', 'Lantern')}, 'What to make Lantern')
    ${UNTIL(`${BOX3D} === '7'`)}
    const lantern = ${BOX3D}
    tap(${RADIO('What to make', 'Box')}, 'What to make Box')
    ${WAIT(300)}
    tap(${RADIO('Lid', 'Lift-off')}, 'Lid Lift-off')
    ${UNTIL(`${BOX3D} === '7'`)}
    tap(${RADIO('Show', 'Sheets')}, 'Show Sheets')
    ${WAIT(400)}
    const lines = document.querySelectorAll('svg[aria-label="The parts on sheets"] path').length
    tap(${BUTTON('Save the parts')}, 'Save the parts')
    let status = ''
    for (let i = 0; i < 80 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    tap(${RADIO('Show', '3D')}, 'Show 3D')
    ${WAIT(300)}
    return [lift, slide, drawers, lantern, lines > 5, status.startsWith('Saved ')].join('|')
  })()`)
  const boxFile = existsSync(join(exportDir, 'box parts.svg')) ? readFileSync(join(exportDir, 'box parts.svg'), 'utf8') : ''
  check(
    'box maker makes a box with either lid, drawers and a lantern, and saves the parts',
    boxes === '7|12|20:true|7|true|true' && boxFile.includes('id="cut"') && boxFile.includes('Parts for a box'),
    boxes
  )
  await shot('tool-box')

  // The divider maker: a grid sized to a typed-in room, the same grid taken from the crate maker, tabs through the
  // walls with a file of wall slots, and the dividers saved.
  const dividers = await evaluate(`(async () => {
    ${TOOL('Dividers')}
    ${WAIT(500)}
    const tap = (b, what) => { if (!b) throw new Error('divider maker has no ' + what); b.click() }
    const grid = () => document.querySelector('[aria-label="The dividers from above"]')?.dataset.compartments
    const plan = grid()
    tap(${RADIO('Room from', 'Crate')}, 'Room from Crate')
    ${WAIT(300)}
    const crate = document.body.textContent.includes('Inside the crate in the crate maker')
    tap(${RADIO('Room from', 'Typed in')}, 'Room from Typed in')
    tap(${RADIO('Ends', 'In wall slots')}, 'Ends In wall slots')
    ${WAIT(300)}
    tap(${RADIO('Show', '3D')}, 'Show 3D')
    ${UNTIL(`document.querySelector('[aria-label="The dividers in 3D"]')?.dataset.panels === '4'`)}
    const panels = document.querySelector('[aria-label="The dividers in 3D"]')?.dataset.panels
    tap(${RADIO('Show', 'Sheets')}, 'Show Sheets')
    ${WAIT(300)}
    const lines = document.querySelectorAll('svg[aria-label="The parts on sheets"] path').length
    tap(${BUTTON('Save 2 files…')}, 'Save 2 files')
    let status = ''
    for (let i = 0; i < 40 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    tap(${RADIO('Ends', 'Loose')}, 'Ends Loose')
    tap(${RADIO('Show', 'From above')}, 'Show From above')
    ${WAIT(300)}
    return [plan, crate, panels, lines > 2, status.startsWith('Saved 2 files')].join('|')
  })()`)
  const slotFile = existsSync(join(exportDir, 'wall slots.svg')) ? readFileSync(join(exportDir, 'wall slots.svg'), 'utf8') : ''
  const dividerFile = existsSync(join(exportDir, 'dividers parts.svg')) ? readFileSync(join(exportDir, 'dividers parts.svg'), 'utf8') : ''
  check(
    'divider maker makes a slotted grid for a room or a crate, with tabs and wall slots, and saves it',
    dividers === '4x2|true|4|true|true' && dividerFile.includes('id="cut"') && slotFile.includes('id="guide"') && slotFile.includes('id="cut"'),
    dividers
  )
  await shot('tool-dividers')

  // The living hinge maker: a hinge worked out for a bend, test strips, the hinge saved, and kept as one that bent well.
  const hinge = await evaluate(`(async () => {
    ${TOOL('Hinge')}
    ${WAIT(500)}
    const tap = (b, what) => { if (!b) throw new Error('hinge maker has no ' + what); b.click() }
    const facts = document.querySelector('[data-hinge]')?.textContent ?? ''
    const rows = facts.includes('Rows of cuts19')
    const cutLines = document.querySelectorAll('svg[aria-label="The hinge"] path').length
    tap(${RADIO('Show', 'Test strips')}, 'Show Test strips')
    ${WAIT(300)}
    const strips = !!document.querySelector('svg[aria-label="The test strips"]')
    tap(${RADIO('Show', 'Panel')}, 'Show Panel')
    tap(${BUTTON('Save the hinge')}, 'Save the hinge')
    let status = ''
    for (let i = 0; i < 40 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    ${TYPE('Hinge material', 'Smoke birch')}
    ${WAIT(100)}
    tap(${BUTTON('Keep this hinge')}, 'Keep this hinge')
    ${UNTIL(`!!document.querySelector('[data-kept-hinges]')`)}
    const kept = (document.querySelector('[data-kept-hinges]')?.textContent ?? '').includes('Smoke birch')
    const forget = document.querySelector('button[aria-label="Forget the hinge for Smoke birch"]')
    if (forget) forget.click()
    ${WAIT(200)}
    return [rows, cutLines > 0, strips, status.startsWith('Saved '), kept, !document.querySelector('[data-kept-hinges]')].join('|')
  })()`)
  const hingeFileText = existsSync(join(exportDir, 'living hinge.svg')) ? readFileSync(join(exportDir, 'living hinge.svg'), 'utf8') : ''
  check(
    'hinge maker works out a hinge for a bend, shows test strips, saves it and keeps one that bent well',
    hinge === 'true|true|true|true|true|true' && hingeFileText.includes('id="cut"') && hingeFileText.includes('id="cut-edge"'),
    hinge
  )
  await shot('tool-hinge')

  // The picture frame maker: a frame sized to the photo, an oval one, the layers in 3D, and the front and layers saved.
  const frame = await evaluate(`(async () => {
    ${TOOL('Frame')}
    ${WAIT(500)}
    const tap = (b, what) => { if (!b) throw new Error('frame maker has no ' + what); b.click() }
    const facts = document.querySelector('[data-frame]')?.textContent ?? ''
    const sized = facts.includes('Outside144.0 × 194.0 mm') && facts.includes('Window94.0 × 144.0 mm')
    tap(${RADIO('Frame shape', 'Oval')}, 'Frame shape Oval')
    ${WAIT(300)}
    const front = document.querySelectorAll('svg[aria-label="The front of the frame"] path').length > 0
    tap(${RADIO('Show', '3D')}, 'Show 3D')
    ${UNTIL(`document.querySelector('[aria-label="The frame in 3D"]')?.dataset.panels === '4'`)}
    const panels = document.querySelector('[aria-label="The frame in 3D"]')?.dataset.panels
    tap(${RADIO('Frame shape', 'Square corners')}, 'Frame shape Square corners')
    tap(${RADIO('Show', 'Layers')}, 'Show Layers')
    ${WAIT(300)}
    tap(${BUTTON('Save 2 files…')}, 'Save 2 files')
    let status = ''
    for (let i = 0; i < 40 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    tap(${RADIO('Show', 'Front')}, 'Show Front')
    ${WAIT(200)}
    return [sized, front, panels, status.startsWith('Saved 2 files')].join('|')
  })()`)
  const frameFront = existsSync(join(exportDir, 'frame front.svg')) ? readFileSync(join(exportDir, 'frame front.svg'), 'utf8') : ''
  const frameLayers = existsSync(join(exportDir, 'frame layers.svg')) ? readFileSync(join(exportDir, 'frame layers.svg'), 'utf8') : ''
  check(
    'frame maker sizes a frame to the photo, makes an oval one, shows it in 3D and saves the front and the layers',
    frame === 'true|true|4|true' && frameFront.includes('id="cut"') && frameLayers.includes('id="cut"'),
    frame
  )
  await shot('tool-frame')

  // The gear maker: a pair that meshes, a third gear and a rack added and taken away, and the gears saved.
  const gearsMade = await evaluate(`(async () => {
    ${TOOL('Gears')}
    ${WAIT(500)}
    const tap = (b, what) => { if (!b) throw new Error('gear maker has no ' + what); b.click() }
    const facts = () => document.querySelector('[data-gears]')?.textContent ?? ''
    const pair = facts().includes('Centres 1 to 281.0 mm') && facts().includes('Ratio1 : 2')
    const drawn = document.querySelectorAll('svg[aria-label="The gears meshing"] path').length
    tap(${BUTTON('Add a gear')}, 'Add a gear')
    ${WAIT(300)}
    const three = facts().includes('Centres 2 to 3')
    tap(document.querySelector('button[aria-label="Take gear 3 away"]'), 'Take gear 3 away')
    ${WAIT(300)}
    const back = !facts().includes('Centres 2 to 3')
    tap(${RADIO('Show', 'Sheets')}, 'Show Sheets')
    ${WAIT(300)}
    tap(${BUTTON('Save the gears')}, 'Save the gears')
    let status = ''
    for (let i = 0; i < 40 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    tap(${RADIO('Show', 'Meshing')}, 'Show Meshing')
    ${WAIT(200)}
    return [pair, drawn >= 3, three, back, status.startsWith('Saved ')].join('|')
  })()`)
  const gearFile = existsSync(join(exportDir, 'gears.svg')) ? readFileSync(join(exportDir, 'gears.svg'), 'utf8') : ''
  check(
    'gear maker meshes a pair, adds and takes away a gear, and saves the gears and plate',
    gearsMade === 'true|true|true|true|true' && gearFile.includes('id="cut"') && gearFile.includes('81 mm apart'),
    gearsMade
  )
  await shot('tool-gears')

  // The slice form: a sphere sliced in the background and shown in 3D, a heart, and the slices saved with their numbers.
  const slices = await evaluate(`(async () => {
    ${TOOL('Slices')}
    ${WAIT(500)}
    const tap = (b, what) => { if (!b) throw new Error('slice form has no ' + what); b.click() }
    const panels = () => document.querySelector('[aria-label="The slice form in 3D"]')?.dataset.panels
    ${UNTIL(`panels() === '12'`)}
    const sphere = panels()
    ${CHOOSE('Shape', 'heart')}
    ${UNTIL(`(document.querySelector('[data-slice-form]')?.textContent ?? '').includes('× 150.0') === false && panels() === '12'`)}
    const facts = document.querySelector('[data-slice-form]')?.textContent ?? ''
    ${CHOOSE('Shape', 'sphere')}
    ${WAIT(300)}
    tap(${RADIO('Show', 'Sheets')}, 'Show Sheets')
    ${UNTIL(`!!document.querySelector('svg[aria-label="The slices on sheets"]')`)}
    const scored = document.querySelectorAll('svg[aria-label="The slices on sheets"] path').length > 12
    tap(Array.from(document.querySelectorAll('button')).find((b) => /^Save (the slices|\\d+ files…)$/.test(b.textContent.trim())), 'Save')
    let status = ''
    for (let i = 0; i < 40 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    tap(${RADIO('Show', '3D')}, 'Show 3D')
    ${WAIT(200)}
    return [sphere, facts.includes('Slices12'), scored, status.startsWith('Saved ')].join('|')
  })()`)
  const sliceName = ['slice form.svg', 'slice form 1 of 2.svg'].find((n) => existsSync(join(exportDir, n)))
  const sliceFile = sliceName ? readFileSync(join(exportDir, sliceName), 'utf8') : ''
  check(
    'slice form slices a sphere and a heart in the background, shows them in 3D and saves numbered slices',
    slices === '12|true|true|true' && sliceFile.includes('id="cut"') && sliceFile.includes('id="score"'),
    slices
  )
  await shot('tool-slices')

  // The big sign splitter: the sample sign split to fit the bed, dovetails, a backing, and every piece saved with its art.
  const bigSign = await evaluate(`(async () => {
    ${TOOL('Big sign')}
    ${WAIT(500)}
    const tap = (b, what) => { if (!b) throw new Error('sign splitter has no ' + what); b.click() }
    tap(document.querySelector('button[data-sample]'), 'sample')
    ${UNTIL(`!!document.querySelector('[data-pieces]')`)}
    const pieces = document.querySelector('[data-pieces]')?.dataset.pieces
    const facts = document.querySelector('[data-sign]')?.textContent ?? ''
    tap(${RADIO('Joins', 'Dovetail')}, 'Joins Dovetail')
    ${WAIT(300)}
    const dovetails = document.querySelector('[data-pieces]')?.dataset.pieces
    tap(Array.from(document.querySelectorAll('button')).find((b) => /^Save \\d+ files…$/.test(b.textContent.trim())), 'Save')
    let status = ''
    for (let i = 0; i < 60 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    tap(${RADIO('Joins', 'Jigsaw')}, 'Joins Jigsaw')
    ${WAIT(200)}
    return [pieces, facts.includes('Sign900.0 × 360.0 mm'), dovetails, status].join('|')
  })()`)
  const piece1 = existsSync(join(exportDir, 'sign piece 01 of 04.svg')) ? readFileSync(join(exportDir, 'sign piece 01 of 04.svg'), 'utf8') : ''
  check(
    'big sign splitter splits the sample to fit the bed and saves each piece with its art and marks',
    /^5\|true\|4\|Saved 4 files/.test(bigSign) && piece1.includes('id="cut"') && piece1.includes('id="artwork"') && piece1.includes('id="marks"'),
    bigSign
  )
  await shot('tool-big-sign')

  // Packaging dielines: a tuck-end box saved, a pillow box drawn, and a gift box saved as base and lid.
  const dielines = await evaluate(`(async () => {
    ${TOOL('Dielines')}
    ${WAIT(500)}
    const tap = (b, what) => { if (!b) throw new Error('dieline maker has no ' + what); b.click() }
    tap(${RADIO('Kind of box', 'Tuck end')}, 'Tuck end')
    ${UNTIL(`!!document.querySelector('[data-box]')`)}
    const facts = document.querySelector('[data-box]')?.textContent ?? ''
    const status = async () => {
      let text = ''
      for (let i = 0; i < 40 && !text; i++) {
        ${WAIT(250)}
        text = document.querySelector('[role="status"]')?.textContent ?? ''
      }
      return text
    }
    tap(Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Save the box'), 'Save the box')
    const tuckSaved = await status()
    tap(${RADIO('Kind of box', 'Pillow')}, 'Pillow')
    ${WAIT(300)}
    const pillow = document.querySelector('[data-box]')?.textContent ?? ''
    tap(${RADIO('Kind of box', 'Gift box')}, 'Gift box')
    ${WAIT(300)}
    tap(Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Save 2 files…'), 'Save 2 files')
    const giftSaved = await status()
    tap(${RADIO('Kind of box', 'Tuck end')}, 'Tuck end again')
    ${WAIT(300)}
    return [facts.includes('Tuck box'), tuckSaved.startsWith('Saved'), pillow.includes('Pillow box'), giftSaved].join('|')
  })()`)
  const tuckFile = existsSync(join(exportDir, 'tuck box.svg')) ? readFileSync(join(exportDir, 'tuck box.svg'), 'utf8') : ''
  const lidFile = existsSync(join(exportDir, 'gift box lid.svg')) ? readFileSync(join(exportDir, 'gift box lid.svg'), 'utf8') : ''
  check(
    'packaging dielines draws tuck-end, pillow and gift boxes and saves them with cut and score lines',
    /^true\|true\|true\|Saved 2 files/.test(dielines) && tuckFile.includes('id="cut"') && tuckFile.includes('id="score"') && lidFile.includes('id="cut"') && !tuckFile.includes('logo-space'),
    dielines
  )
  await shot('tool-dielines')

  // The name puzzle: a name from a font on the computer as letters in a board, apart and touching, saved as board, letters and base.
  const namePuzzle = await evaluate(`(async () => {
    ${TOOL('Name puzzle')}
    const tap = (b, what) => { if (!b) throw new Error('name puzzle has no ' + what); b.click() }
    let letters = ''
    for (let i = 0; i < 60 && !letters; i++) {
      ${WAIT(250)}
      letters = document.querySelector('[data-name-puzzle]')?.dataset.namePuzzle ?? ''
    }
    tap(${RADIO('Letters', 'Apart')}, 'Apart')
    tap(${RADIO('Board', 'Round the name')}, 'Round the name')
    tap(${RADIO('Lifting out', 'Knobs')}, 'Knobs')
    ${WAIT(500)}
    const apart = document.querySelector('[data-name-puzzle]')?.dataset.namePuzzle ?? ''
    tap(Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Save 3 files…'), 'Save 3 files')
    let status = ''
    for (let i = 0; i < 40 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    tap(${RADIO('Letters', 'Touching')}, 'Touching')
    tap(${RADIO('Board', 'Rectangle')}, 'Rectangle')
    tap(${RADIO('Lifting out', 'Finger notches')}, 'Finger notches')
    ${WAIT(500)}
    return [letters, apart, status].join('|')
  })()`)
  const npRead = (n) => (existsSync(join(exportDir, n)) ? readFileSync(join(exportDir, n), 'utf8') : '')
  const npBoard = npRead('Emma board.svg')
  const npLetters = npRead('Emma letters.svg')
  const npBase = npRead('Emma base.svg')
  check(
    'name puzzle sets a name as letters in a board and saves the board, letters and base',
    /^4\|4\|Saved 3 files/.test(namePuzzle) && npBoard.includes('id="cut-last"') && npLetters.includes('id="cut"') && npBase.includes('id="engrave"'),
    namePuzzle
  )
  await shot('tool-name-puzzle')

  // The search for a place, in the street map: the likeliest place found is taken, another is picked from the list,
  // a latitude and longitude is taken as it is, and a search that finds nothing says so. A place is given by
  // searching or by typing it; the tool offers no list of towns.
  const placeSearch = await evaluate(`(async () => {
    ${TOOL('Streets')}
    ${WAIT(500)}
    const options = () => Array.from(document.querySelectorAll('[aria-label="Places found"] [role="option"]'))
    const now = () => [${FIELD('Latitude')}, ${FIELD('Longitude')}, document.querySelector('input[aria-label="Place name"]')?.value].join(' ')
    const offered = !!document.querySelector('select[aria-label="Place"]') || !!document.querySelector('select[aria-label="Places used before"]')
    // no map of the place before a place was found: nothing is fetched that was not asked for
    const mapFirst = !!document.querySelector('[data-place-map]') + ',' + !!${BUTTON('Fine tune on a map')}
    const search = async (text) => {
      ${TYPE('Find a place', '__TEXT__').replace('"__TEXT__"', 'text')}
      ${WAIT(100)}
      ${BUTTON('Search')}.click()
      ${WAIT(100)}
      ${UNTIL(`${BUTTON('Search')}`)}
      ${WAIT(200)}
    }
    await search('smoke town')
    const first = now() + ' / ' + options().map((o) => o.getAttribute('aria-selected') + ':' + o.textContent).join(' / ')
    options()[1].click()
    ${WAIT(200)}
    const second = now() + ' / ' + options().map((o) => o.getAttribute('aria-selected')).join(',')
    await search('33.8568° S, 151.2153° E')
    const pasted = now() + ' / ' + options().length
    await search('smoke nowhere')
    const nothing = (document.querySelector('[data-place-problem]')?.textContent ?? '') + ' / ' + now()
    ${TYPE('Place name', 'Sydney')}
    ${ENTER('Latitude', -33.87)}
    ${ENTER('Longitude', 151.21)}
    ${WAIT(200)}
    return [first, second, pasted, nothing, now(), offered, mapFirst].join(' | ')
  })()`)
  check(
    'a place is found by its address, picked from those found, or taken as a latitude and longitude',
    placeSearch ===
      [
        '-33.7139 150.3119 Katoomba / true:KatoombaNew South Wales, Australia / false:12 Katoomba Street, KatoombaNew South Wales, Australia',
        '-33.7146 150.3115 12 Katoomba Street, Katoomba / false,true',
        '-33.8568 151.2153  / 0',
        'Nothing was found for “smoke nowhere”. Try it with the town, or with fewer words. / -33.8568 151.2153 ',
        '-33.87 151.21 Sydney',
        // no list of towns to pick from, and no list of places used before while no map has been made
        'false',
        // and no map of the place yet, only the button that asks for it
        'false,true'
      ].join(' | '),
    placeSearch
  )

  // The map to fine tune a place on. It came up with the first place that was found. On the grey tiles kept
  // for Prague: the place found is in its middle, with the outline of the street map round it; dragging the
  // map moves the spot by as much ground as the drag covers, as one step that Undo takes back; zooming
  // moves nothing; Larger shows it in a window of its own, where the arrow keys move it; and once hidden it
  // stays hidden when the next place is found. The topographic map and the star map have it too.
  const mapShown = await evaluate(`(async () => {
    ${TOOL('Streets')}
    ${WAIT(300)}
    const map = () => document.querySelector('[data-place-map]')
    const loaded = () => Array.from(map()?.querySelectorAll('img[data-tile]') ?? []).filter((i) => i.complete && i.naturalWidth > 0).length
    ${TYPE('Find a place', 'smoke prague')}
    ${WAIT(100)}
    ${BUTTON('Search')}.click()
    ${UNTIL(`map() && map().dataset.lat === '50.08750' && loaded() >= 2`)}
    map().scrollIntoView({ block: 'center' })
    // longer than changes made in one go are taken together for undo: the drag is to be a step of its own
    ${WAIT(1000)}
    const r = map().getBoundingClientRect()
    return {
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      zoom: Number(map().dataset.zoom),
      seen: [map().dataset.lat, map().dataset.lon, loaded() >= 2, !!map().querySelector('[data-place-area]'), !!map().querySelector('[data-place-mark]'), map().querySelector('[data-map-credit]')?.textContent].join(' '),
      steps: Number(document.querySelector('[data-history]').dataset.history.split(',')[0])
    }
  })()`)
  await drag({ x: mapShown.x, y: mapShown.y }, { x: mapShown.x + 64, y: mapShown.y + 32 })
  // the map went right and down under the mark, so the spot is now that far left of and above where it was
  const from = worldPoint(PRAGUE, mapShown.zoom)
  const dragged = placeAt({ x: from.x - 64, y: from.y - 32 }, mapShown.zoom)
  const afterKey = placeAt({ x: worldPoint(PRAGUE, mapShown.zoom + 1).x + 48, y: worldPoint(PRAGUE, mapShown.zoom + 1).y }, mapShown.zoom + 1)
  const mapUsed = await evaluate(`(async () => {
    ${WAIT(500)}
    const map = () => document.querySelector('[data-place-map]')
    const loaded = () => Array.from(map()?.querySelectorAll('img[data-tile]') ?? []).filter((i) => i.complete && i.naturalWidth > 0).length
    const spot = () => [Number(${FIELD('Latitude')}), Number(${FIELD('Longitude')})]
    const near = (a, lat, lon) => Math.abs(a[0] - lat) < 0.00003 && Math.abs(a[1] - lon) < 0.00003
    const steps = () => Number(document.querySelector('[data-history]').dataset.history.split(',')[0])
    const seen = []
    seen.push('dragged ' + near(spot(), ${dragged.lat}, ${dragged.lon}) + ' ' + (steps() - ${mapShown.steps}) + ' ' + map().dataset.zoom)
    map().querySelector('button[aria-label="Zoom in"]').click()
    ${UNTIL(`Number(map().dataset.zoom) === ${mapShown.zoom + 1} && loaded() >= 2`)}
    seen.push('zoomed ' + (Number(map().dataset.zoom) - ${mapShown.zoom}) + ' ' + near(spot(), ${dragged.lat}, ${dragged.lon}) + ' ' + (steps() - ${mapShown.steps}) + ' ' + (loaded() >= 2))
    document.querySelector('button[aria-label="Undo"]').click()
    ${UNTIL(`map().dataset.lat === '50.08750'`)}
    seen.push('undone ' + near(spot(), 50.0875, 14.4212) + ' ' + map().dataset.lat + ' ' + map().dataset.lon)
    ${BUTTON('Larger')}.click()
    ${UNTIL(`document.querySelector('dialog[open] [data-place-map]')`)}
    ${WAIT(300)}
    const large = document.querySelector('dialog[open] [data-place-map]')
    seen.push('large ' + document.querySelector('dialog[open] h2')?.textContent + ' ' + document.querySelectorAll('[data-place-map]').length + ' ' + (large.clientWidth > 500) + ' ' + (document.activeElement === large))
    large.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    ${WAIT(400)}
    seen.push('key ' + near(spot(), ${afterKey.lat}, ${afterKey.lon}) + ' ' + (document.querySelector('[data-place-map-spot]')?.textContent ?? '').startsWith('The mark is at 50.08750, '))
    ${BUTTON('Done')}.click()
    ${WAIT(300)}
    ${BUTTON('Hide the map')}.click()
    ${WAIT(200)}
    ${TYPE('Find a place', 'smoke town')}
    ${WAIT(100)}
    ${BUTTON('Search')}.click()
    ${WAIT(100)}
    ${UNTIL(`${BUTTON('Search')}`)}
    ${WAIT(300)}
    seen.push('hidden ' + !map() + ' ' + !!${BUTTON('Fine tune on a map')} + ' ' + ${FIELD('Latitude')})
    // the other two map tools: the land the topographic map shows is outlined, a star map has only its spot
    ${TOOL('Topo map')}
    ${WAIT(500)}
    const quiet = !map()
    ${BUTTON('Fine tune on a map')}.click()
    ${UNTIL(`map()`)}
    ${WAIT(300)}
    seen.push('topo ' + quiet + ' ' + !!map().querySelector('[data-place-area]'))
    ${TOOL('Stars')}
    ${WAIT(500)}
    seen.push('stars ' + !!map() + ' ' + !map()?.querySelector('[data-place-area]') + ' ' + !!map()?.querySelector('[data-place-mark]'))
    ${BUTTON('Hide the map')}.click()
    ${WAIT(200)}
    // as the checks after this one expect the street map: at Sydney
    ${TOOL('Streets')}
    ${WAIT(400)}
    ${TYPE('Place name', 'Sydney')}
    ${ENTER('Latitude', -33.87)}
    ${ENTER('Longitude', 151.21)}
    ${WAIT(200)}
    return seen.join(' | ')
  })()`)
  check(
    'a place that was found is shown on a map, with the outline of what will be made and the credit',
    mapShown.seen === '50.08750 14.42120 true true true © OpenStreetMap contributors' && mapShown.zoom === 13,
    JSON.stringify(mapShown)
  )
  check(
    'dragging the map moves the spot as one step to undo, zooming moves nothing, and the map opens larger, hides, and is in all three map tools',
    mapUsed ===
      [
        'dragged true 1 13',
        'zoomed 1 true 1 true',
        'undone true 50.08750 14.42120',
        'large Fine tune the place 1 true true',
        'key true true',
        'hidden true true -33.7139',
        'topo true true',
        'stars true true true'
      ].join(' | '),
    mapUsed
  )
  await shot('tool-place-map')

  // The street map: fetching goes through the app (offline here, so it must say so plainly), then the sample town drawn, as a heart, and saved with the OpenStreetMap credit.
  const streetMap = await evaluate(`(async () => {
    ${TOOL('Streets')}
    ${WAIT(500)}
    const tap = (b, what) => { if (!b) throw new Error('street map has no ' + what); b.click() }
    const status = async (tries) => {
      let text = ''
      for (let i = 0; i < tries && !text; i++) {
        ${WAIT(250)}
        text = document.querySelector('[role="status"]')?.textContent ?? ''
      }
      return text
    }
    tap(Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Fetch the streets'), 'Fetch the streets')
    const fetched = await status(160)
    tap(document.querySelector('button[data-sample]'), 'sample')
    ${UNTIL(`!!document.querySelector('[data-street-map]')`)}
    tap(${RADIO('Shape', 'Heart')}, 'Heart')
    ${WAIT(300)}
    ${UNTIL(`!!document.querySelector('[data-street-map]')`)}
    const facts = document.querySelector('[data-street-map]')?.textContent ?? ''
    tap(Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Save the map'), 'Save the map')
    ${WAIT(100)}
    const saved = await status(40)
    tap(${RADIO('Shape', 'Circle')}, 'Circle')
    ${WAIT(500)}
    return [fetched.length > 0, facts.includes('Scale1:20,000'), saved].join('|') + ' / ' + fetched
  })()`)
  const streetFile = existsSync(join(exportDir, 'street map Sydney.svg')) ? readFileSync(join(exportDir, 'street map Sydney.svg'), 'utf8') : ''
  check(
    'street map fetches through the app, draws the sample town as a heart and saves it with the OpenStreetMap credit',
    /^true\|true\|Saved /.test(streetMap) && streetFile.includes('OpenStreetMap contributors') && streetFile.includes('id="engrave"') && streetFile.includes('id="cut"'),
    streetMap
  )
  await shot('tool-street-map')

  // The street map as a stack: the sample town's bay, lake and river cut out over a whole sheet, a sheet for the parks between, and one file a sheet.
  const streetStack = await evaluate(`(async () => {
    const tap = (b, what) => { if (!b) throw new Error('street map has no ' + what); b.click() }
    const sheets = () => document.querySelector('[data-street-map]')?.getAttribute('data-sheets')
    const toggle = (label) => Array.from(document.querySelectorAll('label')).find((l) => l.textContent.trim() === label)?.querySelector('input')
    const flat = sheets()
    tap(${RADIO('Make', 'A stack')}, 'A stack')
    ${UNTIL(`sheets() === '2'`)}
    const two = sheets()
    const hidden = !toggle('Cut the shape out') && !toggle('The sea, lakes and wide rivers filled') && !${BUTTON('Use on the tumbler')}
    tap(toggle('A sheet for the parks between the two'), 'the toggle for the parks')
    ${UNTIL(`sheets() === '3'`)}
    const facts = document.querySelector('[data-street-map]')?.textContent ?? ''
    const before = document.querySelector('[role="status"]')?.textContent ?? ''
    tap(${BUTTON('Save 3 files…')}, 'Save 3 files')
    let saved = ''
    for (let i = 0; i < 40 && (!saved || saved === before); i++) {
      ${WAIT(250)}
      saved = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    return [flat, two, hidden, sheets(), facts.includes('Sheet 1Water, underneath') && facts.includes('Sheet 2Parks') && facts.includes('Sheet 3Streets'), saved].join('|')
  })()`)
  await shot('tool-street-map-stack')
  const sheetFile = (name) => (existsSync(join(exportDir, name)) ? readFileSync(join(exportDir, name), 'utf8') : '')
  const waterSheet = sheetFile('street map Sydney sheet 1 of 3 water.svg')
  const parksSheet = sheetFile('street map Sydney sheet 2 of 3 parks.svg')
  const streetsSheet = sheetFile('street map Sydney sheet 3 of 3 streets.svg')
  check(
    'street map makes a stack: the water cut out over a whole sheet, a sheet for the parks, and a file a sheet with its holes, outlines and guides',
    /^0\|2\|true\|3\|true\|Saved 3 files/.test(streetStack) &&
      [waterSheet, parksSheet, streetsSheet].every((f) => f.includes('OpenStreetMap contributors') && f.includes('id="cut-last"')) &&
      waterSheet.includes('id="score"') && !waterSheet.includes('id="cut"') && !waterSheet.includes('id="engrave"') &&
      parksSheet.includes('id="cut"') && parksSheet.includes('id="score"') && !parksSheet.includes('id="engrave"') &&
      streetsSheet.includes('id="cut"') && streetsSheet.includes('id="engrave"') && !streetsSheet.includes('id="score"'),
    streetStack
  )

  // The street map in 3D: the three sheets on one another with the streets engraved on the top one, and a single sheet with everything engraved on it.
  const streetSolid = await evaluate(`(async () => {
    const host = () => document.querySelector('[aria-label="The stack in 3D"]')
    ${RADIO('Show', '3D')}.click()
    ${UNTIL(`host()?.getAttribute('data-sheets') === '3'`)}
    ${WAIT(600)}
    return [host()?.getAttribute('data-sheets'), host()?.getAttribute('data-marked'), !!host()?.querySelector('canvas')].join('|')
  })()`)
  await shot('tool-street-map-3d')
  const streetSolidSingle = await evaluate(`(async () => {
    const host = () => document.querySelector('[aria-label="The stack in 3D"]')
    Array.from(document.querySelectorAll('label')).find((l) => l.textContent.trim() === 'A sheet for the parks between the two')?.querySelector('input')?.click()
    ${RADIO('Make', 'One sheet')}?.click()
    ${UNTIL(`host()?.getAttribute('data-sheets') === '1'`)}
    const single = [host()?.getAttribute('data-sheets'), host()?.getAttribute('data-marked')].join('|')
    ${RADIO('Show', 'From above')}.click()
    ${WAIT(400)}
    return single + '|' + !host()
  })()`)
  check('street map shows the stack in 3D, and a single sheet too, with the streets engraved on the face', streetSolid === '3|1|true' && streetSolidSingle === '1|1|true', `${streetSolid} / ${streetSolidSingle}`)

  // The topographic map: heights fetched through the app where the network allows, the sample hills in layers, the stack in 3D, and one file a layer.
  const topo = await evaluate(`(async () => {
    ${TOOL('Topo map')}
    ${WAIT(500)}
    const tap = (b, what) => { if (!b) throw new Error('topographic map has no ' + what); b.click() }
    const status = async (tries) => {
      let text = ''
      for (let i = 0; i < tries && !text; i++) {
        ${WAIT(250)}
        text = document.querySelector('[role="status"]')?.textContent ?? ''
      }
      return text
    }
    tap(Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Fetch the heights'), 'Fetch the heights')
    const fetched = await status(240)
    let live = ''
    if (fetched.startsWith('Heights fetched')) {
      ${UNTIL(`!!document.querySelector('[data-topo]')`)}
      live = document.querySelector('[data-topo]')?.textContent ?? ''
    }
    tap(document.querySelector('button[data-sample]'), 'sample')
    ${WAIT(300)}
    ${UNTIL(`!!document.querySelector('[data-topo]') && !document.body.textContent.includes('Drawing the layers')`)}
    const layers = document.querySelector('[data-topo]')?.dataset.topo
    tap(${RADIO('Show', '3D')}, '3D')
    ${WAIT(800)}
    const sheets = document.querySelector('[data-sheets]')?.getAttribute('data-sheets')
    tap(Array.from(document.querySelectorAll('button')).find((b) => /^Save \\d+ files…$/.test(b.textContent.trim())), 'Save')
    ${WAIT(100)}
    let saved = ''
    for (let i = 0; i < 40 && !saved.startsWith('Saved'); i++) {
      ${WAIT(250)}
      saved = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    return [layers, sheets, saved].join('|') + ' / ' + fetched + ' / ' + live
  })()`)
  const topoFile = existsSync(join(exportDir, 'topo layer 01 of 10.svg')) ? readFileSync(join(exportDir, 'topo layer 01 of 10.svg'), 'utf8') : ''
  check(
    'topographic map makes layers from heights, shows the stack in 3D and saves one file a layer with the credit',
    /^10\|10\|Saved 10 files/.test(topo) && topoFile.includes('id="score"') && topoFile.includes('id="cut"') && topoFile.includes('Terrain Tiles on AWS'),
    topo
  )
  await shot('tool-topo-map')
  // with the network, the real heights (kept from the fetch above) in 3D
  const topoLive = await evaluate(`(async () => {
    if (!document.querySelector('[role="status"]')) return 'no'
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Fetch the heights')?.click()
    for (let i = 0; i < 80; i++) {
      ${WAIT(250)}
      if ((document.querySelector('[role="status"]')?.textContent ?? '').startsWith('Heights fetched')) break
    }
    ${WAIT(1500)}
    return (document.querySelector('[role="status"]')?.textContent ?? '').startsWith('Heights fetched') ? 'yes' : 'no'
  })()`)
  if (topoLive === 'yes') await shot('tool-topo-live')
  // the topographic map takes a place found by its address as well
  const topoSearch = await evaluate(`(async () => {
    ${TYPE('Find a place', 'smoke town')}
    ${WAIT(100)}
    ${BUTTON('Search')}.click()
    ${UNTIL(`document.querySelector('input[aria-label="Place name"]')?.value === 'Katoomba'`)}
    return [${FIELD('Latitude')}, ${FIELD('Longitude')}, document.querySelector('input[aria-label="Place name"]')?.value].join(' ')
  })()`)
  check('the topographic map takes a place found by its address', topoSearch === '-33.7139 150.3119 Katoomba', topoSearch)

  // Cross-slot ornaments: a built-in star slotted twice, seen in 3D, and saved.
  const ornament = await evaluate(`(async () => {
    ${TOOL('Ornament')}
    ${WAIT(500)}
    const tap = (b, what) => { if (!b) throw new Error('ornament maker has no ' + what); b.click() }
    tap(${RADIO('Shape', 'Star')}, 'Star')
    ${UNTIL(`!!document.querySelector('[data-ornament]')`)}
    const facts = document.querySelector('[data-ornament]')?.textContent ?? ''
    tap(${RADIO('Show', '3D')}, '3D')
    ${WAIT(800)}
    const solid = !!document.querySelector('[aria-label="The ornament in 3D"]')
    tap(Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Save the ornament'), 'Save')
    let saved = ''
    for (let i = 0; i < 40 && !saved; i++) {
      ${WAIT(250)}
      saved = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    tap(${RADIO('Shape', 'Tree')}, 'Tree')
    ${WAIT(400)}
    const tree = document.querySelector('[data-ornament]')?.textContent ?? ''
    return [facts.includes('Slots3.05 mm wide'), solid, saved, tree.includes('on its own')].join('|')
  })()`)
  const ornamentFile = existsSync(join(exportDir, 'star ornament.svg')) ? readFileSync(join(exportDir, 'star ornament.svg'), 'utf8') : ''
  check('cross-slot ornaments slots a star twice, shows it in 3D and saves it', /^true\|true\|Saved star ornament\.svg\|true$/.test(ornament) && ornamentFile.includes('id="cut"'), ornament)
  await shot('tool-ornament')

  // Sheet nesting: the sample parts, four brackets, packed and saved with the tag's engraving.
  const nested = await evaluate(`(async () => {
    ${TOOL('Nesting')}
    ${WAIT(500)}
    const facts = () => document.querySelector('[data-nest]')?.textContent ?? ''
    document.querySelector('button[data-sample]')?.click()
    ${UNTIL(`facts().includes('Parts placed4')`)}
    const first = facts()
    ${ENTER('How many of bracket', 4)}
    ${UNTIL(`facts().includes('Parts placed7')`)}
    ${WAIT(300)}
    const more = facts()
    const save = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim().startsWith('Save the sheet') || /^Save \\d+ sheets/.test(b.textContent.trim()))
    save?.click()
    let saved = ''
    for (let i = 0; i < 40 && !saved.startsWith('Saved'); i++) {
      ${WAIT(250)}
      saved = document.querySelector('[role="status"]')?.textContent ?? ''
    }
    return [first.match(/Sheets(\\d+)/)?.[1], more.match(/Sheets(\\d+)/)?.[1], more.match(/Parts placed(\\d+)/)?.[1], saved].join('|')
  })()`)
  const nestFile = existsSync(join(exportDir, 'nested parts.svg')) ? readFileSync(join(exportDir, 'nested parts.svg'), 'utf8') : ''
  check(
    'sheet nesting packs parts of any shape onto a sheet and keeps their engraving',
    /^1\|1\|7\|Saved nested parts\.svg$/.test(nested) && (nestFile.match(/stroke="#ff0000"/g) ?? []).length >= 7 && nestFile.includes('fill="#000000"'),
    nested
  )
  await shot('tool-sheet-nesting')

  // The puzzle maker: lines for the pieces asked for, a picture under them, and the tray as a second file.
  const puzzle = await evaluate(`(async () => {
    ${TOOL('Puzzle')}
    ${WAIT(500)}
    const pieces = document.body.textContent.includes('8 across and 6 down')
    const lines = document.querySelectorAll('svg[aria-label="The puzzle"] path').length
    document.querySelector('button[data-sample]').click()
    let picture = false
    for (let i = 0; i < 40 && !picture; i++) {
      ${WAIT(250)}
      picture = !!document.querySelector('svg[aria-label="The puzzle"] image')
    }
    ${RADIO('Style', 'Wavy')}.click()
    ${WAIT(300)}
    const wavy = document.body.textContent.includes('do not lock together')
    ${RADIO('Style', 'Classic')}.click()
    ${WAIT(300)}
    const classic = !document.body.textContent.includes('do not lock together')
    ${RADIO('Show', 'Tray')}.click()
    ${WAIT(300)}
    const tray = document.querySelectorAll('svg[aria-label="The frame"] path').length
    ${RADIO('Show', 'Puzzle')}.click()
    const save = ${BUTTON('Save 2 files…')}
    if (!save || save.disabled) return ['no save button', pieces, lines, picture, wavy, classic, tray].join('|')
    save.click()
    let status = ''
    for (let i = 0; i < 80; i++) {
      ${WAIT(250)}
      status = document.querySelector('[role="status"]')?.textContent ?? ''
      if (status) break
    }
    return [pieces, lines, picture, wavy, classic, tray, status.startsWith('Saved 2 files in ')].join('|')
  })()`)
  const puzzleFiles = readdirSync(exportDir).filter((f) => f.startsWith('sample picture puzzle')).sort()
  const puzzleTexts = puzzleFiles.map((f) => readFileSync(join(exportDir, f), 'utf8'))
  check(
    'puzzle maker cuts a picture into pieces, each step in its colour, and saves the tray too',
    puzzle === 'true|3|true|true|true|2|true' &&
      puzzleFiles.join(',') === 'sample picture puzzle tray.svg,sample picture puzzle.svg' &&
      puzzleTexts[0].includes('id="frame"') &&
      puzzleTexts[0].includes('id="board"') &&
      puzzleTexts[1].includes('<image') &&
      ['id="cut-across"', 'id="cut-down"', 'id="cut-edge"', '#ff0000', '#ff8000', '#b400ff'].every((t) => puzzleTexts[1].includes(t)),
    `${puzzle}; ${puzzleFiles.join(', ')}`
  )
  await shot('tool-puzzle')

  // Sound wave art: the made-up sample drawn three ways, a WAV dropped in and a part of it
  // picked by dragging across the strip, then cut out in one piece with a line of text and a QR code.
  const WAVE_SIZE = `(document.querySelector('section[data-section="sound-wave.save"]')?.textContent ?? '')`
  const WAVE_DRAWN = `document.querySelectorAll('svg[aria-label="The sound wave"] path').length`
  const waveStyles = await evaluate(`(async () => {
    ${TOOL('Wave')}
    ${WAIT(500)}
    const empty = document.body.textContent.includes('Open a recording, or drop one here.')
    document.querySelector('button[data-sample]').click()
    ${UNTIL(`${WAVE_DRAWN} > 0`)}
    const bars = ${WAVE_SIZE}.includes('64 bars 1.41 mm wide, 0.94 mm apart')
    const drawn = []
    for (const style of ['Bars', 'Outline', 'Ring']) {
      Array.from(document.querySelectorAll('[role="radiogroup"][aria-label="Style"] button')).find((b) => b.textContent === style).click()
      ${WAIT(300)}
      drawn.push(style + ' ' + (${WAVE_DRAWN} > 0) + ' ' + ${WAVE_SIZE}.match(/[0-9.]+ × [0-9.]+ mm/)?.[0])
    }
    ${RADIO('Style', 'Bars')}.click()
    return [empty, bars, ...drawn].join('|')
  })()`)
  check(
    'sound wave art draws the sample as bars, an outline and a ring',
    waveStyles === 'true|true|Bars true 150.0 × 40.0 mm|Outline true 150.0 × 40.0 mm|Ring true 100.0 × 100.0 mm',
    waveStyles
  )
  // a WAV of 4 seconds: a quiet second, a tone growing louder, a pause, a short burst
  const WAVE_WAV = `(() => {
    const rate = 8000, n = rate * 4
    const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf)
    const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)) }
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true)
    v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
    str(36, 'data'); v.setUint32(40, n * 2, true)
    for (let i = 0; i < n; i++) {
      const t = i / rate
      const loud = t < 1 ? 0.1 : t < 2.5 ? (t - 1) / 1.5 : t < 3 ? 0 : t < 3.4 ? 0.5 : 0
      v.setInt16(44 + i * 2, Math.round(32000 * loud * Math.sin(2 * Math.PI * 330 * t)), true)
    }
    return buf
  })()`
  const waveRead = await evaluate(`(async () => {
    const dt = new DataTransfer(); dt.items.add(new File([${WAVE_WAV}], 'tone test.wav', { type: 'audio/wav' }))
    document.querySelector('main').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
    ${UNTIL(`(document.querySelector('[data-recording]')?.textContent ?? '').startsWith('tone test')`)}
    const r = document.querySelector('[data-clip-strip]').getBoundingClientRect()
    return { name: document.querySelector('[data-recording]')?.textContent, x: r.x, y: r.y + r.height / 2, w: r.width }
  })()`)
  await drag({ x: waveRead.x + waveRead.w * 0.25, y: waveRead.y }, { x: waveRead.x + waveRead.w * 0.75, y: waveRead.y })
  const wavePart = await evaluate(`(async () => {
    ${WAIT(300)}
    return document.querySelector('[data-selection]')?.textContent
  })()`)
  check('sound wave art reads a dropped WAV and takes the part dragged across the strip', waveRead.name === 'tone test · 0:04.0' && wavePart === '0:01.0 to 0:03.0 · 2.0 s', `${waveRead.name}; ${wavePart}`)
  const waveSave = await evaluate(`(async () => {
    ${RADIO('The waveform is', 'Cut out')}.click()
    ${WAIT(300)}
    const joined = document.querySelector('section[data-section="sound-wave.job"] input[type="checkbox"]')?.checked
    ${TYPE('Text under it', 'Test tone')}
    ${UNTIL(`document.querySelectorAll('svg[aria-label="The sound wave"] path').length >= 2`)}
    Array.from(document.querySelectorAll('label')).find((l) => l.textContent.trim() === 'A QR code that plays the recording').click()
    ${WAIT(200)}
    ${TYPE('Link to the recording', 'https://example.com/tone')}
    ${WAIT(400)}
    const problems = ['fall out', 'thinner than', 'break easily', 'burns them away'].filter((t) => ${WAVE_SIZE}.includes(t)).length
    ${BUTTON('Save the sound wave')}.click()
    let status = ''
    for (let i = 0; i < 40 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('section[data-section="sound-wave.save"] [role="status"]')?.textContent ?? ''
    }
    return [joined, ${WAVE_DRAWN}, problems, status].join('|')
  })()`)
  const waveText = existsSync(join(exportDir, 'tone test sound wave.svg')) ? readFileSync(join(exportDir, 'tone test sound wave.svg'), 'utf8') : ''
  check(
    'sound wave art cuts the waveform out in one piece and saves it with text and a QR code',
    waveSave === 'true|3|0|Saved tone test sound wave.svg' &&
      ['id="waveform"', 'id="caption"', 'id="qr-code"', 'stroke="#ff0000"', 'fill="#000000"', 'from 0:01.0 to 0:03.0 of tone test'].every((t) => waveText.includes(t)) &&
      (waveText.match(/<path[^>]*stroke="#ff0000"/g) ?? []).length === 1,
    `${waveSave}; ${waveText.length} bytes`
  )
  await shot('tool-wave')

  // Generated art: a mandala made from a number, a motif of one's own dropped in, spirograph
  // counts, a knot's bands and crossings, and a round maze cut out of a board in one piece.
  const ART_ABOUT = `(document.querySelector('[data-art-about]')?.textContent ?? '')`
  const ART_MOTIF = `<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="20mm" viewBox="0 0 10 20"><path d="M5 0 L10 20 L0 20 Z"/></svg>`
  const artMade = await evaluate(`(async () => {
    ${TOOL('Art')}
    ${WAIT(500)}
    ${RADIO('Kind', 'Mandala')}.click()
    ${ENTER('Mandala number', 3)}
    ${WAIT(200)}
    ${BUTTON('Make it')}.click()
    ${UNTIL(`${ART_ABOUT}.includes('rings')`)}
    const rings = document.querySelectorAll('[data-mandala-ring]').length
    const drawn = document.querySelectorAll('svg[aria-label="The art"] path').length > 0
    const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(ART_MOTIF)}], 'arrow.svg', { type: 'image/svg+xml' }))
    document.querySelector('main').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
    ${UNTIL(`document.querySelectorAll('[data-mandala-ring]').length === rings + 1`)}
    const own = document.querySelectorAll('[data-mandala-ring]').length === rings + 1 && document.body.textContent.includes('arrow: rings set to')
    ${RADIO('Kind', 'Spirograph')}.click()
    ${WAIT(200)}
    ${ENTER('Ring teeth', 105)}
    ${ENTER('Wheel teeth', 30)}
    ${WAIT(300)}
    const spiro = document.querySelector('[data-spiro-counts]')?.textContent.includes('round 2 times and draws 7 loops')
    ${RADIO('Kind', 'Knot')}.click()
    ${WAIT(200)}
    ${RADIO('Knot shape', 'Panel')}.click()
    ${WAIT(200)}
    ${ENTER('Across', 4)}
    ${ENTER('Down', 3)}
    ${WAIT(300)}
    const knot = ${ART_ABOUT}.startsWith('1 band, 17 crossings')
    ${RADIO('Kind', 'Maze')}.click()
    ${WAIT(200)}
    ${RADIO('Maze shape', 'Round')}.click()
    ${WAIT(200)}
    ${RADIO('Output', 'Cut out')}.click()
    ${WAIT(300)}
    const whole = !document.querySelector('section[data-section="generated-art.save"]').textContent.includes('falls apart')
    ${BUTTON('Save the art')}.click()
    let status = ''
    for (let i = 0; i < 40 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('section[data-section="generated-art.save"] [role="status"]')?.textContent ?? ''
    }
    return [rings > 2, drawn, own, spiro, knot, whole, status.startsWith('Saved round maze')].join('|')
  })()`)
  const artFiles = readdirSync(exportDir).filter((f) => f.startsWith('round maze'))
  const artText = artFiles.length === 1 ? readFileSync(join(exportDir, artFiles[0]), 'utf8') : ''
  check(
    'generated art makes mandalas, spirographs, knots and a maze cut out of a board in one piece',
    artMade === 'true|true|true|true|true|true|true' && artText.includes('id="cut"') && artText.includes('stroke="#ff0000"') && !artText.includes('fill="#000000"'),
    `${artMade}; ${artFiles.join(', ')}`
  )
  await shot('tool-art')

  // Layered art: the mountain scene becomes five sheets in a frame, seen in 3D, with numbers hidden under the next sheet,
  // spacers and open sheets; the flower is lined up on two pins. Every sheet is saved as a file of its own.
  const layeredMade = await evaluate(`(async () => {
    const save = () => document.querySelector('section[data-section="layered-art.save"]').textContent
    const stat = () => [...document.querySelectorAll('section[data-section="layered-art.save"] .tabular')].map((e) => e.textContent).join(' ')
    ${TOOL('Layers')}
    ${WAIT(500)}
    document.querySelector('button[data-sample="mountains"]').click()
    ${UNTIL(`document.querySelector('[data-sheets]')`)}
    ${WAIT(500)}
    const sheets = document.querySelector('[data-sheets]').getAttribute('data-sheets')
    const five = stat().startsWith('5 layers') && !save().includes('more than one piece')
    ${CHOOSE('Show', 'layer:2')}
    ${WAIT(400)}
    const file = document.querySelector('svg[aria-label="The file for layer 2"]')
    const marked = !!file?.querySelector('#cut path[stroke="#ff0000"]') && !!file?.querySelector('#score path[stroke="#0000ff"]')
    ${ENTER('Spacers', 1)}
    ${WAIT(300)}
    ${RADIO('Under the parts in front', 'Open')}.click()
    ${WAIT(800)}
    const spaced = stat().startsWith('5 layers, 4 spacers') && save().includes('not held by the frame') && !!document.querySelector('select[aria-label="Show"] option[value="spacer"]')
    ${RADIO('Under the parts in front', 'Solid')}.click()
    ${ENTER('Spacers', 0)}
    ${WAIT(500)}
    ${BUTTON('Save 5 files…')}.click()
    let status = ''
    for (let i = 0; i < 40 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('section[data-section="layered-art.save"] [role="status"]')?.textContent ?? ''
    }
    document.querySelector('button[data-sample="flower"]').click()
    ${WAIT(800)}
    ${CHOOSE('Show', 'layer:3')}
    ${WAIT(400)}
    const top = document.querySelector('svg[aria-label="The file for layer 3"] #cut path')?.getAttribute('d') ?? ''
    const pinned = stat().startsWith('3 layers') && (top.match(/M/g) ?? []).length === 3 && !save().includes('No place')
    ${CHOOSE('Show', 'stack')}
    ${WAIT(1500)}
    return [sheets, five, marked, spaced, status.startsWith('Saved 5 files in '), pinned].join('|')
  })()`)
  const layerFiles = readdirSync(exportDir).filter((f) => f.startsWith('sample-mountains layer ')).sort()
  const layerTexts = layerFiles.map((f) => readFileSync(join(exportDir, f), 'utf8'))
  check(
    'layered art splits a design into numbered sheets in a frame or on pins, and saves one file a sheet',
    layeredMade === '5|true|true|true|true|true' &&
      layerFiles.length === 5 &&
      layerTexts.every((t) => t.includes('id="cut"') && t.includes('#ff0000')) &&
      layerTexts.slice(0, 4).every((t) => t.includes('id="score"')) &&
      layerTexts[4].includes('id="guide"'),
    `${layeredMade}; ${layerFiles.join(', ')}`
  )
  await shot('tool-layers')

  // Star map: the sky over Sydney on a December evening, then over a place with no name, typed in by latitude and longitude;
  // then the sky engraved round bare stars, with names and a rectangle cut round it, saved as a file.
  const starsMade = await evaluate(`(async () => {
    const about = () => document.querySelector('[data-star-about]')?.textContent ?? ''
    const stat = () => [...document.querySelectorAll('section[data-section="star-map.save"] .tabular')].map((e) => e.textContent).join(' / ')
    const toggle = (label) => Array.from(document.querySelectorAll('label')).find((l) => l.textContent.trim() === label).querySelector('input').click()
    const sydneyAgain = async () => {
      ${TYPE('Place name', 'Sydney')}
      ${ENTER('Latitude', -33.87)}
      ${ENTER('Longitude', 151.21)}
      ${CHOOSE('Time zone', 'Australia/Sydney')}
    }
    ${TOOL('Stars')}
    ${WAIT(500)}
    await sydneyAgain()
    ${TYPE('Date', '2026-12-18')}
    ${TYPE('Time', '21:00')}
    ${UNTIL(`about() === '863 stars over Sydney on Friday 18 December 2026, 9:00 pm'`)}
    const sydney = about()
    const drawn = stat().endsWith('863 stars, 58 constellations') && document.querySelectorAll('svg[aria-label="The star map"] #engrave path').length > 0
    ${TYPE('Place name', '')}
    ${WAIT(200)}
    ${ENTER('Latitude', 50.08)}
    ${ENTER('Longitude', 14.42)}
    ${CHOOSE('Time zone', 'Europe/Prague')}
    ${UNTIL(`about() === '779 stars over 50.08° N, 14.42° E on Friday 18 December 2026, 9:00 pm'`)}
    const typed = about()
    // a place found by its address brings its name and its time zone: the only one of its country, or that of the nearest town the app knows
    const zone = () => document.querySelector('select[aria-label="Time zone"]').value
    ${TYPE('Find a place', 'smoke town')}
    ${WAIT(100)}
    ${BUTTON('Search')}.click()
    ${UNTIL(`about().includes(' stars over Katoomba on ')`)}
    const katoomba = [about().includes(' stars over Katoomba on '), zone(), document.body.textContent.includes('The time zone is that of ')].join(',')
    ${TYPE('Find a place', 'smoke prague')}
    ${WAIT(100)}
    ${BUTTON('Search')}.click()
    ${UNTIL(`about().includes(' stars over Prague on ')`)}
    const prague = [about().includes(' stars over Prague on '), zone(), document.body.textContent.includes('The time zone is that of ')].join(',')
    await sydneyAgain()
    toggle('Constellation names')
    toggle('Names of the brightest stars')
    ${RADIO('Engrave', 'The sky')}.click()
    ${RADIO('Cut out', 'Rectangle')}.click()
    ${UNTIL(`document.querySelector('svg[aria-label="The star map"] #cut path[stroke="#ff0000"]')`)}
    ${WAIT(500)}
    // the width follows the lines of text, set in a font installed on the computer, so it differs a little
    // from one computer to the next (219.4 mm where this was written, 218.9 mm on Windows)
    const wide = Number((stat().match(/([0-9.]+) × 245[.]3 mm [/] 863 stars/) ?? [])[1])
    const cut = Math.abs(wide - 219.4) < 3 && !!document.querySelector('svg[aria-label="The star map"] #cut path[stroke="#ff0000"]')
    ${BUTTON('Save the star map…')}.click()
    let status = ''
    for (let i = 0; i < 40 && !status; i++) {
      ${WAIT(250)}
      status = document.querySelector('section[data-section="star-map.save"] [role="status"]')?.textContent ?? ''
    }
    return [sydney, drawn, typed, cut, status.startsWith('Saved '), katoomba, prague].join('|')
  })()`)
  const starFile = join(exportDir, 'star map Sydney 2026-12-18.svg')
  const starText = existsSync(starFile) ? readFileSync(starFile, 'utf8') : ''
  check(
    'star map draws the sky for a place and moment, takes a typed latitude and longitude and a place found by its address, and saves the chart with a cut line',
    starsMade.startsWith('863 stars over Sydney on Friday 18 December 2026, 9:00 pm|true|') &&
      starsMade.endsWith('|true|true|true,Australia/Sydney,true|true,Europe/Prague,false') &&
      starsMade.split('|')[2] === '779 stars over 50.08° N, 14.42° E on Friday 18 December 2026, 9:00 pm' &&
      starText.includes('id="engrave"') &&
      starText.includes('id="cut"') &&
      starText.includes('HYG database'),
    starsMade
  )
  await shot('tool-stars')

  // A place a map was made of can be picked again, in another map tool too: the star map just saved was of Sydney.
  // The street map takes it from the list, with its name; forgetting it takes it off the list in every tool.
  const usedPlace = await evaluate(`(async () => {
    const list = () => document.querySelector('select[aria-label="Places used before"]')
    const names = () => Array.from(list()?.options ?? []).map((o) => o.textContent)
    const now = () => [${FIELD('Latitude')}, ${FIELD('Longitude')}, document.querySelector('input[aria-label="Place name"]')?.value].join(' ')
    const inStars = names().includes('Sydney') && list().selectedOptions[0]?.textContent === 'Sydney'
    ${TOOL('Streets')}
    ${WAIT(500)}
    ${TYPE('Place name', 'Somewhere else')}
    ${ENTER('Latitude', -42.885)}
    ${ENTER('Longitude', 147.335)}
    ${WAIT(200)}
    const away = list()?.selectedOptions[0]?.textContent + ' / ' + document.querySelector('button[aria-label="Forget this place"]')?.disabled
    const at = Array.from(list()?.options ?? []).find((o) => o.textContent === 'Sydney')?.value
    ${CHOOSE('Places used before', '__AT__').replace('"__AT__"', 'at')}
    ${WAIT(300)}
    const picked = now() + ' / ' + list()?.selectedOptions[0]?.textContent
    document.querySelector('button[aria-label="Forget this place"]').click()
    ${WAIT(300)}
    const forgotten = names().includes('Sydney')
    ${TOOL('Stars')}
    ${WAIT(500)}
    return [inStars, away, picked, forgotten, names().includes('Sydney')].join(' | ')
  })()`)
  check('a place a map was made of is offered again in the other map tools, and can be forgotten', usedPlace === 'true | Pick a place… / true | -33.87 151.21 Sydney / Sydney | false | false', usedPlace)

  // Photo prep: a photo becomes dots, is cropped with the mouse, is saved as a PNG for flat work,
  // and goes to the tumbler tool, which makes the dots itself after warping the photo.
  const PHOTO_BUSY = `(document.querySelector('[data-photo-size]')?.textContent ?? 'working').includes('working')`
  const PHOTO_SIZE = `(document.querySelector('[data-photo-size]')?.textContent ?? '').replace(' · working…', '')`
  const COLOURS = `(() => {
    const c = document.querySelector('canvas[data-dots]')
    if (!c) return 0
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    const seen = new Set()
    for (let p = 0; p < d.length; p += 4) seen.add((d[p] << 16) | (d[p + 1] << 8) | d[p + 2])
    return seen.size
  })()`
  const photoDots = await evaluate(`(async () => {
    ${TOOL('Photo')}
    ${WAIT(500)}
    document.querySelector('button[data-sample]').click()
    ${UNTIL(`document.querySelector('canvas[data-dots]')`)}
    // the close-up shows every dot; shown whole, a large photo has its dots averaged
    ${RADIO('Show', 'Close up')}.click()
    ${WAIT(400)}
    const size = ${PHOTO_SIZE}
    const dots = ${COLOURS}
    ${CHOOSE('Dots', 'none')}
    ${UNTIL(`${COLOURS} > 50`)}
    const greys = ${COLOURS} > 50
    ${CHOOSE('Dots', 'halftone')}
    ${UNTIL(`${COLOURS} === 2`)}
    const halftone = ${COLOURS}
    ${CHOOSE('Dots', 'floyd')}
    ${UNTIL(`${COLOURS} === 2`)}
    ${CHOOSE('Shape', '1:1')}
    ${UNTIL(`${PHOTO_SIZE}.includes('800 × 800')`)}
    const square = ${PHOTO_SIZE}
    ${CHOOSE('Shape', 'free')}
    ${RADIO('Show', 'Crop')}.click()
    ${WAIT(500)}
    const handles = document.querySelectorAll('rect[data-handle]').length
    const r = document.querySelector('rect[data-handle="se"]').getBoundingClientRect()
    return JSON.stringify({ size, dots, greys, halftone, square, handles, x: r.x + r.width / 2, y: r.y + r.height / 2 })
  })()`).then(JSON.parse)
  // the lower right corner of the square frame, pulled a good way to the left and a little up
  await drag(photoDots, { x: photoDots.x - 200, y: photoDots.y - 100 })
  const photoUse = await evaluate(`(async () => {
    ${UNTIL(`!${PHOTO_SIZE}.includes('800 × 800')`)}
    const cropped = ${PHOTO_SIZE}
    ${BUTTON('Whole photo')}.click()
    ${RADIO('Show', 'Result')}.click()
    ${UNTIL(`${PHOTO_SIZE}.includes('800 × 600 dots') && !${PHOTO_BUSY}`)}
    ${WAIT(300)}
    ${BUTTON('Save a PNG for flat work')}.click()
    ${UNTIL(`document.querySelector('[role="status"]')`)}
    const saved = document.querySelector('[role="status"]')?.textContent ?? ''
    ${BUTTON('Use on the tumbler')}.click()
    ${UNTIL(`document.querySelector('select[aria-label="Photos"]')`)}
    const photos = document.querySelector('select[aria-label="Photos"]')?.value
    // an earlier check left the design as a pattern; one photo is what is checked here
    ${RADIO('Design type', 'Logo')}.click()
    ${UNTIL(`document.querySelector('[title="sample photo.png"]')`)}
    // the export section names the size as a logo's once the logo is laid out (a pattern's are its SVG and PNG size)
    ${UNTIL(`document.querySelector('section[data-section="tapered-tumbler.export"]').textContent.includes('Size after import')`)}
    ${WAIT(600)}
    const artwork = !!document.querySelector('[title="sample photo.png"]')
    ${BUTTON('Save as PNG')}.click()
    ${UNTIL(`document.querySelector('[role="status"]')`)}
    return JSON.stringify({ cropped, saved, photos, artwork, tumbler: document.querySelector('[role="status"]')?.textContent ?? '' })
  })()`).then(JSON.parse)
  // the flat file: greys of eight bits, only black and white among them, 100 pixels to the centimetre
  const flatPng = existsSync(join(exportDir, 'sample photo 100 lines.png')) ? readFileSync(join(exportDir, 'sample photo 100 lines.png')) : null
  const flat = { header: '', perMetre: 0, values: '' }
  for (let pos = 8; flatPng && pos + 12 <= flatPng.length; ) {
    const length = flatPng.readUInt32BE(pos)
    const type = flatPng.toString('latin1', pos + 4, pos + 8)
    const data = flatPng.subarray(pos + 8, pos + 8 + length)
    if (type === 'IHDR') flat.header = `${data.readUInt32BE(0)}x${data.readUInt32BE(4)} bits ${data[8]} kind ${data[9]}`
    if (type === 'pHYs') flat.perMetre = data.readUInt32BE(0)
    if (type === 'IDAT') {
      const rows = inflateSync(data)
      const seen = new Set()
      for (let y = 0; y < 600; y++) for (let x = 1; x <= 800; x++) seen.add(rows[y * 801 + x])
      flat.values = [...seen].sort((a, b) => a - b).join(',')
    }
    pos += 12 + length
  }
  // the tumbler's file: every pixel of the warped photo is black or white, or clear outside it
  const tumblerPng = existsSync(join(exportDir, 'sample photo-tumbler-254dpi.png')) ? readFileSync(join(exportDir, 'sample photo-tumbler-254dpi.png')).toString('base64') : ''
  const warped = await evaluate(`(async () => {
    if (!${JSON.stringify(tumblerPng)}) return 'no file'
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(${JSON.stringify(tumblerPng)}), (c) => c.charCodeAt(0))]))
    const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height
    const g = c.getContext('2d'); g.drawImage(bitmap, 0, 0)
    const d = g.getImageData(0, 0, c.width, c.height).data
    let black = 0, white = 0, other = 0
    for (let p = 0; p < d.length; p += 4) {
      if (d[p + 3] === 0) continue
      if (d[p + 3] === 255 && d[p] === 0 && d[p + 1] === 0 && d[p + 2] === 0) black++
      else if (d[p + 3] === 255 && d[p] === 255 && d[p + 1] === 255 && d[p + 2] === 255) white++
      else other++
    }
    return [black > 20000, white > 20000, other].join('|')
  })()`)
  const photo = [photoDots.size, photoDots.dots, photoDots.greys, photoDots.halftone, photoDots.square, photoDots.handles].join('|')
  check('photo prep turns a photo into dots, and a square part of it when asked', photo === '80.0 × 60.0 mm · 800 × 600 dots|2|true|2|80.0 × 80.0 mm · 800 × 800 dots|8', photo)
  const croppedTo = /^80\.0 × (\d+\.\d) mm · 800 × \d+ dots$/.exec(photoUse.cropped)
  // narrower by more than it is lower, so the kept part is now higher than it is wide
  check('the frame around the kept part is dragged with the mouse', !!croppedTo && +croppedTo[1] > 85 && +croppedTo[1] < 130, photoUse.cropped)
  check(
    'its PNG for flat work holds only black and white, a row for each engraved line',
    photoUse.saved === 'Saved sample photo 100 lines.png' && flat.header === '800x600 bits 8 kind 0' && flat.perMetre === 10000 && flat.values === '0,255',
    `${photoUse.saved}; ${flat.header}; ${flat.perMetre} to the metre; values ${flat.values}`
  )
  check(
    'the tumbler takes the photo and makes the dots after warping it',
    photoUse.photos === 'floyd' && photoUse.artwork && photoUse.tumbler === 'Saved sample photo-tumbler-254dpi.png' && warped === 'true|true|0',
    `${JSON.stringify(photoUse)}; ${warped}`
  )
  await shot('tool-photo')

  // Proof pictures: the 3D tumbler saved as a picture with nothing behind it, as a sheet of four views, and as a clip of one turn.
  const proof = await evaluate(`(async () => {
    ${RADIO('Preview', 'On tumbler')}.click()
    ${WAIT(900)}
    const section = document.querySelector('section[data-section="tapered-tumbler.proof"]')
    const heading = section.querySelector('button[aria-expanded]')
    // the section is folded away at first
    const folded = heading.getAttribute('aria-expanded') === 'false'
    if (folded) heading.click()
    ${WAIT(300)}
    const status = () => section.querySelector('[role="status"]')?.textContent ?? ''
    const saved = async (ending, tries) => { for (let i = 0; i < tries && !status().endsWith(ending); i++) { ${WAIT(250)} } return status() }
    ${CHOOSE('Picture size', '1080')}
    ${CHOOSE('Picture shape', 'upright')}
    ${CHOOSE('Background', 'clear')}
    ${WAIT(200)}
    ${BUTTON('Save picture')}.click()
    const picture = await saved('-proof.png', 80)
    ${RADIO('Proof', 'Four views')}.click()
    ${WAIT(200)}
    ${CHOOSE('Sheet width', '2000')}
    ${CHOOSE('Background', 'dark')}
    ${TYPE('Customer', 'Smoke Check')}
    ${WAIT(200)}
    ${BUTTON('Save four views')}.click()
    const sheet = await saved('-four-views.png', 80)
    ${RADIO('Proof', 'Clip')}.click()
    ${WAIT(400)}
    const kinds = [...document.querySelectorAll('select[aria-label="Clip file"] option')].map((o) => o.value).join(',')
    ${CHOOSE('Clip size', '720')}
    ${CHOOSE('Seconds for one turn', '4')}
    ${CHOOSE('Clip file', 'mp4')}
    ${WAIT(200)}
    ${BUTTON('Save clip')}.click()
    const clip = await saved('-turntable.mp4', 240)
    return JSON.stringify({ folded, picture, sheet, kinds, clip })
  })()`).then(JSON.parse)
  const proofFile = (name) => (existsSync(join(exportDir, name)) ? readFileSync(join(exportDir, name)) : null)
  const pngShape = (png) => (png ? `${png.readUInt32BE(16)}x${png.readUInt32BE(20)} kind ${png[25]}` : 'no file')
  const picturePng = proofFile('sample photo-proof.png')
  const sheetPng = proofFile('sample photo-four-views.png')
  // the picture: nothing in the corners, the tumbler in the middle; the sheet: dark to its edges, with light words on it
  const proofPixels = await evaluate(`(async () => {
    const read = async (b64) => {
      if (!b64) return null
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]))
      const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height
      const g = c.getContext('2d'); g.drawImage(bitmap, 0, 0)
      return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data }
    }
    const picture = await read(${JSON.stringify(picturePng ? picturePng.toString('base64') : '')})
    const sheet = await read(${JSON.stringify(sheetPng ? sheetPng.toString('base64') : '')})
    if (!picture || !sheet) return 'no file'
    const at = (im, x, y) => Array.from(im.d.subarray(4 * (y * im.w + x), 4 * (y * im.w + x) + 4)).join(',')
    let clear = 0, solid = 0
    for (let p = 3; p < picture.d.length; p += 4) { if (picture.d[p] === 0) clear++; else if (picture.d[p] === 255) solid++ }
    // light pixels in the strip under the views: the customer's name and the sizes
    let words = 0
    for (let y = Math.round(sheet.h * 0.74); y < sheet.h; y++) for (let x = 0; x < sheet.w / 2; x++) { if (sheet.d[4 * (y * sheet.w + x)] > 200) words++ }
    const share = (n) => Math.round((100 * n) / (picture.w * picture.h))
    return [at(picture, 2, 2), at(picture, picture.w - 3, picture.h - 3), at(picture, picture.w / 2, picture.h / 2).split(',')[3], share(clear) > 20, share(solid) > 20, at(sheet, 2, 2), at(sheet, sheet.w - 3, sheet.h - 3), words > 500].join('|')
  })()`)
  // the clip: an MP4 with its index in front, holding four seconds of thirty frames
  const clipFile = proofFile('sample photo-turntable.mp4')
  const clipText = clipFile ? clipFile.toString('latin1') : ''
  const sttsAt = clipText.indexOf('stts')
  const clipShape = clipFile
    ? `${clipText.slice(4, 12)} moov ${clipText.indexOf('moov') > 0 && clipText.indexOf('moov') < clipText.indexOf('mdat')} frames ${sttsAt > 0 ? clipFile.readUInt32BE(sttsAt + 12) : 0} avcC ${clipText.includes('avcC')}`
    : 'no file'
  check(
    'a proof picture of the tumbler is saved with nothing behind it',
    proof.folded && proof.picture === 'Saved sample photo-proof.png' && pngShape(picturePng) === '864x1080 kind 6' && proofPixels.startsWith('0,0,0,0|0,0,0,0|255|true|true|'),
    `${proof.picture}; ${pngShape(picturePng)}; ${proofPixels}`
  )
  check(
    'the four views are saved as one sheet with the customer and the sizes under them',
    proof.sheet === 'Saved sample photo-four-views.png' && /^2000x1\d\d\d kind 6$/.test(pngShape(sheetPng)) && proofPixels.endsWith('|24,27,32,255|24,27,32,255|true'),
    `${proof.sheet}; ${pngShape(sheetPng)}; ${proofPixels}`
  )
  check(
    'a turntable clip is saved as an MP4 of one even turn',
    proof.kinds === 'mp4,webm' && proof.clip === 'Saved sample photo-turntable.mp4' && clipShape === 'ftypisom moov true frames 120 avcC true' && clipFile.length > 20000,
    `${proof.kinds}; ${proof.clip}; ${clipShape}; ${clipFile?.length ?? 0} bytes`
  )
  await shot('tool-proof')

  // Line art: the same photo drawn as dots, lines and a spiral, saved as an SVG, and handed to the tumbler as a logo of its own size.
  const ART_READY = `(() => { const t = document.querySelector('[data-photo-size]')?.textContent ?? 'working'; return !t.includes('working') && /dot|line|piece/.test(t) })()`
  const lineArt = await evaluate(`(async () => {
    ${TOOL('Photo')}
    ${WAIT(500)}
    ${RADIO('Engraved as', 'Line art')}.click()
    ${WAIT(400)}
    const seen = {}
    for (const style of ['halftone', 'crosshatch', 'spiral', 'stipple', 'hatch']) {
      const select = document.querySelector('select[aria-label="Style"]')
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, style)
      select.dispatchEvent(new Event('change', { bubbles: true }))
      ${WAIT(500)}
      ${UNTIL(ART_READY)}
      ${WAIT(300)}
      seen[style] = (document.querySelector('[data-photo-size]')?.textContent ?? '') + ' / ' + document.querySelectorAll('svg[aria-label="The photo as line art"] path').length
    }
    const curves = ${READOUT('Curves in the file')}
    ${BUTTON('Save as SVG…')}.click()
    ${UNTIL(`document.querySelector('[role="status"]')`)}
    const saved = document.querySelector('[role="status"]')?.textContent ?? ''
    ${BUTTON('Use on the tumbler')}.click()
    ${UNTIL(`document.querySelector('[title="sample photo hatch lines.svg"]')`)}
    const artwork = !!document.querySelector('[title="sample photo hatch lines.svg"]')
    ${UNTIL(`document.querySelector('section[data-section="tapered-tumbler.export"]').textContent.includes('Size after import')`)}
    const design = document.querySelector('[role="radiogroup"][aria-label="Design type"] [aria-checked="true"]')?.textContent
    const size = document.querySelector('section[data-section="tapered-tumbler.design"]').textContent.includes('80.0 × 60.0 mm')
    // the artwork check has looked at it: every line is thick enough for the laser
    ${CHECKED}
    const check = document.querySelector('section[data-section="tapered-tumbler.check"] button[aria-expanded]')?.textContent.trim()
    // back to a picture of dots, as the photo tool starts
    ${TOOL('Photo')}
    ${WAIT(400)}
    ${RADIO('Engraved as', 'A picture of dots')}.click()
    ${WAIT(400)}
    ${TOOL('Tumbler')}
    ${WAIT(400)}
    return JSON.stringify({ seen, curves, saved, artwork, design, size, check })
  })()`).then(JSON.parse)
  const artFile = existsSync(join(exportDir, 'sample photo hatch lines.svg')) ? readFileSync(join(exportDir, 'sample photo hatch lines.svg'), 'utf8') : ''
  check(
    'line art draws the photo as halftone dots, hatch, crosshatch, a spiral and stipple',
    /^80\.0 × 60\.0 mm · [\d,]+ dots \/ 1$/.test(lineArt.seen.halftone) &&
      /^80\.0 × 60\.0 mm · [\d,]+ lines \/ 1$/.test(lineArt.seen.hatch) &&
      /^80\.0 × 60\.0 mm · [\d,]+ lines \/ 1$/.test(lineArt.seen.crosshatch) &&
      lineArt.seen.spiral === '80.0 × 60.0 mm · one unbroken line / 1' &&
      /^80\.0 × 60\.0 mm · [\d,]+ dots \/ 1$/.test(lineArt.seen.stipple) &&
      /^[\d,]+$/.test(lineArt.curves),
    JSON.stringify(lineArt.seen)
  )
  check(
    'its file is a drawing of the size the photo is engraved at, all filled shapes',
    lineArt.saved === 'Saved sample photo hatch lines.svg' && artFile.includes('width="80mm"') && artFile.includes('height="60mm"') && artFile.includes('fill="#000000"') && !artFile.includes('<image') && !/stroke="#/.test(artFile),
    `${lineArt.saved}; ${artFile.slice(0, 240)}`
  )
  check(
    'the tumbler takes line art as a logo of that size, and the artwork check finds nothing in it',
    lineArt.artwork && lineArt.design === 'Logo' && lineArt.size && lineArt.check === 'Artwork check',
    JSON.stringify({ ...lineArt, seen: undefined })
  )
  await shot('tool-line-art')

  // The pattern maker: a honeycomb that fits round a whole number of times, saved as a file and handed to the tumbler as a wrap right round.
  const pattern = await evaluate(`(async () => {
    ${TOOL('Pattern')}
    ${WAIT(500)}
    ${RADIO('Sheet', 'Typed in')}.click()
    ${RADIO('Pattern', 'Honeycomb')}.click()
    ${RADIO('Made as', 'Shapes to engrave')}.click()
    ${UNTIL(`${READOUT('Sheet')} === '250.0 × 120.0 mm' && document.querySelector('svg[aria-label="Pattern"] path')`)}
    const sheet = ${READOUT('Sheet')}
    const engraved = ${READOUT('Engraved')}
    const walls = ${READOUT('Lines drawn')}
    const fits = Array.from(document.querySelectorAll('section[data-section="pattern-maker.style"] p')).find((p) => p.textContent.includes('fit round'))?.textContent ?? ''
    ${BUTTON('Save as SVG…')}.click()
    ${UNTIL(`document.querySelector('[role="status"]')`)}
    const saved = document.querySelector('[role="status"]')?.textContent ?? ''
    // every kind draws something, as shapes and as lines
    const kinds = []
    for (const kind of ['Scales', 'Waves', 'Chevrons', 'Contour lines', 'Cells', 'Dots', 'Guilloche']) {
      ${RADIO('Pattern', '__KIND__').replace('"__KIND__"', 'kind')}.click()
      ${WAIT(700)}
      const filled = document.querySelectorAll('svg[aria-label="Pattern"] path[fill="#000000"]').length
      ${RADIO('Made as', 'Lines to score')}.click()
      ${WAIT(500)}
      const scored = document.querySelectorAll('svg[aria-label="Pattern"] path[stroke="#0000ff"]').length
      ${RADIO('Made as', 'Shapes to engrave')}.click()
      if (filled > 0 && scored > 0) kinds.push(kind)
    }
    // contour lines for the tumbler as it is set: the sheet is one turn of it
    ${RADIO('Pattern', 'Contour lines')}.click()
    ${RADIO('Sheet', 'For the tumbler')}.click()
    ${WAIT(900)}
    const turn = ${READOUT('One turn by the band')}
    ${BUTTON('Use on the tumbler')}.click()
    ${UNTIL(`document.querySelector('[title="Contour lines pattern.svg"]')`)}
    const artwork = !!document.querySelector('[title="Contour lines pattern.svg"]')
    const design = document.querySelector('[role="radiogroup"][aria-label="Design type"] [aria-checked="true"]')?.textContent
    ${UNTIL(`document.querySelector('svg[role="img"] path')`)}
    // the artwork check has looked at it and finds nothing: what the seam cuts is whole on the tumbler
    ${CHECKED}
    const check = document.querySelector('section[data-section="tapered-tumbler.check"] button[aria-expanded]')?.textContent.trim()
    return JSON.stringify({ sheet, engraved, walls, fits, saved, kinds: kinds.length, turn, artwork, design, check })
  })()`).then(JSON.parse)
  const patternFile = existsSync(join(exportDir, 'honeycomb-250x120mm.svg')) ? readFileSync(join(exportDir, 'honeycomb-250x120mm.svg'), 'utf8') : ''
  check(
    'pattern maker draws a honeycomb that fits round, and every other pattern as shapes and as lines',
    pattern.sheet === '250.0 × 120.0 mm' && /^\d+ % of the sheet$/.test(pattern.engraved) && pattern.walls === '0.80 mm' && /^\d+ fit round, each \d+\.\d+ mm wide\./.test(pattern.fits) && pattern.kinds === 7,
    JSON.stringify(pattern)
  )
  check(
    'its file is the size of the sheet, in the colour that is engraved',
    pattern.saved === 'Saved honeycomb-250x120mm.svg' && patternFile.includes('width="250mm"') && patternFile.includes('height="120mm"') && patternFile.includes('fill="#000000"') && patternFile.includes('Its left edge carries on at its right edge.'),
    `${pattern.saved}; ${patternFile.slice(0, 300)}`
  )
  check(
    'the tumbler takes a pattern as a wrap right round, and the artwork check finds nothing in it',
    /^\d+\.\d × \d+\.\d mm$/.test(pattern.turn) && pattern.artwork && pattern.design === 'Continuous wrap' && pattern.check === 'Artwork check',
    JSON.stringify(pattern)
  )
  await shot('tool-pattern')

  await evaluate(`(async () => {
    ${TOOL('Tumbler')}
    ${WAIT(500)}
  })()`)

  // ---------------------------------------------------------------- projects
  let state = await evaluate(PROJECT)
  // the design type and the removed artwork differ from a blank project
  check('a project without a file is marked as changed, not named', state.name === 'Untitled project' && state.changed, JSON.stringify(state))
  const fresh = await evaluate(`(async () => {
    ${KEY({ key: 'n', code: 'KeyN', ctrlKey: true })}
    ${WAIT(300)}
    const asked = document.querySelector('dialog[open] h2')?.textContent
    ;[...document.querySelectorAll('dialog button')].find((b) => b.textContent === "Don't save")?.click()
    ${WAIT(400)}
    return asked + ',' + document.querySelector('[role="radiogroup"][aria-label="Design type"] [aria-checked="true"]')?.textContent
  })()`)
  state = await evaluate(PROJECT)
  check('New project asks, then starts a blank one', fresh === 'Save this project first?,Logo' && !state.changed, `${fresh} ${JSON.stringify(state)}`)
  check('no errors in the console', problems.length === 0, problems.slice(0, 3).join(' | '))

  // The app is closed with another tool on screen, and opens there the next time. Every tool has
  // a project of its own, and New project in one leaves the others as they are.
  await evaluate(`(async () => {
    ${TOOL('Kerf')}
    ${WAIT(400)}
  })()`)
  state = await evaluate(PROJECT)
  check('another tool has a project of its own', state.name === 'Untitled project' && state.dialog === '', JSON.stringify(state))
  await pressClose()
  check('a project without a file closes without asking', await closedWithin(15000))

  // ---------------------------------------------------------------- second run: a project file
  // The recent list is the app's own file; writing it between two runs stands in for the Open dialog.
  check('the app kept its files in the profile made for this run', existsSync(join(profile, 'tumbler-presets.json')))
  writeFileSync(join(profile, 'recent-projects.json'), JSON.stringify({ version: 1, projects: [projectFile, outlineFile, olderFile, goneFile] }))
  start()
  ;({ evaluate, shot, click, drag, problems } = await connect())

  const reopened = await evaluate(TOOL_NOW)
  check('the app opens in the tool it was closed in', reopened === 'Kerf', reopened)
  // opened from another tool: the project says which tool it belongs to, and that tool comes up
  const opened = await evaluate(`(async () => {
    const found = await ${MENU_ITEM('file', 'Smoke badge.ltproj')}
    ${UNTIL(`${TOOL_NOW} === 'Tumbler'`)}
    ${WAIT(1200)}
    return [found, ${TOOL_NOW}, ${FIELD('Rim diameter')}, ${FIELD('Width on tumbler')}, !!document.querySelector('[title="badge.svg"]'),
      document.querySelector('[role="radiogroup"][aria-label="Rotary type"] [aria-checked="true"]')?.textContent].join(',')
  })()`)
  state = await evaluate(PROJECT)
  check('a recent project opens in its own tool, with its settings and artwork', opened === 'true,Tumbler,95,80,true,Roller', opened)
  check('it is named and unchanged', state.name === 'Smoke badge.ltproj' && !state.changed && state.notice === 'Opened Smoke badge.ltproj', JSON.stringify(state))
  check('the window title names it', (await evaluate('document.title')) === 'Smoke badge.ltproj – Laser Tools')
  await shot('7-project')

  const savedState = await evaluate(`(async () => {
    ${RADIO('Rotary type', 'Chuck')}.click()
    ${WAIT(300)}
    const changed = !!document.querySelector('[data-project-name] [aria-label="Changes not saved"]')
    ${KEY({ key: 's', code: 'KeyS', ctrlKey: true })}
    ${WAIT(900)}
    return changed + ',' + !!document.querySelector('[data-project-name] [aria-label="Changes not saved"]') + ',' + document.querySelector('[data-notice]')?.textContent
  })()`)
  const onDisk = JSON.parse(readFileSync(projectFile, 'utf8'))
  check(
    'Ctrl+S saves the change into the file',
    savedState === 'true,false,Saved Smoke badge.ltproj' &&
      onDisk.data.settings.rotary === 'chuck' &&
      onDisk.data.settings.pattern?.layout === 'grid' &&
      Buffer.from(onDisk.data.artwork[0].data, 'base64').toString() === badge,
    `${savedState} rotary=${onDisk.data.settings.rotary}`
  )
  check('the file holds the project, not the app settings', !/pngDpi|units|mirror/.test(JSON.stringify(onDisk)))
  check('a chuck is saved with the largest diameter', onDisk.data.settings.machine?.dRefMode === 'large', JSON.stringify(onDisk.data.settings.machine))

  // A project from before the chuck lost its choice of diameters opens with the largest one, here
  // the base, and not the one that was typed in for it. That is no change to the project.
  const older = await evaluate(`(async () => {
    const found = await ${MENU_ITEM('file', 'Smoke older chuck.etproj')}
    ${UNTIL(`(document.querySelector('[data-notice]')?.textContent ?? '').startsWith('Opened Smoke older')`)}
    ${WAIT(900)}
    const seen = [found, ${FIELD('Base diameter')}, ${READOUT('Type into xTool Studio')}, ${READOUT('Rotary diameter to type in')}, !!document.querySelector('select[aria-label="Diameter in software"]')].join(',')
    const state = ${PROJECT}
    // back to the project the checks below go on with
    await ${MENU_ITEM('file', 'Smoke badge.ltproj')}
    ${UNTIL(`(document.querySelector('[data-notice]')?.textContent ?? '') === 'Opened Smoke badge.ltproj'`)}
    ${WAIT(900)}
    return { seen, state, back: ${PROJECT} }
  })()`)
  check(
    'a project saved with another diameter for the chuck opens with the largest one, unchanged',
    older.seen === 'true,91,⌀ 91.00 mm,⌀ 91.00 mm,false' &&
      older.state.name === 'Smoke older chuck.etproj' &&
      !older.state.changed &&
      older.state.dialog === '' &&
      older.back.name === 'Smoke badge.ltproj' &&
      !older.back.changed,
    JSON.stringify(older)
  )

  // ---------------------------------------------------------------- a project in every tool
  // Every other tool opens a project of its own, with a file in every place it takes one, and
  // saves it again. The recent list holds eight, so the files are listed a few at a time; the
  // app reads the list again after every project command, also one that is refused.
  const listRecent = async (files) => {
    writeFileSync(join(profile, 'recent-projects.json'), JSON.stringify({ version: 1, projects: [...files, goneFile] }))
    await evaluate(`(async () => {
      await ${MENU_ITEM('file', 'Smoke trace.etproj')}
      ${WAIT(700)}
    })()`)
  }
  const wrong = []
  for (let at = 0; at < EVERY_TOOL.length; at += 6) {
    const batch = EVERY_TOOL.slice(at, at + 6)
    await listRecent(batch.map((entry) => entry.file))
    for (const entry of batch) {
      const seen = await evaluate(`(async () => {
        const notice = () => document.querySelector('[data-notice]')?.textContent ?? ''
        const found = await ${MENU_ITEM('file', entry.name)}
        ${UNTIL(`document.querySelector('dialog[open] h2') || /^(Opened|The project)/.test(notice())`)}
        // what the tool was last set to has no file: given up here
        const asked = document.querySelector('dialog[open] h2')?.textContent ?? ''
        Array.from(document.querySelectorAll('dialog button')).find((b) => b.textContent === "Don't save")?.click()
        ${UNTIL(`/^(Opened|The project)/.test(notice())`)}
        ${UNTIL(`${TOOL_NOW} === ${JSON.stringify(entry.short)}`)}
        // long enough for the tool to draw, and for a setting it would change by itself to show as a change
        ${WAIT(900)}
        const opened = { found, asked, tool: ${TOOL_NOW}, ...${PROJECT} }
        ${KEY({ key: 's', code: 'KeyS', ctrlKey: true })}
        ${UNTIL(`/^(Saved|The project)/.test(notice())`)}
        return { opened, saved: ${PROJECT} }
      })()`)
      const { opened, saved } = seen
      let onDisk = null
      try {
        onDisk = JSON.parse(readFileSync(entry.file, 'utf8'))
      } catch {
        // said below
      }
      const faults = []
      if (!opened.found) faults.push('not in the recent list')
      if (opened.asked !== '' && opened.asked !== 'Save this project first?') faults.push(`asked "${opened.asked}"`)
      if (opened.tool !== entry.short) faults.push(`the tool on screen is ${opened.tool}`)
      if (opened.notice !== `Opened ${entry.name}`) faults.push(`on opening: ${opened.notice}`)
      if (opened.name !== entry.name || opened.changed) faults.push(`after opening: ${opened.name}${opened.changed ? ', changed' : ''}`)
      if (opened.dialog !== '') faults.push(`a dialog stayed open: ${opened.dialog}`)
      if (saved.notice !== `Saved ${entry.name}` || saved.changed) faults.push(`on saving: ${saved.notice}${saved.changed ? ', changed' : ''}`)
      if (!onDisk || onDisk.tool !== entry.tool || typeof onDisk.app !== 'string') faults.push('the file is not a project of this tool')
      else {
        if (!covers(onDisk.data.settings, entry.settings)) faults.push(`settings saved as ${JSON.stringify(onDisk.data.settings).slice(0, 200)}`)
        if (Object.keys(onDisk.data.settings).length <= Object.keys(entry.settings).length) faults.push('the settings that were not in the file were not written')
        for (const [id, piece] of Object.entries(entry.pieces ?? {})) {
          if (!covers(onDisk.data[id], piece)) faults.push(`${id} saved as ${JSON.stringify(onDisk.data[id] ?? null).slice(0, 160)}`)
        }
      }
      if (faults.length > 0) wrong.push(`${entry.tool}: ${faults.join('; ')}`)
    }
  }
  check(`each of the other ${EVERY_TOOL.length} tools opens a project of its own and saves it again, files and all`, wrong.length === 0, wrong.join(' | '))
  check('no errors in the console', problems.length === 0, problems.slice(0, 3).join(' | '))
  await shot('7-project-every-tool')
  // back to the tumbler tool, with the first projects in the list again
  await listRecent([projectFile, outlineFile])
  await evaluate(`(async () => {
    ${TOOL('Tumbler')}
    ${WAIT(500)}
  })()`)

  // ---------------------------------------------------------------- a project of another tool
  // The cut outline tool is left with something set that no file holds; opening a project into
  // it asks about that first, whichever tool is on screen.
  const asked = await evaluate(`(async () => {
    ${TOOL('Outline')}
    ${WAIT(500)}
    ${BUTTON('None')}.click()
    ${WAIT(300)}
    const untitled = ${PROJECT}
    ${TOOL('Tumbler')}
    ${WAIT(400)}
    const found = await ${MENU_ITEM('file', 'Smoke outline.etproj')}
    ${UNTIL(`document.querySelector('dialog[open] h2')`)}
    const dialog = document.querySelector('dialog[open] h2')?.textContent
    const about = document.querySelector('dialog[open] [data-save-first]')?.dataset.saveFirst
    const still = ${TOOL_NOW}
    Array.from(document.querySelectorAll('dialog button')).find((b) => b.textContent === "Don't save")?.click()
    ${UNTIL(`${TOOL_NOW} === 'Outline'`)}
    ${WAIT(1200)}
    return [untitled.name, untitled.changed, found, dialog, about, still].join(',')
  })()`)
  check('opening a project asks about what its tool would lose', asked === 'Untitled project,true,true,Save this project first?,cut-outline,Tumbler', asked)
  const outlineOpened = await evaluate(`[${TOOL_NOW}, ${FIELD('Artwork width')}, ${FIELD('Distance from the artwork')}, !!document.querySelector('[title="badge.svg"]'),
      document.querySelector('[role="radiogroup"][aria-label="Hanging"] [aria-checked="true"]')?.textContent,
      document.querySelectorAll('svg[aria-label="Artwork with its cut line"] #cut path[stroke="#ff0000"]').length].join(',')`)
  state = await evaluate(PROJECT)
  check('a project of another tool opens there, with the artwork that was open in it', outlineOpened === 'Outline,60,5,true,Hole only,1', outlineOpened)
  check('it is named and unchanged too', state.name === 'Smoke outline.etproj' && !state.changed && state.notice === 'Opened Smoke outline.etproj', JSON.stringify(state))
  await shot('7-project-outline')

  const outlineSaved = await evaluate(`(async () => {
    ${BUTTON('Tab with a hole')}.click()
    ${WAIT(300)}
    const changed = !!document.querySelector('[data-project-name] [aria-label="Changes not saved"]')
    ${KEY({ key: 's', code: 'KeyS', ctrlKey: true })}
    ${WAIT(900)}
    return changed + ',' + !!document.querySelector('[data-project-name] [aria-label="Changes not saved"]') + ',' + document.querySelector('[data-notice]')?.textContent
  })()`)
  const outlineOnDisk = JSON.parse(readFileSync(outlineFile, 'utf8'))
  check(
    'Ctrl+S saves the project of the tool on screen, artwork and all',
    outlineSaved === 'true,false,Saved Smoke outline.etproj' &&
      outlineOnDisk.tool === 'cut-outline' &&
      outlineOnDisk.data.settings.hanger === 'tab' &&
      outlineOnDisk.data.settings.distance === 5 &&
      outlineOnDisk.data.settings.smooth === 1 &&
      outlineOnDisk.data.artwork.name === 'badge.svg' &&
      outlineOnDisk.data.artwork.with.width === 60 &&
      Buffer.from(outlineOnDisk.data.artwork.data, 'base64').toString() === badge,
    `${outlineSaved} ${JSON.stringify(outlineOnDisk.data.settings)}`
  )
  check('and leaves the other tool\'s file alone', JSON.parse(readFileSync(projectFile, 'utf8')).tool === 'tapered-tumbler')

  const each = await evaluate(`(async () => {
    ${TOOL('Tumbler')}
    ${WAIT(500)}
    const tumbler = ${PROJECT}.name + '|' + document.title
    ${TOOL('Outline')}
    ${WAIT(500)}
    return tumbler + '|' + ${PROJECT}.name + '|' + document.title
  })()`)
  check('each tool keeps its own project open', each === 'Smoke badge.ltproj|Smoke badge.ltproj – Laser Tools|Smoke outline.etproj|Smoke outline.etproj – Laser Tools', each)

  // File > New in one tool starts a blank project there and leaves the other tool's project open
  const fresh2 = await evaluate(`(async () => {
    ${KEY({ key: 'n', code: 'KeyN', ctrlKey: true })}
    ${WAIT(500)}
    const outline = [${PROJECT}.name, ${PROJECT}.changed, ${PROJECT}.dialog, !!document.querySelector('button[data-sample]'), ${FIELD('Distance from the artwork')}].join(',')
    ${TOOL('Tumbler')}
    ${WAIT(500)}
    return outline + '|' + ${PROJECT}.name
  })()`)
  check('New project clears the tool on screen and no other', fresh2 === 'Untitled project,false,,true,2|Smoke badge.ltproj', fresh2)

  const gone = await evaluate(`(async () => {
    const found = await ${MENU_ITEM('file', 'Smoke trace.etproj')}
    ${WAIT(800)}
    return [found, ${TOOL_NOW}, ${PROJECT}.name, document.querySelector('[data-notice]')?.textContent].join('|')
  })()`)
  check(
    'a project of a tool that was removed is refused, and nothing changes',
    gone === 'true|Tumbler|Smoke badge.ltproj|The project could not be opened. This project was made with a tool this version of the app does not have.',
    gone
  )

  // ---------------------------------------------------------------- closing with unsaved changes
  // Two tools are left with changes to their files; the window is closed from a third.
  await evaluate(`(async () => {
    const found = await ${MENU_ITEM('file', 'Smoke outline.etproj')}
    ${UNTIL(`${TOOL_NOW} === 'Outline'`)}
    ${WAIT(1000)}
    ${BUTTON('None')}.click()
    ${WAIT(300)}
    ${TOOL('Tumbler')}
    ${WAIT(500)}
    ${RADIO('Rotary type', 'Roller')}.click()
    ${WAIT(400)}
    // the question has to come from whichever tool is on screen
    ${TOOL('Kerf')}
    ${WAIT(400)}
  })()`)
  await pressClose()
  await new Promise((r) => setTimeout(r, 1200))
  state = await evaluate(PROJECT)
  check('closing with unsaved changes asks first', state.dialog === 'Save the changes to Smoke badge.ltproj?', JSON.stringify(state))
  await shot('8-save-first')
  const kept = await evaluate(`(async () => {
    const about = document.querySelector('dialog[open] [data-save-first]')?.dataset.saveFirst
    Array.from(document.querySelectorAll('dialog button')).find((b) => b.textContent === 'Cancel').click()
    ${WAIT(300)}
    const dialog = ${PROJECT}.dialog
    ${TOOL('Tumbler')}
    ${WAIT(400)}
    const tumbler = ${PROJECT}.changed
    ${TOOL('Outline')}
    ${WAIT(400)}
    const outline = ${PROJECT}.changed
    ${TOOL('Kerf')}
    ${WAIT(400)}
    return [about, dialog, tumbler, outline].join(',')
  })()`)
  check('Cancel keeps the window open and the changes of both tools', kept === 'tapered-tumbler,,true,true', kept)
  check('no errors in the console', problems.length === 0, problems.slice(0, 3).join(' | '))

  // Closed through the File menu this time, which asks the same way. (A second signal of the kind
  // pressClose sends ends the app outright on Linux, with nothing asked.)
  const second = await Promise.race([
    exited.then(() => 'the app closed before it had asked'),
    evaluate(`(async () => {
      const found = await ${MENU_ITEM('file', 'Exit')}
      ${UNTIL(`document.querySelector('dialog[open] h2')`)}
      const first = document.querySelector('dialog[open] h2')?.textContent
      Array.from(document.querySelectorAll('dialog button')).find((b) => b.textContent === "Don't save").click()
      ${UNTIL(`document.querySelector('dialog[open] h2') && document.querySelector('dialog[open] h2').textContent !== first`)}
      return first + '|' + document.querySelector('dialog[open] h2')?.textContent + '|' + document.querySelector('dialog[open] [data-save-first]')?.dataset.saveFirst
    })()`)
  ])
  check('closing asks about every tool that would lose work', second === 'Save the changes to Smoke badge.ltproj?|Save the changes to Smoke outline.etproj?|cut-outline', second)
  evaluate(`[...document.querySelectorAll('dialog button')].find((b) => b.textContent === "Don't save").click()`).catch(() => {})
  check("Don't save closes the app", await closedWithin(15000))
  check('and leaves the files as they were last saved', JSON.parse(readFileSync(projectFile, 'utf8')).data.settings.rotary === 'chuck' && JSON.parse(readFileSync(outlineFile, 'utf8')).data.settings.hanger === 'tab')
} catch (e) {
  console.log(`FAIL  ${e instanceof Error ? e.message : e}`)
  failures.push('run')
} finally {
  app?.kill()
}

console.log(`\nScreenshots and the profile of this run: ${work}`)
console.log(failures.length === 0 ? 'All checks passed.' : `${failures.length} check(s) failed.`)
process.exit(failures.length === 0 ? 0 : 1)
