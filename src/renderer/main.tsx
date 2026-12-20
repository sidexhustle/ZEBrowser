import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/index.css'
import { App } from '@/app/App'
import { TabWindowApp } from '@/app/TabWindowApp'
import { isDesktop } from '@/platform/bridge'
import { watchOverlayPortals } from '@/state/overlay'

const root = document.getElementById('root')!
if (isDesktop) watchOverlayPortals(root)

/** The desktop app opens a tab in its own window with `?window=tab&tab=<id>`. */
const params = new URLSearchParams(window.location.search)
const tabWindowTab = isDesktop && params.get('window') === 'tab' ? params.get('tab') : null

createRoot(root).render(<StrictMode>{tabWindowTab ? <TabWindowApp tabId={tabWindowTab} /> : <App />}</StrictMode>)
