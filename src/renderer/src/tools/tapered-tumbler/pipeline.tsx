/**
 * Everything derived from the settings and the loaded artwork: the layout, the
 * artwork placed in the design rectangle, and the warped laser output. Computed
 * once here and shared with the panels and previews.
 */

import { type ReactNode, createContext, useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { keep, useBackground } from '../../background/client'
import type { ArtworkCheckJob } from '../../background/jobs'
import { type Layout, type LayoutInput, computeLayout } from '../../core/geometry/layout'
import { type PatternShape, shapeSize } from '../../core/geometry/pattern'
import { picturePixels } from '../../core/preflight/onTumbler'
import type { Preflight } from '../../core/preflight/preflight'
import { buildProfile } from '../../core/geometry/profile'
import type { Pt } from '../../core/bezier/cubic'
import { artworkOnZones, frameThrough } from '../../core/shape/keepOut'
import { collectImages, placeDocument, replaceImages, warpGroup } from '../../core/svg/document'
import { type PendingImage, shapeStrip, warpPattern } from '../../core/svg/patternWarp'
import { orient } from '../../core/svg/serialize'
import { testMotif, testPattern } from '../../core/svg/template'
import type { Diagnostic, FlatDoc, FlatGroup, FlatImage } from '../../core/svg/types'
import type { TextFont } from '../../core/text/font'
import { type ListSummary, type NameRow, type PlacedName, parseNames, placeName, summarize } from '../../core/text/names'
import { type LoadedArtwork, artworkAspect, artworkBoxFor, useArtwork } from './artwork'
import { getDecoded } from './images'
import { nameStyle, useChosenFont } from './names'
import { warpImage } from './rasterClient'
import { type Settings, toLayoutInput, useSettings } from './store'

/** Resolution of warped images in the live preview. Exports use the chosen DPI. */
const PREVIEW_DPI = 96

export interface Pipeline {
  input: LayoutInput | null
  layout: Layout | null
  /** why there is no layout */
  error: string | null
  /** where the error has to be fixed: the tumbler's shape or the design */
  errorStep: 'tumbler' | 'design' | null
  /** the first loaded file: the artwork of a logo or a continuous wrap */
  artwork: LoadedArtwork | null
  /** every loaded file: the shapes of a pattern */
  items: LoadedArtwork[]
  /** true when no artwork is loaded and the built-in test grid or test shape is shown */
  usingTestPattern: boolean
  /** artwork in design millimetres; for a pattern, its shapes side by side */
  placed: FlatGroup | null
  /** the rectangle `placed` is drawn in */
  placedSize: { width: number; height: number } | null
  /** laser output in output space: warped paths plus warped preview images */
  warped: FlatGroup | null
  /** warped paths only, before images are added */
  warpedVectors: FlatGroup | null
  /** the images still to be warped, each with the map that applies to it */
  pending: PendingImage[]
  /** pattern: the drawing of each shape, in the order the copies refer to them */
  shapeDocs: FlatDoc[]
  segments: number
  rasterBusy: boolean
  diagnostics: Diagnostic[]
  /** the artwork alone, warped, without the name that changes from file to file */
  fixedWarped: FlatGroup | null
  names: NamesState
  /** for every keep-out zone of the layout, whether the artwork runs into it */
  zoneHits: boolean[]
  /** what the artwork check found in the loaded artwork; null while there is none to check, or none checked yet */
  check: Preflight | null
  /** the check is being worked out again in the background: what `check` holds is from before the last change */
  checking: boolean
  /** the artwork could not be checked */
  checkFailed: boolean
  /** what the check is asked, for the quick fix, which is measured the same way; null while there is nothing to check */
  checkJob: ArtworkCheckJob | null
  /**
   * The same job drawn for another layout, such as the same design on another tumbler:
   * warped paths and the images still to warp. With names in bulk, the name in the preview.
   */
  drawFor: ((layout: Layout) => DrawnFor) | null
}

export interface DrawnFor {
  vectors: FlatGroup
  pending: PendingImage[]
}

/** Names in bulk: what the list and the font come to for the current job. */
export interface NamesState {
  /** switched on, with at least one name in the list, for a design that takes a name */
  on: boolean
  rows: NameRow[]
  font: TextFont | null
  /** why the font cannot be used, if it cannot */
  fontError: string | null
  fontLoading: boolean
  /** index of the name in the preview */
  shown: number
  /** the name in the preview, placed in the design rectangle */
  placed: PlacedName | null
  summary: ListSummary | null
  /** why the name could not be set, such as a letter height of zero */
  error: string | null
}

const NO_NAMES: NamesState = { on: false, rows: [], font: null, fontError: null, fontLoading: false, shown: 0, placed: null, summary: null, error: null }

const EMPTY: Pipeline = {
  input: null,
  layout: null,
  error: null,
  errorStep: null,
  artwork: null,
  items: [],
  usingTestPattern: true,
  placed: null,
  placedSize: null,
  warped: null,
  warpedVectors: null,
  pending: [],
  shapeDocs: [],
  segments: 0,
  rasterBusy: false,
  diagnostics: [],
  fixedWarped: null,
  names: NO_NAMES,
  zoneHits: [],
  check: null,
  checking: false,
  checkFailed: false,
  checkJob: null,
  drawFor: null
}

const Context = createContext<Pipeline>(EMPTY)

export function usePipeline(): Pipeline {
  return useContext(Context)
}

/** The settings that change the geometry, so unrelated changes do not recompute it. */
function geometryKey(s: Settings): string {
  return JSON.stringify([s.profile, s.variant, s.logo, s.pattern, s.continuous, s.machine])
}

/** Proportions and size multiplier of every loaded shape, as the pattern layout needs them. */
function patternShapes(items: LoadedArtwork[], box: Settings['artworkBox']): PatternShape[] {
  return items.map((item) => ({ aspect: artworkAspect(item, box) ?? 1, scale: item.scale }))
}

/** The warnings of all shapes together, each kind once. */
function mergeDiagnostics(items: LoadedArtwork[]): Diagnostic[] {
  const byCode = new Map<string, Diagnostic>()
  for (const item of items) {
    for (const d of item.doc.diagnostics) {
      const seen = byCode.get(d.code)
      byCode.set(d.code, seen ? { ...seen, count: seen.count + d.count } : d)
    }
  }
  return [...byCode.values()]
}

/** The drawings of the loaded files: the same list for as long as the files are the same, whatever else about them changes. */
function useDocs(items: LoadedArtwork[]): FlatDoc[] {
  const last = useRef<FlatDoc[]>([])
  return useMemo(() => {
    const docs = items.map((item) => item.doc)
    if (docs.length === last.current.length && docs.every((doc, i) => doc === last.current[i])) return last.current
    last.current = docs
    return docs
  }, [items])
}

/** A value once it has stayed the same for a moment, so that a slider being dragged does not start work for every step. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

export function PipelineProvider(props: { children: ReactNode }): ReactNode {
  const settings = useSettings()
  const items = useArtwork((s) => s.items)
  const artwork = items[0] ?? null
  const box = settings.artworkBox
  // One artwork made in the app, such as a QR code, is never stretched or cropped, whatever was last chosen for a file.
  const oneFit = artwork?.generated ? 'contain' : settings.artworkFit
  const oneBox = artworkBoxFor(artwork, box)
  const isPattern = settings.variant === 'pattern'
  // only a pattern's layout depends on what is loaded
  const shapesKey = isPattern ? JSON.stringify(patternShapes(items, box)) : ''
  const key = useDeferredValue(geometryKey(settings) + shapesKey)

  const base = useMemo(() => {
    // The shape is checked on its own first, so a mistake is reported where it was made.
    let errorStep: Pipeline['errorStep'] = 'tumbler'
    try {
      const s = useSettings.getState()
      const shapes = s.variant === 'pattern' ? patternShapes(useArtwork.getState().items, s.artworkBox) : []
      const input = toLayoutInput(s, shapes)
      buildProfile(input.profilePoints)
      errorStep = 'design'
      return { input, layout: computeLayout(input), error: null as string | null, errorStep: null }
    } catch (e) {
      return { input: null, layout: null, error: e instanceof Error ? e.message : String(e), errorStep }
    }
    // key stands for every setting read above
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // Names in bulk: the list, the font, and the one name the preview shows. A pattern takes no name.
  // (Asked of the layout in use, which follows the settings a moment later.)
  const n = settings.names
  const takesName = !!base.layout && !base.layout.pattern
  const rows = useMemo(() => (n.enabled && takesName ? parseNames(n.list) : []), [n.enabled, n.list, takesName])
  const namesOn = rows.length > 0
  const chosen = useChosenFont(namesOn ? n.fontId : '')
  const shown = Math.min(Math.max(0, n.shown), Math.max(0, rows.length - 1))
  const style = useMemo(() => nameStyle(n), [n])
  const designW = base.layout?.designW ?? 0
  const designH = base.layout?.designH ?? 0

  const names = useMemo<NamesState>(() => {
    if (!namesOn) return NO_NAMES
    const state: NamesState = { ...NO_NAMES, on: true, rows, font: chosen.font, fontError: chosen.error, fontLoading: chosen.loading, shown }
    if (!chosen.font || !(designW > 0)) return state
    const design = { width: designW, height: designH }
    try {
      return { ...state, placed: placeName(chosen.font, rows[shown], style, design), summary: summarize(chosen.font, rows, style, design) }
    } catch (e) {
      return { ...state, error: e instanceof Error ? e.message : String(e) }
    }
  }, [namesOn, rows, chosen.font, chosen.error, chosen.loading, shown, style, designW, designH])

  // What is the same in every file: the artwork, or the pattern. With names and no artwork there is nothing here, not the test grid.
  const fixed = useMemo(() => {
    const layout = base.layout
    const input = base.input
    if (!layout || !input) return null
    if (layout.pattern) {
      const docs = items.length > 0 ? items.map((item) => item.doc) : [testMotif(layout.designW)]
      const shapes = input.pattern.shapes.length > 0 ? input.pattern.shapes : [{ aspect: 1, scale: 1 }]
      const strip = shapeStrip(
        docs,
        shapes.map((shape) => shapeSize(shape, input.pattern.size)),
        box
      )
      const warped = warpPattern(docs, layout, box)
      return {
        placed: strip.root,
        placedSize: { width: strip.width, height: strip.height },
        warped: warped.root,
        segments: warped.segments,
        pending: warped.images,
        shapeDocs: docs
      }
    }
    const placedSize = { width: layout.designW, height: layout.designH }
    const doc = artwork ? artwork.doc : namesOn ? null : testPattern(layout.designW, layout.designH)
    if (!doc) {
      const none: FlatGroup = { type: 'group', children: [] }
      return { placed: none, placedSize, warped: none, segments: 0, pending: [] as PendingImage[], shapeDocs: [] as FlatDoc[] }
    }
    const placed = placeDocument(doc, layout.designW, layout.designH, oneFit, oneBox)
    const warped = warpGroup(placed.root, layout)
    const pending: PendingImage[] = collectImages(warped.root).map((node) => ({ node, map: layout.map, spec: null }))
    return { placed: placed.root, placedSize, warped: warped.root, segments: warped.segments, pending, shapeDocs: [] as FlatDoc[] }
  }, [base.layout, base.input, items, artwork, oneFit, oneBox, box, namesOn])

  // The name goes on top of the artwork. The image nodes stay the same objects, so warped images still find their place.
  const vector = useMemo(() => {
    const layout = base.layout
    if (!layout || !fixed) return null
    if (!names.placed) return fixed
    const name = warpGroup(names.placed.group, layout)
    return {
      ...fixed,
      placed: { type: 'group', children: [...fixed.placed.children, names.placed.group] } as FlatGroup,
      warped: { type: 'group', children: [...fixed.warped.children, ...name.root.children] } as FlatGroup,
      segments: fixed.segments + name.segments
    }
  }, [base.layout, fixed, names.placed])

  // Size sets: the job warped for a layout other than the one on screen.
  const drawFor = useCallback(
    (layout: Layout): DrawnFor => {
      if (layout.pattern) {
        const docs = items.length > 0 ? items.map((item) => item.doc) : [testMotif(layout.designW)]
        const warped = warpPattern(docs, layout, box)
        return { vectors: warped.root, pending: warped.images }
      }
      const children: FlatGroup['children'] = []
      const doc = artwork ? artwork.doc : namesOn ? null : testPattern(layout.designW, layout.designH)
      if (doc) children.push(...warpGroup(placeDocument(doc, layout.designW, layout.designH, oneFit, oneBox).root, layout).root.children)
      if (namesOn && chosen.font && rows[shown]) {
        const name = placeName(chosen.font, rows[shown], style, { width: layout.designW, height: layout.designH })
        children.push(...warpGroup(name.group, layout).root.children)
      }
      const vectors: FlatGroup = { type: 'group', children }
      return { vectors, pending: collectImages(vectors).map((node) => ({ node, map: layout.map, spec: null })) }
    },
    [items, artwork, namesOn, oneFit, oneBox, box, chosen.font, rows, shown, style]
  )

  // Images are warped in a worker; the result arrives a moment after the paths.
  // Results are kept in drawing order. While a new set is being made the previous one stays on
  // screen, which is slightly out of date but does not flicker.
  const [raster, setRaster] = useState<(FlatImage | null)[] | null>(null)
  const [rasterBusy, setRasterBusy] = useState(false)
  const shownCount = useRef(0)
  shownCount.current = raster?.length ?? 0

  useEffect(() => {
    setRaster(null)
  }, [items])

  useEffect(() => {
    const layout = base.layout
    const input = base.input
    // the images are in the artwork, which stays as it is while the name in the preview changes
    if (!fixed || !layout || !input) return
    const pending = fixed.pending
    if (pending.length === 0) {
      setRasterBusy(false)
      return
    }
    let cancelled = false
    setRasterBusy(true)
    const orientation = orient(layout.bounds, 'up', false)
    // wait briefly so dragging a slider does not queue a job for every step
    const timer = setTimeout(() => {
      void (async () => {
        const out = new Array<FlatImage | null>(pending.length).fill(null)
        // With nothing matching on screen yet, a pattern of many images fills in as they finish.
        const fillIn = shownCount.current !== pending.length
        let shownAt = performance.now()
        for (let i = 0; i < pending.length; i++) {
          if (cancelled) return
          try {
            out[i] = await warpImage(pending[i], input, layout.clip, orientation, PREVIEW_DPI, 1)
          } catch {
            out[i] = null
          }
          if (fillIn && i < pending.length - 1 && performance.now() - shownAt > 300) {
            if (cancelled) return
            shownAt = performance.now()
            setRaster(out.slice())
          }
        }
        if (cancelled) return
        setRaster(out)
        setRasterBusy(false)
      })()
    }, 120)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [fixed, base.layout, base.input])

  // Whether the artwork runs into a keep-out zone. A pattern keeps its shapes out of them when it is laid out.
  const zoneHits = useMemo(() => {
    const layout = base.layout
    if (!layout || !vector || layout.zones.length === 0) return []
    if (layout.pattern) return layout.zones.map(() => false)
    // a picture is warped later; until then its frame is walked through the same map
    const maps = new Map(vector.pending.map((p) => [p.node, p.map]))
    const outlineOf = (image: FlatImage): Pt[] | null => {
      const map = maps.get(image)
      if (!map) return null
      return frameThrough(image, (x, y) => {
        const o = map.eval(x, y)
        return { x: o.u, y: o.v }
      })
    }
    return artworkOnZones(vector.warped, layout.zones.map((z) => z.rings), outlineOf)
  }, [base.layout, vector])

  // The artwork check: what in the loaded artwork will not engrave the way it looks. A large drawing takes
  // seconds to look through, so it is done in the background: the window never waits for it, and until the
  // answer for the newest settings is there the last one stays.
  const minLine = useSettings((s) => s.output.minLine)
  const pngDpi = useSettings((s) => s.output.pngDpi)
  const docs = useDocs(items)
  const pixels = useMemo(() => picturePixels(docs, getDecoded), [docs])
  // a pattern's shapes are fitted the way they were opened; one drawing made in the app keeps its own page
  const checkBox = base.layout?.pattern ? box : oneBox
  const toCheck = useMemo<ArtworkCheckJob | null>(() => {
    if (!base.layout || !base.input || docs.length === 0) return null
    return { docs: keep(docs), tumbler: base.input, fit: oneFit, box: checkBox, minLine, dpi: pngDpi, pixels }
  }, [base.layout, base.input, docs, oneFit, checkBox, minLine, pngDpi, pixels])
  const checked = useBackground('artworkCheck', useSettled(toCheck, 150))
  // what was found in other artwork than is loaded now says nothing about this one
  const check = toCheck && checked.input?.docs.kept === toCheck.docs.kept ? checked.value : null
  const checking = toCheck !== null && checked.input !== toCheck
  // artwork the check cannot read is not a reason to stop: it is saved as before
  const checkFailed = toCheck !== null && !checking && checked.error !== null

  const value = useMemo<Pipeline>(() => {
    const usingTestPattern = items.length === 0 && !namesOn
    if (!base.layout || !vector || !fixed) {
      return { ...EMPTY, error: base.error, errorStep: base.errorStep, artwork, items, usingTestPattern, names }
    }
    const ready = new Map<FlatImage, FlatImage | null>()
    if (raster && raster.length === vector.pending.length) vector.pending.forEach((p, i) => ready.set(p.node, raster[i]))
    const warped = replaceImages(vector.warped, (img) => ready.get(img) ?? null)
    return {
      input: base.input,
      layout: base.layout,
      error: null,
      errorStep: null,
      artwork,
      items,
      usingTestPattern,
      placed: vector.placed,
      placedSize: vector.placedSize,
      warped,
      warpedVectors: vector.warped,
      pending: vector.pending,
      shapeDocs: vector.shapeDocs,
      segments: vector.segments,
      rasterBusy,
      diagnostics: base.layout.pattern ? mergeDiagnostics(items) : (artwork?.doc.diagnostics ?? []),
      fixedWarped: fixed.warped,
      names,
      zoneHits,
      check,
      checking,
      checkFailed,
      checkJob: toCheck,
      drawFor
    }
  }, [base, vector, fixed, raster, rasterBusy, artwork, items, namesOn, names, zoneHits, check, checking, checkFailed, toCheck, drawFor])

  return <Context.Provider value={value}>{props.children}</Context.Provider>
}
