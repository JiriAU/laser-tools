// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { PROJECT_FORMAT, readProjectFile, writeProjectFile } from '../src/renderer/src/app/projectFile'
import type { ToolProject } from '../src/renderer/src/app/tool'
import { type Source, type SourceFile, conform, fileBase, fileFromJson, fileKey, fileOf, filePiece, fileToJson, numbers, settingsProject, withWords, withoutEnding } from '../src/renderer/src/app/toolProject'

/** A store as the tools have them, without the browser. */
function storeOf<S extends object>(start: S): { getState(): S; setState(patch: Partial<S>): void; subscribe(listener: () => void): () => void } {
  let state = structuredClone(start)
  const listeners = new Set<() => void>()
  return {
    getState: () => state,
    setState(patch) {
      state = { ...state, ...patch }
      listeners.forEach((l) => l())
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
}

/** What a project file would give back for what a project wrote. */
function throughFile(data: unknown): unknown {
  return JSON.parse(JSON.stringify(data))
}

describe('conform', () => {
  const blank = { width: 100, on: true, name: 'a', side: 'left', inner: { depth: 3, list: [1, 2] }, rows: [{ at: 0, kind: 'x' }] }

  it('keeps what fits and takes the rest from the blank', () => {
    const saved = { width: 55, on: 'yes', name: 7, inner: { depth: 'deep', list: [4, 'five', 6] }, rows: [{ at: 9 }, 'junk', { at: 'far', kind: 'y' }], extra: 1 }
    expect(conform(blank, saved)).toEqual({ width: 55, on: true, name: 'a', side: 'left', inner: { depth: 3, list: [4, 6] }, rows: [{ at: 9, kind: 'x' }, { at: 0, kind: 'y' }] })
  })

  it('gives the blank for what is no settings at all, as a copy', () => {
    for (const saved of [undefined, null, 4, 'text', []]) expect(conform(blank, saved)).toEqual(blank)
    expect(conform(blank, null).inner).not.toBe(blank.inner)
  })

  it('refuses numbers that are none', () => {
    expect(conform({ a: 1, b: 2, c: 3 }, { a: Number.NaN, b: Number.POSITIVE_INFINITY, c: null })).toEqual({ a: 1, b: 2, c: 3 })
  })

  it('holds a text to its words where it has some', () => {
    const words = { side: ['left', 'right'] }
    expect(conform(blank, { side: 'right' }, words).side).toBe('right')
    expect(conform(blank, { side: 'up' }, words).side).toBe('left')
    expect(conform(blank, { name: 'anything' }, words).name).toBe('anything')
    expect(withWords<typeof blank>(words)({ side: 'up', width: 5 }, blank)).toMatchObject({ side: 'left', width: 5 })
  })

  it('keeps an empty list of a file empty, and a list that starts empty as it starts', () => {
    expect(conform({ list: [1] }, { list: [] }).list).toEqual([])
    expect(conform({ list: [] as number[] }, { list: [1, 2] }).list).toEqual([])
    expect(numbers([1, 'a', 2, null, Number.NaN])).toEqual([1, 2])
    expect(numbers('1,2')).toEqual([])
  })
})

interface Settings {
  width: number
  shape: 'round' | 'square'
  label: string
  marks: number[]
  materialId: string
  view: 'flat' | '3d'
}
const BLANK: Settings = { width: 100, shape: 'round', label: '', marks: [], materialId: '', view: 'flat' }

function made(pieces: Parameters<typeof settingsProject<Settings>>[0]['pieces'] = []): { store: ReturnType<typeof storeOf<Settings>>; project: ToolProject } {
  const store = storeOf(BLANK)
  const project = settingsProject<Settings>({
    store,
    blank: BLANK,
    view: ['view'],
    choices: { shape: { round: true, square: true }, view: { flat: true, '3d': true } },
    special: { marks: numbers },
    pieces,
    name: (s) => s.label || 'thing'
  })
  return { store, project }
}

describe('a project of settings', () => {
  it('holds the settings of the job and leaves out how the work is shown', async () => {
    const { store, project } = made()
    store.setState({ width: 42, shape: 'square', label: 'Sign', marks: [3, 4], view: '3d' })
    const data = throughFile(project.write())
    expect(data).toEqual({ settings: { width: 42, shape: 'square', label: 'Sign', marks: [3, 4], materialId: '' } })

    store.setState({ ...BLANK })
    expect(await project.read(data)).toEqual([])
    expect(store.getState()).toEqual({ width: 42, shape: 'square', label: 'Sign', marks: [3, 4], materialId: '', view: 'flat' })
  })

  it('is as new after clearing, whichever view is up', () => {
    const { store, project } = made()
    expect(project.key()).toBe(project.blankKey())
    store.setState({ view: '3d' })
    expect(project.key()).toBe(project.blankKey())
    store.setState({ width: 7 })
    expect(project.key()).not.toBe(project.blankKey())
    project.clear()
    expect(project.key()).toBe(project.blankKey())
    expect(store.getState()).toEqual({ ...BLANK, view: '3d' })
  })

  it('reads a file from another version without taking what it cannot work with', async () => {
    const { store, project } = made()
    await project.read({ settings: { width: 'wide', shape: 'star', label: 5, marks: [1, 'two'], view: '3d', gone: true } })
    expect(store.getState()).toEqual({ ...BLANK, marks: [1] })
  })

  it('refuses a file with no settings and changes nothing', async () => {
    const { store, project } = made()
    store.setState({ width: 42 })
    await expect(project.read({ width: 1 })).rejects.toThrow(/damaged/)
    await expect(project.read(null)).rejects.toThrow(/damaged/)
    expect(store.getState().width).toBe(42)
  })

  it('tells when anything it holds changes', () => {
    const { store, project } = made()
    const seen = vi.fn()
    const stop = project.watch(seen)
    store.setState({ width: 1 })
    expect(seen).toHaveBeenCalledTimes(1)
    stop()
    store.setState({ width: 2 })
    expect(seen).toHaveBeenCalledTimes(1)
  })

  it('offers a file name that every system takes', () => {
    const { store, project } = made()
    expect(project.suggestName()).toBe('thing')
    store.setState({ label: 'Anna & Ben: 10/12?' })
    expect(project.suggestName()).toBe('Anna Ben 10 12')
    expect(fileBase('  ../..  ', 'project')).toBe('project')
    expect(fileBase('street map -33.73 150.31', 'x')).toBe('street map -33.73 150.31')
    expect(fileBase('kerf test 3.5 mm.', 'x')).toBe('kerf test 3.5 mm')
    expect(fileBase(`${withoutEnding('logo final.svg')} stencil`, 'x')).toBe('logo final stencil')
    expect(withoutEnding('no ending')).toBe('no ending')
  })

  it('writes a setting as what it stood for where the tool says so', () => {
    const store = storeOf(BLANK)
    const project = settingsProject<Settings>({
      store,
      blank: BLANK,
      choices: { shape: { round: true, square: true }, view: { flat: true, '3d': true } },
      toFile: (s) => ({ ...s, width: 99 }),
      name: () => 'x'
    })
    expect((project.write() as { settings: Settings }).settings.width).toBe(99)
    expect(store.getState().width).toBe(100)
  })
})

describe('a project of a tool that sets text', () => {
  interface Text {
    words: string
    fontId: string
    fontLabel: string
    otherFontId: string
    otherFontLabel: string
  }
  const NONE: Text = { words: '', fontId: '', fontLabel: '', otherFontId: '', otherFontLabel: '' }

  function lettered(): { store: ReturnType<typeof storeOf<Text>>; project: ToolProject; list(taken: string | null): void } {
    const store = storeOf(NONE)
    let taken: string | null = null
    const listeners = new Set<() => void>()
    const project = settingsProject<Text>({
      store,
      blank: NONE,
      choices: {},
      fonts: {
        pairs: [['fontId', 'fontLabel']],
        taken: () => taken,
        watch(onChange) {
          listeners.add(onChange)
          return () => listeners.delete(onChange)
        }
      },
      name: () => 'text'
    })
    return {
      store,
      project,
      list(now) {
        taken = now
        listeners.forEach((l) => l())
      }
    }
  }
  const same = (project: ToolProject, was: string): boolean => project.same!(project.key(), was)

  it('does not count the font the tool takes by itself as a change', () => {
    const { store, project, list } = lettered()
    const blank = project.blankKey()
    list('arial')
    store.setState({ fontId: 'arial', fontLabel: 'Arial Regular' })
    expect(project.key()).not.toBe(blank)
    expect(same(project, blank)).toBe(true)
    // and the file still says which font the work was made with
    expect((project.write() as { settings: Text }).settings.fontId).toBe('arial')

    store.setState({ fontId: 'times', fontLabel: 'Times Roman' })
    expect(same(project, blank)).toBe(false)
    store.setState({ fontId: 'arial', fontLabel: 'Arial Regular', words: 'Hello' })
    expect(same(project, blank)).toBe(false)
  })

  it('knows the font for what it is whenever the fonts were listed', () => {
    const { store, project, list } = lettered()
    // settings the app kept from the last run already name the font, and the fonts are not listed yet
    store.setState({ fontId: 'arial', fontLabel: 'Arial Regular' })
    expect(same(project, project.blankKey())).toBe(false)
    const seen = vi.fn()
    project.watch(seen)
    list('arial')
    expect(seen).toHaveBeenCalledTimes(1)
    expect(same(project, project.blankKey())).toBe(true)

    // a project saved with that font, read before the list was there, is the same after it came
    list(null)
    const saved = project.key()
    list('arial')
    expect(same(project, saved)).toBe(true)
  })

  it('counts a font the user has to choose as a choice', () => {
    const { store, project, list } = lettered()
    list('arial')
    store.setState({ otherFontId: 'arial', otherFontLabel: 'Arial Regular' })
    expect(same(project, project.blankKey())).toBe(false)
  })

  it('has nothing of the kind for a tool without text', () => {
    expect(made().project.same).toBeUndefined()
  })
})

/** A tool that has one file open and reads it as text. */
function holder(): { opened: { source: Source; text: string; zoom: number } | null; listeners: Set<() => void> } {
  return { opened: null, listeners: new Set() }
}

function pieceFor(h: ReturnType<typeof holder>, withSample = true): ReturnType<typeof filePiece> {
  const set = (opened: typeof h.opened): void => {
    h.opened = opened
    h.listeners.forEach((l) => l())
  }
  const watch = (onChange: () => void): (() => boolean) => {
    h.listeners.add(onChange)
    return () => h.listeners.delete(onChange)
  }
  return filePiece({
    id: 'artwork',
    what: 'The artwork',
    session: { getState: () => ({ opened: h.opened }), setState: (state) => set((state as { opened: typeof h.opened }).opened), subscribe: watch },
    watch,
    get: () => (h.opened ? { source: h.opened.source, with: { zoom: h.opened.zoom } } : null),
    open(file, saved) {
      const text = new TextDecoder().decode(file.bytes)
      if (!text.startsWith('<svg')) throw new Error('Nothing is drawn in that file.')
      return () => set({ source: file, text, zoom: typeof saved.zoom === 'number' ? saved.zoom : 1 })
    },
    openSample: withSample ? (saved) => () => set({ source: 'sample', text: 'sample', zoom: typeof saved.zoom === 'number' ? saved.zoom : 1 }) : undefined,
    clear: () => set(null)
  })
}

describe('a file opened in a tool, as a piece of its project', () => {
  const file: SourceFile = fileOf('logo.svg', '<svg>ä</svg>')

  it('carries the file as it was opened, with what was set for it', async () => {
    const h = holder()
    const piece = pieceFor(h)
    expect(piece.write()).toBeUndefined()
    expect(piece.key()).toBeNull()

    h.opened = { source: file, text: '<svg>ä</svg>', zoom: 2.5 }
    const saved = throughFile(piece.write())
    expect(saved).toEqual({ ...fileToJson(file), with: { zoom: 2.5 } })

    h.opened = null
    const read = await piece.read(saved)
    expect(read.problems).toEqual([])
    expect(h.opened).toBeNull() // nothing on screen changes before it is shown
    read.show()
    expect(h.opened).toMatchObject({ text: '<svg>ä</svg>', zoom: 2.5 })
    expect(h.opened!.source).toMatchObject({ name: 'logo.svg', bytes: file.bytes })
  })

  it('remembers the sample as the sample', async () => {
    const h = holder()
    const piece = pieceFor(h)
    h.opened = { source: 'sample', text: 'sample', zoom: 3 }
    expect(piece.write()).toEqual({ sample: true, with: { zoom: 3 } })
    h.opened = null
    ;(await piece.read({ sample: true, with: { zoom: 3 } })).show()
    expect(h.opened).toEqual({ source: 'sample', text: 'sample', zoom: 3 })

    const none = holder()
    const read = await pieceFor(none, false).read({ sample: true })
    expect(read.problems).toHaveLength(1)
  })

  it('takes the file away where the project has none', async () => {
    const h = holder()
    const piece = pieceFor(h)
    h.opened = { source: file, text: 'x', zoom: 1 }
    const read = await piece.read(undefined)
    expect(read.problems).toEqual([])
    read.show()
    expect(h.opened).toBeNull()
  })

  it('says which file could not be opened, and opens the rest of the project', async () => {
    const h = holder()
    const piece = pieceFor(h)
    h.opened = { source: file, text: 'x', zoom: 1 }
    const bad = await piece.read({ ...fileToJson(fileOf('photo.svg', 'not a drawing')), with: {} })
    expect(bad.problems).toEqual(['photo.svg could not be opened: Nothing is drawn in that file.'])
    bad.show()
    expect(h.opened).toBeNull()

    for (const damaged of [5, 'text', { name: 'a.svg' }, { name: 'a.svg', data: '***' }, { name: 'a.svg', data: '' }]) {
      const read = await piece.read(damaged)
      expect(read.problems).toEqual(['The artwork could not be read from the project.'])
    }
  })

  it('tells one file from another by which it is, not by what is in it', () => {
    const h = holder()
    const piece = pieceFor(h)
    h.opened = { source: file, text: 'x', zoom: 1 }
    const first = JSON.stringify(piece.key())
    h.opened = { source: file, text: 'x', zoom: 2 }
    expect(JSON.stringify(piece.key())).not.toBe(first)
    h.opened = { source: file, text: 'x', zoom: 1 }
    expect(JSON.stringify(piece.key())).toBe(first)
    h.opened = { source: fileOf('logo.svg', '<svg>ä</svg>'), text: 'x', zoom: 1 }
    expect(JSON.stringify(piece.key())).not.toBe(first)
    expect(fileKey(null)).toBeNull()
    expect(fileKey('sample')).toBe('sample')
  })

  it('reads a file a project holds, or nothing', () => {
    expect(fileFromJson(fileToJson(file))).toEqual(file)
    expect(fileFromJson({ data: fileToJson(file).data })?.name).toBe('file')
    expect(fileFromJson(null)).toBeNull()
  })

  it('opens the settings and the other files when one file fails', async () => {
    const h = holder()
    const { store, project } = made([pieceFor(h)])
    const problems = await project.read({ settings: { width: 12 }, artwork: { ...fileToJson(fileOf('a.svg', 'nothing')), with: {} } })
    expect(problems).toHaveLength(1)
    expect(store.getState().width).toBe(12)
    expect(h.opened).toBeNull()
  })

  it('counts an opened file as a change to the project', async () => {
    const h = holder()
    const { project } = made([pieceFor(h)])
    const seen = vi.fn()
    project.watch(seen)
    expect(project.key()).toBe(project.blankKey())
    ;(await pieceFor(h).read({ ...fileToJson(file), with: { zoom: 2 } })).show()
    expect(seen).toHaveBeenCalled()
    expect(project.key()).not.toBe(project.blankKey())
    project.clear()
    expect(project.key()).toBe(project.blankKey())
  })
})

describe('the project of every tool', () => {
  type Registry = typeof import('../src/renderer/src/app/toolRegistry')
  let TOOLS: Registry['TOOLS']

  beforeAll(async () => {
    // loaded here and not at the top: a tool's project is loaded when it is first wanted, as in the app
    TOOLS = (await import('../src/renderer/src/app/toolRegistry')).TOOLS
  })

  it('is there for all of them', async () => {
    expect(TOOLS.length).toBe(30)
    for (const tool of TOOLS) {
      expect(tool.project.ready(), tool.id).toBeNull()
      const project = await tool.project.load()
      expect(tool.project.ready(), tool.id).toBe(project)
      expect(typeof project.suggestName(), tool.id).toBe('string')
    }
  }, 60_000)

  it('starts as a project nobody has touched, and is one again after File > New', async () => {
    for (const tool of TOOLS) {
      const project = await tool.project.load()
      expect(project.key(), tool.id).toBe(project.blankKey())
      project.clear()
      expect(project.key(), tool.id).toBe(project.blankKey())
    }
  }, 60_000)

  it('comes back from its file the same, with nothing to report', async () => {
    for (const tool of TOOLS) {
      const project = await tool.project.load()
      const before = project.key()
      const text = writeProjectFile({ tool: tool.id, data: project.write() }, '0.0.0')
      const file = readProjectFile(text)
      expect(file.tool, tool.id).toBe(tool.id)
      expect(await project.read(file.data), tool.id).toEqual([])
      expect(project.key(), tool.id).toBe(before)
      expect(text.includes(PROJECT_FORMAT), tool.id).toBe(true)
    }
  }, 60_000)

  it('refuses the file of another kind of work without changing its own', async () => {
    for (const tool of TOOLS) {
      const project = await tool.project.load()
      const before = project.key()
      await expect(project.read('not a project'), tool.id).rejects.toThrow()
      expect(project.key(), tool.id).toBe(before)
    }
  }, 60_000)

  it('is taken as it stands and put back as it was, for undo and redo', async () => {
    /** Every number in some settings, by where it is. */
    const numbersIn = (at: unknown, path: string[] = [], out: string[][] = []): string[][] => {
      if (typeof at === 'number') out.push(path)
      else if (at && typeof at === 'object') for (const [key, value] of Object.entries(at)) numbersIn(value, [...path, key], out)
      return out
    }
    for (const tool of TOOLS) {
      const project = await tool.project.load()
      project.clear()
      const blank = project.snapshot()
      // a project that is not blank: the first number in its settings that may be another is one more
      const written = JSON.stringify(project.write())
      let changed = false
      for (const path of numbersIn((JSON.parse(written) as { settings: unknown }).settings).slice(0, 40)) {
        const data = JSON.parse(written) as { settings: Record<string, unknown> }
        let at: Record<string, unknown> = data.settings
        for (const key of path.slice(0, -1)) at = at[key] as Record<string, unknown>
        at[path[path.length - 1]] = (at[path[path.length - 1]] as number) + 1
        await project.read(data)
        changed = project.key() !== project.blankKey()
        if (changed) break
      }
      expect(changed, tool.id).toBe(true)
      const key = project.key()
      const worked = project.snapshot()
      await project.restore(blank)
      expect(project.key(), tool.id).toBe(project.blankKey())
      await project.restore(worked)
      expect(project.key(), tool.id).toBe(key)
      // what was taken is not what is on screen: changing the project leaves it as it was
      project.clear()
      await project.restore(worked)
      expect(project.key(), tool.id).toBe(key)
      project.clear()
      expect(project.key(), tool.id).toBe(project.blankKey())
    }
  }, 60_000)

  const SQUARE = '<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="20mm" viewBox="0 0 40 20"><path d="M2 2H18V18H2Z" fill="none" stroke="#ff0000"/><path d="M22 2H38V18H22Z" fill="none" stroke="#ff0000"/></svg>'
  const projectOf = async (id: string): Promise<ToolProject> => TOOLS.find((t) => t.id === id)!.project.load()

  it('cut outline: carries the artwork that was opened and its width', async () => {
    const project = await projectOf('cut-outline')
    const { useCutArtwork, useCutOutline } = await import('../src/renderer/src/tools/cut-outline/store')
    const file = fileOf('two squares.svg', SQUARE)
    expect(await project.read({ settings: { distance: 4.5, hanger: 'tab' }, artwork: { ...fileToJson(file), with: { width: 80 } } })).toEqual([])
    expect(useCutOutline.getState()).toMatchObject({ distance: 4.5, hanger: 'tab' })
    expect(useCutArtwork.getState()).toMatchObject({ name: 'two squares.svg', width: 80 })
    expect(useCutArtwork.getState().doc).not.toBeNull()
    expect(project.suggestName()).toBe('two squares cut line')

    const written = throughFile(project.write()) as { settings: { distance: number }; artwork: unknown }
    expect(written.settings.distance).toBe(4.5)
    expect(written.artwork).toEqual({ ...fileToJson(file), with: { width: 80 } })

    // undo and redo take the artwork as it is in hand: it comes back without being read again
    const withArtwork = project.snapshot()
    const doc = useCutArtwork.getState().doc
    const keyWith = project.key()
    useCutArtwork.getState().setWidth(55)
    expect(project.key()).not.toBe(keyWith)
    await project.restore(withArtwork)
    expect(useCutArtwork.getState()).toMatchObject({ name: 'two squares.svg', width: 80 })
    expect(useCutArtwork.getState().doc).toBe(doc)
    expect(project.key()).toBe(keyWith)

    // File > New takes the artwork away as well
    project.clear()
    expect(useCutArtwork.getState().doc).toBeNull()
    expect(project.key()).toBe(project.blankKey())
    const empty = project.snapshot()
    await project.restore(withArtwork)
    expect(useCutArtwork.getState().doc).toBe(doc)
    expect(useCutOutline.getState()).toMatchObject({ distance: 4.5, hanger: 'tab' })
    expect(project.key()).toBe(keyWith)
    await project.restore(empty)
    expect(useCutArtwork.getState().doc).toBeNull()
    expect(project.key()).toBe(project.blankKey())

    // a file that is no drawing is reported, and the settings still open
    const problems = await project.read({ settings: { distance: 2 }, artwork: { ...fileToJson(fileOf('empty.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>')), with: {} } })
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('empty.svg')
    expect(useCutOutline.getState().distance).toBe(2)
    project.clear()
  })

  it('sheet nesting: carries the files once and the parts that are still on the list', async () => {
    const project = await projectOf('sheet-nesting')
    const { useNestParts } = await import('../src/renderer/src/tools/sheet-nesting/store')
    const { readParts, readSampleParts } = await import('../src/renderer/src/tools/sheet-nesting/parts')
    const file = fileOf('two squares.svg', SQUARE)
    const found = readParts(file, true)
    expect(found).toHaveLength(2)
    // the second square five times, the first taken off the list, and one of the sample's parts
    useNestParts.getState().replace([
      { ...found[1], count: 5 },
      { ...readSampleParts()[0], count: 2 }
    ])
    const written = throughFile(project.write()) as { parts: { files: unknown[]; parts: unknown[] } }
    expect(written.parts.files).toEqual([{ ...fileToJson(file), separate: true }])
    expect(written.parts.parts).toEqual([
      { file: 0, index: 1, count: 5 },
      { file: 'sample', index: 0, count: 2 }
    ])

    project.clear()
    expect(useNestParts.getState().parts).toEqual([])
    expect(await project.read(written)).toEqual([])
    const parts = useNestParts.getState().parts
    expect(parts.map((p) => p.count)).toEqual([5, 2])
    expect(parts[0].outline).toEqual(found[1].outline)
    expect(parts[1].from).toEqual({ file: 'sample', index: 0 })

    // a part that its file no longer has is counted, not opened as another
    const lost = await project.read({ settings: {}, parts: { files: written.parts.files, parts: [{ file: 0, index: 7, count: 1 }] } })
    expect(lost).toEqual(['One part could not be found in its file again.'])
    expect(useNestParts.getState().parts).toEqual([])
    project.clear()
  })

  it('street map: carries the streets as they were fetched, so it opens with no internet', async () => {
    const project = await projectOf('street-map')
    const { useStreetData } = await import('../src/renderer/src/tools/street-map/store')
    const { sampleTown } = await import('../src/renderer/src/core/streetmap/sample')
    const { countOf } = await import('../src/renderer/src/core/streetmap/osm')
    const file = fileOf('streets.json', sampleTown({ lat: -33.73, lon: 150.31 }))
    const box = { south: -33.74, west: 150.3, north: -33.72, east: 150.32 }
    expect(await project.read({ settings: { lat: -33.73, lon: 150.31 }, streets: { ...fileToJson(file), with: { box, from: 'OpenStreetMap round a place' } } })).toEqual([])
    const street = useStreetData.getState().street!
    expect(countOf(street.data)).toBeGreaterThan(5)
    expect(street.box).toEqual(box)
    expect(street.from).toBe('OpenStreetMap round a place')
    expect((throughFile(project.write()) as { streets: unknown }).streets).toEqual({ ...fileToJson(file), with: { box, from: 'OpenStreetMap round a place' } })
    project.clear()
    expect(useStreetData.getState().street).toBeNull()
  })

  it('map tools: a project from the time of the list of towns opens at its town', async () => {
    const star = await projectOf('star-map')
    const { useStarMap } = await import('../src/renderer/src/tools/star-map/store')
    expect(await star.read({ settings: { placeId: 'perth-australia', lat: 0, lon: 0, zone: 'Europe/Prague', title: 'Our night' } })).toEqual([])
    expect(useStarMap.getState()).toMatchObject({ lat: -31.95, lon: 115.86, placeName: 'Perth', zone: 'Australia/Perth', title: 'Our night' })
    expect((throughFile(star.write()) as { settings: object }).settings).not.toHaveProperty('placeId')
    // one with a latitude and longitude typed in opens as it was
    expect(await star.read({ settings: { placeId: 'typed', lat: 10.5, lon: 20.25, placeName: 'Camp', zone: 'Asia/Tokyo' } })).toEqual([])
    expect(useStarMap.getState()).toMatchObject({ lat: 10.5, lon: 20.25, placeName: 'Camp', zone: 'Asia/Tokyo' })
    star.clear()

    const street = await projectOf('street-map')
    const { useStreetMap } = await import('../src/renderer/src/tools/street-map/store')
    expect(await street.read({ settings: { placeId: 'hobart-australia', lat: -42.88, lon: 147.33, placeName: '', radius: 800 } })).toEqual([])
    expect(useStreetMap.getState()).toMatchObject({ lat: -42.88, lon: 147.33, placeName: 'Hobart', radius: 800 })
    expect(street.suggestName()).toBe('street map Hobart')
    street.clear()

    const topo = await projectOf('topo-map')
    const { useTopo } = await import('../src/renderer/src/tools/topo-map/store')
    expect(await topo.read({ settings: { placeId: 'typed', lat: -33.73, lon: 150.31, placeName: 'Katoomba' } })).toEqual([])
    expect(useTopo.getState()).toMatchObject({ lat: -33.73, lon: 150.31, placeName: 'Katoomba' })
    expect(topo.suggestName()).toBe('topo map Katoomba')
    topo.clear()
  })

  it('topo map: carries the heights themselves, gaps and all', async () => {
    const project = await projectOf('topo-map')
    const { useTopoData } = await import('../src/renderer/src/tools/topo-map/store')
    const { heightsFromJson, heightsToJson, sampleData } = await import('../src/renderer/src/tools/topo-map/data')
    const values = new Float32Array([0, 12.5, -3.25, Number.NaN, 1077.1, 213])
    useTopoData.getState().set({ grid: { nx: 3, ny: 2, values, across: 8000, down: 6000 }, key: '-33.73000 150.31000 8000 6000', from: 'round Katoomba' })
    const written = throughFile(project.write()) as { heights: Record<string, unknown> }
    project.clear()
    expect(useTopoData.getState().data).toBeNull()
    expect(await project.read(written)).toEqual([])
    const data = useTopoData.getState().data!
    expect(data.grid).toEqual({ nx: 3, ny: 2, values, across: 8000, down: 6000 })
    expect(data.key).toBe('-33.73000 150.31000 8000 6000')
    expect(data.from).toBe('round Katoomba')

    // heights that do not fill their grid are reported, and the tool is left without heights
    expect(() => heightsFromJson({ ...written.heights, nx: 4 })).toThrow(/heights/)
    expect(await project.read({ settings: {}, heights: { ...written.heights, values: 'AAAA' } })).toEqual(['The heights could not be read from the project.'])
    expect(useTopoData.getState().data).toBeNull()

    // the sample hills are remembered as the sample, not written out
    useTopoData.getState().set(sampleData())
    expect(project.write()).toMatchObject({ heights: { sample: true } })
    expect(heightsToJson(sampleData())).toMatchObject({ nx: 240 })
    project.clear()
  })

  it('tapered tumbler: carries the quick fix of the artwork check beside the file as it was opened', async () => {
    const project = await projectOf('tapered-tumbler')
    const { useArtwork } = await import('../src/renderer/src/tools/tapered-tumbler/artwork')
    const { quickFix, undoQuickFix, useQuickFix } = await import('../src/renderer/src/tools/tapered-tumbler/quickFix')
    const { keep, useChannelForTests } = await import('../src/renderer/src/background/client')
    const { server } = await import('../src/renderer/src/background/serve')
    const { PATTERN } = await import('./patternInput')
    // the background worker, answering in this thread
    useChannelForTests(() => {
      const serve = server()
      const channel: ReturnType<Parameters<typeof useChannelForTests>[0]> = {
        onmessage: null,
        onerror: null,
        terminate() {},
        postMessage(msg) {
          void serve(structuredClone(msg)).then((answer) => answer && channel.onmessage?.({ data: structuredClone(answer) } as MessageEvent))
        }
      }
      return channel
    })
    project.clear()

    // two squares that lie on each other, and a rule too fine for the laser
    const faulty = '<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="40mm" viewBox="0 0 60 40"><rect x="5" y="5" width="20" height="20"/><rect x="15" y="15" width="20" height="20" fill="#cc0000"/><rect x="5" y="36" width="40" height="0.04"/></svg>'
    const bytes = new TextEncoder().encode(faulty)
    await useArtwork.getState().load('faulty.svg', bytes)
    const opened = useArtwork.getState().items[0]
    const unfixed = project.key()
    const job = () => ({
      docs: keep(useArtwork.getState().items.map((item) => item.doc)),
      tumbler: {
        profilePoints: [{ z: 0, d: 80 }, { z: 150, d: 80 }],
        variant: 'logo' as const,
        logo: { width: 60, height: 40, top: 30, mapping: 'level' as const },
        pattern: PATTERN,
        continuous: { top: 10, bottom: 10, mapping: 'conformal' as const, trueAt: 0.5, seamAdjust: 0 },
        machine: { dRefMode: 'centre' as const, dRefCustom: 80, dRefAt: 0, tiltMode: 'auto' as const, tiltCustomDeg: 0 }
      },
      fit: 'contain' as const,
      box: 'artboard' as const,
      minLine: 0.1,
      dpi: 300,
      pixels: [[]]
    })

    await quickFix(job())
    expect(useQuickFix.getState()).toEqual({ busy: false, note: null })
    const fixed = useArtwork.getState().items[0]
    expect(fixed.repair?.done).toEqual({ overlap: 1, thin: 1 })
    expect(fixed.repair?.original).toBe(opened.doc)
    expect(fixed.doc).not.toBe(opened.doc)
    expect(fixed).toMatchObject({ id: opened.id, name: 'faulty.svg', bytes })
    expect(project.key()).not.toBe(unfixed)

    // the project holds the file as it was opened, and the repaired drawing beside it
    const written = throughFile(project.write()) as { artwork: { name: string; data: string; fixed?: { svg: string; done: unknown } }[] }
    expect(written.artwork).toHaveLength(1)
    expect(written.artwork[0].data).toBe(fileToJson(fileOf('faulty.svg', faulty)).data)
    expect(written.artwork[0].fixed?.done).toEqual({ overlap: 1, thin: 1 })
    expect(written.artwork[0].fixed?.svg).toContain('<svg')

    // a second press has nothing left to repair, and says so
    const once = project.key()
    await quickFix(job())
    expect(useQuickFix.getState().note).toContain('Nothing of what was found can be repaired here')
    expect(project.key()).toBe(once)
    // a fix that was worked out for artwork that has gone since is not put in its place
    expect(useArtwork.getState().repair([opened.doc], [{ doc: opened.doc, done: { thin: 1 } }])).toBe(false)

    // undo: the drawing that was opened, and the project it was before
    undoQuickFix()
    expect(useArtwork.getState().items[0].doc).toBe(opened.doc)
    expect(useArtwork.getState().items[0].repair).toBeUndefined()
    expect(useArtwork.getState().items[0].stats).toEqual(opened.stats)
    expect(project.key()).toBe(unfixed)
    expect(useQuickFix.getState().note).toBeNull()
    expect((throughFile(project.write()) as typeof written).artwork[0].fixed).toBeUndefined()

    // opened again, the fix is in place and can still be undone
    project.clear()
    expect(await project.read(written)).toEqual([])
    const back = useArtwork.getState().items[0]
    expect(back.repair?.done).toEqual({ overlap: 1, thin: 1 })
    expect(back.bytes).toEqual(bytes)
    expect(back.stats).toEqual(fixed.stats)
    expect((throughFile(project.write()) as typeof written).artwork[0].fixed).toEqual(written.artwork[0].fixed)
    await quickFix(job())
    expect(useQuickFix.getState().note).toContain('Nothing of what was found can be repaired here')
    undoQuickFix()
    expect(useArtwork.getState().items[0].stats).toEqual(opened.stats)

    // undo and redo: the artwork with and without the fix, and no artwork at all, each put back as it was
    const plain = project.snapshot()
    const plainKey = project.key()
    await quickFix(job())
    const repaired = project.snapshot()
    const repairedKey = project.key()
    const repairedDoc = useArtwork.getState().items[0].doc
    project.clear()
    const none = project.snapshot()
    await project.restore(repaired)
    expect(project.key()).toBe(repairedKey)
    expect(useArtwork.getState().items[0].doc).toBe(repairedDoc)
    expect(useArtwork.getState().items[0].repair?.done).toEqual({ overlap: 1, thin: 1 })
    await project.restore(plain)
    expect(project.key()).toBe(plainKey)
    expect(useArtwork.getState().items[0].repair).toBeUndefined()
    await project.restore(none)
    expect(useArtwork.getState().items).toEqual([])
    expect(project.key()).toBe(project.blankKey())

    // the font the names in bulk take by themselves is no change to the project, so that undo never has to get past it
    const { useFonts } = await import('../src/renderer/src/app/fonts')
    const { useSettings } = await import('../src/renderer/src/tools/tapered-tumbler/store')
    const untouched = project.key()
    useFonts.setState({ loaded: true, fonts: [{ id: 'installed:Arial', family: 'Arial', style: 'Regular', source: 'installed' }] as never })
    useSettings.getState().patchNames({ fontId: 'installed:Arial', fontLabel: 'Arial Regular' })
    expect(project.key()).not.toBe(untouched)
    expect(project.same!(project.key(), untouched)).toBe(true)
    useSettings.getState().patchNames({ fontId: 'installed:Other', fontLabel: 'Other Regular' })
    expect(project.same!(project.key(), untouched)).toBe(false)
    useFonts.setState({ loaded: false, fonts: [] })
    project.clear()

    // a fix that cannot be read is reported, and the file opens as it was drawn
    const broken = { ...written, artwork: [{ ...written.artwork[0], fixed: { svg: '<svg xmlns="http://www.w3.org/2000/svg"/>', done: { thin: 1 } } }] }
    const problems = await project.read(broken)
    expect(problems).toEqual(['The quick fix of faulty.svg could not be read from the project: it is opened as it was before the fix.'])
    expect(useArtwork.getState().items[0].repair).toBeUndefined()
    expect(useArtwork.getState().items[0].stats).toEqual(opened.stats)
    project.clear()
    expect(project.key()).toBe(project.blankKey())
  })

  it('stencil: keeps the bridges placed by hand with the artwork they were placed on', async () => {
    const project = await projectOf('stencil-maker')
    const { useStencilWork, artworkKey } = await import('../src/renderer/src/tools/stencil-maker/store')
    const file = fileOf('letters.svg', SQUARE)
    const bridges = [{ a: { x: 1, y: 2 }, b: { x: 3, y: 4 } }]
    const saved = { settings: { source: 'artwork' }, artwork: { ...fileToJson(file), with: { width: 120 } }, bridges: { key: 'old', scale: 2, bridges, forArtwork: true } }
    expect(await project.read(saved)).toEqual([])
    const work = useStencilWork.getState()
    expect(work.width).toBe(120)
    expect(work.byHand).toEqual({ key: artworkKey(work.opened), scale: 2, bridges })
    expect(throughFile(project.write())).toMatchObject({ bridges: { scale: 2, bridges, forArtwork: true } })
    // undo: the bridges come back with the artwork they were placed on, and are still its own
    const withBridges = project.snapshot()
    const keyWith = project.key()
    useStencilWork.getState().setByHand(null)
    expect(project.key()).not.toBe(keyWith)
    await project.restore(withBridges)
    expect(project.key()).toBe(keyWith)
    project.clear()
    expect(useStencilWork.getState().byHand).toBeNull()
    expect(project.key()).toBe(project.blankKey())
    await project.restore(withBridges)
    const again = useStencilWork.getState()
    expect(again.byHand).toEqual({ key: artworkKey(again.opened), scale: 2, bridges })
    expect(throughFile(project.write())).toMatchObject({ bridges: { scale: 2, bridges, forArtwork: true } })
    project.clear()
    expect(project.key()).toBe(project.blankKey())
  })
})
