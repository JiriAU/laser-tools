import { Trash2 } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useMaterials } from '../../app/materials'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { useAppUnits } from '../../app/units'
import { type Gauge, kerfGauge } from '../../core/kerf/gauge'
import { kerfDiffers } from '../../core/materials'
import { CUT_COLOR, SCORE_COLOR } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { IDENTITY } from '../../core/svg/transform'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Select, TextInput } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { useGauge } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96

function mm(v: number): string {
  return String(+v.toFixed(2))
}

async function saveGauge(gauge: Gauge, thickness: number): Promise<string | null> {
  const svg = serializeSvg(gauge.group, {
    widthMm: gauge.bounds.width,
    heightMm: gauge.bounds.height,
    toCanvas: IDENTITY,
    dpi: LASER_DPI,
    title: 'Kerf test piece',
    comment:
      `Kerf test piece for ${mm(thickness)} mm material. Red lines are cut, blue marks are scored. ` +
      `Slots 1 to ${gauge.slots.length}: ${mm(gauge.slots[0].width)} to ${mm(gauge.slots[gauge.slots.length - 1].width)} mm wide.`
  })
  return platform.saveFile({
    title: 'Save kerf test piece',
    defaultName: `kerf-test-${mm(thickness)}mm.svg`,
    filters: [{ name: 'SVG', extensions: ['svg'] }],
    data: svg
  })
}

export function KerfGaugeTool(): ReactNode {
  const g = useGauge()
  const u = useAppUnits()
  const { materials, loaded, load, save, remove } = useMaterials()
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)

  useEffect(() => {
    void load()
  }, [load])

  const built = useMemo((): { gauge: Gauge | null; error: string | null } => {
    try {
      return { gauge: kerfGauge({ thickness: g.thickness, from: g.from, to: g.to, step: g.step }), error: null }
    } catch (e) {
      return { gauge: null, error: e instanceof Error ? e.message : String(e) }
    }
  }, [g.thickness, g.from, g.to, g.step])
  const gauge = built.gauge

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 4 : 2, step: u.unit === 'in' ? 0.001 : 0.05 }
  const small = (v: number): string => u.fmt(v, u.unit === 'in' ? 4 : 2)

  const slotOptions = gauge
    ? [{ value: '0', label: 'Choose…' }, ...gauge.slots.map((s) => ({ value: String(s.label), label: `Slot ${s.label} (${small(s.width)} wide)` }))]
    : []
  const fitX = gauge?.slots.find((s) => s.label === g.fitX) ?? null
  const fitY = gauge?.slots.find((s) => s.label === g.fitY) ?? null
  const result = fitX && fitY ? { kerfX: fitX.allowance, kerfY: fitY.allowance } : null
  const atEnd = gauge && [fitX, fitY].some((s) => s && (s.label === 1 || s.label === gauge.slots.length))

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Kerf test and materials">
        <PanelSection id="kerf-gauge.piece" title="1. Test piece">
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            A laser burns away a thin strip, the kerf, so cut slots come out wider than drawn. This piece has slots a
            little narrower each time. The one your material fits tells the app the kerf.
          </p>
          <Field label="Material">
            <div className="w-[190px]">
              <TextInput ariaLabel="Material" placeholder="Birch ply" value={g.name} onChange={(name) => g.patch({ name })} />
            </div>
          </Field>
          <Field label="Thickness" hint="Measure it. Sheets sold as 3 mm are often 2.7 to 3.2 mm.">
            <NumberInput value={g.thickness} onChange={(thickness) => g.patch({ thickness, fitX: 0, fitY: 0 })} min={0.1} {...num} decimals={u.unit === 'in' ? 4 : 2} />
          </Field>
          <Field label="Smallest allowance">
            <NumberInput value={g.from} onChange={(from) => g.patch({ from, fitX: 0, fitY: 0 })} {...fine} />
          </Field>
          <Field label="Largest allowance">
            <NumberInput value={g.to} onChange={(to) => g.patch({ to, fitX: 0, fitY: 0 })} {...fine} />
          </Field>
          <Field label="Step between slots" hint="Each slot is this much narrower than the one before.">
            <NumberInput value={g.step} onChange={(step) => g.patch({ step, fitX: 0, fitY: 0 })} min={0.01} {...fine} step={u.unit === 'in' ? 0.0005 : 0.01} />
          </Field>
          {built.error && <Note tone="bad">{built.error}</Note>}
          {gauge && (
            <>
              <div className="flex flex-col gap-1">
                <Readout label="Slots in each row" value={gauge.slots.length} />
                <Readout label="Size of the piece" value={`${u.num(gauge.bounds.width, u.unit === 'in' ? 2 : 0)} × ${u.fmt(gauge.bounds.height, u.unit === 'in' ? 2 : 0)}`} />
              </div>
              <Button
                variant="primary"
                onClick={() => {
                  setMessage(null)
                  saveGauge(gauge, g.thickness)
                    .then((name) => name && setMessage({ tone: 'good', text: `Saved ${name}` }))
                    .catch((e: unknown) => setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) }))
                }}
              >
                Save test piece
              </Button>
              <p className="m-0 text-[12px] leading-snug text-faint">
                Cut it with the settings you normally use for this material. Red lines are cut. Blue numbers are scored:
                use low power so they only mark the surface.
              </p>
            </>
          )}
          {message && <p className={`m-0 text-[12px] ${message.tone === 'good' ? 'text-good' : 'text-bad'}`}>{message.text}</p>}
        </PanelSection>

        <PanelSection id="kerf-gauge.fit" title="2. Which slot fits">
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            Push the loose tab edge-on into the slots. Pick the one that holds it without force and without rattle, in
            the top row (X) and in the side row (Y).
          </p>
          {gauge && (
            <>
              <Field label="Top row, X">
                <Select ariaLabel="Top row, X" value={String(g.fitX)} onChange={(v) => g.patch({ fitX: Number(v) })} options={slotOptions} />
              </Field>
              <Field label="Side row, Y">
                <Select ariaLabel="Side row, Y" value={String(g.fitY)} onChange={(v) => g.patch({ fitY: Number(v) })} options={slotOptions} />
              </Field>
            </>
          )}
          {result && (
            <div className="flex flex-col gap-1">
              <Readout label="Kerf across (X)" value={small(result.kerfX)} strong />
              <Readout label="Kerf along (Y)" value={small(result.kerfY)} strong />
            </div>
          )}
          {result && kerfDiffers(result) && (
            <Note>The two directions differ, so both numbers are saved and each is used for slots that run its way.</Note>
          )}
          {atEnd && (
            <Note tone="warn">
              The slot at the end of a row fitted, so the true fit may lie outside the range. Widen the range in step 1 and
              cut another piece to be sure.
            </Note>
          )}
          <Field label="Cut settings" hint="Optional. The kerf changes with power, speed and focus, so note what you used.">
            <div className="w-[190px]">
              <TextInput ariaLabel="Cut settings" placeholder="100%, 8 mm/s, 1 pass" value={g.note} onChange={(note) => g.patch({ note })} />
            </div>
          </Field>
          <Button
            variant="primary"
            disabled={!result || g.name.trim() === ''}
            title={g.name.trim() === '' ? 'Give the material a name in step 1' : undefined}
            onClick={() => {
              if (!result) return
              save({ name: g.name, thickness: g.thickness, ...result, note: g.note.trim(), measured: new Date().toISOString().slice(0, 10) })
                .then(() => setMessage({ tone: 'good', text: `Saved the kerf for ${g.name.trim()}` }))
                .catch((e: unknown) => setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) }))
            }}
          >
            Save kerf for this material
          </Button>
        </PanelSection>

        <PanelSection id="kerf-gauge.materials" title="Saved materials">
          {loaded && materials.length === 0 && <p className="m-0 text-[12.5px] text-faint">None yet. Other cutting tools will offer the materials saved here.</p>}
          {materials.map((m) => (
            <div key={m.id} className="flex items-start gap-2 rounded-md border border-line bg-raised px-2.5 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold" title={m.name}>
                  {m.name} · {u.fmt(m.thickness, u.unit === 'in' ? 3 : 2)}
                </div>
                <div className="tabular text-[12px] text-muted">
                  Kerf {kerfDiffers(m) ? `${small(m.kerfX)} across, ${small(m.kerfY)} along` : small(m.kerfX)}
                </div>
                {(m.note || m.measured) && (
                  <div className="truncate text-[12px] text-faint" title={m.note || undefined}>
                    {[m.note, m.measured].filter(Boolean).join(' · ')}
                  </div>
                )}
              </div>
              <button
                type="button"
                title={`Remove ${m.name}`}
                onClick={() => void remove(m.id)}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-faint hover:bg-panel hover:text-text"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </PanelSection>
      </ToolPanel>

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        <div className="flex min-h-11 shrink-0 items-center gap-3 border-b border-line px-2 py-1.5">
          <PanelToggle side="left" />
          <span className="text-muted">Kerf test piece</span>
        </div>
        <div className="min-h-0 flex-1">
          {gauge ? (
            <FlatPreview
              group={gauge.group}
              bounds={gauge.bounds}
              ariaLabel="Kerf test piece"
              caption={`${u.num(gauge.bounds.width, u.unit === 'in' ? 2 : 0)} × ${u.fmt(gauge.bounds.height, u.unit === 'in' ? 2 : 0)}`}
              legend={
                <>
                  <LegendItem color={CUT_COLOR}>cut</LegendItem>
                  <LegendItem color={SCORE_COLOR}>score</LegendItem>
                </>
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">{built.error}</div>
          )}
        </div>
      </main>
    </div>
  )
}
