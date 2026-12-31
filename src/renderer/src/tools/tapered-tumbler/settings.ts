/** The settings of the tapered tumbler tool and what they start as. No store here, so it can be read anywhere. */

import type { LayoutInput, MachineInput, Variant } from '../../core/geometry/layout'
import type { PatternInput } from '../../core/geometry/pattern'
import type { Zone } from '../../core/geometry/zones'
import type { ErrorLevel } from '../../core/qr/encode'
import type { DitherKind } from '../../core/raster/dither'
import type { QrEngrave } from '../../core/qr/outline'
import type { FitBox, FitMode } from '../../core/svg/document'
import type { RimDirection } from '../../core/svg/serialize'

export type LengthUnit = 'mm' | 'in'
export type HeightKind = 'vertical' | 'slant'

export interface ProfileState {
  /** one cone, or several straight sections */
  mode: 'cone' | 'sections'
  rimD: number
  baseD: number
  height: number
  heightKind: HeightKind
  /** sections mode: distance from the rim and diameter at each change of shape */
  rows: { dist: number; d: number }[]
  rowsKind: HeightKind
  /** parts of the tumbler that artwork must stay out of: a handle, a logo plate, a weld seam */
  zones: Zone[]
}

/** The pattern settings that are saved. The shapes themselves come from the loaded artwork. */
export type PatternSettings = Omit<PatternInput, 'shapes'>

export interface Settings {
  units: LengthUnit
  /** how diameters are entered and shown */
  measure: 'diameter' | 'circumference'
  profile: ProfileState
  variant: Variant
  logo: LayoutInput['logo'] & { lockAspect: boolean }
  pattern: PatternSettings
  continuous: LayoutInput['continuous']
  rotary: 'chuck' | 'roller'
  machine: MachineInput
  /** distance between the rotary's pivot and the point that is lifted, for the lift readout */
  shimSpan: number
  output: {
    rim: RimDirection
    mirror: boolean
    pngDpi: number
    /** user units per inch for files meant for the drawing program */
    designDpi: 72 | 96
    /** the narrowest line the laser draws, which is the width of its spot; the artwork check measures against it */
    minLine: number
  }
  artworkFit: FitMode
  artworkBox: FitBox
  /**
   * How photos in the artwork are engraved: as greys, or as dots. The dots are made when the file is
   * saved, after the photo is warped, because dots that are warped afterwards smear into greys.
   */
  imageDots: {
    kind: 'none' | DitherKind
    /** halftone: from the middle of one dot to the next */
    spacing: number
    /** halftone: how far the rows of dots are turned, in degrees */
    angle: number
  }
  /** how QR codes are made. What a code says is not saved, since it may be a password. */
  qr: {
    level: ErrorLevel
    engrave: QrEngrave
    /** warn when one square of a code is narrower than this */
    minSquare: number
  }
  /** names in bulk: the list and how each name is set. The outlines are made again from these. */
  names: {
    enabled: boolean
    /** one name per line */
    list: string
    /** the chosen font, as the font list knows it */
    fontId: string
    /** the font's name, to show when it cannot be found any more */
    fontLabel: string
    /** height of the name's capital letters */
    capHeight: number
    /** a second line under every name; empty for none */
    second: string
    secondHeight: number
    /** where the middle of the name sits, from the middle of the artwork: right and down are positive */
    dx: number
    dy: number
    /** the widest a name may be; 0 means the width of the artwork */
    maxWidth: number
    rule: 'shrink' | 'wider'
    /** which name the preview shows */
    shown: number
  }
  view: {
    tab: '2d' | '3d'
    corrected: boolean
    showFrame: boolean
    /** flat preview: mark what the artwork check found */
    showChecks: boolean
    /** 3D preview: colour of the tumbler's coating */
    bodyColor: string
    /** 3D preview: colour of the engraved graphics */
    graphicColor: string
  }
}

export const DEFAULTS: Settings = {
  units: 'mm',
  measure: 'diameter',
  profile: {
    mode: 'cone',
    rimD: 89,
    baseD: 70,
    height: 175,
    heightKind: 'vertical',
    rows: [
      { dist: 0, d: 89 },
      { dist: 110, d: 89 },
      { dist: 175, d: 70 }
    ],
    rowsKind: 'vertical',
    zones: []
  },
  variant: 'logo',
  logo: { width: 60, height: 60, top: 40, mapping: 'level', lockAspect: true },
  pattern: {
    top: 15,
    bottom: 15,
    layout: 'grid',
    size: 25,
    mapping: 'level',
    columns: 8,
    rows: 4,
    rowFill: 'count',
    shift: 0.5,
    count: 20,
    minGap: 3,
    keepApart: true,
    arc: 360,
    turns: 3,
    spiralDir: 'right',
    rotation: 0,
    shrink: false,
    order: 'sequence',
    seam: 'split',
    random: { seed: 1, position: 0, rotation: 0, size: 0, skip: 0 }
  },
  continuous: { top: 15, bottom: 15, mapping: 'conformal', trueAt: 0.5, seamAdjust: 0 },
  rotary: 'chuck',
  machine: { dRefMode: 'large', dRefCustom: 80, dRefAt: 0, tiltMode: 'auto', tiltCustomDeg: 0 },
  shimSpan: 200,
  output: { rim: 'left', mirror: false, pngDpi: 254, designDpi: 72, minLine: 0.1 },
  artworkFit: 'contain',
  artworkBox: 'artboard',
  imageDots: { kind: 'none', spacing: 0.5, angle: 45 },
  qr: { level: 'H', engrave: 'background', minSquare: 0.5 },
  names: { enabled: false, list: '', fontId: '', fontLabel: '', capHeight: 10, second: '', secondHeight: 5, dx: 0, dy: 0, maxWidth: 0, rule: 'shrink', shown: 0 },
  // the graphics start as bare steel showing through the coating
  view: { tab: '2d', corrected: true, showFrame: true, showChecks: true, bodyColor: '#1f3a5f', graphicColor: '#dfe3e8' }
}

/**
 * The machine settings as the rotary takes them. A chuck always works from the tumbler's largest
 * diameter, a roller from where its wheels touch or from a measured diameter. Settings and
 * projects saved while a chuck had a choice of diameters, or edited by hand, come out right here.
 */
export function machineFor(rotary: Settings['rotary'], machine: MachineInput): MachineInput {
  const dRefMode = rotary === 'chuck' ? 'large' : machine.dRefMode === 'custom' ? 'custom' : 'at'
  return machine.dRefMode === dRefMode ? machine : { ...machine, dRefMode }
}
