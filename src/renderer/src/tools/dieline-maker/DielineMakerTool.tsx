import { Download, FolderOpen, X } from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'
import { type Pt, type Subpath, lineSeg } from '../../core/bezier/cubic'
import { openDrawing } from '../../app/drawing'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { useAppUnits } from '../../app/units'
import { type BoxKind, type Dieline, type DielineOptions, type DielinePiece, type TuckEnds, fitsSheet, makeDieline } from '../../core/dieline/dieline'
import { BED_PRESETS, type BedPreset } from '../../core/jig/layout'
import { placeArtwork } from '../../core/shape/cutOutline'
import { fitLine, regionToCurves } from '../../core/shape/fitCurves'
import { transformGroup } from '../../core/svg/document'
import { CUT_COLOR, GUIDE_COLOR, SCORE_COLOR, cutStyle, guideStyle, scoreStyle } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { IDENTITY } from '../../core/svg/transform'
import type { FlatDoc, FlatGroup, FlatNode, Rect } from '../../core/svg/types'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select, Stat, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { useDielineLogo, useDielines } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
/** Kept free round a piece on its page and along the edges of the bed. */
const PAGE = 2
const BED_MARGIN = 5
/** Between the pieces in the picture. */
const SPACE = 15

const KINDS: Record<BoxKind, { label: string; about: string }> = {
  tuck: { label: 'Tuck end', about: 'Four walls glued at a tab, with a lid at each end whose tuck slides in, over dust flaps.' },
  pillow: { label: 'Pillow', about: 'Two curved walls whose ends fold in along curved scores: no glue but the one tab.' },
  gift: { label: 'Gift box', about: 'A tray and a lid that goes over it, their corner tabs glued inside the walls.' }
}

function mm(v: number): string {
  return String(+v.toFixed(2))
}

/** The logo fitted into its space, centred, engraved as drawn. */
function logoInto(doc: FlatDoc, space: Rect): FlatGroup | null {
  const placed = placeArtwork(doc, null)
  if (!placed) return null
  const k = Math.min(space.width / placed.width, space.height / placed.height)
  const dx = space.x + (space.width - placed.width * k) / 2
  const dy = space.y + (space.height - placed.height * k) / 2
  return transformGroup(placed.group, [k, 0, 0, k, dx, dy])
}

/** A piece drawn: the logo (or its space), the scores, then the outline cut last. */
function pieceNodes(p: DielinePiece, logo: FlatDoc | null, showSpace: boolean): FlatNode[] {
  const nodes: FlatNode[] = []
  if (p.logo) {
    const art = logo ? logoInto(logo, p.logo) : null
    if (art) nodes.push({ type: 'group', id: 'logo', label: 'Logo', children: art.children })
    else if (showSpace) {
      const r = p.logo
      nodes.push({
        type: 'group',
        id: 'logo-space',
        label: 'Logo space',
        children: [{ type: 'path', subpaths: [straight([{ x: r.x, y: r.y }, { x: r.x + r.width, y: r.y }, { x: r.x + r.width, y: r.y + r.height }, { x: r.x, y: r.y + r.height }], true)], style: guideStyle() }]
      })
    }
  }
  nodes.push({ type: 'group', id: 'score', label: 'Score', children: [{ type: 'path', subpaths: p.scores.map((s) => (s.length === 2 ? straight(s, false) : fitLine(s))), style: scoreStyle() }] })
  nodes.push({ type: 'group', id: 'cut', label: 'Cut', children: [{ type: 'path', subpaths: regionToCurves(p.cut), style: cutStyle() }] })
  return nodes
}

/** Straight lines through the points. */
function straight(pts: Pt[], closed: boolean): Subpath {
  return { start: pts[0], segs: pts.slice(1).map((p, i) => lineSeg(pts[i], p)).concat(closed ? [lineSeg(pts[pts.length - 1], pts[0])] : []), closed }
}

function moved(nodes: FlatNode[], dx: number, dy: number): FlatGroup {
  return transformGroup({ type: 'group', children: nodes }, [1, 0, 0, 1, dx, dy])
}

export function DielineMakerTool(): ReactNode {
  const s = useDielines()
  const logo = useDielineLogo()
  const u = useAppUnits()
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const bed = s.bed === 'custom' ? { width: s.sheetWidth, height: s.sheetHeight } : BED_PRESETS[s.bed].bed

  const options: DielineOptions = useMemo(
    () => ({
      kind: s.kind,
      length: s.kind === 'gift' ? s.giftLength : s.length,
      width: s.kind === 'gift' ? s.giftWidth : s.width,
      height: s.kind === 'gift' ? s.giftHeight : s.height,
      thickness: s.thickness,
      tuck: s.tuck,
      thumbNotch: s.thumbNotch,
      glueTab: s.glueTab,
      tuckLength: s.tuckLength,
      pillowWidth: s.pillowWidth,
      pillowLength: s.pillowLength,
      pillowDepth: s.pillowDepth,
      lidHeight: s.lidHeight,
      play: s.play,
      logo: s.logo ? { width: s.logoWidth, height: s.logoHeight } : null
    }),
    [s.kind, s.length, s.width, s.height, s.giftLength, s.giftWidth, s.giftHeight, s.thickness, s.tuck, s.thumbNotch, s.glueTab, s.tuckLength, s.pillowWidth, s.pillowLength, s.pillowDepth, s.lidHeight, s.play, s.logo, s.logoWidth, s.logoHeight]
  )
  const built = useMemo((): { box: Dieline } | { error: string } => {
    try {
      return { box: makeDieline(options) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [options])
  const box = 'box' in built ? built.box : null
  const error = 'error' in built ? built.error : null
  const tooBig = box ? box.pieces.filter((p) => !fitsSheet(p, bed, BED_MARGIN)) : []

  const picture = useMemo((): { group: FlatGroup; bounds: Rect } | null => {
    if (!box) return null
    const children: FlatNode[] = []
    let x = 0
    let top = Infinity
    let bottom = -Infinity
    for (const p of box.pieces) {
      children.push({ ...moved(pieceNodes(p, logo.logo?.doc ?? null, true), x - p.bounds.x, 0), id: undefined })
      x += p.bounds.width + SPACE
      top = Math.min(top, p.bounds.y)
      bottom = Math.max(bottom, p.bounds.y + p.bounds.height)
    }
    return { group: { type: 'group', children }, bounds: { x: 0, y: top, width: x - SPACE, height: bottom - top } }
  }, [box, logo.logo])

  const openLogo = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open the logo', filters: SVG_FILTER })
      if (!file) return
      logo.set(openDrawing(file))
      if (!s.logo) s.patch({ logo: true })
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const save = async (): Promise<void> => {
    if (!box) return
    setMessage(null)
    const files = box.pieces.map((p) => {
      const page = { width: p.bounds.width + 2 * PAGE, height: p.bounds.height + 2 * PAGE }
      return {
        name: `${p.name}.svg`,
        data: serializeSvg(moved(pieceNodes(p, logo.logo?.doc ?? null, false), PAGE - p.bounds.x, PAGE - p.bounds.y), {
          widthMm: page.width,
          heightMm: page.height,
          toCanvas: IDENTITY,
          dpi: LASER_DPI,
          title: p.name[0].toUpperCase() + p.name.slice(1),
          comment:
            `A ${KINDS[box.kind].label.toLowerCase()} box for ${mm(s.thickness)} mm card, ${mm(box.outside.length)} x ${mm(box.outside.width)} x ${mm(box.outside.height)} mm outside. ` +
            'Red is cut, blue is scored to fold' +
            (p.logo && logo.logo ? ', black is the logo to engrave.' : '.')
        })
      }
    })
    try {
      if (files.length === 1) {
        const name = await platform.saveFile({ title: 'Save the box', defaultName: files[0].name, filters: SVG_FILTER, data: files[0].data })
        if (name) setMessage({ tone: 'good', text: `Saved ${name}` })
        return
      }
      const folder = await platform.chooseFolder('Choose a folder for the files')
      if (!folder) return
      for (const f of files) await platform.writeToFolder(folder.id, f.name, f.data)
      setMessage({ tone: 'good', text: `Saved ${files.length} files in ${folder.name}` })
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 4 : 2, step: u.unit === 'in' ? 0.002 : 0.05 }
  const dd = u.unit === 'in' ? 2 : 1
  const gift = s.kind === 'gift'
  const size = (r: { width: number; height: number }): string => `${u.num(r.width, dd)} × ${u.fmt(r.height, dd)}`

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Box">
        <PanelSection id="dieline-maker.kind" title="1. The box">
          <Segmented ariaLabel="Kind of box" value={s.kind} onChange={(kind: BoxKind) => s.patch({ kind })} options={(Object.keys(KINDS) as BoxKind[]).map((k) => ({ value: k, label: KINDS[k].label }))} />
          <p className="m-0 text-[12.5px] leading-snug text-muted">{KINDS[s.kind].about}</p>
          {s.kind === 'pillow' ? (
            <>
              <Field label="Width" hint="Across the box.">
                <NumberInput ariaLabel="Pillow width" value={s.pillowWidth} onChange={(pillowWidth) => s.patch({ pillowWidth })} min={10} {...num} />
              </Field>
              <Field label="Length" hint="Along the box, to the ends of the curves.">
                <NumberInput ariaLabel="Pillow length" value={s.pillowLength} onChange={(pillowLength) => s.patch({ pillowLength })} min={20} {...num} />
              </Field>
              <Field label="Depth" hint="In the middle, about: card bends its own way, so make one and measure.">
                <NumberInput ariaLabel="Pillow depth" value={s.pillowDepth} onChange={(pillowDepth) => s.patch({ pillowDepth })} min={2} {...num} />
              </Field>
            </>
          ) : (
            <>
              <p className="m-0 text-[12px] text-faint">Inside sizes: what goes in.</p>
              <Field label="Length" hint="Across the front.">
                <NumberInput ariaLabel="Box length" value={gift ? s.giftLength : s.length} onChange={(v) => s.patch(gift ? { giftLength: v } : { length: v })} min={5} {...num} />
              </Field>
              <Field label="Width" hint="Front to back.">
                <NumberInput ariaLabel="Box width" value={gift ? s.giftWidth : s.width} onChange={(v) => s.patch(gift ? { giftWidth: v } : { width: v })} min={5} {...num} />
              </Field>
              <Field label="Height" hint={gift ? 'Of the tray.' : undefined}>
                <NumberInput ariaLabel="Box height" value={gift ? s.giftHeight : s.height} onChange={(v) => s.patch(gift ? { giftHeight: v } : { height: v })} min={5} {...num} />
              </Field>
            </>
          )}
          <Field label="Card" hint="Its thickness: each fold takes up about this much, so the walls are drawn larger by it.">
            <NumberInput ariaLabel="Card thickness" value={s.thickness} onChange={(thickness) => s.patch({ thickness })} min={0} max={2.9} {...fine} />
          </Field>
        </PanelSection>

        <PanelSection id="dieline-maker.closing" title="2. Closing">
          {s.kind === 'tuck' && (
            <>
              <Segmented
                ariaLabel="Tuck ends"
                value={s.tuck}
                onChange={(tuck: TuckEnds) => s.patch({ tuck })}
                options={[
                  { value: 'reverse', label: 'Reverse tuck', title: 'The top lid on the back, the bottom lid on the front' },
                  { value: 'straight', label: 'Straight tuck', title: 'Both lids on the back' }
                ]}
              />
              <Field label="Tuck" hint="How far each lid's tuck reaches down inside; 0 for a length that fits the box.">
                <NumberInput ariaLabel="Tuck length" value={s.tuckLength} onChange={(tuckLength) => s.patch({ tuckLength })} min={0} {...num} />
              </Field>
              <Toggle checked={s.thumbNotch} onChange={(thumbNotch) => s.patch({ thumbNotch })} label="A thumb notch to open the top" />
            </>
          )}
          {s.kind !== 'gift' && (
            <Field label="Glue tab" hint="Its width.">
              <NumberInput ariaLabel="Glue tab" value={s.glueTab} onChange={(glueTab) => s.patch({ glueTab })} min={3} {...num} />
            </Field>
          )}
          {s.kind === 'gift' && (
            <>
              <Field label="Lid height">
                <NumberInput ariaLabel="Lid height" value={s.lidHeight} onChange={(lidHeight) => s.patch({ lidHeight })} min={5} {...num} />
              </Field>
              <Field label="Room" hint="Between the lid and the tray, so the lid goes on easily.">
                <NumberInput ariaLabel="Lid room" value={s.play} onChange={(play) => s.patch({ play })} min={0} max={5} {...fine} />
              </Field>
            </>
          )}
        </PanelSection>

        <PanelSection id="dieline-maker.logo" title="3. Logo">
          <Toggle checked={s.logo} onChange={(on) => s.patch({ logo: on })} label={s.kind === 'gift' ? 'A logo space on the lid' : 'A logo space on the front'} />
          {s.logo && (
            <>
              <Field label="Width">
                <NumberInput ariaLabel="Logo width" value={s.logoWidth} onChange={(logoWidth) => s.patch({ logoWidth })} min={2} {...num} />
              </Field>
              <Field label="Height">
                <NumberInput ariaLabel="Logo height" value={s.logoHeight} onChange={(logoHeight) => s.patch({ logoHeight })} min={2} {...num} />
              </Field>
              <Button full onClick={() => void openLogo()}>
                <FolderOpen size={14} /> {logo.logo ? 'Open another logo…' : 'Open a logo…'}
              </Button>
              {logo.logo ? (
                <div className="flex items-center gap-2 text-[12px] text-muted">
                  <span className="min-w-0 flex-1 truncate">{logo.logo.name}, fitted into the space and engraved.</span>
                  <button type="button" aria-label="Take the logo away" className="text-faint hover:text-bad" onClick={() => logo.set(null)}>
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <p className="m-0 text-[12px] text-faint">Without a logo the space is only shown here, and left out of the file.</p>
              )}
            </>
          )}
        </PanelSection>
      </ToolPanel>

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-2 py-1.5">
          <PanelToggle side="left" />
          <span className="text-[12.5px] text-muted">{box ? `${KINDS[box.kind].label}, flat` : ''}</span>
          <div className="ml-auto">
            <PanelToggle side="right" />
          </div>
        </div>
        <div className="min-h-0 flex-1">
          {box && picture && (
            <FlatPreview
              group={picture.group}
              bounds={picture.bounds}
              ariaLabel="The box flat"
              caption={box.pieces.map((p) => size(p.bounds)).join(' and ')}
              legend={
                <>
                  <LegendItem color={CUT_COLOR}>cut</LegendItem>
                  <LegendItem color={SCORE_COLOR}>fold</LegendItem>
                  {s.logo && !logo.logo && <LegendItem color={GUIDE_COLOR}>logo space</LegendItem>}
                </>
              }
            />
          )}
          {error && <div className="flex h-full items-center justify-center px-8 text-center text-muted">{error}</div>}
        </div>
      </main>

      <ToolPanel side="right" label="Bed and save">
        <PanelSection id="dieline-maker.bed" title="4. Bed">
          <Field label="Bed" hint="Each piece is checked against it.">
            <Select
              ariaLabel="Bed"
              value={s.bed}
              onChange={(bedPreset: BedPreset) => s.patch({ bed: bedPreset })}
              options={[
                ...Object.entries(BED_PRESETS).map(([value, p]) => ({ value: value as BedPreset, label: `${p.label} (${p.bed.width} × ${p.bed.height} mm)` })),
                { value: 'custom' as BedPreset, label: 'Other size' }
              ]}
              width={210}
            />
          </Field>
          {s.bed === 'custom' && (
            <>
              <Field label="Bed width">
                <NumberInput ariaLabel="Bed width" value={s.sheetWidth} onChange={(sheetWidth) => s.patch({ sheetWidth })} min={20} {...num} />
              </Field>
              <Field label="Bed depth">
                <NumberInput ariaLabel="Bed depth" value={s.sheetHeight} onChange={(sheetHeight) => s.patch({ sheetHeight })} min={20} {...num} />
              </Field>
            </>
          )}
        </PanelSection>

        <PanelSection id="dieline-maker.save" title="5. Check and save" problem={!!error || tooBig.length > 0}>
          {error && <Note tone="bad">{error}</Note>}
          {box && (
            <div data-box className="flex flex-col gap-1">
              <Readout label="Outside" value={`${u.num(box.outside.length, dd)} × ${u.num(box.outside.width, dd)} × ${u.fmt(box.outside.height, dd)}`} title="Across, front to back, top to bottom, when folded" />
              {box.pieces.map((p) => (
                <Readout key={p.name} label={p.name[0].toUpperCase() + p.name.slice(1)} value={size(p.bounds)} />
              ))}
            </div>
          )}
          {tooBig.map((p) => (
            <Note key={p.name} tone="bad">
              The {p.name} does not fit the bed, either way round. Make the box smaller or choose a larger bed.
            </Note>
          ))}
          {box?.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          {box && <Stat label="Files" value={`${box.pieces.length}`} sub="One a piece, with its cuts, folds and logo." />}
          <Button full variant="primary" disabled={!box} onClick={() => void save()}>
            <Download size={14} /> {box && box.pieces.length > 1 ? `Save ${box.pieces.length} files…` : 'Save the box'}
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            Score the blue lines with low power so they fold without cutting through, then cut the red.
          </p>
          {message && (
            <p role="status" className={`m-0 text-[12px] ${message.tone === 'good' ? 'text-good' : 'text-bad'}`}>
              {message.text}
            </p>
          )}
        </PanelSection>
      </ToolPanel>
    </div>
  )
}
