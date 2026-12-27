import { Download, FolderOpen, Play, Square } from 'lucide-react'
import { type DragEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useChosenFont } from '../../app/fonts'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import type { SourceFile } from '../../app/toolProject'
import { useAppUnits } from '../../app/units'
import { encodeQr } from '../../core/qr/encode'
import { squareSize } from '../../core/qr/outline'
import { PAGE_MARGIN, type QrPlace, type WaveArt, waveArt } from '../../core/soundwave/art'
import { clipSeconds, levels, loudest, sampleClip } from '../../core/soundwave/peaks'
import { type WaveShape, waveShape } from '../../core/soundwave/shapes'
import { CUT_COLOR, ENGRAVE_COLOR } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { translate } from '../../core/svg/transform'
import { SMALLEST_SQUARE } from '../../core/tags/tag'
import { setLine } from '../../core/text/line'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Segmented, Select, SliderNumber, Stat, TextInput, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { FontPicker } from '../../ui/FontPicker'
import { useSettings as useTumbler } from '../tapered-tumbler/store'
import { Player, readAudio } from './audio'
import { ClipStrip } from './ClipStrip'
import { SAMPLE_NAME, recordingName, useRecording, useSoundWave } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
const AUDIO_FILTER = [{ name: 'Sound', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac', 'webm'] }]
/** The fewest and most bars a waveform is drawn with. */
const FEWEST = 8
const MOST = 600
/**
 * Below these, cut-out bars and gaps are fragile or burn away. They are
 * starting figures for 3 mm wood and acrylic, not measured on a machine.
 */
const CUT_BAR = 1
const CUT_GAP = 0.5
const CUT_SPINE = 1.5
/** a QR code is easier to read with a little more care than a tag gets */
const QR_LEVEL = 'M'

const STYLES = [
  { value: 'bars' as const, label: 'Bars', title: 'A row of bars, one for each slice of the sound' },
  { value: 'outline' as const, label: 'Outline', title: 'One smooth shape following how loud it is' },
  { value: 'ring' as const, label: 'Ring', title: 'Bars standing round a circle' }
]

const PLACES: { value: QrPlace; label: string }[] = [
  { value: 'right', label: 'Beside it' },
  { value: 'below', label: 'Under it' },
  { value: 'inside', label: 'In the middle of the ring' }
]

/** Seconds as minutes and seconds, to a tenth. */
function clock(t: number): string {
  const m = Math.floor(t / 60)
  const s = t - m * 60
  return `${m}:${s.toFixed(1).padStart(4, '0')}`
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

interface Built {
  wave: WaveShape
  art: WaveArt
  /** the side of one square of the code, when there is one */
  square: number | null
}

export function SoundWaveTool(): ReactNode {
  const s = useSoundWave()
  const rec = useRecording()
  const u = useAppUnits()
  const minLine = useTumbler((t) => t.output.minLine)
  const [status, setStatus] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [reading, setReading] = useState(false)
  const [over, setOver] = useState(false)
  const [playhead, setPlayhead] = useState<number | null>(null)
  const player = useRef<Player | null>(null)
  const chosen = useChosenFont(s.caption.trim() ? s.fontId : '')

  useEffect(() => () => player.current?.close(), [])
  // another recording, also one that came with a project, ends what is playing
  useEffect(() => {
    player.current?.stop()
    setPlayhead(null)
  }, [rec.clip])
  // the playing position, drawn while the sound plays
  useEffect(() => {
    if (playhead === null) return
    let frame = 0
    const tick = (): void => {
      const at = player.current?.position() ?? null
      setPlayhead(at)
      if (at !== null) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // only starting and stopping matter here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playhead === null])

  const clip = rec.clip
  const count = Math.round(Math.min(MOST, Math.max(FEWEST, s.bars)))
  const heights = useMemo(() => (clip && rec.to > rec.from ? levels(loudest(clip, rec.from, rec.to, count), s.lift) : null), [clip, rec.from, rec.to, count, s.lift])

  const built = useMemo((): Built | { error: string } | null => {
    if (!heights) return null
    try {
      const spine = s.joined && s.style !== 'outline' ? s.spine : 0
      const wave = waveShape(heights, { style: s.style, width: s.width, height: s.height, outer: s.outer, inner: s.inner, fill: s.fill, round: s.round, side: s.side, spine, least: s.least })
      const text = s.caption.trim()
      const caption = text && chosen.font ? { subpaths: setLine(chosen.font, text, s.captionHeight).subpaths, capHeight: s.captionHeight } : null
      const link = s.qrText.trim()
      const code = s.qr && link ? encodeQr(link, QR_LEVEL) : null
      const art = waveArt(wave, { cut: s.job === 'cut', caption, qr: code ? { code, side: s.qrSide, place: s.qrPlace, engrave: s.qrEngrave } : null, gap: s.gap })
      return { wave, art, square: code && art.qr ? squareSize(code, art.qr.side) : null }
    } catch (e) {
      return { error: message(e) }
    }
    // every setting takes part
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heights, chosen.font, JSON.stringify(s)])
  const ok = built && !('error' in built) ? built : null
  const error = built && 'error' in built ? built.error : null

  const take = async (file: SourceFile): Promise<void> => {
    setStatus(null)
    setReading(true)
    try {
      const read = await readAudio(file.bytes)
      stop()
      rec.set(recordingName(file), read, file)
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    } finally {
      setReading(false)
    }
  }
  const open = async (): Promise<void> => {
    try {
      const file = await platform.openFile({ title: 'Open a recording', filters: AUDIO_FILTER })
      if (file) await take(file)
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    }
  }
  const sample = (): void => {
    stop()
    setStatus(null)
    rec.set(SAMPLE_NAME, sampleClip(), 'sample')
  }
  const onDrop = async (e: DragEvent): Promise<void> => {
    e.preventDefault()
    setOver(false)
    const file = e.dataTransfer.files[0]
    if (file) await take({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })
  }

  const stop = (): void => {
    player.current?.stop()
    setPlayhead(null)
  }
  const play = async (): Promise<void> => {
    if (!clip) return
    if (playhead !== null) return stop()
    try {
      player.current ??= new Player()
      await player.current.play(clip, rec.from, rec.to, () => setPlayhead(null))
      setPlayhead(rec.from)
    } catch (e) {
      setStatus({ tone: 'bad', text: `The sound could not be played: ${message(e)}` })
    }
  }

  const save = async (): Promise<void> => {
    if (!ok) return
    setStatus(null)
    try {
      const page = ok.art.page
      const size = `${+(page.width - 2 * PAGE_MARGIN).toFixed(1)} x ${+(page.height - 2 * PAGE_MARGIN).toFixed(1)} mm`
      const data = serializeSvg(ok.art.group, {
        widthMm: page.width,
        heightMm: page.height,
        toCanvas: translate(-page.x, -page.y),
        dpi: LASER_DPI,
        title: `${rec.name} sound wave`,
        comment: `A sound wave, ${size}, from ${clock(rec.from)} to ${clock(rec.to)} of ${rec.name}. ${s.job === 'cut' ? 'The red line is cut; black shapes are engraved.' : 'The black shapes are engraved.'}`
      })
      const name = await platform.saveFile({ title: 'Save the sound wave', defaultName: `${rec.name.replace(/[\\/:*?"<>|]/g, '') || 'recording'} sound wave.svg`, filters: SVG_FILTER, data })
      if (name) setStatus({ tone: 'good', text: `Saved ${name}` })
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 3 : 1, step: u.unit === 'in' ? 0.005 : 0.1 }
  const small = (mm: number): string => u.fmt(mm, u.unit === 'in' ? 3 : 2)
  const d = u.unit === 'in' ? 2 : 1
  const seconds = clip ? clipSeconds(clip) : 0
  const ring = s.style === 'ring'
  const bars = s.style !== 'outline'
  const cut = s.job === 'cut'

  const warnings: { tone: 'warn' | 'bad'; text: string }[] = []
  if (ok) {
    const { wave } = ok
    if (cut) {
      if (!wave.joined) warnings.push({ tone: 'bad', text: 'The bars are separate pieces and would fall out when cut. Turn on the joining strip.' })
      if (bars && wave.bar < CUT_BAR) warnings.push({ tone: 'warn', text: `The bars are ${small(wave.bar)} wide. Under about ${small(CUT_BAR)} they break easily once cut out. Use fewer bars or a wider waveform.` })
      if (bars && wave.gap < CUT_GAP) warnings.push({ tone: 'warn', text: `The gaps between bars are ${small(wave.gap)}. Under about ${small(CUT_GAP)} the cut burns them away. Use fewer bars or narrower bars.` })
      if (bars && s.joined && s.spine < CUT_SPINE) warnings.push({ tone: 'warn', text: `A joining strip ${small(s.spine)} thick breaks easily. ${small(CUT_SPINE)} or more holds better.` })
    } else {
      if (bars && wave.bar < minLine) warnings.push({ tone: 'bad', text: `The bars are ${small(wave.bar)} wide, thinner than the smallest line the laser draws (${small(minLine)}). Use fewer bars or a wider waveform.` })
      if (bars && wave.gap < 2 * minLine) warnings.push({ tone: 'warn', text: `The gaps between bars are ${small(wave.gap)}: the bars may run together. Use fewer bars or narrower bars.` })
    }
    if (ok.square !== null && ok.square < SMALLEST_SQUARE) warnings.push({ tone: 'warn', text: `The squares of the code are ${small(ok.square)} across. Under about ${small(SMALLEST_SQUARE)} phones may not read it. Make the code larger.` })
  }
  const shrunk = ok?.art.qr && ok.art.qr.side < s.qrSide - 1e-6 ? ok.art.qr.side : null
  const movedBeside = ok?.art.qr && s.qrPlace === 'inside' && ok.art.qr.place !== 'inside'
  const sizeText = ok ? `${u.num(ok.art.page.width - 2 * PAGE_MARGIN, d)} × ${u.fmt(ok.art.page.height - 2 * PAGE_MARGIN, d)}` : ''

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Recording, waveform and extras">
        <PanelSection id="sound-wave.recording" title="1. Recording">
          <Button full onClick={() => void open()} disabled={reading}>
            <FolderOpen size={14} /> {reading ? 'Reading…' : clip ? 'Open another recording…' : 'Open a recording…'}
          </Button>
          <button type="button" data-sample className="cursor-pointer self-start border-0 bg-transparent p-0 text-[12px] text-accent underline-offset-2 hover:underline" onClick={sample}>
            Try a made-up sample
          </button>
          {clip ? (
            <>
              <p data-recording className="m-0 truncate text-[12px] text-faint" title={rec.name}>
                {rec.name} · {clock(seconds)}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Field label="From">
                  <NumberInput ariaLabel="From" value={rec.from} onChange={(from) => rec.choose(Math.min(seconds, Math.max(0, from)), rec.to)} min={0} max={seconds} step={0.1} decimals={2} unit="s" />
                </Field>
                <Field label="To">
                  <NumberInput ariaLabel="To" value={rec.to} onChange={(to) => rec.choose(rec.from, Math.min(seconds, Math.max(0, to)))} min={0} max={seconds} step={0.1} decimals={2} unit="s" />
                </Field>
              </div>
              <Button small onClick={() => rec.choose(0, seconds)} disabled={rec.from === 0 && rec.to === seconds}>
                Use all of it
              </Button>
              <p className="m-0 text-[12px] leading-snug text-faint">Drag across the strip above the waveform to pick the part to use, or drag its ends.</p>
            </>
          ) : (
            <p className="m-0 text-[12px] leading-snug text-faint">An MP3, WAV, M4A, OGG or FLAC file: a voice message, a song, a first word. It stays on this computer.</p>
          )}
        </PanelSection>

        <PanelSection id="sound-wave.shape" title="2. Waveform" problem={!!error}>
          <Segmented full ariaLabel="Style" value={s.style} onChange={(style) => s.patch({ style })} options={STYLES} />
          <Field label={bars ? 'Bars' : 'Points'} hint={bars ? undefined : 'How many places along the outline follow the sound. More is more detail.'}>
            <NumberInput ariaLabel="Bars" value={count} onChange={(v) => s.patch({ bars: Math.round(Math.min(MOST, Math.max(FEWEST, v))) })} min={FEWEST} max={MOST} step={1} decimals={0} />
          </Field>
          {ring ? (
            <>
              <Field label="Diameter" hint="Across the tips of the tallest bars.">
                <NumberInput ariaLabel="Diameter" value={s.outer} onChange={(outer) => s.patch({ outer })} min={10} {...num} />
              </Field>
              <Field label="Middle" hint="The circle the bars stand round.">
                <NumberInput ariaLabel="Middle" value={s.inner} onChange={(inner) => s.patch({ inner })} min={2} {...num} />
              </Field>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Width">
                <NumberInput ariaLabel="Width" value={s.width} onChange={(width) => s.patch({ width })} min={10} {...num} />
              </Field>
              <Field label="Height">
                <NumberInput ariaLabel="Height" value={s.height} onChange={(height) => s.patch({ height })} min={2} {...num} />
              </Field>
            </div>
          )}
          <Field label="Grows">
            <Segmented
              full
              ariaLabel="Grows"
              value={s.side}
              onChange={(side) => s.patch({ side })}
              options={
                ring
                  ? [
                      { value: 'both', label: 'Both ways', title: 'In and out from a circle halfway' },
                      { value: 'up', label: 'Outward', title: 'Out from the middle circle' }
                    ]
                  : [
                      { value: 'both', label: 'Mirrored', title: 'Up and down from a middle line' },
                      { value: 'up', label: 'Up', title: 'Up from a base line' }
                    ]
              }
            />
          </Field>
          {bars && (
            <>
              <Field label="Bar width" hint="How much of its room each bar takes; the rest is the gap.">
                <SliderNumber ariaLabel="Bar width" value={s.fill * 100} onChange={(v) => s.patch({ fill: v / 100 })} min={10} max={100} step={5} decimals={0} unit="%" />
              </Field>
              <Toggle checked={s.round} onChange={(round) => s.patch({ round })} label="Round ends" />
            </>
          )}
          <Field label="Quiet parts" hint="Raised toward the loud ones, so that speech does not draw as a few tall bars.">
            <SliderNumber ariaLabel="Quiet parts" value={s.lift * 100} onChange={(v) => s.patch({ lift: v / 100 })} min={0} max={100} step={5} decimals={0} unit="%" />
          </Field>
          <Field label="Shortest" hint="Silence is drawn this tall, so that it still shows.">
            <NumberInput ariaLabel="Shortest" value={s.least} onChange={(least) => s.patch({ least })} min={0} {...fine} />
          </Field>
          {error && <Note tone="bad">{error}</Note>}
        </PanelSection>

        <PanelSection id="sound-wave.job" title="3. Engrave or cut">
          <Segmented
            full
            ariaLabel="The waveform is"
            value={s.job}
            onChange={(job) => s.patch(job === 'cut' ? { job, joined: true } : { job })}
            options={[
              { value: 'engrave', label: 'Engraved', title: 'Filled shapes in black' },
              { value: 'cut', label: 'Cut out', title: 'A red cut line round it' }
            ]}
          />
          {bars && (
            <>
              <Toggle checked={s.joined} onChange={(joined) => s.patch({ joined })} label={ring ? 'Join the bars with a band' : 'Join the bars with a strip'} />
              {s.joined && (
                <Field label="Thickness">
                  <NumberInput ariaLabel="Strip thickness" value={s.spine} onChange={(spine) => s.patch({ spine })} min={0.2} {...fine} />
                </Field>
              )}
            </>
          )}
          <p className="m-0 text-[12px] leading-snug text-faint">
            {cut ? 'Cut out, the waveform has to be one piece. Any text and code stay engraved, in black, and can be moved in the laser software.' : 'Engraved, every bar is a filled shape in black.'}
          </p>
        </PanelSection>

        <PanelSection id="sound-wave.extras" title="4. Text and QR code" problem={!!chosen.error}>
          <Field label="Text under it">
            <TextInput ariaLabel="Text under it" value={s.caption} onChange={(caption) => s.patch({ caption })} placeholder="Our song · 14 June 2025" />
          </Field>
          {s.caption.trim() !== '' && (
            <>
              <FontPicker fontId={s.fontId} fontLabel={s.fontLabel} onChange={(fontId, fontLabel) => s.patch({ fontId, fontLabel })} onProblem={(p) => setStatus(p ? { tone: 'bad', text: p } : null)} />
              {chosen.error && <Note tone="bad">{chosen.error}</Note>}
              <Field label="Letter height" hint="The height of its capitals.">
                <NumberInput ariaLabel="Letter height" value={s.captionHeight} onChange={(captionHeight) => s.patch({ captionHeight })} min={1} {...fine} />
              </Field>
            </>
          )}
          <Toggle checked={s.qr} onChange={(qr) => s.patch({ qr })} label="A QR code that plays the recording" />
          {s.qr && (
            <>
              <TextInput ariaLabel="Link to the recording" value={s.qrText} onChange={(qrText) => s.patch({ qrText })} placeholder="https://…" />
              <p className="m-0 text-[12px] leading-snug text-faint">Put the recording online first (a shared folder or a video site), then paste its link here. Try the code with a phone before engraving.</p>
              <Field label="Where">
                <Select ariaLabel="Where the code goes" width={190} value={s.qrPlace} onChange={(qrPlace) => s.patch({ qrPlace })} options={ring ? PLACES : PLACES.filter((p) => p.value !== 'inside')} />
              </Field>
              <Field label="Size" hint="With its empty border.">
                <NumberInput ariaLabel="Code size" value={s.qrSide} onChange={(qrSide) => s.patch({ qrSide })} min={5} {...num} />
              </Field>
              <Field label="Engraved">
                <Segmented
                  ariaLabel="Code engraved"
                  value={s.qrEngrave}
                  onChange={(qrEngrave) => s.patch({ qrEngrave })}
                  options={[
                    { value: 'squares', label: 'Squares', title: 'For surfaces that engrave dark' },
                    { value: 'background', label: 'Background', title: 'For coatings that engrave light' }
                  ]}
                />
              </Field>
              {shrunk !== null && <Note tone="info">The code is made {u.fmt(shrunk, d)} wide, to fit the middle of the ring.</Note>}
              {movedBeside && <Note tone="info">Only a ring has a middle: the code goes beside the waveform.</Note>}
            </>
          )}
          {(s.caption.trim() !== '' || s.qr) && (
            <Field label="Room between">
              <NumberInput ariaLabel="Room between" value={s.gap} onChange={(gap) => s.patch({ gap })} min={0} {...fine} />
            </Field>
          )}
        </PanelSection>

        <PanelSection id="sound-wave.save" title="5. Check and save" problem={warnings.some((w) => w.tone === 'bad')}>
          {ok && (
            <Stat
              label="Size"
              value={sizeText}
              sub={bars ? `${count} bars ${small(ok.wave.bar)} wide, ${small(ok.wave.gap)} apart` : `${count} points`}
            />
          )}
          {warnings.map((w) => (
            <Note key={w.text} tone={w.tone}>
              {w.text}
            </Note>
          ))}
          <Button full variant="primary" disabled={!ok} onClick={() => void save()}>
            <Download size={14} /> Save the sound wave
          </Button>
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
          <span className="text-muted">The sound wave</span>
          {clip && (
            <>
              <span data-selection className="tabular min-w-0 truncate text-[12.5px] text-faint">
                {clock(rec.from)} to {clock(rec.to)} · {(rec.to - rec.from).toFixed(1)} s
              </span>
              <span className="flex-1" />
              <Button small onClick={() => void play()} title={playhead !== null ? 'Stop' : 'Play the part in use'}>
                {playhead !== null ? <Square size={13} /> : <Play size={13} />} {playhead !== null ? 'Stop' : 'Play'}
              </Button>
            </>
          )}
        </div>
        {clip && (
          <div className="h-20 shrink-0 border-b border-line px-3 py-2">
            <ClipStrip clip={clip} from={rec.from} to={rec.to} playing={playhead} onChoose={(from, to) => rec.choose(from, to)} />
          </div>
        )}
        <div className="min-h-0 flex-1">
          {ok ? (
            <FlatPreview
              group={ok.art.group}
              bounds={ok.art.page}
              ariaLabel="The sound wave"
              caption={sizeText}
              legend={
                <>
                  {(!cut || ok.art.group.children.length > 1) && <LegendItem color={ENGRAVE_COLOR}>engraved</LegendItem>}
                  {cut && <LegendItem color={CUT_COLOR}>cut</LegendItem>}
                </>
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">
              {error ?? (clip ? 'Pick a part of the recording.' : 'Open a recording, or drop one here.')}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
