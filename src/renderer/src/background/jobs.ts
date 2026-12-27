/**
 * The work that is done in the background worker, away from the window's own thread, so that the
 * window keeps answering while a drawing is worked out. Every job takes and gives plain data that
 * can be copied between threads: no functions and no class instances. A large part of an input
 * that stays the same between requests, such as a photo or a font file, is passed as Kept, and
 * arrives here as the value itself.
 *
 * To add a job: write it here, as a plain function of core/ code, and call it from a tool with
 * useBackground (client.ts).
 */
import type { MapData } from '../core/streetmap/osm'
import { type NestOptions, type NestPart, type Nested, nest } from '../core/nest/nest'
import type { ElevationGrid } from '../core/topo/terrain'
import { type TopoMap, type TopoOptions, makeTopoMap } from '../core/topo/topo'
import { type StreetMap, type StreetMapOptions, makeStreetMap } from '../core/streetmap/streetmap'
import { type BoxOptions, type MadeBox, boxPieces, makeBox } from '../core/box/box'
import { type CrateSheets, crateSheets, type SheetOptions, sheetsPreview } from '../core/crate/sheets'
import { computeLayout, surfaceScale } from '../core/geometry'
import type { LayoutInput } from '../core/geometry/layout'
import { type LayerFiles, type Layered, type LayeredOptions, frontView, layerFiles, layered } from '../core/layered/layered'
import { type SheetPattern, type SheetPatternInput, makeSheetPattern } from '../core/patterns'
import { type FixedDoc, type TumblerCheck, checkOnTumbler, fixOnTumbler } from '../core/preflight/onTumbler'
import type { Preflight } from '../core/preflight/preflight'
import { type Region, regionBounds } from '../core/shape/region'
import { type Bridge, type Stencil, type StencilOptions, stencil as makeStencil, stencilFile, stencilPreview } from '../core/shape/stencil'
import { type Inlay, type InlayColour, type InlayFileOptions, type InlayFiles, type InlayOptions, inlay, inlayFiles, inlayPreview } from '../core/shape/inlay'
import type { BuiltIn, Mesh } from '../core/sliceform/mesh'
import { type SliceForm, makeSliceForm, sliceSheets } from '../core/sliceform/sliceform'
import { type Lettering, type StarMap, type StarMapOptions, starMap } from '../core/starmap/chart'
import type { FlatDoc, FlatGroup, Rect } from '../core/svg/types'
import { type FontSource, type TextFont, openFont } from '../core/text/font'
import { setLine } from '../core/text/line'
import type { Kept } from './protocol'

/** Fonts opened here, by the file they came from (which the worker keeps, so it is the same object every time). */
const fonts = new WeakMap<FontSource, TextFont>()
function fontOf(source: FontSource): TextFont {
  let font = fonts.get(source)
  if (!font) {
    font = openFont(source.bytes, source.pick)
    fonts.set(source, font)
  }
  return font
}

export interface StarMapJob {
  options: StarMapOptions
  font: Kept<FontSource> | null
}

export interface InlayJob {
  colours: Kept<InlayColour[]>
  options: InlayOptions
  files: InlayFileOptions
  numbers: boolean
}

export interface InlayMade {
  made: Inlay
  files: InlayFiles
  whole: FlatGroup
  /** the finished design without the page's margin */
  bounds: Rect
}

export interface LayeredJob {
  colours: Kept<InlayColour[]>
  options: LayeredOptions
}

export interface LayeredMade {
  made: Layered
  files: LayerFiles
  front: FlatGroup
}

export interface PatternJob {
  input: Omit<SheetPatternInput, 'scaleAt'>
  /** for a sheet that wraps a tumbler: the tumbler, whose surface stretches the pattern */
  tumbler: LayoutInput | null
}

/** The artwork check of the tumbler tool: the drawings stay the same while the settings round them change. */
export interface ArtworkCheckJob extends Omit<TumblerCheck, 'docs'> {
  docs: Kept<FlatDoc[]>
}

export interface StencilJob {
  /** what is cut out, before any bridge */
  design: Kept<Region>
  bridges: Bridge[]
  options: StencilOptions
  /** room shown around the stencil in the preview */
  pad: number
}

export interface StencilMade {
  made: Stencil
  file: FlatGroup
  preview: FlatGroup
  /** the area the preview shows */
  view: Rect
}

export interface BoxJob {
  options: BoxOptions
  /** how many to cut */
  count: number
  sheet: SheetOptions
}

export interface BoxMade {
  made: MadeBox
  /** the parts on sheets, or why they could not be laid out */
  sheets: { made: CrateSheets; preview: { group: FlatGroup; bounds: Rect } } | { error: string }
}

export interface TopoJob {
  grid: Kept<ElevationGrid>
  options: TopoOptions
}

export interface NestJob {
  parts: Kept<Omit<NestPart, 'count'>[]>
  counts: number[]
  options: NestOptions
}

export interface StreetMapJob {
  data: Kept<MapData>
  options: StreetMapOptions
}

export interface SliceFormJob {
  builtIn: BuiltIn | null
  /** the model read from a file, when it is not one made in the tool */
  mesh: Kept<Mesh> | null
  yUp: boolean
  size: number
  across: number
  along: number
  material: { thickness: number; kerf: number }
  fit: number
  sheet: SheetOptions
}

export interface SliceFormMade {
  form: SliceForm
  sheets: { made: CrateSheets; preview: { group: FlatGroup; bounds: Rect } } | { error: string }
}

export const JOBS = {
  nest(job: Unkept<NestJob>): Nested {
    return nest(
      job.parts.map((p, i) => ({ ...p, count: job.counts[i] ?? 0 })),
      job.options
    )
  },

  topo(job: Unkept<TopoJob>): TopoMap {
    return makeTopoMap(job.grid, job.options)
  },

  streetMap(job: Unkept<StreetMapJob>): StreetMap {
    return makeStreetMap(job.data, job.options)
  },

  sliceForm(job: Unkept<SliceFormJob>): SliceFormMade {
    const shape = job.mesh ? { mesh: job.mesh, yUp: job.yUp } : { builtIn: job.builtIn ?? 'sphere' }
    const form = makeSliceForm({ shape, size: job.size, across: job.across, along: job.along, material: job.material, fit: job.fit })
    try {
      const made = sliceSheets(form, job.material.kerf, job.fit, job.sheet)
      return { form, sheets: { made, preview: sheetsPreview(made) } }
    } catch (e) {
      return { form, sheets: { error: e instanceof Error ? e.message : String(e) } }
    }
  },


  box(job: Unkept<BoxJob>): BoxMade {
    const made = makeBox(job.options)
    try {
      const sheets = crateSheets(boxPieces(made, job.count, job.options.material.kerf, job.options.fit), job.sheet)
      return { made, sheets: { made: sheets, preview: sheetsPreview(sheets) } }
    } catch (e) {
      return { made, sheets: { error: e instanceof Error ? e.message : String(e) } }
    }
  },

  starMap(job: Unkept<StarMapJob>): StarMap {
    const font = job.font ? fontOf(job.font) : null
    const letter: Lettering | null = font ? (text, h) => setLine(font, text, h) : null
    return starMap(job.options, letter)
  },

  inlay(job: Unkept<InlayJob>): InlayMade {
    const made = inlay(job.colours, job.options)
    return { made, files: inlayFiles(made, job.files), whole: inlayPreview(made, job.numbers), bounds: regionBounds(made.pocket) ?? made.page }
  },

  layered(job: Unkept<LayeredJob>): LayeredMade {
    const made = layered(job.colours, job.options)
    return { made, files: layerFiles(made), front: frontView(made, made.layers.some((l) => l.thin.length > 0)) }
  },

  pattern(job: Unkept<PatternJob>): SheetPattern {
    let scaleAt: ((y: number) => number) | undefined
    if (job.tumbler) {
      const layout = computeLayout({ ...job.tumbler, variant: 'continuous' })
      const middle = layout.designW / 2
      scaleAt = (y) => surfaceScale(layout.map, layout.profile, middle, y)
    }
    return makeSheetPattern({ ...job.input, scaleAt })
  },

  artworkCheck(job: Unkept<ArtworkCheckJob>): Preflight {
    return checkOnTumbler(job)
  },

  /** The quick fix of the artwork check: for each drawing the repaired one, or null where nothing was repaired. */
  artworkFix(job: Unkept<ArtworkCheckJob>): (FixedDoc | null)[] {
    return fixOnTumbler(job)
  },

  stencil(job: Unkept<StencilJob>): StencilMade | { error: string } {
    try {
      const made = makeStencil(job.design, job.bridges, job.options)
      const b = made.bounds
      const pad = job.pad
      return { made, file: stencilFile(made), preview: stencilPreview(made, pad), view: { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad } }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }
}

export type JobName = keyof typeof JOBS
/** What a tool sends for a job: its input, with Kept in place of the large parts. */
export type JobInput<N extends JobName> = N extends 'nest'
  ? NestJob
  : N extends 'topo'
  ? TopoJob
  : N extends 'streetMap'
  ? StreetMapJob
  : N extends 'sliceForm'
  ? SliceFormJob
  : N extends 'box'
  ? BoxJob
  : N extends 'starMap'
  ? StarMapJob
  : N extends 'inlay'
    ? InlayJob
    : N extends 'layered'
      ? LayeredJob
      : N extends 'pattern'
        ? PatternJob
        : N extends 'artworkCheck'
          ? ArtworkCheckJob
          : N extends 'artworkFix'
            ? ArtworkCheckJob
            : N extends 'stencil'
              ? StencilJob
              : never
export type JobOutput<N extends JobName> = Awaited<ReturnType<(typeof JOBS)[N]>>

type Unkeep<V> = V extends Kept<infer T> ? T : V
/** An input as the job sees it: what was kept, given back. */
export type Unkept<I> = { [K in keyof I]: Unkeep<I[K]> }
