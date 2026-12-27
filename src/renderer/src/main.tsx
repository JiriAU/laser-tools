import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { useApp } from './app/appStore'
import { Shell } from './app/Shell'
import { TOOLS } from './app/toolRegistry'
import './styles.css'

const root = document.getElementById('root')
// The code of the tool the window opens on is read before anything is drawn: drawing first would
// show an empty tool, which React then keeps on screen for at least 300 ms.
const first = TOOLS.find((t) => t.id === useApp.getState().toolId) ?? TOOLS[0]
if (root) {
  // a tool that cannot be read is drawn anyway, and says so itself
  await Promise.all([first.component.preload().catch(() => undefined), first.project.load().catch(() => undefined)])
  createRoot(root).render(
    <StrictMode>
      <Shell />
    </StrictMode>
  )
}
