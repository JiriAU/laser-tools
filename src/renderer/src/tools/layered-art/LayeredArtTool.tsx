import { keep, useBackground } from '../../background/client'
import type { LayeredJob } from '../../background/jobs'
import { Download } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useMaterials } from '../../app/materials'
import { readDrawing } from '../../app/drawing'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { type SourceFile, fileOf } from '../../app/toolProject'
import { useAppUnits } from '../../app/units'
import { type Alignment, LAYER_THIN_COLOR, type LayerFiles, type Layered, MAX_LAYERS, spacerCount } from '../../core/layered/layered'
import { placeArtwork } from '../../core/shape/cutOutline'
import { visibleColours } from '../../core/shape/inlay'
import { CUT_COLOR, GUIDE_COLOR, SCORE_COLOR } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { translate } from '../../core/svg/transform'
import type { FlatGroup } from '../../core/svg/types'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Segmented, Select, Stat, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { Stack3D } from './Stack3D'
import { useLayered, useLayeredArtwork } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
/** More colours than this is a picture, not a design to layer. */
const MAX_COLOURS = 24

/** A scene to try the tool with: sky, sun, mountains, hills and trees, drawn back to front. The trees stand on the bottom edge, so a frame holds them. */
const MOUNTAINS = `<svg xmlns="http://www.w3.org/2000/svg" width="120mm" height="80mm" viewBox="0 0 120 80">
  <rect width="120" height="80" fill="#bcd6e8"/>
  <circle cx="88" cy="30" r="12" fill="#f4c95d"/>
  <path d="M0 80V52L18 34 32 46 50 24 66 42 80 32 100 50 112 40 120 46V80Z" fill="#7d93ad"/>
  <path d="M0 80V62C20 52 36 66 56 60S96 62 120 56V80Z" fill="#4f7a5a"/>
  <path d="M14 44L22 66H15.5V80H12.5V66H6Z M30 50L36 68H31.5V80H28.5V68H24Z M100 46L108 66H101.5V80H98.5V66H92Z" fill="#24402c"/>
</svg>`

const petals = (n: number, cy: number, rx: number, ry: number, fill: string): string =>
  `<g fill="${fill}">${Array.from({ length: n }, (_, i) => `<ellipse cx="30" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${(360 / n) * i} 30 30)"/>`).join('')}</g>`

/** A flower of three layers to stack on pins: twelve petals, eight smaller ones on them, and a disc in the middle. */
const FLOWER = `<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="60mm" viewBox="0 0 60 60">
  ${petals(12, 14, 5.5, 13, '#c0583e')}
  ${petals(8, 18, 5, 10, '#e39a5a')}
  <circle cx="30" cy="30" r="8" fill="#f3d27a"/>
</svg>`

function mm(v: number): string {
  return String(+v.toFixed(2))
}

/** "Layer 2", "Layers 2 and 5", "Layers 1, 3 and 4" */
function layerList(numbers: number[]): string {
  if (numbers.length === 1) return `Layer ${numbers[0]}`
  return `Layers ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`
}

interface Built {
  made: Layered
  files: LayerFiles
  front: FlatGroup
}

export function LayeredArtTool(): ReactNode {
  const s = useLayered()
  const art = useLayeredArtwork()
  const u = useAppUnits()
  const materials = useMaterials((m) => m.materials)
  const loadMaterials = useMaterials((m) => m.load)
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  /** what the main view shows: the stack in 3D, the stack from the front, or the file of one layer or of the spacer */
  const [view, setView] = useState('stack')

  useEffect(() => {
    void loadMaterials()
  }, [loadMaterials])

  const placed = useMemo(() => (art.doc ? placeArtwork(art.doc, art.width) : null), [art.doc, art.width])
  const read = useMemo(() => (placed ? visibleColours(placed.group) : null), [placed])
  const colours = read?.colours ?? []
  const tooMany = colours.length > MAX_COLOURS
  const layerOf = colours.map((c, i) => (c.color in art.layers ? art.layers[c.color] : i))
  const layerKey = layerOf.join(',')
  const material = materials.find((m) => m.id === s.materialId)
  const thickness = material?.thickness ?? s.thickness
  const under = s.align === 'frame' ? s.under : 'solid'

  const problem = !read
    ? null
    : read.colours.length === 0
      ? 'Nothing in this file is a filled or outlined shape. Text has to be converted to outlines first.'
      : tooMany
        ? `This design has ${read.colours.length} colours. Bring them down to ${MAX_LAYERS} or so in your drawing program: every colour is a sheet.`
        : null
  // the sheets are worked out in the background: a detailed design takes a while
  const job = useMemo((): LayeredJob | null => {
    if (!read || problem) return null
    const align: Alignment =
      s.align === 'frame'
        ? { kind: 'frame', shape: s.frameShape, width: s.frameWidth, solidBack: s.solidBack, spacers: s.spacers }
        : s.align === 'holes'
          ? { kind: 'holes', count: s.holeCount, diameter: s.holeDiameter }
          : { kind: 'none' }
    return { colours: keep(read.colours), options: { layerOf, under, align, numbers: s.numbers, minWidth: s.minWidth } }
    // layerKey stands for the list of layers, which is a new list on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read, problem, layerKey, under, s.align, s.frameShape, s.frameWidth, s.solidBack, s.spacers, s.holeCount, s.holeDiameter, s.numbers, s.minWidth])
  const worked = useBackground('layered', job)
  const built: Built | { error: string } | null = problem ? { error: problem } : worked.error ? { error: worked.error } : worked.value
  const ok = built && !('error' in built) ? built : null
  const made = ok?.made ?? null

  const load = (file: SourceFile): void => {
    art.open(file, readDrawing(file))
    setView('stack')
  }

  const openArtwork = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open a design', filters: SVG_FILTER })
      if (file) load(file)
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const layerCount = made?.layers.length ?? 0
  const spacers = made ? spacerCount(made) : 0
  const loose = made ? made.layers.filter((l) => l.pieces > 1) : []
  const loosePieces = loose.reduce((n, l) => n + l.pieces - 1, 0)
  const thinLayers = made ? made.layers.filter((l) => l.thin.length > 0).map((l) => l.number) : []
  const unnumbered = made && s.numbers !== 'none' ? made.layers.filter((l) => !l.label).map((l) => l.number) : []
  const front = ok?.front ?? null
  const showing = made && view.startsWith('layer:') && Number(view.slice(6)) <= layerCount ? Number(view.slice(6)) : 0

  const save = async (): Promise<void> => {
    if (!ok || busy) return
    setMessage(null)
    setBusy(true)
    try {
      const folder = await platform.chooseFolder('Choose a folder for the layer files')
      if (!folder) return
      const { page } = ok.made
      const base = (art.name ?? 'layered').replace(/\.svg$/i, '')
      const write = (group: FlatGroup, title: string, comment: string): string =>
        serializeSvg(group, { widthMm: page.width, heightMm: page.height, toCanvas: translate(-page.x, -page.y), dpi: LASER_DPI, title, comment })
      const n = ok.made.layers.length
      for (const layer of ok.made.layers) {
        const where = layer.number === 1 ? 'the back' : layer.number === n ? 'the front' : `${layer.number} from the back`
        const number = !layer.label ? '' : layer.label.hidden ? ' Its number is scored in blue where the next sheet covers it.' : ' Its number is a green guide that is not lasered.'
        await platform.writeToFolder(
          folder.id,
          `${base} layer ${layer.number} of ${n}.svg`,
          write(ok.files.layers[layer.number - 1], `Layer ${layer.number} of ${n}`, `Layer ${layer.number} of ${n}, ${where}. The red lines are cut.${number}`)
        )
      }
      if (ok.files.spacer) {
        await platform.writeToFolder(
          folder.id,
          `${base} spacer.svg`,
          write(ok.files.spacer, 'Spacer', `A spacer: the frame alone. Cut ${spacers} of these and put ${ok.made.spacersBetween} between every two layers. The red lines are cut.`)
        )
      }
      setMessage({ tone: 'good', text: `Saved ${n + (ok.files.spacer ? 1 : 0)} files in ${folder.name}` })
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const d = u.unit === 'in' ? 2 : 1
  const materialOptions = materials.map((m) => ({ value: m.id, label: `${m.name}, ${mm(m.thickness)} mm` }))
  const layerOptions = [...colours.map((_, i) => ({ value: String(i), label: `Layer ${i + 1}` })), { value: 'out', label: 'Leave out' }]
  const views = [
    { value: 'stack', label: 'The stack in 3D' },
    { value: 'front', label: 'From the front' },
    ...(made ? made.layers.map((l) => ({ value: `layer:${l.number}`, label: `File: layer ${l.number}` })) : []),
    ...(made?.spacer ? [{ value: 'spacer', label: 'File: spacer' }] : [])
  ]
  const shownView = !made ? 'stack' : showing > 0 ? view : view === 'spacer' && made.spacer ? 'spacer' : view === 'front' ? 'front' : 'stack'

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Design, layers and lining up">
        <PanelSection id="layered-art.design" title="1. Design">
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            Splits a design into sheets that are cut one a colour and stacked, for shadow boxes and layered mandalas. What
            is drawn first is at the back.
          </p>
          <Button onClick={() => void openArtwork()}>{art.doc ? 'Open another design…' : 'Open a design (SVG)…'}</Button>
          <p className="m-0 text-[12px] text-faint">
              or try{' '}
              <button
                type="button"
                data-sample="mountains"
                onClick={() => {
                  s.patch({ align: 'frame' })
                  load(fileOf('sample-mountains.svg', MOUNTAINS))
                }}
                className="text-accent underline-offset-2 hover:underline"
              >
                a mountain scene in a frame
              </button>{' '}
              or{' '}
              <button
                type="button"
                data-sample="flower"
                onClick={() => {
                  s.patch({ align: 'holes' })
                  load(fileOf('sample-flower.svg', FLOWER))
                }}
                className="text-accent underline-offset-2 hover:underline"
              >
                a flower on pins
              </button>
            </p>
          {art.doc && placed && (
            <>
              <p className="m-0 truncate text-[12px] text-faint" title={art.name ?? ''}>
                {art.name}
              </p>
              <Field label="Design width" hint={`Height follows: ${u.fmt(placed.height, d)}. The file makes it ${u.fmt(placed.fileWidth, d)} wide.`}>
                <NumberInput ariaLabel="Design width" value={placed.width} onChange={(w) => w > 0 && art.setWidth(w)} min={1} {...num} />
              </Field>
            </>
          )}
          {art.doc?.diagnostics.map((g) => (
            <Note key={g.code} tone="warn">
              {g.message}
            </Note>
          ))}
          {read && (read.skipped.images > 0 || read.skipped.openLines > 0) && (
            <Note>
              {[read.skipped.images > 0 && 'Pictures', read.skipped.openLines > 0 && 'lines that do not close into a shape'].filter(Boolean).join(' and ')}{' '}
              in the design are left out: a layer is made of filled shapes.
            </Note>
          )}
        </PanelSection>

        <PanelSection id="layered-art.layers" title="2. Layers">
          {!read && <p className="m-0 text-[12px] text-faint">Open a design to see its colours.</p>}
          {read && !tooMany && colours.length > 0 && (
            <>
              <p className="m-0 text-[12px] leading-snug text-faint">
                Layer 1 is at the back. Colours put in the same layer are cut from one sheet.
              </p>
              {colours.map((c, i) => {
                const at = layerOf[i]
                const layer = made?.layers.find((l) => l.colours.includes(i))
                return (
                  <div key={c.color} data-layer-colour={i} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 text-text">
                        <span className="inline-block h-3.5 w-3.5 shrink-0 rounded-sm border border-line-strong" style={{ background: c.color }} />
                        Colour {i + 1}
                      </span>
                      <Select
                        ariaLabel={`Layer for colour ${i + 1}`}
                        width={130}
                        value={at === null ? 'out' : String(at)}
                        onChange={(v) => art.setLayer(c.color, v === 'out' ? null : Number(v))}
                        options={layerOptions}
                      />
                    </div>
                    <p className="m-0 text-[12px] text-faint">
                      {at === null
                        ? 'Left out.'
                        : layer
                          ? `Sheet ${layer.number} of ${layerCount}, ${layer.pieces === 1 ? 'one piece' : `${layer.pieces} pieces`}`
                          : 'Nothing of it is left.'}
                    </p>
                  </div>
                )
              })}
            </>
          )}
        </PanelSection>

        <PanelSection id="layered-art.align" title="3. Lining up">
          <Field label="Line up with">
            <Segmented
              ariaLabel="Line up with"
              value={s.align}
              onChange={(align) => s.patch({ align })}
              options={[
                { value: 'frame', label: 'Frame', title: 'Every sheet has the same frame round the design, so the edges line up' },
                { value: 'holes', label: 'Holes', title: 'Holes through every sheet at the same places, for pins or dowels' },
                { value: 'none', label: 'By eye', title: 'No frame and no holes: stack the sheets by eye' }
              ]}
            />
          </Field>
          {s.align === 'frame' && (
            <>
              <Field label="Frame shape">
                <Segmented
                  ariaLabel="Frame shape"
                  value={s.frameShape}
                  onChange={(frameShape) => s.patch({ frameShape })}
                  options={[
                    { value: 'rectangle', label: 'Rectangle' },
                    { value: 'circle', label: 'Circle' }
                  ]}
                />
              </Field>
              <Field label="Frame width" hint="Parts of the design that reach its edge are joined to the frame.">
                <NumberInput ariaLabel="Frame width" value={s.frameWidth} onChange={(frameWidth) => frameWidth > 0 && s.patch({ frameWidth })} min={0.5} {...num} />
              </Field>
              <Toggle checked={s.solidBack} onChange={(solidBack) => s.patch({ solidBack })} label="Solid back sheet" />
              <Field label="Spacers" hint="Frames without a design between every two layers, for depth and shadows.">
                <NumberInput ariaLabel="Spacers" value={s.spacers} onChange={(v) => s.patch({ spacers: Math.max(0, Math.min(4, Math.round(v))) })} min={0} max={4} step={1} decimals={0} />
              </Field>
              <Field label="Under the parts in front">
                <Segmented
                  ariaLabel="Under the parts in front"
                  value={s.under}
                  onChange={(under) => s.patch({ under })}
                  options={[
                    { value: 'solid', label: 'Solid', title: 'Every sheet also has the area of the sheets in front of it, so every part sits on material' },
                    { value: 'open', label: 'Open', title: 'Every sheet is only its own colours and the frame: the parts hang on the frame' }
                  ]}
                />
              </Field>
            </>
          )}
          {s.align === 'holes' && (
            <>
              <Field label="Holes">
                <Segmented
                  ariaLabel="Holes"
                  value={String(s.holeCount)}
                  onChange={(v) => s.patch({ holeCount: Number(v) })}
                  options={[
                    { value: '1', label: '1', title: 'One hole in the middle: the sheets can still turn' },
                    { value: '2', label: '2' },
                    { value: '3', label: '3' }
                  ]}
                />
              </Field>
              <Field label="Hole size" hint="The holes go where every sheet has material, as far apart as there is room.">
                <NumberInput ariaLabel="Hole size" value={s.holeDiameter} onChange={(holeDiameter) => holeDiameter > 0 && s.patch({ holeDiameter })} min={0.5} {...num} />
              </Field>
            </>
          )}
          {s.align === 'none' && <p className="m-0 text-[12px] leading-snug text-faint">Stack the sheets by eye, the numbers in order, and glue them.</p>}
        </PanelSection>

        <PanelSection id="layered-art.material" title="4. Material and numbers">
          <Field label="Material">
            <Select
              ariaLabel="Material"
              width={160}
              value={material ? material.id : ''}
              onChange={(materialId) => s.patch({ materialId })}
              options={[{ value: '', label: 'Thickness typed in' }, ...materialOptions]}
            />
          </Field>
          {material ? (
            <p className="m-0 text-[12px] text-faint">{u.fmt(material.thickness, 2)} thick, as measured.</p>
          ) : (
            <Field label="Thickness" hint="For the 3D view and the depth of the stack.">
              <NumberInput ariaLabel="Thickness" value={s.thickness} onChange={(t) => t > 0 && s.patch({ thickness: t })} min={0.1} {...num} />
            </Field>
          )}
          <Field label="Layer numbers">
            <Segmented
              ariaLabel="Layer numbers"
              value={s.numbers}
              onChange={(numbers) => s.patch({ numbers })}
              options={[
                { value: 'hidden', label: 'Hidden', title: 'Scored where the next sheet covers them' },
                { value: 'guide', label: 'Guide', title: 'Green numbers that are not lasered' },
                { value: 'none', label: 'None' }
              ]}
            />
          </Field>
          {s.numbers === 'hidden' && (
            <p className="m-0 text-[12px] leading-snug text-faint">
              Each number is scored where the next sheet covers it. The front sheet&apos;s would show, so it is a green guide
              that is not lasered.
            </p>
          )}
          <Field label="Warn when narrower than">
            <NumberInput ariaLabel="Warn when narrower than" value={s.minWidth} onChange={(minWidth) => s.patch({ minWidth })} min={0} {...num} />
          </Field>
        </PanelSection>

        <PanelSection id="layered-art.save" title="5. Check and save">
          {built && 'error' in built && <Note tone="bad">{built.error}</Note>}
          {made && (
            <Stat
              label="Stack"
              value={`${layerCount} ${layerCount === 1 ? 'layer' : 'layers'}${spacers > 0 ? `, ${spacers} ${spacers === 1 ? 'spacer' : 'spacers'}` : ''}`}
              sub={`Each sheet ${u.num(made.sheet.width, d)} × ${u.fmt(made.sheet.height, d)}, the stack ${u.fmt((layerCount + spacers) * thickness, d)} deep`}
            />
          )}
          {made && loose.length > 0 && (
            <Note tone="warn">
              {layerList(loose.map((l) => l.number))} {loose.length === 1 ? 'comes' : 'come'} out in more than one piece:{' '}
              {loosePieces === 1 ? 'one piece is' : `${loosePieces} pieces are`}{' '}
              {s.align === 'frame' ? 'not held by the frame' : 'loose'} and {loosePieces === 1 ? 'has' : 'have'} to be placed by hand. Join
              them in your drawing, to each other or to the edge of the design, to keep every layer in one piece.
            </Note>
          )}
          {made && thinLayers.length > 0 && (
            <Note tone="warn">
              {layerList(thinLayers)} {thinLayers.length === 1 ? 'has' : 'have'} parts narrower than {u.fmt(s.minWidth, d)} that may break or
              burn away. They are marked in orange in the view from the front.
            </Note>
          )}
          {made?.holeNote && <Note tone="warn">{made.holeNote}</Note>}
          {made && unnumbered.length > 0 && (
            <Note>
              {layerList(unnumbered)} {unnumbered.length === 1 ? 'has' : 'have'} no room for a number.
            </Note>
          )}
          <Button full variant="primary" disabled={!ok || busy} onClick={() => void save()}>
            <Download size={14} /> {made ? `Save ${layerCount + (made.spacer ? 1 : 0)} files…` : 'Save the files…'}
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            One file a layer{made?.spacer ? ' and one for the spacers' : ''}, all on the same page, so the sheets lie on top of
            each other in xTool Studio.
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
          {made ? <Select ariaLabel="Show" width={190} value={shownView} onChange={setView} options={views} /> : <span className="text-muted">The layers</span>}
        </div>
        <div className="min-h-0 flex-1">
          {made && shownView === 'stack' && <Stack3D made={made} thickness={thickness} />}
          {made && front && shownView === 'front' && (
            <FlatPreview
              group={front}
              bounds={made.sheet}
              ariaLabel="The stack from the front"
              caption={`${u.num(made.sheet.width, d)} × ${u.fmt(made.sheet.height, d)}`}
              legend={thinLayers.length > 0 && <LegendItem color={LAYER_THIN_COLOR}>too thin</LegendItem>}
            />
          )}
          {made && ok && showing > 0 && (
            <FlatPreview
              group={ok.files.layers[showing - 1]}
              bounds={made.page}
              ariaLabel={`The file for layer ${showing}`}
              caption={`Layer ${showing} of ${layerCount}`}
              legend={
                <>
                  <LegendItem color={CUT_COLOR}>cut</LegendItem>
                  {made.layers[showing - 1].label?.hidden && <LegendItem color={SCORE_COLOR}>number, scored</LegendItem>}
                  {made.layers[showing - 1].label && !made.layers[showing - 1].label?.hidden && <LegendItem color={GUIDE_COLOR}>number, not lasered</LegendItem>}
                </>
              }
            />
          )}
          {made && ok?.files.spacer && shownView === 'spacer' && (
            <FlatPreview
              group={ok.files.spacer}
              bounds={made.page}
              ariaLabel="The file for a spacer"
              caption={`Spacer, cut ${spacers}`}
              legend={<LegendItem color={CUT_COLOR}>cut</LegendItem>}
            />
          )}
          {!made && (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">
              {built && 'error' in built ? built.error : 'Open a design to see it split into layers.'}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
