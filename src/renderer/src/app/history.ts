/**
 * Undo and redo. Every tool has a history of its own: the states its project went through, as the
 * project gives them (ToolProject.snapshot), and the way back and forth between them.
 *
 * Nothing in a tool has to say that it changed something. A tool's project is watched, as it is
 * for the dot that says a project has changes, and whenever its key has become another, the state
 * before is one step back. A value that keeps changing, a text being typed or something being
 * dragged, is one step, not one for every letter.
 */

import { create } from 'zustand'
import type { ToolProject } from './tool'

/** How many steps back are kept for a tool. */
export const MAX_STEPS = 100
/** Changes this close together are one step whatever they change: what one command sets in several places. */
export const SAME_MOMENT_MS = 60
/** The same values changed again within this time are still the same step: typing, dragging, a key held down. */
export const SAME_EDIT_MS = 700

/** A state of a project, with its key. */
interface Moment {
  key: string
  state: unknown
  /** the key read as JSON, once that was needed; NOT_JSON when it is none */
  read?: unknown
}

interface Track {
  project: ToolProject
  /** the steps back, the nearest last */
  back: Moment[]
  /** the project as it stands */
  now: Moment
  /** the steps forward again, the nearest last */
  forward: Moment[]
  /** when the last change was */
  changedAt: number
  /** what of the project the newest step has changed so far; null when it is not to be added to */
  parts: string | null
  /** undo or redo is putting a state back: what changes meanwhile is its own doing */
  restoring: boolean
}

const tracks = new Map<string, Track>()

/** How many steps there are back and forward for each tool, by the tool's id. */
export const useHistory = create<{ steps: Record<string, { back: number; forward: number }> }>(() => ({ steps: {} }))

let clock = (): number => performance.now()

/** The time by another clock, for tests. */
export function useClockForTests(now: () => number): void {
  clock = now
}

function tell(toolId: string, track: Track): void {
  const was = useHistory.getState().steps[toolId]
  const back = track.back.length
  const forward = track.forward.length
  if (was?.back === back && was.forward === forward) return
  useHistory.setState((s) => ({ steps: { ...s.steps, [toolId]: { back, forward } } }))
}

function take(project: ToolProject): Moment {
  return { key: project.key(), state: project.snapshot() }
}

const NOT_JSON = Symbol('not JSON')
/** More parts than this are not told apart: a change that large is a step of its own. */
const MOST_PARTS = 200

function read(moment: Moment): unknown {
  if (moment.read === undefined) {
    try {
      moment.read = JSON.parse(moment.key) as unknown
    } catch {
      moment.read = NOT_JSON
    }
  }
  return moment.read
}

function differing(a: unknown, b: unknown, path: string, out: string[]): void {
  if (a === b || out.length > MOST_PARTS) return
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    const one = a as Record<string, unknown>
    const other = b as Record<string, unknown>
    for (const key of new Set([...Object.keys(one), ...Object.keys(other)])) differing(one[key], other[key], `${path}/${key}`, out)
    return
  }
  out.push(path)
}

/** What of a project differs between two of its states, as one text. Null when that cannot be told. */
function partsBetween(a: Moment, b: Moment): string | null {
  const one = read(a)
  const other = read(b)
  if (one === NOT_JSON || other === NOT_JSON) return null
  const out: string[] = []
  differing(one, other, '', out)
  return out.length > MOST_PARTS ? null : out.join('\n')
}

function same(project: ToolProject, a: string, b: string): boolean {
  return a === b || (project.same?.(a, b) ?? false)
}

/** Begin the history of a tool at its project as it stands. */
export function trackHistory(toolId: string, project: ToolProject): void {
  const track: Track = { project, back: [], now: take(project), forward: [], changedAt: -Infinity, parts: null, restoring: false }
  tracks.set(toolId, track)
  tell(toolId, track)
}

/** The project was replaced by another (File > New, a project opened): there is no way back into the one before. */
export function resetHistory(toolId: string): void {
  const track = tracks.get(toolId)
  if (!track) return
  track.back = []
  track.forward = []
  track.now = take(track.project)
  track.changedAt = -Infinity
  track.parts = null
  tell(toolId, track)
}

/** Forget every history, when the projects are no longer followed. */
export function forgetHistory(): void {
  tracks.clear()
  useHistory.setState({ steps: {} })
}

/**
 * A tool's project may have changed: when it has, what it was before is a step back. `key` is the
 * project's key now, for a caller that has it in hand.
 */
export function noteChange(toolId: string, key?: string): void {
  const track = tracks.get(toolId)
  if (!track || track.restoring) return
  const now = key ?? track.project.key()
  if (same(track.project, now, track.now.key)) return
  const next: Moment = { key: now, state: track.project.snapshot() }
  const at = clock()
  const since = at - track.changedAt
  const before = track.back[track.back.length - 1]
  // what the newest step would have changed in all, with this change added to it
  const added = before ? partsBetween(before, next) : null
  const goesOn = before !== undefined && track.parts !== null && (since <= SAME_MOMENT_MS || (since <= SAME_EDIT_MS && added !== null && added === track.parts))
  track.forward = []
  track.changedAt = at
  if (goesOn) {
    if (same(track.project, next.key, before.key)) {
      // changed and changed back in one go: no step at all
      track.back.pop()
      track.now = before
      track.parts = null
      track.changedAt = -Infinity
    } else {
      track.now = next
      track.parts = added
    }
  } else {
    track.parts = partsBetween(track.now, next) ?? ''
    track.back.push(track.now)
    if (track.back.length > MAX_STEPS) track.back.shift()
    track.now = next
  }
  tell(toolId, track)
}

async function go(toolId: string, back: boolean): Promise<boolean> {
  const track = tracks.get(toolId)
  if (!track || track.restoring) return false
  const target = (back ? track.back : track.forward).pop()
  if (!target) return false
  ;(back ? track.forward : track.back).push(track.now)
  track.restoring = true
  try {
    await track.project.restore(target.state)
  } finally {
    track.restoring = false
  }
  // the key is asked for again: it is the project as it now is that the next change is held against
  track.now = { key: track.project.key(), state: target.state }
  track.changedAt = -Infinity
  track.parts = null
  tell(toolId, track)
  return true
}

/** One step back in a tool's project. Resolves to whether there was one. */
export function undo(toolId: string): Promise<boolean> {
  return go(toolId, true)
}

/** One step forward again. Resolves to whether there was one. */
export function redo(toolId: string): Promise<boolean> {
  return go(toolId, false)
}
