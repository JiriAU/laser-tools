/**
 * What a project file holds for the tapered tumbler tool, and reading it back.
 *
 * A project is one job: the tumbler, the design, the artwork, the names for it
 * and how the rotary is set for it. How the app is used (units, drawing program) and how the laser
 * is set up (rim direction, mirror, image resolution) stay with the app and are
 * the same for every project.
 */

import { base64ToBytes, bytesToBase64 } from '../../core/base64'
import { readZones } from '../../core/geometry/zones'
import { FIXABLE, type FixCounts } from '../../core/preflight/fix'
import { DEFAULTS, type Settings, machineFor } from './settings'
import { SETTINGS_VERSION, migrateSettings } from './settingsMigration'

export interface ProjectSettings {
  profile: Settings['profile']
  variant: Settings['variant']
  logo: Settings['logo']
  pattern: Settings['pattern']
  continuous: Settings['continuous']
  rotary: Settings['rotary']
  machine: Settings['machine']
  artworkFit: Settings['artworkFit']
  artworkBox: Settings['artworkBox']
  /** whether photos in the artwork are engraved as greys or as dots */
  imageDots: Settings['imageDots']
  /** names in bulk: the list and how a name is set. Which name the preview shows is not part of the job. */
  names: Omit<Settings['names'], 'shown'>
  /** how the tumbler looks in the 3D preview */
  colours: { body: string; graphic: string }
}

/** The quick fix of the artwork check as a project keeps it: the repaired drawing, and what was repaired. */
export interface ProjectRepair {
  /** the repaired drawing as an SVG, in the coordinates of the file */
  svg: string
  done: FixCounts
}

/** One loaded file, as it was opened. */
export interface ProjectArtwork {
  name: string
  /** pattern: size of this shape next to the others */
  scale: number
  bytes: Uint8Array
  /** set when the quick fix was in place: the file itself is kept as it was opened, so the fix can still be undone */
  repair?: ProjectRepair
}

/** The tool's part of a project file. */
export interface TumblerProjectData {
  /** the version of the settings, so that older files can be brought up to date */
  settingsVersion: number
  settings: ProjectSettings
  artwork: { name: string; scale: number; data: string; fixed?: ProjectRepair }[]
}

export function projectSettings(s: Settings): ProjectSettings {
  const { shown: _shown, ...names } = s.names
  return {
    profile: s.profile,
    variant: s.variant,
    logo: s.logo,
    pattern: s.pattern,
    continuous: s.continuous,
    rotary: s.rotary,
    machine: s.machine,
    artworkFit: s.artworkFit,
    artworkBox: s.artworkBox,
    imageDots: s.imageDots,
    names,
    colours: { body: s.view.bodyColor, graphic: s.view.graphicColor }
  }
}

/** The settings of a project nobody has touched yet. */
export const BLANK_PROJECT: ProjectSettings = projectSettings(DEFAULTS)

/** The part of the settings a project replaces. The rest is given so that it is kept. */
export function settingsFromProject(p: ProjectSettings, view: Settings['view']): Partial<Settings> {
  const copy = structuredClone(p)
  return {
    profile: copy.profile,
    variant: copy.variant,
    logo: copy.logo,
    pattern: copy.pattern,
    continuous: copy.continuous,
    rotary: copy.rotary,
    machine: copy.machine,
    artworkFit: copy.artworkFit,
    artworkBox: copy.artworkBox,
    imageDots: copy.imageDots,
    names: { ...copy.names, shown: 0 },
    view: { ...view, bodyColor: copy.colours.body, graphicColor: copy.colours.graphic }
  }
}

/** The settings that are one of a few words, with the words they may be. */
const CHOICES: Record<string, readonly string[]> = {
  'profile.mode': ['cone', 'sections'],
  'profile.heightKind': ['vertical', 'slant'],
  'profile.rowsKind': ['vertical', 'slant'],
  variant: ['logo', 'pattern', 'continuous'],
  'logo.mapping': ['level', 'sticker'],
  'pattern.layout': ['grid', 'brick', 'halfDrop', 'scatter', 'spiral'],
  'pattern.mapping': ['level', 'sticker'],
  'pattern.rowFill': ['count', 'spacing'],
  'pattern.spiralDir': ['right', 'left'],
  'pattern.order': ['sequence', 'rows', 'random'],
  'pattern.seam': ['split', 'skip'],
  'continuous.mapping': ['conformal', 'angular'],
  rotary: ['chuck', 'roller'],
  'machine.dRefMode': ['large', 'at', 'custom'],
  'machine.tiltMode': ['auto', 'none', 'custom'],
  artworkFit: ['contain', 'stretch'],
  artworkBox: ['artboard', 'content'],
  'imageDots.kind': ['none', 'floyd', 'jarvis', 'stucki', 'atkinson', 'ordered', 'halftone'],
  'names.rule': ['shrink', 'wider']
}

const COLOUR = /^#[0-9a-f]{6}$/i

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function isNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/**
 * `value` in the shape of `fallback`: every part that is missing or of the
 * wrong kind is taken from `fallback`. A project file may be older than the
 * app, or edited by hand, and must never leave the tool with a setting it
 * cannot work with.
 */
function conform<T>(fallback: T, value: unknown, path: string): T {
  if (Array.isArray(fallback)) {
    // the keep-out zones of the tumbler: what is not a zone is dropped
    if (path === 'profile.zones') return readZones(value) as T
    // the other list is the rows of a tumbler made of sections
    if (!Array.isArray(value)) return structuredClone(fallback)
    const rows = value.filter((r): r is { dist: number; d: number } => isRecord(r) && isNumber(r.dist) && isNumber(r.d))
    // a shape needs two rows at least
    return (rows.length >= 2 ? rows.map((r) => ({ dist: r.dist, d: r.d })) : structuredClone(fallback)) as T
  }
  if (isRecord(fallback)) {
    const from = isRecord(value) ? value : {}
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(fallback)) out[key] = conform(fallback[key], from[key], path ? `${path}.${key}` : key)
    return out as T
  }
  if (typeof fallback === 'number') return (isNumber(value) ? value : fallback) as T
  if (typeof fallback === 'boolean') return (typeof value === 'boolean' ? value : fallback) as T
  if (typeof fallback === 'string') {
    if (typeof value !== 'string') return fallback
    const choices = CHOICES[path]
    const ok = choices ? choices.includes(value) : !path.startsWith('colours.') || COLOUR.test(value)
    return (ok ? value : fallback) as T
  }
  return fallback
}

/** Project settings from what a file holds, brought up to date and made complete. */
export function readProjectSettings(saved: unknown, settingsVersion: number): ProjectSettings {
  const current = migrateSettings(saved, settingsVersion)
  const settings = conform(BLANK_PROJECT, current, '')
  // a project saved while a chuck had a choice of diameters opens with the largest, the only one now
  return { ...settings, machine: machineFor(settings.rotary, settings.machine) }
}

export function writeProjectData(s: Settings, artwork: ProjectArtwork[]): TumblerProjectData {
  return {
    settingsVersion: SETTINGS_VERSION,
    settings: structuredClone(projectSettings(s)),
    artwork: artwork.map((a) => ({ name: a.name, scale: a.scale, data: bytesToBase64(a.bytes), ...(a.repair ? { fixed: a.repair } : {}) }))
  }
}

/** The quick fix a project file holds for a file, or nothing when what is there is not one. */
function readRepair(saved: unknown): ProjectRepair | undefined {
  if (!isRecord(saved) || typeof saved.svg !== 'string' || !saved.svg) return undefined
  const counts = isRecord(saved.done) ? saved.done : {}
  const done: FixCounts = {}
  for (const kind of FIXABLE) {
    const n = counts[kind]
    if (isNumber(n) && n > 0) done[kind] = Math.round(n)
  }
  return { svg: saved.svg, done }
}

export interface ReadProject {
  settings: ProjectSettings
  artwork: ProjectArtwork[]
  /** what in the file could not be read, as sentences for the user */
  problems: string[]
}

/** Throws when the data is not a tumbler project at all. */
export function readProjectData(data: unknown): ReadProject {
  if (!isRecord(data) || !isRecord(data.settings)) throw new Error('This project file is damaged: its settings are missing.')
  const version = isNumber(data.settingsVersion) ? data.settingsVersion : SETTINGS_VERSION
  if (version > SETTINGS_VERSION) {
    throw new Error('This project was saved by a newer version of Laser Tools. Update the app to open it.')
  }
  const artwork: ProjectArtwork[] = []
  const problems: string[] = []
  const list = Array.isArray(data.artwork) ? data.artwork : []
  list.forEach((entry, i) => {
    const name = isRecord(entry) && typeof entry.name === 'string' && entry.name ? entry.name : `artwork ${i + 1}`
    try {
      if (!isRecord(entry) || typeof entry.data !== 'string') throw new Error('no data')
      const bytes = base64ToBytes(entry.data)
      if (bytes.length === 0) throw new Error('empty')
      const repair = readRepair(entry.fixed)
      artwork.push({ name, scale: isNumber(entry.scale) && entry.scale > 0 ? entry.scale : 1, bytes, ...(repair ? { repair } : {}) })
    } catch {
      problems.push(`${name} could not be read from the project.`)
    }
  })
  return { settings: readProjectSettings(data.settings, version), artwork, problems }
}

/**
 * A text that changes whenever the project's content does. Loaded files count by their id, not
 * their bytes, and a quick fix by the number it was given.
 */
export function projectKey(settings: ProjectSettings, artwork: { id: string; scale: number; repair?: { at: number } }[]): string {
  return JSON.stringify([settings, artwork.map((a) => (a.repair ? [a.id, a.scale, a.repair.at] : [a.id, a.scale]))])
}
