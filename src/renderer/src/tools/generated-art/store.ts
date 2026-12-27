import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ArtOutput } from '../../core/genart/output'
import { type MandalaRing, mandalaFromSeed } from '../../core/genart/mandala'
import type { KnotShape } from '../../core/genart/knot'
import type { MazeShape } from '../../core/genart/maze'
import type { Region } from '../../core/shape/region'
import type { SourceFile } from '../../app/toolProject'

export type ArtKind = 'mandala' | 'spiro' | 'maze' | 'knot'

/** What each kind can be made as, the first being where it starts. */
export const OUTPUTS: Record<ArtKind, ArtOutput[]> = {
  mandala: ['fill', 'outline', 'lines', 'cut'],
  spiro: ['lines', 'fill'],
  maze: ['fill', 'lines', 'cut'],
  knot: ['fill', 'outline', 'lines']
}

const FIRST = mandalaFromSeed(1)

export interface GeneratedArtSettings {
  kind: ArtKind
  output: Record<ArtKind, ArtOutput>
  /** the thickness of engraved lines and edges, for each kind */
  line: Record<ArtKind, number>

  mandalaDiameter: number
  rings: MandalaRing[]
  /** shares of the diameter and the radius */
  centre: number
  border: number
  mandalaSeed: number

  spiroDiameter: number
  ring: number
  wheel: number
  pen: number
  outside: boolean
  copies: number

  mazeShape: MazeShape
  columns: number
  rows: number
  mazeWidth: number
  mazeHeight: number
  mazeDiameter: number
  mazeRings: number
  mazeSeed: number
  wall: number
  /** cut out: how far the board reaches past the outer wall */
  edge: number
  showWay: boolean

  knotShape: KnotShape
  knotColumns: number
  knotRows: number
  knotWidth: number
  roundColumns: number
  roundRows: number
  knotDiameter: number
  knotInner: number
  band: number
  gap: number
}

export const GENERATED_ART_DEFAULTS: GeneratedArtSettings = {
  kind: 'mandala',
  output: { mandala: 'fill', spiro: 'lines', maze: 'fill', knot: 'fill' },
  line: { mandala: 0.6, spiro: 0.4, maze: 1.2, knot: 0.6 },
  mandalaDiameter: 100,
  rings: FIRST.rings,
  centre: FIRST.centre,
  border: FIRST.border,
  mandalaSeed: 1,
  spiroDiameter: 100,
  ring: 96,
  wheel: 52,
  pen: 0.8,
  outside: false,
  copies: 1,
  mazeShape: 'square',
  columns: 20,
  rows: 14,
  mazeWidth: 120,
  mazeHeight: 84,
  mazeDiameter: 100,
  mazeRings: 9,
  mazeSeed: 1,
  wall: 1.2,
  edge: 6,
  showWay: false,
  knotShape: 'panel',
  knotColumns: 4,
  knotRows: 3,
  knotWidth: 100,
  roundColumns: 22,
  roundRows: 2,
  knotDiameter: 100,
  knotInner: 50,
  band: 0.5,
  gap: 0.8
}

export const useGeneratedArt = create<GeneratedArtSettings & { patch(p: Partial<GeneratedArtSettings>): void }>()(
  persist(
    (set) => ({
      ...GENERATED_ART_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:generated-art', version: 1 }
  )
)

/** A motif of the user's own for mandalas, as an outline. The app does not keep it from one run to the next; a project does. */
export const useMotif = create<{
  name: string
  region: Region | null
  /** the file as it was opened, which a project carries */
  source: SourceFile | null
  open(source: SourceFile, region: Region): void
  clear(): void
}>()((set) => ({
  name: '',
  region: null,
  source: null,
  open: (source, region) => set({ name: source.name.replace(/\.[^.]+$/, ''), region, source }),
  clear: () => set({ name: '', region: null, source: null })
}))
