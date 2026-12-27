import { Download, RotateCcw } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useChosenFont } from '../../app/fonts'
import { useMaterials } from '../../app/materials'
import { readDrawing } from '../../app/drawing'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { type SourceFile, fileOf } from '../../app/toolProject'
import { useAppUnits } from '../../app/units'
import type { Pt } from '../../core/bezier/cubic'
import { placeArtwork } from '../../core/shape/cutOutline'
import { type Region, regionOf, regionOfArtwork } from '../../core/shape/region'
import { type Bridge, STENCIL_COLORS, type Stencil, bridgeAt, onBridge, placeBridges, stencil, stencilFile, stencilPreview } from '../../core/shape/stencil'
import { countPaths } from '../../core/svg/flatten'
import { serializeSvg } from '../../core/svg/serialize'
import { translate } from '../../core/svg/transform'
import type { FlatGroup, Rect } from '../../core/svg/types'
import { setBlock } from '../../core/text/line'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Segmented, Select, Stat, TextArea, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { FontPicker } from '../../ui/FontPicker'
import { artworkKey, useStencil, useStencilWork } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
/** Room shown around the design when the stencil has no edge of its own. */
const PREVIEW_MARGIN = 6

/** A small design to try the tool with before opening a file: a ring, and a triangle with an opening. */
const SAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" width="90mm" height="40mm" viewBox="0 0 90 40">
  <path fill-rule="evenodd" d="M20 0a20 20 0 1 0 .01 0zM20 9a11 11 0 1 1-.01 0z"/>
  <path fill-rule="evenodd" d="M68 0l22 40H46zM68 17l-8 15h16z"/>
</svg>`

function mm(v: number): string {
  return String(+v.toFixed(2))
}

interface Built {
  made: Stencil
  file: FlatGroup
  preview: FlatGroup
  /** the area the preview shows */
  view: Rect
}

export function StencilMakerTool(): ReactNode {
  const s = useStencil()
  const work = useStencilWork()
  const u = useAppUnits()
  const materials = useMaterials((m) => m.materials)
  const loadMaterials = useMaterials((m) => m.load)
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  /** the bridge being dragged, by its place in the list */
  const dragged = useRef<number | null>(null)

  useEffect(() => {
    void loadMaterials()
  }, [loadMaterials])

  const chosen = useChosenFont(s.source === 'text' ? s.fontId : '')
  const font = chosen.font
  const placed = useMemo(() => (s.source === 'artwork' && work.doc ? placeArtwork(work.doc, work.width) : null), [s.source, work.doc, work.width])
  const counts = useMemo(() => (work.doc ? countPaths(work.doc.root) : null), [work.doc])

  /** What is cut out, before any bridge. */
  const design = useMemo((): Region | null => {
    if (s.source === 'artwork') return placed ? regionOfArtwork(placed.group) : null
    if (!font || s.text.trim() === '') return null
    return regionOf(setBlock(font, s.text, s.capHeight, s.lineGap, s.align), 'nonzero')
  }, [s.source, placed, font, s.text, s.capHeight, s.lineGap, s.align])

  // Bridges changed by hand belong to one design. They follow it when only its size changes.
  const key = s.source === 'artwork' ? artworkKey(work.opened) : `text ${s.fontId} ${s.lineGap} ${s.align} ${s.text}`
  const scale = s.source === 'artwork' ? (placed?.width ?? 1) : s.capHeight
  const material = materials.find((m) => m.id === s.materialId) ?? null
  const kerf = material ? (material.kerfX + material.kerfY) / 2 : 0

  const auto = useMemo(() => (design ? placeBridges(design, s.perIsland, s.width) : []), [design, s.perIsland, s.width])
  const byHand = work.byHand && work.byHand.key === key ? work.byHand : null
  const bridges = useMemo((): Bridge[] => {
    if (!byHand) return auto
    const k = scale / byHand.scale
    return k === 1 ? byHand.bridges : byHand.bridges.map((b) => ({ a: { x: b.a.x * k, y: b.a.y * k }, b: { x: b.b.x * k, y: b.b.y * k } }))
  }, [byHand, auto, scale])

  const built = useMemo((): Built | { error: string } | null => {
    if (!design) return null
    try {
      const made = stencil(design, bridges, { width: s.width, kerf, minWidth: s.minWidth, border: s.edge ? { margin: s.margin, radius: s.radius } : null })
      const pad = s.edge ? 0 : PREVIEW_MARGIN
      const b = made.bounds
      return { made, file: stencilFile(made), preview: stencilPreview(made, pad), view: { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad } }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [design, bridges, s.width, kerf, s.minWidth, s.edge, s.margin, s.radius])
  const ok = built && !('error' in built) ? built : null

  const load = (file: SourceFile): void => {
    work.open(file, readDrawing(file))
  }

  const openArtwork = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open artwork', filters: SVG_FILTER })
      if (file) load(file)
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }

  // Changing bridges by hand. The first change takes over the ones placed automatically, as they stand.
  const change = (list: Bridge[]): void => work.setByHand({ key, scale, bridges: list })
  const slack = ok ? Math.max(0.4, Math.max(ok.view.width, ok.view.height) / 250) : 0.4
  const hit = (p: Pt): number => bridges.findIndex((b) => onBridge(b, s.width + kerf, p, slack))
  const pick = (p: Pt): void => {
    if (!design) return
    const i = hit(p)
    if (i >= 0) {
      change(bridges.filter((_, j) => j !== i))
      return
    }
    const added = bridgeAt(design, p)
    if (added) change([...bridges, added])
  }
  const grab = (p: Pt): boolean => {
    const i = hit(p)
    dragged.current = i >= 0 ? i : null
    return i >= 0
  }
  const dragTo = (p: Pt): void => {
    const i = dragged.current
    const moved = design && i !== null ? bridgeAt(design, p) : null
    if (moved) change(bridges.map((b, j) => (j === i ? moved : b)))
  }

  const save = (): void => {
    if (!ok) return
    setMessage(null)
    const b = ok.made.bounds
    const page = { x: b.x - 1, y: b.y - 1, width: b.width + 2, height: b.height + 2 }
    const held = ok.made.islands === 0 ? 'Nothing in it needs a bridge.' : `${ok.made.bridges} ${ok.made.bridges === 1 ? 'bridge' : 'bridges'} ${mm(s.width)} mm wide hold ${ok.made.islands === 1 ? 'the one island' : `the ${ok.made.islands} islands`}.`
    const svg = serializeSvg(ok.file, {
      widthMm: page.width,
      heightMm: page.height,
      toCanvas: translate(-page.x, -page.y),
      dpi: LASER_DPI,
      title: 'Stencil',
      comment: `A stencil: the red lines are cut. ${held}${s.edge ? ' The outer line cuts the stencil out of the sheet.' : ''} Size ${mm(b.width)} x ${mm(b.height)} mm.`
    })
    const base = s.source === 'artwork' ? (work.name ?? 'artwork').replace(/\.svg$/i, '') : s.text.trim().split(/\s+/).slice(0, 3).join(' ').replace(/[\\/:*?"<>|]/g, '') || 'text'
    platform
      .saveFile({ title: 'Save the stencil', defaultName: `${base} stencil.svg`, filters: SVG_FILTER, data: svg })
      .then((name) => name && setMessage({ tone: 'good', text: `Saved ${name}` }))
      .catch((e: unknown) => setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) }))
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 3 : 2, step: u.unit === 'in' ? 0.01 : 0.25 }
  const d = u.unit === 'in' ? 2 : 1
  const waiting = s.source === 'text' ? (s.text.trim() === '' ? 'Type the lettering to cut out.' : chosen.error ? chosen.error : 'Opening the font…') : 'Open your artwork to see it as a stencil.'

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Stencil, bridges and sheet">
        <PanelSection id="stencil-maker.design" title="1. What to cut out">
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            Makes a stencil of lettering or artwork. The middles of letters such as O, A and B would fall out, so they
            are held by bridges.
          </p>
          <Segmented
            full
            ariaLabel="What to cut out"
            value={s.source}
            onChange={(source) => s.patch({ source })}
            options={[
              { value: 'text', label: 'Lettering' },
              { value: 'artwork', label: 'Artwork', title: 'Shapes from an SVG file' }
            ]}
          />
          {s.source === 'text' ? (
            <>
              <TextArea ariaLabel="Lettering" value={s.text} onChange={(text) => s.patch({ text })} rows={3} placeholder="One line or several" />
              <FontPicker fontId={s.fontId} fontLabel={s.fontLabel} onChange={(fontId, fontLabel) => s.patch({ fontId, fontLabel })} onProblem={(p) => setMessage(p ? { tone: 'bad', text: p } : null)} />
              {chosen.error && <Note tone="bad">{chosen.error}</Note>}
              <Field label="Letter height" hint="The height of a capital letter.">
                <NumberInput ariaLabel="Letter height" value={s.capHeight} onChange={(capHeight) => capHeight > 0 && s.patch({ capHeight })} min={2} {...num} />
              </Field>
              {s.text.trim().includes('\n') && (
                <>
                  <Field label="Room between lines" hint="As a share of the letter height.">
                    <NumberInput ariaLabel="Room between lines" value={s.lineGap} onChange={(lineGap) => s.patch({ lineGap })} min={0} max={3} step={0.1} decimals={2} unit="×" />
                  </Field>
                  <Field label="Lines">
                    <Segmented
                      ariaLabel="Lines"
                      value={s.align}
                      onChange={(align) => s.patch({ align })}
                      options={[
                        { value: 'left', label: 'Left' },
                        { value: 'centre', label: 'Centred' },
                        { value: 'right', label: 'Right' }
                      ]}
                    />
                  </Field>
                </>
              )}
            </>
          ) : (
            <>
              <Button onClick={() => void openArtwork()}>{work.doc ? 'Open other artwork…' : 'Open artwork (SVG)…'}</Button>
              {!work.doc && (
                <button
                  type="button"
                  data-sample
                  onClick={() => load(fileOf('sample-shapes.svg', SAMPLE))}
                  className="self-start text-[12px] text-accent underline-offset-2 hover:underline"
                >
                  or try it with sample shapes
                </button>
              )}
              {work.doc && placed && (
                <>
                  <p className="m-0 truncate text-[12px] text-faint" title={work.name ?? ''}>
                    {work.name}
                  </p>
                  <Field label="Artwork width" hint={`Height follows: ${u.fmt(placed.height, d)}. The file makes it ${u.fmt(placed.fileWidth, d)} wide.`}>
                    <NumberInput ariaLabel="Artwork width" value={placed.width} onChange={(w) => w > 0 && work.setWidth(w)} min={1} {...num} />
                  </Field>
                  <p className="m-0 text-[12px] leading-snug text-faint">Everything drawn is cut out: fills, and lines at the width they are drawn.</p>
                </>
              )}
              {work.doc?.diagnostics.map((g) => (
                <Note key={g.code} tone="warn">
                  {g.message}
                </Note>
              ))}
              {counts && counts.images > 0 && <Note>A picture in the file is cut out as its whole rectangle. Trace it to outlines in your drawing program first.</Note>}
            </>
          )}
        </PanelSection>

        <PanelSection id="stencil-maker.bridges" title="2. Bridges">
          <Field label="Bridge width" hint={material ? `Drawn ${u.fmt(kerf, u.unit === 'in' ? 4 : 2)} wider, as the cut takes that much off.` : 'As a rule, at least as wide as the material is thick.'}>
            <NumberInput ariaLabel="Bridge width" value={s.width} onChange={(width) => width > 0 && s.patch({ width })} min={0.2} max={20} {...fine} />
          </Field>
          <Field label="Material" hint="Optional. With a material measured by the kerf tool, the bridges allow for its kerf.">
            <Select
              ariaLabel="Material"
              width={150}
              value={material ? material.id : ''}
              onChange={(materialId) => s.patch({ materialId })}
              options={[{ value: '', label: 'Not measured' }, ...materials.map((m) => ({ value: m.id, label: `${m.name}, ${mm(m.thickness)} mm` }))]}
            />
          </Field>
          {material && s.width < material.thickness && (
            <Note tone="warn">
              The bridges are narrower than the material is thick ({u.fmt(material.thickness, d)}). Such bridges snap or burn through easily.
            </Note>
          )}
          <Field label="Bridges for each island" hint="Two or more keep an island from twisting.">
            <Segmented
              ariaLabel="Bridges for each island"
              value={String(s.perIsland)}
              onChange={(n) => s.patch({ perIsland: Number(n) })}
              options={[
                { value: '1', label: '1' },
                { value: '2', label: '2' },
                { value: '3', label: '3' }
              ]}
            />
          </Field>
          <p className="m-0 text-[12px] leading-snug text-faint">
            In the picture: click a cut-out to put a bridge across it there, drag a bridge to move it, and click a bridge
            to take it away.
          </p>
          {byHand ? (
            <>
              <Note>The bridges were changed by hand. They stay as they are until the design changes.</Note>
              <Button small onClick={() => work.setByHand(null)}>
                <RotateCcw size={12} /> Place them automatically again
              </Button>
            </>
          ) : (
            <p className="m-0 text-[12px] text-faint">Placed automatically, where the cut around an island is narrowest.</p>
          )}
        </PanelSection>

        <PanelSection id="stencil-maker.sheet" title="3. Sheet">
          <Toggle checked={s.edge} onChange={(edge) => s.patch({ edge })} label="Cut the stencil out of the sheet" />
          {s.edge && (
            <>
              <Field label="Room around the design">
                <NumberInput ariaLabel="Room around the design" value={s.margin} onChange={(margin) => s.patch({ margin })} min={0} {...num} />
              </Field>
              <Field label="Corner radius">
                <NumberInput ariaLabel="Corner radius" value={s.radius} onChange={(radius) => s.patch({ radius })} min={0} {...num} />
              </Field>
            </>
          )}
        </PanelSection>

        <PanelSection id="stencil-maker.save" title="4. Check and save" problem={!!ok && ok.made.loose.length > 0}>
          <Field label="Warn when narrower than">
            <NumberInput ariaLabel="Warn when narrower than" value={s.minWidth} onChange={(minWidth) => s.patch({ minWidth })} min={0} {...fine} />
          </Field>
          {built && 'error' in built && <Note tone="bad">{built.error}</Note>}
          {ok && (
            <Stat
              label="Islands and bridges"
              value={`${ok.made.islands} ${ok.made.islands === 1 ? 'island' : 'islands'}, ${ok.made.bridges} ${ok.made.bridges === 1 ? 'bridge' : 'bridges'}`}
              sub={`Stencil ${u.num(ok.made.bounds.width, d)} × ${u.fmt(ok.made.bounds.height, d)}`}
            />
          )}
          {ok && ok.made.loose.length > 0 && (
            <Note tone="bad">
              {ok.made.loose.length === 1 ? 'One island is' : `${ok.made.loose.length} islands are`} not held and will fall out. {ok.made.loose.length === 1 ? 'It is' : 'They are'} marked
              in red: click the cut around {ok.made.loose.length === 1 ? 'it' : 'each'} to add a bridge.
            </Note>
          )}
          {ok && ok.made.single > 0 && (
            <Note tone="warn">{ok.made.single === 1 ? 'One island hangs' : `${ok.made.single} islands hang`} by a single bridge and can twist or lift.</Note>
          )}
          {ok && ok.made.thin.length > 0 && (
            <Note tone="warn">Some material between cut-outs is narrower than {u.fmt(s.minWidth, d)} and may break. It is marked in orange.</Note>
          )}
          {ok && ok.made.islands === 0 && <Note>Nothing here would fall out, so no bridges are needed. A click on a cut-out still adds one, to stiffen a long cut.</Note>}
          <Button full variant="primary" disabled={!ok} onClick={save}>
            <Download size={14} /> Save the stencil
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            Everything red is cut. The same file serves as a mask for paint, sandblasting or etching cream.
          </p>
          {message && (
            <p role="status" className={`m-0 text-[12px] ${message.tone === 'good' ? 'text-good' : 'text-bad'}`}>
              {message.text}
            </p>
          )}
        </PanelSection>
      </ToolPanel>

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        <div className="flex min-h-11 shrink-0 items-center gap-3 border-b border-line px-2 py-1.5">
          <PanelToggle side="left" />
          <span className="text-muted">The stencil</span>
        </div>
        <div className="min-h-0 flex-1">
          {ok ? (
            <FlatPreview
              group={ok.preview}
              bounds={ok.view}
              ariaLabel="The stencil"
              caption={`${u.num(ok.made.bounds.width, d)} × ${u.fmt(ok.made.bounds.height, d)}`}
              hint="Click a cut-out to add a bridge · drag a bridge to move it · click a bridge to remove it · scroll to zoom"
              onPick={pick}
              onGrab={grab}
              onDragTo={dragTo}
              onRelease={() => (dragged.current = null)}
              legend={
                <>
                  {ok.made.bridges > 0 && <LegendItem color={STENCIL_COLORS.bridge}>bridge</LegendItem>}
                  {ok.made.loose.length > 0 && <LegendItem color={STENCIL_COLORS.loose}>falls out</LegendItem>}
                  {ok.made.thin.length > 0 && <LegendItem color={STENCIL_COLORS.thin}>too thin</LegendItem>}
                </>
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">{built && 'error' in built ? built.error : waiting}</div>
          )}
        </div>
      </main>
    </div>
  )
}
