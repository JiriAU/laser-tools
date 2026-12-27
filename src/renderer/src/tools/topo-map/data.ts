/** The heights the topographic map tool has in hand: the sample it comes with, and heights as a project file keeps them. */

import { isNumber, isRecord } from '../../app/toolProject'
import { base64ToBytes, bytesToBase64 } from '../../core/base64'
import type { ElevationGrid } from '../../core/topo/terrain'
import { sampleHills } from '../../core/topo/topo'
import type { TopoData } from './store'

/** Points across the grid of heights that is read from the tiles. */
export const GRID = 240

/** The made-up hills the tool can be tried with. */
export function sampleData(): TopoData {
  return { grid: sampleHills(GRID, Math.round((GRID * 3) / 4), 8000, 6000), key: 'sample', from: 'made-up sample hills' }
}

/** The most points of a grid a project file may hold: far more than the tool ever fetches. */
const MOST_POINTS = 4_000_000

/**
 * Heights as a project file holds them: each as four bytes, lowest first, whatever the computer.
 * The heights themselves are kept, not the tiles they were read from, so that the map opens the
 * same with no internet.
 */
export function heightsToJson(data: TopoData): unknown {
  const { grid } = data
  const bytes = new Uint8Array(grid.values.length * 4)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < grid.values.length; i++) view.setFloat32(i * 4, grid.values[i], true)
  return { nx: grid.nx, ny: grid.ny, across: grid.across, down: grid.down, values: bytesToBase64(bytes), key: data.key, from: data.from }
}

/** The heights a project file holds. Throws, in words for the user, when they cannot be used. */
export function heightsFromJson(saved: unknown): TopoData {
  const damaged = new Error('The heights could not be read from the project.')
  if (!isRecord(saved) || !isNumber(saved.nx) || !isNumber(saved.ny) || !isNumber(saved.across) || !isNumber(saved.down) || typeof saved.values !== 'string') throw damaged
  const { nx, ny, across, down } = saved
  if (!Number.isInteger(nx) || !Number.isInteger(ny) || nx < 2 || ny < 2 || nx * ny > MOST_POINTS || !(across > 0) || !(down > 0)) throw damaged
  let bytes: Uint8Array
  try {
    bytes = base64ToBytes(saved.values)
  } catch {
    throw damaged
  }
  if (bytes.length !== nx * ny * 4) throw damaged
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const values = new Float32Array(nx * ny)
  for (let i = 0; i < values.length; i++) values[i] = view.getFloat32(i * 4, true)
  const grid: ElevationGrid = { nx, ny, values, across, down }
  return { grid, key: typeof saved.key === 'string' && saved.key && saved.key !== 'sample' ? saved.key : 'project', from: typeof saved.from === 'string' && saved.from ? saved.from : 'a project' }
}
