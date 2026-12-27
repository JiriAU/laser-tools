import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { NestTurns } from '../../core/nest/nest'
import type { Region } from '../../core/shape/region'
import type { FlatGroup } from '../../core/svg/types'
import type { SourceFile } from '../../app/toolProject'

export interface NestSettings {
  /** an xTool S1's bed, as the crate maker starts with */
  width: number
  height: number
  margin: number
  gap: number
  turns: NestTurns
  inHoles: boolean
  /** each separate piece in a file is a part of its own */
  separate: boolean
}

export const NEST_SETTINGS: NestSettings = { width: 498, height: 319, margin: 5, gap: 2, turns: 'quarter', inHoles: true, separate: true }

export const useNestSettings = create<NestSettings & { patch(p: Partial<NestSettings>): void }>()(
  persist(
    (set) => ({
      ...NEST_SETTINGS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:sheet-nesting', version: 1 }
  )
)

/**
 * Where a part came from, so that a project can find it again: the file as it was opened, whether
 * its pieces were taken apart, and which of the parts found in it this is. The sample parts come
 * with the tool and are counted the same way.
 */
export type PartFrom = { file: SourceFile; separate: boolean; index: number } | { file: 'sample'; index: number }

export interface LoadedPart {
  id: string
  name: string
  outline: Region
  art: FlatGroup
  count: number
  from: PartFrom
}

const newId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

/** The parts opened. The app does not keep them from one run to the next; a project does. */
export const useNestParts = create<{
  parts: LoadedPart[]
  add(parts: Omit<LoadedPart, 'id' | 'count'>[]): void
  /** these parts in place of all there are, each with its count */
  replace(parts: Omit<LoadedPart, 'id'>[]): void
  setCount(id: string, count: number): void
  remove(id: string): void
  clear(): void
}>((set) => ({
  parts: [],
  add: (parts) =>
    set((s) => ({
      parts: [...s.parts, ...parts.map((p) => ({ ...p, id: newId(), count: 1 }))]
    })),
  replace: (parts) => set({ parts: parts.map((p) => ({ ...p, id: newId() })) }),
  setCount: (id, count) => set((s) => ({ parts: s.parts.map((p) => (p.id === id ? { ...p, count } : p)) })),
  remove: (id) => set((s) => ({ parts: s.parts.filter((p) => p.id !== id) })),
  clear: () => set({ parts: [] })
}))
