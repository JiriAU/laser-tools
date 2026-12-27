import { Download, Trash2 } from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { useAppUnits } from '../../app/units'
import { keep, useBackground } from '../../background/client'
import type { NestJob } from '../../background/jobs'
import { sheetsPreview } from '../../core/crate/sheets'
import type { NestTurns } from '../../core/nest/nest'
import { regionArea, regionBounds } from '../../core/shape/region'
import { CUT_COLOR } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { IDENTITY } from '../../core/svg/transform'
import { errorText, platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Select, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { readParts, readSampleParts } from './parts'
import { useNestParts, useNestSettings } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]

const TURNS: { value: NestTurns; label: string }[] = [
  { value: 'none', label: 'Never (keeps the grain)' },
  { value: 'half', label: 'Half way round' },
  { value: 'quarter', label: 'By quarters' },
  { value: 'eighth', label: 'By eighths (45°)' },
  { value: 'fine', label: 'Every 15°' }
]

function mm(v: number): string {
  return String(+v.toFixed(2))
}

/** Names for the files: one when there is a single sheet, numbered when there are more. */
function fileNames(sheets: number): string[] {
  if (sheets <= 1) return ['nested parts.svg']
  const digits = String(sheets).length
  return Array.from({ length: sheets }, (_, i) => `nested sheet ${String(i + 1).padStart(digits, '0')} of ${sheets}.svg`)
}

export function SheetNestingTool(): ReactNode {
  const s = useNestSettings()
  const store = useNestParts()
  const u = useAppUnits()
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)

  // the shapes are sent to the worker once; a change of count alone does not send them again
  const ids = store.parts.map((p) => p.id).join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shapes = useMemo(() => keep(store.parts.map(({ name, outline, art }) => ({ name, outline, art }))), [ids])
  const job = useMemo((): NestJob | null => {
    if (store.parts.length === 0) return null
    const { width, height, margin, gap, turns, inHoles } = s
    return { parts: shapes, counts: store.parts.map((p) => p.count), options: { width, height, margin, gap, turns, inHoles, cell: 0 } }
  }, [shapes, store.parts, s.width, s.height, s.margin, s.gap, s.turns, s.inHoles])
  const worked = useBackground('nest', job)
  const made = job ? worked.value : null
  const preview = useMemo(() => (made && made.sheets.length > 0 ? sheetsPreview(made) : null), [made])
  const total = store.parts.reduce((a, p) => a + p.count, 0)

  const load = async (files: { name: string; bytes: Uint8Array }[]): Promise<void> => {
    const found: ReturnType<typeof readParts> = []
    const empty: string[] = []
    for (const file of files) {
      const parts = readParts(file, s.separate)
      if (parts.length === 0) empty.push(file.name)
      found.push(...parts)
    }
    store.add(found)
    if (empty.length) setMessage({ tone: 'bad', text: `Nothing to cut was found in ${empty.join(', ')}. Text has to be converted to outlines first.` })
  }

  const open = async (): Promise<void> => {
    setMessage(null)
    try {
      await load(await platform.openFiles({ title: 'Open parts', filters: SVG_FILTER }))
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    }
  }

  const save = async (): Promise<void> => {
    if (!made) return
    setMessage(null)
    const names = fileNames(made.sheets.length)
    const files = made.sheets.map((sh, k) => ({
      name: names[k],
      data: serializeSvg(sh.group, {
        widthMm: sh.page.width,
        heightMm: sh.page.height,
        toCanvas: IDENTITY,
        dpi: LASER_DPI,
        title: made.sheets.length > 1 ? `Nested parts, sheet ${k + 1} of ${made.sheets.length}` : 'Nested parts',
        comment:
          `Laser Tools - sheet nesting on ${mm(sh.page.width)} x ${mm(sh.page.height)} mm, ${mm(s.gap)} mm between parts, ${mm(s.margin)} mm margin. ` +
          `On this sheet: ${sh.parts.map((p) => `${p.count} x ${p.name}`).join(', ')}.`
      })
    }))
    try {
      if (files.length === 1) {
        const name = await platform.saveFile({ title: 'Save the sheet', defaultName: files[0].name, filters: SVG_FILTER, data: files[0].data })
        if (name) setMessage({ tone: 'good', text: `Saved ${name}` })
        return
      }
      const folder = await platform.chooseFolder('Choose a folder for the files')
      if (!folder) return
      for (const f of files) await platform.writeToFolder(folder.id, f.name, f.data)
      setMessage({ tone: 'good', text: `Saved ${files.length} files in ${folder.name}` })
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 3 : 2, step: u.unit === 'in' ? 0.01 : 0.5 }
  const d = u.unit === 'in' ? 2 : 1

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Parts, sheet and saving">
        <PanelSection id="sheet-nesting.parts" title="1. Parts">
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            Packs cut parts of any shape onto as few sheets as it can, turned to fit, with a gap between them. Whatever is engraved on a part moves with it.
          </p>
          <Toggle label="Each separate piece in a file is a part" checked={s.separate} onChange={(separate) => s.patch({ separate })} />
          <Button onClick={() => void open()}>Add parts (SVG)…</Button>
          {store.parts.length === 0 && (
            <button type="button" data-sample onClick={() => store.add(readSampleParts())} className="self-start text-[12px] text-accent underline-offset-2 hover:underline">
              or try it with a few sample parts
            </button>
          )}
          {store.parts.length > 0 && (
            <div className="flex flex-col gap-1.5" data-nest-parts>
              {store.parts.map((p) => {
                const b = regionBounds(p.outline)
                return (
                  <div key={p.id} className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-text">{p.name}</div>
                      {b && <div className="text-[11.5px] text-faint">{`${u.num(b.width, d)} × ${u.fmt(b.height, d)}`}</div>}
                    </div>
                    <NumberInput ariaLabel={`How many of ${p.name}`} value={p.count} onChange={(count) => store.setCount(p.id, Math.max(0, Math.round(count)))} min={0} max={999} step={1} decimals={0} width={64} />
                    <Button small variant="ghost" title={`Remove ${p.name}`} onClick={() => store.remove(p.id)}>
                      <Trash2 size={13} />
                    </Button>
                  </div>
                )
              })}
              <Button small variant="ghost" onClick={() => store.clear()}>
                Remove all parts
              </Button>
            </div>
          )}
        </PanelSection>

        <PanelSection id="sheet-nesting.sheet" title="2. Sheet">
          <Field label="Width">
            <NumberInput ariaLabel="Sheet width" value={s.width} onChange={(width) => s.patch({ width })} min={10} {...num} />
          </Field>
          <Field label="Height">
            <NumberInput ariaLabel="Sheet height" value={s.height} onChange={(height) => s.patch({ height })} min={10} {...num} />
          </Field>
          <Field label="Margin" hint="Kept free along the edges of the sheet.">
            <NumberInput ariaLabel="Margin" value={s.margin} onChange={(margin) => s.patch({ margin })} min={0} {...fine} />
          </Field>
          <Field label="Gap between parts">
            <NumberInput ariaLabel="Gap between parts" value={s.gap} onChange={(gap) => s.patch({ gap })} min={0} {...fine} />
          </Field>
          <Field label="Turn parts" hint="Finer turns pack tighter and take longer. Never keeps the grain of wood or a pattern the same way.">
            <Select ariaLabel="Turn parts" value={s.turns} onChange={(turns) => s.patch({ turns })} options={TURNS} width={200} />
          </Field>
          <Toggle label="Put small parts in the holes of others" checked={s.inHoles} onChange={(inHoles) => s.patch({ inHoles })} />
        </PanelSection>

        <PanelSection id="sheet-nesting.save" title="3. Save">
          {worked.error && job && <Note tone="bad">{worked.error}</Note>}
          {made && (
            <div className="flex flex-col gap-1" data-nest>
              <Readout label="Sheets" value={String(made.sheets.length)} strong />
              <Readout label="Parts placed" value={String(total)} />
              <Readout label="Sheets used" value={`${Math.round(made.used * 100)} %`} />
              <Readout label="Last sheet used" value={`${Math.round((lastUsed(made, store.parts) ?? 0) * 100)} %`} />
            </div>
          )}
          <Button full variant="primary" disabled={!made || made.sheets.length === 0} onClick={() => void save()}>
            <Download size={14} /> {made && made.sheets.length > 1 ? `Save ${made.sheets.length} sheets…` : 'Save the sheet'}
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            One file a sheet, the size of the sheet. Every part keeps its own colours, so cut and engraving stay on their layers.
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
          <span className="text-muted">{worked.busy && job ? 'Packing…' : made ? `${made.sheets.length} ${made.sheets.length === 1 ? 'sheet' : 'sheets'}` : 'The sheets'}</span>
        </div>
        <div className="min-h-0 flex-1">
          {preview ? (
            <FlatPreview
              group={preview.group}
              bounds={preview.bounds}
              ariaLabel="The parts on their sheets"
              caption={`${u.num(s.width, d)} × ${u.fmt(s.height, d)} a sheet`}
              legend={<LegendItem color={CUT_COLOR}>cut</LegendItem>}
            />
          ) : (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">
              {job ? (worked.error ?? 'Packing…') : 'Add the parts to cut, or try the sample parts.'}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

/** How full the last sheet is: what the next job could still use. */
function lastUsed(made: { sheets: { spots: { part: number }[]; page: { width: number; height: number } }[] }, parts: { outline: Parameters<typeof regionArea>[0] }[]): number | null {
  const last = made.sheets[made.sheets.length - 1]
  if (!last) return null
  const area = last.spots.reduce((a, s) => a + regionArea(parts[s.part]?.outline ?? []), 0)
  return area / (last.page.width * last.page.height)
}
