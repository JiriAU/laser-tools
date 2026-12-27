import { type PointerEvent, type ReactNode, type WheelEvent, useEffect, useMemo, useRef, useState } from 'react'
import { serializeGroupContent } from '../core/svg/serialize'
import { IDENTITY } from '../core/svg/transform'
import type { FlatGroup, Rect } from '../core/svg/types'

interface View {
  x: number
  y: number
  w: number
  h: number
}

const PAPER = '#f2f3f5'

/**
 * A flat drawing in millimetres on a sheet of "paper", for tools that generate
 * a file. Wheel zooms, drag pans, double-click fits. Lines are drawn at least
 * about a screen pixel wide, so hairlines stay visible at any zoom.
 */
export function FlatPreview(props: {
  group: FlatGroup
  /** the area of the file, in the drawing's millimetres */
  bounds: Rect
  /** a line above the drawing, such as its size */
  caption?: string
  ariaLabel: string
  /** shown in the bottom-right corner, such as what the colours mean */
  legend?: ReactNode
  /** replaces the line about zooming in the bottom-left corner */
  hint?: string
  /** the colour of the sheet the drawing lies on, where it is not the usual paper */
  paper?: string
  /**
   * Drawn over the drawing by the tool itself, such as handles to drag. `scale` is how many of the
   * drawing's millimetres one pixel of the screen takes, so that they can keep their size on the screen.
   */
  overlay?: (scale: number) => ReactNode
  /** a click on the drawing that was not a drag, at this place in the drawing's millimetres */
  onPick?: (p: { x: number; y: number }) => void
  /** asked where a drag starts: answer true to take the drag, and the view stays where it is. `scale` is as for `overlay`. */
  onGrab?: (p: { x: number; y: number; scale: number }) => boolean
  /** where a drag that was taken has got to */
  onDragTo?: (p: { x: number; y: number }) => void
  /** a drag that was taken has ended */
  onRelease?: () => void
}): ReactNode {
  const { group, bounds } = props
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<{ px: number; py: number; view: View; taken: boolean; moved: boolean } | null>(null)

  const fit = useMemo<View>(() => {
    const pad = Math.max(bounds.width, bounds.height) * 0.08
    const label = Math.max(bounds.width, bounds.height) / 40
    return { x: bounds.x - pad, y: bounds.y - pad - label * 1.8, w: bounds.width + 2 * pad, h: bounds.height + 2 * pad + label * 1.8 }
  }, [bounds.x, bounds.y, bounds.width, bounds.height])

  const [view, setView] = useState<View | null>(null)
  useEffect(() => {
    setView(null)
  }, [fit])
  /** the size of the view on the screen, for what is drawn over it at a size in pixels */
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const wantsSize = !!props.overlay
  useEffect(() => {
    const svg = svgRef.current
    if (!svg || !wantsSize) return
    const measure = (): void => {
      const rect = svg.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) setSize({ w: rect.width, h: rect.height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(svg)
    return () => observer.disconnect()
  }, [wantsSize])

  const current = view ?? fit
  const minStroke = current.w / 600
  const markup = useMemo(() => serializeGroupContent(group, IDENTITY, { minStroke, decimals: 3 }), [group, minStroke])
  const label = Math.max(bounds.width, bounds.height) / 40
  const margin = Math.max(bounds.width, bounds.height) * 0.03

  /** Mouse position in drawing millimetres. */
  const toDrawing = (clientX: number, clientY: number): { x: number; y: number; scale: number } => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return { x: 0, y: 0, scale: 1 }
    // the viewBox is fitted with "meet", so one scale applies to both axes
    const scale = Math.max(current.w / rect.width, current.h / rect.height)
    const offX = (rect.width * scale - current.w) / 2
    const offY = (rect.height * scale - current.h) / 2
    return { x: current.x - offX + (clientX - rect.left) * scale, y: current.y - offY + (clientY - rect.top) * scale, scale }
  }

  const onWheel = (e: WheelEvent): void => {
    const p = toDrawing(e.clientX, e.clientY)
    const factor = Math.exp(e.deltaY * 0.0015)
    const w = Math.min(fit.w * 4, Math.max(fit.w / 60, current.w * factor))
    const k = w / current.w
    setView({ x: p.x - (p.x - current.x) * k, y: p.y - (p.y - current.y) * k, w, h: current.h * k })
  }
  const onPointerDown = (e: PointerEvent<SVGSVGElement>): void => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = toDrawing(e.clientX, e.clientY)
    drag.current = { px: e.clientX, py: e.clientY, view: current, taken: props.onGrab?.({ x: p.x, y: p.y, scale: p.scale }) ?? false, moved: false }
  }
  const onPointerMove = (e: PointerEvent<SVGSVGElement>): void => {
    const d = drag.current
    if (!d) return
    // a hand is never quite still: a few pixels are still a click
    if (!d.moved && Math.hypot(e.clientX - d.px, e.clientY - d.py) < 4) return
    d.moved = true
    const p = toDrawing(e.clientX, e.clientY)
    if (d.taken) props.onDragTo?.({ x: p.x, y: p.y })
    else setView({ ...d.view, x: d.view.x - (e.clientX - d.px) * p.scale, y: d.view.y - (e.clientY - d.py) * p.scale })
  }
  const onPointerUp = (e: PointerEvent<SVGSVGElement>): void => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.taken) props.onRelease?.()
    if (!d.moved) {
      const p = toDrawing(e.clientX, e.clientY)
      props.onPick?.({ x: p.x, y: p.y })
    }
  }
  const onPointerCancel = (): void => {
    if (drag.current?.taken) props.onRelease?.()
    drag.current = null
  }

  return (
    <div className="relative h-full w-full">
      <svg
        ref={svgRef}
        role="img"
        aria-label={props.ariaLabel}
        className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
        viewBox={`${current.x} ${current.y} ${current.w} ${current.h}`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onDoubleClick={() => setView(null)}
      >
        {props.caption && (
          <text x={bounds.x - margin} y={bounds.y - margin - label * 0.7} fontSize={label} fill="#98a1ac">
            {props.caption}
          </text>
        )}
        <rect x={bounds.x - margin} y={bounds.y - margin} width={bounds.width + 2 * margin} height={bounds.height + 2 * margin} fill={props.paper ?? PAPER} />
        <g dangerouslySetInnerHTML={{ __html: markup }} />
        {props.overlay && size && props.overlay(Math.max(current.w / size.w, current.h / size.h))}
      </svg>
      <div className="pointer-events-none absolute right-3 bottom-2 left-3 flex items-center justify-between gap-4 text-[11px]">
        <div className="min-w-0 truncate text-faint">{props.hint ?? 'Scroll to zoom · drag to move · double-click to fit'}</div>
        {props.legend && <div className="flex shrink-0 items-center gap-3 text-muted">{props.legend}</div>}
      </div>
    </div>
  )
}

/** A colour swatch with its meaning, for a preview's legend. */
export function LegendItem(props: { color: string; children: ReactNode }): ReactNode {
  return (
    <span className="flex items-center gap-1.5">
      <span className="inline-block h-0.5 w-4" style={{ background: props.color }} />
      {props.children}
    </span>
  )
}
