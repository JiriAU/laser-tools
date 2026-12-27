import { Download, FolderOpen } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useMaterials } from '../../app/materials'
import { openDrawing } from '../../app/drawing'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { type SourceFile, fileOf } from '../../app/toolProject'
import { useAppUnits } from '../../app/units'
import { BED_PRESETS, type BedPreset } from '../../core/jig/layout'
import { placeArtwork } from '../../core/shape/cutOutline'
import { regionToCurves } from '../../core/shape/fitCurves'
import { type Region, grow, regionBounds, roomyPoint } from '../../core/shape/region'
import { type BoardShape, type JoinShape, type SignPiece, type SplitSign, artOver, marksOver, splitSign } from '../../core/split/split'
import { transformGroup } from '../../core/svg/document'
import { CUT_COLOR, GUIDE_COLOR, SCORE_COLOR, cutStyle, guideStyle, scoreStyle } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { IDENTITY, translate } from '../../core/svg/transform'
import type { FlatGroup, FlatImage, FlatNode } from '../../core/svg/types'
import { lineSeg } from '../../core/bezier/cubic'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { useSplitDesign, useSplitter } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
/** Kept free round a piece on its page. */
const PAGE = 2
const BED_MARGIN = 5

const SAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" width="900mm" height="360mm" viewBox="0 0 900 360">
  <rect x="0" y="0" width="900" height="360" rx="40" fill="none" stroke="#ff0000"/>
  <circle cx="150" cy="180" r="110" fill="#000"/>
  <circle cx="150" cy="180" r="70" fill="#fff"/>
  <path d="M300 110h520v40H300zM300 210h400v40H300z" fill="#000"/>
  <path d="M30 330H870" fill="none" stroke="#0000ff"/>
</svg>`

const JOINS: Record<JoinShape, { label: string; about: string }> = {
  jigsaw: { label: 'Jigsaw', about: 'A round knob in each stretch of a join, which locks the pieces together.' },
  dovetail: { label: 'Dovetail', about: 'A dovetail in each stretch of a join: locks, and is easy to glue.' },
  straight: { label: 'Straight', about: 'Straight joins, for a sign glued to a backing board.' }
}

const BOARDS: Record<BoardShape, { label: string; about: string }> = {
  design: { label: 'Design', about: "The design's own red cut outline is the board." },
  rectangle: { label: 'Rectangle', about: 'A rectangle round the design.' },
  rounded: { label: 'Rounded', about: 'A rectangle with rounded corners round the design.' }
}

function mm(v: number): string {
  return String(+v.toFixed(2))
}

const two = (n: number): string => String(n).padStart(2, '0')

/** A picture cut to a piece: cropped to the piece's box, and clear outside its outline. Pictures that are turned are left out. */
async function pictureOver(image: FlatImage, region: Region): Promise<FlatImage | null> {
  const [a, b, c, d, e, f] = image.matrix
  if (Math.abs(b) > 1e-9 || Math.abs(c) > 1e-9 || !(a > 0 && d > 0)) return null
  const box = regionBounds(region)
  if (!box) return null
  const x0 = Math.max(e, box.x)
  const y0 = Math.max(f, box.y)
  const x1 = Math.min(e + a, box.x + box.width)
  const y1 = Math.min(f + d, box.y + box.height)
  if (!(x1 > x0 && y1 > y0)) return null
  const img = new Image()
  img.src = image.href
  await img.decode()
  const kx = img.naturalWidth / a
  const ky = img.naturalHeight / d
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round((x1 - x0) * kx))
  canvas.height = Math.max(1, Math.round((y1 - y0) * ky))
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.beginPath()
  for (const ring of region) {
    ring.forEach((p, i) => (i === 0 ? ctx.moveTo((p.x - x0) * kx, (p.y - y0) * ky) : ctx.lineTo((p.x - x0) * kx, (p.y - y0) * ky)))
    ctx.closePath()
  }
  ctx.clip('evenodd')
  ctx.drawImage(img, (e - x0) * kx, (f - y0) * ky, img.naturalWidth, img.naturalHeight)
  return { ...image, href: canvas.toDataURL('image/png'), matrix: [x1 - x0, 0, 0, y1 - y0, x0, y0] }
}

export function SignSplitterTool(): ReactNode {
  const s = useSplitter()
  const u = useAppUnits()
  const design = useSplitDesign()
  const materials = useMaterials((m) => m.materials)
  const loadMaterials = useMaterials((m) => m.load)
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void loadMaterials()
  }, [loadMaterials])

  const material = materials.find((m) => m.id === s.materialId) ?? null
  const kerf = material ? (material.kerfX + material.kerfY) / 2 : s.kerf
  const bed = s.bed === 'custom' ? { width: s.sheetWidth, height: s.sheetHeight } : BED_PRESETS[s.bed].bed

  const placed = useMemo(() => (design.design ? placeArtwork(design.design.doc, s.width > 0 ? s.width : null) : null), [design.design, s.width])
  const built = useMemo((): { sign: SplitSign } | { error: string } | null => {
    if (!placed) return null
    try {
      return {
        sign: splitSign({
          art: placed.group,
          width: placed.width,
          height: placed.height,
          board: s.board,
          margin: s.margin,
          corner: s.corner,
          join: s.join,
          columns: s.columns,
          rows: s.rows,
          bed,
          bedMargin: BED_MARGIN,
          kerf,
          fit: s.fit,
          backing: s.backing,
          marks: s.marks
        })
      }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, s.board, s.margin, s.corner, s.join, s.columns, s.rows, bed.width, bed.height, kerf, s.fit, s.backing, s.marks])
  const sign = built && 'sign' in built ? built.sign : null
  const error = built && 'error' in built ? built.error : null

  const picture = useMemo((): { group: FlatGroup; labels: { n: number; x: number; y: number }[] } | null => {
    if (!sign || !placed) return null
    const children: FlatNode[] = [{ type: 'group', id: 'art', children: placed.group.children }]
    children.push({ type: 'path', subpaths: regionToCurves(sign.board), style: guideStyle() })
    const joins = sign.joins.map((pts) => ({ start: pts[0], segs: pts.slice(1).map((p, i) => lineSeg(pts[i], p)), closed: false }))
    children.push({ type: 'path', subpaths: joins, style: { ...cutStyle(), strokeWidth: 1 } })
    if (s.marks && sign.marks.length) children.push({ type: 'path', subpaths: sign.marks.map((m) => ({ start: m[0], segs: [lineSeg(m[0], m[1])], closed: false })), style: { ...scoreStyle(), strokeWidth: 1 } })
    const labels = sign.pieces.map((p) => {
      const at = roomyPoint(p.region, 5) ?? { x: p.bounds.x + p.bounds.width / 2, y: p.bounds.y + p.bounds.height / 2 }
      return { n: p.number, x: at.x, y: at.y }
    })
    return { group: { type: 'group', children }, labels }
  }, [sign, placed, s.marks])

  const load = (file: SourceFile): void => design.set(openDrawing(file))
  const open = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open the design', filters: SVG_FILTER })
      if (file) load(file)
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const pieceFile = async (p: SignPiece, front: boolean, total: number): Promise<{ name: string; data: string }> => {
    if (!sign || !placed) throw new Error('Nothing to save.')
    const cut = grow(p.region, kerf / 2 - s.fit / 2)
    const b = regionBounds(cut)!
    const move = translate(-b.x + PAGE, -b.y + PAGE)
    const children: FlatNode[] = []
    if (front) {
      const art = artOver(placed.group, p.region, s.board === 'design')
      const pictures = (await Promise.all(art.images.map((img) => pictureOver(img, p.region)))).filter((x): x is FlatImage => !!x)
      if (pictures.length) children.push({ type: 'group', id: 'pictures', label: 'Pictures', children: pictures })
      if (art.group.children.length) children.push({ type: 'group', id: 'artwork', label: 'Artwork', children: art.group.children })
      const marks = s.marks ? marksOver(sign.marks, p.region) : null
      if (marks) children.push({ type: 'group', id: 'marks', label: 'Marks across the joins', children: [marks] })
    }
    children.push({ type: 'group', id: 'cut', label: 'Cut', children: [{ type: 'path', subpaths: regionToCurves(cut), style: cutStyle() }] })
    const group = transformGroup({ type: 'group', children }, move)
    const name = `${front ? 'sign' : 'backing'} piece ${two(p.number)} of ${two(total)}.svg`
    const data = serializeSvg(group, {
      widthMm: b.width + 2 * PAGE,
      heightMm: b.height + 2 * PAGE,
      toCanvas: IDENTITY,
      dpi: LASER_DPI,
      title: `${front ? 'Sign' : 'Backing'} piece ${p.number} of ${total}`,
      comment:
        `Piece ${p.number} of ${total} (row ${p.row}, column ${p.column}) of a sign ${mm(sign.bounds.width)} x ${mm(sign.bounds.height)} mm${front ? `, with ${JOINS[s.join].label.toLowerCase()} joins` : ', backing board'}. ` +
        `${front ? 'Engrave the artwork, then cut the red outline. ' : ''}${p.turned ? 'Turn it a quarter to fit the bed. ' : ''}Drawn larger by half the kerf of ${mm(kerf)} mm${s.fit ? `, smaller by half the fit of ${mm(s.fit)} mm` : ''}.`
    })
    return { name, data }
  }

  const save = async (): Promise<void> => {
    if (!sign) return
    setMessage(null)
    setSaving(true)
    try {
      const folder = await platform.chooseFolder('Choose a folder for the pieces')
      if (!folder) return
      const files = [
        ...(await Promise.all(sign.pieces.map((p) => pieceFile(p, true, sign.pieces.length)))),
        ...(await Promise.all(sign.backing.map((p) => pieceFile(p, false, sign.backing.length))))
      ]
      for (const f of files) await platform.writeToFolder(folder.id, f.name, f.data)
      setMessage({ tone: 'good', text: `Saved ${files.length} files in ${folder.name}` })
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setSaving(false)
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 4 : 2, step: u.unit === 'in' ? 0.002 : 0.05 }
  const dd = u.unit === 'in' ? 2 : 1
  const small = (v: number): string => `${+(v * u.factor).toFixed(u.unit === 'in' ? 4 : 2)} ${u.unit}`
  const turned = sign ? sign.pieces.filter((p) => p.turned).length : 0

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Big sign">
        <PanelSection id="sign-splitter.design" title="1. The design">
          <Button full onClick={() => void open()}>
            <FolderOpen size={14} /> {design.design ? 'Open another design…' : 'Open the design…'}
          </Button>
          {design.design ? (
            <p className="m-0 text-[12.5px] leading-snug text-muted">
              {design.design.name}
              {placed ? `, ${u.num(placed.width, dd)} × ${u.fmt(placed.height, dd)}` : ''}.
            </p>
          ) : (
            <p className="m-0 text-[12.5px] leading-snug text-muted">
              An SVG file larger than the bed. Black is engraved; a red outline can be the board.{' '}
              <button
                type="button"
                data-sample
                className="text-accent underline"
                onClick={() => {
                  try {
                    load(fileOf('sample sign.svg', SAMPLE))
                  } catch (e) {
                    setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
                  }
                }}
              >
                or try it with a sample sign
              </button>
            </p>
          )}
          <Field label="Width" hint="The design's width on the sign; 0 keeps the file's own size.">
            <NumberInput ariaLabel="Sign width" value={s.width} onChange={(width) => s.patch({ width })} min={0} {...num} />
          </Field>
        </PanelSection>

        <PanelSection id="sign-splitter.board" title="2. Board and joins">
          <Field label="Board">
            <Segmented
              ariaLabel="Board"
              value={s.board}
              onChange={(board) => s.patch({ board })}
              options={(Object.keys(BOARDS) as BoardShape[]).map((value) => ({ value, label: BOARDS[value].label, title: BOARDS[value].about }))}
            />
          </Field>
          {s.board !== 'design' && (
            <Field label="Room round it">
              <NumberInput ariaLabel="Room round the design" value={s.margin} onChange={(margin) => s.patch({ margin })} min={0} {...num} />
            </Field>
          )}
          {s.board === 'rounded' && (
            <Field label="Corners">
              <NumberInput ariaLabel="Board corners" value={s.corner} onChange={(corner) => s.patch({ corner })} min={0} {...num} />
            </Field>
          )}
          <Segmented
            full
            ariaLabel="Joins"
            value={s.join}
            onChange={(join) => s.patch({ join })}
            options={(Object.keys(JOINS) as JoinShape[]).map((value) => ({ value, label: JOINS[value].label, title: JOINS[value].about }))}
          />
          <p className="m-0 text-[12.5px] leading-snug text-muted">{JOINS[s.join].about}</p>
          <Field label="Columns" hint="0 for as few as fit the bed.">
            <NumberInput ariaLabel="Columns" value={s.columns} onChange={(v) => s.patch({ columns: Math.round(v) })} min={0} max={20} step={1} decimals={0} />
          </Field>
          <Field label="Rows">
            <NumberInput ariaLabel="Rows" value={s.rows} onChange={(v) => s.patch({ rows: Math.round(v) })} min={0} max={20} step={1} decimals={0} />
          </Field>
          <Toggle checked={s.backing} onChange={(backing) => s.patch({ backing })} label="A backing board, its joins set off from the front's" />
          <Toggle checked={s.marks} onChange={(marks) => s.patch({ marks })} label="Marks across the joins, to line the pieces up" />
        </PanelSection>

        <PanelSection id="sign-splitter.material" title="3. Material and bed">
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
          <Field label="Fit" hint="Play in the joins: a little makes them go together without force.">
            <NumberInput ariaLabel="Fit" value={s.fit} onChange={(fit) => s.patch({ fit })} min={-1} max={1} {...fine} />
          </Field>
          <Field label="Bed">
            <Select
              ariaLabel="Bed"
              value={s.bed}
              onChange={(b: BedPreset) => s.patch({ bed: b })}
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
                <NumberInput ariaLabel="Bed width" value={s.sheetWidth} onChange={(sheetWidth) => s.patch({ sheetWidth })} min={50} {...num} />
              </Field>
              <Field label="Bed depth">
                <NumberInput ariaLabel="Bed depth" value={s.sheetHeight} onChange={(sheetHeight) => s.patch({ sheetHeight })} min={50} {...num} />
              </Field>
            </>
          )}
        </PanelSection>
      </ToolPanel>

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-2 py-1.5">
          <PanelToggle side="left" />
          <span className="text-[12.5px] text-muted">{sign ? `${sign.columns} × ${sign.rows} pieces` : ''}</span>
          <div className="ml-auto">
            <PanelToggle side="right" />
          </div>
        </div>
        <div className="min-h-0 flex-1">
          {sign && picture && (
            <FlatPreview
              group={picture.group}
              bounds={sign.bounds}
              ariaLabel="The sign in pieces"
              caption={`${u.num(sign.bounds.width, dd)} × ${u.fmt(sign.bounds.height, dd)}`}
              legend={
                <>
                  <LegendItem color={CUT_COLOR}>joins</LegendItem>
                  <LegendItem color={GUIDE_COLOR}>board</LegendItem>
                  {s.marks && <LegendItem color={SCORE_COLOR}>marks</LegendItem>}
                </>
              }
              overlay={(scale) => (
                <g data-pieces={picture.labels.length}>
                  {picture.labels.map((l) => (
                    <text key={l.n} x={l.x} y={l.y} fontSize={16 * scale} textAnchor="middle" dominantBaseline="middle" fill={CUT_COLOR} stroke="#fff" strokeWidth={3 * scale} paintOrder="stroke">
                      {l.n}
                    </text>
                  ))}
                </g>
              )}
            />
          )}
          {!design.design && <div className="flex h-full items-center justify-center px-8 text-center text-muted">Open a design larger than the bed to split it into pieces.</div>}
          {error && <div className="flex h-full items-center justify-center px-8 text-center text-muted">{error}</div>}
        </div>
      </main>

      <ToolPanel side="right" label="Pieces and save">
        <PanelSection id="sign-splitter.save" title="4. Check and save" problem={!!error}>
          {error && <Note tone="bad">{error}</Note>}
          {sign && (
            <div data-sign className="flex flex-col gap-1">
              <Readout label="Sign" value={`${u.num(sign.bounds.width, dd)} × ${u.fmt(sign.bounds.height, dd)}`} />
              <Readout label="Pieces" value={`${sign.pieces.length} (${sign.columns} × ${sign.rows})`} />
              {sign.backing.length > 0 && <Readout label="Backing pieces" value={`${sign.backing.length}`} />}
              {sign.pieces.map((p) => (
                <Readout key={p.number} label={`Piece ${p.number}`} value={`${u.num(p.bounds.width, dd)} × ${u.fmt(p.bounds.height, dd)}${p.turned ? ', turned' : ''}`} />
              ))}
            </div>
          )}
          {turned > 0 && <Note tone="info">{turned === 1 ? 'One piece fits' : `${turned} pieces fit`} the bed only turned a quarter: turn {turned === 1 ? 'it' : 'them'} in xTool Studio.</Note>}
          {sign?.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          <Button full variant="primary" disabled={!sign || saving} onClick={() => void save()}>
            <Download size={14} /> Save {sign ? sign.pieces.length + sign.backing.length : ''} files…
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            Each piece is a file of its own with its part of the artwork: engrave it and cut it in one job, and the engraving runs on across the joins. The numbers show where each piece goes.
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
