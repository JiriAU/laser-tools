/** A map of the ground round a spot, to put the spot exactly where it should be. */

import { Minus, Plus } from 'lucide-react'
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useReducer, useRef, useState } from 'react'
import { TILE_MOST_ZOOM } from '../../../shared/map'
import { type GroundPoint, LEAST_ZOOM, type LatLon, TILE_SIZE, groundSpan, groundToView, movedBy, tilesIn, zoomToFit } from '../core/places/tiles'
import { OSM_CREDIT } from '../core/streetmap/osm'
import { errorText } from '../platform'
import { fetchTile, tileInHand } from './mapTiles'
import { usePlaceMap } from './placeMapStore'

/** The zoom with nothing to fit into the view: a town and what lies round it. */
const TOWN_ZOOM = 12
/** How much of the view's shorter side what the tool will draw fills when it is shown whole. */
const FILL = 0.9
/** Pixels an arrow key moves the map. */
const KEY_STEP = 48
/** How far a pointer may wander and still count as a click. */
const CLICK_SLACK = 3
/** How far up the zooms a blurred picture is looked for while the sharp one is on its way. */
const MOST_BLUR = 5

/** A place as the tools keep it: to about a metre. */
function settled(at: LatLon): LatLon {
  return { lat: Math.round(at.lat * 1e5) / 1e5, lon: Math.round(at.lon * 1e5) / 1e5 }
}

/**
 * The map is dragged under a mark that stays in the middle: where the mark is when the map is
 * let go is the new spot. The wheel, the two buttons and the plus and minus keys zoom round the
 * mark, so zooming never moves the spot. A double click puts the spot where the click was.
 *
 * `area` is what the tool will draw, as closed outlines on the ground in metres east and north
 * of the spot. It is drawn round the mark, and the map starts at the zoom that shows all of it.
 */
export function PlaceMap(props: {
  at: LatLon
  onMove: (at: LatLon) => void
  area?: GroundPoint[][]
  /** in pixels; the map is as wide as there is room */
  height: number
  /** in a window of its own: it takes the focus there, and the wheel zooms without a click first */
  large?: boolean
}): ReactNode {
  const { height } = props
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [view, setView] = useState<LatLon>(props.at)
  const [problem, setProblem] = useState<string | null>(null)
  const [, arrived] = useReducer((n: number) => n + 1, 0)
  const drag = useRef<{ x: number; y: number; from: LatLon; moved: boolean } | null>(null)
  const chosen = usePlaceMap((s) => s.zoom)

  // the spot was set somewhere else: by a search, the number fields, undo
  useEffect(() => setView({ lat: props.at.lat, lon: props.at.lon }), [props.at.lat, props.at.lon])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = (): void => setWidth(Math.round(el.clientWidth))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const span = props.area ? groundSpan(props.area) : 0
  // from the spot as the tool has it, not as it is dragged: the zoom must not change under the pointer
  const whole = span > 0 && width > 0 ? zoomToFit(props.at.lat, span / FILL, Math.min(width, height), TILE_MOST_ZOOM) : TOWN_ZOOM
  const zoom = chosen ?? whole

  // What the tool will draw has changed size: show all of it again.
  const lastSpan = useRef(span)
  useEffect(() => {
    if (lastSpan.current !== span) usePlaceMap.setState({ zoom: null })
    lastSpan.current = span
  }, [span])

  const tiles = width > 0 ? tilesIn(view, zoom, width, height) : []
  const names = tiles.map((t) => `${t.z}/${t.x}/${t.y}`)
  const onScreen = useRef(new Set<string>())
  onScreen.current = new Set(names)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const wantedTiles = names.join(' ')
  useEffect(() => {
    for (const t of tiles) {
      if (tileInHand(t.z, t.x, t.y) !== undefined) continue
      const name = `${t.z}/${t.x}/${t.y}`
      fetchTile(t.z, t.x, t.y, () => onScreen.current.has(name)).then(
        (url) => {
          if (!mounted.current || url === null) return
          setProblem(null)
          arrived()
        },
        (e) => {
          if (mounted.current) setProblem(errorText(e))
        }
      )
    }
    // the tiles are named by `wantedTiles`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedTiles])

  const move = (to: LatLon): void => {
    const at = settled(to)
    setView(at)
    if (at.lat !== props.at.lat || at.lon !== props.at.lon) props.onMove(at)
  }

  const zoomBy = (steps: number): void => {
    const next = Math.max(LEAST_ZOOM, Math.min(TILE_MOST_ZOOM, zoom + steps))
    if (next !== zoom || chosen === null) usePlaceMap.setState({ zoom: next })
  }

  // In a panel the wheel zooms only once the map has the focus, so that scrolling the panel is not caught by the map.
  const zoomRef = useRef(zoomBy)
  zoomRef.current = zoomBy
  const always = props.large === true
  useEffect(() => {
    const el = box.current
    if (!el) return
    let turned = 0
    let last = 0
    const onWheel = (e: WheelEvent): void => {
      if (!always && document.activeElement !== el) return
      e.preventDefault()
      turned += e.deltaY
      const now = performance.now()
      if (Math.abs(turned) < 40 || now - last < 120) return
      zoomRef.current(turned < 0 ? 1 : -1)
      turned = 0
      last = now
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [always])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // a pointer that cannot be held: the drag still works while it stays over the map
    }
    drag.current = { x: e.clientX, y: e.clientY, from: view, moved: false }
    // from here on the zoom is the user's: it does not change when the spot moves
    if (chosen === null) usePlaceMap.setState({ zoom })
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>): void => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < CLICK_SLACK) return
    d.moved = true
    setView(movedBy(d.from, -dx, -dy, zoom))
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>): void => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    if (d.moved) move(movedBy(d.from, d.x - e.clientX, d.y - e.clientY, zoom))
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return
    const step = e.shiftKey ? KEY_STEP * 4 : KEY_STEP
    const by: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (by[e.key]) {
      e.preventDefault()
      if (chosen === null) usePlaceMap.setState({ zoom })
      move(movedBy(view, by[e.key][0], by[e.key][1], zoom))
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault()
      zoomBy(1)
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault()
      zoomBy(-1)
    }
  }

  const outline = (props.area ?? [])
    .filter((ring) => ring.length > 1)
    .map(
      (ring) =>
        `${ring
          .map((p, i) => {
            const at = groundToView(view, zoom, p)
            return `${i === 0 ? 'M' : 'L'}${at.x.toFixed(1)} ${at.y.toFixed(1)}`
          })
          .join('')}Z`
    )
    .join('')

  return (
    <div
      ref={box}
      tabIndex={0}
      role="application"
      aria-label="Map of the place. Drag it, or press the arrow keys, to move the spot. Plus and minus zoom."
      data-place-map
      data-autofocus={props.large ? '' : undefined}
      data-zoom={zoom}
      data-lat={view.lat.toFixed(5)}
      data-lon={view.lon.toFixed(5)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return
        const r = e.currentTarget.getBoundingClientRect()
        if (chosen === null) usePlaceMap.setState({ zoom })
        move(movedBy(view, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, zoom))
      }}
      onKeyDown={onKeyDown}
      style={{ height, touchAction: 'none' }}
      className="relative w-full cursor-grab overflow-hidden rounded-md border border-line bg-field select-none active:cursor-grabbing"
    >
      {tiles.map((t) => {
        const name = `${t.z}/${t.x}/${t.y}`
        const url = tileInHand(t.z, t.x, t.y)
        if (url !== undefined) {
          return <img key={name} data-tile={name} src={url} alt="" draggable={false} width={TILE_SIZE} height={TILE_SIZE} style={{ left: t.left, top: t.top }} className="pointer-events-none absolute max-w-none" />
        }
        // until it is here: the same ground from a wider zoom, enlarged
        for (let up = 1; up <= MOST_BLUR && t.z - up >= 0; up++) {
          const wide = tileInHand(t.z - up, t.x >> up, t.y >> up)
          if (wide === undefined) continue
          const times = 2 ** up
          return (
            <div key={name} style={{ left: t.left, top: t.top, width: TILE_SIZE, height: TILE_SIZE }} className="pointer-events-none absolute overflow-hidden">
              <img
                src={wide}
                alt=""
                draggable={false}
                width={TILE_SIZE * times}
                height={TILE_SIZE * times}
                style={{ left: -(t.x % times) * TILE_SIZE, top: -(t.y % times) * TILE_SIZE }}
                className="absolute max-w-none"
              />
            </div>
          )
        }
        return null
      })}
      {width > 0 && (
        <svg width={width} height={height} viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`} className="pointer-events-none absolute top-0 left-0" aria-hidden>
          {outline && (
            <>
              <path d={outline} fill="rgba(255, 138, 61, 0.14)" fillRule="evenodd" stroke="rgba(15, 17, 20, 0.7)" strokeWidth={4.5} strokeLinejoin="round" />
              <path data-place-area d={outline} fill="none" stroke="#ff8a3d" strokeWidth={2} strokeLinejoin="round" />
            </>
          )}
          <g data-place-mark>
            <path d="M-13 0H-4M4 0H13M0 -13V-4M0 4V13" stroke="rgba(15, 17, 20, 0.75)" strokeWidth={4.5} strokeLinecap="round" />
            <path d="M-13 0H-4M4 0H13M0 -13V-4M0 4V13" stroke="#ffffff" strokeWidth={2} strokeLinecap="round" />
            <circle r={1.6} fill="#ffffff" stroke="rgba(15, 17, 20, 0.75)" strokeWidth={1} />
          </g>
        </svg>
      )}
      <div className="absolute top-1.5 right-1.5 flex flex-col overflow-hidden rounded-md border border-line-strong bg-panel/90">
        <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom >= TILE_MOST_ZOOM} onClick={() => zoomBy(1)} className="flex h-6 w-6 items-center justify-center text-text hover:bg-raised disabled:opacity-40">
          <Plus size={14} />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          disabled={zoom <= LEAST_ZOOM}
          onClick={() => zoomBy(-1)}
          className="flex h-6 w-6 items-center justify-center border-t border-line-strong text-text hover:bg-raised disabled:opacity-40"
        >
          <Minus size={14} />
        </button>
      </div>
      {problem && (
        <p data-place-map-problem className="absolute top-1.5 right-10 left-1.5 m-0 rounded bg-panel/90 px-1.5 py-1 text-[12px] leading-snug text-bad">
          {problem}
        </p>
      )}
      <span data-map-credit className="absolute right-0 bottom-0 rounded-tl bg-white/80 px-1 text-[10.5px] leading-4 text-black">
        {OSM_CREDIT}
      </span>
    </div>
  )
}
