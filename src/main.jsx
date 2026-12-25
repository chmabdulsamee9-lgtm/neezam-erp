// first thing the app does: tells index.html's rescue timer that the code started (see index.html)
import './lib/bootFlag'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { SyncProvider } from './context/SyncContext.jsx'
import AppCrashBoundary from './components/AppCrashBoundary.jsx'
import { installFetchRetry } from './lib/fetchResilience'
import { installInstantData } from './lib/instantData'
import { IN_APP, keepAppFresh } from './lib/appShell'
import { consumeEnterLink } from './supabase'
import { languageReady } from './i18n'

// before anything fetches: a read request dropped by a flaky HTTP/3 connection is tried again
installFetchRetry()
// the Android app shows pages from the phone first and asks the server behind them
if (IN_APP) installInstantData()

// keep the portal's own files in the browser (public/sw.js), so a dropped connection never stops the portal or a page from opening
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').then(() => { if (IN_APP) keepAppFresh() }).catch(() => {}) })
}

// Master Dashboard › Enter (a partner / supplier / reseller account): sign in with its one-time token before the app starts
Promise.allSettled([consumeEnterLink(), languageReady()]).then(() => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AppCrashBoundary>
        <SyncProvider>
          <App />
        </SyncProvider>
      </AppCrashBoundary>
    </BrowserRouter>
  </StrictMode>,
))
