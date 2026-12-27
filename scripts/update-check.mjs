// Tries an update for real, from finding it to the app coming back as the newer version.
//
// It never touches the real app: it builds two throwaway versions under another name and app id
// ("Laser Tools Update Test"), so they install beside the real app, keep their data in a
// folder of their own, and update from a small server on this computer instead of from GitHub.
//
//   node scripts/update-check.mjs          the whole trial
//   node scripts/update-check.mjs --keep   leave the built files and folders for a look afterwards
//
// What it does:
//   1. builds versions 0.0.1 and 0.0.2 of the throwaway app into a temporary folder
//   2. runs 0.0.1 unpacked: it must find 0.0.2, download it and offer the restart; closing it then
//      must install nothing
//   3. installs 0.0.1 for the current user only, into the temporary folder, without shortcuts;
//      with unsaved work it must refuse to restart, ask to save first, and stay open on Cancel;
//      then it updates and must come back as 0.0.2
//   4. uninstalls the throwaway app and removes its folders
//
// For a few minutes "Laser Tools Update Test" is in Windows' list of installed apps.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { appendFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

const TRIAL_ID = 'com.engravingtools.updatetest'
const TRIAL_NAME = 'engraving-tools-update-test'
const TRIAL_PRODUCT = 'Laser Tools Update Test'
const OLD = '0.0.1'
const NEW = '0.0.2'
const FEED_PORT = 8377
const DEBUG_PORT = 9334

// The whole point is to stay away from the real app: stop if the names could ever collide.
if (pkg.build.appId === TRIAL_ID || pkg.name === TRIAL_NAME || pkg.build.productName === TRIAL_PRODUCT) {
  throw new Error('The throwaway app has the same name or id as the real app. Nothing was done.')
}
if (process.platform !== 'win32') throw new Error('The update trial runs on Windows only.')

const keep = process.argv.includes('--keep')
const work = mkdtempSync(join(tmpdir(), 'engraving-tools-update-trial-'))
const installDir = join(work, 'installed')
const installedExe = join(installDir, `${TRIAL_PRODUCT}.exe`)
const appData = join(process.env.APPDATA, TRIAL_NAME)
const updaterCache = join(process.env.LOCALAPPDATA, `${TRIAL_NAME}-updater`)
const marker = join(appData, 'update-pending.json')
// pictures of the update windows, kept after the run to look at
const shots = join(tmpdir(), 'engraving-tools-update-trial-pictures')
rmSync(shots, { recursive: true, force: true })
mkdirSync(shots, { recursive: true })

const failures = []
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures.push(label)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const powershell = (command) => spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).stdout.trim()

/** Delete a folder of the trial. Refuses anything that is not plainly one of its own. */
function removeTrialFolder(path) {
  const own = path.startsWith(work) || (basename(path).startsWith(TRIAL_NAME) && basename(path) !== pkg.name)
  if (!own) throw new Error(`Refusing to delete ${path}: it is not a folder of the trial.`)
  rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}

// ------------------------------------------------------------------ building

function build(version) {
  const out = join(work, `v${version}`)
  const config = {
    ...pkg.build,
    appId: TRIAL_ID,
    productName: TRIAL_PRODUCT,
    directories: { output: out, buildResources: join(root, 'build') },
    // the name decides the data folder and the updater's cache folder; the version is what the app says it is
    extraMetadata: { name: TRIAL_NAME, version },
    publish: { provider: 'generic', url: `http://127.0.0.1:${FEED_PORT}/` },
    // the real app keeps its old program name; the throwaway one is named after itself
    win: { ...pkg.build.win, target: ['nsis'], executableName: TRIAL_PRODUCT },
    nsis: {
      ...pkg.build.nsis,
      artifactName: 'Update-Test-Setup-${version}.${ext}',
      createDesktopShortcut: false,
      createStartMenuShortcut: false
    }
  }
  delete config.portable
  const file = join(work, `builder-${version}.json`)
  writeFileSync(file, JSON.stringify(config, null, 2))
  console.log(`      building throwaway version ${version}…`)
  execFileSync(process.execPath, [join(root, 'node_modules/electron-builder/cli.js'), '--win', '--publish', 'never', '--config', file], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit']
  })
  return out
}

// ------------------------------------------------------------------ the download site

/** Serves the newer version the way a download site would. What it does not have is a plain 404. */
function serve(folder) {
  const server = createServer((req, res) => {
    const name = basename(decodeURIComponent((req.url ?? '/').split('?')[0]))
    const path = join(folder, name)
    if (!name || !existsSync(path) || !statSync(path).isFile()) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, { 'content-length': statSync(path).size, 'content-type': 'application/octet-stream' })
    if (req.method === 'HEAD') res.end()
    else createReadStream(path).pipe(res)
  })
  return new Promise((ok) => server.listen(FEED_PORT, '127.0.0.1', () => ok(server)))
}

// ------------------------------------------------------------------ driving the app

function launch(exe, extra = []) {
  const child = spawn(
    exe,
    [
      ...extra,
      `--remote-debugging-port=${DEBUG_PORT}`,
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows'
    ],
    { stdio: 'ignore' }
  )
  const exited = new Promise((done) => child.on('exit', done))
  return { child, exitedWithin: (ms) => Promise.race([exited.then(() => true), sleep(ms).then(() => false)]) }
}

async function connect(settle = 1500) {
  let page
  for (let i = 0; i < 80 && !page; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json()
      page = list.find((t) => t.type === 'page')
    } catch {
      // not listening yet
    }
    if (!page) await sleep(500)
  }
  if (!page) throw new Error('The app did not start.')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((ok, fail) => {
    ws.onopen = ok
    ws.onerror = fail
  })
  let id = 0
  const pending = new Map()
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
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
  await send('Runtime.enable')
  await sleep(settle)
  evaluate.shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' })
    if (r.result?.data) writeFileSync(join(shots, `${name}.png`), Buffer.from(r.result.data, 'base64'))
  }
  return evaluate
}

/** Ask a window to close, as its X button does. */
function pressClose(pid) {
  powershell(`(Get-Process -Id ${pid} -ErrorAction SilentlyContinue) | ForEach-Object { $_.CloseMainWindow() | Out-Null }`)
}

/** The ids of the running copies of an exe that have a window. */
function windowsOf(exe) {
  const out = powershell(
    `Get-Process | Where-Object { $_.Path -eq '${exe.replaceAll("'", "''")}' -and $_.MainWindowHandle -ne 0 } | ForEach-Object { $_.Id }`
  )
  return out ? out.split(/\s+/).map(Number) : []
}
const runningCopies = (exe) =>
  Number(powershell(`@(Get-Process | Where-Object { $_.Path -eq '${exe.replaceAll("'", "''")}' }).Count`) || 0)
const installerRunning = () => powershell(`@(Get-Process | Where-Object { $_.ProcessName -like 'Update-Test-Setup*' }).Count`) !== '0'
const fileVersion = (exe) => powershell(`(Get-Item '${exe.replaceAll("'", "''")}').VersionInfo.ProductVersion`)

const WAIT = (ms) => `await new Promise((r) => setTimeout(r, ${ms}))`
const STATUS = `window.desktop.updateStatus().then((s) => ({ mode: s.mode, kind: s.state.kind, running: s.version, offered: s.state.offer?.version ?? null, percent: s.state.percent ?? null }))`
const PILL = `(document.querySelector('[data-update-pill]')?.textContent ?? '')`
// in brackets, so it can stand inside a longer expression
const DIALOG = `(document.querySelector('dialog[open] h2')?.textContent ?? '')`
const CLICK = (label) => `Array.from(document.querySelectorAll('dialog[open] button')).find((b) => b.textContent === ${JSON.stringify(label)})?.click()`

/** Wait until the update is in one of the given states. */
async function until(evaluate, kinds, ms) {
  const end = Date.now() + ms
  let now
  do {
    now = await evaluate(STATUS)
    if (kinds.includes(now.kind)) return now
    await sleep(500)
  } while (Date.now() < end)
  return now
}

/** From a fresh start to "downloaded and ready". */
async function findAndDownload(evaluate, label) {
  let now = await until(evaluate, ['idle', 'current', 'available', 'error'], 20000)
  await evaluate('window.desktop.checkForUpdates()')
  now = await until(evaluate, ['available', 'current', 'error'], 30000)
  check(`${label}: finds the newer version`, now.kind === 'available' && now.offered === NEW, JSON.stringify(now))
  check(`${label}: the top bar says so`, /Update available/.test(await evaluate(PILL)), await evaluate(PILL))
  const notes = await evaluate(`(async () => {
    document.querySelector('[data-update-pill]').click()
    ${WAIT(500)}
    const box = document.querySelector('dialog[open] [data-update-notes]')
    return (box?.textContent ?? '') + ' | ' + (box ? box.querySelectorAll('img, script, a, b, h2, li').length : -1)
  })()`)
  await evaluate.shot(`${label}-1-available`)
  await evaluate(`(async () => {
    ${CLICK('Later')}
    ${WAIT(300)}
  })()`)
  check(
    `${label}: shows what is new as plain words, with no markup from the download site`,
    /Trial notes/.test(notes) && /First thing/.test(notes) && /Second thing/.test(notes) && !/[<>]|alert/.test(notes) && notes.endsWith(' | 0'),
    notes
  )
  await evaluate('window.desktop.downloadUpdate()')
  now = await until(evaluate, ['ready', 'available', 'error'], 240000)
  check(`${label}: downloads it and offers the restart`, now.kind === 'ready', JSON.stringify(now))
  check(`${label}: the top bar offers the restart`, /Restart to update/.test(await evaluate(PILL)), await evaluate(PILL))
  await evaluate(`(async () => {
    document.querySelector('[data-update-pill]').click()
    ${WAIT(500)}
  })()`)
  await evaluate.shot(`${label}-2-ready`)
  await evaluate(`(async () => {
    ${CLICK('Later')}
    ${WAIT(300)}
  })()`)
}

// ------------------------------------------------------------------ the trial

let server
let running
try {
  console.log(`Working in ${work}`)
  execFileSync(process.execPath, [join(root, 'node_modules/electron-vite/bin/electron-vite.js'), 'build'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
  const v1 = build(OLD)
  const v2 = build(NEW)
  check('both throwaway versions were built', existsSync(join(v1, `Update-Test-Setup-${OLD}.exe`)) && existsSync(join(v2, 'latest.yml')))
  // notes as a download site would send them, with things in them that must never reach the page as markup
  appendFileSync(
    join(v2, 'latest.yml'),
    "releaseNotes: '<h2>Trial notes</h2><ul><li>First thing</li><li>Second <b>thing</b><img src=x onerror=alert(1)></li></ul><script>alert(2)</script>'\n"
  )
  server = await serve(v2)

  // ---------------------------------------------------------------- unpacked: find, download, close
  running = launch(join(v1, 'win-unpacked', `${TRIAL_PRODUCT}.exe`), [`--user-data-dir=${join(work, 'profile')}`])
  let evaluate = await connect()
  let now = await evaluate(STATUS)
  check('unpacked: the old version runs and can update', now.mode === 'installed' && now.running === OLD, JSON.stringify(now))
  await findAndDownload(evaluate, 'unpacked')
  pressClose(running.child.pid)
  check('unpacked: it closes', await running.exitedWithin(20000))
  await sleep(3000)
  check('unpacked: closing after a download installs nothing', !installerRunning() && !existsSync(installedExe))

  // ---------------------------------------------------------------- installed: guard, update, come back
  spawnSync(join(v1, `Update-Test-Setup-${OLD}.exe`), ['/S', '/currentuser', `/D=${installDir}`], { windowsVerbatimArguments: true })
  for (let i = 0; i < 240 && !(existsSync(installedExe) && !installerRunning()); i++) await sleep(500)
  check('installed: the old version installs into the trial folder', existsSync(installedExe) && fileVersion(installedExe).startsWith(OLD), fileVersion(installedExe))

  // a saved project, listed as a recent one so that no file dialog is needed
  const projectFile = join(work, 'Trial badge.ltproj')
  writeFileSync(
    projectFile,
    JSON.stringify({
      format: 'engraving-tools-project',
      version: 1,
      tool: 'tapered-tumbler',
      data: { settingsVersion: 2, settings: { variant: 'logo', profile: { rimD: 95, baseD: 72, height: 160 }, rotary: 'roller' }, artwork: [] }
    })
  )
  mkdirSync(appData, { recursive: true })
  writeFileSync(join(appData, 'recent-projects.json'), JSON.stringify({ version: 1, projects: [projectFile] }))

  running = launch(installedExe)
  evaluate = await connect()
  now = await evaluate(STATUS)
  check('installed: the old version runs', now.mode === 'installed' && now.running === OLD, JSON.stringify(now))

  const second = launch(installedExe)
  check('installed: a second copy does not stay open', await second.exitedWithin(20000))

  const changed = await evaluate(`(async () => {
    document.querySelector('[data-menu="file"]').click()
    ${WAIT(300)}
    Array.from(document.querySelectorAll('[role="menu"] [role^="menuitem"]')).find((b) => b.textContent.startsWith('Trial badge.ltproj'))?.click()
    ${WAIT(900)}
    Array.from(document.querySelectorAll('[role="radiogroup"][aria-label="Rotary type"] button')).find((b) => b.textContent === 'Chuck')?.click()
    ${WAIT(500)}
    return !!document.querySelector('[data-project-name] [aria-label="Changes not saved"]')
  })()`)
  check('installed: a saved project has unsaved changes', changed === true)

  await findAndDownload(evaluate, 'installed')

  const refused = await evaluate('window.desktop.installUpdate()')
  await sleep(2500)
  now = await evaluate(STATUS)
  check('installed: with unsaved work the shell refuses to start the installer', refused === false && now.kind === 'ready' && !installerRunning(), `${refused} ${now.kind}`)

  const asked = await evaluate(`(async () => {
    document.querySelector('[data-update-pill]').click()
    ${WAIT(400)}
    const title = ${DIALOG}
    ${CLICK('Restart now')}
    ${WAIT(800)}
    const question = ${DIALOG}
    ${CLICK('Cancel')}
    ${WAIT(600)}
    return title + ' | ' + question + ' | ' + ${DIALOG}
  })()`)
  await sleep(2500)
  now = await evaluate(STATUS)
  check(
    'installed: Restart now asks to save first, and Cancel leaves the app open with nothing started',
    asked === 'Updates | Save the changes to Trial badge.ltproj? | ' && now.kind === 'ready' && !installerRunning() && runningCopies(installedExe) > 0,
    `${asked} ${now.kind}`
  )

  evaluate(`(async () => {
    document.querySelector('[data-update-pill]').click()
    ${WAIT(400)}
    ${CLICK('Restart now')}
    ${WAIT(800)}
    ${CLICK("Don't save")}
  })()`).catch(() => {})
  check('installed: after "Don\'t save" the app closes for the update', await running.exitedWithin(30000))

  let back = false
  for (let i = 0; i < 360 && !back; i++) {
    await sleep(500)
    back = fileVersion(installedExe).startsWith(NEW) && windowsOf(installedExe).length > 0 && !installerRunning()
  }
  check('installed: the app comes back by itself as the newer version', back, `file version ${fileVersion(installedExe)}, windows ${windowsOf(installedExe).length}`)
  await sleep(4000)
  const log = existsSync(join(appData, 'update.log')) ? readFileSync(join(appData, 'update.log'), 'utf8') : ''
  check('installed: the restart was noted and the note was read at the next start', /Install on explicit quitAndInstall/.test(log) && !existsSync(marker))

  // The copy that came back has no debugging port. Close it and start it once more to look inside;
  // a note like the one a restart leaves shows what the app says after an update.
  for (const pid of windowsOf(installedExe)) pressClose(pid)
  for (let i = 0; i < 40 && runningCopies(installedExe) > 0; i++) await sleep(500)
  check('installed: the newer version closes normally', runningCopies(installedExe) === 0)
  writeFileSync(marker, JSON.stringify({ from: OLD, to: NEW }))
  running = launch(installedExe)
  evaluate = await connect(0)
  // the notice goes away by itself after a few seconds: look for it from the first moment
  let notice = ''
  for (let i = 0; i < 40 && !notice; i++) {
    notice = await evaluate(`document.querySelector('[data-notice]')?.textContent ?? ''`).catch(() => '')
    if (!notice) await sleep(200)
  }
  await evaluate.shot('updated-1-notice')
  now = await evaluate(STATUS)
  check('updated: it runs as the newer version and says so', now.running === NEW && notice === `Updated to version ${NEW}`, `${now.running} "${notice}"`)
  await evaluate('window.desktop.checkForUpdates()')
  now = await until(evaluate, ['current', 'available', 'error'], 30000)
  check('updated: it now has the newest version', now.kind === 'current', JSON.stringify(now))
  await evaluate(`(async () => {
    document.querySelector('[data-menu="help"]').click()
    ${WAIT(300)}
    Array.from(document.querySelectorAll('[role="menu"] [role^="menuitem"]')).find((b) => b.textContent.startsWith('Check for updates'))?.click()
    ${WAIT(1500)}
  })()`)
  await evaluate.shot('updated-2-newest')
  await evaluate(`(async () => {
    ${CLICK('Close')}
    ${WAIT(300)}
    document.querySelector('[data-menu="file"]').click()
    ${WAIT(300)}
    Array.from(document.querySelectorAll('[role="menu"] [role^="menuitem"]')).find((b) => b.textContent.startsWith('Settings'))?.click()
    ${WAIT(600)}
    document.querySelector('dialog[open] [data-settings="updates"]')?.scrollIntoView()
    ${WAIT(300)}
  })()`)
  await evaluate.shot('updated-3-settings')
  await evaluate(`(async () => {
    ${CLICK('Done')}
    ${WAIT(300)}
  })()`)
  pressClose(running.child.pid)
  check('updated: it closes', await running.exitedWithin(20000))
} catch (e) {
  console.log(`FAIL  ${e instanceof Error ? e.message : e}`)
  failures.push('run')
} finally {
  // ---------------------------------------------------------------- put everything back
  server?.close()
  running?.child.kill()
  powershell(`Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith('${work.replaceAll("'", "''")}') } | Stop-Process -Force -ErrorAction SilentlyContinue`)
  const uninstaller = join(installDir, `Uninstall ${TRIAL_PRODUCT}.exe`)
  if (existsSync(uninstaller)) {
    spawnSync(uninstaller, ['/currentuser', '/S'], { windowsVerbatimArguments: true })
    for (let i = 0; i < 120 && existsSync(installedExe); i++) await sleep(500)
  }
  check('the throwaway app was uninstalled', !existsSync(installedExe))
  if (failures.length > 0 && existsSync(join(appData, 'update.log'))) {
    console.log('\nThe end of the updater log:')
    console.log(readFileSync(join(appData, 'update.log'), 'utf8').split('\n').filter((l) => !/^\s|^"|^Headers|^}/.test(l)).slice(-25).join('\n'))
  }
  if (!keep) {
    for (const folder of [appData, updaterCache, work]) {
      try {
        removeTrialFolder(folder)
      } catch (e) {
        console.log(`      could not remove ${folder}: ${e instanceof Error ? e.message : e}`)
      }
    }
  } else {
    console.log(`\nKept: ${work}\n      ${appData}\n      ${updaterCache}`)
  }
}

console.log(`\nPictures of the update windows: ${shots}`)
console.log(failures.length === 0 ? 'The update trial passed.' : `${failures.length} check(s) failed.`)
process.exitCode = failures.length === 0 ? 0 : 1
