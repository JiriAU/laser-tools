/**
 * The quick fix of the artwork check: the repairs that can be made without asking, so that a
 * drawing engraves the way it looks.
 *
 * - A shape that lies exactly on another is taken out.
 * - A filled rectangle behind the whole design is taken out.
 * - A filled shape that was left open is closed along the straight line a drawing program fills it to.
 * - Where filled shapes lie on each other, every shape keeps what is seen of it and loses what
 *   another covers, so nothing is engraved twice. Shapes of one colour become one shape. A white
 *   shape is taken for bare material: it cuts out what lies under it and is not engraved itself.
 * - Parts thinner than the laser's line are made as wide as the line, and a little over.
 *
 * Pictures with too few pixels cannot be repaired, and lines are left as drawn: whether a line is
 * meant to be scored or engraved at its width is for the user to say.
 *
 * Shapes that need no repair are left exactly as they are. A shape that is repaired is drawn
 * again from its outline, which follows the old one closely but not point for point.
 */

import { type Subpath, mapSubpath } from '../bezier/cubic'
import { BoxIndex, cellFor, paddedBox } from '../shape/boxIndex'
import { regionToCurves } from '../shape/fitCurves'
import { type Region, grow, overlap, overlapBox, piecesOf, regionArea, regionBounds, regionOf, subtract, subtractNear, unite, uniteNear } from '../shape/region'
import { transformGroup } from '../svg/document'
import { normalizeColor } from '../svg/laser'
import { type Matrix, applyMatrix, invert } from '../svg/transform'
import type { FlatGroup, FlatImage, FlatNode, FlatPath, Rect } from '../svg/types'
import {
  type FindingKind,
  type Leaf,
  MAX_SEGMENTS,
  type PreflightOptions,
  type ThinPlace,
  backgroundAmong,
  boxRing,
  drawnBox,
  fillTolerance,
  filled,
  findDuplicates,
  leaves,
  leftOpen,
  overlapPlaces,
  stroked,
  thinPlaces,
  widthOf
} from './preflight'

/** The findings the quick fix repairs. */
export const FIXABLE = ['duplicate', 'background', 'open-fill', 'overlap', 'thin'] as const satisfies readonly FindingKind[]
export type FixKind = (typeof FIXABLE)[number]

/** How many shapes or places of each kind were repaired. */
export type FixCounts = Partial<Record<FixKind, number>>

export interface Fixed {
  /** the drawing with the repairs made: the very group that was given when there was nothing to repair */
  root: FlatGroup
  done: FixCounts
}

/** Whether a finding is one the quick fix repairs. */
export function fixable(kind: FindingKind): kind is FixKind {
  return (FIXABLE as readonly string[]).includes(kind)
}

/** How many repairs were made in all. */
export function fixCount(done: FixCounts): number {
  return FIXABLE.reduce((n, kind) => n + (done[kind] ?? 0), 0)
}

/** Two lots of repairs to the same drawing, as one. */
export function addCounts(a: FixCounts, b: FixCounts): FixCounts {
  const out: FixCounts = {}
  for (const kind of FIXABLE) {
    const n = (a[kind] ?? 0) + (b[kind] ?? 0)
    if (n > 0) out[kind] = n
  }
  return out
}

/** A thin part is made this much wider than the laser's line, so that it is not found thin again for a hair's breadth. */
const WIDER = 1.25
/** The thin parts are looked for again after they were widened, and what is still thin is widened again: no more often than this. */
const PASSES = 3

/**
 * A fill this light is bare material: what a drawing shows as white is not engraved. Colours
 * written in a way that is not understood count as engraved.
 */
export function isPaper(fill: string): boolean {
  const rgb = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(normalizeColor(fill))
  return !!rgb && rgb.slice(1).every((c) => parseInt(c, 16) >= 0xf0)
}

/** A filled area of the drawing as the repairs leave it: one shape's fill, or those of several joined. */
interface Shape {
  /** the place, among everything drawn, of the shape that gives it its colour and its place in the drawing */
  at: number
  /** its fill, as normalizeColor writes it */
  color: string
  /** empty once the shape has gone into another */
  region: Region
  /** the area is no longer what the shape at its place was drawn as */
  changed: boolean
  /** a changed area as the curves it is written as, in the check's millimetres; `region` is then what those curves cover */
  curves?: Subpath[]
}

function boxOrNone(region: Region): Rect {
  return regionBounds(region) ?? { x: 0, y: 0, width: 0, height: 0 }
}

/** A grid of the boxes of regions, each made larger by a margin. */
function indexOf(regions: Region[], pad: number): BoxIndex {
  const boxes = regions.map((r) => paddedBox(boxOrNone(r), pad))
  const index = new BoxIndex(cellFor(boxes))
  boxes.forEach((box, i) => index.add(i, box))
  return index
}

/**
 * The shapes that lie on each other, in lots: every shape of a lot lies on another of it, and
 * none on a shape outside. `places` are the places where shapes lie on each other.
 */
function crossingLots(regions: Region[], places: Region[], minLine: number): number[][] {
  const index = indexOf(regions, 0)
  const lot = regions.map((_, i) => i)
  const find = (i: number): number => {
    while (lot[i] !== i) {
      lot[i] = lot[lot[i]]
      i = lot[i]
    }
    return i
  }
  const inLot = new Set<number>()
  // A shape takes part in a place when it covers more of it than a trace: a tenth of what the check reports. What
  // is left of the shapes that do not take part is then too little to be reported again.
  const least = Math.max(0.005, 0.2 * minLine * minLine)
  for (const place of places) {
    const box = regionBounds(place)
    if (!box) continue
    let first = -1
    for (const i of index.meeting(box)) {
      if (regionArea(overlap(overlapBox(regions[i], box), place)) <= least) continue
      inLot.add(i)
      if (first < 0) first = i
      else lot[find(i)] = find(first)
    }
  }
  const lots = new Map<number, number[]>()
  for (const i of [...inLot].sort((a, b) => a - b)) {
    const root = find(i)
    const list = lots.get(root)
    if (list) list.push(i)
    else lots.set(root, [i])
  }
  return [...lots.values()].filter((members) => members.length > 1)
}

/**
 * What is seen of each colour where shapes lie on each other: a shape drawn later covers what is
 * under it. `members` are in the order they are drawn. A white shape covers like any other and
 * is then left out.
 */
function seenColours(members: { color: string; region: Region }[]): { color: string; first: number; region: Region }[] {
  const colours: { color: string; first: number; region: Region }[] = []
  // shapes of one colour that follow each other are taken together (see inlay.ts)
  let run: { color: string; first: number; shapes: Region[] } | null = null
  const settle = (): void => {
    if (!run) return
    const { color, first, shapes } = run
    run = null
    const shape = shapes.length === 1 ? shapes[0] : unite(...shapes)
    for (const c of colours) if (c.color !== color) c.region = subtractNear(c.region, shape)
    const same = colours.find((c) => c.color === color)
    if (same) same.region = uniteNear(same.region, shape)
    else colours.push({ color, first, region: shape })
  }
  members.forEach((m, i) => {
    if (run && run.color !== m.color) settle()
    if (!run) run = { color: m.color, first: i, shapes: [] }
    run.shapes.push(m.region)
  })
  settle()
  return colours.filter((c) => !isPaper(c.color) && regionArea(c.region) > 0)
}

/**
 * Make the thin parts of the shapes as wide as the laser's line. Every shape is widened where it
 * is thin itself, into the bare material beside it. Where that reaches a shape of the same colour
 * the two become one shape; a shape of another colour is not grown into, which would engrave it
 * twice there. Says in how many places.
 */
function widen(shapes: Shape[], minLine: number, options: Pick<PreflightOptions, 'scaleAt' | 'wrapWidth'>, closely: number, settle: (shape: Shape) => void): number {
  let count = 0
  const wrap = options.wrapWidth !== undefined && options.wrapWidth > 0 ? options.wrapWidth : 0
  const sheet: Region | null = wrap > 0 ? [boxRing({ x: 0, y: -1e6, width: wrap, height: 2e6 })] : null
  for (let pass = 0; pass < PASSES; pass++) {
    const live = shapes.filter((s) => s.region.length > 0)
    if (live.length === 0) break
    const { places } = thinPlaces(unite(...live.map((s) => s.region)), minLine, options)
    if (places.length === 0) break
    if (pass === 0) count = places.length
    const widest = places.reduce((m, p) => Math.max(m, p.width), 0)
    const reach = WIDER * widest
    const byPlace = indexOf(places.map((p) => p.place), 0)
    const byShape = indexOf(live.map((s) => s.region), reach)
    /** the shapes that have become one: each points at the one it went into */
    const into = live.map((_, i) => i)
    const first = (i: number): number => {
      while (into[i] !== i) {
        into[i] = into[into[i]]
        i = into[i]
      }
      return i
    }
    let widened = false

    live.forEach((shape, s) => {
      const near = byPlace.meeting(boxOrNone(shape.region)).map((i) => places[i])
      if (near.length === 0) return
      const own = overlap(shape.region, near.flatMap((p) => p.place))
      const added: Region[] = []
      for (const piece of piecesOf(own)) {
        // the laser's line where the piece lies: that of the thin place it is a part of
        const place = near.find((p) => regionArea(overlap(piece, p.place)) > 0) ?? ({ width: widest } as ThinPlace)
        if (regionArea(piece) < 0.02 * place.width * place.width) continue
        // The first time by what the piece lacks, going by its width on the whole. What is still thin after that
        // is thinner in places than on the whole, and is widened as if it had no width at all.
        const whole = (WIDER * place.width) / 2
        const by = pass === 0 ? Math.min(Math.max(whole - widthOf(piece) / 2, 0.05 * place.width), whole) : whole
        added.push(grow(piece, by, closely))
      }
      if (added.length === 0) return
      let more = added.length === 1 ? added[0] : unite(...added)
      if (sheet) more = overlap(more, sheet)
      const reachBox = regionBounds(more)
      if (!reachBox) return
      const others: Region = []
      for (const o of byShape.meeting(reachBox)) {
        if (o === s) continue
        const part = overlapBox(live[o].region, reachBox)
        if (part.length === 0) continue
        if (live[o].color !== shape.color) others.push(...part)
        else if (regionArea(overlap(part, more)) > 0) into[first(o)] = first(s)
      }
      if (others.length > 0) more = subtract(more, others)
      if (!(regionArea(more) > 0)) return
      shape.region = unite(shape.region, more)
      shape.changed = true
      shape.curves = undefined
      widened = true
    })

    // shapes that have become one are one area, at the place of the first of them that is drawn
    const lots = new Map<number, Shape[]>()
    live.forEach((shape, i) => {
      const lot = lots.get(first(i))
      if (lot) lot.push(shape)
      else lots.set(first(i), [shape])
    })
    for (const lot of lots.values()) {
      if (lot.length < 2) continue
      const [keep, ...rest] = lot.sort((a, b) => a.at - b.at)
      keep.region = unite(...lot.map((m) => m.region))
      keep.changed = true
      keep.curves = undefined
      for (const m of rest) {
        m.region = []
        m.changed = true
        m.curves = undefined
      }
    }
    // what could not be widened this time will not be the next
    if (!widened) break
    // the next look is at the shapes as they will be written
    for (const shape of live) settle(shape)
  }
  return count
}

/** A path as its fill alone, and as its line alone. */
const fillOnly = (n: FlatPath, subpaths: Subpath[]): FlatPath => ({ ...n, subpaths, style: { ...n.style, stroke: null, strokeWidth: 0, extra: {} } })
const lineOnly = (n: FlatPath): FlatPath => ({ ...n, id: n.id ? `${n.id}-stroke` : undefined, style: { ...n.style, fill: null } })

/**
 * Repair what the artwork check finds in a drawing, as far as that can be done without asking.
 *
 * `matrix` takes the drawing to where the check looks at it: millimetres at the size it is
 * engraved. The options are those of the check, and mean the same.
 */
export function fixDrawing(group: FlatGroup, matrix: Matrix, options: PreflightOptions): Fixed {
  const minLine = options.minLine > 0 ? options.minLine : 0.1
  // curves are fitted closely enough that a part just made as wide as the laser's line is not left too thin by them
  const fitted = Math.min(0.005, minLine / 20)
  const drawn = leaves(group)
  // the same shapes where the check looks at them
  const placed = leaves(transformGroup(group, matrix))
  const done: FixCounts = {}
  const note = (kind: FixKind, n: number): void => {
    if (n > 0) done[kind] = n
  }

  /** what becomes of each thing drawn: left out, or its fill given a new area (null for none), or its open parts closed */
  const gone = new Set<number>()
  const newFill = new Map<number, Subpath[] | null>()
  const closed = new Set<number>()

  // 1. The same shape stacked twice.
  const extra = findDuplicates(placed)
  placed.forEach((n, i) => {
    if (extra.has(n)) gone.add(i)
  })
  note('duplicate', extra.size)

  const isPath = (i: number): boolean => placed[i].type === 'path' && !gone.has(i)
  const paths = placed.flatMap((n, i) => (isPath(i) ? [{ node: n as FlatPath, i }] : []))
  const images = placed.filter((n, i): n is FlatImage => n.type === 'image' && !gone.has(i))

  // 2. Filled, but not closed.
  let opened = 0
  for (const { node, i } of paths) {
    if (!filled(node)) continue
    const n = node.subpaths.filter(leftOpen).length
    if (n > 0) closed.add(i)
    opened += n
  }
  note('open-fill', opened)

  // The repairs from here on work with the filled areas themselves, as the check does.
  const fills = paths.filter((p) => filled(p.node))
  const segments = fills.reduce((n, p) => n + p.node.subpaths.reduce((m, sp) => m + sp.segs.length, 0), 0)
  if (fills.length > 0 && segments <= MAX_SEGMENTS) {
    const closely = fillTolerance(minLine)
    // A changed area is written as curves that keep close to it, but are not it. So what is looked at from then on is
    // what the curves cover: a part that the curves leave a hair too thin is found, as the check will find it.
    const settle = (shape: Shape): void => {
      if (!shape.changed || shape.curves || shape.region.length === 0) return
      shape.curves = regionToCurves(shape.region, fitted, true)
      shape.region = regionOf(shape.curves, 'nonzero', closely)
    }
    let shapes: Shape[] = fills
      .map((p) => ({ at: p.i, color: normalizeColor(p.node.style.fill ?? ''), region: regionOf(p.node.subpaths, p.node.style.fillRule, closely), changed: false }))
      .filter((s) => s.region.length > 0)

    // 3. A filled rectangle behind the whole design.
    const lines = paths.filter((p) => stroked(p.node)).length
    const back =
      shapes[
        backgroundAmong(
          shapes.map((s) => s.region),
          drawnBox(
            paths.map((p) => p.node),
            images
          ),
          shapes.length + lines + images.length
        )
      ]
    if (back) {
      newFill.set(back.at, null)
      shapes = shapes.filter((s) => s !== back)
      note('background', 1)
    }

    // 4. Filled shapes that lie on each other.
    const crossings = overlapPlaces(
      shapes.map((s) => s.region),
      minLine
    )
    if (crossings.length > 0) {
      const merged = new Set<Shape>()
      const made: Shape[] = []
      for (const lot of crossingLots(
        shapes.map((s) => s.region),
        crossings,
        minLine
      )) {
        const members = lot.map((k) => shapes[k]).sort((a, b) => a.at - b.at)
        const seen = seenColours(members)
        for (const m of members) {
          merged.add(m)
          newFill.set(m.at, null)
        }
        for (const colour of seen) made.push({ at: members[colour.first].at, color: colour.color, region: colour.region, changed: true })
      }
      made.forEach(settle)
      shapes = [...shapes.filter((s) => !merged.has(s)), ...made].sort((a, b) => a.at - b.at)
      note('overlap', crossings.length)
    }

    // 5. Parts thinner than the laser's line.
    note('thin', widen(shapes, minLine, options, closely, settle))

    for (const s of shapes) {
      if (!s.changed) continue
      settle(s)
      newFill.set(s.at, s.curves ?? null)
    }
  }

  if (gone.size === 0 && newFill.size === 0 && closed.size === 0) return { root: group, done }

  // The drawing again, with what was repaired drawn anew in its own coordinates.
  const back = invert(matrix)
  const place = new Map<Leaf, number>(drawn.map((n, i) => [n, i]))
  const repaired = (n: Leaf): FlatNode[] => {
    const i = place.get(n) ?? -1
    if (gone.has(i)) return []
    if (n.type === 'image') return [n]
    if (newFill.has(i)) {
      const curves = newFill.get(i)
      const out: FlatNode[] = []
      if (curves && curves.length > 0) {
        const fill = fillOnly(
          n,
          curves.map((sp) => mapSubpath(sp, (p) => applyMatrix(back, p)))
        )
        out.push({ ...fill, style: { ...fill.style, fillRule: 'nonzero' } })
      }
      if (stroked(n)) out.push(lineOnly(n))
      return out
    }
    if (closed.has(i)) {
      const shut = n.subpaths.map((sp, k) => (leftOpen((placed[i] as FlatPath).subpaths[k]) ? { ...sp, closed: true } : sp))
      // the line of a shape that has one is left as drawn: closing it would draw a line where there was none
      return stroked(n) ? [fillOnly(n, shut), lineOnly(n)] : [{ ...n, subpaths: shut }]
    }
    return [n]
  }
  const visit = (n: FlatNode): FlatNode[] => {
    if (n.type !== 'group') return repaired(n)
    const children = n.children.flatMap(visit)
    if (children.length === n.children.length && children.every((c, i) => c === n.children[i])) return [n]
    return children.length > 0 ? [{ ...n, children }] : []
  }
  const root = (visit(group)[0] as FlatGroup | undefined) ?? { ...group, children: [] }
  return { root, done }
}
