import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface GaugeSettings {
  name: string
  thickness: number
  from: number
  to: number
  step: number
  /** the cut settings used, in the user's words */
  note: string
  /** label of the slot that fitted, per row; 0 until one is chosen */
  fitX: number
  fitY: number
}

export const GAUGE_DEFAULTS: GaugeSettings = {
  name: '',
  thickness: 3,
  from: 0,
  to: 0.4,
  step: 0.05,
  note: '',
  fitX: 0,
  fitY: 0
}

/** What was last typed into the kerf tool, so a test piece can be cut today and its result entered tomorrow. */
export const useGauge = create<GaugeSettings & { patch(p: Partial<GaugeSettings>): void }>()(
  persist(
    (set) => ({
      ...GAUGE_DEFAULTS,
      patch: (p) => set(p)
    }),
    { name: 'engraving-tools:kerf-gauge', version: 1 }
  )
)
