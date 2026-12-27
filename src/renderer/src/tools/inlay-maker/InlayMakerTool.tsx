import { keep, useBackground } from '../../background/client'
import type { InlayJob } from '../../background/jobs'
import { Download } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useMaterials } from '../../app/materials'
import { readDrawing } from '../../app/drawing'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { type SourceFile, fileOf } from '../../app/toolProject'
import { useAppUnits } from '../../app/units'
import { placeArtwork } from '../../core/shape/cutOutline'
import { INLAY_THIN_COLOR, type Inlay, type InlayFiles, MAX_COLOURS, backgroundColour, visibleColours } from '../../core/shape/inlay'
import { CUT_COLOR, ENGRAVE_COLOR, GUIDE_COLOR, SCORE_COLOR } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { translate } from '../../core/svg/transform'
import type { FlatGroup, Rect } from '../../core/svg/types'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Segmented, Select, Stat, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { type ColourChoice, useInlay, useInlayArtwork } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]

/** A small design to try the tool with before opening a file: a disc, a star on it and a dot on the star. */
const SAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="60mm" viewBox="0 0 60 60">
  <circle cx="30" cy="30" r="30" fill="#7a4a21"/>
  <path d="M30 6L35.39 22.58H52.83L38.72 32.83 44.11 49.42 30 39.17 15.89 49.42 21.28 32.83 7.17 22.58H24.61z" fill="#e9cf9c"/>
  <circle cx="30" cy="30" r="4" fill="#2b1a10"/>
</svg>`

function mm(v: number): string {
  return String(+v.toFixed(2))
}

interface Built {
  made: Inlay
  files: InlayFiles
  whole: FlatGroup
  /** the finished design without the page's margin */
  bounds: Rect
}

export function InlayMakerTool(): ReactNode {
  const s = useInlay()
  const art = useInlayArtwork()
  const u = useAppUnits()
  const materials = useMaterials((m) => m.materials)
  const loadMaterials = useMaterials((m) => m.load)
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  /** what the preview shows: the finished piece, the base's file, or the file of one part by its place */
  const [view, setView] = useState('whole')

  useEffect(() => {
    void loadMaterials()
  }, [loadMaterials])

  const placed = useMemo(() => (art.doc ? placeArtwork(art.doc, art.width) : null), [art.doc, art.width])
  const read = useMemo(() => (placed ? visibleColours(placed.group) : null), [placed])
  const background = useMemo(() => (read ? backgroundColour(read.colours) : null), [read])
  const tooMany = !!read && read.colours.length > MAX_COLOURS

  const kerfOf = (id: string): number | null => {
    const m = materials.find((x) => x.id === id)
    return m ? (m.kerfX + m.kerfY) / 2 : null
  }
  const choiceOf = (color: string, i: number): ColourChoice => art.choices[color] ?? { material: i === background ? 'base' : '', kerf: s.plugKerf }
  const baseKerf = kerfOf(s.baseMaterialId) ?? s.baseKerf
  // A material that has been deleted since falls back to the kerf typed in.
  const kerfs = (read?.colours ?? []).map((c, i) => {
    const choice = choiceOf(c.color, i)
    return choice.material === 'base' ? null : (kerfOf(choice.material) ?? choice.kerf)
  })
  const kerfKey = kerfs.join(',')

  const problem = !read
    ? null
    : tooMany
      ? `This design has ${read.colours.length} colours. An inlay takes up to ${MAX_COLOURS}: bring the colours down in your drawing program first.`
      : read.colours.length === 0
        ? 'Nothing in this file is a filled or outlined shape. Text has to be converted to outlines first.'
        : null
  // the pieces are worked out in the background: a detailed design takes a while
  const job = useMemo(
    (): InlayJob | null =>
      read && !problem
        ? {
            colours: keep(read.colours),
            options: { baseKerf, kerfs, radius: s.radius, fit: s.fit, minWidth: s.minWidth },
            files: { mirror: s.mirror, numbers: s.numbers, pocket: s.pocket },
            numbers: s.numbers !== 'none'
          }
        : null,
    // kerfKey stands for the list of kerfs, which is a new list on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [read, problem, baseKerf, kerfKey, s.radius, s.fit, s.minWidth, s.mirror, s.numbers, s.pocket]
  )
  const worked = useBackground('inlay', job)
  const built: Built | { error: string } | null = problem ? { error: problem } : worked.error ? { error: worked.error } : worked.value
  const ok = built && !('error' in built) ? built : null

  const load = (file: SourceFile): void => {
    art.open(file, readDrawing(file))
    setView('whole')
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

  const pieces = ok ? ok.made.parts.flatMap((p) => p.pieces) : []
  const unnumbered = pieces.filter((p) => !p.label).length
  const thinPlugs = ok ? ok.made.parts.some((p) => p.thin.length > 0) : false
  const thinBase = ok ? ok.made.thinBase.length > 0 : false
  const colourName = (i: number): string => `Colour ${i + 1}`
  const span = (numbers: number[]): string => (numbers.length === 1 ? `piece ${numbers[0]}` : `pieces ${numbers[0]} to ${numbers[numbers.length - 1]}`)

  const save = async (): Promise<void> => {
    if (!ok || busy) return
    setMessage(null)
    setBusy(true)
    try {
      const folder = await platform.chooseFolder('Choose a folder for the inlay files')
      if (!folder) return
      const { page } = ok.made
      const base = (art.name ?? 'inlay').replace(/\.svg$/i, '')
      const write = (group: FlatGroup, title: string, comment: string): string =>
        serializeSvg(group, { widthMm: page.width, heightMm: page.height, toCanvas: translate(-page.x, -page.y), dpi: LASER_DPI, title, comment })
      const fit = s.fit === 0 ? 'size for size' : s.fit > 0 ? `${mm(s.fit)} mm tighter than size for size` : `with a gap of ${mm(-s.fit)} mm`
      const where = ' The green lines show where each piece goes; they are not lasered.'
      await platform.writeToFolder(
        folder.id,
        `${base} inlay base.svg`,
        write(
          ok.files.base,
          'Inlay: the base',
          `The pocket for ${pieces.length} inlaid ${pieces.length === 1 ? 'piece' : 'pieces'}, drawn for a kerf of ${mm(baseKerf)} mm and a fit ${fit}. ` +
            `${s.pocket === 'cut' ? 'The red line is cut.' : 'The black area is engraved to the depth of the inlay.'}${where}`
        )
      )
      for (let k = 0; k < ok.made.parts.length; k++) {
        const part = ok.made.parts[k]
        const marks = s.numbers === 'score' ? ' The blue numbers are scored.' : s.numbers === 'guide' ? ' The green numbers are not lasered.' : ''
        await platform.writeToFolder(
          folder.id,
          `${base} inlay colour ${part.colour + 1}.svg`,
          write(
            ok.files.parts[k],
            `Inlay: ${colourName(part.colour).toLowerCase()}`,
            `${span(part.pieces.map((p) => p.number))} of the inlay, in the colour ${part.color} of the design, drawn for a kerf of ${mm(part.kerf)} mm. The red lines are cut.${marks}` +
              (s.mirror ? ' The pieces are turned over: put them in face down.' : '')
          )
        )
      }
      setMessage({ tone: 'good', text: `Saved ${ok.made.parts.length + 1} files in ${folder.name}` })
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 4 : 2, step: u.unit === 'in' ? 0.001 : 0.01 }
  const d = u.unit === 'in' ? 2 : 1
  // kerfs and radii are tenths and hundredths of a millimetre: a decimal more than usual, without trailing noughts
  const small = (v: number): string => `${+(v * u.factor).toFixed(u.unit === 'in' ? 4 : 3)} ${u.unit}`
  const materialOptions = materials.map((m) => ({ value: m.id, label: `${m.name}, ${mm(m.thickness)} mm` }))

  const partAt = view.startsWith('part:') ? Number(view.slice(5)) : -1
  const shownPart = ok && partAt >= 0 ? ok.made.parts.findIndex((p) => p.colour === partAt) : -1
  const showing = !ok ? null : view === 'base' ? 'base' : shownPart >= 0 ? 'part' : 'whole'
  const views = [
    { value: 'whole', label: 'The finished piece' },
    { value: 'base', label: 'File: the base' },
    ...(ok ? ok.made.parts.map((p) => ({ value: `part:${p.colour}`, label: `File: ${colourName(p.colour).toLowerCase()}` })) : [])
  ]

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Design, materials and fit">
        <PanelSection id="inlay-maker.design" title="1. Design">
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            Turns a design into a pocket in the base and a plug for every colour, each drawn for the kerf of its own
            material so that the cut parts press together.
          </p>
          <Button onClick={() => void openArtwork()}>{art.doc ? 'Open another design…' : 'Open a design (SVG)…'}</Button>
          {!art.doc && (
            <button
              type="button"
              data-sample
              onClick={() => load(fileOf('sample-medallion.svg', SAMPLE))}
              className="self-start text-[12px] text-accent underline-offset-2 hover:underline"
            >
              or try it with a sample medallion
            </button>
          )}
          {art.doc && placed && (
            <>
              <p className="m-0 truncate text-[12px] text-faint" title={art.name ?? ''}>
                {art.name}
              </p>
              <Field label="Design width" hint={`Height follows: ${u.fmt(placed.height, d)}. The file makes it ${u.fmt(placed.fileWidth, d)} wide.`}>
                <NumberInput value={placed.width} onChange={(w) => w > 0 && art.setWidth(w)} min={1} {...num} />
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
              in the design are left out: an inlay is made of filled shapes.
            </Note>
          )}
        </PanelSection>

        <PanelSection id="inlay-maker.materials" title="2. Materials">
          <Field
            label="Base"
            hint={
              s.pocket === 'engrave'
                ? 'For an engraved pocket this is how much wider the engraving comes out than it is drawn. Find it with a trial piece.'
                : 'Pick a material measured with the kerf tool, or type the kerf in.'
            }
          >
            <Select
              ariaLabel="Base material"
              width={150}
              value={kerfOf(s.baseMaterialId) === null ? '' : s.baseMaterialId}
              onChange={(baseMaterialId) => s.patch({ baseMaterialId })}
              options={[{ value: '', label: 'Kerf typed in' }, ...materialOptions]}
            />
          </Field>
          {kerfOf(s.baseMaterialId) === null ? (
            <Field label="Base kerf">
              <NumberInput ariaLabel="Base kerf" value={s.baseKerf} onChange={(baseKerf) => s.patch({ baseKerf })} min={0} max={2} {...fine} />
            </Field>
          ) : (
            <p className="m-0 text-[12px] text-faint">Kerf {small(baseKerf)}, as measured.</p>
          )}
          <Field label="Pocket">
            <Segmented
              ariaLabel="Pocket"
              value={s.pocket}
              onChange={(pocket) => s.patch({ pocket })}
              options={[
                { value: 'cut', label: 'Cut through', title: 'The pocket is a hole right through the base; base and plugs are the same thickness' },
                { value: 'engrave', label: 'Engraved', title: 'The pocket is engraved to a depth and the plugs are glued into it' }
              ]}
            />
          </Field>
          {s.pocket === 'engrave' && (
            <Note>
              How deep an engraving goes can only be found by trial. Engrave a small pocket first, measure its depth,
              and use plug material a little thicker so it can be sanded flush.
            </Note>
          )}
          {read && !tooMany && read.colours.length > 0 && (
            <div className="flex flex-col gap-2.5 border-t border-line pt-2.5">
              {read.colours.map((c, i) => {
                const choice = choiceOf(c.color, i)
                const known = choice.material === 'base' || choice.material === '' || kerfOf(choice.material) !== null
                const value = known ? choice.material : ''
                const part = ok?.made.parts.find((p) => p.colour === i)
                return (
                  <div key={c.color} data-colour={i} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 text-text">
                        <span className="inline-block h-3.5 w-3.5 shrink-0 rounded-sm border border-line-strong" style={{ background: c.color }} />
                        {colourName(i)}
                      </span>
                      <Select
                        ariaLabel={`Material for ${colourName(i).toLowerCase()}`}
                        width={150}
                        value={value}
                        onChange={(material) => {
                          art.choose(c.color, { ...choice, material })
                          if (material === 'base' && view === `part:${i}`) setView('whole')
                        }}
                        options={[{ value: '', label: 'Kerf typed in' }, ...materialOptions, { value: 'base', label: 'Leave to the base' }]}
                      />
                    </div>
                    {value === '' && (
                      <Field label="Kerf">
                        <NumberInput
                          ariaLabel={`Kerf for ${colourName(i).toLowerCase()}`}
                          value={choice.kerf}
                          onChange={(kerf) => {
                            art.choose(c.color, { material: '', kerf })
                            s.patch({ plugKerf: kerf })
                          }}
                          min={0}
                          max={2}
                          {...fine}
                        />
                      </Field>
                    )}
                    <p className="m-0 text-[12px] leading-snug text-faint">
                      {value === 'base'
                        ? i === background && !art.choices[c.color]
                          ? 'A rectangle behind everything else: taken as the board, not as a part.'
                          : 'Not inlaid: the base shows here.'
                        : part
                          ? `${span(part.pieces.map((p) => p.number))}${value !== '' ? `, kerf ${small(part.kerf)}` : ''}`
                          : 'Nothing of it is left to cut.'}
                    </p>
                  </div>
                )
              })}
            </div>
          )}
        </PanelSection>

        <PanelSection id="inlay-maker.fit" title="3. Fit">
          <Field
            label="Fit"
            hint="0 makes the parts size for size. A little more makes them tighter, for a press fit; less than 0 leaves that much gap for glue."
          >
            <NumberInput ariaLabel="Fit" value={s.fit} onChange={(fit) => s.patch({ fit })} min={-1} max={1} {...fine} />
          </Field>
          <Field
            label="Corner radius"
            hint={
              ok && ok.made.radius > s.radius + 1e-9
                ? `Corners are rounded to ${small(ok.made.radius)}: the beam cannot cut a sharper inside corner, so the matching corner is rounded to suit.`
                : 'The beam cannot cut a sharp inside corner, so every corner is rounded at least to half the widest kerf.'
            }
          >
            <NumberInput ariaLabel="Corner radius" value={s.radius} onChange={(radius) => s.patch({ radius })} min={0} max={20} {...fine} />
          </Field>
          <Toggle checked={s.mirror} onChange={(mirror) => s.patch({ mirror })} label="Cut the plugs turned over" />
          <p className="m-0 text-[12px] leading-snug text-faint">
            A cut is a little wider at the top than at the bottom. Plugs cut turned over and put in face down slope the
            same way as the pocket and close the gap. Try it on scrap first: it only pays when the slope is larger than
            the play.
          </p>
          <Field label="Piece numbers">
            <Segmented
              ariaLabel="Piece numbers"
              value={s.numbers}
              onChange={(numbers) => s.patch({ numbers })}
              options={[
                { value: 'guide', label: 'Guide', title: 'Green numbers that show where each piece goes; they are not lasered' },
                { value: 'score', label: 'Scored', title: 'Numbers scored lightly onto the plugs; on the base they stay guides' },
                { value: 'none', label: 'None' }
              ]}
            />
          </Field>
          {s.numbers === 'score' && (
            <Note>
              {s.mirror
                ? 'The plugs go in face down, so the scored numbers end up hidden on the back.'
                : 'Scored numbers stay on the face of the plugs. Use guides unless they will be sanded off.'}
            </Note>
          )}
        </PanelSection>

        <PanelSection id="inlay-maker.save" title="4. Check and save">
          <Field label="Warn when narrower than">
            <NumberInput ariaLabel="Warn when narrower than" value={s.minWidth} onChange={(minWidth) => s.patch({ minWidth })} min={0} {...num} />
          </Field>
          {built && 'error' in built && <Note tone="bad">{built.error}</Note>}
          {ok && (
            <Stat
              label="Pieces"
              value={`${pieces.length} in ${ok.made.parts.length} ${ok.made.parts.length === 1 ? 'colour' : 'colours'}`}
              sub={`Pocket ${u.num(ok.bounds.width, d)} × ${u.fmt(ok.bounds.height, d)}`}
            />
          )}
          {ok && ok.made.lostDetail.length > 0 && (
            <Note tone="warn">
              {ok.made.lostDetail.map((i) => colourName(i)).join(', ')} {ok.made.lostDetail.length === 1 ? 'has' : 'have'} detail finer than the laser
              can cut. It was smoothed away or closed up. Make the design larger to keep it.
            </Note>
          )}
          {ok && (thinPlugs || thinBase) && (
            <Note tone="warn">
              {thinPlugs && thinBase ? 'Some plugs and some of the base between pockets are' : thinPlugs ? 'Some plugs are' : 'Some of the base between pockets is'}{' '}
              narrower than {u.fmt(s.minWidth, d)} and may break or burn away. They are marked in orange on the finished piece.
            </Note>
          )}
          {ok && s.pocket === 'cut' && ok.made.islands > 0 && (
            <Note>
              {ok.made.islands === 1 ? 'One piece of the base comes' : `${ok.made.islands} pieces of the base come`} loose when the pocket is
              cut, like the middle of an O. Keep {ok.made.islands === 1 ? 'it' : 'them'} and glue {ok.made.islands === 1 ? 'it' : 'them'} back in.
            </Note>
          )}
          {ok && s.numbers !== 'none' && unnumbered > 0 && (
            <Note>
              {unnumbered === 1 ? 'One piece is' : `${unnumbered} pieces are`} too small for a number.
            </Note>
          )}
          <Button full variant="primary" disabled={!ok || busy} onClick={() => void save()}>
            <Download size={14} /> {ok ? `Save ${ok.made.parts.length + 1} files…` : 'Save the files…'}
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            One file for the base and one for each colour, all on the same page, so a piece sits where its pocket is.
            Move the pieces closer together in xTool Studio to save material.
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
          {ok ? <Select ariaLabel="Show" width={190} value={showing === 'whole' ? 'whole' : view} onChange={setView} options={views} /> : <span className="text-muted">The inlay</span>}
        </div>
        <div className="min-h-0 flex-1">
          {ok && showing === 'whole' && (
            <FlatPreview
              group={ok.whole}
              bounds={ok.bounds}
              ariaLabel="The finished inlay"
              caption={`${u.num(ok.bounds.width, d)} × ${u.fmt(ok.bounds.height, d)}`}
              legend={(thinPlugs || thinBase) && <LegendItem color={INLAY_THIN_COLOR}>too thin</LegendItem>}
            />
          )}
          {ok && showing === 'base' && (
            <FlatPreview
              group={ok.files.base}
              bounds={ok.made.page}
              ariaLabel="The file for the base"
              caption={`Base, kerf ${small(baseKerf)}`}
              legend={
                <>
                  {s.pocket === 'cut' ? <LegendItem color={CUT_COLOR}>cut</LegendItem> : <LegendItem color={ENGRAVE_COLOR}>engrave</LegendItem>}
                  <LegendItem color={GUIDE_COLOR}>where the pieces go, not lasered</LegendItem>
                </>
              }
            />
          )}
          {ok && showing === 'part' && (
            <FlatPreview
              group={ok.files.parts[shownPart]}
              bounds={ok.made.page}
              ariaLabel={`The file for ${colourName(partAt).toLowerCase()}`}
              caption={`${colourName(partAt)}, kerf ${small(ok.made.parts[shownPart].kerf)}${s.mirror ? ', turned over' : ''}`}
              legend={
                <>
                  <LegendItem color={CUT_COLOR}>cut</LegendItem>
                  {s.numbers === 'guide' && <LegendItem color={GUIDE_COLOR}>guide, not lasered</LegendItem>}
                  {s.numbers === 'score' && <LegendItem color={SCORE_COLOR}>score</LegendItem>}
                </>
              }
            />
          )}
          {!ok && (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">
              {built && 'error' in built ? built.error : 'Open a design to see its pocket and plugs.'}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
