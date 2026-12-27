import { Download } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useMaterials } from '../../app/materials'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { useAppUnits } from '../../app/units'
import { type CrateSheets, crateSheets, sheetsPreview } from '../../core/crate/sheets'
import { type DividerOptions, type Dividers, type Spaces, assembleDividers, dividerCount, dividerPieces, makeDividers, wallSlotsFile } from '../../core/dividers/dividers'
import { BED_PRESETS, type BedPreset } from '../../core/jig/layout'
import { CUT_COLOR } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { IDENTITY } from '../../core/svg/transform'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select, Stat } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { useBoxMaker } from '../box-maker/store'
import { Crate3D } from '../crate-maker/Crate3D'
import { useCrate } from '../crate-maker/store'
import { type Room, roomOf } from './room'
import { type RoomSource, sizedWidths, useDividers } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
/** Kept free along the edges of a sheet, and between two parts. */
const MARGIN = 5
const GAP = 4
const MOST = 20

const SOURCES: Record<RoomSource, { label: string; about: string }> = {
  typed: { label: 'Typed in', about: 'Measure the inside of a crate, box or drawer that is already made.' },
  crate: { label: 'Crate', about: 'The inside of the crate set up in the crate maker.' },
  box: { label: 'Box', about: 'The inside of the box set up in the box maker, or of one of its drawers.' }
}

function mm(v: number): string {
  return String(+v.toFixed(2))
}

/** The dividers from above: the room, the dividers in it and the width of each compartment. */
function Plan(props: { d: Dividers; room: { length: number; width: number }; fmt: (v: number) => string }): ReactNode {
  const { d, room, fmt } = props
  const pad = Math.max(room.length, room.width) * 0.12
  const t = d.thickness
  const label = Math.max(room.length, room.width) * 0.035
  const starts = (spaces: number[]): number[] => spaces.map((_, i) => spaces.slice(0, i).reduce((a, b) => a + b, 0) + i * t)
  return (
    <svg
      role="img"
      aria-label="The dividers from above"
      data-compartments={`${d.along.length}x${d.across.length}`}
      viewBox={`${-pad} ${-pad} ${room.length + 2 * pad} ${room.width + 2 * pad}`}
      className="h-full w-full"
    >
      <rect x={-t} y={-t} width={room.length + 2 * t} height={room.width + 2 * t} fill="none" stroke="var(--color-faint, #888)" strokeWidth={t} opacity={0.5} />
      <rect x={0} y={0} width={room.length} height={room.width} fill="var(--color-panel, #222)" opacity={0.35} />
      {d.xs.map((x) => (
        <rect key={`x${x}`} x={x - t / 2} y={0} width={t} height={room.width} fill="#d9b47e" />
      ))}
      {d.ys.map((y) => (
        <rect key={`y${y}`} x={0} y={y - t / 2} width={room.length} height={t} fill="#d9b47e" />
      ))}
      {starts(d.along).map((x, i) => (
        <text key={`a${i}`} x={x + d.along[i] / 2} y={-pad * 0.35} fontSize={label} textAnchor="middle" fill="currentColor" className="text-muted">
          {fmt(d.along[i])}
        </text>
      ))}
      {starts(d.across).map((y, i) => (
        <text
          key={`c${i}`}
          x={-pad * 0.35}
          y={y + d.across[i] / 2}
          fontSize={label}
          textAnchor="middle"
          dominantBaseline="middle"
          fill="currentColor"
          className="text-muted"
          transform={`rotate(-90 ${-pad * 0.35} ${y + d.across[i] / 2})`}
        >
          {fmt(d.across[i])}
        </text>
      ))}
    </svg>
  )
}

export function DividerMakerTool(): ReactNode {
  const s = useDividers()
  const u = useAppUnits()
  const crateState = useCrate()
  const boxState = useBoxMaker()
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
  const count = Math.max(1, Math.min(MOST, Math.round(s.count)))

  // the room: typed in, or the inside of what the crate or box maker is set up to make
  const room: Room = useMemo(
    () => roomOf(s, crateState, boxState, materials),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.source, s.length, s.width, s.height, s.wall, crateState, boxState, materials]
  )
  const roomSize = 'error' in room ? null : room

  const spaces = (equal: boolean, n: number, widths: number[], total: number): Spaces => (equal ? { equal: n } : { widths: sizedWidths(widths, n, total, thickness) })
  const built = useMemo((): { d: Dividers } | { error: string } => {
    if (!roomSize) return { error: (room as { error: string }).error }
    const options: DividerOptions = {
      room: roomSize,
      material: { thickness, kerf },
      fit: s.fit,
      lower: s.lower,
      along: spaces(s.alongEqual, s.alongCount, s.alongWidths, roomSize.length),
      across: spaces(s.acrossEqual, s.acrossCount, s.acrossWidths, roomSize.width),
      ends: s.ends,
      play: s.play,
      wall: roomSize.wall
    }
    try {
      return { d: makeDividers(options) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, thickness, kerf, s.fit, s.lower, s.alongEqual, s.alongCount, s.alongWidths, s.acrossEqual, s.acrossCount, s.acrossWidths, s.ends, s.play])
  const d = 'd' in built ? built.d : null

  const laid = useMemo((): { made: CrateSheets } | { error: string } | null => {
    if (!d) return null
    try {
      return { made: crateSheets(dividerPieces(d, count, kerf, s.fit), { width: sheet.width, height: sheet.height, margin: MARGIN, gap: GAP }) }
    } catch (e) {
      return { error: e instanceof Error ? e.message.replace('Make the crate smaller', 'Make the room smaller') : String(e) }
    }
  }, [d, count, kerf, s.fit, sheet.width, sheet.height])
  const made = laid && 'made' in laid ? laid.made : null
  const preview = useMemo(() => (made ? sheetsPreview(made) : null), [made])
  const placed = useMemo(() => (d ? assembleDividers(d, s.apart ? d.height * 0.8 : 0) : []), [d, s.apart])
  const error = 'error' in built ? built.error : laid && 'error' in laid ? laid.error : null

  const save = async (): Promise<void> => {
    if (!d || !made || !roomSize) return
    setMessage(null)
    const many = made.sheets.length
    const digits = String(many).length
    const names = many <= 1 ? ['dividers parts.svg'] : Array.from({ length: many }, (_, i) => `dividers sheet ${String(i + 1).padStart(digits, '0')} of ${many}.svg`)
    const grid = `${d.along.length} x ${d.across.length} compartments in a room of ${mm(roomSize.length)} x ${mm(roomSize.width)} x ${mm(roomSize.height)} mm`
    const files = made.sheets.map((sh, k) => ({
      name: names[k],
      data: serializeSvg(sh.group, {
        widthMm: sh.page.width,
        heightMm: sh.page.height,
        toCanvas: IDENTITY,
        dpi: LASER_DPI,
        title: many > 1 ? `Dividers, sheet ${k + 1} of ${many}` : 'Dividers',
        comment:
          `Dividers for ${count === 1 ? 'one set' : `${count} sets`}: ${grid}, ${mm(d.height)} mm high, from material ${mm(thickness)} mm thick. ` +
          `On this sheet: ${sh.parts.map((p) => `${p.count} x ${p.name.toLowerCase()}`).join(', ')}. The red lines are cut. ` +
          `Every part is drawn larger all round by half the kerf of ${mm(kerf)} mm${s.fit !== 0 ? `, and smaller by half the fit of ${mm(s.fit)} mm` : ''}.`
      })
    }))
    if (d.walls) {
      const w = wallSlotsFile(d.walls)
      files.push({
        name: 'wall slots.svg',
        data: serializeSvg(w.group, {
          widthMm: w.page.width,
          heightMm: w.page.height,
          toCanvas: IDENTITY,
          dpi: LASER_DPI,
          title: 'Slots for the dividers in the walls',
          comment: `The slots to cut in the walls for the dividers' tabs: ${grid}. Each green outline is the inside of a wall, from the floor up; line it up with the wall and cut the red slots only.`
        })
      })
    }
    try {
      if (files.length === 1) {
        const name = await platform.saveFile({ title: 'Save the dividers', defaultName: files[0].name, filters: SVG_FILTER, data: files[0].data })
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

  const way = (key: 'along' | 'across', title: string, total: number | null): ReactNode => {
    const equal = key === 'along' ? s.alongEqual : s.acrossEqual
    const n = key === 'along' ? s.alongCount : s.acrossCount
    const widths = key === 'along' ? s.alongWidths : s.acrossWidths
    const set = (p: { equal?: boolean; count?: number; widths?: number[] }): void =>
      key === 'along'
        ? s.patch({ alongEqual: p.equal ?? s.alongEqual, alongCount: p.count ?? s.alongCount, alongWidths: p.widths ?? s.alongWidths })
        : s.patch({ acrossEqual: p.equal ?? s.acrossEqual, acrossCount: p.count ?? s.acrossCount, acrossWidths: p.widths ?? s.acrossWidths })
    const shown = sizedWidths(widths, n, total ?? 0, thickness)
    const got = d ? (key === 'along' ? d.along : d.across) : null
    return (
      <div className="flex flex-col gap-2">
        <Field label={title}>
          <NumberInput
            ariaLabel={`Compartments ${key === 'along' ? 'along the length' : 'across'}`}
            value={n}
            onChange={(v) => set({ count: Math.round(v), widths: equal ? widths : sizedWidths(widths, Math.round(v), total ?? 0, thickness) })}
            min={1}
            max={30}
            step={1}
            decimals={0}
          />
        </Field>
        {n > 1 && (
          <Segmented
            full
            ariaLabel={`Widths ${key === 'along' ? 'along the length' : 'across'}`}
            value={equal ? 'equal' : 'each'}
            onChange={(v) => set({ equal: v === 'equal', widths: shown })}
            options={[
              { value: 'equal', label: 'All equal' },
              { value: 'each', label: 'Each its own', title: 'A width for each compartment; the last takes what is left' }
            ]}
          />
        )}
        {!equal && n > 1 && (
          <div className="flex flex-col gap-1.5">
            {shown.map((w, i) => (
              <Field key={i} label={`Compartment ${i + 1}`}>
                <NumberInput
                  ariaLabel={`Compartment ${i + 1} ${key === 'along' ? 'along the length' : 'across'}`}
                  value={w}
                  onChange={(v) => set({ widths: shown.map((x, j) => (j === i ? v : x)) })}
                  min={1}
                  {...num}
                />
              </Field>
            ))}
            {got && <Readout label={`Compartment ${n}, the rest`} value={u.fmt(got[got.length - 1], dd)} />}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Dividers">
        <PanelSection id="divider-maker.room" title="1. The room to divide">
          <Segmented
            full
            ariaLabel="Room from"
            value={s.source}
            onChange={(source) => s.patch({ source })}
            options={(Object.keys(SOURCES) as RoomSource[]).map((value) => ({ value, label: SOURCES[value].label, title: SOURCES[value].about }))}
          />
          <p className="m-0 text-[12.5px] leading-snug text-muted">{SOURCES[s.source].about}</p>
          {s.source === 'typed' ? (
            <>
              <Field label="Length" hint="Inside, from wall to wall.">
                <NumberInput ariaLabel="Room length" value={s.length} onChange={(length) => s.patch({ length })} min={1} {...num} />
              </Field>
              <Field label="Width">
                <NumberInput ariaLabel="Room width" value={s.width} onChange={(width) => s.patch({ width })} min={1} {...num} />
              </Field>
              <Field label="Height" hint="From the floor to the top of the walls, or to the underside of the lid.">
                <NumberInput ariaLabel="Room height" value={s.height} onChange={(height) => s.patch({ height })} min={1} {...num} />
              </Field>
              {s.ends === 'slots' && (
                <Field label="Walls" hint="How thick the walls are, for the tabs that go through them.">
                  <NumberInput ariaLabel="Wall thickness" value={s.wall} onChange={(wall) => s.patch({ wall })} min={0.5} {...fine} />
                </Field>
              )}
            </>
          ) : roomSize ? (
            <p className="m-0 text-[12.5px] leading-snug text-muted">
              Inside {roomSize.what}: {u.num(roomSize.length, dd)} × {u.num(roomSize.width, dd)} × {u.fmt(roomSize.height, dd)}, walls {u.fmt(roomSize.wall, dd)}. It follows
              any change made there.
            </p>
          ) : null}
        </PanelSection>

        <PanelSection id="divider-maker.material" title="2. Material">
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

        <PanelSection id="divider-maker.grid" title="3. Compartments">
          {way('along', 'Along the length', roomSize?.length ?? null)}
          {way('across', 'Across', roomSize?.width ?? null)}
          <Field label="Lower by" hint="How far the dividers stay under the top of the room, so that a lid still closes.">
            <NumberInput ariaLabel="Lower by" value={s.lower} onChange={(lower) => s.patch({ lower })} min={0} {...num} />
          </Field>
        </PanelSection>

        <PanelSection id="divider-maker.ends" title="4. Ends">
          <Segmented
            full
            ariaLabel="Ends"
            value={s.ends}
            onChange={(ends) => s.patch({ ends })}
            options={[
              { value: 'loose', label: 'Loose', title: 'The dividers stand inside the walls' },
              { value: 'slots', label: 'In wall slots', title: 'A tab on each end goes through a slot cut in the wall' }
            ]}
          />
          {s.ends === 'loose' ? (
            <Field label="Play" hint="Room between each end and the wall.">
              <NumberInput ariaLabel="Play at the ends" value={s.play} onChange={(play) => s.patch({ play })} min={0} max={5} {...fine} />
            </Field>
          ) : (
            <p className="m-0 text-[12.5px] leading-snug text-muted">
              Each end has a tab as long as the wall is thick, which goes through a slot in the wall and holds the divider upright. The slots are saved in a file of their own, to cut into the walls.
            </p>
          )}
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
              { value: 'plan', label: 'From above', title: 'The compartments and their widths' },
              { value: '3d', label: '3D', title: 'The dividers put together' },
              { value: 'sheets', label: 'Sheets', title: 'The parts to cut, on sheets' }
            ]}
          />
          {s.view === '3d' && (
            <Segmented
              ariaLabel="Parts"
              value={s.apart ? 'apart' : 'together'}
              onChange={(v) => s.patch({ apart: v === 'apart' })}
              options={[
                { value: 'together', label: 'Together' },
                { value: 'apart', label: 'Apart', title: 'The cross dividers lifted, to show how they go together' }
              ]}
            />
          )}
          <div className="ml-auto">
            <PanelToggle side="right" />
          </div>
        </div>
        <div className="min-h-0 flex-1 p-4">
          {d && roomSize && s.view === 'plan' && <Plan d={d} room={roomSize} fmt={(v) => u.num(v, dd)} />}
          {d && s.view === '3d' && <Crate3D panels={placed} thickness={d.thickness} label="The dividers in 3D" />}
          {d && s.view === 'sheets' && preview && made && (
            <FlatPreview
              group={preview.group}
              bounds={preview.bounds}
              paper="#d5d9df"
              ariaLabel="The parts on sheets"
              caption={`${made.sheets.length} ${made.sheets.length === 1 ? 'sheet' : 'sheets'} of ${u.num(sheet.width, dd)} × ${u.fmt(sheet.height, dd)}`}
              legend={<LegendItem color={CUT_COLOR}>cut</LegendItem>}
            />
          )}
          {error && (!d || s.view === 'sheets') && <div className="flex h-full items-center justify-center px-8 text-center text-muted">{error}</div>}
        </div>
      </main>

      <ToolPanel side="right" label="Sheets and save">
        <PanelSection id="divider-maker.sheets" title="5. How many and sheets">
          <Field label="Sets to cut">
            <NumberInput ariaLabel="Sets to cut" value={count} onChange={(v) => s.patch({ count: Math.round(v) })} min={1} max={MOST} step={1} decimals={0} />
          </Field>
          <Field label="Sheet" hint="Parts are laid out on sheets this size, one file a sheet.">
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

        <PanelSection id="divider-maker.save" title="6. Check and save" problem={!!error}>
          {error && <Note tone="bad">{error}</Note>}
          {d && (
            <div data-divider-parts className="flex flex-col gap-1">
              <Readout label="Compartments" value={`${d.along.length} × ${d.across.length}`} />
              <Readout label="Divider height" value={u.fmt(d.height, dd)} />
              {d.parts.map((p) => (
                <Readout key={p.name} label={`${p.count * count} × ${p.name.toLowerCase()}`} value={`${u.num(p.width, dd)} × ${u.fmt(p.height, dd)}`} />
              ))}
              <p className="m-0 text-[12px] text-faint">
                {dividerCount(d) * count} dividers{d.walls ? `, and slots in ${d.walls.reduce((a, w) => a + w.count, 0)} walls` : ''}.
              </p>
            </div>
          )}
          {d?.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          {made && <Stat label="Sheets" value={`${made.sheets.length}`} sub={`The dividers take ${Math.round(made.used * 100)}% of them.`} />}
          <Button full variant="primary" disabled={!made} onClick={() => void save()}>
            <Download size={14} /> {made && (made.sheets.length > 1 || d?.walls) ? `Save ${made.sheets.length + (d?.walls ? 1 : 0)} files…` : 'Save the dividers'}
          </Button>
          {d?.notes.map((n) => (
            <p key={n} className="m-0 text-[12px] leading-snug text-faint">
              {n}
            </p>
          ))}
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
