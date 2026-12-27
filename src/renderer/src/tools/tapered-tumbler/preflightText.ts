/**
 * The artwork check in words: what each finding means for the engraving and
 * what to do about it. Kept apart from the panel so it can be read and tested
 * on its own.
 */

import { FIXABLE, type FixCounts, type FixKind } from '../../core/preflight/fix'
import type { Finding, FindingKind } from '../../core/preflight/preflight'
import type { UnitInfo } from './units'

export interface FindingText {
  /** what was found, in a line */
  title: string
  /** why it matters and what to do */
  advice: string
}

const s = (n: number): string => (n === 1 ? '' : 's')

/** A small length with enough decimals to tell 0.06 from 0.1. */
function small(u: UnitInfo, mm: number): string {
  return u.fmt(mm, u.unit === 'in' ? 4 : 2)
}

export function describeFinding(f: Finding, u: UnitInfo): FindingText {
  const n = f.count
  switch (f.kind) {
    case 'background':
      return {
        title: 'A filled rectangle lies behind the whole design',
        advice:
          'A laser engraves every filled shape, whatever its colour. The whole rectangle would be engraved, and the design burnt a second time on top of it. Delete the rectangle. If the design is meant to stand clear in an engraved field, cut it out of the rectangle in your drawing program (Subtract or Minus Front).'
      }
    case 'duplicate':
      return {
        title: n === 1 ? 'A shape lies exactly on another' : `${n} shapes lie exactly on others`,
        advice: 'They look like one shape and burn twice. Delete the extra copy.'
      }
    case 'overlap':
      return {
        title: `Filled shapes overlap in ${n} place${s(n)}`,
        advice:
          'A drawing program shows the shape on top. A laser engraves each shape, so where two cross it burns twice, or in some laser programs not at all. Join the shapes into one (Unite or Weld), or cut the top one out of the one below (Subtract or Minus Front).'
      }
    case 'open-fill':
      return {
        title: n === 1 ? 'A filled shape is not closed' : `${n} filled shapes are not closed`,
        advice:
          'A drawing program fills an open shape as if a straight line closed it, along the line marked. A laser program may leave it empty or close it some other way. Close the path in your drawing program (Join).'
      }
    case 'thin': {
      const scaled =
        f.scale !== undefined
          ? ` This is measured on the tumbler, where the artwork is ${Math.round(f.scale * 100)} % of its drawn size at its ${f.scale < 1 ? 'smallest' : 'largest'}.`
          : ''
      return {
        title: `${n} part${s(n)} thinner than the laser's line of ${small(u, f.narrowest ?? 0)}`,
        advice: `They come out wider than drawn, or not at all.${scaled} Make them thicker, or engrave the design larger.`
      }
    }
    case 'image':
      return {
        title: n === 1 ? 'A picture has too few pixels for its size' : `${n} pictures have too few pixels for their size`,
        advice: `${n === 1 ? 'It has' : 'The coarsest has'} ${Math.round(f.dpi ?? 0)} pixels to the inch at the size it is engraved. Under ${Math.round(f.wanted ?? 0)} a picture comes out soft or blocky. Use a larger original, or engrave it smaller.`
      }
    case 'stroke': {
      const lo = f.narrowest ?? 0
      const hi = f.widest ?? lo
      const width = hi - lo < 0.005 ? small(u, lo) : `${u.num(lo, u.unit === 'in' ? 4 : 2)} to ${small(u, hi)}`
      return {
        title: `${n} shape${s(n)} drawn with a line`,
        advice: `A laser follows a line once, along its middle, as a thin scored line. The width it is drawn at (${width}) is not engraved. For a line of that width, turn it into an outline in your drawing program first (Outline Stroke, or Stroke to Path).`
      }
    }
  }
}

/** The colour a finding is marked in: what will engrave wrongly, and what is only worth knowing. */
export const CHECK_COLORS = { warn: '#d946ef', note: '#3b82f6' } as const

export const FINDING_KINDS: FindingKind[] = ['background', 'duplicate', 'overlap', 'open-fill', 'thin', 'image', 'stroke']

const REPAIRED: Record<FixKind, (n: number) => string> = {
  duplicate: (n) => (n === 1 ? 'an extra copy of a shape taken out' : `${n} extra copies of shapes taken out`),
  background: () => 'the rectangle behind the design taken out',
  'open-fill': (n) => (n === 1 ? 'an open shape closed' : `${n} open shapes closed`),
  overlap: (n) => `shapes that lay on each other parted in ${n} place${s(n)}`,
  thin: (n) => `${n} thin part${s(n)} widened to the laser's line`
}

/** What the quick fix repaired, as the parts of a sentence, in the order of the findings. */
export function describeFix(done: FixCounts): string[] {
  return FIXABLE.flatMap((kind) => {
    const n = done[kind] ?? 0
    return n > 0 ? [REPAIRED[kind](n)] : []
  })
}
