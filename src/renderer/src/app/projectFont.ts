/** The font settings of a tool that sets text, for its project. */

import { defaultFont } from '../core/text/library'
import { useFonts } from './fonts'
import type { FontSettings } from './toolProject'

/**
 * The settings of a tool that hold a font: each one's id with its name. (For
 * SettingsProject.fonts.) A setting that is only filled in by the user, such as a second font
 * that is off until asked for, is not one of them.
 */
export function fontSettings<S>(...pairs: (readonly [keyof S & string, keyof S & string])[]): FontSettings<S> {
  return {
    pairs,
    taken() {
      const fonts = useFonts.getState()
      return fonts.loaded ? (defaultFont(fonts.fonts)?.id ?? null) : null
    },
    watch: (onChange) => useFonts.subscribe(onChange)
  }
}
