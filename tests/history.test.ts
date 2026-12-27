import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_STEPS, SAME_EDIT_MS, SAME_MOMENT_MS, forgetHistory, noteChange, redo, resetHistory, trackHistory, undo, useClockForTests, useHistory } from '../src/renderer/src/app/history'
import type { ToolProject } from '../src/renderer/src/app/tool'
import { type ProjectPiece, kept, settingsProject } from '../src/renderer/src/app/toolProject'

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

interface Job {
  width: number
  height: number
  text: string
  on: boolean
  rows: { at: number }[]
  /** how the work is shown: no part of a project */
  tab: 'flat' | 'round'
}
const BLANK: Job = { width: 100, height: 50, text: '', on: false, rows: [{ at: 0 }], tab: 'flat' }

/** A tool with settings and one opened file, its project, and the time, which only moves when it is told to. */
function tool(): { settings: ReturnType<typeof storeOf<Job>>; opened: ReturnType<typeof storeOf<{ file: object | null; reads: number }>>; project: ToolProject; wait(ms: number): void; steps(): string } {
  const settings = storeOf(BLANK)
  const opened = storeOf<{ file: object | null; reads: number }>({ file: null, reads: 0 })
  const piece: ProjectPiece = {
    id: 'file',
    write: () => undefined,
    read: async () => ({ show: () => undefined, problems: [] }),
    clear: () => opened.setState({ file: null }),
    key: () => (opened.getState().file ? 'a file' : null),
    watch: (onChange) => opened.subscribe(onChange),
    ...kept(opened)
  }
  const project = settingsProject<Job>({ store: settings, blank: BLANK, view: ['tab'], choices: { tab: { flat: true, round: true } }, pieces: [piece], name: () => 'job' })
  let now = 1000
  useClockForTests(() => now)
  trackHistory('tool', project)
  project.watch(() => noteChange('tool'))
  return {
    settings,
    opened,
    project,
    wait: (ms) => void (now += ms),
    steps: () => {
      const s = useHistory.getState().steps.tool
      return `${s.back} back, ${s.forward} forward`
    }
  }
}

beforeEach(() => forgetHistory())

describe('undo and redo', () => {
  it('goes back through the changes one at a time, and forward again', async () => {
    const t = tool()
    expect(t.steps()).toBe('0 back, 0 forward')
    expect(await undo('tool')).toBe(false)
    t.settings.setState({ width: 120 })
    t.wait(2000)
    t.settings.setState({ on: true })
    t.wait(2000)
    t.settings.setState({ text: 'Anna' })
    expect(t.steps()).toBe('3 back, 0 forward')

    expect(await undo('tool')).toBe(true)
    expect(t.settings.getState()).toMatchObject({ width: 120, on: true, text: '' })
    expect(await undo('tool')).toBe(true)
    expect(t.settings.getState()).toMatchObject({ width: 120, on: false, text: '' })
    expect(t.steps()).toBe('1 back, 2 forward')
    expect(await redo('tool')).toBe(true)
    expect(t.settings.getState()).toMatchObject({ width: 120, on: true, text: '' })
    expect(await undo('tool')).toBe(true)
    expect(await undo('tool')).toBe(true)
    expect(t.project.key()).toBe(t.project.blankKey())
    expect(await undo('tool')).toBe(false)
    expect(t.steps()).toBe('0 back, 3 forward')
    expect(await redo('tool')).toBe(true)
    expect(await redo('tool')).toBe(true)
    expect(await redo('tool')).toBe(true)
    expect(await redo('tool')).toBe(false)
    expect(t.settings.getState()).toMatchObject({ width: 120, on: true, text: 'Anna' })
  })

  it('has no way forward once something new was changed', async () => {
    const t = tool()
    t.settings.setState({ width: 120 })
    t.wait(2000)
    t.settings.setState({ width: 140 })
    await undo('tool')
    expect(t.steps()).toBe('1 back, 1 forward')
    t.settings.setState({ height: 80 })
    expect(t.steps()).toBe('2 back, 0 forward')
    expect(await redo('tool')).toBe(false)
    await undo('tool')
    expect(t.settings.getState()).toMatchObject({ width: 120, height: 50 })
  })

  it('takes a text that is typed, or a value that is dragged, as one step', async () => {
    const t = tool()
    for (const text of ['A', 'An', 'Ann', 'Anna']) {
      t.settings.setState({ text })
      t.wait(180)
    }
    expect(t.steps()).toBe('1 back, 0 forward')
    // a pause, and what is typed then is the next step
    t.wait(SAME_EDIT_MS + 1)
    t.settings.setState({ text: 'Anna B' })
    t.wait(100)
    t.settings.setState({ text: 'Anna Be' })
    expect(t.steps()).toBe('2 back, 0 forward')
    await undo('tool')
    expect(t.settings.getState().text).toBe('Anna')
    await undo('tool')
    expect(t.settings.getState().text).toBe('')
    // two values that change together, as the corner of a frame that is dragged
    for (let i = 1; i <= 5; i++) {
      t.settings.setState({ width: 100 + i })
      t.settings.setState({ height: 50 + i })
      t.wait(200)
    }
    expect(t.steps()).toBe('1 back, 0 forward')
    await undo('tool')
    expect(t.settings.getState()).toMatchObject({ width: 100, height: 50 })
  })

  it('keeps apart two settings that are changed one soon after the other', async () => {
    const t = tool()
    t.settings.setState({ on: true })
    t.wait(300)
    t.settings.setState({ width: 130 })
    t.wait(300)
    t.settings.setState({ rows: [{ at: 0 }, { at: 5 }] })
    expect(t.steps()).toBe('3 back, 0 forward')
    await undo('tool')
    expect(t.settings.getState()).toMatchObject({ on: true, width: 130, rows: [{ at: 0 }] })
    await undo('tool')
    expect(t.settings.getState()).toMatchObject({ on: true, width: 100 })
  })

  it('takes what one command sets in several places as one step', async () => {
    const t = tool()
    const file = { name: 'logo.svg' }
    // a file is opened, and a setting is fitted to it at once
    t.opened.setState({ file })
    t.wait(SAME_MOMENT_MS / 2)
    t.settings.setState({ height: 75 })
    expect(t.steps()).toBe('1 back, 0 forward')
    await undo('tool')
    expect(t.opened.getState().file).toBeNull()
    expect(t.settings.getState().height).toBe(50)
    await redo('tool')
    // the file comes back as it was in hand: it is not read again
    expect(t.opened.getState().file).toBe(file)
    expect(t.settings.getState().height).toBe(75)
  })

  it('makes no step of what is changed and changed back in one go, or of what is no part of the project', async () => {
    const t = tool()
    t.settings.setState({ on: true })
    t.wait(10)
    t.settings.setState({ on: false })
    expect(t.steps()).toBe('0 back, 0 forward')
    t.settings.setState({ tab: 'round' })
    t.opened.setState({ reads: 3 })
    expect(t.steps()).toBe('0 back, 0 forward')
    // changed back after a while, it is a change like any other
    t.wait(2000)
    t.settings.setState({ on: true })
    t.wait(2000)
    t.settings.setState({ on: false })
    expect(t.steps()).toBe('2 back, 0 forward')
    // and the view is left as it is when a step is taken back
    await undo('tool')
    expect(t.settings.getState()).toMatchObject({ on: true, tab: 'round' })
  })

  it('is not led astray by what is done to the settings after they were taken', async () => {
    const t = tool()
    t.settings.setState({ rows: [{ at: 1 }, { at: 2 }] })
    t.wait(2000)
    // a tool that changes a list in place, which it should not
    const rows = t.settings.getState().rows
    rows[0].at = 99
    t.settings.setState({ rows: [...rows, { at: 3 }] })
    await undo('tool')
    expect(t.settings.getState().rows).toEqual([{ at: 1 }, { at: 2 }])
    await undo('tool')
    expect(t.settings.getState().rows).toEqual([{ at: 0 }])
  })

  it('starts again when the project is replaced by another', async () => {
    const t = tool()
    t.settings.setState({ width: 120 })
    t.wait(2000)
    t.settings.setState({ width: 140 })
    await undo('tool')
    // File > New
    t.project.clear()
    resetHistory('tool')
    expect(t.steps()).toBe('0 back, 0 forward')
    expect(await undo('tool')).toBe(false)
    expect(await redo('tool')).toBe(false)
    t.settings.setState({ width: 90 })
    await undo('tool')
    expect(t.project.key()).toBe(t.project.blankKey())
  })

  it('keeps a hundred steps, and lets the oldest go', async () => {
    const t = tool()
    for (let i = 1; i <= MAX_STEPS + 20; i++) {
      t.settings.setState({ width: 100 + i })
      t.wait(2000)
    }
    expect(t.steps()).toBe(`${MAX_STEPS} back, 0 forward`)
    let n = 0
    while (await undo('tool')) n++
    expect(n).toBe(MAX_STEPS)
    expect(t.settings.getState().width).toBe(120)
  })

  it('waits for a project that takes a moment to put back, and takes nothing it changes meanwhile for a new change', async () => {
    const settings = storeOf({ n: 0 })
    let slow: (() => void) | null = null
    const project: ToolProject = {
      write: () => ({}),
      read: async () => [],
      clear: () => settings.setState({ n: 0 }),
      key: () => `not JSON ${settings.getState().n}`,
      blankKey: () => 'not JSON 0',
      watch: (onChange) => settings.subscribe(onChange),
      snapshot: () => settings.getState().n,
      restore: (n) =>
        new Promise<void>((done) => {
          // in two steps, as a file that has to be read again first
          settings.setState({ n: -1 })
          slow = () => {
            settings.setState({ n: n as number })
            done()
          }
        }),
      suggestName: () => 'slow'
    }
    let now = 0
    useClockForTests(() => now)
    trackHistory('slow', project)
    project.watch(() => noteChange('slow'))
    settings.setState({ n: 1 })
    now += 5000
    settings.setState({ n: 2 })
    const going = undo('slow')
    // a second press while the first is at work does nothing
    expect(await undo('slow')).toBe(false)
    slow!()
    expect(await going).toBe(true)
    expect(settings.getState().n).toBe(1)
    expect(useHistory.getState().steps.slow).toEqual({ back: 1, forward: 1 })
    // keys that are no JSON: every change is a step of its own, unless it is in the same moment
    now += 100
    settings.setState({ n: 5 })
    now += 100
    settings.setState({ n: 6 })
    expect(useHistory.getState().steps.slow).toEqual({ back: 3, forward: 0 })
  })
})
