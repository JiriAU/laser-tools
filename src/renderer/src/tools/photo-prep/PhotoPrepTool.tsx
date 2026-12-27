import { ArrowRight, Download, ImagePlus, RotateCcw, WandSparkles, X } from 'lucide-react'
import { type DragEvent, type ReactNode, useEffect, useMemo, useState } from 'react'
import { useApp } from '../../app/appStore'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import type { SourceFile } from '../../app/toolProject'
import { useAppUnits } from '../../app/units'
import type { LineArt, LineArtSettings } from '../../core/lineart'
import { cropToShape } from '../../core/raster/crop'
import { DITHERS, type Dots } from '../../core/raster/dither'
import type { Sharpen, Tone } from '../../core/raster/grey'
import { greyPng } from '../../core/raster/png'
import { serializeSvg } from '../../core/svg/serialize'
import { IDENTITY } from '../../core/svg/transform'
import type { FlatGroup } from '../../core/svg/types'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select, SliderNumber, Toggle } from '../../ui/controls'
import { FlatPreview } from '../../ui/FlatPreview'
import { useArtwork } from '../tapered-tumbler/artwork'
import { useSettings as useTumbler } from '../tapered-tumbler/store'
import { CropView } from './CropView'
import { DotsView } from './DotsView'
import { LINE_ART_WORDS, LineArtControls } from './LineArtControls'
import { type PhotoResult, findLevels, greys, marks, render, setSource } from './photoClient'
import { openPhoto, openSamplePhoto } from './photo'
import { PLAIN, type Photo, SHAPES, usePhoto, usePhotoSettings } from './store'

const PNG_FILTER = [{ name: 'PNG image', extensions: ['png'] }]
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
/** xTool Studio and XCS read SVG user units as 96 per inch. */
const LASER_DPI = 96
/**
 * Line art reads the photo at this many pixels to the millimetre, or fewer for a large picture:
 * its marks are far coarser than that, so more would only take longer.
 */
const MARKS_PER_MM = 8
const MARKS_MOST_PIXELS = 3_000_000
const PICTURE_FILTER = [{ name: 'Photos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'] }]
/** The most pixels a prepared photo may have, and the longest a side may be. */
const MOST_PIXELS = 40_000_000
const LONGEST_SIDE = 16_000
/** How wide an edge is taken to be when sharpening, in engraved lines. */
const SHARPEN_RADIUS = 1.2
/** The file as it is, for looking at it without the tumbler's colours. */
const PLAIN_COLOURS = { burned: '#111111', bare: '#ffffff' }

const DOT_CHOICES = [...DITHERS.map((d) => ({ value: d.value, label: d.label })), { value: 'none' as const, label: 'Greys, no dots' }]

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** Line art as a file, at the size it is engraved at. */
function lineArtFile(art: LineArt, title: string): string {
  return serializeSvg(art.group, {
    widthMm: art.bounds.width,
    heightMm: art.bounds.height,
    toCanvas: IDENTITY,
    dpi: LASER_DPI,
    title,
    comment: `${title}, ${+art.bounds.width.toFixed(2)} x ${+art.bounds.height.toFixed(2)} mm. Black shapes are engraved.`
  })
}

/** A PNG file of RGBA pixels. */
async function rgbaPng(data: Uint8ClampedArray, width: number, height: number): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('The photo could not be handed over.')
  // copy into a fresh array: ImageData needs a plain ArrayBuffer behind it
  const pixels = new Uint8ClampedArray(data.length)
  pixels.set(data)
  ctx.putImageData(new ImageData(pixels, width, height), 0, 0)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('The photo could not be handed over.')
  return new Uint8Array(await blob.arrayBuffer())
}

export function PhotoPrepTool(): ReactNode {
  const s = usePhotoSettings()
  const u = useAppUnits()
  const photo = usePhoto((p) => p.photo)
  const crop = usePhoto((p) => p.crop)
  const setPhoto = usePhoto((p) => p.set)
  const setCrop = usePhoto((p) => p.setCrop)
  const body = useTumbler((t) => t.view.bodyColor)
  const graphic = useTumbler((t) => t.view.graphicColor)
  const minLine = useTumbler((t) => t.output.minLine)
  const lineart = s.make === 'lineart'
  const [view, setView] = useState<'crop' | 'whole' | 'close'>('whole')
  const [status, setStatus] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [result, setResult] = useState<PhotoResult | null>(null)
  const [art, setArt] = useState<LineArt | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const [busy, setBusy] = useState<'save' | 'use' | null>(null)
  const [over, setOver] = useState(false)
  /** counts the photos given to the worker, so that each is drawn once it is there */
  const [given, setGiven] = useState(0)

  const held = SHAPES.find((x) => x.value === s.shape)?.shape ?? null
  const photoShape = photo ? photo.bitmap.width / photo.bitmap.height : 1

  // the size in millimetres and in dots: one row of dots for every engraved line. Line art has
  // no engraved lines to keep to, and reads the photo as finely as its marks can make use of.
  const size = useMemo(() => {
    if (!photo) return null
    const keptW = crop.w * photo.bitmap.width
    const keptH = crop.h * photo.bitmap.height
    const heightMm = (s.width * keptH) / keptW
    const perMm = lineart ? Math.min(MARKS_PER_MM, Math.sqrt(MARKS_MOST_PIXELS / Math.max(1, s.width * heightMm))) : s.linesPerCm / 10
    const dotsW = Math.max(1, Math.round(s.width * perMm))
    const dotsH = Math.max(1, Math.round(heightMm * perMm))
    return { keptW, keptH, perMm, heightMm, dotsW, dotsH }
  }, [photo, crop, s.width, s.linesPerCm, lineart])
  const tooLarge = !lineart && !!size && (size.dotsW * size.dotsH > MOST_PIXELS || size.dotsW > LONGEST_SIDE || size.dotsH > LONGEST_SIDE)
  const valid = !!size && s.width > 0 && (lineart || s.linesPerCm > 0) && !tooLarge

  // The kept part of the photo at its engraved size goes to the worker. Waiting a moment keeps
  // a frame that is being dragged from sending a photo for every step.
  useEffect(() => {
    if (!photo || !size || !valid) {
      setResult(null)
      setArt(null)
      return
    }
    setWorking(true)
    const timer = setTimeout(() => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = size.dotsW
        canvas.height = size.dotsH
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) throw new Error('The photo could not be prepared.')
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(photo.bitmap, crop.x * photo.bitmap.width, crop.y * photo.bitmap.height, size.keptW, size.keptH, 0, 0, size.dotsW, size.dotsH)
        setSource(ctx.getImageData(0, 0, size.dotsW, size.dotsH).data, size.dotsW, size.dotsH)
        setError(null)
        setGiven((n) => n + 1)
      } catch (e) {
        setError(message(e))
        setWorking(false)
      }
    }, 150)
    return () => clearTimeout(timer)
  }, [photo, crop, size, valid])

  const tone = useMemo<Tone>(() => ({ black: s.black, white: s.white, brightness: s.brightness, contrast: s.contrast, negative: s.negative }), [s.black, s.white, s.brightness, s.contrast, s.negative])
  const sharpen = useMemo<Sharpen>(() => ({ amount: s.sharpen, radius: SHARPEN_RADIUS }), [s.sharpen])
  const perMm = size?.perMm ?? 10
  const dots = useMemo<Dots | null>(() => (s.dots === 'none' ? null : { kind: s.dots, cell: s.spacing * perMm, angle: s.angle }), [s.dots, s.spacing, s.angle, perMm])
  const look = s.looks[s.style]
  const marksAsked = useMemo<LineArtSettings>(() => ({ ...look, style: s.style, thinnest: minLine }), [look, s.style, minLine])
  const widthMm = s.width
  const heightMm = size?.heightMm ?? 0

  useEffect(() => {
    if (given === 0) return
    let stale = false
    setWorking(true)
    const failed = (e: unknown): void => {
      if (stale) return
      setError(message(e))
      setWorking(false)
    }
    if (lineart) {
      marks({ tone, sharpen, widthMm, heightMm, settings: marksAsked }).then((made) => {
        // null: a newer request has overtaken this one, and its answer follows
        if (stale || !made) return
        setArt(made)
        setError(null)
        setWorking(false)
      }, failed)
    } else {
      render({ tone, sharpen, dots }).then((r) => {
        if (stale || !r) return
        setResult(r)
        setError(null)
        setWorking(false)
      }, failed)
    }
    return () => {
      stale = true
    }
    // the size is part of what is asked for only for line art: the dots of a picture follow the photo that was given
  }, [given, tone, sharpen, dots, lineart, marksAsked, lineart ? widthMm : 0, lineart ? heightMm : 0])

  const take = (opened: Photo): void => {
    setResult(null)
    setArt(null)
    setPhoto(opened, cropToShape(opened.bitmap.width / opened.bitmap.height, held))
  }
  const read = async (file: SourceFile): Promise<void> => {
    setStatus(null)
    try {
      take(await openPhoto(file))
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    }
  }
  const open = async (): Promise<void> => {
    const file = await platform.openFile({ title: 'Open a photo', filters: PICTURE_FILTER })
    if (file) await read(file)
  }
  const sample = async (): Promise<void> => {
    setStatus(null)
    try {
      take(await openSamplePhoto())
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    }
  }
  const onDrop = async (e: DragEvent): Promise<void> => {
    e.preventDefault()
    setOver(false)
    const file = e.dataTransfer.files[0]
    if (file) await read({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })
  }

  const auto = async (): Promise<void> => {
    try {
      s.patch(await findLevels())
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    }
  }

  const lines = +s.linesPerCm.toFixed(1)
  const d = u.unit === 'in' ? 2 : 1
  const sizeText = size ? `${u.num(s.width, d)} × ${u.fmt(size.heightMm, d)}` : ''
  // a result that belongs to the size now asked for, and not to the one before
  const ready = !lineart && result && size && result.width === size.dotsW && result.height === size.dotsH ? result : null
  const drawn = lineart && !error && art && size && Math.abs(art.bounds.width - s.width) < 1e-6 && Math.abs(art.bounds.height - size.heightMm) < 1e-6 ? art : null
  const words = LINE_ART_WORDS[s.style]

  const save = async (): Promise<void> => {
    if (!photo || !size || !(lineart ? drawn : ready)) return
    setStatus(null)
    setBusy('save')
    try {
      const name = drawn
        ? await platform.saveFile({ title: 'Save the line art', defaultName: `${photo.name} ${words.label.toLowerCase()}.svg`, filters: SVG_FILTER, data: lineArtFile(drawn, `${photo.name}, ${words.label.toLowerCase()}`) })
        : ready
          ? await platform.saveFile({ title: 'Save the photo', defaultName: `${photo.name} ${lines} lines.png`, filters: PNG_FILTER, data: await greyPng(ready.pixels, ready.width, ready.height, size.perMm) })
          : null
      if (name) setStatus({ tone: 'good', text: `Saved ${name}` })
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    } finally {
      setBusy(null)
    }
  }

  const use = async (): Promise<void> => {
    if (!photo || !size || !(lineart ? drawn : ready)) return
    setStatus(null)
    setBusy('use')
    try {
      const artwork = useArtwork.getState()
      if (drawn) {
        // line art is a drawing: the tumbler tool warps its curves as it does any other
        const name = `${photo.name} ${words.label.toLowerCase()}`
        await artwork.load(`${name}.svg`, new TextEncoder().encode(lineArtFile(drawn, `${photo.name}, ${words.label.toLowerCase()}`)))
        const failed = useArtwork.getState().error
        if (failed) throw new Error(failed)
        // as a logo of the size it was drawn for: made smaller, its thinnest marks would be thinner than the laser draws
        const tumbler = useTumbler.getState()
        tumbler.patch({ variant: 'logo', artworkFit: 'contain', artworkBox: 'artboard' })
        tumbler.patchLogo({ width: drawn.bounds.width, height: drawn.bounds.height })
        useApp.getState().setTool('tapered-tumbler')
        return
      }
      // the tumbler tool gets the greys: it warps them first and makes the dots when it saves
      const g = await greys({ tone, sharpen })
      await artwork.load(`${photo.name}.png`, await rgbaPng(g.data, g.width, g.height))
      const failed = useArtwork.getState().error
      if (failed) throw new Error(failed)
      const tumbler = useTumbler.getState()
      tumbler.patchImageDots({ kind: s.dots, spacing: s.spacing, angle: s.angle })
      tumbler.patchOutput({ pngDpi: +(s.linesPerCm * 2.54).toFixed(2) })
      useApp.getState().setTool('tapered-tumbler')
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    } finally {
      setBusy(null)
    }
  }

  const percent = { factor: 100, unit: '%', decimals: 0, step: 5, sliderStep: 1, width: 190 }
  const colours = s.colours === 'tumbler' ? { burned: graphic, bare: body } : PLAIN_COLOURS
  const soft = !lineart && !!size && size.keptW < size.dotsW * 0.98
  // line art in the colours it is shown in: the file itself is black
  const shownArt = useMemo<FlatGroup | null>(
    () => (drawn ? { type: 'group', children: drawn.group.children.map((c) => (c.type === 'path' ? { ...c, style: { ...c.style, fill: colours.burned } } : c)) } : null),
    [drawn, colours.burned]
  )
  const chosen = DITHERS.find((x) => x.value === s.dots)
  const changed = s.black !== PLAIN.black || s.white !== PLAIN.white || s.brightness !== PLAIN.brightness || s.contrast !== PLAIN.contrast || s.sharpen !== PLAIN.sharpen

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Photo, tone, and dots or lines">
        <PanelSection id="photo-prep.photo" title="1. Photo">
          {photo ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-text" title={photo.name}>
                  {photo.name}
                </span>
                <Button variant="ghost" onClick={() => setPhoto(null)} title="Take the photo away">
                  <X size={14} /> Remove
                </Button>
              </div>
              <p className="tabular m-0 text-[12px] text-faint">
                {photo.bitmap.width} × {photo.bitmap.height} pixels
              </p>
            </>
          ) : (
            <p className="m-0 text-[12.5px] leading-snug text-muted">
              A coating is burned away or left, with nothing in between. A photo is engraved as dots or lines instead: many or thick where it is dark, few or thin where it is light.
            </p>
          )}
          <Button full onClick={() => void open()}>
            <ImagePlus size={14} /> {photo ? 'Open another photo…' : 'Open a photo…'}
          </Button>
          {!photo && (
            <button type="button" data-sample className="cursor-pointer self-start border-0 bg-transparent p-0 text-[12px] text-accent underline-offset-2 hover:underline" onClick={() => void sample()}>
              Try a sample picture
            </button>
          )}
        </PanelSection>

        <PanelSection id="photo-prep.size" title="2. Crop and size" problem={!!photo && !valid}>
          <Field label="Shape" hint="Drag the frame in the Crop view to choose the part that is kept.">
            <Select
              ariaLabel="Shape"
              width={150}
              value={s.shape}
              onChange={(shape) => {
                s.patch({ shape })
                const to = SHAPES.find((x) => x.value === shape)?.shape ?? null
                if (photo && to) setCrop(cropToShape(photoShape, to))
              }}
              options={SHAPES.map((x) => ({ value: x.value, label: x.label }))}
            />
          </Field>
          <div className="flex gap-2">
            <Button small disabled={!photo} onClick={() => setView('crop')}>
              Crop…
            </Button>
            <Button small disabled={!photo} onClick={() => setCrop(cropToShape(photoShape, held))}>
              {held ? 'As much as fits' : 'Whole photo'}
            </Button>
          </div>
          <Field label="Width" hint={size ? `Engraved ${sizeText}.` : 'The height follows from the part that is kept.'}>
            <NumberInput ariaLabel="Photo width" value={s.width} onChange={(width) => s.patch({ width })} min={5} max={1000} factor={u.factor} unit={u.unit} decimals={u.decimals} step={u.step} />
          </Field>
          {!lineart && (
            <Field label="Lines per cm" hint={`One row of dots for each engraved line, ${Math.round(s.linesPerCm * 2.54)} to the inch. Set the same number in the laser program.`}>
              <NumberInput ariaLabel="Lines per cm" value={s.linesPerCm} onChange={(linesPerCm) => s.patch({ linesPerCm })} min={10} max={500} step={10} decimals={0} />
            </Field>
          )}
          {size && !lineart && <Readout label={s.dots === 'none' ? 'Pixels' : 'Dots'} value={`${size.dotsW} × ${size.dotsH}`} />}
          {tooLarge && <Note tone="bad">That is more dots than can be made at once. Engrave the photo smaller, or with fewer lines per cm.</Note>}
          {valid && soft && (
            <Note tone="warn">
              The kept part of the photo is {Math.round(size.keptW)} pixels wide and is engraved {size.dotsW} dots wide. It is enlarged, so it will look soft. Engrave it smaller, or keep more of the photo.
            </Note>
          )}
        </PanelSection>

        <PanelSection id="photo-prep.tone" title="3. Tone">
          <Toggle checked={s.negative} onChange={(negative) => s.patch({ negative })} label="Negative, for a dark coating" />
          <p className="m-0 text-[12px] leading-snug text-faint">
            {s.negative
              ? 'The light parts of the photo are engraved. On a dark coating the engraved dots are the light ones, so the photo comes out as it is.'
              : 'The dark parts of the photo are engraved: for materials that the laser darkens, such as wood or a light coating.'}
          </p>
          <Field label="Black point">
            <SliderNumber ariaLabel="Black point" value={s.black} onChange={(black) => s.patch({ black })} min={0} max={0.95} {...percent} />
          </Field>
          <Field label="White point">
            <SliderNumber ariaLabel="White point" value={s.white} onChange={(white) => s.patch({ white })} min={0.05} max={1} {...percent} />
          </Field>
          <Field label="Brightness">
            <SliderNumber ariaLabel="Brightness" value={s.brightness} onChange={(brightness) => s.patch({ brightness })} min={-1} max={1} {...percent} />
          </Field>
          <Field label="Contrast">
            <SliderNumber ariaLabel="Contrast" value={s.contrast} onChange={(contrast) => s.patch({ contrast })} min={-1} max={1} {...percent} />
          </Field>
          <Field label="Sharpen">
            <SliderNumber ariaLabel="Sharpen" value={s.sharpen} onChange={(v) => s.patch({ sharpen: v })} min={0} max={3} {...percent} />
          </Field>
          <div className="flex gap-2">
            <Button small disabled={!photo} onClick={() => void auto()} title="Set the black and white points to the darkest and lightest greys of the photo">
              <WandSparkles size={13} /> Auto levels
            </Button>
            <Button small disabled={!changed} onClick={() => s.patch(PLAIN)}>
              <RotateCcw size={13} /> Reset
            </Button>
          </div>
          <p className="m-0 text-[12px] leading-snug text-faint">
            Greys darker than the black point become black, greys lighter than the white point become white. Dots show a photo with less contrast than a screen, so a photo that looks a little too hard here often engraves best.
          </p>
        </PanelSection>

        <PanelSection id="photo-prep.dots" title="4. Dots or lines" problem={lineart && !!error}>
          <Segmented
            full
            ariaLabel="Engraved as"
            value={s.make}
            onChange={(make) => s.patch({ make })}
            options={[
              { value: 'dots', label: 'A picture of dots', title: 'Pixels that are burned or not, one row for each engraved line. Saved as a PNG.' },
              { value: 'lineart', label: 'Line art', title: 'Dots and lines as a drawing, which stays sharp at any size and is warped like any drawing. Saved as an SVG.' }
            ]}
          />
          {lineart && <LineArtControls art={drawn} minLine={minLine} />}
          {lineart && error && <Note tone="bad">{error}</Note>}
          {!lineart && (
            <Field label="Dots" hint={chosen ? chosen.title : 'The greys are kept, for a material that takes them and a laser program that sets the power by them.'}>
              <Select ariaLabel="Dots" width={170} value={s.dots} onChange={(v) => s.patch({ dots: v })} options={DOT_CHOICES} />
            </Field>
          )}
          {!lineart && s.dots === 'halftone' && (
            <>
              <Field label="Dot spacing" hint="From the middle of one dot to the next.">
                <NumberInput ariaLabel="Dot spacing" value={s.spacing} onChange={(spacing) => s.patch({ spacing })} min={0.2} max={5} factor={u.factor} unit={u.unit} decimals={u.unit === 'in' ? 3 : 2} step={u.unit === 'in' ? 0.005 : 0.1} />
              </Field>
              <Field label="Angle of the rows">
                <NumberInput ariaLabel="Angle of the rows" value={s.angle} onChange={(angle) => s.patch({ angle })} min={0} max={90} step={5} decimals={0} unit="°" />
              </Field>
            </>
          )}
          <Field label="Shown in">
            <Segmented
              ariaLabel="Shown in"
              value={s.colours}
              onChange={(c) => s.patch({ colours: c })}
              options={[
                { value: 'tumbler', label: 'Tumbler colours', title: 'The coating and the engraving in the colours set for the tumbler preview' },
                { value: 'plain', label: 'Black on white', title: 'The file as it is: black is engraved' }
              ]}
            />
          </Field>
          {ready && <Readout label="Engraved" value={`${Math.round(ready.inked * 100)} % of the area`} />}
        </PanelSection>

        <PanelSection id="photo-prep.save" title="5. Use or save" problem={!lineart && !!error}>
          {!lineart && error && <Note tone="bad">{error}</Note>}
          <Button full variant="primary" disabled={!(lineart ? drawn : ready) || busy !== null} onClick={() => void use()}>
            <ArrowRight size={14} /> {busy === 'use' ? 'Handing over…' : 'Use on the tumbler'}
          </Button>
          {lineart ? (
            <p className="m-0 text-[12px] leading-snug text-faint">
              The line art becomes the artwork of the tumbler tool, as a logo{size ? ` ${sizeText} large` : ' of this size'}, so that its marks keep their thickness. Made smaller there, the thinnest marks get thinner than the laser draws; the artwork check says so.
            </p>
          ) : (
            <p className="m-0 text-[12px] leading-snug text-faint">
              The photo becomes the artwork of the tumbler tool, and its size on the tumbler is set there. It is warped first{s.dots === 'none' ? '.' : ' and turned into dots when the file is saved, since dots that are warped afterwards smear.'}
            </p>
          )}
          <Button full disabled={!(lineart ? drawn : ready) || busy !== null} onClick={() => void save()}>
            <Download size={14} /> {busy === 'save' ? 'Saving…' : lineart ? 'Save as SVG…' : 'Save a PNG for flat work'}
          </Button>
          {lineart ? (
            <p className="m-0 text-[12px] leading-snug text-faint">
              In the laser program, engrave the shapes as filled shapes{size ? `, and check that the drawing is ${sizeText} after import` : ''}. Scaling it there changes how thick its marks are.
            </p>
          ) : (
            <p className="m-0 text-[12px] leading-snug text-faint">
              In xTool Studio, set {lines} lines per cm{s.dots === 'none' ? '' : ' and the bitmap mode Grayscale, so that it makes no dots of its own'}
              {size ? `, and check that the picture is ${sizeText} after import.` : '.'} Do not scale or turn it there.
            </p>
          )}
          {status && (
            <p role="status" className={`m-0 text-[12px] ${status.tone === 'good' ? 'text-good' : 'text-bad'}`}>
              {status.text}
            </p>
          )}
        </PanelSection>
      </ToolPanel>

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        <div className="flex min-h-11 shrink-0 items-center gap-3 border-b border-line px-2 py-1.5">
          <PanelToggle side="left" />
          <Segmented
            ariaLabel="Show"
            value={lineart && view === 'close' ? 'whole' : view}
            onChange={setView}
            options={[
              { value: 'crop', label: 'Crop', title: 'The whole photo, with a frame around the part that is kept' },
              { value: 'whole', label: 'Result', title: 'The photo as it will burn, shown whole' },
              // line art is a drawing: its view zooms as far as one likes
              ...(lineart ? [] : [{ value: 'close' as const, label: 'Close up', title: 'Every dot, three times as large as on the screen' }])
            ]}
          />
          {size && valid && (
            <span data-photo-size className="tabular min-w-0 truncate text-muted">
              {sizeText} · {lineart ? (drawn ? words.marks(drawn.marks) : words.label.toLowerCase()) : `${size.dotsW} × ${size.dotsH} ${s.dots === 'none' ? 'pixels' : 'dots'}`}
              {working ? ' · working…' : ''}
            </span>
          )}
        </div>
        <div
          className={`min-h-0 flex-1 ${over ? 'bg-accent-soft' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => void onDrop(e)}
        >
          {!photo ? (
            <div className="flex h-full items-center justify-center p-8 text-center text-muted">Open a photo, or drop one here.</div>
          ) : view === 'crop' ? (
            <CropView href={photo.shown} width={photo.bitmap.width} height={photo.bitmap.height} crop={crop} shape={held} onChange={setCrop} />
          ) : lineart ? (
            drawn && shownArt ? (
              <FlatPreview group={shownArt} bounds={drawn.bounds} paper={colours.bare} ariaLabel="The photo as line art" caption={sizeText} />
            ) : (
              <div className="flex h-full items-center justify-center p-8 text-center text-muted">{error ?? (valid ? 'Working…' : 'Set a size for the photo.')}</div>
            )
          ) : ready ? (
            <DotsView pixels={ready.pixels} width={ready.width} height={ready.height} burned={colours.burned} bare={colours.bare} closeUp={view === 'close'} ariaLabel="The photo as it will burn" />
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-center text-muted">{valid ? 'Working…' : 'Set a size for the photo.'}</div>
          )}
        </div>
      </main>
    </div>
  )
}
