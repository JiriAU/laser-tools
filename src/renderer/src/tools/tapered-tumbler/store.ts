import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { LayoutInput, MachineInput } from '../../core/geometry/layout'
import type { PatternShape } from '../../core/geometry/pattern'
import { type ProfilePoint, coneProfile, pointsFromSlant } from '../../core/geometry/profile'
import { readZones } from '../../core/geometry/zones'
import { DEFAULTS, type PatternSettings, type ProfileState, type Settings, machineFor } from './settings'
import { SETTINGS_VERSION, migrateSettings } from './settingsMigration'

export { DEFAULTS } from './settings'
export type { HeightKind, LengthUnit, PatternSettings, ProfileState, Settings } from './settings'

interface Actions {
  patch(p: Partial<Settings>): void
  patchProfile(p: Partial<ProfileState>): void
  patchLogo(p: Partial<Settings['logo']>): void
  patchPattern(p: Partial<PatternSettings>): void
  patchRandom(p: Partial<PatternSettings['random']>): void
  patchContinuous(p: Partial<Settings['continuous']>): void
  patchMachine(p: Partial<MachineInput>): void
  patchOutput(p: Partial<Settings['output']>): void
  patchImageDots(p: Partial<Settings['imageDots']>): void
  patchQr(p: Partial<Settings['qr']>): void
  patchNames(p: Partial<Settings['names']>): void
  patchView(p: Partial<Settings['view']>): void
  setRotary(r: Settings['rotary']): void
  reset(): void
}

export const useSettings = create<Settings & Actions>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      patch: (p) => set(p),
      patchProfile: (p) => set((s) => ({ profile: { ...s.profile, ...p } })),
      patchLogo: (p) => set((s) => ({ logo: { ...s.logo, ...p } })),
      patchPattern: (p) => set((s) => ({ pattern: { ...s.pattern, ...p } })),
      patchRandom: (p) => set((s) => ({ pattern: { ...s.pattern, random: { ...s.pattern.random, ...p } } })),
      patchContinuous: (p) => set((s) => ({ continuous: { ...s.continuous, ...p } })),
      patchMachine: (p) => set((s) => ({ machine: { ...s.machine, ...p } })),
      patchOutput: (p) => set((s) => ({ output: { ...s.output, ...p } })),
      patchImageDots: (p) => set((s) => ({ imageDots: { ...s.imageDots, ...p } })),
      patchQr: (p) => set((s) => ({ qr: { ...s.qr, ...p } })),
      patchNames: (p) => set((s) => ({ names: { ...s.names, ...p } })),
      patchView: (p) => set((s) => ({ view: { ...s.view, ...p } })),
      // A chuck works from the tumbler's largest diameter; a roller from where its wheels touch.
      setRotary: (rotary) => set((s) => ({ rotary, machine: machineFor(rotary, s.machine) })),
      reset: () => set(DEFAULTS)
    }),
    {
      name: 'engraving-tools:tapered-tumbler',
      version: SETTINGS_VERSION,
      migrate: (saved, version) => migrateSettings(saved, version),
      // settings saved by an older version keep working when new ones are added
      merge: (saved, current) => {
        const s = (saved ?? {}) as Partial<Settings>
        return {
          ...current,
          ...s,
          profile: { ...current.profile, ...s.profile, zones: readZones(s.profile?.zones) },
          logo: { ...current.logo, ...s.logo },
          pattern: { ...current.pattern, ...s.pattern, random: { ...current.pattern.random, ...s.pattern?.random } },
          continuous: { ...current.continuous, ...s.continuous },
          machine: machineFor(s.rotary ?? current.rotary, { ...current.machine, ...s.machine }),
          output: { ...current.output, ...s.output },
          imageDots: { ...current.imageDots, ...s.imageDots },
          qr: { ...current.qr, ...s.qr },
          names: { ...current.names, ...s.names },
          view: { ...current.view, ...s.view }
        }
      }
    }
  )
)

/** Profile points from what the user typed. Throws with a readable message when impossible. */
export function profilePoints(p: ProfileState): ProfilePoint[] {
  if (p.mode === 'cone') return coneProfile(p.rimD, p.baseD, p.height, p.heightKind).points
  if (p.rows.length < 2) throw new Error('Add at least two rows to describe the tumbler.')
  if (p.rowsKind === 'slant') return pointsFromSlant(p.rows.map((r) => ({ s: r.dist, d: r.d })))
  return p.rows.map((r) => ({ z: r.dist, d: r.d }))
}

export function toLayoutInput(s: Settings, shapes: PatternShape[] = []): LayoutInput {
  return {
    profilePoints: profilePoints(s.profile),
    variant: s.variant,
    logo: { width: s.logo.width, height: s.logo.height, top: s.logo.top, mapping: s.logo.mapping },
    pattern: { ...s.pattern, shapes },
    continuous: s.continuous,
    machine: s.machine,
    zones: s.profile.zones
  }
}
