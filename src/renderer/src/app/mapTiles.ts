/**
 * The pictures (tiles) of the map a spot is placed on. They are fetched a few at a time, the
 * newest asked for first, and kept while the app runs, so that going back over the same ground
 * asks nobody. The app's main process keeps them on disk as well (see fetchMap there).
 */

import { platform } from '../platform'

/** Tiles kept in memory: a few screens of them. */
const MOST_KEPT = 320
const AT_A_TIME = 6
/** A tile the server did not give is not asked for again for this long, in milliseconds: dragging the map must not ask a server that is down, or that turns the app away, over and over. */
const ASK_AGAIN_AFTER = 20_000

/** Addresses an <img> can show, by tile, the most recently used last. */
const kept = new Map<string, string>()
const asked = new Map<string, Promise<string | null>>()
const waiting: (() => void)[] = []
let running = 0
/** Tiles that could not be fetched: when, and what was said. */
const refused = new Map<string, { at: number; why: unknown }>()

function keyOf(z: number, x: number, y: number): string {
  return `${z}/${x}/${y}`
}

function next(): void {
  // the newest first: while the map is dragged, what has just come into view matters most
  while (running < AT_A_TIME && waiting.length > 0) waiting.pop()!()
}

function trim(): void {
  for (const [key, url] of kept) {
    if (kept.size <= MOST_KEPT) return
    kept.delete(key)
    URL.revokeObjectURL(url)
  }
}

/** The picture of a tile that is in hand; undefined when it has to be fetched first. */
export function tileInHand(z: number, x: number, y: number): string | undefined {
  const key = keyOf(z, x, y)
  const url = kept.get(key)
  if (url !== undefined) {
    kept.delete(key)
    kept.set(key, url)
  }
  return url
}

/**
 * Fetch the picture of a tile. `wanted` is asked when its turn comes: a tile that has left the
 * view by then is not fetched, and the answer is null. Throws, in words for the user, when the
 * map server cannot be reached.
 */
export function fetchTile(z: number, x: number, y: number, wanted: () => boolean): Promise<string | null> {
  const key = keyOf(z, x, y)
  const have = tileInHand(z, x, y)
  if (have !== undefined) return Promise.resolve(have)
  const going = asked.get(key)
  if (going) return going
  const no = refused.get(key)
  if (no && Date.now() - no.at < ASK_AGAIN_AFTER) return Promise.reject(no.why)
  const fetched = new Promise<string | null>((resolve, reject) => {
    waiting.push(() => {
      if (!wanted()) {
        resolve(null)
        return
      }
      running++
      platform
        .fetchMap({ kind: 'tile', z, x, y })
        .then((bytes) => {
          const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/png' }))
          kept.set(key, url)
          trim()
          refused.delete(key)
          resolve(url)
        })
        .catch((why: unknown) => {
          if (refused.size > 2000) refused.clear()
          refused.set(key, { at: Date.now(), why })
          reject(why)
        })
        .finally(() => {
          running--
          next()
        })
    })
    next()
  }).finally(() => asked.delete(key))
  asked.set(key, fetched)
  return fetched
}
