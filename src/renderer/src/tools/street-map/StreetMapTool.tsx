import { ArrowRight, CloudDownload, Download, FolderOpen } from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'
import { useApp } from '../../app/appStore'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { PlaceSearch } from '../../app/PlaceSearch'
import { fileBase, fileOf } from '../../app/toolProject'
import { useAppUnits } from '../../app/units'
import { keep, useBackground } from '../../background/client'
import type { StreetMapJob } from '../../background/jobs'
import type { Pt } from '../../core/bezier/cubic'
import { fitLine, regionToCurves } from '../../core/shape/fitCurves'
import { type Region, holesOf, regionArea, withoutHoles } from '../../core/shape/region'
import { PLACES, describeLatLon } from '../../core/starmap/places'
import { OSM_CREDIT, OSM_LICENCE, ROAD_CLASSES, type RoadClass, boxAround, countOf } from '../../core/streetmap/osm'
import { sampleTown } from '../../core/streetmap/sample'
import type { MapMake, MapMode, MapShape, MapSheet, StreetMap } from '../../core/streetmap/streetmap'
import { CUT_COLOR, CUT_LAST_COLOR, cutStyle, engraveStyle, scoreStyle } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import type { FlatGroup, FlatNode, PathStyle } from '../../core/svg/types'
import { errorText, platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select, TextInput, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { Stack3D, type Stackable } from '../layered-art/Stack3D'
import { useArtwork } from '../tapered-tumbler/artwork'
import { useSettings as useTumbler } from '../tapered-tumbler/store'
import { readMapOutline, readStreets } from './data'
import { useStreetData, useStreetMap } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
const MAP_FILTER = [{ name: 'Overpass map data', extensions: ['json'] }]
const PAGE = 2
/** Water and parks are fills of their own colours, so the laser software puts each on a layer that can be set lighter. */
const WATER_COLOR = '#333333'
const PARK_COLOR = '#777777'

const SHAPES: { value: MapShape; label: string }[] = [
  { value: 'circle', label: 'Circle' },
  { value: 'rectangle', label: 'Rectangle' },
  { value: 'heart', label: 'Heart' },
  { value: 'outline', label: 'Own outline' }
]

const ROADS: Record<RoadClass, string> = {
  motorway: 'Motorways',
  primary: 'Main roads',
  secondary: 'Through roads',
  street: 'Streets',
  minor: 'Lanes and tracks',
  path: 'Paths'
}

function mm(v: number): string {
  return String(+v.toFixed(2))
}

const fill = (color: string): PathStyle => ({ ...engraveStyle(), fill: color })

/** The sheets of a stack: what each is called in its file's name and in the list, and its colour in the picture. */
const SHEETS: Record<MapSheet['id'], { file: string; label: string; color: string; edge: string }> = {
  base: { file: 'water', label: 'Water, underneath', color: '#5f93c8', edge: '#3f6d9c' },
  parks: { file: 'parks', label: 'Parks', color: '#86ab6c', edge: '#5d8047' },
  streets: { file: 'streets', label: 'Streets', color: '#dfc79e', edge: '#9c8257' }
}
/** Engraving as it looks on wood, in the picture of a stack. */
const BURNT_COLOR = '#4b3524'
const BURNT_LIGHT_COLOR = '#b39a74'
/** Water engraved on a single sheet, in the picture in 3D: darker than the parks, lighter than the streets. */
const BURNT_MIDDLE_COLOR = '#8f7453'

/** The map as a file's drawing: water, parks, the streets, and the outline cut last. */
function mapGroup(map: StreetMap, cutOut: boolean): FlatGroup {
  const children: FlatNode[] = []
  const add = (id: string, label: string, region: Region, style: PathStyle): void => {
    if (regionArea(region) > 0) children.push({ type: 'group', id, label, children: [{ type: 'path', subpaths: regionToCurves(region), style }] })
  }
  add('water', 'Water', map.water, fill(WATER_COLOR))
  add('parks', 'Parks', map.parks, fill(PARK_COLOR))
  add('engrave', 'Streets', map.engrave, engraveStyle())
  if (cutOut) add('cut', 'Outline', map.shape, cutStyle())
  return { type: 'group', children }
}

/** One sheet of a stack as a file's drawing: what is engraved on it, where the next sheet lies, its holes, and its outlines cut last. */
function sheetGroup(map: StreetMap, sheet: MapSheet, guides: boolean): FlatGroup {
  const children: FlatNode[] = []
  const add = (id: string, label: string, region: Region, style: PathStyle): void => {
    if (regionArea(region) > 0) children.push({ type: 'group', id, label, children: [{ type: 'path', subpaths: regionToCurves(region), style }] })
  }
  if (sheet.id === 'streets') {
    add('parks', 'Parks', map.parks, fill(PARK_COLOR))
    add('engrave', 'Streets', map.engrave, engraveStyle())
  }
  const lines = guides ? sheet.guide.filter((line: Pt[]) => line.length >= 2) : []
  if (lines.length) children.push({ type: 'group', id: 'score', label: 'Where the next sheet lies', children: [{ type: 'path', subpaths: lines.map((line) => fitLine(line)), style: scoreStyle() }] })
  add('cut', 'Cut first: holes', holesOf(sheet.region), cutStyle())
  add('cut-last', 'Cut last: outlines', withoutHoles(sheet.region), cutStyle(CUT_LAST_COLOR))
  return { type: 'group', children }
}

/**
 * The map in 3D. A stack is its sheets on one another, the engraving on the
 * one with the streets; a single sheet is that sheet in the map's shape with
 * everything engraved on it.
 */
function solidOf(map: StreetMap): Stackable {
  const burnt = [
    { region: map.water, color: BURNT_MIDDLE_COLOR },
    { region: map.parks, color: BURNT_LIGHT_COLOR },
    { region: map.engrave, color: BURNT_COLOR }
  ].filter((mark) => regionArea(mark.region) > 0)
  const layers = map.sheets.length
    ? map.sheets.map((sheet) => ({ region: sheet.region, color: SHEETS[sheet.id].color, marks: sheet.id === 'streets' ? burnt : undefined }))
    : [{ region: map.shape, color: SHEETS.streets.color, marks: burnt }]
  return { sheet: map.bounds, layers, spacer: null, spacersBetween: 0 }
}

/** A stack from above, each sheet in a colour of its own. */
function stackGroup(map: StreetMap): FlatGroup {
  const children: FlatNode[] = map.sheets.map((sheet) => ({
    type: 'path',
    subpaths: regionToCurves(sheet.region),
    style: { fill: SHEETS[sheet.id].color, stroke: SHEETS[sheet.id].edge, strokeWidth: 0.12, fillRule: 'nonzero', opacity: 1, extra: {} }
  }))
  if (regionArea(map.parks) > 0) children.push({ type: 'path', subpaths: regionToCurves(map.parks), style: fill(BURNT_LIGHT_COLOR) })
  children.push({ type: 'path', subpaths: regionToCurves(map.engrave), style: fill(BURNT_COLOR) })
  return { type: 'group', children }
}

export function StreetMapTool(): ReactNode {
  const s = useStreetMap()
  const held = useStreetData()
  const u = useAppUnits()
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [busy, setBusy] = useState<'fetch' | 'use' | null>(null)

  const place = s.placeId === 'typed' ? null : PLACES.find((p) => p.id === s.placeId)
  const centre = place ? { lat: place.lat, lon: place.lon } : { lat: s.lat, lon: s.lon }
  const name = place ? place.name : s.placeName.trim() || describeLatLon(centre.lat, centre.lon)
  const street = held.street
  const stack = s.make === 'stack'
  const wanted = boxAround(centre, s.radius * (s.shape === 'rectangle' ? Math.max(1, s.height / s.width) : 1))
  const covered = !street?.box || (street.box.south <= wanted.south && street.box.north >= wanted.north && street.box.west <= wanted.west && street.box.east >= wanted.east)

  const job = useMemo((): StreetMapJob | null => {
    if (!street) return null
    if (s.shape === 'outline' && !held.outline) return null
    return {
      data: keep(street.data),
      options: {
        centre,
        radius: s.radius,
        shape: s.shape,
        width: s.width,
        height: s.height,
        outline: held.outline?.region ?? null,
        widths: s.widths,
        river: s.river,
        rail: s.rail,
        water: s.water,
        parks: s.parks,
        mode: s.mode,
        border: s.border,
        make: s.make,
        parkSheet: stack && s.parkSheet,
        bridge: stack ? s.bridge : 0,
        smallest: stack ? s.smallest : 0
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [street, held.outline, centre.lat, centre.lon, s.radius, s.shape, s.width, s.height, s.widths, s.river, s.rail, s.water, s.parks, s.mode, s.border, s.make, s.parkSheet, s.bridge, s.smallest])
  const worked = useBackground('streetMap', job)
  const map = job ? worked.value : null
  const error = job ? worked.error : null
  const stacked = !!map && map.sheets.length > 0
  const drawing = useMemo(() => (map ? (map.sheets.length ? stackGroup(map) : mapGroup(map, s.cutOut)) : null), [map, s.cutOut])
  const solid = useMemo(() => (map && s.view === '3d' ? solidOf(map) : null), [map, s.view])

  const fetchStreets = async (): Promise<void> => {
    setMessage(null)
    setBusy('fetch')
    try {
      // a little beyond the map, so streets run to its edge
      const box = boxAround(centre, s.radius * 1.15 * (s.shape === 'rectangle' ? Math.max(1, s.height / s.width) : 1))
      const bytes = await platform.fetchMap({ kind: 'streets', ...box })
      const fetched = readStreets({ name: 'streets.json', bytes }, box, `OpenStreetMap round ${name}`)
      held.set({ street: fetched })
      setMessage({ tone: 'good', text: `${countOf(fetched.data)} streets and areas from OpenStreetMap.` })
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    } finally {
      setBusy(null)
    }
  }
  const openData = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open map data', filters: MAP_FILTER })
      if (!file) return
      held.set({ street: readStreets(file, null, file.name) })
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    }
  }
  const openOutline = async (): Promise<void> => {
    setMessage(null)
    try {
      const file = await platform.openFile({ title: 'Open the outline', filters: SVG_FILTER })
      if (!file) return
      held.set({ outline: readMapOutline(file) })
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    }
  }

  const fileBaseName = `street map ${fileBase(name.replace(/[°,]/g, ''), 'place')}`
  const fileOfDrawing = (group: FlatGroup, title: string, about: string): string => {
    if (!map) throw new Error('Nothing to save.')
    const b = map.bounds
    return serializeSvg(group, {
      widthMm: b.width + 2 * PAGE,
      heightMm: b.height + 2 * PAGE,
      toCanvas: [1, 0, 0, 1, PAGE - b.x, PAGE - b.y],
      dpi: LASER_DPI,
      title: `${title} ${OSM_CREDIT}`,
      comment: `${about}Streets of ${name} (${describeLatLon(centre.lat, centre.lon)}), ${Math.round(s.radius * 2)} m across at 1:${Math.round(map.scale * 1000)}. ${OSM_LICENCE}. ${OSM_CREDIT}.`
    })
  }
  const fileText = (): string => {
    if (!map || stacked) throw new Error('Nothing to save.')
    return fileOfDrawing(mapGroup(map, s.cutOut), `Street map of ${name}`, '')
  }
  const save = async (): Promise<void> => {
    setMessage(null)
    try {
      const saved = await platform.saveFile({ title: 'Save the street map', defaultName: `${fileBaseName}.svg`, filters: SVG_FILTER, data: fileText() })
      if (saved) setMessage({ tone: 'good', text: `Saved ${saved}` })
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    }
  }
  const saveSheets = async (): Promise<void> => {
    if (!map || !stacked) return
    setMessage(null)
    try {
      const n = map.sheets.length
      const files = map.sheets.map((sheet, k) => ({
        name: `${fileBaseName} sheet ${k + 1} of ${n} ${SHEETS[sheet.id].file}.svg`,
        data: fileOfDrawing(
          sheetGroup(map, sheet, s.guides),
          `Street map of ${name}, sheet ${k + 1} of ${n}`,
          `Sheet ${k + 1} of ${n}, counted from the one underneath: ${SHEETS[sheet.id].file}${sheet.pieces > 1 ? `, in ${sheet.pieces} pieces` : ''}. `
        )
      }))
      const folder = await platform.chooseFolder('Choose a folder for the sheets')
      if (!folder) return
      for (const f of files) await platform.writeToFolder(folder.id, f.name, f.data)
      setMessage({ tone: 'good', text: `Saved ${files.length} files in ${folder.name}` })
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    }
  }
  const use = async (): Promise<void> => {
    setMessage(null)
    setBusy('use')
    try {
      const artwork = useArtwork.getState()
      await artwork.load(`street map ${name}.svg`, new TextEncoder().encode(fileText()))
      const failed = useArtwork.getState().error
      if (failed) throw new Error(failed)
      useTumbler.getState().patch({ variant: 'logo' })
      useApp.getState().setTool('tapered-tumbler')
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    } finally {
      setBusy(null)
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 3 : 2, step: u.unit === 'in' ? 0.005 : 0.05 }
  const dd = u.unit === 'in' ? 2 : 1
  const placeOptions = [{ value: 'typed', label: 'Latitude and longitude' }, ...PLACES.map((p) => ({ value: p.id, label: `${p.name}, ${p.country}` }))]

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Street map">
        <PanelSection id="street-map.place" title="1. The place">
          <PlaceSearch onFound={(found) => s.patch({ placeId: 'typed', lat: found.lat, lon: found.lon, placeName: found.name })} />
          <Field label="Place">
            <Select
              ariaLabel="Place"
              width={190}
              value={s.placeId === 'typed' || PLACES.some((p) => p.id === s.placeId) ? s.placeId : 'typed'}
              onChange={(placeId) => {
                const p = PLACES.find((x) => x.id === placeId)
                s.patch(p ? { placeId, lat: p.lat, lon: p.lon, placeName: '' } : { placeId, placeName: '' })
              }}
              options={placeOptions}
            />
          </Field>
          {s.placeId === 'typed' && (
            <>
              <Field label="Name" hint="For the name and the title of the file.">
                <TextInput ariaLabel="Place name" value={s.placeName} onChange={(placeName) => s.patch({ placeName })} placeholder={describeLatLon(centre.lat, centre.lon)} />
              </Field>
              <Field label="Latitude" hint="North is positive, south negative.">
                <NumberInput ariaLabel="Latitude" value={s.lat} onChange={(lat) => Math.abs(lat) <= 90 && s.patch({ lat })} min={-90} max={90} step={0.001} decimals={5} unit="°" />
              </Field>
              <Field label="Longitude" hint="East is positive, west negative.">
                <NumberInput ariaLabel="Longitude" value={s.lon} onChange={(lon) => Math.abs(lon) <= 180 && s.patch({ lon })} min={-180} max={180} step={0.001} decimals={5} unit="°" />
              </Field>
            </>
          )}
          <Field label="Area" hint="From the middle of the map to its left and right edges, on the ground.">
            <NumberInput ariaLabel="Area" value={s.radius} onChange={(radius) => s.patch({ radius })} min={100} max={8000} step={100} decimals={0} unit="m" />
          </Field>
          <Button full variant="primary" disabled={busy !== null} onClick={() => void fetchStreets()}>
            <CloudDownload size={14} /> {busy === 'fetch' ? 'Fetching the streets…' : 'Fetch the streets'}
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            This asks OpenStreetMap's Overpass server over the internet, once a place: the answer is kept on this computer.{' '}
            <button type="button" data-sample className="text-accent underline" onClick={() => held.set({ street: readStreets(fileOf('sample town.json', sampleTown(centre)), null, 'a made-up sample town') })}>
              Try a sample town
            </button>{' '}
            or{' '}
            <button type="button" className="text-accent underline" onClick={() => void openData()}>
              open map data saved from Overpass
            </button>
            .
          </p>
          {street && <p className="m-0 text-[12px] text-muted">Streets from {street.from}.</p>}
          {street && !covered && <Note tone="warn">The map now reaches beyond the streets fetched: fetch them again.</Note>}
        </PanelSection>

        <PanelSection id="street-map.shape" title="2. Shape and size">
          <Segmented ariaLabel="Shape" value={s.shape} onChange={(shape: MapShape) => s.patch({ shape })} options={SHAPES} />
          <Field label="Width">
            <NumberInput ariaLabel="Map width" value={s.width} onChange={(width) => s.patch({ width })} min={20} max={1000} {...num} />
          </Field>
          {s.shape === 'rectangle' && (
            <Field label="Height">
              <NumberInput ariaLabel="Map height" value={s.height} onChange={(height) => s.patch({ height })} min={20} max={1000} {...num} />
            </Field>
          )}
          {s.shape === 'outline' && (
            <>
              <Button full onClick={() => void openOutline()}>
                <FolderOpen size={14} /> {held.outline ? 'Open another outline…' : 'Open an outline…'}
              </Button>
              {held.outline && <p className="m-0 text-[12px] text-muted">{held.outline.name}, fitted to the width.</p>}
            </>
          )}
          <Field label="Border" hint="A ring engraved round the inside of the edge; 0 for none.">
            <NumberInput ariaLabel="Border" value={s.border} onChange={(border) => s.patch({ border })} min={0} max={20} {...fine} />
          </Field>
          {!stack && <Toggle checked={s.cutOut} onChange={(cutOut) => s.patch({ cutOut })} label="Cut the shape out" />}
        </PanelSection>

        <PanelSection id="street-map.streets" title="3. Streets">
          <Segmented
            ariaLabel="Engrave"
            value={s.mode}
            onChange={(mode: MapMode) => s.patch({ mode })}
            options={[
              { value: 'streets', label: 'The streets', title: 'The streets are engraved' },
              { value: 'ground', label: 'Round them', title: 'The streets stand, the ground round them is engraved' }
            ]}
          />
          {ROAD_CLASSES.map((cls) => (
            <Field key={cls} label={ROADS[cls]} hint={cls === 'path' ? '0 leaves them out.' : undefined}>
              <NumberInput ariaLabel={ROADS[cls]} value={s.widths[cls]} onChange={(w) => s.patch({ widths: { ...s.widths, [cls]: w } })} min={0} max={10} {...fine} />
            </Field>
          ))}
          <Field label="Rivers" hint={stack ? 'Cut out with the rest of the water; 0 leaves them out.' : undefined}>
            <NumberInput ariaLabel="Rivers" value={s.river} onChange={(river) => s.patch({ river })} min={0} max={10} {...fine} />
          </Field>
          <Field label="Railways">
            <NumberInput ariaLabel="Railways" value={s.rail} onChange={(rail) => s.patch({ rail })} min={0} max={10} {...fine} />
          </Field>
          {!stack && <Toggle checked={s.water} onChange={(water) => s.patch({ water })} label="The sea, lakes and wide rivers filled" />}
          {!(stack && s.parkSheet) && <Toggle checked={s.parks} onChange={(parks) => s.patch({ parks })} label="Parks and woods filled" />}
        </PanelSection>

        <PanelSection id="street-map.sheets" title="4. Sheets">
          <Segmented
            ariaLabel="Make"
            value={s.make}
            onChange={(make: MapMake) => s.patch({ make })}
            options={[
              { value: 'sheet', label: 'One sheet', title: 'Everything is engraved on one sheet' },
              { value: 'stack', label: 'A stack', title: 'The water is cut out, over a sheet of another colour' }
            ]}
          />
          {stack ? (
            <>
              <p className="m-0 text-[12px] leading-snug text-faint">
                Sheets to glue on one another: a whole one underneath in the colour of the water, and on it the land with the streets, the sea, lakes and rivers cut out of it.
              </p>
              <Toggle checked={s.parkSheet} onChange={(parkSheet) => s.patch({ parkSheet })} label="A sheet for the parks between the two" />
              <Field label="Bridges" hint="How wide the sheet stays under a street that crosses water; 0 cuts the streets away there.">
                <NumberInput ariaLabel="Bridges" value={s.bridge} onChange={(bridge) => s.patch({ bridge })} min={0} max={10} {...fine} />
              </Field>
              <Field label="Smallest piece" hint="Islands, ponds and parks smaller than this are left out.">
                <NumberInput ariaLabel="Smallest piece" value={s.smallest} onChange={(smallest) => s.patch({ smallest })} min={0} max={500} step={1} decimals={0} unit="mm²" />
              </Field>
              <Toggle checked={s.guides} onChange={(guides) => s.patch({ guides })} label="The next sheet's outline scored on each" />
            </>
          ) : (
            <p className="m-0 text-[12px] leading-snug text-faint">A stack cuts the water out of the map and puts a sheet of another colour under it.</p>
          )}
          <Field label="Thickness" hint={stack ? 'Of each sheet, for the picture in 3D.' : 'Of the sheet, for the picture in 3D.'}>
            <NumberInput ariaLabel="Thickness" value={s.thickness} onChange={(thickness) => s.patch({ thickness })} min={0.5} max={20} {...fine} />
          </Field>
        </PanelSection>
      </ToolPanel>

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-2 py-1.5">
          <PanelToggle side="left" />
          <Segmented
            ariaLabel="Show"
            value={s.view}
            onChange={(view) => s.patch({ view })}
            options={[
              { value: 'flat', label: 'From above' },
              { value: '3d', label: '3D' }
            ]}
          />
          <span className="text-[12.5px] text-muted">{map ? `${name}, 1:${Math.round(map.scale * 1000).toLocaleString('en')}` : ''}</span>
          {worked.busy && <span className="text-[12px] text-faint">Drawing…</span>}
          <div className="ml-auto">
            <PanelToggle side="right" />
          </div>
        </div>
        <div className="min-h-0 flex-1">
          {map && solid && <Stack3D made={solid} thickness={s.thickness} />}
          {map && drawing && s.view === 'flat' && (
            <FlatPreview
              group={drawing}
              bounds={map.bounds}
              ariaLabel="The street map"
              caption={`${u.num(map.bounds.width, dd)} × ${u.fmt(map.bounds.height, dd)} · ${OSM_CREDIT}`}
              legend={
                stacked ? (
                  <>
                    {map.sheets.map((sheet) => (
                      <LegendItem key={sheet.id} color={SHEETS[sheet.id].color}>
                        {SHEETS[sheet.id].file}
                      </LegendItem>
                    ))}
                    <LegendItem color={BURNT_COLOR}>engraved</LegendItem>
                  </>
                ) : (
                  <>
                    <LegendItem color="#000000">engrave</LegendItem>
                    {s.cutOut && <LegendItem color={CUT_COLOR}>cut</LegendItem>}
                  </>
                )
              }
            />
          )}
          {!street && <div className="flex h-full items-center justify-center px-8 text-center text-muted">Choose a place and fetch its streets.</div>}
          {street && s.shape === 'outline' && !held.outline && <div className="flex h-full items-center justify-center px-8 text-center text-muted">Open an SVG file with the outline to fill.</div>}
          {error && !map && <div className="flex h-full items-center justify-center px-8 text-center text-muted">{error}</div>}
        </div>
      </main>

      <ToolPanel side="right" label="Check and save">
        <PanelSection id="street-map.save" title="5. Check and save" problem={!!error}>
          {error && <Note tone="bad">{error}</Note>}
          {map && (
            <div data-street-map data-sheets={map.sheets.length} className="flex flex-col gap-1">
              <Readout label="Map" value={`${u.num(map.bounds.width, dd)} × ${u.fmt(map.bounds.height, dd)}`} />
              <Readout label="Scale" value={`1:${Math.round(map.scale * 1000).toLocaleString('en')}`} title={`${mm(map.scale)} m on the ground to 1 mm`} />
              <Readout label="Streets" value={`${street ? street.data.roads.length : 0}`} />
              {map.sheets.map((sheet, k) => (
                <Readout key={sheet.id} label={`Sheet ${k + 1}`} value={`${SHEETS[sheet.id].label}${sheet.pieces > 1 ? `, ${sheet.pieces} pieces` : ''}`} />
              ))}
            </div>
          )}
          {map?.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          {stacked ? (
            <Button full variant="primary" onClick={() => void saveSheets()}>
              <Download size={14} /> Save {map.sheets.length} files…
            </Button>
          ) : (
            <>
              <Button full variant="primary" disabled={!map} onClick={() => void save()}>
                <Download size={14} /> Save the map
              </Button>
              <Button full disabled={!map || busy !== null} onClick={() => void use()}>
                <ArrowRight size={14} /> {busy === 'use' ? 'Handing over…' : 'Use on the tumbler'}
              </Button>
            </>
          )}
          {stacked && (
            <p className="m-0 text-[12px] leading-snug text-faint">
              One file a sheet, numbered from the one underneath up. In each the holes are red, to cut first, and the outlines purple, to cut last, so that nothing moves before it is cut. Glue every
              piece on its place scored on the sheet below.
            </p>
          )}
          <p className="m-0 text-[12px] leading-snug text-faint">
            Map data {OSM_CREDIT}, under the Open Database Licence. Every file says so; if you sell maps, say it where you show them too.
            {stacked ? '' : ' Water and parks are fills of their own greys, so they can be engraved lighter.'}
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
