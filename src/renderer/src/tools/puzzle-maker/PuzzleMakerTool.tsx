import { Dices, Download, ImagePlus, X } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useMaterials } from '../../app/materials'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { useAppUnits } from '../../app/units'
import { type Puzzle, type PuzzleStyle, THIN_NECK, type Tray, gridFor, makePuzzle, makeTray, puzzleFile, trayFile } from '../../core/puzzle/jigsaw'
import { placeArtwork } from '../../core/shape/cutOutline'
import { transformGroup } from '../../core/svg/document'
import { CUT_COLOR, CUT_LAST_COLOR, CUT_SECOND_COLOR, usesColor } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { translate } from '../../core/svg/transform'
import type { FlatGroup, FlatNode, Rect } from '../../core/svg/types'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select, Stat, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { cropToShape } from '../../ui/photo'
import { readPuzzlePicture, samplePuzzlePicture } from './picture'
import { type PuzzlePicture, usePuzzle, usePuzzlePicture } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
const PICTURE_FILTER = [{ name: 'Pictures and drawings', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'svg'] }]
/** Pixels a millimetre a photo is saved with at most: about 300 to the inch, as fine as a photo engraves. */
const SAVED_DETAIL = 12
/** How far a photo runs over the edge of the puzzle. */
const BLEED = 1
/** The photo in the preview is smaller: it is drawn again at every zoom. */
const SHOWN_WIDTH = 900

const STYLES: { value: PuzzleStyle; label: string; title: string }[] = [
  { value: 'classic', label: 'Classic', title: 'Knobs as on a bought jigsaw' },
  { value: 'chunky', label: 'Chunky', title: 'Larger, rounder knobs, for a few big pieces' },
  { value: 'wavy', label: 'Wavy', title: 'Waves without knobs: pieces that lie side by side' }
]

function mm(v: number): string {
  return String(+v.toFixed(2))
}

/** Width over height of a picture as it is. */
function shapeOf(picture: PuzzlePicture): number | null {
  if (picture.kind === 'photo') return picture.bitmap.width / picture.bitmap.height
  const placed = placeArtwork(picture.doc, null)
  return placed ? placed.width / placed.height : null
}

/**
 * The picture in the puzzle's millimetres. A photo fills the puzzle and runs a
 * little over its edge, so that no bare strip shows when the cut lands slightly
 * off. A drawing is fitted inside the puzzle.
 */
function placePicture(picture: PuzzlePicture, width: number, height: number, maxWidth: number): FlatNode | null {
  if (picture.kind === 'photo') {
    const w = width + 2 * BLEED
    const h = height + 2 * BLEED
    return { type: 'image', id: 'picture', href: cropToShape(picture.bitmap, w / h, maxWidth), matrix: [w, 0, 0, h, -BLEED, -BLEED], opacity: 1 }
  }
  const natural = placeArtwork(picture.doc, null)
  if (!natural) return null
  const fitted = placeArtwork(picture.doc, Math.min(width, (height * natural.width) / natural.height))
  if (!fitted) return null
  return transformGroup(fitted.group, translate((width - fitted.width) / 2, (height - fitted.height) / 2))
}

export function PuzzleMakerTool(): ReactNode {
  const s = usePuzzle()
  const u = useAppUnits()
  const picture = usePuzzlePicture((p) => p.picture)
  const setPicture = usePuzzlePicture((p) => p.set)
  const materials = useMaterials((m) => m.materials)
  const loadMaterials = useMaterials((m) => m.load)
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [view, setView] = useState<'puzzle' | 'tray'>('puzzle')

  useEffect(() => {
    void loadMaterials()
  }, [loadMaterials])

  const material = materials.find((m) => m.id === s.materialId) ?? null
  const kerf = material ? (material.kerfX + material.kerfY) / 2 : s.kerf
  const grid = useMemo(() => (s.by === 'pieces' ? gridFor(s.width, s.height, s.pieces) : { columns: s.columns, rows: s.rows }), [s.by, s.width, s.height, s.pieces, s.columns, s.rows])

  const built = useMemo((): { puzzle: Puzzle; tray: Tray | null; trayError: string | null } | { error: string } => {
    try {
      const puzzle = makePuzzle({ width: s.width, height: s.height, columns: grid.columns, rows: grid.rows, style: s.style, variety: s.variety, seed: s.seed, radius: s.radius, kerf })
      let tray: Tray | null = null
      let trayError: string | null = null
      if (s.tray !== 'none') {
        try {
          tray = makeTray(puzzle, { kind: s.tray, border: s.border, play: s.play, kerf })
        } catch (e) {
          trayError = e instanceof Error ? e.message : String(e)
        }
      }
      return { puzzle, tray, trayError }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [s.width, s.height, grid.columns, grid.rows, s.style, s.variety, s.seed, s.radius, kerf, s.tray, s.border, s.play])
  const ok = 'error' in built ? null : built

  // the picture as the preview shows it
  const shown = useMemo((): { node: FlatNode | null; error: string | null } => {
    if (!picture || !(s.width > 0) || !(s.height > 0)) return { node: null, error: null }
    try {
      return { node: placePicture(picture, s.width, s.height, SHOWN_WIDTH), error: null }
    } catch (e) {
      return { node: null, error: e instanceof Error ? e.message : String(e) }
    }
  }, [picture, s.width, s.height])
  const cutColours = s.ordered ? [CUT_COLOR, CUT_SECOND_COLOR, CUT_LAST_COLOR] : [CUT_COLOR]
  const clash = shown.node?.type === 'group' && cutColours.some((c) => usesColor(shown.node as FlatGroup, c))

  const drawing = useMemo((): { group: FlatGroup; bounds: Rect } | null => {
    if (!ok) return null
    if (view === 'tray' && ok.tray) {
      const file = trayFile(ok.tray)
      return { group: file.group, bounds: file.page }
    }
    const file = puzzleFile(ok.puzzle, { picture: shown.node, ordered: s.ordered })
    return { group: file.group, bounds: file.page }
  }, [ok, view, shown.node, s.ordered])

  const open = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open a picture', filters: PICTURE_FILTER })
      if (file) setPicture(await readPuzzlePicture(file))
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }
  const sample = async (): Promise<void> => {
    setMessage(null)
    try {
      setPicture(await samplePuzzlePicture())
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }
  const shape = picture ? shapeOf(picture) : null
  const fitsPicture = shape !== null && Math.abs(s.width / s.height / shape - 1) < 0.005

  const save = async (): Promise<void> => {
    if (!ok) return
    setMessage(null)
    try {
      const { puzzle, tray } = ok
      const base = picture ? `${picture.name} puzzle` : 'puzzle'
      const pieces = `${puzzle.columns * puzzle.rows} pieces (${puzzle.columns} x ${puzzle.rows})`
      const whole = picture ? placePicture(picture, s.width, s.height, Math.round(Math.min(4000, s.width * SAVED_DETAIL))) : null
      const file = puzzleFile(puzzle, { picture: whole, ordered: s.ordered })
      const order = s.ordered
        ? 'The red lines run across and are cut first, the orange lines run down and are cut second, and the purple edge is cut last. In xTool Studio, choose to process by layer and put the layers in that order.'
        : 'The red lines are cut.'
      const files = [
        {
          name: `${base}.svg`,
          data: serializeSvg(file.group, {
            widthMm: file.page.width,
            heightMm: file.page.height,
            toCanvas: translate(-file.page.x, -file.page.y),
            dpi: LASER_DPI,
            title: `Jigsaw puzzle, ${pieces}`,
            comment: `A jigsaw puzzle ${mm(s.width)} x ${mm(s.height)} mm in ${pieces}.${whole ? ' The picture is engraved first.' : ''} ${order}`
          })
        }
      ]
      if (tray) {
        const second = trayFile(tray)
        files.push({
          name: `${base} ${s.tray === 'tray' ? 'tray' : 'frame'}.svg`,
          data: serializeSvg(second.group, {
            widthMm: second.page.width,
            heightMm: second.page.height,
            toCanvas: translate(-second.page.x, -second.page.y),
            dpi: LASER_DPI,
            title: s.tray === 'tray' ? 'Tray for a jigsaw puzzle' : 'Frame for a jigsaw puzzle',
            comment: `A frame ${mm(tray.outer.width)} x ${mm(tray.outer.height)} mm for a puzzle ${mm(s.width)} x ${mm(s.height)} mm, with ${mm(s.play)} mm of room around the puzzle for a kerf of ${mm(kerf)} mm.${tray.board ? ' Glue the frame onto the board beside it.' : ''} The red lines are cut.`
          })
        })
      }
      if (files.length === 1) {
        const name = await platform.saveFile({ title: 'Save the puzzle', defaultName: files[0].name, filters: SVG_FILTER, data: files[0].data })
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
  const d = u.unit === 'in' ? 2 : 1
  const small = (v: number): string => `${+(v * u.factor).toFixed(u.unit === 'in' ? 4 : 2)} ${u.unit}`
  const showTray = view === 'tray' && !!ok?.tray
  const saves = ok ? 1 + (ok.tray ? 1 : 0) : 0

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Picture, pieces and cut">
        <PanelSection id="puzzle-maker.picture" title="1. Picture">
          {picture ? (
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-text" title={picture.name}>
                {picture.name}
              </span>
              <Button variant="ghost" onClick={() => setPicture(null)} title="Take the picture away">
                <X size={14} /> Remove
              </Button>
            </div>
          ) : (
            <p className="m-0 text-[12.5px] leading-snug text-muted">A picture is engraved first, and the pieces are cut through it. A puzzle without one is cut from a board that already has its picture, or left plain.</p>
          )}
          <Button full onClick={() => void open()}>
            <ImagePlus size={14} /> {picture ? 'Open another picture…' : 'Open a picture…'}
          </Button>
          {!picture && (
            <button type="button" data-sample className="cursor-pointer self-start border-0 bg-transparent p-0 text-[12px] text-accent underline-offset-2 hover:underline" onClick={() => void sample()}>
              Try a sample picture
            </button>
          )}
          {picture && shape !== null && !fitsPicture && (
            <>
              <p className="m-0 text-[12px] leading-snug text-faint">
                {picture.kind === 'photo' ? 'The photo fills the puzzle, so its sides are cut off where the shapes differ.' : 'The drawing is fitted inside the puzzle, so room is left where the shapes differ.'}
              </p>
              <Button full onClick={() => s.patch({ height: +(s.width / shape).toFixed(2) })}>
                Give the puzzle the shape of the picture
              </Button>
            </>
          )}
          {shown.error && <Note tone="bad">{shown.error}</Note>}
          {clash && <Note tone="warn">The drawing uses a colour that this file cuts with. Those parts would be cut: give them another colour in the drawing.</Note>}
        </PanelSection>

        <PanelSection id="puzzle-maker.size" title="2. Size and pieces">
          <Field label="Width">
            <NumberInput ariaLabel="Puzzle width" value={s.width} onChange={(width) => s.patch({ width })} min={10} {...num} />
          </Field>
          <Field label="Height">
            <NumberInput ariaLabel="Puzzle height" value={s.height} onChange={(height) => s.patch({ height })} min={10} {...num} />
          </Field>
          <Field label="Corner radius">
            <NumberInput ariaLabel="Corner radius" value={s.radius} onChange={(radius) => s.patch({ radius })} min={0} {...num} />
          </Field>
          <Segmented
            full
            ariaLabel="Pieces by"
            value={s.by}
            onChange={(by) => s.patch(by === 'grid' ? { by, columns: grid.columns, rows: grid.rows } : { by })}
            options={[
              { value: 'pieces', label: 'Number of pieces', title: 'Columns and rows are chosen so that the pieces are as square as can be' },
              { value: 'grid', label: 'Columns and rows' }
            ]}
          />
          {s.by === 'pieces' ? (
            <Field label="Pieces, about">
              <NumberInput ariaLabel="Pieces" value={s.pieces} onChange={(pieces) => s.patch({ pieces: Math.round(pieces) })} min={2} max={2000} step={1} decimals={0} />
            </Field>
          ) : (
            <>
              <Field label="Columns">
                <NumberInput ariaLabel="Columns" value={s.columns} onChange={(columns) => s.patch({ columns: Math.round(columns) })} min={1} max={200} step={1} decimals={0} />
              </Field>
              <Field label="Rows">
                <NumberInput ariaLabel="Rows" value={s.rows} onChange={(rows) => s.patch({ rows: Math.round(rows) })} min={1} max={200} step={1} decimals={0} />
              </Field>
            </>
          )}
          {ok && (
            <Stat
              label="Pieces"
              value={`${ok.puzzle.columns * ok.puzzle.rows}`}
              sub={`${ok.puzzle.columns} across and ${ok.puzzle.rows} down, each about ${u.num(ok.puzzle.piece.width, d)} × ${u.fmt(ok.puzzle.piece.height, d)}`}
            />
          )}
        </PanelSection>

        <PanelSection id="puzzle-maker.cut" title="3. Cut">
          <Segmented full ariaLabel="Style" value={s.style} onChange={(style) => s.patch({ style })} options={STYLES} />
          <Field label="Variety" hint={s.style === 'wavy' ? 'How much the waves differ from one edge to the next.' : 'How much the knobs differ from one edge to the next.'}>
            <NumberInput ariaLabel="Variety" value={s.variety * 100} onChange={(v) => s.patch({ variety: Math.max(0, Math.min(100, v)) / 100 })} min={0} max={100} step={10} decimals={0} unit="%" />
          </Field>
          <Field label="Cut number" hint="The same number gives the same puzzle again.">
            <NumberInput ariaLabel="Cut number" value={s.seed} onChange={(seed) => s.patch({ seed: Math.round(seed) })} min={0} max={999999} step={1} decimals={0} />
          </Field>
          <Button full onClick={() => s.patch({ seed: Math.floor(Math.random() * 100000) })}>
            <Dices size={14} /> Another cut
          </Button>
          <Field label="Material" hint="A material measured with the kerf tool brings its kerf.">
            <Select
              ariaLabel="Material"
              width={150}
              value={material ? material.id : ''}
              onChange={(materialId) => s.patch({ materialId })}
              options={[{ value: '', label: 'Typed in' }, ...materials.map((m) => ({ value: m.id, label: `${m.name}, ${mm(m.thickness)} mm` }))]}
            />
          </Field>
          {material ? (
            <p className="m-0 text-[12px] text-faint">Kerf {small(kerf)}, as measured.</p>
          ) : (
            <Field label="Kerf">
              <NumberInput ariaLabel="Kerf" value={s.kerf} onChange={(v) => s.patch({ kerf: v })} min={0} max={2} {...fine} />
            </Field>
          )}
          <p className="m-0 text-[12px] leading-snug text-faint">Every line is cut once, so the pieces sit apart by the kerf. It cannot be drawn away: a finer kerf makes a tighter puzzle.</p>
          <Toggle checked={s.ordered} onChange={(ordered) => s.patch({ ordered })} label="A colour for each step of the cutting" />
          <p className="m-0 text-[12px] leading-snug text-faint">
            {s.ordered
              ? 'Lines across in red, lines down in orange, the edge in purple. Cut in that order, no piece is free before its last cut, so none shifts. In xTool Studio, choose to process by layer and put the three layers in that order.'
              : 'All lines in red, on one layer. The laser software then chooses the order itself.'}
          </p>
        </PanelSection>

        <PanelSection id="puzzle-maker.tray" title="4. Frame or tray" problem={!!ok?.trayError}>
          <Segmented
            full
            ariaLabel="Frame or tray"
            value={s.tray}
            onChange={(tray) => s.patch({ tray })}
            options={[
              { value: 'none', label: 'None' },
              { value: 'frame', label: 'Frame', title: 'A frame around the puzzle, to glue onto a board of your own' },
              { value: 'tray', label: 'Tray', title: 'A frame and the board that goes under it' }
            ]}
          />
          {s.tray !== 'none' && (
            <>
              <Field label="Frame width">
                <NumberInput ariaLabel="Frame width" value={s.border} onChange={(border) => s.patch({ border })} min={3} {...num} />
              </Field>
              <Field label="Room around the puzzle" hint="On each side, as it comes out of the laser.">
                <NumberInput ariaLabel="Room around the puzzle" value={s.play} onChange={(play) => s.patch({ play })} min={0} max={10} {...fine} />
              </Field>
              {ok?.trayError && <Note tone="bad">{ok.trayError}</Note>}
              {ok?.tray && <Readout label={s.tray === 'tray' ? 'Frame and board' : 'Frame'} value={`${u.num(ok.tray.outer.width, d)} × ${u.fmt(ok.tray.outer.height, d)}`} />}
              <p className="m-0 text-[12px] leading-snug text-faint">{s.tray === 'tray' ? 'Saved as a second file: the frame, and beside it the board to glue under it.' : 'Saved as a second file.'}</p>
            </>
          )}
        </PanelSection>

        <PanelSection id="puzzle-maker.save" title="5. Check and save" problem={!ok}>
          {'error' in built && <Note tone="bad">{built.error}</Note>}
          {ok?.puzzle.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          {ok && ok.puzzle.neck !== null && ok.puzzle.neck >= THIN_NECK && <Readout label="Necks of the knobs" value={`about ${small(+ok.puzzle.neck.toFixed(1))} wide`} />}
          <Button full variant="primary" disabled={!ok} onClick={() => void save()}>
            <Download size={14} /> {saves > 1 ? `Save ${saves} files…` : 'Save the puzzle'}
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            {picture ? 'Black is engraved first. ' : ''}Stick paper tape over the board before cutting: it holds the pieces in place and keeps smoke marks off the picture.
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
          {ok?.tray ? (
            <Segmented
              ariaLabel="Show"
              value={view}
              onChange={setView}
              options={[
                { value: 'puzzle', label: 'Puzzle' },
                { value: 'tray', label: s.tray === 'tray' ? 'Tray' : 'Frame' }
              ]}
            />
          ) : (
            <span className="text-muted">The puzzle</span>
          )}
        </div>
        <div className="min-h-0 flex-1">
          {ok && drawing ? (
            <FlatPreview
              group={drawing.group}
              bounds={drawing.bounds}
              ariaLabel={showTray ? 'The frame' : 'The puzzle'}
              caption={
                showTray && ok.tray
                  ? `${s.tray === 'tray' ? 'Frame and board' : 'Frame'}, ${u.num(ok.tray.outer.width, d)} × ${u.fmt(ok.tray.outer.height, d)}`
                  : `${ok.puzzle.columns * ok.puzzle.rows} pieces, ${u.num(s.width, d)} × ${u.fmt(s.height, d)}`
              }
              legend={
                showTray || !s.ordered ? (
                  <LegendItem color={CUT_COLOR}>cut</LegendItem>
                ) : (
                  <>
                    <LegendItem color={CUT_COLOR}>cut first</LegendItem>
                    <LegendItem color={CUT_SECOND_COLOR}>second</LegendItem>
                    <LegendItem color={CUT_LAST_COLOR}>last</LegendItem>
                  </>
                )
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">{'error' in built ? built.error : ''}</div>
          )}
        </div>
      </main>
    </div>
  )
}
