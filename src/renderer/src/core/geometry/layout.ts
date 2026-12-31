/**
 * Turns the user's inputs into a concrete job: the artwork rectangle to design
 * at, the warp map, the diameter to type into the laser software, the tilt and
 * the output size.
 *
 * LayoutInput is plain data so it can be sent to a worker and rebuilt there.
 */

import type { Pt } from '../bezier/cubic'
import { type FocusInfo, bestTilt, focusInfo, travelAt } from './machine'
import { createLevelMap } from './mappings/levelArc'
import { type MapSpec, buildMapOn } from './mappings/offset'
import { createStickerMap, stickerFits } from './mappings/sticker'
import { type Bounds, type MapContext, type MappingKind, type WarpMap, mapBounds } from './mappings/types'
import { createAngularMap, createConformalMap } from './mappings/wrap'
import {
  type PatternCopy,
  type PatternInput,
  type PatternResult,
  countOverlaps,
  generatePattern,
  patternArc
} from './pattern'
import {
  type ProfileModel,
  type ProfilePoint,
  buildProfile,
  diameterAt,
  diameterRange,
  integrateInvDiameter
} from './profile'
import { type Zone, turnNeeded, turnShortfalls, zoneBlocks, zoneName, zoneRings } from './zones'

export type Variant = 'logo' | 'pattern' | 'continuous'

export interface MachineInput {
  /**
   * Which diameter the rotary works from:
   *  large   largest diameter of the tumbler (a chuck: the one typed into the laser software)
   *  at      diameter at dRefAt mm from the rim (a roller: where the driven wheels touch)
   *  custom  dRefCustom (a roller: the diameter measured with a test band)
   *
   * A chuck turns the tumbler by an angle, so any diameter gives the same engraving as long as
   * the same one is typed into the software. The largest is used: it depends on the tumbler
   * alone, not on where the design sits.
   */
  dRefMode: 'large' | 'at' | 'custom'
  dRefCustom: number
  dRefAt: number
  tiltMode: 'auto' | 'none' | 'custom'
  tiltCustomDeg: number
}

export interface LayoutInput {
  profilePoints: ProfilePoint[]
  variant: Variant
  logo: {
    width: number
    height: number
    /** surface distance from the rim to the top edge of the logo */
    top: number
    mapping: 'level' | 'sticker'
  }
  pattern: PatternInput
  continuous: {
    /** surface distance from the rim to the top of the band */
    top: number
    /** surface distance from the base to the bottom of the band */
    bottom: number
    mapping: 'conformal' | 'angular'
    /** where the pattern is true size: 0 at the smallest diameter in the band, 1 at the largest */
    trueAt: number
    /** mm added to one full turn, to close a seam that under- or overshoots */
    seamAdjust: number
  }
  machine: MachineInput
  /** parts of the tumbler that artwork must stay out of */
  zones?: Zone[]
}

/** A keep-out zone as it lies in the laser file. */
export interface PlacedZone {
  zone: Zone
  /** its own name, or its place in the list */
  name: string
  /**
   * Its outline in output space, cut to the width of the file: two rings when it lies across
   * the seam of a wrap, none when it is elsewhere on the tumbler or not on it at all. It may
   * still reach above or below the file.
   */
  rings: Pt[][]
}

/** One copy of a shape in a pattern, with the map that puts it in the laser file. */
export interface PlacedCopy extends PatternCopy {
  /** counted from 1; the two halves of a copy cut at the seam share a number */
  number: number
  /** 0, or which way this half of a copy across the seam was moved by one turn */
  turn: -1 | 0 | 1
  /** the map as plain data, for the image worker */
  spec: MapSpec
  /** from the copy's rectangle (cellW x cellH) to laser output */
  map: WarpMap
  bounds: Bounds
}

export interface PatternLayout {
  copies: PlacedCopy[]
  /** shapes on the tumbler; one cut at the seam counts once */
  count: number
  /** places in the layout, before any were left out */
  requested: number
  /** shapes that found no room */
  unplaced: number
  /** the counts used where fewer fit with the gap than were asked for */
  limited: PatternResult['limited']
  /** shapes that got less of their random changes, to keep the gap */
  heldBack: number
  /** shapes left out because their place is in a keep-out zone */
  blocked: number
  /** shapes that overlap another one */
  overlaps: number
  /** shapes cut in two at the seam */
  split: number
  /** shapes left out because they would cross the seam */
  leftAtSeam: number
  gaps: PatternResult['gaps']
}

export interface Layout {
  profile: ProfileModel
  variant: Variant
  mapping: MappingKind
  /** for a pattern: the rectangle of one shape of nominal size at the middle of the band */
  map: WarpMap
  /** artwork rectangle to design at; for a pattern, one shape */
  designW: number
  designH: number
  /** band on the tumbler, surface distance from the rim */
  sTop: number
  sBottom: number
  dTop: number
  dBottom: number
  /** diameter the rotary works from (typed into the software in chuck mode) */
  dRef: number
  /** tilt in radians */
  tilt: number
  focus: FocusInfo
  /** output size, after seam clipping */
  bounds: Bounds
  /** for wraps: the seam and band limits in output space that the artwork is cut to */
  clip: { uMin: number; uMax: number; vMin: number; vMax: number } | null
  /** the copies of a pattern; null for the other variants */
  pattern: PatternLayout | null
  /** the tumbler's keep-out zones, where they lie in the laser file */
  zones: PlacedZone[]
  /** how far the tumbler has to turn for this design, in degrees */
  turnNeeded: number
  /** output width of the artwork's top and bottom edges */
  frameTopWidth: number
  frameBottomWidth: number
  /** how much larger or smaller the artwork appears on the tumbler than drawn */
  sizeMin: number
  sizeMax: number
  /** sticker mapping was asked for but the logo crosses a section, so level is used */
  stickerFallback: boolean
  warnings: string[]
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/**
 * Give every copy of a pattern its own map. A copy is a small logo at its own
 * place: a level or sticker map built at the copy's distance from the rim,
 * then moved to the copy's angle. A copy that reaches past the seam is kept
 * twice, one turn apart, so that after cutting at the seam its two parts sit
 * at the two ends of the file.
 */
function placeCopies(
  profile: ProfileModel,
  input: LayoutInput,
  made: PatternResult,
  dRef: number,
  tilt: number,
  sTop: number
): { layout: PatternLayout; fallbacks: number } {
  const p = input.pattern
  const turn = Math.PI * dRef
  const origin = travelAt(profile, sTop, tilt)
  const copies: PlacedCopy[] = []
  const kept: PatternCopy[] = []
  let fallbacks = 0
  let split = 0
  let leftAtSeam = 0

  for (const c of made.copies) {
    const top = c.s - c.cellH / 2
    let kind: MapSpec['kind'] = 'level'
    if (p.mapping === 'sticker') {
      if (stickerFits(profile, top, c.cellW, c.cellH)) kind = 'sticker'
      else fallbacks++
    }
    const spec: MapSpec = {
      kind,
      profilePoints: input.profilePoints,
      dRef,
      tilt,
      sTop: top,
      width: c.cellW,
      height: c.cellH,
      du: (c.phi * dRef) / 2,
      dv: travelAt(profile, top, tilt) - origin,
      dPhi: c.phi
    }
    const map = buildMapOn(profile, spec)
    const bounds = mapBounds(map, 12)
    const over = bounds.uMax > turn / 2 + 1e-6 ? 1 : bounds.uMin < -turn / 2 - 1e-6 ? -1 : 0
    if (over !== 0 && p.seam === 'skip') {
      leftAtSeam++
      continue
    }
    kept.push(c)
    const number = kept.length
    copies.push({ ...c, number, turn: 0, spec, map, bounds })
    if (over !== 0) {
      split++
      const moved: MapSpec = { ...spec, du: spec.du - over * turn, dPhi: spec.dPhi - over * 2 * Math.PI }
      copies.push({
        ...c,
        number,
        turn: over === 1 ? -1 : 1,
        spec: moved,
        map: buildMapOn(profile, moved),
        bounds: { ...bounds, uMin: bounds.uMin - over * turn, uMax: bounds.uMax - over * turn }
      })
    }
  }

  return {
    layout: {
      copies,
      count: kept.length,
      requested: made.requested,
      unplaced: made.unplaced,
      limited: made.limited,
      heldBack: made.heldBack,
      blocked: made.blocked,
      overlaps: countOverlaps(kept),
      split,
      leftAtSeam,
      gaps: made.gaps
    },
    fallbacks
  }
}

export function computeLayout(input: LayoutInput): Layout {
  const profile = buildProfile(input.profilePoints)
  const warnings: string[] = []
  const L = profile.length

  // 1. Band on the tumbler.
  let sTop: number
  let sBottom: number
  if (input.variant === 'logo') {
    if (!(input.logo.width > 0) || !(input.logo.height > 0)) {
      throw new Error('The logo width and height must be greater than zero.')
    }
    sTop = input.logo.top
    sBottom = sTop + input.logo.height
    if (sTop < -1e-6 || sBottom > L + 1e-6) {
      warnings.push('The logo extends past the end of the tumbler.')
    }
  } else {
    const margins = input.variant === 'pattern' ? input.pattern : input.continuous
    sTop = clamp(margins.top, 0, L)
    sBottom = clamp(L - margins.bottom, 0, L)
    if (!(sBottom - sTop > 1e-6)) {
      throw new Error(`The margins leave no room for the ${input.variant === 'pattern' ? 'pattern' : 'wrap'}.`)
    }
  }

  const sMid = (sTop + sBottom) / 2
  const range = diameterRange(profile, clamp(sTop, 0, L), clamp(sBottom, 0, L))

  // 2. Reference diameter.
  const m = input.machine
  let dRef: number
  switch (m.dRefMode) {
    case 'at':
      dRef = diameterAt(profile, clamp(m.dRefAt, 0, L))
      break
    case 'custom':
      dRef = m.dRefCustom
      break
    default:
      dRef = profile.dMax
  }
  if (!(dRef > 0)) throw new Error('The reference diameter must be greater than zero.')

  // 3. Tilt.
  const bandA = clamp(sTop, 0, L - 1e-6)
  const bandB = clamp(sBottom, bandA + 1e-6, L)
  let tilt: number
  if (m.tiltMode === 'none') tilt = 0
  else if (m.tiltMode === 'custom') tilt = (m.tiltCustomDeg * Math.PI) / 180
  else tilt = bestTilt(profile, bandA, bandB)

  // 4. Mapping.
  const ctx: MapContext = { profile, dRef, tilt, sTop }
  let map: WarpMap
  let clip: Layout['clip'] = null
  let pattern: PatternLayout | null = null
  let stickerFallback = false
  let sizeMin = 1
  let sizeMax = 1

  if (input.variant === 'logo') {
    const { width, height } = input.logo
    if (input.logo.mapping === 'sticker') {
      if (stickerFits(profile, sTop, width, height)) {
        map = createStickerMap(ctx, width, height)
      } else {
        stickerFallback = true
        warnings.push('Sticker placement needs the logo to sit on one section of the tumbler. Level placement is used instead.')
        map = createLevelMap(ctx, width, height)
      }
    } else {
      map = createLevelMap(ctx, width, height)
    }
  } else if (input.variant === 'pattern') {
    const blocks = (input.zones ?? []).flatMap((zone) => zoneBlocks(profile, zone))
    const made = generatePattern(profile, sTop, sBottom, input.pattern, blocks)
    const placed = placeCopies(profile, input, made, dRef, tilt, sTop)
    pattern = placed.layout
    // One shape of nominal size at the middle of the band stands for "the artwork".
    const size = input.pattern.size
    const top = sMid - size / 2
    map = buildMapOn(profile, {
      kind: 'level',
      profilePoints: input.profilePoints,
      dRef,
      tilt,
      sTop: top,
      width: size,
      height: size,
      du: 0,
      dv: travelAt(profile, top, tilt) - travelAt(profile, sTop, tilt),
      dPhi: 0
    })
    if (made.tooTall) warnings.push('The shapes are taller than the band. Make them smaller or reduce the margins.')
    if (made.tooWide) {
      warnings.push('The shapes are wider than the part of the tumbler the pattern covers. Make them smaller or wrap further around.')
    }
    if (made.unplaced > 0) {
      warnings.push(
        input.pattern.layout === 'scatter'
          ? `Only ${made.requested - made.unplaced} of ${made.requested} shapes fit with this gap.`
          : `${plural(made.unplaced, 'shape', 'shapes')} had no room and ${made.unplaced === 1 ? 'was' : 'were'} left out.`
      )
    }
    if (pattern.overlaps > 0) {
      warnings.push(
        `${plural(pattern.overlaps, 'shape overlaps', 'shapes overlap')} another one. Those areas would be engraved twice.`
      )
    }
    if (placed.fallbacks > 0) {
      stickerFallback = true
      warnings.push(
        `${plural(placed.fallbacks, 'shape crosses', 'shapes cross')} a change of section, so level placement is used there.`
      )
    }
  } else {
    const dTrue = range.min + clamp(input.continuous.trueAt, 0, 1) * (range.max - range.min)
    const opts = { width: Math.PI * dTrue, sBottom, seamAdjust: input.continuous.seamAdjust }
    map = input.continuous.mapping === 'angular' ? createAngularMap(ctx, opts) : createConformalMap(ctx, opts)
    sizeMin = range.min / dTrue
    sizeMax = range.max / dTrue
  }

  // 5. Output size. Wraps are cut to one turn and to the band.
  let bounds = mapBounds(map)
  const bottomBand = map.bandOf(map.height - 1e-9)
  let turn = Math.PI * dRef
  if (input.variant === 'continuous') {
    turn += input.continuous.seamAdjust
    if (!(turn > 0)) throw new Error('The seam adjustment is larger than one full turn.')
    clip = { uMin: -turn / 2, uMax: turn / 2, vMin: 0, vMax: map.eval(map.width / 2, map.height, bottomBand).v }
    bounds.uMin = Math.max(bounds.uMin, clip.uMin)
    bounds.uMax = Math.min(bounds.uMax, clip.uMax)
  } else if (input.variant === 'pattern') {
    // The file is always the covered part of the turn by the band, so its size does not move
    // with the random settings.
    const covered = patternArc(input.pattern)
    const half = covered.full ? turn / 2 : (turn * covered.angle) / (4 * Math.PI)
    clip = { uMin: -half, uMax: half, vMin: 0, vMax: travelAt(profile, sBottom, tilt) - travelAt(profile, sTop, tilt) }
    bounds = { ...clip }
  }
  const topL = map.eval(0, 0)
  const topR = map.eval(map.width, 0)
  const botL = map.eval(0, map.height, bottomBand)
  const botR = map.eval(map.width, map.height, bottomBand)

  const focus = focusInfo(profile, bandA, bandB, tilt)
  if (profile.sections.length > 1 && focus.deviation > 0.5) {
    warnings.push(
      `The surface height varies by ±${focus.deviation.toFixed(1)} mm over the graphic, so part of it will be out of focus.`
    )
  }
  if (Math.max(turn, Math.PI * dRef) + 1e-6 < bounds.uMax - bounds.uMin) {
    warnings.push('The output is wider than one full turn of the tumbler.')
  }

  // 6. Keep-out zones, where they lie in the file, and whether a handle lets the tumbler turn far enough.
  // Zones are placed as far as they lie in the file: for a wrap from seam to seam, for a logo across its width.
  const zoneList = input.zones ?? []
  const within = clip ? { uMin: clip.uMin, uMax: clip.uMax } : { uMin: bounds.uMin, uMax: bounds.uMax }
  const zones: PlacedZone[] = zoneList.map((zone, index) => ({
    zone,
    name: zoneName(zone, index),
    rings: zoneRings(profile, zone, { perRadian: turn / (2 * Math.PI), turn, tilt, origin: travelAt(profile, sTop, tilt), within })
  }))
  // What the laser has to reach is the artwork from end to end. For a pattern that is its shapes, not the whole band.
  let reach = bounds.uMax - bounds.uMin
  if (pattern) {
    let lo = Infinity
    let hi = -Infinity
    for (const c of pattern.copies) {
      lo = Math.min(lo, Math.max(c.bounds.uMin, bounds.uMin))
      hi = Math.max(hi, Math.min(c.bounds.uMax, bounds.uMax))
    }
    reach = hi > lo ? hi - lo : 0
  }
  const needed = turnNeeded(reach, turn)
  for (const short of turnShortfalls(zoneList, needed)) {
    warnings.push(
      `With “${zones[short.index].name}” in the way the tumbler turns ${Math.round(short.allowed)}°, and this design needs ${Math.round(needed)}°.`
    )
  }

  return {
    profile,
    variant: input.variant,
    mapping: input.variant === 'pattern' ? input.pattern.mapping : map.kind,
    map,
    designW: map.width,
    designH: map.height,
    sTop,
    sBottom,
    dTop: diameterAt(profile, clamp(sTop, 0, L)),
    dBottom: diameterAt(profile, clamp(sBottom, 0, L)),
    dRef,
    tilt,
    focus,
    bounds,
    clip,
    pattern,
    zones,
    turnNeeded: needed,
    frameTopWidth: Math.hypot(topR.u - topL.u, topR.v - topL.v),
    frameBottomWidth: Math.hypot(botR.u - botL.u, botR.v - botL.v),
    sizeMin,
    sizeMax,
    stickerFallback,
    warnings
  }
}

/** Height the artwork needs for a conformal wrap of the given width over a band. */
export function conformalHeight(profile: ProfileModel, sTop: number, sBottom: number, width: number): number {
  return (width / Math.PI) * integrateInvDiameter(profile, sTop, sBottom)
}
