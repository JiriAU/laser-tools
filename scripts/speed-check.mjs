// Starts the built app and measures how long it takes: to show its window, to open each tool,
// and where the time of a start goes. It changes nothing: the app runs in a profile folder of
// its own, made for this run.
//
// Run with: npx electron-vite build && node scripts/speed-check.mjs
//           on Linux without a screen: xvfb-run -a node scripts/speed-check.mjs
//       or: node scripts/speed-check.mjs "dist/win-unpacked/Laser Tools.exe"
// Add --profile to also list the functions that take most of the time while the app starts, or
// --profile=Stars (a name in the tool rail) for the time it takes to open that tool and draw it.
import { spawn } from 'node:child_process'
import { mkdtempSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const port = 9334
const flags = process.argv.slice(2).filter((a) => a.startsWith('--'))
const packaged = process.argv.slice(2).find((a) => !a.startsWith('--'))
const profileFlag = flags.find((f) => f.startsWith('--profile'))
const profileTool = profileFlag?.split('=')[1]
const windows = process.platform === 'win32'
const exe = packaged ? resolve(packaged) : join(root, 'node_modules/electron/dist', windows ? 'electron.exe' : 'electron')
const container = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
const work = mkdtempSync(join(tmpdir(), 'laser-tools-speed-'))
const args = [
  ...(packaged ? [] : ['.']),
  ...(windows ? [] : container),
  `--user-data-dir=${join(work, 'profile')}`,
  `--remote-debugging-port=${port}`,
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows'
]

const ms = (n) => `${Math.round(n)} ms`.padStart(8)

async function connect() {
  let page
  for (let i = 0; i < 120 && !page; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      page = list.find((t) => t.type === 'page')
    } catch {
      // not listening yet
    }
    if (!page) await new Promise((r) => setTimeout(r, 100))
  }
  if (!page) throw new Error('The app did not start.')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((ok, fail) => {
    ws.onopen = ok
    ws.onerror = fail
  })
  let id = 0
  const pending = new Map()
  const events = []
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
    } else if (msg.method) events.push(msg)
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
  return { send, evaluate, events, close: () => ws.close() }
}

// In the page: count the time the page was busy in long stretches (over 50 ms) from now on.
const WATCH = `(() => {
  if (window.__busy) return
  window.__busy = { total: 0, longest: 0 }
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      window.__busy.total += e.duration
      window.__busy.longest = Math.max(window.__busy.longest, e.duration)
    }
  }).observe({ type: 'longtask', buffered: true })
})()`
// In the page: wait until the tool's main area holds something and two frames were drawn after it.
// \`from\` is the tool shown before a click, or '' at the start.
const SETTLED = (from = '\'\'') => `new Promise((done) => {
  const start = performance.now()
  const ready = () =>
    document.querySelector('nav[aria-label="Tools"]') &&
    document.querySelector('main') &&
    !document.querySelector('[data-tool-loading]') &&
    document.querySelector('[data-tool]')?.dataset.tool !== ${from}
  const step = () => {
    if (ready() || performance.now() - start > 30000) requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now())))
    else setTimeout(step, 5)
  }
  step()
})`

const started = Date.now()
const app = spawn(exe, args, { cwd: root, stdio: 'ignore' })
try {
  const { send, evaluate, events, close } = await connect()
  await send('Runtime.enable')
  const drawn = await evaluate(SETTLED())
  const shown = Date.now() - started
  const timing = await evaluate(`(() => {
    const nav = performance.getEntriesByType('navigation')[0]
    const paint = performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint')
    const scripts = performance.getEntriesByType('resource').filter((r) => r.name.endsWith('.js'))
    return { dom: nav.domContentLoadedEventEnd, load: nav.loadEventEnd, paint: paint ? paint.startTime : 0, now: performance.now(), scripts: scripts.length }
  })()`)
  console.log('Start')
  console.log(`${ms(shown)}  from starting the program to the first tool drawn (includes Electron itself)`)
  console.log(`${ms(timing.dom)}  page script read and run (DOMContentLoaded)`)
  console.log(`${ms(drawn)}  first tool drawn, counted from the page's start`)

  const out = join(root, 'out/renderer/assets')
  try {
    const files = readdirSync(out).filter((f) => f.endsWith('.js'))
    const sizes = files.map((f) => ({ f, kb: statSync(join(out, f)).size / 1024 })).sort((a, b) => b.kb - a.kb)
    const total = sizes.reduce((s, x) => s + x.kb, 0)
    console.log(`\nScript files: ${files.length}, ${Math.round(total)} kB together; the largest:`)
    for (const { f, kb } of sizes.slice(0, 6)) console.log(`${`${Math.round(kb)} kB`.padStart(9)}  ${f}`)
  } catch {
    // a packed build keeps them inside its archive
  }

  // Open every tool in turn, twice: the first time loads it, the second only shows it again.
  await evaluate(WATCH)
  const tools = await evaluate(`Array.from(document.querySelectorAll('nav[aria-label="Tools"] button[data-tool-id]')).map((b) => b.textContent.trim())`)
  for (const round of ['first time', 'again']) {
    console.log(`\nOpening each tool (${round}): time to the tool drawn, and the longest stretch the window could not answer`)
    for (const tool of [...tools.slice(1), tools[0]]) {
      const r = await evaluate(`(async () => {
        const before = { ...window.__busy }
        const from = document.querySelector('[data-tool]').dataset.tool
        const t0 = performance.now()
        Array.from(document.querySelectorAll('nav[aria-label="Tools"] button[data-tool-id]')).find((b) => b.textContent.trim() === ${JSON.stringify(tool)}).click()
        await new Promise((r) => setTimeout(r, 0))
        const t1 = await ${SETTLED('from')}
        await new Promise((r) => setTimeout(r, 300))
        return { took: t1 - t0, busy: window.__busy.total - before.total, longest: window.__busy.longest }
      })()`)
      console.log(`${ms(r.took)}  ${tool.padEnd(10)} busy ${ms(r.busy)}`)
      await evaluate(`window.__busy.longest = 0`)
    }
  }

  // In every tool (with its sample artwork, where it has one), change its first settings a few
  // times, as a person typing or dragging would, and count how long the window could not answer
  // each time. A tool that works out its drawing on the window's own thread shows here.
  console.log('\nChanging settings in each tool: time the window could not answer, per change (average and worst)')
  for (const tool of tools) {
    const r = await evaluate(`(async () => {
      const from = document.querySelector('[data-tool]').dataset.tool
      Array.from(document.querySelectorAll('nav[aria-label="Tools"] button[data-tool-id]')).find((b) => b.textContent.trim() === ${JSON.stringify(tool)}).click()
      await ${SETTLED('from')}
      const sample = document.querySelector('[data-tool] button[data-sample]')
      if (sample) {
        sample.click()
        await new Promise((r) => setTimeout(r, 1500))
      }
      await new Promise((r) => setTimeout(r, 500))
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const costs = []
      const measure = async (change) => {
        const before = window.__busy.total
        const t0 = performance.now()
        change()
        await frames()
        const t1 = performance.now()
        await new Promise((r) => setTimeout(r, 150))
        costs.push(Math.max(window.__busy.total - before, t1 - t0))
      }
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      const slide = (slider, value) => {
        set.call(slider, String(value))
        slider.dispatchEvent(new Event('input', { bubbles: true }))
        slider.dispatchEvent(new Event('change', { bubbles: true }))
      }
      const key = (input, k) => input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
      for (const slider of Array.from(document.querySelectorAll('[data-tool] input[type="range"]:not(:disabled)')).slice(0, 3)) {
        const min = Number(slider.min || 0), max = Number(slider.max || 100), start = Number(slider.value)
        for (const f of [0.3, 0.6]) await measure(() => slide(slider, min + (max - min) * f))
        slide(slider, start)
        await new Promise((r) => setTimeout(r, 300))
      }
      for (const input of Array.from(document.querySelectorAll('[data-tool] input[inputmode="decimal"]:not(:disabled)')).slice(0, 5)) {
        input.focus()
        await measure(() => key(input, 'ArrowUp'))
        await measure(() => key(input, 'ArrowDown'))
        input.blur()
        await new Promise((r) => setTimeout(r, 100))
      }
      return { n: costs.length, avg: costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : 0, worst: costs.length ? Math.max(...costs) : 0 }
    })()`)
    console.log(r.n ? `${ms(r.avg)}  ${tool.padEnd(10)} worst ${ms(r.worst)}  (${r.n} changes)` : `           ${tool.padEnd(10)} nothing to change`)
  }

  if (profileFlag) {
    // Start the page again, or open the tool, with the profiler running and list where the time went.
    await send('Profiler.enable')
    await send('Profiler.setSamplingInterval', { interval: 200 })
    await send('Page.enable')
    if (profileTool) {
      // from another tool, so that the one profiled is drawn afresh
      await evaluate(`Array.from(document.querySelectorAll('nav[aria-label="Tools"] button[data-tool-id]'))[0].click()`)
      await new Promise((r) => setTimeout(r, 500))
      await send('Profiler.start')
      await evaluate(`(async () => {
        const from = document.querySelector('[data-tool]').dataset.tool
        Array.from(document.querySelectorAll('nav[aria-label="Tools"] button[data-tool-id]')).find((b) => b.textContent.trim() === ${JSON.stringify(profileTool)}).click()
        await ${SETTLED('from')}
      })()`)
    } else {
      await send('Profiler.start')
      await send('Page.reload', { ignoreCache: true })
      await new Promise((r) => setTimeout(r, 500))
      await evaluate(SETTLED())
    }
    await new Promise((r) => setTimeout(r, 500))
    const { result } = await send('Profiler.stop')
    const nodes = result.profile.nodes
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const self = new Map()
    const dt = result.profile.timeDeltas
    result.profile.samples.forEach((s, i) => self.set(s, (self.get(s) ?? 0) + (dt[i] ?? 0) / 1000))
    const byFile = new Map()
    const byFn = new Map()
    for (const [nid, t] of self) {
      const f = byId.get(nid).callFrame
      if (f.functionName === '(idle)' || f.functionName === '(program)') continue
      const file = f.url ? f.url.split('/').pop() : f.functionName
      byFile.set(file, (byFile.get(file) ?? 0) + t)
      const key = `${f.functionName || '(top level)'}  ${file}:${f.lineNumber + 1}`
      byFn.set(key, (byFn.get(key) ?? 0) + t)
    }
    console.log(`\n${profileTool ?? 'Start'}, profiled: time spent in each file`)
    for (const [f, t] of [...byFile].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`${ms(t)}  ${f}`)
    console.log(`\n${profileTool ?? 'Start'}, profiled: the functions that took longest themselves`)
    for (const [f, t] of [...byFn].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`${ms(t)}  ${f}`)
  }
  void events
  close()
} finally {
  app.kill()
}
