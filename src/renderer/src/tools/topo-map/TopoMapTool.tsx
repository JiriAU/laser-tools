import { CloudDownload, Download } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useMaterials } from '../../app/materials'
import { PanelSection, PanelToggle, ToolPanel } from '../../app/Panels'
import { PlaceSearch } from '../../app/PlaceSearch'
import { useAppUnits } from '../../app/units'
import { keep, useBackground } from '../../background/client'
import type { TopoJob } from '../../background/jobs'
import { regionToCurves } from '../../core/shape/fitCurves'
import { type Region, regionArea } from '../../core/shape/region'
import { segmentText } from '../../core/sliceform/sliceform'
import { PLACES, describeLatLon } from '../../core/starmap/places'
import { CUT_COLOR, SCORE_COLOR, cutStyle, scoreStyle } from '../../core/svg/laser'
import { serializeSvg } from '../../core/svg/serialize'
import type { FlatGroup, FlatNode, PathStyle } from '../../core/svg/types'
import { TERRAIN_CREDIT, decodeTerrarium, planTiles, sampleGrid } from '../../core/topo/terrain'
import type { TopoFrame, TopoMap } from '../../core/topo/topo'
import { errorText, platform } from '../../platform'
import { Button, Field, Note, NumberInput, Readout, Segmented, Select, TextInput, Toggle } from '../../ui/controls'
import { FlatPreview, LegendItem } from '../../ui/FlatPreview'
import { Stack3D, type Stackable } from '../layered-art/Stack3D'
import { GRID, sampleData } from './data'
import { useTopo, useTopoData } from './store'

/** xTool Studio reads SVG user units as 96 per inch. */
const LASER_DPI = 96
const PAGE = 2
/** Points across the map that heights are read at. */

function mm(v: number): string {
  return String(+v.toFixed(2))
}

/** Green low down, through brown, to pale high up. */
function layerColor(k: number, n: number): string {
  const stops = [
    [96, 140, 80],
    [160, 150, 90],
    [150, 110, 70],
    [225, 220, 210]
  ]
  const t = n <= 1 ? 0 : (k / (n - 1)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(t))
  const f = t - i
  const c = stops[i].map((v, j) => Math.round(v + (stops[i + 1][j] - v) * f))
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`
}

const path = (region: Region, style: PathStyle): FlatNode => ({ type: 'path', subpaths: regionToCurves(region), style })

/** One layer's file: its guide and number scored, then its outline cut. */
function layerGroup(map: TopoMap, k: number, guides: boolean, numbers: boolean): FlatGroup {
  const layer = map.layers[k]
  const score: FlatNode[] = []
  if (guides && regionArea(layer.guide) > 0) score.push(path(layer.guide, scoreStyle()))
  if (numbers && layer.label) score.push({ type: 'path', subpaths: segmentText(String(k + 1), layer.label, 4), style: scoreStyle() })
  const children: FlatNode[] = []
  if (score.length) children.push({ type: 'group', id: 'score', label: 'Guide and number', children: score })
  children.push({ type: 'group', id: 'cut', label: 'Cut', children: [path(layer.cut, cutStyle())] })
  return { type: 'group', children }
}

async function tileHeights(bytes: Uint8Array): Promise<Float32Array> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d')
  if (!ctx || bitmap.width !== 256 || bitmap.height !== 256) throw new Error('An elevation tile could not be read.')
  ctx.drawImage(bitmap, 0, 0)
  return decodeTerrarium(ctx.getImageData(0, 0, 256, 256).data)
}

export function TopoMapTool(): ReactNode {
  const s = useTopo()
  const held = useTopoData()
  const u = useAppUnits()
  const materials = useMaterials((m) => m.materials)
  const loadMaterials = useMaterials((m) => m.load)
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  useEffect(() => {
    void loadMaterials()
  }, [loadMaterials])

  const material = materials.find((m) => m.id === s.materialId) ?? null
  const kerf = material ? (material.kerfX + material.kerfY) / 2 : s.kerf
  const thickness = material ? material.thickness : s.thickness
  const place = s.placeId === 'typed' ? null : PLACES.find((p) => p.id === s.placeId)
  const centre = place ? { lat: place.lat, lon: place.lon } : { lat: s.lat, lon: s.lon }
  const name = place ? place.name : s.placeName.trim() || describeLatLon(centre.lat, centre.lon)
  const height = s.frame === 'circle' ? s.width : s.height
  const down = (s.across * height) / s.width
  const key = `${centre.lat.toFixed(5)} ${centre.lon.toFixed(5)} ${Math.round(s.across)} ${Math.round(down)}`
  const data = held.data
  const stale = data !== null && data.key !== key && data.key !== 'sample'

  const job = useMemo((): TopoJob | null => {
    if (!data) return null
    return {
      grid: keep(data.grid),
      options: {
        layers: s.layers,
        frame: s.frame,
        width: s.width,
        height: s.frame === 'circle' ? s.width : (s.width * data.grid.down) / data.grid.across,
        thickness,
        smooth: s.smooth,
        smallest: s.smallest,
        lowest: s.ownHeights ? s.lowest : null,
        highest: s.ownHeights ? s.highest : null,
        kerf
      }
    }
  }, [data, s.layers, s.frame, s.width, thickness, s.smooth, s.smallest, s.ownHeights, s.lowest, s.highest, kerf])
  const worked = useBackground('topo', job)
  const map = job ? worked.value : null
  const error = job ? worked.error : null

  const flat = useMemo((): FlatGroup | null => {
    if (!map) return null
    const children: FlatNode[] = map.layers.map((l, k) => path(l.region, { fill: layerColor(k, map.layers.length), stroke: CUT_COLOR, strokeWidth: 0.6, fillRule: 'nonzero', opacity: 1, extra: {} }))
    return { type: 'group', children }
  }, [map])
  const stack = useMemo((): Stackable | null => (map ? { sheet: map.bounds, layers: map.layers.map((l, k) => ({ region: l.region, color: layerColor(k, map.layers.length) })), spacer: null, spacersBetween: 0 } : null), [map])

  const fetchHeights = async (): Promise<void> => {
    setMessage(null)
    try {
      const plan = planTiles(centre, s.across, down)
      const tiles = new Map<string, Float32Array>()
      let n = 0
      for (const t of plan.tiles) {
        setBusy(`Fetching heights ${++n} of ${plan.tiles.length}…`)
        tiles.set(`${t.x}/${t.y}`, await tileHeights(await platform.fetchMap({ kind: 'elevation', z: plan.z, x: t.x, y: t.y })))
      }
      const ny = Math.max(3, Math.round((GRID * down) / s.across))
      held.set({ grid: sampleGrid(centre, s.across, down, GRID, ny, plan, tiles), key, from: `round ${name}` })
      setMessage({ tone: 'good', text: `Heights fetched from ${plan.tiles.length} ${plan.tiles.length === 1 ? 'tile' : 'tiles'}.` })
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    } finally {
      setBusy(null)
    }
  }

  const save = async (): Promise<void> => {
    if (!map) return
    setMessage(null)
    const b = map.bounds
    const n = map.layers.length
    const two = (v: number): string => String(v).padStart(2, '0')
    const files = map.layers.map((l, k) => ({
      name: `topo layer ${two(k + 1)} of ${two(n)}.svg`,
      data: serializeSvg(layerGroup(map, k, s.guides, s.numbers), {
        widthMm: b.width + 2 * PAGE,
        heightMm: b.height + 2 * PAGE,
        toCanvas: [1, 0, 0, 1, PAGE - b.x, PAGE - b.y],
        dpi: LASER_DPI,
        title: `Topographic map of ${name}, layer ${k + 1} of ${n}`,
        comment:
          `Layer ${k + 1} of ${n}: the land from ${Math.round(l.level)} m up, ${mm(thickness)} mm sheets, ${Math.round(map.interval)} m a layer, ` +
          `1:${Math.round(map.scale * 1000)} across, heights ${mm(map.exaggeration)} times. ${TERRAIN_CREDIT}.`
      })
    }))
    try {
      const folder = await platform.chooseFolder('Choose a folder for the layers')
      if (!folder) return
      for (const f of files) await platform.writeToFolder(folder.id, f.name, f.data)
      setMessage({ tone: 'good', text: `Saved ${files.length} files in ${folder.name}` })
    } catch (e) {
      setMessage({ tone: 'bad', text: errorText(e) })
    }
  }

  const num = { factor: u.factor, unit: u.unit, decimals: u.decimals, step: u.step }
  const fine = { factor: u.factor, unit: u.unit, decimals: u.unit === 'in' ? 4 : 2, step: u.unit === 'in' ? 0.002 : 0.05 }
  const dd = u.unit === 'in' ? 2 : 1
  const placeOptions = [{ value: 'typed', label: 'Latitude and longitude' }, ...PLACES.map((p) => ({ value: p.id, label: `${p.name}, ${p.country}` }))]

  return (
    <div className="flex h-full min-h-0">
      <ToolPanel side="left" label="Topographic map">
        <PanelSection id="topo-map.place" title="1. The place">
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
              <Field label="Name" hint="For the titles of the files.">
                <TextInput ariaLabel="Place name" value={s.placeName} onChange={(placeName) => s.patch({ placeName })} placeholder={describeLatLon(centre.lat, centre.lon)} />
              </Field>
              <Field label="Latitude" hint="Of the map's middle. North is positive.">
                <NumberInput ariaLabel="Latitude" value={s.lat} onChange={(lat) => Math.abs(lat) <= 85 && s.patch({ lat })} min={-85} max={85} step={0.01} decimals={4} unit="°" />
              </Field>
              <Field label="Longitude" hint="East is positive.">
                <NumberInput ariaLabel="Longitude" value={s.lon} onChange={(lon) => Math.abs(lon) <= 180 && s.patch({ lon })} min={-180} max={180} step={0.01} decimals={4} unit="°" />
              </Field>
            </>
          )}
          <Field label="Across" hint="How much land the map shows, left to right.">
            <NumberInput ariaLabel="Across" value={s.across / 1000} onChange={(v) => s.patch({ across: v * 1000 })} min={0.5} max={500} step={0.5} decimals={1} unit="km" />
          </Field>
          <Button full variant="primary" disabled={busy !== null} onClick={() => void fetchHeights()}>
            <CloudDownload size={14} /> {busy ?? 'Fetch the heights'}
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            Heights come from Terrain Tiles on AWS (open data, from SRTM and national surveys) over the internet, and are kept on this computer.{' '}
            <button type="button" data-sample className="text-accent underline" onClick={() => held.set(sampleData())}>
              Try sample hills
            </button>
            .
          </p>
          {data && <p className="m-0 text-[12px] text-muted">Heights {data.from}.</p>}
          {stale && <Note tone="warn">The place or the area has changed since the heights were fetched: fetch them again.</Note>}
        </PanelSection>

        <PanelSection id="topo-map.frame" title="2. Size">
          <Segmented
            ariaLabel="Frame"
            value={s.frame}
            onChange={(frame: TopoFrame) => s.patch({ frame })}
            options={[
              { value: 'rectangle', label: 'Rectangle' },
              { value: 'circle', label: 'Circle' }
            ]}
          />
          <Field label="Width">
            <NumberInput ariaLabel="Map width" value={s.width} onChange={(width) => s.patch({ width })} min={40} max={1000} {...num} />
          </Field>
          {s.frame === 'rectangle' && (
            <Field label="Height">
              <NumberInput ariaLabel="Map height" value={s.height} onChange={(h) => s.patch({ height: h })} min={40} max={1000} {...num} />
            </Field>
          )}
        </PanelSection>

        <PanelSection id="topo-map.layers" title="3. Layers">
          <Field label="Layers" hint="Sheets in the stack, the base under them all included.">
            <NumberInput ariaLabel="Layers" value={s.layers} onChange={(v) => s.patch({ layers: Math.round(v) })} min={2} max={40} step={1} decimals={0} />
          </Field>
          <Toggle checked={s.ownHeights} onChange={(ownHeights) => s.patch({ ownHeights })} label="Stack between heights of my own" />
          {s.ownHeights && (
            <>
              <Field label="Lowest" hint="The base stands for this height.">
                <NumberInput ariaLabel="Lowest height" value={s.lowest} onChange={(lowest) => s.patch({ lowest })} min={-500} max={9000} step={10} decimals={0} unit="m" />
              </Field>
              <Field label="Highest">
                <NumberInput ariaLabel="Highest height" value={s.highest} onChange={(highest) => s.patch({ highest })} min={-500} max={9000} step={10} decimals={0} unit="m" />
              </Field>
            </>
          )}
          <Field label="Smoothing" hint="Calms small bumps, so the outlines cut cleanly.">
            <NumberInput ariaLabel="Smoothing" value={s.smooth} onChange={(v) => s.patch({ smooth: Math.round(v) })} min={0} max={6} step={1} decimals={0} />
          </Field>
          <Field label="Smallest piece" hint="Islands and lakes smaller than this are left out.">
            <NumberInput ariaLabel="Smallest piece" value={s.smallest} onChange={(smallest) => s.patch({ smallest })} min={0} max={500} step={1} decimals={0} unit="mm²" />
          </Field>
          <Toggle checked={s.guides} onChange={(guides) => s.patch({ guides })} label="The next layer's outline scored on each" />
          <Toggle checked={s.numbers} onChange={(numbers) => s.patch({ numbers })} label="Layer numbers, hidden under the next layer" />
        </PanelSection>

        <PanelSection id="topo-map.material" title="4. Material">
          <Field label="Material" hint="A measured material brings its thickness and kerf.">
            <Select
              ariaLabel="Material"
              width={150}
              value={material ? material.id : ''}
              onChange={(materialId) => s.patch({ materialId })}
              options={[{ value: '', label: 'Typed in' }, ...materials.map((m) => ({ value: m.id, label: `${m.name}, ${mm(m.thickness)} mm` }))]}
            />
          </Field>
          {!material && (
            <>
              <Field label="Thickness">
                <NumberInput ariaLabel="Thickness" value={s.thickness} onChange={(t) => s.patch({ thickness: t })} min={0.5} max={20} {...fine} />
              </Field>
              <Field label="Kerf">
                <NumberInput ariaLabel="Kerf" value={s.kerf} onChange={(v) => s.patch({ kerf: v })} min={0} max={2} {...fine} />
              </Field>
            </>
          )}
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
          {worked.busy && <span className="text-[12px] text-faint">Drawing the layers…</span>}
          <div className="ml-auto">
            <PanelToggle side="right" />
          </div>
        </div>
        <div className="min-h-0 flex-1">
          {map && flat && s.view === 'flat' && (
            <FlatPreview
              group={flat}
              bounds={map.bounds}
              ariaLabel="The layers from above"
              caption={`${u.num(map.bounds.width, dd)} × ${u.fmt(map.bounds.height, dd)}`}
              legend={
                <>
                  <LegendItem color={CUT_COLOR}>cut</LegendItem>
                  <LegendItem color={SCORE_COLOR}>guides, in the files</LegendItem>
                </>
              }
            />
          )}
          {map && stack && s.view === '3d' && <Stack3D made={stack} thickness={thickness} />}
          {!data && <div className="flex h-full items-center justify-center px-8 text-center text-muted">Choose a place and fetch its heights.</div>}
          {error && !map && <div className="flex h-full items-center justify-center px-8 text-center text-muted">{error}</div>}
        </div>
      </main>

      <ToolPanel side="right" label="Check and save">
        <PanelSection id="topo-map.save" title="5. Check and save" problem={!!error}>
          {error && <Note tone="bad">{error}</Note>}
          {map && (
            <div data-topo={map.layers.length} className="flex flex-col gap-1">
              <Readout label="Heights" value={`${Math.round(map.low)} to ${Math.round(map.high)} m`} />
              <Readout label="Each layer" value={`${Math.round(map.interval)} m`} />
              <Readout label="Scale" value={`1:${Math.round(map.scale * 1000).toLocaleString('en')}`} />
              <Readout label="Heights shown" value={`${map.exaggeration.toFixed(1)} times`} title="How much steeper the stack is than the land at the map's scale" />
              <Readout label="Stack" value={u.fmt(map.layers.length * thickness, dd)} />
            </div>
          )}
          {map?.warnings.map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}
          <Button full variant="primary" disabled={!map} onClick={() => void save()}>
            <Download size={14} /> {map ? `Save ${map.layers.length} files…` : 'Save the layers'}
          </Button>
          <p className="m-0 text-[12px] leading-snug text-faint">
            One file a layer, numbered from the base up. Glue each layer on the outline scored on the one under it. Heights: Terrain Tiles on AWS, from SRTM (U.S. Geological Survey) and national surveys;
            the credit is in every file.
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
