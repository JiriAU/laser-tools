import { describe, expect, it } from 'vitest'
import { newProjectName, OLD_PROJECT_EXTENSIONS, PROJECT_EXTENSION } from '../src/shared/api'
import { PROJECT_FORMAT, PROJECT_VERSION, readProjectFile, writeProjectFile } from '../src/renderer/src/app/projectFile'
import { base64ToBytes, bytesToBase64 } from '../src/renderer/src/core/base64'
import {
  BLANK_PROJECT,
  type ProjectSettings,
  projectKey,
  projectSettings,
  readProjectData,
  readProjectSettings,
  settingsFromProject,
  writeProjectData
} from '../src/renderer/src/tools/tapered-tumbler/projectData'
import { DEFAULTS, type Settings, machineFor } from '../src/renderer/src/tools/tapered-tumbler/settings'
import { SETTINGS_VERSION } from '../src/renderer/src/tools/tapered-tumbler/settingsMigration'

/** Settings that differ from the defaults in every part a project holds, and in parts it does not. */
function worked(): Settings {
  const s = structuredClone(DEFAULTS)
  s.units = 'in'
  s.measure = 'circumference'
  s.shimSpan = 150
  s.output = { rim: 'right', mirror: true, pngDpi: 508, designDpi: 96, minLine: 0.06 }
  s.profile = { ...s.profile, mode: 'sections', rimD: 92, rows: [{ dist: 0, d: 92 }, { dist: 80, d: 92 }, { dist: 160, d: 71 }], rowsKind: 'slant' }
  s.variant = 'pattern'
  s.logo = { ...s.logo, width: 44, mapping: 'sticker', lockAspect: false }
  s.pattern = { ...s.pattern, layout: 'spiral', arc: 180, keepApart: false, random: { ...s.pattern.random, seed: 4711, skip: 20 } }
  s.continuous = { ...s.continuous, mapping: 'angular', trueAt: 0.25 }
  s.rotary = 'roller'
  s.machine = { ...s.machine, dRefMode: 'at', dRefAt: 35, tiltMode: 'none' }
  s.artworkFit = 'stretch'
  s.artworkBox = 'content'
  s.imageDots = { kind: 'stucki', spacing: 0.8, angle: 30 }
  s.names = { ...s.names, enabled: true, list: 'Anna\nBen | Best man', fontId: 'installed:Arial-BoldMT', fontLabel: 'Arial Bold', capHeight: 8, dy: 12, rule: 'wider', shown: 1 }
  s.view = { ...s.view, tab: '3d', bodyColor: '#aa0000', graphicColor: '#ffffff' }
  return s
}

describe('base64', () => {
  it('carries any bytes there and back', () => {
    const bytes = new Uint8Array(100_000)
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7919 + (i >> 8)) & 0xff
    const text = bytesToBase64(bytes)
    expect(text).toMatch(/^[A-Za-z0-9+/]+=*$/)
    expect(base64ToBytes(text)).toEqual(bytes)
  })

  it('handles the empty file and the three paddings', () => {
    expect(bytesToBase64(new Uint8Array())).toBe('')
    expect(base64ToBytes('')).toEqual(new Uint8Array())
    expect(bytesToBase64(new Uint8Array([104]))).toBe('aA==')
    expect(bytesToBase64(new Uint8Array([104, 105]))).toBe('aGk=')
    expect(bytesToBase64(new Uint8Array([104, 105, 33]))).toBe('aGkh')
  })

  it('refuses text that is not base64', () => {
    expect(() => base64ToBytes('not base64!')).toThrow()
  })
})

describe('project file', () => {
  it('writes a file it can read back', () => {
    const text = writeProjectFile({ tool: 'tapered-tumbler', data: { a: 1, nested: { b: [1, 2] } } }, '9.9.9', new Date('2026-12-18T10:00:00Z'))
    const raw = JSON.parse(text)
    expect(raw.format).toBe(PROJECT_FORMAT)
    expect(raw.version).toBe(PROJECT_VERSION)
    expect(raw.app).toBe('9.9.9')
    expect(raw.saved).toBe('2026-12-18T10:00:00.000Z')
    expect(readProjectFile(text)).toEqual({ tool: 'tapered-tumbler', data: { a: 1, nested: { b: [1, 2] } } })
  })

  it('reads a file that starts with a byte order mark', () => {
    const text = writeProjectFile({ tool: 't', data: {} }, '1.0.0')
    expect(readProjectFile(`﻿${text}`).tool).toBe('t')
  })

  it('says so when the file is something else', () => {
    expect(() => readProjectFile('<svg xmlns="http://www.w3.org/2000/svg"/>')).toThrow(/not a Laser Tools project/)
    expect(() => readProjectFile('{"some":"json"}')).toThrow(/not a Laser Tools project/)
    expect(() => readProjectFile('[]')).toThrow(/not a Laser Tools project/)
    expect(() => readProjectFile('')).toThrow(/not a Laser Tools project/)
  })

  it('refuses a file from a newer version instead of misreading it', () => {
    const newer = JSON.stringify({ format: PROJECT_FORMAT, version: PROJECT_VERSION + 1, tool: 't', data: {} })
    expect(() => readProjectFile(newer)).toThrow(/newer version/)
  })

  it('refuses a file without a tool or without data', () => {
    expect(() => readProjectFile(JSON.stringify({ format: PROJECT_FORMAT, version: 1, data: {} }))).toThrow(/damaged/)
    expect(() => readProjectFile(JSON.stringify({ format: PROJECT_FORMAT, version: 1, tool: 't', data: 'text' }))).toThrow(/damaged/)
  })
})

describe('tumbler project', () => {
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h10v10z"/></svg>')
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 255, 128])

  it('comes back as it was saved, through a real file', () => {
    const s = worked()
    const data = writeProjectData(s, [
      { name: 'logo.svg', scale: 1, bytes: svg },
      { name: 'photo.png', scale: 0.5, bytes: png }
    ])
    const text = writeProjectFile({ tool: 'tapered-tumbler', data }, '0.0.0')
    const back = readProjectData(readProjectFile(text).data)
    expect(back.problems).toEqual([])
    expect(back.settings).toEqual(projectSettings(s))
    expect(back.artwork).toEqual([
      { name: 'logo.svg', scale: 1, bytes: svg },
      { name: 'photo.png', scale: 0.5, bytes: png }
    ])
  })

  it('holds the job, and leaves out how the app and the laser are set up', () => {
    const data = writeProjectData(worked(), [])
    const saved = JSON.stringify(data)
    expect(Object.keys(data.settings).sort()).toEqual(
      ['artworkBox', 'artworkFit', 'colours', 'continuous', 'imageDots', 'logo', 'machine', 'names', 'pattern', 'profile', 'rotary', 'variant'].sort()
    )
    expect(data.settings.colours).toEqual({ body: '#aa0000', graphic: '#ffffff' })
    for (const appSetting of ['units', 'measure', 'shimSpan', 'pngDpi', 'designDpi', 'mirror', '"rim"', 'showFrame', 'minLine', 'showChecks']) {
      expect(saved).not.toContain(appSetting)
    }
    expect(data.settingsVersion).toBe(SETTINGS_VERSION)
  })

  it('does not share anything with the settings it was written from', () => {
    const s = worked()
    const data = writeProjectData(s, [])
    data.settings.profile.rows[0].d = 1
    data.settings.pattern.random.seed = 1
    expect(s.profile.rows[0].d).toBe(92)
    expect(s.pattern.random.seed).toBe(4711)
  })

  it('replaces the job in the settings and nothing else', () => {
    const before = worked()
    const patch = settingsFromProject(BLANK_PROJECT, before.view)
    const after: Settings = { ...before, ...patch }
    expect(projectSettings(after)).toEqual(BLANK_PROJECT)
    // the app's own settings stay
    expect(after.units).toBe('in')
    expect(after.measure).toBe('circumference')
    expect(after.shimSpan).toBe(150)
    expect(after.output).toEqual(before.output)
    expect(after.view.tab).toBe('3d')
    // and the defaults are not handed out to be changed
    expect(patch.profile).not.toBe(DEFAULTS.profile)
    expect(patch.profile?.rows).not.toBe(DEFAULTS.profile.rows)
  })

  it('fills in what an older or shortened file does not have', () => {
    const back = readProjectSettings({ variant: 'continuous', profile: { rimD: 100 }, pattern: { random: { seed: 9 } } }, SETTINGS_VERSION)
    expect(back.variant).toBe('continuous')
    expect(back.profile).toEqual({ ...BLANK_PROJECT.profile, rimD: 100 })
    expect(back.pattern).toEqual({ ...BLANK_PROJECT.pattern, random: { ...BLANK_PROJECT.pattern.random, seed: 9 } })
    expect(back.machine).toEqual(BLANK_PROJECT.machine)
    expect(back.colours).toEqual(BLANK_PROJECT.colours)
  })

  it('brings a project from before the pattern wrap up to date', () => {
    const back = readProjectSettings({ variant: 'wrap', wrap: { top: 22, bottom: 8, fit: 0.4 } }, 1)
    expect(back.variant).toBe('pattern')
    expect(back.pattern).toEqual({ ...BLANK_PROJECT.pattern, top: 22, bottom: 8 })
  })

  it('never passes on a value the tool cannot work with', () => {
    const back = readProjectSettings(
      {
        variant: 'hologram',
        rotary: 7,
        profile: { mode: 'sphere', rimD: 'wide', height: Number.NaN, rows: [{ dist: 0, d: 80 }, { dist: 'far', d: 80 }, null] },
        logo: 'none',
        pattern: { layout: 'grid; drop table', columns: null, keepApart: 'yes', random: [] },
        machine: { dRefMode: 'at', tiltMode: 'sideways', dRefAt: 12 },
        artworkFit: 'cover',
        colours: { body: 'red', graphic: '#12345g' },
        somethingElse: { kept: false }
      },
      SETTINGS_VERSION
    )
    // the rotary is a chuck again, and a chuck works from the largest diameter only
    expect(back).toEqual({
      ...BLANK_PROJECT,
      machine: { ...BLANK_PROJECT.machine, dRefAt: 12 }
    })
    expect('somethingElse' in back).toBe(false)
    expect(readProjectSettings(null, SETTINGS_VERSION)).toEqual(BLANK_PROJECT)
    expect(readProjectSettings('text', SETTINGS_VERSION)).toEqual(BLANK_PROJECT)
  })

  it('opens a project saved while a chuck had a choice of diameters with the largest diameter', () => {
    expect(BLANK_PROJECT.rotary).toBe('chuck')
    expect(BLANK_PROJECT.machine.dRefMode).toBe('large')
    // "centre" and "small" were choices of a chuck up to version 0.10.0, and "custom" a diameter typed for it
    for (const dRefMode of ['centre', 'small', 'custom', 'at', 'large']) {
      const back = readProjectSettings({ rotary: 'chuck', machine: { dRefMode, dRefCustom: 64, dRefAt: 20, tiltMode: 'none' } }, SETTINGS_VERSION)
      expect(back.machine).toEqual({ dRefMode: 'large', dRefCustom: 64, dRefAt: 20, tiltMode: 'none', tiltCustomDeg: 0 })
    }
    // a roller keeps where its diameter comes from, with the numbers that go with it
    const roller = (dRefMode: string): string =>
      readProjectSettings({ rotary: 'roller', machine: { dRefMode, dRefCustom: 64, dRefAt: 20 } }, SETTINGS_VERSION).machine.dRefMode
    expect(roller('at')).toBe('at')
    expect(roller('custom')).toBe('custom')
    // and never works from the largest diameter, which is not where its wheels are
    expect(roller('large')).toBe('at')
    expect(roller('centre')).toBe('at')
  })

  it('lets the rotary decide which diameter it works from', () => {
    const m = DEFAULTS.machine
    expect(machineFor('chuck', { ...m, dRefMode: 'custom' }).dRefMode).toBe('large')
    expect(machineFor('chuck', { ...m, dRefMode: 'at' }).dRefMode).toBe('large')
    expect(machineFor('roller', { ...m, dRefMode: 'large' }).dRefMode).toBe('at')
    expect(machineFor('roller', { ...m, dRefMode: 'custom', dRefCustom: 71.3 })).toEqual({ ...m, dRefMode: 'custom', dRefCustom: 71.3 })
    // what is right already is handed back as it is, so that nothing looks changed
    expect(machineFor('chuck', m)).toBe(m)
    const at = { ...m, dRefMode: 'at' as const }
    expect(machineFor('roller', at)).toBe(at)
  })

  it('knows the words every choice may be', () => {
    // a setting that is a word and not checked would let any text through: every one in the
    // defaults must be turned back when it is given a word that does not exist
    const nonsense = (value: unknown): unknown => {
      if (typeof value === 'string') return 'no-such-word'
      if (Array.isArray(value)) return value
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, nonsense(v)]))
      return value
    }
    // what is typed, and the font that was picked, is text of its own and is kept as it is
    const typed = { list: 'no-such-word', fontId: 'no-such-word', fontLabel: 'no-such-word', second: 'no-such-word' }
    expect(readProjectSettings(nonsense(BLANK_PROJECT), SETTINGS_VERSION)).toEqual({ ...BLANK_PROJECT, names: { ...BLANK_PROJECT.names, ...typed } })
  })

  it('holds whether photos are engraved as dots, and opens an older project with their greys kept', () => {
    const s = worked()
    const data = JSON.parse(JSON.stringify(writeProjectData(s, [])))
    expect(data.settings.imageDots).toEqual({ kind: 'stucki', spacing: 0.8, angle: 30 })
    expect(settingsFromProject(readProjectData(data).settings, DEFAULTS.view).imageDots).toEqual(s.imageDots)
    const { imageDots: _dots, ...older } = data.settings
    expect(readProjectSettings(older, SETTINGS_VERSION).imageDots).toEqual({ kind: 'none', spacing: 0.5, angle: 45 })
    // a way of making dots this version does not know is not passed on to the code that makes them
    expect(readProjectSettings({ ...older, imageDots: { kind: 'sparkle', spacing: 1, angle: 0 } }, SETTINGS_VERSION).imageDots).toEqual({ kind: 'none', spacing: 1, angle: 0 })
  })

  it('holds the names in bulk with the job, but not which name the preview shows', () => {
    const s = worked()
    const data = JSON.parse(JSON.stringify(writeProjectData(s, [])))
    expect(data.settings.names).toEqual({ ...DEFAULTS.names, enabled: true, list: 'Anna\nBen | Best man', fontId: 'installed:Arial-BoldMT', fontLabel: 'Arial Bold', capHeight: 8, dy: 12, rule: 'wider', shown: undefined })
    expect('shown' in data.settings.names).toBe(false)
    const back = settingsFromProject(readProjectData(data).settings, DEFAULTS.view)
    expect(back.names).toEqual({ ...s.names, shown: 0 })
    // a project from before there were names opens with them switched off
    const { names: _names, ...older } = data.settings
    expect(readProjectSettings(older, SETTINGS_VERSION).names).toEqual(BLANK_PROJECT.names)
    expect(BLANK_PROJECT.names.enabled).toBe(false)
  })

  it('keeps a valid list of sections and replaces one that is too short', () => {
    const rows = [{ dist: 0, d: 90 }, { dist: 50, d: 90, note: 'x' }, { dist: 120, d: 60 }]
    expect(readProjectSettings({ profile: { rows } }, SETTINGS_VERSION).profile.rows).toEqual([
      { dist: 0, d: 90 },
      { dist: 50, d: 90 },
      { dist: 120, d: 60 }
    ])
    expect(readProjectSettings({ profile: { rows: [{ dist: 0, d: 90 }] } }, SETTINGS_VERSION).profile.rows).toEqual(BLANK_PROJECT.profile.rows)
  })

  it('opens the rest when one artwork cannot be read', () => {
    const data = writeProjectData(DEFAULTS, [{ name: 'good.svg', scale: 2, bytes: svg }])
    const broken = {
      ...data,
      artwork: [...data.artwork, { name: 'bad.png', scale: 1, data: '***' }, { scale: 1 }, { name: 'empty.svg', scale: 1, data: '' }, { name: 'odd.svg', scale: -3, data: data.artwork[0].data }]
    }
    const back = readProjectData(JSON.parse(JSON.stringify(broken)))
    expect(back.artwork.map((a) => [a.name, a.scale])).toEqual([
      ['good.svg', 2],
      ['odd.svg', 1]
    ])
    expect(back.problems).toEqual([
      'bad.png could not be read from the project.',
      'artwork 3 could not be read from the project.',
      'empty.svg could not be read from the project.'
    ])
  })

  it('keeps the quick fix of the artwork check beside the file it was made from', () => {
    const repair = { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>', done: { overlap: 3, thin: 1 } }
    const data = writeProjectData(DEFAULTS, [
      { name: 'logo.svg', scale: 1, bytes: svg, repair },
      { name: 'plain.svg', scale: 1, bytes: svg }
    ])
    const back = readProjectData(readProjectFile(writeProjectFile({ tool: 'tapered-tumbler', data }, '0.0.0')).data)
    expect(back.problems).toEqual([])
    expect(back.artwork).toEqual([
      { name: 'logo.svg', scale: 1, bytes: svg, repair },
      { name: 'plain.svg', scale: 1, bytes: svg }
    ])
    // what is no fix is left out, and counts that are none are dropped: the file still opens
    const odd = { ...data, artwork: [{ ...data.artwork[0], fixed: { svg: 7 } }, { ...data.artwork[1], fixed: { svg: repair.svg, done: { thin: 'many', overlap: 2, other: 5 } } }] }
    expect(readProjectData(JSON.parse(JSON.stringify(odd))).artwork.map((a) => a.repair)).toEqual([undefined, { svg: repair.svg, done: { overlap: 2 } }])
  })

  it('refuses data that is not a tumbler project, or is from a newer version', () => {
    expect(() => readProjectData({})).toThrow(/damaged/)
    expect(() => readProjectData({ settings: [] })).toThrow(/damaged/)
    expect(() => readProjectData(null)).toThrow(/damaged/)
    expect(() => readProjectData({ settingsVersion: SETTINGS_VERSION + 1, settings: {} })).toThrow(/newer version/)
    // a project without artwork is fine
    expect(readProjectData({ settingsVersion: SETTINGS_VERSION, settings: {} }).artwork).toEqual([])
  })

  it('tells a changed project from an unchanged one', () => {
    const base: ProjectSettings = structuredClone(BLANK_PROJECT)
    const art = [{ id: 'art-1', scale: 1 }]
    const key = projectKey(base, art)
    expect(projectKey(structuredClone(base), [{ id: 'art-1', scale: 1 }])).toBe(key)
    expect(projectKey({ ...base, rotary: 'roller' }, art)).not.toBe(key)
    expect(projectKey({ ...base, colours: { ...base.colours, body: '#000000' } }, art)).not.toBe(key)
    expect(projectKey(base, [{ id: 'art-1', scale: 1.5 }])).not.toBe(key)
    expect(projectKey(base, [{ id: 'art-2', scale: 1 }])).not.toBe(key)
    expect(projectKey(base, [])).not.toBe(key)
    // the quick fix changes the artwork, and undoing it gives the project it was before
    const fixed = projectKey(base, [{ id: 'art-1', scale: 1, repair: { at: 3 } }])
    expect(fixed).not.toBe(key)
    expect(projectKey(base, [{ id: 'art-1', scale: 1, repair: { at: 4 } }])).not.toBe(fixed)
    expect(projectKey(base, [{ id: 'art-1', scale: 1, repair: undefined }])).toBe(key)
    // what belongs to the app does not make a project different
    const a = worked()
    const b = { ...a, units: 'mm' as const, output: { ...a.output, mirror: false }, view: { ...a.view, tab: '2d' as const } }
    expect(projectKey(projectSettings(a), [])).toBe(projectKey(projectSettings(b), []))
  })
})

describe('the ending of a project file', () => {
  it('is not one an earlier version gave', () => {
    expect(PROJECT_EXTENSION).toBe('ltproj')
    expect(OLD_PROJECT_EXTENSIONS).toContain('etproj')
    expect(OLD_PROJECT_EXTENSIONS).not.toContain(PROJECT_EXTENSION)
  })

  it('a project from an earlier version gets the ending of today when it is saved as a new file', () => {
    expect(newProjectName('Camp mug.etproj')).toBe('Camp mug.ltproj')
    expect(newProjectName('Camp mug.ETPROJ')).toBe('Camp mug.ltproj')
    expect(newProjectName('v1.2 mug.etproj')).toBe('v1.2 mug.ltproj')
  })

  it('any other name is left as it is', () => {
    expect(newProjectName('Camp mug.ltproj')).toBe('Camp mug.ltproj')
    expect(newProjectName('Camp mug.json')).toBe('Camp mug.json')
    expect(newProjectName('Camp mug')).toBe('Camp mug')
    expect(newProjectName('etproj')).toBe('etproj')
    expect(newProjectName('.etproj')).toBe('.etproj')
  })
})
