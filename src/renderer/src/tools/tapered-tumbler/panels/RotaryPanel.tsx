import { type ReactNode, useState } from 'react'
import { dRefFromRulerReading } from '../../../core/geometry/machine'
import { seamTestBand } from '../../../core/svg/template'
import { diameterAt } from '../../../core/geometry/profile'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select, Stat, Toggle } from '../../../ui/controls'
import { exportSeamBand } from '../exports'
import { usePipeline } from '../pipeline'
import { useSettings } from '../store'
import { degrees, useUnits } from '../units'
import { LayoutWarnings } from './shared'

function Calibration(): ReactNode {
  const s = useSettings()
  const u = useUnits()
  const { layout } = usePipeline()
  const [open, setOpen] = useState(false)
  const [lineAt, setLineAt] = useState<number | null>(null)
  const [two, setTwo] = useState(true)
  const [secondAt, setSecondAt] = useState<number | null>(null)
  const [readings, setReadings] = useState<[number, number]>([0, 0])
  const [message, setMessage] = useState<string | null>(null)
  if (!layout) return null

  // Default to the top and bottom edges of the current design, where the fit matters most.
  const len = layout.profile.length
  const clampS = (v: number): number => Math.min(Math.max(v, 0), len)
  const firstS = clampS(lineAt ?? layout.sTop)
  const lastS = clampS(secondAt ?? layout.sBottom)
  const useTwo = two && lastS - firstS >= 15
  const heights = useTwo ? [firstS, lastS] : [firstS]
  const band = seamTestBand({
    dRef: layout.dRef,
    secondLineAt: useTwo ? lastS - firstS : null,
    rulerReach: 15,
    checkScale: heights.map((h) => layout.dRef / diameterAt(layout.profile, h))
  })
  const results = heights.map((_, i) => dRefFromRulerReading(band.length, band.rulerReach, readings[i]))
  const result = results.reduce((a, b) => a + b, 0) / results.length
  const spread = useTwo ? Math.abs(results[0] - results[1]) : 0
  const valid = results.every((r) => Number.isFinite(r) && r > 0)
  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }

  if (!open) {
    return (
      <Button small onClick={() => setOpen(true)}>
        Check it with a test band…
      </Button>
    )
  }
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-raised p-2.5">
      <p className="m-0 text-[12px] leading-snug text-muted">
        1. Put masking tape round the tumbler and engrave the band with the current settings, its first line{' '}
        {u.fmt(firstS)} from the rim. Each line runs a little more than one turn, so its end pointer lands on the ruler
        at its start. 2. Read the number the pointer lands on: 0 means the settings are right.
      </p>
      <Field label="First line, from rim">
        <NumberInput value={firstS} onChange={setLineAt} min={0} {...num} />
      </Field>
      <Toggle checked={two} onChange={setTwo} label="Add a second line lower down" />
      {two && (
        <Field label="Second line, from rim" hint={useTwo ? 'Two lines also show whether the taper and tilt are right.' : 'Needs to be at least 15 mm below the first line.'}>
          <NumberInput value={lastS} onChange={setSecondAt} min={0} {...num} />
        </Field>
      )}
      <Button
        small
        onClick={() => {
          void exportSeamBand(band, s).then((name) => setMessage(name ? `Saved ${name}` : null))
        }}
      >
        Save test band
      </Button>
      {heights.map((_h, i) => (
        <Field
          key={i}
          label={useTwo ? `Pointer reads, line ${i + 1}` : 'Pointer reads'}
          hint={i === heights.length - 1 ? 'The number on the ruler where the pointer lands, with its minus sign if it has one.' : undefined}
        >
          <NumberInput
            value={readings[i]}
            onChange={(v) => setReadings((r) => (i === 0 ? [v, r[1]] : [r[0], v]))}
            unit="mm"
            step={0.5}
            decimals={1}
          />
        </Field>
      ))}
      {useTwo && valid && (
        <>
          <Readout label="Diameter from line 1" value={u.fmt(results[0], 2)} />
          <Readout label="Diameter from line 2" value={u.fmt(results[1], 2)} />
        </>
      )}
      <Readout label="Effective diameter" value={valid ? u.fmt(result, 2) : '–'} strong />
      {useTwo && valid && spread > 0.3 && (
        <Note tone="warn">
          The two lines disagree by {u.fmt(spread, 2)}. The tumbler shape or the tilt may be off, or the tumbler slips
          on the wheels. Check the sizes in the Tumbler step before using an average.
        </Note>
      )}
      <p className="m-0 text-[12px] leading-snug text-muted">
        The square and circle halfway round should come out true size. If the square is wider or narrower than it is
        tall while the pointer reads 0, the stretch around the tumbler differs from the travel along it.
      </p>
      <div className="flex gap-1.5">
        <Button
          small
          variant="primary"
          disabled={!valid}
          onClick={() => {
            s.patchMachine({ dRefMode: 'custom', dRefCustom: +result.toFixed(3) })
            setOpen(false)
          }}
        >
          Use this diameter
        </Button>
        <Button small variant="ghost" onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>
      {message && <p className="m-0 text-[12px] text-good">{message}</p>}
    </div>
  )
}

export function RotaryPanel(): ReactNode {
  const s = useSettings()
  const u = useUnits()
  const { layout } = usePipeline()
  const m = s.machine
  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = u.unit === 'in' ? 3 : 2
  const lift = layout ? s.shimSpan * Math.sin(layout.tilt) : 0

  return (
    <>
      <Segmented
        full
        ariaLabel="Rotary type"
        value={s.rotary}
        onChange={s.setRotary}
        options={[
          { value: 'chuck', label: 'Chuck' },
          { value: 'roller', label: 'Roller' }
        ]}
      />

      {s.rotary === 'chuck' ? (
        // A chuck turns the tumbler by an angle, so the file is made for one diameter and that one is typed in.
        layout && (
          <>
            <Stat label="Type into xTool Studio" value={`⌀ ${u.fmt(layout.dRef, fine)}`} sub={`Perimeter ${u.fmt(Math.PI * layout.dRef, fine)}`} />
            <p className="m-0 text-[12px] leading-snug text-faint">
              The largest diameter of the tumbler. The saved file is made for it, wherever the design sits.
            </p>
          </>
        )
      ) : (
        <>
          <Note>
            On rollers the tumbler turns at the speed of the place where it sits on the driven wheels. A tapered tumbler
            also slips a little, so measure it once with a test band for the best result.
          </Note>
          <Field label="Diameter from">
            <Select
              ariaLabel="Diameter from"
              value={m.dRefMode === 'custom' ? 'custom' : 'at'}
              onChange={(dRefMode) => s.patchMachine({ dRefMode })}
              options={[
                { value: 'at', label: 'Where the wheels touch' },
                { value: 'custom', label: 'Measured value' }
              ]}
            />
          </Field>
          {m.dRefMode === 'custom' ? (
            <Field label="Effective diameter">
              <NumberInput value={m.dRefCustom} onChange={(dRefCustom) => s.patchMachine({ dRefCustom })} min={1} {...num} />
            </Field>
          ) : (
            <Field label="Wheels touch, from rim" hint="Measured along the surface to the driven wheels.">
              <NumberInput value={m.dRefAt} onChange={(dRefAt) => s.patchMachine({ dRefAt })} min={0} {...num} />
            </Field>
          )}
          <Calibration />
        </>
      )}

      <Field
        label="Tilt"
        hint={
          m.tiltMode === 'auto'
            ? 'The tumbler is tilted so the engraved surface is level under the laser.'
            : m.tiltMode === 'none'
              ? 'The tumbler axis stays horizontal. The surface slopes, so focus changes along it.'
              : undefined
        }
      >
        <Segmented
          ariaLabel="Tilt"
          value={m.tiltMode}
          onChange={(tiltMode) => s.patchMachine({ tiltMode })}
          options={[
            { value: 'auto', label: 'Level it' },
            { value: 'none', label: 'None' },
            { value: 'custom', label: 'Custom' }
          ]}
        />
      </Field>
      {m.tiltMode === 'custom' && (
        <Field label="Tilt angle">
          <NumberInput value={m.tiltCustomDeg} onChange={(tiltCustomDeg) => s.patchMachine({ tiltCustomDeg })} unit="°" step={0.1} decimals={2} min={-45} max={45} />
        </Field>
      )}

      {layout && (
        <div className="mt-1 flex flex-col gap-1 border-t border-line pt-2.5">
          <Readout label="Tilt angle" value={degrees(layout.tilt)} title="Angle between the tumbler axis and horizontal. Positive lifts the base end." />
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted">Lift over a span of</span>
            <NumberInput ariaLabel="Support span" width={92} value={s.shimSpan} onChange={(shimSpan) => s.patch({ shimSpan })} min={1} {...num} />
          </div>
          <Readout label="Lift needed" value={u.fmt(Math.abs(lift), u.unit === 'in' ? 3 : 1)} title="How much higher one end of the span must sit to reach the tilt angle." />
          <Readout
            label="Focus variation"
            value={layout.focus.deviation < 0.005 ? 'none' : `± ${u.fmt(layout.focus.deviation, u.unit === 'in' ? 3 : 2)}`}
            title="How far the engraved surface moves above and below the focus height."
          />
          {layout.focus.deviation >= 0.05 && <Readout label="Focus at, from rim" value={u.fmt(layout.focus.focusS)} />}
        </div>
      )}
      <LayoutWarnings />

      {layout && s.rotary === 'roller' && (
        <Stat label="Effective rotary diameter" value={`⌀ ${u.fmt(layout.dRef, fine)}`} sub={`Perimeter ${u.fmt(Math.PI * layout.dRef, fine)}`} />
      )}
    </>
  )
}
