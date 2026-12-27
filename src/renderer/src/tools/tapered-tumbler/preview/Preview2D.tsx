import { type PointerEvent, type ReactNode, type WheelEvent, useEffect, useMemo, useRef, useState } from 'react'
import { warpSubpath } from '../../../core/bezier/warpFit'
import { type Pt, mapSubpath } from '../../../core/bezier/cubic'
import { toPathData } from '../../../core/svg/pathData'
import { copyOutlines } from '../../../core/svg/patternWarp'
import { serializeGroupContent } from '../../../core/svg/serialize'
import { rectPath } from '../../../core/svg/shapes'
import { IDENTITY, type Matrix, applyMatrix, translate } from '../../../core/svg/transform'
import { usePipeline } from '../pipeline'
import { useSettings } from '../store'
import { useUnits } from '../units'
import { CHECK_COLORS } from '../preflightText'
import { usePreflightView } from '../preflightView'
import { ZONE_COLOR } from './tumblerGeometry'

interface View {
  x: number
  y: number
  w: number
  h: number
}

const PAPER = '#f2f3f5'

/**
 * Hairline width for the current zoom, in steps of a quarter. The drawing is
 * rebuilt when it changes, which should not happen on every tick of the wheel.
 */
function hairline(viewWidth: number): number {
  const exact = viewWidth / 600
  return Math.pow(1.25, Math.round(Math.log(exact) / Math.log(1.25)))
}

/**
 * Flat view: the artwork as designed on the left, the laser output on the
 * right, both at the same scale. For a pattern the left side shows its shapes.
 * Wheel zooms, drag pans, double-click resets.
 */
export function Preview2D(): ReactNode {
  const { layout, placed, placedSize, warped, rasterBusy, error, zoneHits, check, checking } = usePipeline()
  const showFrame = useSettings((s) => s.view.showFrame)
  const showChecks = useSettings((s) => s.view.showChecks)
  const focus = usePreflightView((s) => s.focus)
  const u = useUnits()
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<{ px: number; py: number; view: View } | null>(null)

  const scene = useMemo(() => {
    if (!layout || !placedSize) return null
    const W = placedSize.width
    const H = placedSize.height
    const b = layout.bounds
    const outW = b.uMax - b.uMin
    const outH = b.vMax - b.vMin
    const gap = Math.max(W, outW) * 0.14
    const toRight: Matrix = translate(W + gap - b.uMin, -b.vMin)
    const totalW = W + gap + outW
    const totalH = Math.max(H, outH)
    const label = totalW / 52
    const pad = totalW * 0.04
    // the extra width on the right is for the rim and base labels
    const fit: View = { x: -pad, y: -pad - label * 1.8, w: totalW + 2 * pad + label * 2, h: totalH + 2 * pad + label * 3.6 }
    // outline of the artwork rectangle after warping; for a pattern, of every copy's rectangle
    const outlines = layout.pattern ? copyOutlines(layout) : [warpSubpath(layout.map, rectPath(0, 0, W, H)[0])]
    const outlineD = toPathData(
      outlines.map((sp) => mapSubpath(sp, (p) => applyMatrix(toRight, p))),
      3
    )
    const seam = layout.clip
      ? {
          x: layout.clip.uMin + toRight[4],
          y: layout.clip.vMin + toRight[5],
          w: layout.clip.uMax - layout.clip.uMin,
          h: layout.clip.vMax - layout.clip.vMin
        }
      : null
    return { W, H, outW, outH, gap, toRight, fit, label, outlineD, seam, rightX: W + gap }
  }, [layout, placedSize])

  const [view, setView] = useState<View | null>(null)
  const fitKey = scene ? `${scene.fit.x.toFixed(2)}|${scene.fit.y.toFixed(2)}|${scene.fit.w.toFixed(2)}|${scene.fit.h.toFixed(2)}` : ''
  useEffect(() => {
    setView(null)
  }, [fitKey])

  const current = view ?? scene?.fit ?? { x: 0, y: 0, w: 100, h: 100 }
  // hairlines are drawn a little over one screen pixel wide so they stay visible at any zoom
  const minStroke = hairline(current.w)

  const designMarkup = useMemo(
    () => (placed ? serializeGroupContent(placed, IDENTITY, { minStroke, decimals: 3 }) : ''),
    [placed, minStroke]
  )
  const outputMarkup = useMemo(
    () => (warped && scene ? serializeGroupContent(warped, scene.toRight, { minStroke, decimals: 3 }) : ''),
    [warped, scene, minStroke]
  )

  // the keep-out zones, as far as they lie in the laser file
  const zones = useMemo(() => {
    if (!layout || !scene) return []
    const top = layout.bounds.vMin
    const bottom = layout.bounds.vMax
    return layout.zones.flatMap((z, i) => {
      const rings = z.rings
        .filter((ring) => Math.max(...ring.map((p) => p.y)) > top && Math.min(...ring.map((p) => p.y)) < bottom)
        // a zone may start above the file or end below it
        .map((ring) => ring.map((p) => applyMatrix(scene.toRight, { x: p.x, y: Math.min(bottom, Math.max(top, p.y)) })))
      if (rings.length === 0) return []
      const d = rings.map((ring) => `${ring.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join('')}Z`).join('')
      // the name stands at the top of each piece
      const labels = rings.map((ring) => ({
        x: (Math.min(...ring.map((p) => p.x)) + Math.max(...ring.map((p) => p.x))) / 2,
        y: Math.min(...ring.map((p) => p.y))
      }))
      return [{ name: z.name, hit: zoneHits[i] === true, d, labels }]
    })
  }, [layout, scene, zoneHits])

  // What the artwork check found: on the artwork, and for a single design where that lands in the laser file.
  // (While the check is worked out again its places are those of the artwork before the change, so none are drawn.)
  const checkMarks = useMemo(() => {
    if (!check || checking || !layout || !scene) return []
    const map = layout.map
    const toFile = (ring: Pt[]): Pt[] => {
      const out: Pt[] = []
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]
        // a straight edge bends in the warp, so it is walked in short steps
        const steps = Math.min(24, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2)))
        for (let k = 0; k < steps; k++) {
          const t = k / steps
          const o = map.eval(Math.min(map.width, Math.max(0, a.x + (b.x - a.x) * t)), Math.min(map.height, Math.max(0, a.y + (b.y - a.y) * t)))
          out.push(applyMatrix(scene.toRight, { x: o.u, y: o.v }))
        }
      })
      return out
    }
    return check.findings
      .filter((f) => (focus ? f.kind === focus : showChecks && f.level === 'warn'))
      .map((f) => ({
        kind: f.kind,
        color: CHECK_COLORS[f.level],
        // the place itself is filled in; a box around a shape is only tinted, and the box around everything not at all
        tint: f.kind === 'overlap' || f.kind === 'thin' ? 0.45 : f.kind === 'background' ? 0 : 0.12,
        rings: layout.pattern ? f.marks : [...f.marks, ...f.marks.map(toFile)]
      }))
  }, [check, checking, layout, scene, focus, showChecks])

  if (!layout || !scene) {
    return (
      <div className="flex h-full items-center justify-center px-8 text-center text-muted">
        {error ?? 'Enter the tumbler dimensions to see a preview.'}
      </div>
    )
  }

  /** Mouse position in drawing millimetres. */
  const toDrawing = (clientX: number, clientY: number): { x: number; y: number; scale: number } => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return { x: 0, y: 0, scale: 1 }
    // the viewBox is fitted with "meet", so one scale applies to both axes
    const scale = Math.max(current.w / rect.width, current.h / rect.height)
    const offX = (rect.width * scale - current.w) / 2
    const offY = (rect.height * scale - current.h) / 2
    return {
      x: current.x - offX + (clientX - rect.left) * scale,
      y: current.y - offY + (clientY - rect.top) * scale,
      scale
    }
  }

  const onWheel = (e: WheelEvent): void => {
    const p = toDrawing(e.clientX, e.clientY)
    const factor = Math.exp(e.deltaY * 0.0015)
    const w = Math.min(scene.fit.w * 4, Math.max(scene.fit.w / 60, current.w * factor))
    const k = w / current.w
    setView({ x: p.x - (p.x - current.x) * k, y: p.y - (p.y - current.y) * k, w, h: current.h * k })
  }

  const onPointerDown = (e: PointerEvent<SVGSVGElement>): void => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { px: e.clientX, py: e.clientY, view: current }
  }
  const onPointerMove = (e: PointerEvent<SVGSVGElement>): void => {
    const d = drag.current
    if (!d) return
    const scale = toDrawing(e.clientX, e.clientY).scale
    setView({ ...d.view, x: d.view.x - (e.clientX - d.px) * scale, y: d.view.y - (e.clientY - d.py) * scale })
  }
  const onPointerUp = (): void => {
    drag.current = null
  }

  const { W, H, label } = scene
  const guide = { stroke: '#ff8a3d', strokeWidth: minStroke * 1.4, fill: 'none' }
  const dash = `${minStroke * 6} ${minStroke * 5}`
  const dec = u.unit === 'in' ? 3 : 1

  return (
    <div className="relative h-full w-full">
      <svg
        ref={svgRef}
        role="img"
        aria-label="Artwork as designed and the distorted laser output"
        className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
        viewBox={`${current.x} ${current.y} ${current.w} ${current.h}`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => setView(null)}
      >
        {/* left: artwork as designed */}
        <text x={0} y={-label * 0.7} fontSize={label} fill="#98a1ac">
          {layout.pattern ? 'Shapes' : `Artwork · ${u.num(W, dec)} × ${u.fmt(H, dec)}`}
        </text>
        <rect x={0} y={0} width={W} height={H} fill={PAPER} />
        <g dangerouslySetInnerHTML={{ __html: designMarkup }} />
        <rect x={0} y={0} width={W} height={H} {...guide} strokeDasharray={dash} />
        {!layout.pattern && <line x1={W / 2} y1={0} x2={W / 2} y2={H} {...guide} strokeDasharray={dash} opacity={0.6} />}

        {/* right: laser output */}
        <text x={scene.rightX} y={-label * 0.7} fontSize={label} fill="#98a1ac">
          Laser output · {u.num(scene.outW, dec)} × {u.fmt(scene.outH, dec)}
        </text>
        {scene.seam ? (
          <rect x={scene.seam.x} y={scene.seam.y} width={scene.seam.w} height={scene.seam.h} fill={PAPER} />
        ) : (
          <path d={scene.outlineD} fill={PAPER} />
        )}
        <g dangerouslySetInnerHTML={{ __html: outputMarkup }} />
        {zones.map((z, i) => (
          <g key={i} data-zone={z.name} data-hit={z.hit}>
            <path d={z.d} fill={ZONE_COLOR} fillOpacity={z.hit ? 0.55 : 0.28} stroke={ZONE_COLOR} strokeWidth={minStroke * 1.4} />
            {z.labels.map((p, k) => (
              <text key={k} x={p.x} y={p.y + label * 0.85} fontSize={label * 0.7} fill={ZONE_COLOR} textAnchor="middle" fontWeight={600}>
                {z.name}
              </text>
            ))}
          </g>
        ))}
        {showFrame && <path d={scene.outlineD} {...guide} strokeDasharray={dash} />}
        {scene.seam && (
          <rect x={scene.seam.x} y={scene.seam.y} width={scene.seam.w} height={scene.seam.h} {...guide} opacity={0.8} />
        )}

        {checkMarks.map((found) => (
          <g key={found.kind} data-check-marks={found.kind} data-count={found.rings.length} pointerEvents="none">
            {found.rings.map((ring, i) => {
              const xs = ring.map((p) => p.x)
              const ys = ring.map((p) => p.y)
              const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
              const d = `${ring.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join('')}Z`
              // a place too small to see at this zoom gets a ring around it
              const lost = size < current.w * 0.012
              return (
                <g key={i}>
                  <path d={d} fill={found.color} fillOpacity={found.tint} stroke={found.color} strokeWidth={minStroke * 1.6} strokeLinejoin="round" />
                  {lost && (
                    <circle
                      cx={(Math.min(...xs) + Math.max(...xs)) / 2}
                      cy={(Math.min(...ys) + Math.max(...ys)) / 2}
                      r={current.w * 0.011}
                      fill="none"
                      stroke={found.color}
                      strokeWidth={minStroke * 1.6}
                    />
                  )}
                </g>
              )
            })}
          </g>
        ))}

        {/* rim / base markers */}
        <text x={scene.rightX + scene.outW + label * 0.5} y={label} fontSize={label * 0.8} fill="#6b7480">
          rim
        </text>
        <text x={scene.rightX + scene.outW + label * 0.5} y={scene.outH} fontSize={label * 0.8} fill="#6b7480">
          base
        </text>
      </svg>
      <div className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-faint">
        Scroll to zoom · drag to move · double-click to fit{rasterBusy ? ' · warping image…' : ''}
      </div>
    </div>
  )
}
