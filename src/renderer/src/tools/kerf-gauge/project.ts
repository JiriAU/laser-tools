/**
 * Saving the kerf tool's work as a project and opening it again: the test piece and which slots
 * fitted. The saved materials stay with the app.
 */

import { settingsProject } from '../../app/toolProject'
import { GAUGE_DEFAULTS, type GaugeSettings, useGauge } from './store'

export const gaugeProject = settingsProject<GaugeSettings>({
  store: useGauge,
  blank: GAUGE_DEFAULTS,
  choices: {},
  name: (s) => `kerf test ${s.name.trim() || `${+s.thickness.toFixed(2)} mm`}`
})
