import { Download } from 'lucide-react'
import { type ReactNode, useMemo, useRef, useState } from 'react'
import { useChosenFont } from '../../app/fonts'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { PlaceSearch } from '../../app/PlaceSearch'
import { fileBase } from '../../app/toolProject'
import { useAppUnits } from '../../app/units'
import { keep, useBackground } from '../../background/client'
import type { StarMapJob } from '../../background/jobs'
import { type FoundPlace, zoneFor, zonesOfCountry } from '../../core/places/search'
import type { StarMap, StarMapOptions } from '../../core/starmap/chart'
import { PLACES, describeLatLon } from '../../core/starmap/places'
import { type ClockTime, clockToUtc, knownZone } from '../../core/starmap/time'
import { CUT_COLOR, ENGRAVE_COLOR } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import { translate } from '../../core/svg/transform'
import { platform } from '../../platform'
import { Button, Field, Note, NumberInput, Segmented, Select, SliderNumber, Stat, TextInput, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { FontPicker } from '../../ui/FontPicker'
import { useSettings as useTumbler } from '../tapered-tumbler/store'
import { type StarMapSettings, useStarMap } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const SVG_FILTER = [{ name: 'SVG', extensions: ['svg'] }]
const ZONES = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? []
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The date and time as typed, or null when they are not a real date and time between the years 1000 and 3000. */
function clockOf(date: string, time: string): ClockTime | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const t = /^(\d{1,2}):(\d{2})/.exec(time)
  if (!d || !t) return null
  const c = { year: Number(d[1]), month: Number(d[2]), day: Number(d[3]), hour: Number(t[1]), minute: Number(t[2]) }
  const check = new Date(Date.UTC(c.year, c.month - 1, c.day))
  if (c.year < 1000 || c.year > 3000 || check.getUTCMonth() !== c.month - 1 || check.getUTCDate() !== c.day || c.hour > 23 || c.minute > 59) return null
  return c
}

/** Friday 18 December 2026, 9:00 pm */
function describeClock(c: ClockTime): string {
  const weekday = DAYS[new Date(Date.UTC(c.year, c.month - 1, c.day)).getUTCDay()]
  const hour = c.hour % 12 === 0 ? 12 : c.hour % 12
  return `${weekday} ${c.day} ${MONTHS[c.month - 1]} ${c.year}, ${hour}:${String(c.minute).padStart(2, '0')} ${c.hour < 12 ? 'am' : 'pm'}`
}

interface Where {
  name: string | null
  lat: number
  lon: number
  zone: string
}

function whereOf(s: StarMapSettings): Where {
  const place = s.placeId === 'typed' ? null : PLACES.find((p) => p.id === s.placeId)
  return place ? { name: place.name, lat: place.lat, lon: place.lon, zone: place.zone } : { name: s.placeName.trim() || null, lat: s.lat, lon: s.lon, zone: s.zone }
}

export function StarMapTool(): ReactNode {
  const s = useStarMap()
  const u = useAppUnits()
  const minLine = useTumbler((t) => t.output.minLine)
  const [status, setStatus] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  /** said under the time zone after a search, while the zone is still the one the search took */
  const [zoneNote, setZoneNote] = useState<string | null>(null)

  /** A place found by its address: where it is, its name for the chart, and the time zone it is most likely in. */
  const found = (place: FoundPlace): void => {
    const guess = zoneFor(place, zonesOfCountry(place.country), PLACES)
    s.patch({ placeId: 'typed', lat: place.lat, lon: place.lon, placeName: place.short, ...(guess ? { zone: guess.zone } : {}) })
    setZoneNote(
      !guess
        ? 'The time zone could not be told from the place: check it.'
        : guess.from
          ? `The time zone is that of ${guess.from}, the nearest town the app knows. Check it if the place is near where the time changes.`
          : null
    )
  }

  const where = whereOf(s)
  const clock = clockOf(s.date, s.time)
  const zoneOk = knownZone(where.zone)
  const utcMs = clock && zoneOk ? clockToUtc(clock, where.zone) : null
  const textLines = [s.title, s.placeLine ? `${where.name ? `${where.name}, ` : ''}${describeLatLon(where.lat, where.lon)}` : '', s.dateLine && clock ? describeClock(clock) : '']
  const lettered = s.constellationNames || s.starNames || s.cardinal || textLines.some((t) => t.trim())
  const chosen = useChosenFont(lettered ? s.fontId : '')
  const font = lettered ? chosen.font : null

  const options = useMemo((): StarMapOptions | null => {
    if (utcMs === null) return null
    return {
      utcMs,
      latitude: where.lat,
      longitude: where.lon,
      diameter: s.diameter,
      projection: s.projection,
      faintest: s.faintest,
      smallest: s.smallest,
      largest: s.largest,
      ring: s.ring,
      lines: s.lines ? { width: s.lineWidth, gap: s.lineGap } : null,
      constellationNames: s.constellationNames ? s.nameHeight : null,
      starNames: s.starNames ? s.starNameHeight : null,
      cardinal: s.cardinal ? s.cardinalHeight : null,
      text: { lines: textLines.filter((t) => t.trim()), capHeight: s.textHeight },
      engrave: s.engrave,
      cut: s.cut === 'none' ? null : { shape: s.cut, margin: s.cutMargin }
    }
    // textLines is a new list on every render; its words stand for it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [utcMs, where.lat, where.lon, s.diameter, s.projection, s.faintest, s.smallest, s.largest, s.ring, s.lines, s.lineWidth, s.lineGap, s.constellationNames, s.nameHeight, s.starNames, s.starNameHeight, s.cardinal, s.cardinalHeight, textLines.join('\n'), s.textHeight, s.engrave, s.cut, s.cutMargin])
  // drawing a chart takes a moment: it is made in the background, and typing goes on meanwhile
  const job = useMemo((): StarMapJob | null => (options ? { options, font: font ? keep(font.source) : null } : null), [options, font])
  // said of the chart on show, so it changes with the chart and not before
  const abouts = useRef(new WeakMap<StarMapJob, string>())
  if (job) abouts.current.set(job, clock ? `${where.name ?? describeLatLon(where.lat, where.lon)} on ${describeClock(clock)}` : '')
  const sky = useBackground('starMap', job)
  const about = (sky.input && abouts.current.get(sky.input)) ?? ''
  const built: StarMap | { error: string } | null = sky.error ? { error: sky.error } : sky.value
  const map = built && !('error' in built) ? built : null

  const save = async (): Promise<void> => {
    if (!map || !clock) return
    setStatus(null)
    try {
      const { page } = map
      const name = `star map ${fileBase(where.name ?? describeLatLon(where.lat, where.lon).replace(/[°,]/g, ''), 'place')} ${s.date}`
      const data = serializeSvg(map.group, {
        widthMm: page.width,
        heightMm: page.height,
        toCanvas: translate(-page.x, -page.y),
        dpi: LASER_DPI,
        title: name,
        comment:
          `The sky over ${where.name ?? describeLatLon(where.lat, where.lon)} on ${describeClock(clock)} (${where.zone}), ${map.stars} stars. ` +
          `${s.engrave === 'stars' ? 'The stars, lines and lettering are engraved in black.' : 'The sky is engraved in black; the stars and lines are left bare.'}` +
          `${s.cut !== 'none' ? ' The red line is cut.' : ''} Stars from the HYG database (CC BY-SA 4.0), constellation lines by Marc van der Sluys (CC BY 4.0).`
      })
      const saved = await platform.saveFile({ title: 'Save the star map', defaultName: `${name}.svg`, filters: SVG_FILTER, data })
      if (saved) setStatus({ tone: 'good', text: `Saved ${saved}` })
    } catch (e) {
      setStatus({ tone: 'bad', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 3 : 2, step: u.unit === 'in' ? 0.001 : 0.05 }
  const d = u.unit === 'in' ? 2 : 1
  const placeOptions = [{ value: 'typed', label: 'Latitude and longitude' }, ...PLACES.map((p) => ({ value: p.id, label: `${p.name}, ${p.country}` }))]
  const tooFine = [s.smallest < minLine && 'the smallest stars', s.lines && s.lineWidth < minLine && 'the constellation lines'].filter(Boolean)
  const inputClass = 'h-7 rounded-md border border-line bg-field px-2 text-text outline-none focus:border-accent'

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Place, time and chart">
        <PanelSection id="star-map.when" title="1. When and where">
          <p className="m-0 text-[12.5px] leading-snug text-muted">
            The night sky over a place at a moment, as a round chart: stars sized by brightness, constellation lines, and
            lines of text underneath. Nothing is looked up online, unless you search for a place.
          </p>
          <PlaceSearch onFound={found} />
          <Field label="Place">
            <Select
              ariaLabel="Place"
              width={190}
              value={s.placeId === 'typed' || PLACES.some((p) => p.id === s.placeId) ? s.placeId : 'typed'}
              onChange={(placeId) => {
                const p = PLACES.find((x) => x.id === placeId)
                // a place typed in starts from the one that was picked
                s.patch(p ? { placeId } : { placeId, lat: where.lat, lon: where.lon, zone: where.zone, placeName: '' })
                setZoneNote(null)
              }}
              options={placeOptions}
            />
          </Field>
          {s.placeId === 'typed' ? (
            <>
              <Field label="Name" hint="Goes in front of the latitude and longitude on the chart's line for the place.">
                <TextInput ariaLabel="Place name" value={s.placeName} onChange={(placeName) => s.patch({ placeName })} placeholder="No name" />
              </Field>
              <Field label="Latitude" hint="North is positive, south negative.">
                <NumberInput ariaLabel="Latitude" value={s.lat} onChange={(lat) => Math.abs(lat) <= 90 && s.patch({ lat })} min={-90} max={90} step={0.01} decimals={2} unit="°" />
              </Field>
              <Field label="Longitude" hint="East is positive, west negative.">
                <NumberInput ariaLabel="Longitude" value={s.lon} onChange={(lon) => Math.abs(lon) <= 180 && s.patch({ lon })} min={-180} max={180} step={0.01} decimals={2} unit="°" />
              </Field>
              <Field label="Time zone">
                <Select
                  ariaLabel="Time zone"
                  width={190}
                  value={s.zone}
                  onChange={(zone) => {
                    s.patch({ zone })
                    setZoneNote(null)
                  }}
                  options={(ZONES.includes(s.zone) ? ZONES : [s.zone, ...ZONES]).map((z) => ({ value: z, label: z.replace(/_/g, ' ') }))}
                />
              </Field>
              {zoneNote && <Note tone="warn">{zoneNote}</Note>}
            </>
          ) : (
            <p className="m-0 text-[12px] text-faint">
              {describeLatLon(where.lat, where.lon)}, {where.zone.replace(/_/g, ' ')}
            </p>
          )}
          <Field label="Date">
            <input type="date" aria-label="Date" value={s.date} min="1000-01-01" max="3000-12-31" onChange={(e) => s.patch({ date: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Time" hint="On the clocks of the place, summer time and all.">
            <input type="time" aria-label="Time" value={s.time} onChange={(e) => s.patch({ time: e.target.value })} className={inputClass} />
          </Field>
          {!clock && <Note tone="bad">Enter a date between the years 1000 and 3000, and a time.</Note>}
          {!zoneOk && <Note tone="bad">This computer does not know the time zone {where.zone}.</Note>}
          {clock && (clock.year < 1700 || clock.year > 2300) && (
            <Note>So far from the year 2000 some stars have moved a little on their own, which the chart leaves out.</Note>
          )}
        </PanelSection>

        <PanelSection id="star-map.stars" title="2. Stars">
          <Field label="Diameter" hint="Across the chart, the ring round it included.">
            <NumberInput ariaLabel="Diameter" value={s.diameter} onChange={(diameter) => diameter >= 30 && s.patch({ diameter })} min={30} {...num} />
          </Field>
          <Field label="Faintest stars" hint="Magnitude: 3 shows the bright stars only, 6 all the eye sees on a dark night.">
            <SliderNumber ariaLabel="Faintest stars" value={s.faintest} onChange={(faintest) => s.patch({ faintest })} min={2} max={6.5} decimals={1} step={0.1} sliderStep={0.1} />
          </Field>
          <Field label="Smallest star">
            <NumberInput ariaLabel="Smallest star" value={s.smallest} onChange={(smallest) => smallest > 0 && s.patch({ smallest })} min={0.05} {...fine} />
          </Field>
          <Field label="Largest star" hint="The brightest star of the sky, Sirius. The rest lie between by brightness.">
            <NumberInput ariaLabel="Largest star" value={s.largest} onChange={(largest) => largest > 0 && s.patch({ largest })} min={0.05} {...fine} />
          </Field>
          <Field label="Projection">
            <Segmented
              ariaLabel="Projection"
              value={s.projection}
              onChange={(projection) => s.patch({ projection })}
              options={[
                { value: 'stereographic', label: 'True shapes', title: 'Stereographic: constellations keep their shapes; near the horizon they grow larger' },
                { value: 'equidistant', label: 'Even heights', title: 'Equidistant: every ten degrees of height take the same room' }
              ]}
            />
          </Field>
        </PanelSection>

        <PanelSection id="star-map.lines" title="3. Lines and names">
          <Toggle checked={s.lines} onChange={(lines) => s.patch({ lines })} label="Constellation lines" />
          {s.lines && (
            <>
              <Field label="Line width">
                <NumberInput ariaLabel="Line width" value={s.lineWidth} onChange={(lineWidth) => lineWidth > 0 && s.patch({ lineWidth })} min={0.05} {...fine} />
              </Field>
              <Field label="Gap at the stars" hint="Lines stop this far short of a star, and of names.">
                <NumberInput ariaLabel="Gap at the stars" value={s.lineGap} onChange={(lineGap) => lineGap >= 0 && s.patch({ lineGap })} min={0} {...fine} />
              </Field>
            </>
          )}
          <Toggle checked={s.constellationNames} onChange={(constellationNames) => s.patch({ constellationNames })} label="Constellation names" />
          {s.constellationNames && (
            <Field label="Name height">
              <NumberInput ariaLabel="Name height" value={s.nameHeight} onChange={(nameHeight) => nameHeight > 0 && s.patch({ nameHeight })} min={0.5} {...fine} />
            </Field>
          )}
          <Toggle checked={s.starNames} onChange={(starNames) => s.patch({ starNames })} label="Names of the brightest stars" />
          {s.starNames && (
            <Field label="Star name height">
              <NumberInput ariaLabel="Star name height" value={s.starNameHeight} onChange={(starNameHeight) => starNameHeight > 0 && s.patch({ starNameHeight })} min={0.5} {...fine} />
            </Field>
          )}
          <Toggle checked={s.cardinal} onChange={(cardinal) => s.patch({ cardinal })} label="N, E, S and W round the edge" />
          <Field label="Ring" hint="A ring round the horizon. 0 leaves it out.">
            <NumberInput ariaLabel="Ring" value={s.ring} onChange={(ring) => ring >= 0 && s.patch({ ring })} min={0} {...fine} />
          </Field>
          <p className="m-0 text-[12px] leading-snug text-faint">
            Names go where there is room and keep clear of each other; lines and stars give way round them.
          </p>
        </PanelSection>

        <PanelSection id="star-map.text" title="4. Text">
          <Field label="Title">
            <TextInput ariaLabel="Title" value={s.title} onChange={(title) => s.patch({ title })} placeholder="No title" />
          </Field>
          <Toggle checked={s.placeLine} onChange={(placeLine) => s.patch({ placeLine })} label="The place" />
          <Toggle checked={s.dateLine} onChange={(dateLine) => s.patch({ dateLine })} label="The date and time" />
          <Field label="Text height">
            <NumberInput ariaLabel="Text height" value={s.textHeight} onChange={(textHeight) => textHeight > 0 && s.patch({ textHeight })} min={1} {...num} />
          </Field>
          {lettered && (
            <FontPicker
              fontId={s.fontId}
              fontLabel={s.fontLabel}
              onChange={(fontId, fontLabel) => s.patch({ fontId, fontLabel })}
              onProblem={(p) => setStatus(p ? { tone: 'bad', text: p } : null)}
            />
          )}
          {lettered && chosen.error && <Note tone="bad">{chosen.error}</Note>}
        </PanelSection>

        <PanelSection id="star-map.save" title="5. Engrave and save">
          <Field label="Engrave">
            <Segmented
              ariaLabel="Engrave"
              value={s.engrave}
              onChange={(engrave) => s.patch({ engrave })}
              options={[
                { value: 'stars', label: 'The stars', title: 'Stars, lines and names are engraved: light stars on dark material' },
                { value: 'sky', label: 'The sky', title: 'The sky round them is engraved and the stars are left bare: dark sky on light material' }
              ]}
            />
          </Field>
          <Field label="Cut out">
            <Segmented
              ariaLabel="Cut out"
              value={s.cut}
              onChange={(cut) => s.patch({ cut })}
              options={[
                { value: 'none', label: 'No' },
                { value: 'circle', label: 'Circle', title: 'A circle round the chart' },
                { value: 'rectangle', label: 'Rectangle', title: 'A rectangle with round corners round the chart and the text' }
              ]}
            />
          </Field>
          {s.cut !== 'none' && (
            <Field label="Margin">
              <NumberInput ariaLabel="Margin" value={s.cutMargin} onChange={(cutMargin) => cutMargin >= 0 && s.patch({ cutMargin })} min={0} {...num} />
            </Field>
          )}
          {built && 'error' in built && <Note tone="bad">{built.error}</Note>}
          {map && (
            <Stat
              label="Chart"
              value={`${u.num(map.page.width - 4, d)} × ${u.fmt(map.page.height - 4, d)}`}
              sub={`${map.stars.toLocaleString('en')} stars, ${map.constellations} constellations`}
            />
          )}
          {map?.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          {tooFine.length > 0 && (
            <Note tone="warn">
              {tooFine.join(' and ').replace(/^t/, 'T')} are finer than the thinnest line the machine draws ({u.fmt(minLine, 2)}, set in the tumbler tool). They may not show.
            </Note>
          )}
          {lettered && !font && !chosen.error && <Note>Waiting for the font: names and text are left out until it is ready.</Note>}
          <Button full variant="primary" disabled={!map} onClick={() => void save()}>
            <Download size={14} /> Save the star map…
          </Button>
          {status && (
            <p role="status" className={`m-0 text-[12px] ${status.tone === 'good' ? 'text-good' : 'text-bad'}`}>
              {status.text}
            </p>
          )}
          <p data-star-credit className="m-0 text-[11.5px] leading-snug text-faint">
            Stars from the HYG database by David Nash (CC BY-SA 4.0). Constellation lines by Marc van der Sluys (CC BY 4.0). Every saved file says so too.
          </p>
        </PanelSection>
      </ToolPanel>

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        <div className="flex min-h-11 shrink-0 items-center gap-3 border-b border-line px-2 py-1.5">
          <PanelToggle side="left" />
          <span className="text-muted">The star map</span>
          {map && about && (
            <span data-star-about className="truncate text-[12px] text-faint">
              {map.stars.toLocaleString('en')} stars over {about}
            </span>
          )}
        </div>
        <div className="min-h-0 flex-1">
          {map ? (
            <FlatPreview
              group={map.group}
              bounds={map.page}
              ariaLabel="The star map"
              caption={`${u.num(map.page.width - 4, d)} × ${u.fmt(map.page.height - 4, d)}`}
              legend={
                <>
                  <LegendItem color={ENGRAVE_COLOR}>engraved</LegendItem>
                  {s.cut !== 'none' && <LegendItem color={CUT_COLOR}>cut</LegendItem>}
                </>
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center px-8 text-center text-muted">
              {built && 'error' in built ? built.error : 'Enter a date, a time and a place to see the sky.'}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
