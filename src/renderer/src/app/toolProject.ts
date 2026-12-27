/**
 * Projects for the tools whose work is a set of settings and, for some, files opened in the tool.
 *
 * Such a project holds the tool's settings and, as pieces of their own, the files that were
 * opened, each as it was opened, with what was set for it. Settings that only say how the work
 * is shown (which view is up) stay with the app. A tool describes its project with
 * `settingsProject`; the tumbler tool, which came first, has code of its own.
 */

import { base64ToBytes, bytesToBase64 } from '../core/base64'
import type { ToolProject } from './tool'

/** A file as it was opened. A project carries it, so the work can be opened again without the file. */
export interface SourceFile {
  name: string
  bytes: Uint8Array
}

/** What a tool has in hand where it wants a file: one that was opened, or the sample it comes with. */
export type Source = SourceFile | 'sample'

export function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

export function isNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** A number from a file, or the fallback when it is none. */
export function numberOr<T>(v: unknown, fallback: T): number | T {
  return isNumber(v) ? v : fallback
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** A file's name without its ending: "logo.svg" is "logo". */
export function withoutEnding(name: string): string {
  return name.replace(/\.[^.\s]{1,5}$/, '')
}

/** A name for a file that is safe on every system, from any text. */
export function fileBase(text: string, fallback: string): string {
  const base = text
    .replace(/[^\p{L}\p{N}\-. ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+/, '')
    .slice(0, 60)
    .replace(/[. ]+$/, '')
  return base || fallback
}

// ---------------------------------------------------------------- settings

/** For settings inside a setting that are one of a few words: the words each may be, by its name. */
export type Words = Record<string, readonly string[]>

/**
 * `saved` in the shape of `blank`: every part that is missing or of the wrong kind is taken from
 * `blank`. A project file may be older than the app, or edited by hand, and must never leave a
 * tool with a setting it cannot work with. A text named in `words` must be one of its words.
 */
export function conform<T>(blank: T, saved: unknown, words: Words = {}, name = ''): T {
  if (Array.isArray(blank)) {
    // a list is told by its first entry what its entries are; one that starts empty needs a reader of its own
    if (!Array.isArray(saved) || blank.length === 0) return structuredClone(blank)
    const like: unknown = blank[0]
    const kept = saved.filter((v) => (isRecord(like) ? isRecord(v) : typeof like === 'number' ? isNumber(v) : typeof v === typeof like))
    if (kept.length === 0 && saved.length > 0) return structuredClone(blank)
    return kept.map((v) => conform(like, v, words, name)) as T
  }
  if (isRecord(blank)) {
    const from = isRecord(saved) ? saved : {}
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(blank)) out[key] = conform(blank[key], from[key], words, key)
    return out as T
  }
  if (typeof blank === 'number') return (isNumber(saved) ? saved : blank) as T
  if (typeof blank === 'boolean') return (typeof saved === 'boolean' ? saved : blank) as T
  if (typeof blank === 'string') {
    if (typeof saved !== 'string') return blank
    const allowed = words[name]
    return (allowed && !allowed.includes(saved) ? blank : saved) as T
  }
  return blank
}

/** A reader for a setting that holds settings of a few words inside it (see SettingsProject.special). */
export function withWords<T>(words: Words): (saved: unknown, blank: T) => T {
  return (saved, blank) => conform(blank, saved, words)
}

/** A list of numbers from a file; what is not a number is left out. */
export function numbers(saved: unknown): number[] {
  return Array.isArray(saved) ? saved.filter(isNumber) : []
}

/** The settings of a tool that are one of a few words: their keys. */
type WordKeys<S> = { [K in keyof S]-?: S[K] extends string ? (string extends S[K] ? never : K) : never }[keyof S]

/**
 * For every setting that is one of a few words, the words it may be. Written as an object, so
 * that the compiler refuses a list with a word missing or one too many.
 */
export type Choices<S> = { [K in WordKeys<S>]: Record<S[K] & string, true> }

/** The part of a zustand store this file uses. */
interface SettingsStore<S> {
  getState(): S
  setState(patch: Partial<S>): void
  subscribe(listener: () => void): () => void
}

/**
 * A piece of a project besides the settings: a file that was opened in the tool with what was
 * set for it, or anything else of the job that the settings do not hold.
 */
export interface ProjectPiece {
  /** the name of the piece in the project file; not "settings" */
  id: string
  /** What the file holds for it; must survive JSON. Undefined when there is nothing to keep. */
  write(): unknown
  /**
   * Read what a file holds for it, without changing anything on screen yet. Resolves to the
   * function that puts it on screen, and to what could not be read, as sentences for the user.
   */
  read(saved: unknown): Promise<{ show(): void; problems: string[] }>
  clear(): void
  /**
   * Something that changes whenever the piece does, and is null while it holds nothing. Files
   * count by which they are (see fileKey), not by their bytes.
   */
  key(): unknown
  watch(onChange: () => void): () => void
  /** For undo and redo: what the piece holds now, as it is in hand, with nothing copied or written out. */
  snapshot(): unknown
  /** Put back what `snapshot` gave earlier. */
  restore(snapshot: unknown): void
}

/** A store that holds what was opened in a tool while the app runs: the part of it used here. */
export interface SessionStore {
  getState(): object
  setState(state: object): void
  subscribe(listener: () => void): () => void
}

/**
 * Undo and redo for a piece that lives in a store of its own: everything the store holds that is
 * no function, taken as it is and put back as it was. A file that was opened comes back with what
 * was read from it, without being read again.
 */
export function kept(store: SessionStore): Pick<ProjectPiece, 'snapshot' | 'restore'> {
  return {
    snapshot() {
      const held: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(store.getState())) if (typeof value !== 'function') held[key] = value
      return held
    },
    restore(snapshot) {
      store.setState(snapshot as object)
    }
  }
}

/**
 * The settings of a tool that hold a font. Where none is chosen, a tool takes one by itself as
 * soon as it shows its list of fonts (see ui/FontPicker). That is no change to a project: a
 * project with no font chosen and the same project with that font are the same.
 */
export interface FontSettings<S> {
  /** each setting that holds the id of a font, with the setting that holds the font's name */
  pairs: readonly (readonly [keyof S & string, keyof S & string])[]
  /** The id of the font a tool takes by itself; null while the fonts have not been listed yet. */
  taken(): string | null
  watch(onChange: () => void): () => void
}

export interface SettingsProject<S extends object> {
  /** the tool's settings, which the app also keeps from one run to the next */
  store: SettingsStore<S>
  /** the settings of a project nobody has touched */
  blank: S
  /** settings that only say how the work is shown: a project does not hold them and leaves them alone */
  view?: readonly (keyof S)[]
  /** the words every setting of a few words may be */
  choices: Choices<S>
  /** settings that are read from a file in a way of their own, for what `conform` cannot know */
  special?: { [K in keyof S]?: (saved: unknown, blank: S[K]) => S[K] }
  /**
   * Change the settings on their way into a file, for a setting that points at something outside
   * the project and is better kept as what it stood for when the project was saved.
   */
  toFile?(settings: Partial<S>): Partial<S>
  /**
   * Change the settings of a file before they are read, for a file written by a version of the
   * app that kept something in another way. A file of today must come back as it is.
   */
  fromFile?(saved: Record<string, unknown>): Record<string, unknown>
  /** the settings that hold a font, for a tool that sets text (see app/projectFont) */
  fonts?: FontSettings<S>
  /** the files opened in the tool, and whatever else belongs to the job */
  pieces?: ProjectPiece[]
  /** A file name to offer for a project that has none yet, without the ending. */
  name(settings: S): string
}

/** A project of settings as undo keeps it. */
interface Snapshot<S> {
  settings: Partial<S>
  pieces: unknown[]
}

/** The project of a tool whose work is its settings and the files opened in it. */
export function settingsProject<S extends object>(options: SettingsProject<S>): ToolProject {
  const { store, blank, pieces = [] } = options
  const left = new Set<PropertyKey>(options.view ?? [])
  const keys = (Object.keys(blank) as (keyof S & string)[]).filter((k) => !left.has(k))
  const choices = options.choices as Record<string, Record<string, true> | undefined>
  const special = (options.special ?? {}) as Record<string, ((saved: unknown, blank: unknown) => unknown) | undefined>

  /** The settings a project holds, out of all of them. */
  const held = (all: S): Partial<S> => {
    const out: Partial<S> = {}
    for (const key of keys) out[key] = all[key]
    return out
  }

  const readSettings = (saved: Record<string, unknown>): Partial<S> => {
    const out: Record<string, unknown> = {}
    for (const key of keys) {
      const start = blank[key]
      const reader = special[key]
      const words = choices[key]
      if (reader) out[key] = reader(saved[key], structuredClone(start))
      else if (words) out[key] = typeof saved[key] === 'string' && Object.hasOwn(words, saved[key]) ? saved[key] : start
      else out[key] = conform(start, saved[key])
    }
    return out as Partial<S>
  }

  const keyOf = (settings: Partial<S>, parts: unknown[]): string => JSON.stringify([settings, parts])

  /** A key with the font the tool takes by itself counted as no font chosen. */
  const fonts = options.fonts
  const settled = (key: string): string => {
    const taken = fonts?.taken() ?? null
    if (!fonts || taken === null) return key
    const [settings, parts] = JSON.parse(key) as [Record<string, unknown>, unknown[]]
    for (const [id, label] of fonts.pairs) {
      if (settings[id] !== taken) continue
      settings[id] = ''
      settings[label] = ''
    }
    return JSON.stringify([settings, parts])
  }

  return {
    ...(fonts ? { same: (a: string, b: string): boolean => a === b || settled(a) === settled(b) } : {}),

    write() {
      const settings = structuredClone(held(store.getState()))
      const data: Record<string, unknown> = { settings: options.toFile ? options.toFile(settings) : settings }
      for (const piece of pieces) {
        const part = piece.write()
        if (part !== undefined) data[piece.id] = part
      }
      return data
    },

    async read(data) {
      // everything is read before anything on screen changes
      if (!isRecord(data) || !isRecord(data.settings)) throw new Error('This project file is damaged: its settings are missing.')
      const settings = readSettings(options.fromFile ? options.fromFile(data.settings) : data.settings)
      const shows: (() => void)[] = []
      const problems: string[] = []
      for (const piece of pieces) {
        try {
          const read = await piece.read(data[piece.id])
          shows.push(read.show)
          problems.push(...read.problems)
        } catch (e) {
          shows.push(() => piece.clear())
          problems.push(message(e))
        }
      }
      store.setState(settings)
      for (const show of shows) show()
      return problems
    },

    clear() {
      store.setState(structuredClone(held(blank)))
      for (const piece of pieces) piece.clear()
    },

    key() {
      return keyOf(
        held(store.getState()),
        pieces.map((p) => p.key())
      )
    },

    blankKey() {
      return keyOf(
        held(blank),
        pieces.map(() => null)
      )
    },

    watch(onChange) {
      // the list of fonts too: once it is there, a font the tool took by itself is known for what it is
      const stops = [store.subscribe(onChange), ...pieces.map((p) => p.watch(onChange)), ...(fonts ? [fonts.watch(onChange)] : [])]
      return () => stops.forEach((stop) => stop())
    },

    snapshot(): Snapshot<S> {
      // the settings are small and are copied, so that nothing done to them later reaches what was taken
      return { settings: structuredClone(held(store.getState())), pieces: pieces.map((p) => p.snapshot()) }
    },

    restore(snapshot) {
      const taken = snapshot as Snapshot<S>
      store.setState(structuredClone(taken.settings))
      pieces.forEach((piece, i) => piece.restore(taken.pieces[i]))
    },

    suggestName() {
      return fileBase(options.name(store.getState()), 'project')
    }
  }
}

// ---------------------------------------------------------------- files

/** A file as a project file holds it. */
export function fileToJson(file: SourceFile): { name: string; data: string } {
  return { name: file.name, data: bytesToBase64(file.bytes) }
}

/** The file a project file holds, or null when what is there is not one. */
export function fileFromJson(saved: unknown): SourceFile | null {
  if (!isRecord(saved) || typeof saved.data !== 'string') return null
  try {
    const bytes = base64ToBytes(saved.data)
    if (bytes.length === 0) return null
    return { name: typeof saved.name === 'string' && saved.name ? saved.name : 'file', bytes }
  } catch {
    return null
  }
}

const fileIds = new WeakMap<object, number>()
let nextFileId = 1

/**
 * A number that stands for a file, or anything else that was opened, for as long as it is in
 * hand: the same thing gives the same number, and another thing another, without looking at
 * what is in it. Null for nothing.
 */
export function fileKey(file: object | 'sample' | null | undefined): number | 'sample' | null {
  if (file === null || file === undefined) return null
  if (file === 'sample') return 'sample'
  let id = fileIds.get(file)
  if (id === undefined) {
    id = nextFileId++
    fileIds.set(file, id)
  }
  return id
}

export interface FilePiece<X> {
  id: string
  /** what it is, for a sentence: "The artwork" */
  what: string
  /** the store that holds the file while it is open, for undo and redo (see `kept`) */
  session: SessionStore
  watch(onChange: () => void): () => void
  /** What is open now: the file as it was opened or the sample, and what was set for it. Null when nothing is. */
  get(): { source: Source; with: X } | null
  /**
   * Read a file. Throws, in words for the user, when it cannot be used, and changes nothing on
   * screen. Gives the function that puts it on screen with what was set for it, which is as the
   * project file has it and still has to be checked.
   */
  open(file: SourceFile, saved: Record<string, unknown>): Promise<() => void> | (() => void)
  /** The same for the sample the tool comes with, where it has one that is not a file. */
  openSample?(saved: Record<string, unknown>): Promise<() => void> | (() => void)
  clear(): void
}

/** One file opened in a tool, with what was set for it, as a piece of the tool's project. */
export function filePiece<X>(options: FilePiece<X>): ProjectPiece {
  return {
    id: options.id,
    write() {
      const now = options.get()
      if (!now) return undefined
      return now.source === 'sample' ? { sample: true, with: now.with } : { ...fileToJson(now.source), with: now.with }
    },
    async read(saved) {
      const clear = { show: () => options.clear(), problems: [] as string[] }
      if (saved === undefined || saved === null) return clear
      const source: Source | null = isRecord(saved) && saved.sample === true ? 'sample' : fileFromJson(saved)
      if (!source || (source === 'sample' && !options.openSample)) return { ...clear, problems: [`${options.what} could not be read from the project.`] }
      const set = isRecord(saved) && isRecord(saved.with) ? saved.with : {}
      try {
        return { show: source === 'sample' ? await options.openSample!(set) : await options.open(source, set), problems: [] }
      } catch (e) {
        const name = source === 'sample' ? options.what : source.name
        return { ...clear, problems: [`${name} could not be opened: ${message(e)}`] }
      }
    },
    clear: options.clear,
    key() {
      const now = options.get()
      return now ? [fileKey(now.source), now.with] : null
    },
    watch: options.watch,
    ...kept(options.session)
  }
}

/** The text of a file that holds text, without the mark some programs put at its start. */
export function textOf(file: SourceFile): string {
  return new TextDecoder().decode(file.bytes).replace(/^\uFEFF/, '')
}

/** A text as the file it would be, for samples that are a drawing written out in the code. */
export function fileOf(name: string, text: string): SourceFile {
  return { name, bytes: new TextEncoder().encode(text) }
}
