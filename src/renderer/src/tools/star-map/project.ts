/** Saving the star map's work as a project and opening it again. */

import { fontSettings } from '../../app/projectFont'
import { settingsProject } from '../../app/toolProject'
import { withoutPlaceList } from '../../core/places/used'
import { STAR_MAP_DEFAULTS, type StarMapSettings, useStarMap } from './store'

export const starMapProject = settingsProject<StarMapSettings>({
  store: useStarMap,
  blank: STAR_MAP_DEFAULTS,
  choices: {
    projection: { stereographic: true, equidistant: true },
    engrave: { stars: true, sky: true },
    cut: { none: true, circle: true, rectangle: true }
  },
  fromFile: (saved) => withoutPlaceList(saved, true),
  fonts: fontSettings<StarMapSettings>(['fontId', 'fontLabel']),
  name: (s) => `star map ${s.title.trim() || s.date}`
})
