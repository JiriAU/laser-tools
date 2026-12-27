import { Download } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useMaterials } from '../../app/materials'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { useAppUnits } from '../../app/units'
import { BED_PRESETS, type Bed, type BedPreset, type ItemShape, type JigFiles, type JigLayout, type JigOptions, jigFiles, layoutJig, resizeOutline } from '../../core/jig/layout'
import { CUT_COLOR, GUIDE_COLOR, SCORE_COLOR } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { IDENTITY } from '../../core/svg/transform'
import type { FlatGroup } from '../../core/svg/types'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select, Stat, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
// The drawing program is one setting for the whole app; it lives with the tumbler tool, where it was first needed.
import { DrawingProgram } from '../tapered-tumbler/panels/fields'
import { useSettings } from '../tapered-tumbler/store'
import { readJigOutline } from './outline'
import { useJig, useJigOutline } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]

function mm(v: number): string {
  return String(+v.toFixed(2))
}

function save(group: FlatGroup, bed: Bed, dpi: number, title: string, name: string, comment: string): Promise<string | null> {
  const svg = serializeSvg(group, { widthMm: bed.width, heightMm: bed.height, toCanvas: IDENTITY, dpi, title, comment })
  return platform.saveFile({ title: `Save ${title.toLowerCase()}`, defaultName: name, filters: SVG_FILTER, data: svg })
}

export function JigLayoutTool(): ReactNode {
  const j = useJig()
  const u = useAppUnits()
  const outline = useJigOutline()
  const designDpi = useSettings((s) => s.output.designDpi)
  const materials = useMaterials((s) => s.materials)
  const loadMaterials = useMaterials((s) => s.load)
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)

  useEffect(() => {
    void loadMaterials()
  }, [loadMaterials])

  const bed: Bed = j.bedPreset === 'custom' ? { width: j.bedW, height: j.bedH } : BED_PRESETS[j.bedPreset].bed
  const material = materials.find((m) => m.id === j.materialId) ?? null
  // Pockets have sides both ways, so the mean of the two kerfs is the fairest single figure.
  const kerf = material ? (material.kerfX + material.kerfY) / 2 : 0

  const item = useMemo((): ItemShape | null => {
    if (j.shape === 'circle') return { kind: 'circle', diameter: j.diameter }
    if (j.shape === 'rect') return { kind: 'rect', width: j.rectW, height: j.rectH, radius: j.rectRadius }
    return outline.outline
  }, [j.shape, j.diameter, j.rectW, j.rectH, j.rectRadius, outline.outline])

  const built = useMemo((): { options: JigOptions; layout: JigLayout; files: JigFiles } | { error: string } | null => {
    if (!item) return null
    const options: JigOptions = { bed, item, clearance: j.clearance, kerf, spacing: j.spacing, margin: j.margin, maxCount: j.limited ? j.count : null }
    try {
      const layout = layoutJig(options)
      return { options, layout, files: jigFiles(options, layout, j.numbered) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
    // bed is rebuilt every render; its two numbers stand for it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, bed.width, bed.height, j.clearance, kerf, j.spacing, j.margin, j.limited, j.count, j.numbered])
  const ok = built && !('error' in built) ? built : null

  const openOutline = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open the item outline', filters: SVG_FILTER })
      if (!file) return
      outline.open(file, readJigOutline(file))
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const run = (job: () => Promise<string | null>): void => {
    setMessage(null)
    job()
      .then((name) => name && setMessage({ tone: 'good', text: `Saved ${name}` }))
      .catch((e: unknown) => setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) }))
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 3 : 2, step: u.unit === 'in' ? 0.005 : 0.1 }
  const d = u.unit === 'in' ? 2 : 0
  const count = ok ? ok.layout.positions.length : 0
  const tag = ok ? `${count}x${mm(ok.layout.itemW)}x${mm(ok.layout.itemH)}mm` : ''
  const about = ok
    ? `${count} pockets for items ${mm(ok.layout.itemW)} x ${mm(ok.layout.itemH)} mm on a ${mm(bed.width)} x ${mm(bed.height)} mm bed. ` +
      'Red lines are cut, blue numbers are scored, green lines are guides and are not lasered.'
    : ''

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Bed, item and layout">
        <PanelSection id="jig-layout.bed" title="1. Bed">
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            For flat items made in batches. The jig is a sheet with a pocket for each item, so every item lies exactly
            where its artwork goes.
          </p>
          <Field label="Machine">
            <Select
              ariaLabel="Machine"
              value={j.bedPreset}
              onChange={(bedPreset: BedPreset) => j.patch({ bedPreset })}
              options={[
                ...Object.entries(BED_PRESETS).map(([value, p]) => ({ value: value as BedPreset, label: `${p.label} (${p.bed.width} × ${p.bed.height} mm)` })),
                { value: 'custom' as BedPreset, label: 'Other size' }
              ]}
              width={230}
            />
          </Field>
          {j.bedPreset === 'custom' && (
            <>
              <Field label="Bed width">
                <NumberInput value={j.bedW} onChange={(bedW) => j.patch({ bedW })} min={10} {...num} />
              </Field>
              <Field label="Bed depth">
                <NumberInput value={j.bedH} onChange={(bedH) => j.patch({ bedH })} min={10} {...num} />
              </Field>
            </>
          )}
        </PanelSection>

        <PanelSection id="jig-layout.item" title="2. Item">
          <Segmented
            full
            ariaLabel="Item shape"
            value={j.shape}
            onChange={(shape) => j.patch({ shape })}
            options={[
              { value: 'circle', label: 'Circle' },
              { value: 'rect', label: 'Rectangle' },
              { value: 'outline', label: 'Drawn outline' }
            ]}
          />
          {j.shape === 'circle' && (
            <Field label="Diameter">
              <NumberInput value={j.diameter} onChange={(diameter) => j.patch({ diameter })} min={1} {...num} />
            </Field>
          )}
          {j.shape === 'rect' && (
            <>
              <Field label="Width">
                <NumberInput value={j.rectW} onChange={(rectW) => j.patch({ rectW })} min={1} {...num} />
              </Field>
              <Field label="Height">
                <NumberInput value={j.rectH} onChange={(rectH) => j.patch({ rectH })} min={1} {...num} />
              </Field>
              <Field label="Corner radius">
                <NumberInput value={j.rectRadius} onChange={(rectRadius) => j.patch({ rectRadius })} min={0} {...num} />
              </Field>
            </>
          )}
          {j.shape === 'outline' && (
            <>
              <Button onClick={() => void openOutline()}>{outline.outline ? 'Open another outline…' : 'Open an SVG outline…'}</Button>
              {outline.outline ? (
                <>
                  <p className="m-0 truncate text-[12px] text-faint" title={outline.name ?? ''}>
                    {outline.name}
                  </p>
                  <Field label="Width" hint={`Height follows: ${u.fmt(outline.outline.height, u.unit === 'in' ? 3 : 1)}.`}>
                    <NumberInput
                      value={outline.outline.width}
                      onChange={(w) => {
                        const o = outline.outline
                        if (o && w > 0) outline.resize(resizeOutline(o, w) as typeof o)
                      }}
                      min={1}
                      {...num}
                    />
                  </Field>
                </>
              ) : (
                <p className="m-0 text-[12px] leading-snug text-faint">Draw the outline of the item at full size and save it as an SVG.</p>
              )}
            </>
          )}
          <Field label="Clearance" hint="Room around the item in its pocket, on every side, so it drops in.">
            <NumberInput value={j.clearance} onChange={(clearance) => j.patch({ clearance })} min={0} {...fine} />
          </Field>
          <Field
            label="Jig material"
            hint={
              material
                ? `Pockets are drawn ${u.fmt(kerf, u.unit === 'in' ? 4 : 2)} smaller to allow for the kerf.`
                : 'Pick a material measured with the kerf tool and the pockets allow for its kerf.'
            }
          >
            <Select
              ariaLabel="Jig material"
              value={material ? material.id : ''}
              onChange={(materialId) => j.patch({ materialId })}
              options={[{ value: '', label: 'Not measured' }, ...materials.map((m) => ({ value: m.id, label: `${m.name}, ${mm(m.thickness)} mm` }))]}
            />
          </Field>
        </PanelSection>

        <PanelSection id="jig-layout.layout" title="3. Layout">
          <Field label="Between pockets">
            <NumberInput value={j.spacing} onChange={(spacing) => j.patch({ spacing })} min={0} {...fine} />
          </Field>
          <Field label="Margin at the bed edges">
            <NumberInput value={j.margin} onChange={(margin) => j.patch({ margin })} min={0} {...num} />
          </Field>
          <Toggle checked={j.limited} onChange={(limited) => j.patch({ limited })} label="Only make a set number of pockets" />
          {j.limited && (
            <Field label="Pockets">
              <NumberInput value={j.count} onChange={(v) => j.patch({ count: Math.max(1, Math.round(v)) })} min={1} decimals={0} />
            </Field>
          )}
          <Toggle checked={j.numbered} onChange={(numbered) => j.patch({ numbered })} label="Number the pockets" />
          {built && 'error' in built && <Note tone="bad">{built.error}</Note>}
          {ok?.layout.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          {ok && (
            <Stat
              label="Fits"
              value={`${count} ${count === 1 ? 'item' : 'items'}`}
              sub={`${ok.layout.cols} across × ${ok.layout.rows} down, each ${u.num(ok.layout.itemW, d)} × ${u.fmt(ok.layout.itemH, d)}`}
            />
          )}
        </PanelSection>

        <PanelSection id="jig-layout.save" title="4. Save">
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            Every file is the size of the bed. Place it at the top-left corner of the bed in xTool Studio, and do not
            move the jig between cutting it and engraving the items.
          </p>
          <Button full variant="primary" disabled={!ok} onClick={() => ok && run(() => save(ok.files.combined, bed, LASER_DPI, 'Jig and positions', `jig-and-positions-${tag}.svg`, about))}>
            <Download size={14} /> Save jig and positions in one file
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            The surest way: cut the red pockets, then place your designs on the green outlines in xTool Studio and set
            the green layer to be ignored.
          </p>
          <Button full disabled={!ok} onClick={() => ok && run(() => save(ok.files.jig, bed, LASER_DPI, 'Jig', `jig-${tag}.svg`, about))}>
            <Download size={14} /> Save the jig only
          </Button>
          <DrawingProgram />
          <Button full disabled={!ok} onClick={() => ok && run(() => save(ok.files.template, bed, designDpi, 'Artwork template', `jig-artwork-template-${tag}.svg`, about))}>
            <Download size={14} /> Save the artwork template
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            For drawing the artwork in your drawing program: the bed with every item position marked. Keep the page
            size when you export, so the artwork lands on the pockets.
          </p>
          {message && <p className={`m-0 text-[12px] ${message.tone === 'good' ? 'text-good' : 'text-bad'}`}>{message.text}</p>}
          {ok && (
            <div className="flex flex-col gap-1 border-t border-line pt-2.5">
              <Readout label="Pocket, as cut" value={`${u.num(ok.layout.itemW + 2 * ok.layout.grow, u.unit === 'in' ? 3 : 1)} × ${u.fmt(ok.layout.itemH + 2 * ok.layout.grow, u.unit === 'in' ? 3 : 1)}`} />
            </div>
          )}
        </PanelSection>
      </ToolPanel>

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        <div className="flex min-h-11 shrink-0 items-center gap-3 border-b border-line px-2 py-1.5">
          <PanelToggle side="left" />
          <span className="text-muted">The bed from above</span>
        </div>
        <div className="min-h-0 flex-1">
          {ok ? (
            <FlatPreview
              group={ok.files.combined}
              bounds={{ x: 0, y: 0, width: bed.width, height: bed.height }}
              ariaLabel="Jig layout on the bed"
              caption={`Bed ${u.num(bed.width, d)} × ${u.fmt(bed.height, d)}`}
              legend={
                <>
                  <LegendItem color={CUT_COLOR}>cut</LegendItem>
                  <LegendItem color={SCORE_COLOR}>score</LegendItem>
                  <LegendItem color={GUIDE_COLOR}>guide, not lasered</LegendItem>
                </>
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">
              {built && 'error' in built ? built.error : 'Open an SVG outline of the item to see the layout.'}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
