import { Download, FolderOpen } from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'
import { useChosenFont } from '../../app/fonts'
import { readDrawing } from '../../app/drawing'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { useAppUnits } from '../../app/units'
import { type Frame, type FrameKind, MOST_CIRCLE_LETTERS, MOST_INTERLOCK_LETTERS, type Monogram, type MonogramStyle, PAGE_MARGIN, circleMonogram, interlockMonogram, lettersOf, monogramFile, monogramFrame, splitMonogram } from '../../core/monogram/monogram'
import { placeArtwork } from '../../core/shape/cutOutline'
import { transformGroup } from '../../core/svg/document'
import { ENGRAVE_COLOR } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { translate } from '../../core/svg/transform'
import type { FlatGroup, Rect } from '../../core/svg/types'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Segmented, Select, Stat, TextInput, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { FontPicker } from '../../ui/FontPicker'
import { type MonogramSettings, useMonogram, useOwnFrame } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]

const STYLES: { value: MonogramStyle; label: string; title: string }[] = [
  { value: 'circle', label: 'Circle', title: 'Letters stretched to fill a circle' },
  { value: 'interlock', label: 'Interlocking', title: 'Letters laid over each other' },
  { value: 'split', label: 'Split', title: 'A large letter cut in two, with a name across the middle' }
]

const ABOUT: Record<MonogramStyle, string> = {
  circle: `One to ${MOST_CIRCLE_LETTERS} letters, in the order they stand. By custom the surname goes in the middle of three: first name, surname, middle name. Bold capitals bend best.`,
  interlock: `Two to ${MOST_INTERLOCK_LETTERS} letters, each laid over part of the one before.`,
  split: 'The first letter is cut in two, and the name goes across the gap.'
}

const FRAMES: { value: MonogramSettings['frame']; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'ring', label: 'Ring' },
  { value: 'double', label: 'Double ring' },
  { value: 'dots', label: 'Ring of dots' },
  { value: 'wreath', label: 'Wreath' },
  { value: 'own', label: 'My own, from a file' }
]

function mm(v: number): string {
  return String(+v.toFixed(1))
}

interface Built {
  monogram: Monogram
  frame: Frame | null
  own: { group: FlatGroup; radius: number } | null
  file: { group: FlatGroup; page: Rect }
  frameError: string | null
}

export function MonogramMakerTool(): ReactNode {
  const s = useMonogram()
  const u = useAppUnits()
  const ownFrame = useOwnFrame()
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)

  const chosen = useChosenFont(s.fontId)
  const chosenName = useChosenFont(s.style === 'split' ? s.nameFontId : '')
  const font = chosen.font
  const nameFont = s.nameFontId === '' ? font : chosenName.font

  const built = useMemo((): Built | { error: string } | null => {
    if (!font || (s.style === 'split' && !nameFont)) return null
    try {
      const monogram =
        s.style === 'circle'
          ? circleMonogram(font, s.letters, { diameter: s.diameter, gap: s.letterGap, centre: s.centre })
          : s.style === 'interlock'
            ? interlockMonogram(font, s.letters, { height: s.height, overlap: s.overlap, stagger: s.stagger, centre: s.centre, crossing: s.crossing, gap: s.crossGap })
            : splitMonogram(font, nameFont!, s.letters, s.name, { height: s.height, nameHeight: s.nameHeight, gap: s.nameGap, rules: s.rules, rule: s.rule, shift: s.shift })
      let frame: Frame | null = null
      let own: Built['own'] = null
      let frameError: string | null = null
      try {
        if (s.frame === 'own') {
          const natural = ownFrame.doc ? placeArtwork(ownFrame.doc, null) : null
          if (ownFrame.doc && natural) {
            if (!(s.ownSize > 0)) throw new Error('The frame needs a size.')
            const placed = placeArtwork(ownFrame.doc, natural.width >= natural.height ? s.ownSize : (s.ownSize * natural.width) / natural.height)!
            own = { group: transformGroup(placed.group, translate(-placed.width / 2, -placed.height / 2)), radius: Math.max(placed.width, placed.height) / 2 }
          }
        } else if (s.frame !== 'none') {
          frame = monogramFrame(monogram.radius, { kind: s.frame as FrameKind, gap: s.frameGap, weight: s.frameWeight })
        }
      } catch (e) {
        frameError = e instanceof Error ? e.message : String(e)
      }
      return { monogram, frame, own, file: monogramFile(monogram, frame, own), frameError }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
    // every setting takes part
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [font, nameFont, JSON.stringify(s), ownFrame.doc])
  const ok = built && !('error' in built) ? built : null
  const error = built && 'error' in built ? built.error : null

  const openFrame = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open a frame', filters: SVG_FILTER })
      if (!file) return
      ownFrame.open(file, readDrawing(file))
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const save = async (): Promise<void> => {
    if (!ok) return
    setMessage(null)
    try {
      const letters = s.style === 'split' ? `${lettersOf(s.letters)[0] ?? ''} ${s.name.trim()}` : lettersOf(s.letters).join('')
      const page = ok.file.page
      const data = serializeSvg(ok.file.group, {
        widthMm: page.width,
        heightMm: page.height,
        toCanvas: translate(-page.x, -page.y),
        dpi: LASER_DPI,
        title: `Monogram ${letters}`,
        comment: `A monogram, ${mm(page.width - 2 * PAGE_MARGIN)} x ${mm(page.height - 2 * PAGE_MARGIN)} mm. The black shapes are engraved. The letters are outlines: the font is not needed to open the file.`
      })
      const name = await platform.saveFile({ title: 'Save the monogram', defaultName: `${letters.replace(/[\\/:*?"<>|]/g, '') || 'letters'} monogram.svg`, filters: SVG_FILTER, data })
      if (name) setMessage({ tone: 'good', text: `Saved ${name}` })
    } catch (e) {
      setMessage({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 3 : 1, step: u.unit === 'in' ? 0.005 : 0.1 }
  const share = (value: number, set: (v: number) => void, min: number, max: number, label: string): ReactNode => (
    <NumberInput ariaLabel={label} value={value * 100} onChange={(v) => set(Math.max(min, Math.min(max, v)) / 100)} min={min} max={max} step={5} decimals={0} unit="%" />
  )
  const d = u.unit === 'in' ? 2 : 1
  const count = lettersOf(s.letters).length
  const problem = (p: string | null): void => setMessage(p ? { tone: 'bad', text: p } : null)
  const waiting = error ?? chosen.error ?? (s.style === 'split' ? chosenName.error : null) ?? 'Opening the font…'

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Letters, shape and frame">
        <PanelSection id="monogram-maker.letters" title="1. Letters" problem={!!error || !!chosen.error}>
          <Segmented full ariaLabel="Style" value={s.style} onChange={(style) => s.patch({ style })} options={STYLES} />
          <Field label={s.style === 'split' ? 'Letter' : 'Letters'}>
            <TextInput ariaLabel="Letters" value={s.letters} onChange={(letters) => s.patch({ letters })} placeholder={s.style === 'split' ? 'A' : 'ABC'} />
          </Field>
          {s.style === 'split' && (
            <Field label="Name">
              <TextInput ariaLabel="Name" value={s.name} onChange={(name) => s.patch({ name })} placeholder="The name across the middle" />
            </Field>
          )}
          <p className="m-0 text-[12.5px] leading-snug text-muted">{ABOUT[s.style]}</p>
          <FontPicker fontId={s.fontId} fontLabel={s.fontLabel} onChange={(fontId, fontLabel) => s.patch({ fontId, fontLabel })} onProblem={problem} label={s.style === 'split' ? 'Letter font' : 'Font'} />
          {chosen.error && <Note tone="bad">{chosen.error}</Note>}
          {s.style === 'split' && (
            <>
              <Toggle checked={s.nameFontId !== ''} onChange={(on) => s.patch(on ? { nameFontId: s.fontId, nameFontLabel: s.fontLabel } : { nameFontId: '', nameFontLabel: '' })} label="Another font for the name" />
              {s.nameFontId !== '' && (
                <>
                  <FontPicker fontId={s.nameFontId} fontLabel={s.nameFontLabel} onChange={(nameFontId, nameFontLabel) => s.patch({ nameFontId, nameFontLabel })} onProblem={problem} label="Name font" />
                  {chosenName.error && <Note tone="bad">{chosenName.error}</Note>}
                </>
              )}
            </>
          )}
          <p className="m-0 text-[12px] leading-snug text-faint">The app brings no fonts of its own: it uses the ones on this computer and font files you add. For things you sell, check that the font's licence allows it.</p>
        </PanelSection>

        <PanelSection id="monogram-maker.shape" title="2. Shape">
          {s.style === 'circle' && (
            <>
              <Field label="Diameter">
                <NumberInput ariaLabel="Diameter" value={s.diameter} onChange={(diameter) => s.patch({ diameter })} min={5} {...num} />
              </Field>
              <Field label="Room between letters">
                <NumberInput ariaLabel="Room between letters" value={s.letterGap} onChange={(letterGap) => s.patch({ letterGap })} min={0} {...fine} />
              </Field>
              {count === 3 && (
                <Field label="Middle letter" hint="Its width, against the letters beside it.">
                  {share(s.centre, (centre) => s.patch({ centre }), 50, 300, 'Middle letter')}
                </Field>
              )}
            </>
          )}
          {s.style === 'interlock' && (
            <>
              <Field label="Letter height">
                <NumberInput ariaLabel="Letter height" value={s.height} onChange={(height) => s.patch({ height })} min={5} {...num} />
              </Field>
              <Field label="Overlap" hint="How much of a letter the next one covers.">
                {share(s.overlap, (overlap) => s.patch({ overlap }), 0, 90, 'Overlap')}
              </Field>
              <Field label="Step down" hint="How much lower each letter stands than the one before. Below 0 steps up.">
                {share(s.stagger, (stagger) => s.patch({ stagger }), -100, 100, 'Step down')}
              </Field>
              {count === 3 && (
                <Field label="Middle letter" hint="Its size, against the letters beside it.">
                  {share(s.centre, (centre) => s.patch({ centre }), 50, 300, 'Middle letter')}
                </Field>
              )}
              <Field label="Where letters cross">
                <Segmented
                  ariaLabel="Where letters cross"
                  value={s.crossing}
                  onChange={(crossing) => s.patch({ crossing })}
                  options={[
                    { value: 'woven', label: 'Woven', title: 'The letters take turns to pass over each other' },
                    { value: 'stacked', label: 'Stacked', title: 'Each letter lies in front of the one before' },
                    { value: 'joined', label: 'Joined', title: 'The letters become one shape' }
                  ]}
                />
              </Field>
              {s.crossing !== 'joined' && (
                <Field label="Clear line" hint="Left beside a letter where it passes over another.">
                  <NumberInput ariaLabel="Clear line" value={s.crossGap} onChange={(crossGap) => s.patch({ crossGap })} min={0} {...fine} />
                </Field>
              )}
            </>
          )}
          {s.style === 'split' && (
            <>
              <Field label="Letter height">
                <NumberInput ariaLabel="Letter height" value={s.height} onChange={(height) => s.patch({ height })} min={5} {...num} />
              </Field>
              <Field label="Name height" hint="The height of its capitals.">
                <NumberInput ariaLabel="Name height" value={s.nameHeight} onChange={(nameHeight) => s.patch({ nameHeight })} min={1} {...fine} />
              </Field>
              <Field label="Room around the name" hint="Above and below it.">
                <NumberInput ariaLabel="Room around the name" value={s.nameGap} onChange={(nameGap) => s.patch({ nameGap })} min={0} {...fine} />
              </Field>
              <Toggle checked={s.rules} onChange={(rules) => s.patch({ rules })} label="A line above and below the name" />
              {s.rules && (
                <Field label="Line thickness">
                  <NumberInput ariaLabel="Line thickness" value={s.rule} onChange={(rule) => s.patch({ rule })} min={0.1} {...fine} />
                </Field>
              )}
              <Field label="Name lower" hint="Below the middle of the letter. Under 0 is higher.">
                {share(s.shift, (shift) => s.patch({ shift }), -40, 40, 'Name lower')}
              </Field>
            </>
          )}
        </PanelSection>

        <PanelSection id="monogram-maker.frame" title="3. Frame" problem={!!ok?.frameError}>
          <Field label="Frame">
            <Select ariaLabel="Frame" width={170} value={s.frame} onChange={(frame) => s.patch({ frame })} options={FRAMES} />
          </Field>
          {s.frame !== 'none' && s.frame !== 'own' && (
            <>
              <Field label="Room to the monogram">
                <NumberInput ariaLabel="Room to the monogram" value={s.frameGap} onChange={(frameGap) => s.patch({ frameGap })} min={0} {...fine} />
              </Field>
              <Field label={s.frame === 'dots' ? 'Dot size' : s.frame === 'wreath' ? 'Stem thickness' : 'Line thickness'} hint={s.frame === 'wreath' ? 'The leaves follow the size of the monogram.' : undefined}>
                <NumberInput ariaLabel="Frame thickness" value={s.frameWeight} onChange={(frameWeight) => s.patch({ frameWeight })} min={0.1} {...fine} />
              </Field>
            </>
          )}
          {s.frame === 'own' && (
            <>
              <Button full onClick={() => void openFrame()}>
                <FolderOpen size={14} /> {ownFrame.doc ? 'Open another frame…' : 'Open a frame…'}
              </Button>
              {ownFrame.doc ? (
                <>
                  <p className="m-0 truncate text-[12px] text-faint" title={ownFrame.name}>
                    {ownFrame.name}
                  </p>
                  <Field label="Frame size" hint="Across its longer side. It is centred on the monogram and keeps its colours.">
                    <NumberInput ariaLabel="Frame size" value={s.ownSize} onChange={(ownSize) => s.patch({ ownSize })} min={5} {...num} />
                  </Field>
                </>
              ) : (
                <p className="m-0 text-[12px] leading-snug text-faint">A wreath, a border or any other drawing as an SVG file, with room in its middle for the monogram.</p>
              )}
            </>
          )}
          {ok?.frameError && <Note tone="bad">{ok.frameError}</Note>}
        </PanelSection>

        <PanelSection id="monogram-maker.save" title="4. Check and save" problem={!!error}>
          {error && <Note tone="bad">{error}</Note>}
          {ok && <Stat label="Size" value={`${u.num(ok.file.page.width - 2 * PAGE_MARGIN, d)} × ${u.fmt(ok.file.page.height - 2 * PAGE_MARGIN, d)}`} sub={ok.frame || ok.own ? 'With its frame.' : undefined} />}
          {ok?.monogram.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          <Button full variant="primary" disabled={!ok} onClick={() => void save()}>
            <Download size={14} /> Save the monogram
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">The file holds filled shapes in black, to engrave. It can also be opened as artwork in the other tools, such as the tumbler tool or the cut outline.</p>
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
          <span className="text-muted">The monogram</span>
        </div>
        <div className="min-h-0 flex-1">
          {ok ? (
            <FlatPreview
              group={ok.file.group}
              bounds={ok.file.page}
              ariaLabel="The monogram"
              caption={`${u.num(ok.file.page.width - 2 * PAGE_MARGIN, d)} × ${u.fmt(ok.file.page.height - 2 * PAGE_MARGIN, d)}`}
              legend={<LegendItem color={ENGRAVE_COLOR}>engraved</LegendItem>}
            />
          ) : (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">{waiting}</div>
          )}
        </div>
      </main>
    </div>
  )
}
