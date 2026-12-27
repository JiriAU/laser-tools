import { Download, FolderOpen } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useMaterials } from '../../app/materials'
import { openDrawing } from '../../app/drawing'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { useAppUnits } from '../../app/units'
import { BED_PRESETS, type BedPreset } from '../../core/jig/layout'
import { type Ornament, type OrnamentShape, assembleOrnament, builtInShape, makeOrnament } from '../../core/ornament/ornament'
import { placeArtwork } from '../../core/shape/cutOutline'
import { regionToCurves } from '../../core/shape/fitCurves'
import { type Region, grow, piecesOf, regionOfArtwork, unite, withoutHoles } from '../../core/shape/region'
import { transformGroup } from '../../core/svg/document'
import { CUT_COLOR, cutStyle } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import type { FlatGroup, FlatNode } from '../../core/svg/types'
import { errorText, platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { Crate3D } from '../crate-maker/Crate3D'
import { readOrnamentArt } from './art'
import { useOrnament, useOrnamentArt } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
const PAGE = 2
const GAP = 4
const BED_MARGIN = 5

const SHAPES: { value: OrnamentShape | 'artwork'; label: string }[] = [
  { value: 'tree', label: 'Tree' },
  { value: 'star', label: 'Star' },
  { value: 'bauble', label: 'Bauble' },
  { value: 'heart', label: 'Heart' },
  { value: 'artwork', label: 'Artwork' }
]

function mm(v: number): string {
  return String(+v.toFixed(2))
}

/** Both pieces side by side, `copies` pairs in rows across the bed: the engraving, then the cuts. */
function layout(orn: Ornament, art: FlatGroup | null, copies: number, bedWidth: number): { group: FlatGroup; width: number; height: number; fits: number } {
  const b = orn.bounds
  const pairW = 2 * b.width + GAP
  const perRow = Math.max(1, Math.floor((bedWidth - 2 * BED_MARGIN + GAP) / (pairW + GAP)))
  const engrave: FlatNode[] = []
  const cuts: FlatNode[] = []
  for (let c = 0; c < copies; c++) {
    const row = Math.floor(c / perRow)
    const col = c % perRow
    orn.pieces.forEach((p, k) => {
      const dx = col * (pairW + GAP) + k * (b.width + GAP) - b.x
      const dy = row * (b.height + GAP) - b.y
      if (art) engrave.push(transformGroup(art, [1, 0, 0, 1, dx, dy]))
      cuts.push({ type: 'path', subpaths: regionToCurves(p.cut.map((ring) => ring.map((q) => ({ x: q.x + dx, y: q.y + dy })))), style: cutStyle() })
    })
  }
  const rows = Math.ceil(copies / perRow)
  const children: FlatNode[] = []
  if (engrave.length) children.push({ type: 'group', id: 'engrave', label: 'Artwork', children: engrave })
  children.push({ type: 'group', id: 'cut', label: 'Cut', children: cuts })
  return { group: { type: 'group', children }, width: Math.min(copies, perRow) * (pairW + GAP) - GAP, height: rows * (b.height + GAP) - GAP, fits: perRow }
}

export function OrnamentMakerTool(): ReactNode {
  const s = useOrnament()
  const held = useOrnamentArt()
  const u = useAppUnits()
  const materials = useMaterials((m) => m.materials)
  const loadMaterials = useMaterials((m) => m.load)
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  useEffect(() => {
    void loadMaterials()
  }, [loadMaterials])

  const material = materials.find((m) => m.id === s.materialId) ?? null
  const kerf = material ? (material.kerfX + material.kerfY) / 2 : s.kerf
  const thickness = material ? material.thickness : s.thickness
  const bed = s.bed === 'custom' ? { width: s.sheetWidth, height: s.sheetHeight } : BED_PRESETS[s.bed].bed

  // the outline to slot, and the artwork engraved on it
  const source = useMemo((): { outline: Region; art: FlatGroup | null } | { error: string } | null => {
    if (s.shape !== 'artwork') return { outline: builtInShape(s.shape, s.height), art: null }
    if (!held.art) return null
    const placed = placeArtwork(held.art.doc, null)
    if (!placed) return { error: 'Nothing is drawn in that file.' }
    const k = s.height / placed.height
    const art = transformGroup(placed.group, [k, 0, 0, k, 0, 0])
    let outline = withoutHoles(unite(regionOfArtwork(art)))
    if (s.room > 0) outline = withoutHoles(grow(outline, s.room))
    if (piecesOf(outline).length > 1) return { error: 'The artwork is in several parts: give it more room round it, so they join into one shape.' }
    return { outline, art }
  }, [s.shape, s.height, s.room, held.art])

  const built = useMemo((): { orn: Ornament } | { error: string } | null => {
    if (!source) return null
    if ('error' in source) return source
    try {
      return { orn: makeOrnament(source.outline, { thickness, kerf, fit: s.fit, hanger: s.hanger, hole: s.hole, wall: Math.max(2, thickness) }) }
    } catch (e) {
      return { error: errorText(e) }
    }
  }, [source, thickness, kerf, s.fit, s.hanger, s.hole])
  const orn = built && 'orn' in built ? built.orn : null
  const error = built && 'error' in built ? built.error : null
  const art = source && 'art' in source && s.engrave ? source.art : null
  const laid = useMemo(() => (orn ? layout(orn, art, Math.max(1, Math.round(s.copies)), bed.width) : null), [orn, art, s.copies, bed.width])
  const fits = laid ? laid.width + 2 * BED_MARGIN <= bed.width && laid.height + 2 * BED_MARGIN <= bed.height : true
  const placed = useMemo(() => (orn ? assembleOrnament(orn, thickness) : []), [orn, thickness])

  const openArt = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open the artwork', filters: SVG_FILTER })
      if (!file) return
      held.set(openDrawing(file, readOrnamentArt))
      s.patch({ shape: 'artwork' })
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    }
  }

  const save = async (): Promise<void> => {
    if (!orn || !laid) return
    setMessage(null)
    try {
      const name = s.shape === 'artwork' ? `ornament ${held.art?.name.replace(/\.svg$/i, '') ?? ''}`.trim() : `${s.shape} ornament`
      const data = serializeSvg(laid.group, {
        widthMm: laid.width + 2 * PAGE,
        heightMm: laid.height + 2 * PAGE,
        toCanvas: [1, 0, 0, 1, PAGE, PAGE],
        dpi: LASER_DPI,
        title: name,
        comment:
          `Cross-slot ornament ${mm(orn.bounds.height)} mm tall for ${mm(thickness)} mm material: slots ${mm(thickness + s.fit)} mm wide after a kerf of ${mm(kerf)} mm. ` +
          'The left piece of each pair is slotted from the top, the right one from the bottom: slide them together at right angles.'
      })
      const saved = await platform.saveFile({ title: 'Save the ornament', defaultName: `${name}.svg`, filters: SVG_FILTER, data })
      if (saved) setMessage({ tone: 'good', text: `Saved ${saved}` })
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 4 : 2, step: u.unit === 'in' ? 0.002 : 0.05 }
  const dd = u.unit === 'in' ? 2 : 1

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Ornament">
        <PanelSection id="ornament-maker.shape" title="1. Shape">
          <Segmented ariaLabel="Shape" value={s.shape} onChange={(shape: OrnamentShape | 'artwork') => s.patch({ shape })} options={SHAPES} />
          {s.shape === 'artwork' && (
            <>
              <Button full onClick={() => void openArt()}>
                <FolderOpen size={14} /> {held.art ? 'Open other artwork…' : 'Open artwork…'}
              </Button>
              {held.art && <p className="m-0 text-[12px] text-muted">{held.art.name}</p>}
              <Field label="Room round it" hint="Cut this far outside the artwork; 0 cuts on its own outline.">
                <NumberInput ariaLabel="Room round it" value={s.room} onChange={(room) => s.patch({ room })} min={0} max={30} {...num} />
              </Field>
              <Toggle checked={s.engrave} onChange={(engrave) => s.patch({ engrave })} label="Engrave the artwork on both pieces" />
            </>
          )}
          <Field label="Height">
            <NumberInput ariaLabel="Ornament height" value={s.height} onChange={(height) => s.patch({ height })} min={20} max={400} {...num} />
          </Field>
          <Toggle checked={s.hanger} onChange={(hanger) => s.patch({ hanger })} label="A tab with a hole to hang it by" />
          {s.hanger && (
            <Field label="Hole">
              <NumberInput ariaLabel="Hanger hole" value={s.hole} onChange={(hole) => s.patch({ hole })} min={1} max={10} {...fine} />
            </Field>
          )}
        </PanelSection>

        <PanelSection id="ornament-maker.material" title="2. Material">
          <Field label="Material" hint="A measured material brings its thickness and kerf.">
            <Select
              ariaLabel="Material"
              width={150}
              value={material ? material.id : ''}
              onChange={(materialId) => s.patch({ materialId })}
              options={[{ value: '', label: 'Typed in' }, ...materials.map((m) => ({ value: m.id, label: `${m.name}, ${mm(m.thickness)} mm` }))]}
            />
          </Field>
          {!material && (
            <>
              <Field label="Thickness" hint="Measure it: the slots are made to it.">
                <NumberInput ariaLabel="Thickness" value={s.thickness} onChange={(t) => s.patch({ thickness: t })} min={0.5} max={20} {...fine} />
              </Field>
              <Field label="Kerf">
                <NumberInput ariaLabel="Kerf" value={s.kerf} onChange={(v) => s.patch({ kerf: v })} min={0} max={2} {...fine} />
              </Field>
            </>
          )}
          <Field label="Fit" hint="Play in the slots; below 0 for a press fit.">
            <NumberInput ariaLabel="Fit" value={s.fit} onChange={(fit) => s.patch({ fit })} min={-0.5} max={1} {...fine} />
          </Field>
        </PanelSection>
      </ToolPanel>

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-2 py-1.5">
          <PanelToggle side="left" />
          <Segmented
            ariaLabel="Show"
            value={s.view}
            onChange={(view) => s.patch({ view })}
            options={[
              { value: 'flat', label: 'Pieces' },
              { value: '3d', label: '3D' }
            ]}
          />
          <div className="ml-auto">
            <PanelToggle side="right" />
          </div>
        </div>
        <div className="min-h-0 flex-1">
          {orn && laid && s.view === 'flat' && (
            <FlatPreview
              group={laid.group}
              bounds={{ x: 0, y: 0, width: laid.width, height: laid.height }}
              ariaLabel="The ornament's pieces"
              caption={`${u.num(laid.width, dd)} × ${u.fmt(laid.height, dd)}`}
              legend={<LegendItem color={CUT_COLOR}>cut</LegendItem>}
            />
          )}
          {orn && s.view === '3d' && <Crate3D panels={placed} thickness={thickness} label="The ornament in 3D" />}
          {s.shape === 'artwork' && !held.art && <div className="flex h-full items-center justify-center px-8 text-center text-muted">Open an SVG file with the artwork.</div>}
          {error && <div className="flex h-full items-center justify-center px-8 text-center text-muted">{error}</div>}
        </div>
      </main>

      <ToolPanel side="right" label="Check and save">
        <PanelSection id="ornament-maker.save" title="3. Check and save" problem={!!error || !fits}>
          {error && <Note tone="bad">{error}</Note>}
          {orn && (
            <div data-ornament className="flex flex-col gap-1">
              <Readout label="Each piece" value={`${u.num(orn.bounds.width, dd)} × ${u.fmt(orn.bounds.height, dd)}`} />
              <Readout label="Slots" value={`${u.fmt(thickness + s.fit, 2)} wide, to the middle`} />
              <Readout label="Stands" value={orn.foot > orn.bounds.width * 0.15 ? 'on its own' : 'no: hang it'} />
            </div>
          )}
          {orn?.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          <Field label="Copies" hint={laid ? `Pairs in one file; ${laid.fits} fit across the bed.` : undefined}>
            <NumberInput ariaLabel="Copies" value={s.copies} onChange={(v) => s.patch({ copies: Math.round(v) })} min={1} max={60} step={1} decimals={0} />
          </Field>
          <Field label="Bed">
            <Select
              ariaLabel="Bed"
              value={s.bed}
              onChange={(v: BedPreset) => s.patch({ bed: v })}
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
          {!fits && <Note tone="bad">The copies do not fit the bed: make fewer.</Note>}
          <Button full variant="primary" disabled={!orn} onClick={() => void save()}>
            <Download size={14} /> Save the ornament
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">Cut a test pair first: if the slots are tight, raise the fit a little; if loose, lower it.</p>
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
