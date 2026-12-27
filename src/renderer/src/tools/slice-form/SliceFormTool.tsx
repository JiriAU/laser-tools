import { Download, FolderOpen } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useMaterials } from '../../app/materials'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { useAppUnits } from '../../app/units'
import { keep, useBackground } from '../../background/client'
import type { SliceFormJob } from '../../background/jobs'
import { BED_PRESETS, type BedPreset } from '../../core/jig/layout'
import { type BuiltIn, parseStl } from '../../core/sliceform/mesh'
import { assembleSlices } from '../../core/sliceform/sliceform'
import { CUT_COLOR, SCORE_COLOR } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { IDENTITY } from '../../core/svg/transform'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select, Stat, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { Crate3D } from '../crate-maker/Crate3D'
import { useSliceForm, useSliceModel } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
const STL_FILTER = [{ name: '3D model (STL)', extensions: ['stl'] }]
/** Kept free along the edges of a sheet, and between two parts. */
const MARGIN = 5
const GAP = 4

const SHAPES: Record<BuiltIn | 'file', string> = { sphere: 'Sphere', egg: 'Egg', heart: 'Heart', torus: 'Ring', file: 'From a file' }

function mm(v: number): string {
  return String(+v.toFixed(2))
}

export function SliceFormTool(): ReactNode {
  const s = useSliceForm()
  const u = useAppUnits()
  const model = useSliceModel()
  const materials = useMaterials((m) => m.materials)
  const loadMaterials = useMaterials((m) => m.load)
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)

  useEffect(() => {
    void loadMaterials()
  }, [loadMaterials])

  const material = materials.find((m) => m.id === s.materialId) ?? null
  const thickness = material ? material.thickness : s.thickness
  const kerf = material ? (material.kerfX + material.kerfY) / 2 : s.kerf
  const sheet = s.bed === 'custom' ? { width: s.sheetWidth, height: s.sheetHeight } : BED_PRESETS[s.bed].bed
  const fromFile = s.shape === 'file'
  const mesh = fromFile ? (model.model?.mesh ?? null) : null

  // slicing a large model takes a moment: it is done in the background
  const job = useMemo((): SliceFormJob | null => {
    if (fromFile && !mesh) return null
    return {
      builtIn: fromFile ? null : (s.shape as BuiltIn),
      mesh: mesh ? keep(mesh) : null,
      yUp: s.yUp,
      size: s.size,
      across: s.across,
      along: s.along,
      material: { thickness, kerf },
      fit: s.fit,
      sheet: { width: sheet.width, height: sheet.height, margin: MARGIN, gap: GAP }
    }
  }, [fromFile, mesh, s.shape, s.yUp, s.size, s.across, s.along, thickness, kerf, s.fit, sheet.width, sheet.height])
  const worked = useBackground('sliceForm', job)
  const form = job ? (worked.value?.form ?? null) : null
  const laid = job ? (worked.value?.sheets ?? null) : null
  const sheets = laid && 'made' in laid ? laid : null
  const error = job ? (worked.error ?? (laid && 'error' in laid ? laid.error : null)) : null
  const placed = useMemo(() => (form ? assembleSlices(form, s.apart ? form.size[2] * 0.6 : 0) : []), [form, s.apart])

  const open = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open a 3D model', filters: STL_FILTER })
      if (!file) return
      model.set({ name: file.name, mesh: parseStl(file.bytes), source: file })
      s.patch({ shape: 'file' })
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const save = async (): Promise<void> => {
    if (!form || !sheets) return
    setMessage(null)
    const many = sheets.made.sheets.length
    const what = fromFile ? (model.model?.name ?? 'the model') : SHAPES[s.shape].toLowerCase()
    const files = sheets.made.sheets.map((sh, k) => ({
      name: many === 1 ? 'slice form.svg' : `slice form ${k + 1} of ${many}.svg`,
      data: serializeSvg(sh.group, {
        widthMm: sh.page.width,
        heightMm: sh.page.height,
        toCanvas: IDENTITY,
        dpi: LASER_DPI,
        title: many > 1 ? `Slice form, sheet ${k + 1} of ${many}` : 'Slice form',
        comment:
          `Slices of ${what}, ${mm(form.size[0])} x ${mm(form.size[1])} x ${mm(form.size[2])} mm, from material ${mm(thickness)} mm thick: ` +
          `${s.across} A slices and ${s.along} b slices. On this sheet: ${sh.parts.map((p) => p.name).join(', ')}. ` +
          'Score the blue numbers, then cut the red. The b slices go on from above, over the A slices.'
      })
    }))
    try {
      if (files.length === 1) {
        const name = await platform.saveFile({ title: 'Save the slices', defaultName: files[0].name, filters: SVG_FILTER, data: files[0].data })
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
  const small = (v: number): string => `${+(v * u.factor).toFixed(u.unit === 'in' ? 4 : 2)} ${u.unit}`

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Slice form">
        <PanelSection id="slice-form.shape" title="1. The shape">
          <Select
            ariaLabel="Shape"
            width={190}
            value={s.shape}
            onChange={(shape: BuiltIn | 'file') => s.patch({ shape })}
            options={(Object.keys(SHAPES) as (BuiltIn | 'file')[]).map((value) => ({ value, label: SHAPES[value] }))}
          />
          {fromFile && (
            <>
              <Button full onClick={() => void open()}>
                <FolderOpen size={14} /> {model.model ? 'Open another model…' : 'Open a 3D model…'}
              </Button>
              {model.model ? (
                <p className="m-0 text-[12.5px] leading-snug text-muted">
                  {model.model.name}, {Math.round(model.model.mesh.positions.length / 9).toLocaleString()} triangles.
                </p>
              ) : (
                <p className="m-0 text-[12.5px] leading-snug text-muted">An STL file, as 3D printing sites and programs save. The model has to be closed, with no holes in its surface.</p>
              )}
              <Toggle checked={s.yUp} onChange={(yUp) => s.patch({ yUp })} label="Its y is up (it lies on its back)" />
            </>
          )}
          <Field label="Size" hint="The model's largest size.">
            <NumberInput ariaLabel="Model size" value={s.size} onChange={(size) => s.patch({ size })} min={20} {...num} />
          </Field>
        </PanelSection>

        <PanelSection id="slice-form.slices" title="2. Slices">
          <Field label="A slices" hint="Across the model, from left to right.">
            <NumberInput ariaLabel="A slices" value={s.across} onChange={(v) => s.patch({ across: Math.round(v) })} min={1} max={40} step={1} decimals={0} />
          </Field>
          <Field label="b slices" hint="From front to back. They go on from above.">
            <NumberInput ariaLabel="b slices" value={s.along} onChange={(v) => s.patch({ along: Math.round(v) })} min={1} max={40} step={1} decimals={0} />
          </Field>
        </PanelSection>

        <PanelSection id="slice-form.material" title="3. Material">
          <Field label="Material" hint="A material measured with the kerf tool brings its thickness and kerf.">
            <Select
              ariaLabel="Material"
              width={150}
              value={material ? material.id : ''}
              onChange={(materialId) => s.patch({ materialId })}
              options={[{ value: '', label: 'Typed in' }, ...materials.map((m) => ({ value: m.id, label: `${m.name}, ${mm(m.thickness)} mm` }))]}
            />
          </Field>
          {material ? (
            <p className="m-0 text-[12px] text-faint">
              {u.fmt(material.thickness, dd)} thick, kerf {small(kerf)}, as measured.
            </p>
          ) : (
            <>
              <Field label="Thickness" hint="Measure it: the slots are made this wide.">
                <NumberInput ariaLabel="Material thickness" value={s.thickness} onChange={(v) => s.patch({ thickness: v })} min={0.5} {...fine} />
              </Field>
              <Field label="Kerf" hint="How much the laser burns away along a cut.">
                <NumberInput ariaLabel="Kerf" value={s.kerf} onChange={(v) => s.patch({ kerf: v })} min={0} max={2} {...fine} />
              </Field>
            </>
          )}
          <Field label="Fit" hint="0 makes the slots snug. A little more makes them looser; less than 0 tighter.">
            <NumberInput ariaLabel="Fit" value={s.fit} onChange={(fit) => s.patch({ fit })} min={-1} max={1} {...fine} />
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
              { value: '3d', label: '3D', title: 'The slices put together' },
              { value: 'sheets', label: 'Sheets', title: 'The slices to cut, on sheets' }
            ]}
          />
          {s.view === '3d' && (
            <Segmented
              ariaLabel="Parts"
              value={s.apart ? 'apart' : 'together'}
              onChange={(v) => s.patch({ apart: v === 'apart' })}
              options={[
                { value: 'together', label: 'Together' },
                { value: 'apart', label: 'Apart', title: 'The b slices lifted, to show how they go on' }
              ]}
            />
          )}
          {worked.busy && <span className="text-[12px] text-faint">Slicing…</span>}
          <div className="ml-auto">
            <PanelToggle side="right" />
          </div>
        </div>
        <div className="min-h-0 flex-1">
          {form && s.view === '3d' && <Crate3D panels={placed} thickness={form.thickness} label="The slice form in 3D" />}
          {form && s.view === 'sheets' && sheets && (
            <FlatPreview
              group={sheets.preview.group}
              bounds={sheets.preview.bounds}
              paper="#d5d9df"
              ariaLabel="The slices on sheets"
              caption={`${sheets.made.sheets.length} ${sheets.made.sheets.length === 1 ? 'sheet' : 'sheets'} of ${u.num(sheet.width, dd)} × ${u.fmt(sheet.height, dd)}`}
              legend={
                <>
                  <LegendItem color={SCORE_COLOR}>numbers</LegendItem>
                  <LegendItem color={CUT_COLOR}>cut</LegendItem>
                </>
              }
            />
          )}
          {!job && <div className="flex h-full items-center justify-center px-8 text-center text-muted">Open a 3D model to slice, or choose a shape made in the tool.</div>}
          {error && (!form || s.view === 'sheets') && <div className="flex h-full items-center justify-center px-8 text-center text-muted">{error}</div>}
        </div>
      </main>

      <ToolPanel side="right" label="Sheets and save">
        <PanelSection id="slice-form.sheets" title="4. Sheets">
          <Field label="Sheet" hint="The slices are laid out on sheets this size, one file a sheet.">
            <Select
              ariaLabel="Sheet"
              value={s.bed}
              onChange={(bed: BedPreset) => s.patch({ bed })}
              options={[
                ...Object.entries(BED_PRESETS).map(([value, p]) => ({ value: value as BedPreset, label: `${p.label} (${p.bed.width} × ${p.bed.height} mm)` })),
                { value: 'custom' as BedPreset, label: 'Other size' }
              ]}
              width={210}
            />
          </Field>
          {s.bed === 'custom' && (
            <>
              <Field label="Sheet width">
                <NumberInput ariaLabel="Sheet width" value={s.sheetWidth} onChange={(sheetWidth) => s.patch({ sheetWidth })} min={20} {...num} />
              </Field>
              <Field label="Sheet depth">
                <NumberInput ariaLabel="Sheet depth" value={s.sheetHeight} onChange={(sheetHeight) => s.patch({ sheetHeight })} min={20} {...num} />
              </Field>
            </>
          )}
        </PanelSection>

        <PanelSection id="slice-form.save" title="5. Check and save" problem={!!error}>
          {error && <Note tone="bad">{error}</Note>}
          {form && (
            <div data-slice-form className="flex flex-col gap-1">
              <Readout label="Model" value={`${u.num(form.size[0], dd)} × ${u.num(form.size[1], dd)} × ${u.fmt(form.size[2], dd)}`} />
              <Readout label="Slices" value={`${form.slices.length}`} />
            </div>
          )}
          {form?.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          {sheets && <Stat label="Sheets" value={`${sheets.made.sheets.length}`} sub={`The slices take ${Math.round(sheets.made.used * 100)}% of them.`} />}
          <Button full variant="primary" disabled={!sheets || worked.busy} onClick={() => void save()}>
            <Download size={14} /> {sheets && sheets.made.sheets.length > 1 ? `Save ${sheets.made.sheets.length} files…` : 'Save the slices'}
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            Each slice is numbered: A1 is the leftmost of the slices across, b1 the frontmost of the others. Stand the A slices in a row, slots up, then push the b slices down over them.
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
