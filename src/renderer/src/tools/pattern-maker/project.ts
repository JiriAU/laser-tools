/** Saving the pattern maker's work as a project and opening it again. */

import { type ProjectPiece, isNumber, isRecord, settingsProject, withWords } from '../../app/toolProject'
import { computeLayout } from '../../core/geometry'
import { toLayoutInput, useSettings as useTumbler } from '../tapered-tumbler/store'
import { PATTERN_MAKER_DEFAULTS, type PatternMakerSettings, usePatternMaker } from './store'

/** The sheet a Continuous wrap of the tumbler in the tumbler tool asks for, or null when that tumbler cannot be used. */
function wrapSize(): { width: number; height: number } | null {
  try {
    const layout = computeLayout({ ...toLayoutInput(useTumbler.getState()), variant: 'continuous' })
    return { width: layout.designW, height: layout.designH }
  } catch {
    return null
  }
}

const mm = (v: number): string => String(+v.toFixed(1))

/**
 * A pattern "for the tumbler" follows the tumbler set in the tumbler tool, which is not part of
 * this project. The project notes the sheet that tumbler gave, and says so when it is opened
 * while the tumbler tool is set to another.
 */
const madeFor: ProjectPiece = {
  id: 'madeFor',
  write() {
    return usePatternMaker.getState().sheet === 'tumbler' ? (wrapSize() ?? undefined) : undefined
  },
  async read(saved) {
    const problems: string[] = []
    const now = wrapSize()
    if (isRecord(saved) && isNumber(saved.width) && isNumber(saved.height) && (!now || Math.abs(now.width - saved.width) > 0.05 || Math.abs(now.height - saved.height) > 0.05)) {
      problems.push(
        `The pattern was made for the tumbler that was set in the tumbler tool, a sheet of ${mm(saved.width)} × ${mm(saved.height)} mm. ` +
          (now ? `The tumbler tool is now set to another (${mm(now.width)} × ${mm(now.height)} mm), and the pattern follows that one.` : 'The tumbler tool has no usable tumbler now.') +
          ' Open that tumbler in the tumbler tool to get the same pattern.'
      )
    }
    return { show: () => undefined, problems }
  },
  clear: () => undefined,
  key: () => null,
  watch: () => () => undefined,
  // it holds nothing of its own: the tumbler it follows belongs to the tumbler tool
  snapshot: () => null,
  restore: () => undefined
}

export const patternProject = settingsProject<PatternMakerSettings>({
  store: usePatternMaker,
  blank: PATTERN_MAKER_DEFAULTS,
  view: ['showJoin'],
  choices: {
    kind: { honeycomb: true, scales: true, waves: true, chevrons: true, contours: true, cells: true, dots: true, guilloche: true },
    output: { fill: true, lines: true },
    sheet: { tumbler: true, custom: true }
  },
  special: { styles: withWords({ fadeToward: ['top', 'bottom'] }) },
  pieces: [madeFor],
  name: (s) => `${s.kind} pattern`
})
