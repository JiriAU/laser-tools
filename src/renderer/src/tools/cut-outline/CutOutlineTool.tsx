import { Download } from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'
import { readDrawing } from '../../app/drawing'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { type SourceFile, fileOf } from '../../app/toolProject'
import { useAppUnits } from '../../app/units'
import { type CutOutline, type Hanger, THIN_COLOR, cutFile, cutOutline, cutPreview, placeArtwork } from '../../core/shape/cutOutline'
import { regionOfArtwork } from '../../core/shape/region'
import { countPaths } from '../../core/svg/flatten'
import { CUT_COLOR, usesColor } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { translate } from '../../core/svg/transform'
import type { FlatGroup, Rect } from '../../core/svg/types'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Segmented, Stat } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { useCutArtwork, useCutOutline } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]

/** A small drawing to try the tool with before opening a file. */
const SAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="38mm" viewBox="0 0 40 38">
  <path d="M20 0l4.7 14.5H40L27.6 23.5 32.4 38 20 29 7.6 38l4.8-14.5L0 14.5h15.3z"/>
</svg>`

function mm(v: number): string {
  return String(+v.toFixed(2))
}

interface Built {
  outline: CutOutline
  file: { group: FlatGroup; page: Rect }
  preview: FlatGroup
}

export function CutOutlineTool(): ReactNode {
  const s = useCutOutline()
  const art = useCutArtwork()
  const u = useAppUnits()
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)

  const placed = useMemo(() => (art.doc ? placeArtwork(art.doc, art.width) : null), [art.doc, art.width])
  const region = useMemo(() => (placed ? regionOfArtwork(placed.group) : null), [placed])
  const counts = useMemo(() => (art.doc ? countPaths(art.doc.root) : null), [art.doc])
  const redArt = useMemo(() => (art.doc ? usesColor(art.doc.root, CUT_COLOR) : false), [art.doc])

  const built = useMemo((): Built | { error: string } | null => {
    if (!placed || !region) return null
    const hanger: Hanger = s.hanger === 'none' ? { kind: 'none' } : { kind: s.hanger, diameter: s.holeDiameter, rim: s.rim, angle: s.angle }
    try {
      const outline = cutOutline(region, { distance: s.distance, smooth: s.smooth, holes: s.holes, hanger, minWidth: s.minWidth })
      const file = cutFile(placed.group, outline)
      return { outline, file, preview: cutPreview(file.group, outline) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [placed, region, s.distance, s.smooth, s.holes, s.hanger, s.holeDiameter, s.rim, s.angle, s.minWidth])
  const ok = built && !('error' in built) ? built : null

  const load = (file: SourceFile): void => art.open(file, readDrawing(file))

  const openArtwork = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open artwork', filters: SVG_FILTER })
      if (file) load(file)
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const save = (): void => {
    if (!ok) return
    setMessage(null)
    const { page, group } = ok.file
    const hung = s.hanger === 'none' ? '' : ` The hanging hole is ${mm(s.holeDiameter)} mm across.`
    const svg = serializeSvg(group, {
      widthMm: page.width,
      heightMm: page.height,
      toCanvas: translate(-page.x, -page.y),
      dpi: LASER_DPI,
      title: 'Artwork with cut line',
      comment: `The red line is cut, ${mm(s.distance)} mm from the artwork; everything else is the artwork as it was.${hung} Finished size ${mm(ok.outline.bounds.width)} x ${mm(ok.outline.bounds.height)} mm.`
    })
    const base = (art.name ?? 'artwork').replace(/\.svg$/i, '')
    platform
      .saveFile({ title: 'Save artwork with cut line', defaultName: `${base}-cut-line.svg`, filters: SVG_FILTER, data: svg })
      .then((name) => name && setMessage({ tone: 'good', text: `Saved ${name}` }))
      .catch((e: unknown) => setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) }))
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 3 : 2, step: u.unit === 'in' ? 0.01 : 0.25 }
  const d = u.unit === 'in' ? 2 : 1

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Artwork, cut line and hanging">
        <PanelSection id="cut-outline.artwork" title="1. Artwork">
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            Draws a cut line around your artwork with a place to hang it from, for keyrings, ornaments, earrings and
            badges.
          </p>
          <Button onClick={() => void openArtwork()}>{art.doc ? 'Open other artwork…' : 'Open artwork (SVG)…'}</Button>
          {!art.doc && (
            <button
              type="button"
              data-sample
              onClick={() => load(fileOf('sample-star.svg', SAMPLE))}
              className="self-start text-[12px] text-accent underline-offset-2 hover:underline"
            >
              or try it with a sample star
            </button>
          )}
          {art.doc && placed && (
            <>
              <p className="m-0 truncate text-[12px] text-faint" title={art.name ?? ''}>
                {art.name}
              </p>
              <Field label="Artwork width" hint={`Height follows: ${u.fmt(placed.height, d)}. The file makes it ${u.fmt(placed.fileWidth, d)} wide.`}>
                <NumberInput value={placed.width} onChange={(w) => w > 0 && art.setWidth(w)} min={1} {...num} />
              </Field>
            </>
          )}
          {art.doc?.diagnostics.map((g) => (
            <Note key={g.code} tone="warn">
              {g.message}
            </Note>
          ))}
          {counts && counts.images > 0 && (
            <Note>
              The line goes around the whole rectangle of a picture, not around what is in it. To follow the shape of
              a picture, trace it to outlines in your drawing program first.
            </Note>
          )}
          {redArt && (
            <Note tone="warn">
              Part of the artwork is the same red as the cut line. xTool Studio will put both on one layer and cut
              them. Change that colour in the artwork, or move those parts to another layer in xTool Studio.
            </Note>
          )}
        </PanelSection>

        <PanelSection id="cut-outline.line" title="2. Cut line">
          <Field label="Distance from the artwork">
            <NumberInput value={s.distance} onChange={(distance) => s.patch({ distance })} min={0} {...fine} />
          </Field>
          <Field label="Smoothing" hint="Bridges gaps and fills inside corners narrower than about twice this. At 0 the line follows every detail.">
            <NumberInput value={s.smooth} onChange={(smooth) => s.patch({ smooth })} min={0} {...fine} />
          </Field>
          <Field label="Openings inside the line">
            <Segmented
              ariaLabel="Openings inside the line"
              value={s.holes}
              onChange={(holes) => s.patch({ holes })}
              options={[
                { value: 'fill', label: 'Leave solid', title: 'One line around the outside' },
                { value: 'keep', label: 'Cut out', title: 'Also cut out the gaps inside, such as the middle of an O' }
              ]}
            />
          </Field>
        </PanelSection>

        <PanelSection id="cut-outline.hanging" title="3. Hanging">
          <Segmented
            full
            ariaLabel="Hanging"
            value={s.hanger}
            onChange={(hanger) => s.patch({ hanger })}
            options={[
              { value: 'tab', label: 'Tab with a hole', title: 'A round ear added to the outline' },
              { value: 'hole', label: 'Hole only', title: 'A hole inside the outline' },
              { value: 'none', label: 'None' }
            ]}
          />
          {s.hanger !== 'none' && (
            <>
              <Field label="Hole size">
                <NumberInput value={s.holeDiameter} onChange={(holeDiameter) => s.patch({ holeDiameter })} min={0.5} {...fine} />
              </Field>
              <Field label="Material around the hole">
                <NumberInput value={s.rim} onChange={(rim) => s.patch({ rim })} min={0.5} {...fine} />
              </Field>
              <Field label="Position" hint="Degrees clockwise from the top: 0 is the top, 90 the right side.">
                <NumberInput value={s.angle} onChange={(angle) => s.patch({ angle })} min={-360} max={360} step={5} decimals={0} unit="°" />
              </Field>
            </>
          )}
        </PanelSection>

        <PanelSection id="cut-outline.save" title="4. Check and save">
          <Field label="Warn when narrower than">
            <NumberInput value={s.minWidth} onChange={(minWidth) => s.patch({ minWidth })} min={0} {...fine} />
          </Field>
          {built && 'error' in built && <Note tone="bad">{built.error}</Note>}
          {ok?.outline.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          {ok && <Stat label="Finished size" value={`${u.num(ok.outline.bounds.width, d)} × ${u.fmt(ok.outline.bounds.height, d)}`} />}
          <Button full variant="primary" disabled={!ok} onClick={save}>
            <Download size={14} /> Save artwork with cut line
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            The artwork keeps its own colours and the cut line is red, so xTool Studio puts them on separate layers.
            Set the red layer to cut and it runs after the engraving.
          </p>
          {message && <p className={`m-0 text-[12px] ${message.tone === 'good' ? 'text-good' : 'text-bad'}`}>{message.text}</p>}
        </PanelSection>
      </ToolPanel>

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        <div className="flex min-h-11 shrink-0 items-center gap-3 border-b border-line px-2 py-1.5">
          <PanelToggle side="left" />
          <span className="text-muted">The finished piece</span>
        </div>
        <div className="min-h-0 flex-1">
          {ok ? (
            <FlatPreview
              group={ok.preview}
              bounds={ok.outline.bounds}
              ariaLabel="Artwork with its cut line"
              caption={`${u.num(ok.outline.bounds.width, d)} × ${u.fmt(ok.outline.bounds.height, d)}`}
              legend={
                <>
                  <LegendItem color={CUT_COLOR}>cut</LegendItem>
                  {ok.outline.thin.length > 0 && <LegendItem color={THIN_COLOR}>too thin</LegendItem>}
                </>
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">
              {built && 'error' in built ? built.error : 'Open your artwork to see its cut line.'}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
