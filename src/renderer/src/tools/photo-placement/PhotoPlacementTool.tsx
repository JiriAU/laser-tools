import { keep, runJob } from '../../background/client'
import { Download, ImagePlus, X } from 'lucide-react'
import { type DragEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { type SourceFile, fileOf } from '../../app/toolProject'
import { useAppUnits } from '../../app/units'
import type { Pt } from '../../core/bezier/cubic'
import {
  type Camera,
  type Homography,
  type Marker,
  type Placement,
  type QuadFault,
  SAMPLE,
  SHEETS,
  type SheetSize,
  artworkMatrix,
  cameraFrom,
  homographyFrom,
  liftedView,
  markerCorners,
  markerGroup,
  marksFile,
  onArtwork,
  pastMarker,
  photoPixelsPerMm,
  placedBounds,
  placedCorners,
  placedFile,
  placedHeight,
  quadFault,
  seenOnLift,
  shownArea,
  straighten,
  tinted
} from '../../core/placement'
import { setPngDpi } from '../../core/raster/png'
import { transformGroup } from '../../core/svg/document'
import { GUIDE_COLOR, guideStyle, scoreStyle, usesColor } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { IDENTITY, translate } from '../../core/svg/transform'
import type { FlatGroup, Rect } from '../../core/svg/types'
import { MM_PER_INCH } from '../../core/svg/units'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { blobOf, canvasOf, openPlacedPhoto, readPlacedArtwork, samplePlacedPhoto } from './opened'
import { SAMPLE_ARTWORK } from './sample'
import { type MarkerChoice, markerOf, usePlacement, usePlacementSettings } from './store'

/** xTool Studio and XCS read SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
const PNG_FILTER = [{ name: 'PNG image', extensions: ['png'] }]
const PICTURE_FILTER = [{ name: 'Photos', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
const ARTWORK_FILTER = [{ name: 'Artwork', extensions: ['svg', 'png', 'jpg', 'jpeg'] }]
/** The most pixels of the straightened picture on the screen, and of the proof picture. */
const VIEW_PIXELS = 3_000_000
const PROOF_PIXELS = 8_000_000
/** What lies around the photo on the screen, and where the photo shows nothing. */
const PAPER = '#1a1d21'
const PAPER_RGB: [number, number, number] = [26, 29, 33]
/** How the engraving is shown on the item. */
const SHADES = { dark: '#2e2118', light: '#ece8df' }
const SHADE_OPACITY = 0.85
/** How near a number has to be to the pointer to be taken, in pixels of the screen. */
const GRAB = 18
const ACCENT = '#ff8a3d'
const EMPTY: FlatGroup = { type: 'group', children: [] }

const FAULTS: Record<QuadFault, string> = {
  crossed: 'The four numbers do not go round the marker. Put 1 on the first corner and 2, 3 and 4 on the others in turn, clockwise.',
  mirrored: 'The numbers go round the wrong way. From 1, go clockwise as you look down on the marker.',
  small: 'Two of the numbers are in the same place. Drag each one onto its own corner.'
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** The numbers that are dragged onto the marker's corners, at one size on the screen however far the photo is zoomed. */
function Corners(props: { points: Pt[]; scale: number; bad: boolean }): ReactNode {
  const k = props.scale
  const outline = props.points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('') + 'Z'
  const hairs = 'M-19 0H-4M4 0H19M0 -19V-4M0 4V19'
  return (
    <g pointerEvents="none">
      <path d={outline} fill="none" stroke="#0b0d10" strokeOpacity={0.65} strokeWidth={3 * k} />
      <path d={outline} fill="none" stroke={props.bad ? '#ff6b6b' : '#ffffff'} strokeWidth={1.2 * k} />
      {props.points.map((p, i) => (
        <g key={i} data-corner={i + 1} transform={`translate(${p.x} ${p.y}) scale(${k})`}>
          <circle r={11} fill="none" stroke="#0b0d10" strokeOpacity={0.65} strokeWidth={3.6} />
          <circle r={11} fill="none" stroke={ACCENT} strokeWidth={1.6} />
          {/* the hairs stop short of the middle, so that the mark under them stays in sight */}
          <path d={hairs} fill="none" stroke="#0b0d10" strokeOpacity={0.65} strokeWidth={3.2} />
          <path d={hairs} fill="none" stroke={ACCENT} strokeWidth={1.2} />
          <text x={15} y={-14} fontSize={16} fontWeight={700} fill={ACCENT} stroke="#0b0d10" strokeWidth={3.5} paintOrder="stroke">
            {i + 1}
          </text>
        </g>
      ))}
    </g>
  )
}

/** A dashed line around the artwork, to see what there is to take hold of. */
function ArtworkFrame(props: { corners: Pt[]; scale: number }): ReactNode {
  const k = props.scale
  const d = props.corners.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('') + 'Z'
  return (
    <g pointerEvents="none" data-artwork-frame>
      <path d={d} fill="none" stroke="#0b0d10" strokeOpacity={0.5} strokeWidth={2.4 * k} />
      <path d={d} fill="none" stroke={ACCENT} strokeWidth={1 * k} strokeDasharray={`${5 * k} ${4 * k}`} />
    </g>
  )
}

export function PhotoPlacementTool(): ReactNode {
  const s = usePlacementSettings()
  const u = useAppUnits()
  const photo = usePlacement((p) => p.photo)
  const points = usePlacement((p) => p.points)
  const artwork = usePlacement((p) => p.artwork)
  const placement = usePlacement((p) => p.placement)
  const setPhoto = usePlacement((p) => p.setPhoto)
  const setPoint = usePlacement((p) => p.setPoint)
  const setArtwork = usePlacement((p) => p.setArtwork)
  const place = usePlacement((p) => p.place)
  const [view, setView] = useState<'photo' | 'flat'>('photo')
  const [status, setStatus] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [busy, setBusy] = useState<'photo' | 'proof' | null>(null)
  const [over, setOver] = useState(false)
  /** the straightened picture on the screen: the part of the surface it was asked for, and the part its pixels cover */
  const [flat, setFlat] = useState<{ href: string; area: Rect; covered: Rect } | null>(null)
  const [flatError, setFlatError] = useState<string | null>(null)
  const grabbed = useRef<{ index: number; dx: number; dy: number } | null>(null)
  const held = useRef<{ dx: number; dy: number } | null>(null)

  const marker = useMemo<Marker>(() => markerOf(s), [s.marker, s.marksW, s.marksH, s.customW, s.customH, s.upright])
  const markerOk = marker.width > 0 && marker.height > 0
  const fault = photo && points.length === 4 ? quadFault(points) : null

  // from the marker's millimetres to the photo's pixels, on the surface the marks lie on
  const toPhoto = useMemo<Homography | null>(() => {
    if (!photo || points.length !== 4 || fault || !markerOk) return null
    try {
      return homographyFrom(markerCorners(marker), points)
    } catch {
      return null
    }
  }, [photo, points, fault, marker, markerOk])

  const markerPixels = useMemo(() => {
    if (points.length !== 4) return 0
    let sum = 0
    for (let i = 0; i < 4; i++) sum += Math.hypot(points[(i + 1) % 4].x - points[i].x, points[(i + 1) % 4].y - points[i].y)
    return sum / 4
  }, [points])

  // a thick item: where the camera was, and the mapping for the level of its top
  const camera = useMemo<Camera | null>(() => {
    if (!photo || !toPhoto || !(s.lift > 0)) return null
    return cameraFrom(toPhoto, photo.picture.width, photo.picture.height, s.cameraHeight, markerPixels)
  }, [photo, toPhoto, s.lift, s.cameraHeight, markerPixels])
  const liftProblem = !(s.lift > 0) || !toPhoto ? null : !camera ? 'The photo fits no camera. Check that each number is on its corner.' : s.lift >= camera.height ? 'The item cannot be as tall as the camera is high.' : null
  const top = useMemo<Homography | null>(() => {
    if (!toPhoto) return null
    if (!(s.lift > 0)) return toPhoto
    if (!camera || s.lift >= camera.height) return null
    return liftedView(toPhoto, camera, s.lift)
  }, [toPhoto, camera, s.lift])

  const centre = useMemo(() => ({ x: marker.width / 2, y: marker.height / 2 }), [marker])
  /** the photo's own pixels to a millimetre, at the middle of the marker */
  const sharp = top ? photoPixelsPerMm(top, centre) : 0
  const area = useMemo<Rect | null>(() => {
    if (!photo || !top) return null
    return shownArea(top, photo.picture.width, photo.picture.height, { x: 0, y: 0, width: marker.width, height: marker.height }, 4 * Math.max(marker.width, marker.height))
  }, [photo, top, marker])

  // The straightened picture for the screen. Waiting a moment keeps a field that is being typed in
  // from drawing a picture for every key.
  useEffect(() => {
    if (view !== 'flat' || !photo || !top || !area || !(sharp > 0)) return
    let stale = false
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const perMm = Math.min(sharp, Math.sqrt(VIEW_PIXELS / (area.width * area.height)))
          // straightened in the background: a large photo takes a while
          const picture = await runJob('flatPhoto', { photo: keep(photo.picture), top, area, perMm, paper: PAPER_RGB })
          // the picture has whole pixels, so it covers a hair more or less than was asked for
          const covered = { x: area.x, y: area.y, width: picture.width / perMm, height: picture.height / perMm }
          const href = URL.createObjectURL(picture.jpeg)
          if (stale) {
            URL.revokeObjectURL(href)
            return
          }
          setFlatError(null)
          setFlat((before) => {
            if (before) URL.revokeObjectURL(before.href)
            return { href, area, covered }
          })
        } catch (e) {
          if (!stale) setFlatError(message(e))
        }
      })()
    }, 120)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [view, photo, top, area, sharp])
  // a picture that belongs to marks since moved is not shown
  const shownFlat = flat && area && top && flat.area === area ? flat : null
  const lastFlat = useRef<string | null>(null)
  lastFlat.current = flat?.href ?? null
  useEffect(
    () => () => {
      if (lastFlat.current) URL.revokeObjectURL(lastFlat.current)
    },
    []
  )

  // ------------------------------------------------------------------ the artwork where it lies
  const placedArt = useMemo(() => (artwork && placement.width > 0 ? transformGroup(artwork.doc.root, artworkMatrix(artwork.box, placement)) : null), [artwork, placement])
  const bounds = useMemo(() => (artwork && placement.width > 0 ? placedBounds(artwork.box, placement) : null), [artwork, placement])
  const corners = useMemo(() => (artwork && placement.width > 0 ? placedCorners(artwork.box, placement) : null), [artwork, placement])
  const past = artwork && placement.width > 0 && markerOk ? pastMarker(marker, artwork.box, placement) : 0
  const lifted = !!camera && s.lift > 0 && s.lift < camera.height

  /** What is drawn over the straightened photo: the marker where it shows there, and the artwork. */
  const drawn = useMemo<FlatGroup>(() => {
    const children: FlatGroup[] = []
    if (markerOk) children.push(markerGroup(marker, guideStyle(), lifted && camera ? (p) => seenOnLift(p, camera, s.lift) : undefined))
    if (placedArt) children.push(tinted(placedArt, SHADES[s.shade], SHADE_OPACITY))
    return { type: 'group', children }
  }, [marker, markerOk, lifted, camera, s.lift, placedArt, s.shade])

  // ------------------------------------------------------------------ opening things
  // a straightened picture belongs to the photo it was made from, also a photo that came with a project
  useEffect(() => {
    setFlat((before) => {
      if (before) URL.revokeObjectURL(before.href)
      return null
    })
  }, [photo])
  const readPhoto = async (file: SourceFile): Promise<void> => {
    setStatus(null)
    setBusy('photo')
    try {
      setPhoto(await openPlacedPhoto(file))
      setView('photo')
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    } finally {
      setBusy(null)
    }
  }
  const openPhoto = async (): Promise<void> => {
    const file = await platform.openFile({ title: 'Open a photo of the item', filters: PICTURE_FILTER })
    if (file) await readPhoto(file)
  }

  const readArtwork = async (file: SourceFile, at?: Placement): Promise<void> => {
    setStatus(null)
    try {
      const made = await readPlacedArtwork(file)
      // at the size the file gives it, but no wider than half the marker; in the middle of the marker
      const { doc, box } = made
      const toMm = doc.physicalMm && doc.artboard.width > 0 ? doc.physicalMm.width / doc.artboard.width : MM_PER_INCH / 96
      const width = Math.min((box.maxX - box.minX) * toMm, Math.max(10, marker.width / 2))
      setArtwork(made, at ?? { x: marker.width / 2, y: marker.height / 2, width: +width.toFixed(2), turn: 0 })
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    }
  }
  const openArtwork = async (): Promise<void> => {
    const file = await platform.openFile({ title: 'Open the artwork', filters: ARTWORK_FILTER })
    if (file) await readArtwork(file)
  }

  /** The made-up photo of a slate between the laser's marks, with everything set as it was taken. */
  const sample = async (): Promise<void> => {
    setStatus(null)
    setBusy('photo')
    try {
      // a moment for "working" to show: drawing the photo takes a second
      await new Promise((r) => setTimeout(r, 30))
      const opened = await samplePlacedPhoto()
      s.patch({ marker: 'marks', marksW: SAMPLE.marker.width, marksH: SAMPLE.marker.height, lift: SAMPLE.thick, cameraHeight: SAMPLE.cameraHeight, shade: 'light' })
      setPhoto(opened.photo, opened.marks)
      await readArtwork(fileOf('sample wreath.svg', SAMPLE_ARTWORK), { x: 104, y: 72, width: 56, turn: -8 })
      setView('flat')
    } catch (e) {
      setStatus({ tone: 'bad', text: message(e) })
    } finally {
      setBusy(null)
    }
  }

  const onDrop = async (e: DragEvent): Promise<void> => {
    e.preventDefault()
    setOver(false)
    const file = e.dataTransfer.files[0]
    if (!file) return
    const dropped: SourceFile = { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }
    // a drawing is always artwork; a picture is the photo, until there is one and its straightened view is open
    if (/\.svg$/i.test(file.name) || (photo && view === 'flat')) await readArtwork(dropped)
    else await readPhoto(dropped)
  }

  // ------------------------------------------------------------------ saving
  const run = (job: () => Promise<string | null>): void => {
    setStatus(null)
    job()
      .then((name) => name && setStatus({ tone: 'good', text: `Saved ${name}` }))
      .catch((e: unknown) => setStatus({ tone: 'bad', text: message(e) }))
  }
  const mm = (v: number): string => String(+v.toFixed(2))
  const sizeTag = `${mm(marker.width)}x${mm(marker.height)}mm`

  const saveMarks = (): Promise<string | null> => {
    const file = marksFile(marker, scoreStyle())
    const comment = `Marks for photo placement: a cross at each corner of a ${mm(marker.width)} x ${mm(marker.height)} mm rectangle, a ring around the first, and a small cross half way along each side. Blue lines are scored.`
    const svg = serializeSvg(file.group, { widthMm: file.widthMm, heightMm: file.heightMm, toCanvas: IDENTITY, dpi: LASER_DPI, title: 'Placement marks', comment })
    return platform.saveFile({ title: 'Save the marks', defaultName: `placement-marks-${sizeTag}.svg`, filters: SVG_FILTER, data: svg })
  }

  const savePlaced = (): Promise<string | null> => {
    if (!artwork || !placedArt || !bounds) return Promise.resolve(null)
    const file = placedFile(marker, placedArt, bounds, guideStyle())
    const comment =
      `${artwork.name}, placed by a photo. ${marker.kind === 'marks' ? 'The green marks are' : 'The green outline is'} the marker, ${mm(marker.width)} x ${mm(marker.height)} mm: lay it on the real one and set its layer to be ignored. ` +
      `The middle of the artwork is ${mm(placement.x)} mm across and ${mm(placement.y)} mm down from the first corner; it is ${mm(placement.width)} mm wide and turned ${mm(placement.turn)} degrees.`
    const svg = serializeSvg(file.group, { widthMm: file.widthMm, heightMm: file.heightMm, toCanvas: IDENTITY, dpi: LASER_DPI, title: `${artwork.name}, placed`, comment })
    return platform.saveFile({ title: 'Save the artwork in its place', defaultName: `${artwork.name} placed.svg`, filters: SVG_FILTER, data: svg })
  }

  const saveProof = async (): Promise<string | null> => {
    if (!photo || !top || !area || !artwork || !placedArt || !bounds || !(sharp > 0)) return null
    setBusy('proof')
    try {
      // the artwork with room around it, and nothing the photo does not show
      const room = Math.max(0, s.proofRoom)
      const x0 = Math.max(area.x, bounds.x - room)
      const y0 = Math.max(area.y, bounds.y - room)
      const x1 = Math.min(area.x + area.width, bounds.x + bounds.width + room)
      const y1 = Math.min(area.y + area.height, bounds.y + bounds.height + room)
      if (!(x1 > x0) || !(y1 > y0)) throw new Error('The artwork lies outside the photo.')
      const region = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
      const perMm = Math.min(sharp, Math.sqrt(PROOF_PIXELS / (region.width * region.height)))
      const canvas = canvasOf(straighten(photo.picture, top, region, perMm))
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('The picture could not be drawn.')
      const svg = serializeSvg(tinted(placedArt, SHADES[s.shade], SHADE_OPACITY), { widthMm: region.width, heightMm: region.height, toCanvas: translate(-region.x, -region.y), dpi: LASER_DPI })
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
      try {
        const img = new Image()
        img.src = url
        await img.decode()
        ctx.drawImage(img, 0, 0, region.width * perMm, region.height * perMm)
      } finally {
        URL.revokeObjectURL(url)
      }
      const png = setPngDpi(new Uint8Array(await (await blobOf(canvas, 'image/png')).arrayBuffer()), perMm * MM_PER_INCH)
      return await platform.saveFile({ title: 'Save the proof picture', defaultName: `${artwork.name} proof.png`, filters: PNG_FILTER, data: png })
    } finally {
      setBusy(null)
    }
  }

  // ------------------------------------------------------------------ what is shown
  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const d = u.unit === 'in' ? 2 : 1
  const sheetChoice = s.marker !== 'marks' && s.marker !== 'custom'
  const firstCorner = marker.kind === 'marks' ? 'the mark with the ring around it' : 'the corner of the sheet that lies at the back left'
  const ready = !!photo && !!top && !!area
  const greenInArtwork = !!artwork && usesColor(artwork.doc.root, GUIDE_COLOR)
  const sameAsMarks = marker.kind === 'marks' && !!bounds && past === 0
  const why = !photo ? 'Open a photo of the item with the marker in it, or drop one here.' : fault ? FAULTS[fault] : !markerOk ? 'Give the marker a size.' : (liftProblem ?? flatError ?? 'Working…')

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Marker, photo, item and artwork">
        <PanelSection id="photo-placement.marker" title="1. Marker" problem={!markerOk}>
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            For items of any shape, such as a slate or a cutting board. Photograph the item from straight above with a marker of known size in the picture. The photo is straightened and set to true size by the marker, the artwork is placed on it, and the saved file carries the marker along so that the artwork lands where it was put.
          </p>
          <Field label="Marker">
            <Select
              ariaLabel="Marker"
              width={210}
              value={s.marker}
              onChange={(marker: MarkerChoice) => s.patch({ marker })}
              options={[
                { value: 'marks' as MarkerChoice, label: 'Marks scored by the laser' },
                ...(Object.entries(SHEETS) as [SheetSize, (typeof SHEETS)[SheetSize]][]).map(([value, sheet]) => ({ value: value as MarkerChoice, label: `${sheet.label} (${sheet.width} × ${sheet.height} mm)` })),
                { value: 'custom' as MarkerChoice, label: 'A rectangle of another size' }
              ]}
            />
          </Field>
          {s.marker === 'marks' && (
            <>
              <Field label="Between the marks, across">
                <NumberInput value={s.marksW} onChange={(marksW) => s.patch({ marksW })} min={20} {...num} />
              </Field>
              <Field label="Between the marks, down">
                <NumberInput value={s.marksH} onChange={(marksH) => s.patch({ marksH })} min={20} {...num} />
              </Field>
              <Button full disabled={!markerOk} onClick={() => run(saveMarks)}>
                <Download size={14} /> Save the marks to score…
              </Button>
              <p className="m-0 text-[12px] leading-snug text-faint">
                Fix a board or a sheet of card to the bed and score this file on it. Leave the board, and the file in xTool Studio, where they are. Lay the item between the marks and photograph it. The marks then say both how large things are and where the machine is.
              </p>
            </>
          )}
          {sheetChoice && (
            <Segmented
              full
              ariaLabel="How the sheet lies"
              value={s.upright ? 'upright' : 'across'}
              onChange={(v) => s.patch({ upright: v === 'upright' })}
              options={[
                { value: 'across', label: 'Long side from 1 to 2' },
                { value: 'upright', label: 'Short side from 1 to 2' }
              ]}
            />
          )}
          {s.marker === 'custom' && (
            <>
              <Field label="From corner 1 to 2">
                <NumberInput value={s.customW} onChange={(customW) => s.patch({ customW })} min={5} {...num} />
              </Field>
              <Field label="From corner 1 to 4">
                <NumberInput value={s.customH} onChange={(customH) => s.patch({ customH })} min={5} {...num} />
              </Field>
            </>
          )}
          {marker.kind === 'sheet' && (
            <p className="m-0 text-[12px] leading-snug text-faint">
              Lay the item on the sheet or next to it, and photograph both. At the machine the sheet has to lie where it lay in the photo: mark two opposite corners of it with the laser head in xTool Studio, and its rectangle appears on the canvas.
            </p>
          )}
        </PanelSection>

        <PanelSection id="photo-placement.photo" title="2. Photo" problem={!!photo && (!!fault || !markerOk)}>
          {photo && (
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
                {photo.picture.width} × {photo.picture.height} pixels
              </p>
            </>
          )}
          <Button full disabled={busy === 'photo'} onClick={() => void openPhoto()}>
            <ImagePlus size={14} /> {busy === 'photo' ? 'Working…' : photo ? 'Open another photo…' : 'Open a photo…'}
          </Button>
          {!photo && (
            <button type="button" data-sample disabled={busy === 'photo'} className="cursor-pointer self-start border-0 bg-transparent p-0 text-[12px] text-accent underline-offset-2 hover:underline" onClick={() => void sample()}>
              Try a sample photo of a slate
            </button>
          )}
          {photo && (
            <p className="m-0 text-[12px] leading-snug text-faint">
              In the photo, drag 1 onto {firstCorner}, and 2, 3 and 4 onto the other corners in turn, clockwise. Scroll to zoom in on a corner and put the middle of the ring exactly on it.
            </p>
          )}
          {photo && fault && <Note tone="bad">{FAULTS[fault]}</Note>}
          {photo && top && (
            <div className="flex flex-col gap-1 border-t border-line pt-2.5">
              <Readout label="One pixel of the photo" value={`${(1 / sharp).toFixed(2)} mm on the item`} title="How finely the photo shows the item: nothing can be placed more exactly than a pixel or two of it." />
            </div>
          )}
        </PanelSection>

        <PanelSection id="photo-placement.item" title="3. Item" problem={!!liftProblem}>
          <Field label="Top of the item above the marker" hint="Its thickness, when the marker lies on what the item lies on. 0 for a thin item, or when the marker lies on top of it.">
            <NumberInput value={s.lift} onChange={(lift) => s.patch({ lift: Math.max(0, lift) })} min={0} {...num} />
          </Field>
          {s.lift > 0 && (
            <>
              <Field label="Camera above the marker" hint="From the lens straight down to the marker, measured with a tape. The top of a thick item is nearer the camera and looks larger; this is what that is undone by.">
                <NumberInput value={s.cameraHeight} onChange={(cameraHeight) => s.patch({ cameraHeight })} min={50} {...num} />
              </Field>
              {liftProblem && <Note tone="bad">{liftProblem}</Note>}
              {camera && !liftProblem && (
                <>
                  <div className="flex flex-col gap-1 border-t border-line pt-2.5">
                    <Readout label="Photo taken" value={`${camera.tilt.toFixed(0)}° off straight down`} />
                    <Readout label="Camera, by the photo" value={u.fmt(camera.height, u.unit === 'in' ? 1 : 0)} title="A photo taken at a slant shows by itself how high the camera was; one taken from straight above does not, and the measured height is used." />
                  </div>
                  {camera.tilt > 20 && <Note tone="warn">The photo was taken at a slant. From there the sides of a thick item hide what lies behind them, and the placing is less exact. Take it from straight above the middle of the marker.</Note>}
                  {Math.abs(camera.height / s.cameraHeight - 1) > 0.08 && camera.tilt <= 20 && (
                    <Note>By the slant of the photo itself the camera was about {u.fmt(camera.height, u.unit === 'in' ? 1 : 0)} above the marker, and that is what is used.</Note>
                  )}
                </>
              )}
            </>
          )}
        </PanelSection>

        <PanelSection id="photo-placement.artwork" title="4. Artwork">
          {artwork && (
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-text" title={artwork.name}>
                {artwork.name}
              </span>
              <Button variant="ghost" onClick={() => setArtwork(null)} title="Take the artwork away">
                <X size={14} /> Remove
              </Button>
            </div>
          )}
          <Button full onClick={() => void openArtwork()}>
            {artwork ? 'Open other artwork…' : 'Open artwork…'}
          </Button>
          {artwork && (
            <>
              <p className="m-0 text-[12px] leading-snug text-faint">Drag the artwork on the straightened photo to where it should go, or type its place.</p>
              <Field label="Width" hint={`Height follows: ${u.fmt(placedHeight(artwork.box, placement), d)}.`}>
                <NumberInput value={placement.width} onChange={(width) => width > 0 && place({ width })} min={1} {...num} />
              </Field>
              <Field label="Turned">
                <NumberInput value={placement.turn} onChange={(turn) => place({ turn })} min={-360} max={360} unit="°" decimals={1} step={1} />
              </Field>
              <Field label="Middle, across from corner 1">
                <NumberInput value={placement.x} onChange={(x) => place({ x })} {...num} />
              </Field>
              <Field label="Middle, down from corner 1">
                <NumberInput value={placement.y} onChange={(y) => place({ y })} {...num} />
              </Field>
              <Field label="Engraving shown">
                <Segmented
                  ariaLabel="Engraving shown"
                  value={s.shade}
                  onChange={(shade) => s.patch({ shade })}
                  options={[
                    { value: 'dark', label: 'Dark', title: 'As on wood, leather or card' },
                    { value: 'light', label: 'Light', title: 'As on slate, glass or coated metal' }
                  ]}
                />
              </Field>
              {past > 0 && marker.kind === 'marks' && <Note tone="warn">The artwork reaches {u.fmt(past, d)} past the marks. Between the marks the placing is at its best.</Note>}
              {past > 0 && marker.kind === 'sheet' && <Note>The artwork reaches {u.fmt(past, d)} past the marker. The further from the marker, the less exact the placing.</Note>}
              {greenInArtwork && <Note tone="warn">The artwork has the green of the guide in it. In the saved file those parts land on the guide&apos;s layer, which is set to be ignored.</Note>}
            </>
          )}
        </PanelSection>

        <PanelSection id="photo-placement.save" title="5. Save">
          <Button full variant="primary" disabled={!artwork || !placedArt || !markerOk} onClick={() => run(savePlaced)}>
            <Download size={14} /> Save the artwork in its place…
          </Button>
          {marker.kind === 'marks' ? (
            <p className="m-0 text-[12px] leading-snug text-faint">
              In xTool Studio, lay this file on the marks file so that its green marks lie on the blue ones{sameAsMarks ? ': the two files are the same size, so the same X and Y does it' : ''}. Set the green layer to be ignored, and do not scale or turn the file.
            </p>
          ) : (
            <p className="m-0 text-[12px] leading-snug text-faint">
              In xTool Studio, lay the green outline of this file on the rectangle you marked around the sheet, cut corner on corner 1. Set the green layer to be ignored, and do not scale the file.
            </p>
          )}
          <Field label="Proof: room around the artwork">
            <NumberInput value={s.proofRoom} onChange={(proofRoom) => s.patch({ proofRoom: Math.max(0, proofRoom) })} min={0} {...num} />
          </Field>
          <Button full disabled={!ready || !placedArt || busy === 'proof'} onClick={() => run(saveProof)}>
            <Download size={14} /> {busy === 'proof' ? 'Saving…' : 'Save a proof picture…'}
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">The straightened photo with the artwork on it, to show a customer where the engraving goes.</p>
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
            value={view}
            onChange={setView}
            options={[
              { value: 'photo', label: 'Photo', title: 'The photo as it was taken, with the four numbers to put on the marker' },
              { value: 'flat', label: 'Straightened', title: 'The photo from straight above at true size, with the artwork on it' }
            ]}
          />
          {photo && (
            <span data-placement-status className="tabular min-w-0 truncate text-muted">
              {view === 'photo' || !ready || !area
                ? `${photo.picture.width} × ${photo.picture.height} pixels`
                : `${u.num(area.width, u.unit === 'in' ? 1 : 0)} × ${u.fmt(area.height, u.unit === 'in' ? 1 : 0)} shown${lifted ? `, at the top of the item ${u.fmt(s.lift, d)} up` : ''}${shownFlat ? '' : ' · working…'}`}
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
            <div className="flex h-full items-center justify-center p-8 text-center text-muted">{busy === 'photo' ? 'Working…' : why}</div>
          ) : view === 'photo' ? (
            <FlatPreview
              group={EMPTY}
              bounds={{ x: 0, y: 0, width: photo.picture.width, height: photo.picture.height }}
              backdrop={{ href: photo.href, x: 0, y: 0, width: photo.picture.width, height: photo.picture.height }}
              paper={PAPER}
              ariaLabel="The photo and the corners of the marker"
              hint="Scroll to zoom · drag a number onto its corner · double-click to fit"
              overlay={(scale) => <Corners points={points} scale={scale} bad={!!fault} />}
              onGrab={(p) => {
                let best = -1
                let least = GRAB * p.scale
                points.forEach((q, i) => {
                  const away = Math.hypot(q.x - p.x, q.y - p.y)
                  if (away <= least) {
                    least = away
                    best = i
                  }
                })
                if (best < 0) return false
                grabbed.current = { index: best, dx: p.x - points[best].x, dy: p.y - points[best].y }
                return true
              }}
              onDragTo={(p) => {
                const g = grabbed.current
                if (!g) return
                setPoint(g.index, { x: Math.max(0, Math.min(photo.picture.width, p.x - g.dx)), y: Math.max(0, Math.min(photo.picture.height, p.y - g.dy)) })
              }}
              onRelease={() => {
                grabbed.current = null
              }}
            />
          ) : shownFlat && area ? (
            <FlatPreview
              group={drawn}
              bounds={area}
              backdrop={{ href: shownFlat.href, ...shownFlat.covered }}
              paper={PAPER}
              ariaLabel="The straightened photo with the artwork on it"
              hint={artwork ? 'Scroll to zoom · drag the artwork to place it · double-click to fit' : undefined}
              legend={<LegendItem color={GUIDE_COLOR}>where the marker should show</LegendItem>}
              overlay={(scale) => (corners ? <ArtworkFrame corners={corners} scale={scale} /> : null)}
              onGrab={(p) => {
                if (!artwork || !onArtwork(artwork.box, placement, p)) return false
                held.current = { dx: p.x - placement.x, dy: p.y - placement.y }
                return true
              }}
              onDragTo={(p) => {
                const h = held.current
                if (h) place({ x: +(p.x - h.dx).toFixed(2), y: +(p.y - h.dy).toFixed(2) })
              }}
              onRelease={() => {
                held.current = null
              }}
            />
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-center text-muted">{why}</div>
          )}
        </div>
      </main>
    </div>
  )
}
