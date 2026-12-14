import React from 'react'
import ReactDOM from 'react-dom/client'
import { initI18n } from './i18n'
import './assets/lib/maplibreSetup'
import App from './App'
import { recordClientError } from './assets/lib/clientErrorLog'
import 'maplibre-gl/dist/maplibre-gl.css'
import './index.css'

window.addEventListener('error', (event) => {
  recordClientError('uncaught', event.error ?? event.message)
})

window.addEventListener('unhandledrejection', (event) => {
  recordClientError('unhandledrejection', event.reason)
})

// After a new Vercel deployment, an already-open tab may request lazy chunks
// (e.g. locale bundles) whose hashed filenames no longer exist. Reload once to
// pick up the new build instead of leaving the app in a half-broken state.
const PRELOAD_RELOAD_KEY = 'tj_preload_reload_at'
window.addEventListener('vite:preloadError', (event) => {
  recordClientError('preload', (event as Event & { payload?: unknown }).payload)
  try {
    const last = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) ?? 0)
    if (Date.now() - last < 60_000) return
    sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()))
  } catch {
    return
  }
  event.preventDefault()
  window.location.reload()
})

const root = document.getElementById('root')!
const LANDING_KEY = 'tj_map_open'

function initSeoLanding(): (() => void) | undefined {
  const landing = document.getElementById('tj-seo-landing')
  const openBtn = document.getElementById('tj-open-map-btn')
  if (!landing) return undefined

  const openMap = () => {
    try {
      localStorage.setItem(LANDING_KEY, '1')
    } catch {
      /* private mode */
    }
    landing.classList.add('tj-seo-landing--hidden')
    root.classList.remove('tj-app-root--beneath')
  }

  let skip = false
  try {
    skip = localStorage.getItem(LANDING_KEY) === '1'
  } catch {
    skip = false
  }

  if (skip) {
    landing.classList.add('tj-seo-landing--hidden')
    root.classList.remove('tj-app-root--beneath')
  } else {
    root.classList.add('tj-app-root--beneath')
    openBtn?.addEventListener('click', openMap)
  }

  return openMap
}

const dismissSeoLanding = initSeoLanding()

void initI18n().then(() => {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
  // JS app is the product surface; static SEO block stays in HTML for crawlers.
  dismissSeoLanding?.()
})
