import { Dices, Download, FolderOpen } from 'lucide-react'
import { type DragEvent, type ReactNode, useMemo, useState } from 'react'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { useAppUnits } from '../../app/units'
import { knot } from '../../core/genart/knot'
import { mandala, mandalaFromSeed } from '../../core/genart/mandala'
import { maze } from '../../core/genart/maze'
import { type ArtDraft, type ArtFile, type ArtOutput, PAGE_MARGIN, artFile } from '../../core/genart/output'
import { spiroCounts, spirograph } from '../../core/genart/spiro'
import { CUT_COLOR, ENGRAVE_COLOR, GUIDE_COLOR, SCORE_COLOR } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { translate } from '../../core/svg/transform'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Segmented, Stat, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { useSettings as useTumbler } from '../tapered-tumbler/store'
import { RingList } from './RingList'
import { readMotif } from './motif'
import { type ArtKind, OUTPUTS, useGeneratedArt, useMotif } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]

const KINDS: { value: ArtKind; label: string; title: string }[] = [
  { value: 'mandala', label: 'Mandala', title: 'Shapes repeated round a centre, ring after ring' },
  { value: 'spiro', label: 'Spirograph', title: 'The line of a pen in a wheel rolling round a ring' },
  { value: 'maze', label: 'Maze', title: 'A maze with one way through' },
  { value: 'knot', label: 'Knot', title: 'Celtic knotwork: bands woven over and under' }
]

const ABOUT: Record<ArtKind, string> = {
  mandala: 'Shapes repeated round a centre, ring after ring. Make one from a number, then change any ring.',
  spiro: 'The line a pen draws through a hole in a toothed wheel that rolls round a toothed ring.',
  maze: 'A maze with exactly one way through. The same seed always gives the same maze.',
  knot: 'Celtic knotwork: bands that pass over and under each other in turn.'
}

const OUTPUT_LABEL: Record<ArtOutput, { label: string; title: string }> = {
  fill: { label: 'Engraved', title: 'Filled shapes in black' },
  outline: { label: 'Outlined', title: 'Only the edges engraved, as lines in black' },
  lines: { label: 'Scored', title: 'Thin blue lines to score' },
  cut: { label: 'Cut out', title: 'Red lines to cut' }
}

const KIND_NAME: Record<ArtKind, string> = { mandala: 'mandala', spiro: 'spirograph', maze: 'maze', knot: 'Celtic knot' }

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

interface Built {
  file: ArtFile
  /** a line about what was made */
  about: string
}

export function GeneratedArtTool(): ReactNode {
  const s = useGeneratedArt()
  const motif = useMotif()
  const u = useAppUnits()
  const minLine = useTumbler((t) => t.output.minLine)
  const [status, setStatus] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [over, setOver] = useState(false)

  const kind = s.kind
  const outputs = OUTPUTS[kind]
  const output = outputs.includes(s.output[kind]) ? s.output[kind] : outputs[0]
  const line = s.line[kind]

  const built = useMemo((): Built | { error: string } => {
    try {
      let draft: ArtDraft
      let about: string
      if (kind === 'mandala') {
        draft = mandala({ diameter: s.mandalaDiameter, rings: s.rings, centre: s.centre, border: s.border, own: motif.region })
        const copies = s.rings.reduce((n, r) => n + (r.shape === 'circle' ? 0 : Math.round(r.count) * (r.mirror ? 2 : 1)), 0)
        about = `${s.rings.length} ${s.rings.length === 1 ? 'ring' : 'rings'}, ${copies} shapes`
      } else if (kind === 'spiro') {
        const made = spirograph({ diameter: s.spiroDiameter, ring: s.ring, wheel: s.wheel, pen: s.pen, outside: s.outside, copies: s.copies, line: output === 'fill' ? line : 0 })
        draft = made
        about = `${made.loops} loops, round ${made.turns} ${made.turns === 1 ? 'time' : 'times'}`
      } else if (kind === 'maze') {
        const made = maze(
          { shape: s.mazeShape, columns: s.columns, rows: s.rows, width: s.mazeWidth, height: s.mazeHeight, diameter: s.mazeDiameter, rings: s.mazeRings, seed: s.mazeSeed },
          s.wall,
          output === 'cut' ? { edge: s.edge } : null,
          s.showWay
        )
        draft = made
        about = `${made.drawing.maze.next.length} cells, ${made.drawing.way.length - 1} steps through`
      } else {
        const ring = s.knotShape === 'ring'
        const made = knot({
          shape: s.knotShape,
          columns: ring ? s.roundColumns : s.knotColumns,
          rows: ring ? s.roundRows : s.knotRows,
          width: s.knotWidth,
          diameter: s.knotDiameter,
          inner: s.knotInner,
          band: s.band,
          gap: s.gap
        })
        draft = made
        about = `${made.strands} ${made.strands === 1 ? 'band' : 'bands'}, ${made.crossings} crossings, bands ${u.fmt(made.band, 2)} wide`
      }
      return { file: artFile(draft, output, kind === 'maze' ? s.wall : line), about }
    } catch (e) {
      return { error: message(e) }
    }
    // every setting of the kind takes part
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(s), motif.region, output, u.unit])
  const ok = 'error' in built ? null : built
  const error = 'error' in built ? built.error : null

  const takeMotif = (fileName: string, bytes: Uint8Array): void => {
    setStatus(null)
    try {
      const file = { name: fileName, bytes }
      motif.open(file, readMotif(file))
      // a ring that shows it, if none does yet
      if (!s.rings.some((r) => r.shape === 'own')) s.patch({ kind: 'mandala', rings: [...s.rings, { shape: 'own', count: 8, at: 0.5, length: 0.3, width: 1, turn: 0.5, tilt: 0, mirror: false }] })
      else s.patch({ kind: 'mandala' })
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    }
  }
  const openMotif = async (): Promise<void> => {
    try {
      const file = await platform.openFile({ title: 'Open a motif', filters: SVG_FILTER })
      if (file) takeMotif(file.name, file.bytes)
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    }
  }
  const onDrop = async (e: DragEvent): Promise<void> => {
    e.preventDefault()
    setOver(false)
    const file = e.dataTransfer.files[0]
    if (file) takeMotif(file.name, new Uint8Array(await file.arrayBuffer()))
  }

  const name = (): string => {
    if (kind === 'mandala') return `mandala ${s.mandalaSeed}`
    if (kind === 'spiro') return `spirograph ${Math.round(s.ring)}-${Math.round(s.wheel)}`
    if (kind === 'maze') return s.mazeShape === 'round' ? `round maze ${Math.round(s.mazeRings)} rings ${s.mazeSeed}` : `maze ${Math.round(s.columns)}x${Math.round(s.rows)} ${s.mazeSeed}`
    return s.knotShape === 'ring' ? `knot ring ${Math.round(s.roundColumns)}x${Math.round(s.roundRows)}` : `knot ${Math.round(s.knotColumns)}x${Math.round(s.knotRows)}`
  }

  const save = async (): Promise<void> => {
    if (!ok) return
    setStatus(null)
    try {
      const page = ok.file.page
      const what = output === 'fill' ? 'The black shapes are engraved.' : output === 'outline' ? 'The black lines are engraved.' : output === 'lines' ? 'The blue lines are scored.' : 'The red lines are cut.'
      const data = serializeSvg(ok.file.group, {
        widthMm: page.width,
        heightMm: page.height,
        toCanvas: translate(-page.x, -page.y),
        dpi: LASER_DPI,
        title: name(),
        comment: `A ${KIND_NAME[kind]}, ${+(page.width - 2 * PAGE_MARGIN).toFixed(1)} x ${+(page.height - 2 * PAGE_MARGIN).toFixed(1)} mm. ${what}${s.showWay && kind === 'maze' ? ' The green line, the way through, is not lasered.' : ''}`
      })
      const saved = await platform.saveFile({ title: 'Save the art', defaultName: `${name()}.svg`, filters: SVG_FILTER, data })
      if (saved) setStatus({ tone: 'good', text: `Saved ${saved}` })
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 3 : 2, step: u.unit === 'in' ? 0.005 : 0.1 }
  const count = (label: string, value: number, set: (v: number) => void, min: number, max: number): ReactNode => (
    <Field label={label}>
      <NumberInput ariaLabel={label} value={value} onChange={(v) => set(Math.max(min, Math.min(max, Math.round(v))))} min={min} max={max} step={1} decimals={0} />
    </Field>
  )
  const share = (label: string, value: number, set: (v: number) => void, min: number, max: number, hint?: string): ReactNode => (
    <Field label={label} hint={hint}>
      <NumberInput ariaLabel={label} value={value * 100} onChange={(v) => set(Math.max(min, Math.min(max, v)) / 100)} min={min} max={max} step={1} decimals={0} unit="%" />
    </Field>
  )
  const d = u.unit === 'in' ? 2 : 1
  const small = (mm: number): string => u.fmt(mm, u.unit === 'in' ? 3 : 2)
  const sizeText = ok ? `${u.num(ok.file.page.width - 2 * PAGE_MARGIN, d)} × ${u.fmt(ok.file.page.height - 2 * PAGE_MARGIN, d)}` : ''

  const warnings: string[] = []
  if (ok) {
    if (output === 'cut' && ok.file.pieces > 1) warnings.push(`Cut out, this falls apart into ${ok.file.pieces} pieces. Make the shapes overlap, add a circle ring or a border to join them, or engrave it.`)
    const drawnThin = kind === 'maze' ? output !== 'lines' && s.wall < minLine : (output === 'outline' || (kind === 'spiro' && output === 'fill')) && line < minLine
    if (drawnThin) warnings.push(`Lines ${small(kind === 'maze' ? s.wall : line)} thick are thinner than the smallest line the laser draws (${small(minLine)}).`)
    if (kind === 'knot' && s.gap < minLine) warnings.push(`Gaps of ${small(s.gap)} close up: the laser's smallest line is ${small(minLine)}.`)
  }
  const usesOwn = kind === 'mandala' && s.rings.some((r) => r.shape === 'own')
  const ringKnot = s.knotShape === 'ring'
  // how many cells round keep a ring's cells about square
  const squareRound = Math.max(2, Math.round((Math.PI * (s.knotDiameter + s.knotInner)) / 2 / ((s.knotDiameter - s.knotInner) / (2 * s.roundRows + s.band * Math.SQRT2))))

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Kind, settings and output">
        <PanelSection id="generated-art.kind" title="1. Kind">
          <Segmented full ariaLabel="Kind" value={kind} onChange={(k) => s.patch({ kind: k })} options={KINDS} />
          <p className="m-0 text-[12.5px] leading-snug text-muted">{ABOUT[kind]}</p>
        </PanelSection>

        <PanelSection id="generated-art.settings" title={`2. ${KINDS.find((k) => k.value === kind)!.label}`} problem={!!error}>
          {kind === 'mandala' && (
            <>
              <Field label="Diameter">
                <NumberInput ariaLabel="Diameter" value={s.mandalaDiameter} onChange={(mandalaDiameter) => s.patch({ mandalaDiameter })} min={10} {...num} />
              </Field>
              <div className="flex items-end gap-2">
                <Field label="Number">
                  <NumberInput ariaLabel="Mandala number" value={s.mandalaSeed} onChange={(v) => s.patch({ mandalaSeed: Math.max(1, Math.round(v)) })} min={1} step={1} decimals={0} width={80} />
                </Field>
                <Button small onClick={() => s.patch({ ...mandalaFromSeed(s.mandalaSeed) })} title="Rings made from this number">
                  Make it
                </Button>
                <Button small onClick={() => s.patch({ mandalaSeed: s.mandalaSeed + 1, ...mandalaFromSeed(s.mandalaSeed + 1) })} title="Rings made from the next number">
                  <Dices size={13} /> Another
                </Button>
              </div>
              <RingList rings={s.rings} onChange={(rings) => s.patch({ rings })} />
              {share('Middle disc', s.centre, (centre) => s.patch({ centre }), 0, 100, 'Its diameter, as a share of the mandala’s. 0 for none.')}
              {share('Border', s.border, (border) => s.patch({ border }), 0, 50, 'A ring round the outside, as a share of the way out. 0 for none.')}
              <Button full onClick={() => void openMotif()}>
                <FolderOpen size={14} /> {motif.region ? 'Open another motif…' : 'Open a motif of my own…'}
              </Button>
              {motif.region ? (
                <p className="m-0 truncate text-[12px] text-faint" title={motif.name}>
                  {motif.name}: rings set to “My motif” use it, its top pointing out.
                </p>
              ) : (
                <p className="m-0 text-[12px] leading-snug text-faint">A shape from an SVG file, opened or dropped on the picture, repeated like the built-in ones. {usesOwn ? 'Until one is opened, rings set to it are left out.' : ''}</p>
              )}
            </>
          )}
          {kind === 'spiro' && (
            <>
              <Field label="Diameter">
                <NumberInput ariaLabel="Diameter" value={s.spiroDiameter} onChange={(spiroDiameter) => s.patch({ spiroDiameter })} min={10} {...num} />
              </Field>
              {count('Ring teeth', s.ring, (ring) => s.patch({ ring }), 2, 400)}
              {count('Wheel teeth', s.wheel, (wheel) => s.patch({ wheel }), 1, 400)}
              {share('Pen hole', s.pen, (pen) => s.patch({ pen }), 0, 150, 'How far out the pen is: 0 % in the middle of the wheel, 100 % at its rim.')}
              <Toggle checked={s.outside} onChange={(outside) => s.patch({ outside })} label="The wheel rolls round the outside" />
              {count('Copies', s.copies, (copies) => s.patch({ copies }), 1, 12)}
              <p data-spiro-counts className="m-0 text-[12px] leading-snug text-faint">
                {(() => {
                  const c = spiroCounts(s.ring, s.wheel)
                  return `The pen goes round ${c.turns} ${c.turns === 1 ? 'time' : 'times'} and draws ${c.loops} loops before the line meets itself. Teeth that share a factor make fewer loops.`
                })()}
              </p>
            </>
          )}
          {kind === 'maze' && (
            <>
              <Segmented
                full
                ariaLabel="Maze shape"
                value={s.mazeShape}
                onChange={(mazeShape) => s.patch({ mazeShape })}
                options={[
                  { value: 'square', label: 'Square', title: 'In at the top left, out at the bottom right' },
                  { value: 'round', label: 'Round', title: 'In from the outside, to the middle' }
                ]}
              />
              {s.mazeShape === 'square' ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {count('Across', s.columns, (columns) => s.patch({ columns }), 2, 200)}
                    {count('Down', s.rows, (rows) => s.patch({ rows }), 2, 200)}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Width">
                      <NumberInput ariaLabel="Width" value={s.mazeWidth} onChange={(mazeWidth) => s.patch({ mazeWidth })} min={10} {...num} />
                    </Field>
                    <Field label="Height">
                      <NumberInput ariaLabel="Height" value={s.mazeHeight} onChange={(mazeHeight) => s.patch({ mazeHeight })} min={10} {...num} />
                    </Field>
                  </div>
                </>
              ) : (
                <>
                  {count('Rings', s.mazeRings, (mazeRings) => s.patch({ mazeRings }), 2, 60)}
                  <Field label="Diameter">
                    <NumberInput ariaLabel="Diameter" value={s.mazeDiameter} onChange={(mazeDiameter) => s.patch({ mazeDiameter })} min={10} {...num} />
                  </Field>
                </>
              )}
              <div className="flex items-end gap-2">
                <Field label="Seed">
                  <NumberInput ariaLabel="Seed" value={s.mazeSeed} onChange={(v) => s.patch({ mazeSeed: Math.max(1, Math.round(v)) })} min={1} step={1} decimals={0} width={80} />
                </Field>
                <Button small onClick={() => s.patch({ mazeSeed: s.mazeSeed + 1 })}>
                  <Dices size={13} /> Another maze
                </Button>
              </div>
              <Field label="Wall thickness">
                <NumberInput ariaLabel="Wall thickness" value={s.wall} onChange={(wall) => s.patch({ wall })} min={0.05} {...fine} />
              </Field>
              <Toggle checked={s.showWay} onChange={(showWay) => s.patch({ showWay })} label="Show the way through, as a green guide" />
            </>
          )}
          {kind === 'knot' && (
            <>
              <Segmented
                full
                ariaLabel="Knot shape"
                value={s.knotShape}
                onChange={(knotShape) => s.patch({ knotShape })}
                options={[
                  { value: 'panel', label: 'Panel', title: 'A rectangle of knotwork' },
                  { value: 'ring', label: 'Ring', title: 'Knotwork bent round into a ring' }
                ]}
              />
              {ringKnot ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {count('Round', s.roundColumns, (roundColumns) => s.patch({ roundColumns }), 2, 200)}
                    {count('Across', s.roundRows, (roundRows) => s.patch({ roundRows }), 1, 20)}
                  </div>
                  <p className="m-0 text-[12px] leading-snug text-faint">About {squareRound} round keeps the cells square.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Diameter">
                      <NumberInput ariaLabel="Diameter" value={s.knotDiameter} onChange={(knotDiameter) => s.patch({ knotDiameter })} min={10} {...num} />
                    </Field>
                    <Field label="Hole">
                      <NumberInput ariaLabel="Hole" value={s.knotInner} onChange={(knotInner) => s.patch({ knotInner })} min={0} {...num} />
                    </Field>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {count('Across', s.knotColumns, (knotColumns) => s.patch({ knotColumns }), 1, 60)}
                    {count('Down', s.knotRows, (knotRows) => s.patch({ knotRows }), 1, 60)}
                  </div>
                  <Field label="Width" hint="The height follows, with square cells.">
                    <NumberInput ariaLabel="Width" value={s.knotWidth} onChange={(knotWidth) => s.patch({ knotWidth })} min={10} {...num} />
                  </Field>
                </>
              )}
              {share('Band width', s.band, (band) => s.patch({ band }), 10, 85, 'As a share of the room between two bands side by side.')}
              <Field label="Gap" hint="Left either side of a band where another passes under it.">
                <NumberInput ariaLabel="Gap" value={s.gap} onChange={(gap) => s.patch({ gap })} min={0} {...fine} />
              </Field>
            </>
          )}
          {error && <Note tone="bad">{error}</Note>}
        </PanelSection>

        <PanelSection id="generated-art.output" title="3. Output">
          <Segmented
            full
            ariaLabel="Output"
            value={output}
            onChange={(o) => s.patch({ output: { ...s.output, [kind]: o } })}
            options={outputs.map((o) => ({ value: o, ...OUTPUT_LABEL[o] }))}
          />
          {kind !== 'maze' && (output === 'outline' || (kind === 'spiro' && output === 'fill')) && (
            <Field label="Line thickness">
              <NumberInput ariaLabel="Line thickness" value={line} onChange={(v) => s.patch({ line: { ...s.line, [kind]: v } })} min={0.05} {...fine} />
            </Field>
          )}
          {kind === 'maze' && output === 'cut' && (
            <Field label="Board edge" hint="How far the board reaches past the outer wall.">
              <NumberInput ariaLabel="Board edge" value={s.edge} onChange={(edge) => s.patch({ edge })} min={0} {...num} />
            </Field>
          )}
          <p className="m-0 text-[12px] leading-snug text-faint">
            {output === 'cut'
              ? kind === 'maze'
                ? 'The paths are cut out of a board, and the walls stay as the board: glue it on a second board for a ball maze. With one way through there are no loose walls.'
                : 'Red lines round every shape. Everything has to join up, or it falls apart.'
              : output === 'lines'
                ? kind === 'spiro' || kind === 'maze'
                  ? 'The middle lines, as thin blue lines to score.'
                  : 'The edges of the shapes, as thin blue lines to score.'
                : output === 'outline'
                  ? 'Only the edges are engraved, as black lines of the thickness above.'
                  : kind === 'spiro'
                    ? 'The line drawn at the thickness above, as a black shape to engrave.'
                    : 'Filled shapes in black, to engrave.'}
          </p>
        </PanelSection>

        <PanelSection id="generated-art.save" title="4. Check and save" problem={!!error}>
          {ok && <Stat label="Size" value={sizeText} sub={ok.about} />}
          {warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          <Button full variant="primary" disabled={!ok} onClick={() => void save()}>
            <Download size={14} /> Save the art
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">The file can also be opened as artwork in the other tools, such as the tumbler tool or the cut outline.</p>
          {status && (
            <p role="status" className={`m-0 text-[12px] ${status.tone === 'good' ? 'text-good' : 'text-bad'}`}>
              {status.text}
            </p>
          )}
        </PanelSection>
      </ToolPanel>

      <main
        className={`flex min-w-0 flex-1 flex-col ${over ? 'bg-accent-soft' : 'bg-bg'}`}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => void onDrop(e)}
      >
        <div className="flex min-h-11 shrink-0 items-center gap-3 border-b border-line px-2 py-1.5">
          <PanelToggle side="left" />
          <span className="text-muted">The {KIND_NAME[kind]}</span>
          {ok && <span data-art-about className="tabular min-w-0 truncate text-[12.5px] text-faint">{ok.about}</span>}
        </div>
        <div className="min-h-0 flex-1">
          {ok ? (
            <FlatPreview
              group={ok.file.group}
              bounds={ok.file.page}
              ariaLabel="The art"
              caption={sizeText}
              legend={
                <>
                  {(output === 'fill' || output === 'outline') && <LegendItem color={ENGRAVE_COLOR}>engraved</LegendItem>}
                  {output === 'lines' && <LegendItem color={SCORE_COLOR}>scored</LegendItem>}
                  {output === 'cut' && <LegendItem color={CUT_COLOR}>cut</LegendItem>}
                  {kind === 'maze' && s.showWay && <LegendItem color={GUIDE_COLOR}>way through, not lasered</LegendItem>}
                </>
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">{error}</div>
          )}
        </div>
      </main>
    </div>
  )
}
