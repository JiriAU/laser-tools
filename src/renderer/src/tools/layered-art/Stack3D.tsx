import { type ReactNode, useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Layered } from '../../core/layered/layered'
import { type Region, piecesOf } from '../../core/shape/region'

/** The camera's angle of view from top to bottom, in degrees. */
const FOV = 32
/** Where the stack is first seen from: a little to the right and above, so the edges and the shadows show. */
const FIRST_TURN = 22
const FIRST_HEIGHT = 24

interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  /** the sheets, rebuilt when the stack changes */
  stack: THREE.Group
  sun: THREE.DirectionalLight
  render(): void
}

/** A region as flat shapes in the picture's plane: x to the right, y up, round the middle of the stack. */
function shapesOf(region: Region, cx: number, cy: number): THREE.Shape[] {
  return piecesOf(region).map(([outer, ...holes]) => {
    const shape = new THREE.Shape(outer.map((p) => new THREE.Vector2(p.x - cx, cy - p.y)))
    shape.holes = holes.map((ring) => new THREE.Path(ring.map((p) => new THREE.Vector2(p.x - cx, cy - p.y))))
    return shape
  })
}

function clear(group: THREE.Group): void {
  for (const child of [...group.children]) {
    group.remove(child)
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose()
      for (const m of [child.material].flat()) {
        if (m instanceof THREE.MeshStandardMaterial) m.map?.dispose()
        m.dispose()
      }
    }
  }
}

/** What is engraved on a sheet: areas burnt into its face, each in the colour its burn has. */
export interface Mark {
  region: Region
  color: string
}

/** The most points a picture of the marks has along its longer side, and how many it has to a millimetre below that. */
const MARKS_MOST = 4096
const MARKS_PER_MM = 24

/** The marks of a sheet as a picture, see-through wherever nothing is engraved, to lie on the sheet's face. */
function marksPicture(marks: Mark[], sheet: Stackable['sheet']): HTMLCanvasElement | null {
  const scale = Math.min(MARKS_PER_MM, MARKS_MOST / Math.max(sheet.width, sheet.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(sheet.width * scale))
  canvas.height = Math.max(1, Math.round(sheet.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.setTransform(canvas.width / sheet.width, 0, 0, canvas.height / sheet.height, (-sheet.x * canvas.width) / sheet.width, (-sheet.y * canvas.height) / sheet.height)
  for (const mark of marks) {
    ctx.beginPath()
    for (const ring of mark.region) {
      if (ring.length < 3) continue
      ctx.moveTo(ring[0].x, ring[0].y)
      for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i].x, ring[i].y)
      ctx.closePath()
    }
    ctx.fillStyle = mark.color
    ctx.fill('nonzero')
  }
  return canvas
}

/** The stack of sheets in 3D, each in its colour with darker cut edges, lit from the top left so that every sheet throws a shadow on the one behind. */
/** What the 3D view stacks: sheets of a colour each, in order from the bottom, with spacers between if any. A sheet can have marks engraved on its face. */
export interface Stackable {
  sheet: Layered['sheet']
  layers: { region: Region; color: string; marks?: Mark[] }[]
  spacer: Region | null
  spacersBetween: number
}

export function Stack3D(props: { made: Stackable; thickness: number }): ReactNode {
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Stage | null>(null)
  const framed = useRef(0)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    host.appendChild(renderer.domElement)
    renderer.domElement.style.display = 'block'

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 20000)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x404650, 1.4))
    const sun = new THREE.DirectionalLight(0xffffff, 2.1)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.02
    scene.add(sun, sun.target)
    const stack = new THREE.Group()
    scene.add(stack)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = false
    let queued = false
    const render = (): void => {
      if (queued) return
      queued = true
      requestAnimationFrame(() => {
        queued = false
        renderer.render(scene, camera)
      })
    }
    controls.addEventListener('change', render)

    const resize = (): void => {
      const w = host.clientWidth
      const h = host.clientHeight
      if (w === 0 || h === 0) return
      renderer.setSize(w, h, false)
      renderer.domElement.style.width = `${w}px`
      renderer.domElement.style.height = `${h}px`
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      render()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()
    stageRef.current = { renderer, scene, camera, controls, stack, sun, render }

    return () => {
      observer.disconnect()
      controls.dispose()
      clear(stack)
      renderer.dispose()
      renderer.domElement.remove()
      stageRef.current = null
    }
  }, [])

  const { made, thickness } = props
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    clear(stage.stack)
    const { sheet } = made
    const cx = sheet.x + sheet.width / 2
    const cy = sheet.y + sheet.height / 2
    const t = Math.max(0.2, thickness)
    let z = 0
    let sheets = 0
    const add = (region: Region, color: string): void => {
      const geometry = new THREE.ExtrudeGeometry(shapesOf(region, cx, cy), { depth: t, bevelEnabled: false, curveSegments: 1 })
      geometry.translate(0, 0, z)
      const face = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0 })
      // a laser leaves its cut edges darker than the face
      const edge = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.5), roughness: 0.9, metalness: 0 })
      const mesh = new THREE.Mesh(geometry, [face, edge])
      mesh.castShadow = true
      mesh.receiveShadow = true
      stage.stack.add(mesh)
      z += t
      sheets++
    }
    let marked = 0
    /** The engraving of the sheet just added, as a picture lying on its face. */
    const engrave = (marks: Mark[]): void => {
      const picture = marks.some((mark) => mark.region.length > 0) ? marksPicture(marks, sheet) : null
      if (!picture) return
      const texture = new THREE.CanvasTexture(picture)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = stage.renderer.capabilities.getMaxAnisotropy()
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(sheet.width, sheet.height),
        // it lies a hair above the face, and is drawn after it without hiding anything itself
        new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.95, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
      )
      face.position.z = z + Math.min(0.02, t / 20)
      face.receiveShadow = true
      stage.stack.add(face)
      marked++
    }
    made.layers.forEach((layer, k) => {
      if (k > 0 && made.spacer) for (let i = 0; i < made.spacersBetween; i++) add(made.spacer, made.layers[k - 1].color)
      add(layer.region, layer.color)
      if (layer.marks?.length) engrave(layer.marks)
    })
    stage.stack.position.z = -z / 2
    hostRef.current?.setAttribute('data-sheets', String(sheets))
    hostRef.current?.setAttribute('data-marked', String(marked))

    // The light stands at the top left, in front, far enough to take in the whole stack.
    const size = Math.hypot(sheet.width, sheet.height, z)
    stage.sun.position.set(-0.45, 0.6, 1).normalize().multiplyScalar(size * 1.5)
    const cam = stage.sun.shadow.camera
    cam.left = -size * 0.6
    cam.right = size * 0.6
    cam.top = size * 0.6
    cam.bottom = -size * 0.6
    cam.near = size * 0.2
    cam.far = size * 3
    cam.updateProjectionMatrix()

    // Bring the whole stack into view when its size changes, but leave the user's view alone otherwise.
    if (Math.abs(size - framed.current) > size * 0.02) {
      const first = framed.current === 0
      framed.current = size
      const distance = (size / 2 / Math.sin((FOV * Math.PI) / 360)) * 1.1
      const dir = first
        ? new THREE.Vector3(
            Math.sin((FIRST_TURN * Math.PI) / 180) * Math.cos((FIRST_HEIGHT * Math.PI) / 180),
            Math.sin((FIRST_HEIGHT * Math.PI) / 180),
            Math.cos((FIRST_TURN * Math.PI) / 180) * Math.cos((FIRST_HEIGHT * Math.PI) / 180)
          )
        : stage.camera.position.clone().normalize()
      stage.camera.position.copy(dir.multiplyScalar(distance))
      stage.camera.near = distance / 50
      stage.camera.far = distance * 10
      stage.camera.updateProjectionMatrix()
      stage.controls.minDistance = size * 0.3
      stage.controls.maxDistance = distance * 4
      stage.controls.update()
    }
    stage.render()
  }, [made, thickness])

  return (
    <div className="relative h-full w-full" style={{ background: 'radial-gradient(ellipse at 50% 45%, #2e343e 0%, #181b20 55%, #0f1114 100%)' }}>
      <div ref={hostRef} className="h-full w-full" role="img" aria-label="The stack in 3D" />
      <div className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-faint">Drag to turn · scroll to zoom</div>
    </div>
  )
}
