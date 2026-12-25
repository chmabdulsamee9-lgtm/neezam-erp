import useIsMobile from './hooks/useIsMobile'
import { MobileBottomNav, MobileTopBar, MobileMenuSheet } from './components/MobileNav'
import { pickBottomTabs, activeTabFor } from './lib/mobile'
import { watchTables } from './lib/phoneLayout'
import WhatsNew from './components/WhatsNew'
import { hasSeenWhatsNew } from './lib/whatsNew'
import { readSidebarOpen, writeSidebarOpen, clearSidebarOpen, createIdleCollapse } from './lib/sidebarState'
import { placeTip } from './lib/popoverPosition'
import { useCallback, useState, useEffect, useMemo, useRef, lazy, Suspense, Component } from 'react'
import { Navigate, useNavigate, useLocation } from 'react-router-dom'
import './theme.css'
import './look.css'
import { billingApi } from './lib/billingApi'
import { IN_APP, IN_POPUP, stopPush } from './lib/appShell'
import { onlyIn, onlyFor } from './lib/onlyOrders'
import { answerWorker, keepWebPush, turnOffWebPush } from './lib/webPush'
import AppPushCard from './components/AppPushCard'
import { isPartnerSite } from './lib/partnerApi'
import { isSupplierSite, isResellerSite } from './lib/marketApi'
import { supabase } from './supabase'
import LoadingBar from './components/LoadingBar'
import PullToRefresh from './components/PullToRefresh'
import { installFetchTracking, startLoading, armLoading } from './lib/loadingBar'
import { applyTheme } from './lib/themeTokens'
import { installEditMode } from './lib/editMode'
import { SOLUTIONS_LINKS } from './pages/public/solutionsLinks'
import { withLanding } from './pages/public/landing/Routed'
import { COMPARE_ORDER } from './pages/public/landing/compare'
import { fetchStoreRow, fetchStoreRows } from './lib/storeColumns'
import { getCachedOrders, saveOrdersBulk, upsertOrder, getMeta, setMeta, clearCache, getCachedPeriod, setCachedPeriod, clearStoreOrders } from './ordersCache'
import { clearViewCache } from './viewCache'
import { clearInstant, forgetPage, onInstant, openPage, redraw, touchPage } from './lib/instantData'
import InstantNote from './components/InstantNote'
// import { syncBookedOrdersCache } from './bookedOrdersData' // DISABLED with the Fix 1F block below
import { Monogram, Wordmark } from './components/Logo'
import { SunIcon, MoonIcon, GlobeIcon } from './components/Icons'
import Icon from './components/Icon'
import ErrorBoundary from './components/ErrorBoundary'
import InitialsAvatar from './components/InitialsAvatar'
import GlobalSearch from './components/GlobalSearch'
import NotificationBell from './components/NotificationBell'
import BrandSwitcherPopup from './components/BrandSwitcherPopup'
import { useLanguage, useTranslation } from './i18n'
import Login from './pages/Login'
import AppHome from './pages/AppHome'
import { PageSkeletonFor } from './components/Skeletons'
import SyncStatusBadge from './components/SyncStatusBadge'

// Page-level lazy loading: har page apna alag chunk, pehli baar khulne par download hota hai.
// Suspense wrapper ke andar hi hai, isliye call sites (<Orders ... />) bilkul nahi badle.
const CHUNK_RELOAD_KEY = 'neezam_chunk_reload'
// the top loading bar follows every backend call, and page chunk downloads below
installFetchTracking()
// inside the UI Editor's preview frame only: pick elements and preview the draft live
installEditMode()
const loadWithRetry = (loader) => () => {
  const done = startLoading()
  // a dropped connection often comes back a second later: one patient retry before reloading the page
  return loader()
    .catch(() => new Promise((r) => setTimeout(r, 1200)).then(loader))
    .finally(done)
    .then((m) => { try { sessionStorage.removeItem(CHUNK_RELOAD_KEY) } catch (e) {} return m })
    .catch((err) => {
      // Naya deploy hone par purana chunk server se gum ho sakta hai: ek baar khud reload (loop se bachne ke liye sirf ek baar).
      try {
        if (!sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, '1')
          window.location.reload()
          return new Promise(() => {})
        }
      } catch (e) {}
      throw err
    })
}
// Sidebar hover/touch par page ka chunk pehle se download (dynamic import cached rehta hai, baad mein click par foran khulta hai).
// Slow/2G ya Data Saver mode mein prefetch band, taake zaroori downloads ke saath bandwidth na lade.
const PAGE_PREFETCH = {}
const prefetchPage = (id) => {
  const c = typeof navigator !== 'undefined' ? navigator.connection : null
  if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return
  const f = PAGE_PREFETCH[id]
  if (f) f()
}
// Once a user is signed in and the app has been idle for a few seconds, the other pages' code is downloaded one by one in the
// background (while the connection is working), so opening a page later never has to depend on the network at that moment.
let idlePrefetchStarted = false
function startIdlePrefetch() {
  if (idlePrefetchStarted || typeof window === 'undefined') return
  idlePrefetchStarted = true
  const c = navigator.connection
  if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return
  let signedIn = false
  try { signedIn = !!localStorage.getItem('sb-zrdmzmhogykhtrvjdqko-auth-token') } catch (e) {}
  if (!signedIn) return
  const queue = Object.values(PAGE_PREFETCH)
  const next = () => {
    const f = queue.shift()
    if (!f) return
    if (!document.hidden) f()
    setTimeout(next, IN_APP ? 120 : 350)
  }
  setTimeout(next, IN_APP ? 300 : 5000) // the app has the files on the phone: every page is ready before the first tap
}
if (typeof window !== 'undefined') window.addEventListener('load', () => setTimeout(startIdlePrefetch, IN_APP ? 500 : 2000))

// Shown in place of ONE page when its code could not be downloaded (the connection dropped): the rest of the app keeps working.
class PageLoadBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false } }
  static getDerivedStateFromError() { return { failed: true } }
  // in the app: the page may have broken on an old saved answer, so it is drawn once more from the server
  componentDidCatch() { this.tries = (this.tries || 0) + 1; if (this.tries < 4 && forgetPage()) this.setState({ failed: false }) }
  render() {
    if (!this.state.failed) return this.props.children
    return <PageLoadFailed />
  }
}
function PageLoadFailed() {
  const [lang] = useLanguage()
  const t = useTranslation(lang)
  return (
    <div role="alert" style={{ margin: '48px auto', maxWidth: 380, textAlign: 'center', padding: '24px 20px', background: 'var(--ne-surface-2)', border: '1px solid var(--ne-border)', borderRadius: 14 }}>
      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ne-text)', marginBottom: 6 }}>{t('pageLoad.title')}</div>
      <p style={{ margin: '0 0 16px', fontSize: 13, lineHeight: 1.5, color: 'var(--ne-muted)' }}>{t('pageLoad.body')}</p>
      <button onClick={() => { try { sessionStorage.removeItem(CHUNK_RELOAD_KEY) } catch (e) {} window.location.reload() }} style={{ padding: '9px 20px', borderRadius: 10, border: 'none', background: 'var(--ne-grad)', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>{t('pageLoad.retry')}</button>
    </div>
  )
}

// skeleton: false for pages that should show nothing (only the top loading bar) while their code loads
function lazyPage(loader, menu, { skeleton = true } = {}) {
  if (menu) PAGE_PREFETCH[menu] = () => { loader().catch(() => {}) }
  const Lazy = lazy(loadWithRetry(loader))
  return function LazyPage(props) {
    return (
      <PageLoadBoundary>
        <Suspense fallback={menu && skeleton ? <PageSkeletonFor menu={menu} /> : null}>
          <Lazy {...props} />
        </Suspense>
      </PageLoadBoundary>
    )
  }
}

const Home = lazyPage(() => import('./pages/public/Home'), null)
const OrderManagementSolution = lazyPage(() => import('./pages/public/solutions/OrderManagement'), null)
const CourierIntegrationSolution = lazyPage(() => import('./pages/public/solutions/CourierIntegration'), null)
const CourierNetworkSolution = lazyPage(() => import('./pages/public/solutions/CourierNetwork'), null)
const AnalyticsSolution = lazyPage(() => import('./pages/public/solutions/Analytics'), null)
const ProductsInventorySolution = lazyPage(() => import('./pages/public/solutions/ProductsInventory'), null)
const AIAdsSolution = lazyPage(() => import('./pages/public/solutions/AIAds'), null)
const DataSolution = lazyPage(() => import('./pages/public/solutions/DataSolution'), null)
const PublicPricing = lazyPage(() => import('./pages/public/Pricing'), null)
const PublicTracking = lazyPage(() => import('./pages/public/Tracking'), null)
const PublicAbout = lazyPage(() => import('./pages/public/About'), null)
const PublicContact = lazyPage(() => import('./pages/public/Contact'), null)
const PublicTerms = lazyPage(() => import('./pages/public/Terms'), null)
const PublicPrivacy = lazyPage(() => import('./pages/public/Privacy'), null)
const PublicDataDeletion = lazyPage(() => import('./pages/public/DataDeletion'), null)
// Legal pages that Meta (and everybody else) must be able to open without logging in, on any host, with or without a session
const PublicRefund = lazyPage(() => import('./pages/public/PolicyPage').then((m) => ({ default: m.RefundPolicy })), null)
const PublicShipping = lazyPage(() => import('./pages/public/PolicyPage').then((m) => ({ default: m.ShippingPolicy })), null)
const PlanBuy = lazyPage(() => import('./pages/public/PlanBuy'), null)
const NexTermsPage = lazyPage(() => import('./pages/public/NexTermsPage'), null)
const PublicFaq = lazyPage(() => import('./pages/public/PolicyPage').then((m) => ({ default: m.FaqPage })), null)
const LEGAL_ROUTES = {
  '/privacy': PublicPrivacy, '/terms': PublicTerms, '/data-deletion': PublicDataDeletion,
  // payment-gateway (State Bank) website checks: refund/return, shipping and FAQ pages (Nov 2026)
  '/refund-policy': PublicRefund, '/shipping-policy': PublicShipping, '/faq': PublicFaq,
  // plan checkout without an account
  '/checkout': PlanBuy,
  // NeX courier terms (linked from the NeX KYC)
  '/nex-terms': NexTermsPage,
}

// Public marketing-site routes — sirf logged-out visitors ke liye (jaisa
// pehle sirf "/" ke liye Homepage tha, ab poori 12-page site isi pattern
// ko extend karti hai). Session hone par in paths ka koi special-case nahi —
// wahi neeche wala Login/dashboard-shell flow chalta hai.
// Landing redesign (Nov 2026): every marketing page goes through withLanding, so the dev site can show it
// in any of the candidate designs while production keeps the old page (see landing/LandingPage.jsx).
const PUBLIC_ROUTES = {
  '/': Home,
  '/solutions/orders': withLanding(OrderManagementSolution, 'p:orders'),
  '/solutions/courier': withLanding(CourierIntegrationSolution, 'p:courier'),
  '/solutions/courier-network': withLanding(CourierNetworkSolution, 'p:courier'),
  '/solutions/analytics': withLanding(AnalyticsSolution, 'p:analytics'),
  '/solutions/products': withLanding(ProductsInventorySolution, 'p:products'),
  '/solutions/ads': withLanding(AIAdsSolution, 'p:ads'),
  // solutions described only as data in solutionsLinks.js (the `page` field) share one component
  ...Object.fromEntries(SOLUTIONS_LINKS.filter((s) => s.page).map((s) => [s.path, withLanding(DataSolution, 'p:meta')])),
  '/solutions/online-store': withLanding(null, 'p:store'),
  '/solutions/shopify': withLanding(null, 'p:shopify'),
  '/solutions/whatsapp': withLanding(null, 'p:whatsapp'),
  '/solutions/neezi': withLanding(null, 'p:neezi'),
  '/solutions/finance': withLanding(null, 'p:finance'),
  '/solutions/returns': withLanding(null, 'p:returns'),
  '/solutions/team': withLanding(null, 'p:team'),
  // comparison pages (SEO, Dec 2026): eNeezam vs Shopify / courier portals / ad agency / web developer, dropshipping
  ...Object.fromEntries(COMPARE_ORDER.map((s) => [`/compare/${s}`, withLanding(null, `p:${s}`)])),
  '/pricing': PublicPricing,
  '/tracking': PublicTracking,
  '/about': withLanding(PublicAbout, 'about'),
  '/contact': withLanding(PublicContact, 'contact'),
  '/terms': PublicTerms,
}
const StoreConnect = lazyPage(() => import('./pages/StoreConnect'), 'store-connect')
const OnlineStore = lazyPage(() => import('./pages/OnlineStore'), 'online-store')
const ThemeEditorPage = lazyPage(() => import('./pages/ThemeEditor'), 'theme-editor')
// Inventory aur Product Costing ab standalone pages nahi hain — unki logic Products page
// (ProductsManagement.jsx) ke unified card mein merge ho gayi hai. Component files disk pe
// reused-logic source ke taur par maujood hain, lekin yahan se route/lazy-import nahi hote.
const ProductsManagement = lazyPage(() => import('./pages/ProductsManagement'), 'products')
const FinanceStatement = lazyPage(() => import('./pages/FinanceStatement'), 'finance-statement')
const DevMonitorDetailed = lazyPage(() => import('./pages/DevMonitorDetailed'), 'master-dashboard/dev-monitor')
const GeminiUsageMonitor = lazyPage(() => import('./pages/GeminiUsageMonitor'), 'master-dashboard/gemini-monitor')
const UiEditor = lazyPage(() => import('./pages/UiEditor'), 'master-dashboard/ui-editor', { skeleton: false })
import NeeziJobPill from './components/NeeziJobPill'
import { nexApi } from './lib/nexApi'
import { svcApi } from './lib/svcApi'
import { storeStart, storesStats } from './lib/storeStart'
import { MasterTabs, StatTile, ToolsGrid, AccountsTab } from './components/master/MasterParts'
import { useMasterAccounts, useIsNarrow, mCard, mMuted, mBtn, mInput } from './components/master/masterUi'
const AgnesMonitor = lazyPage(() => import('./pages/AgnesMonitor'), 'master-dashboard/agnes-monitor')
const PlanCheckout = lazyPage(() => import('./pages/PlanCheckout'), 'billing', { skeleton: false })
const BillingAdmin = lazyPage(() => import('./pages/BillingAdmin'), 'master-dashboard/billing', { skeleton: false })
const PartnersAdmin = lazyPage(() => import('./pages/PartnersAdmin'), 'master-dashboard/partners', { skeleton: false })
const SeoAgent = lazyPage(() => import('./pages/SeoAgent'), 'master-dashboard/seo', { skeleton: false })
const NexAdmin = lazyPage(() => import('./pages/NexAdmin'), 'master-dashboard/nex', { skeleton: false })
const ServicesAdmin = lazyPage(() => import('./pages/ServicesAdmin'), 'master-dashboard/services', { skeleton: false })
const MarketAdmin = lazyPage(() => import('./pages/MarketAdmin'), 'master-dashboard/marketplace', { skeleton: false })
const SupplierPortal = lazyPage(() => import('./pages/SupplierPortal'), null, { skeleton: false })
const ResellerMarket = lazyPage(() => import('./pages/ResellerMarket'), 'wholesale', { skeleton: false })
const PartnerPortal = lazyPage(() => import('./pages/PartnerPortal'), null, { skeleton: false })
const StoreGrowthPage = lazyPage(() => import('./pages/StoreGrowth'), 'online-store/collections')
const ShopifyCallback = lazyPage(() => import('./pages/ShopifyCallback'), null)
const Orders = lazyPage(() => import('./pages/Orders'), 'orders')
const OrderDetail = lazyPage(() => import('./pages/OrderDetail'), 'orders')
const Dashboard = lazyPage(() => import('./pages/Dashboard'), 'dashboard')
const WhatsApp = lazyPage(() => import('./pages/WhatsApp'), 'whatsapp')
const Team = lazyPage(() => import('./pages/Team'), 'team')
// no skeleton: the dark Settings panel used to flash a generic skeleton before it appeared
const Settings = lazyPage(() => import('./pages/Settings'), 'settings', { skeleton: false })
const Accounts = lazyPage(() => import('./pages/Accounts'), null)
const ActivityLog = lazyPage(() => import('./pages/ActivityLog'), 'activity-log')
const DailyReport = lazyPage(() => import('./pages/DailyReport'), 'daily-report')
const ProfitLoss = lazyPage(() => import('./pages/ProfitLoss'), 'pnl')
const SupplierLedger = lazyPage(() => import('./pages/SupplierLedger'), 'ledger')
const BudgetCalculator = lazyPage(() => import('./pages/BudgetCalculator'), 'budget')
const CourierConnect = lazyPage(() => import('./pages/CourierConnect'), 'courier-connect')
const CourierDashboard = lazyPage(() => import('./pages/CourierDashboard'), 'courier-dashboard')
const CourierDetailedView = lazyPage(() => import('./pages/CourierDetailedView'), 'courier-dashboard/detailed')
const BookedOrders = lazyPage(() => import('./pages/BookedOrders'), 'courier')
const MetaConnect = lazyPage(() => import('./pages/MetaConnect'), 'meta-connect')
const MetaCallback = lazyPage(() => import('./pages/MetaCallback'), null)
const AdsAnalytics = lazyPage(() => import('./pages/AdsAnalytics'), 'ads')
const Returns = lazyPage(() => import('./pages/Returns'), 'returns')

const CF_URL = "https://neezam-erp.chmabdulsamee9.workers.dev"

// Manage Access modal ki module-checklist aur sidebar ka allMenuItems — same set, 'home'/'settings'
// dono jagah excluded (sidebar apne hisaab se alag se add karta hai, checklist unhe disable-able nahi rakhti).
const GATABLE_MODULES = [
  { id: 'dashboard', labelKey: 'nav.dashboard' },
  { id: 'orders', labelKey: 'nav.orders' },
  { id: 'courier', labelKey: 'nav.courier' },
  { id: 'returns', labelKey: 'nav.returns' },
  { id: 'products', labelKey: 'nav.products' },
  { id: 'finance-statement', labelKey: 'nav.finance-statement' },
  { id: 'ads', labelKey: 'nav.ads' },
  { id: 'pnl', labelKey: 'nav.pnl' },
  { id: 'ledger', labelKey: 'nav.ledger' },
  { id: 'budget', labelKey: 'nav.budget' },
  { id: 'suggestions', labelKey: 'nav.suggestions' },
  { id: 'courier-dashboard', labelKey: 'nav.courier-dashboard' },
  { id: 'whatsapp', labelKey: 'nav.whatsapp' },
  { id: 'store-connect', labelKey: 'nav.store-connect' },
  { id: 'online-store', labelKey: 'nav.online-store' },
  { id: 'meta-connect', labelKey: 'nav.meta-connect' },
  { id: 'courier-connect', labelKey: 'nav.courier-connect' },
]
const BATCH_SIZE = 1000
const isValidPhone = (p) => /^\d{11}$/.test(String(p || "").trim())

// selectedStoreId reload pe yaad rakhne ke liye — pehle yeh sirf React state thi, isliye
// reload par khud-ba-khud null ho jati thi aur creator/multi-store admin hamesha Master
// Dashboard pe wapas phenk diye jate the chahe woh kisi specific store ke andar page pe hon
const STORE_STORAGE_KEY = 'ne_selected_store_id'
const persistStoreId = (id) => { if (IN_POPUP) return; try { localStorage.setItem(STORE_STORAGE_KEY, id) } catch {} }
const getPersistedStoreId = () => { try { return localStorage.getItem(STORE_STORAGE_KEY) } catch { return null } }
// a notification or the app's widget opens a page of one store: /orders?store=<id>
const storeInUrl = () => { const id = new URLSearchParams(window.location.search).get('store') || ''; return /^[0-9a-f-]{36}$/.test(id) ? id : null }
const startStoreId = (ids) => { const id = storeInUrl(); if (id && ids.includes(id)) { persistStoreId(id); return id } return getPersistedStoreId() }
const clearPersistedStoreId = () => { try { localStorage.removeItem(STORE_STORAGE_KEY) } catch {} }

// Dev-monitoring frontend-infra — sirf localhost/dev build par active hota hai, production
// users ke liye koi extra network call ya overhead nahi. `monitoredFetch` baaki pages
// (BookedOrders/CourierConnect/StoreConnect waghera) apne CF worker calls wrap karne ke
// liye import kar sakte hain taake un endpoints ki timing/errors bhi dev_monitoring_log mein aayein.
export const isDevEnv = () => {
  const h = window.location.hostname;
  return h.includes("pages.dev") || h.startsWith("dev.") || h === "localhost" || h === "127.0.0.1" || import.meta.env.DEV;
};

export async function logDevMonitoring(fields) {
  if (!isDevEnv()) return
  try {
    const { data: { session } } = await supabase.auth.getSession()
    await supabase.from('dev_monitoring_log').insert({
      source: 'frontend',
      user_id: session?.user?.id || null,
      user_name: session?.user?.email || null,
      store_id: null,
      ...fields,
    })
  } catch (err) {
    console.log('Dev monitoring log error:', err.message)
  }
}

/** order counts of these stores ({ store id: counts }), in one call; the old one-by-one call is the backup */
const loadStoresStats = (ids) => storesStats((name, args) => supabase.rpc(name, args), ids, (part, why) =>
  logDevMonitoring({ source: 'frontend', action: 'stores_stats_backup', status: 'error', error_message: why || 'missing' }))

export async function monitoredFetch(url, options = {}) {
  if (!isDevEnv()) return fetch(url, options)
  const start = performance.now()
  const headers = { ...(options.headers || {}), 'X-Client-Env': 'dev' }
  try {
    const res = await fetch(url, { ...options, headers })
    logDevMonitoring({
      page_or_endpoint: url,
      action: options.method || 'GET',
      status: res.ok ? 'success' : 'error',
      error_message: res.ok ? null : `HTTP ${res.status}`,
      duration_ms: Math.round(performance.now() - start),
    })
    return res
  } catch (err) {
    logDevMonitoring({
      page_or_endpoint: url,
      action: options.method || 'GET',
      status: 'error',
      error_message: err.message,
      duration_ms: Math.round(performance.now() - start),
    })
    throw err
  }
}

const NAV_ICONS = {
  home: <svg viewBox="0 0 20 20"><path d="M3 9.5L10 3l7 6.5"/><path d="M5 8.5V17h10V8.5"/><path d="M8.5 17v-5h3v5"/></svg>,
  dashboard: <svg viewBox="0 0 20 20"><rect x="2.5" y="2.5" width="6.5" height="6.5" rx="1.5"/><rect x="11" y="2.5" width="6.5" height="6.5" rx="1.5"/><rect x="2.5" y="11" width="6.5" height="6.5" rx="1.5"/><rect x="11" y="11" width="6.5" height="6.5" rx="1.5"/></svg>,
  orders: <svg viewBox="0 0 20 20"><path d="M10 2.5 17 6.5v7L10 17.5 3 13.5v-7Z"/><path d="M3 6.5 10 10.5 17 6.5"/><path d="M10 10.5v7"/></svg>,
  courier: <svg viewBox="0 0 20 20"><rect x="2" y="6" width="9" height="7" rx="1"/><path d="M11 9h3.5L17 11.5V13h-6"/><circle cx="6" cy="15.5" r="1.6"/><circle cx="14.5" cy="15.5" r="1.6"/></svg>,
  ads: <svg viewBox="0 0 20 20"><path d="M3 17V9"/><path d="M9 17V3"/><path d="M15 17v-6"/></svg>,
  pnl: <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7"/><path d="M10 6.5v7M7.5 8.3c0-1.1 1.1-1.8 2.5-1.8s2.5.6 2.5 1.6c0 2.2-5 1-5 3.2 0 1 1.1 1.6 2.5 1.6s2.5-.7 2.5-1.8"/></svg>,
  ledger: <svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" rx="2"/><path d="M6 8h8M6 11h8M6 14h5"/></svg>,
  returns: <svg viewBox="0 0 20 20"><path d="M7 5 3 9l4 4"/><path d="M3 9h9a4 4 0 0 1 4 4v1"/></svg>,
  products: <svg viewBox="0 0 20 20"><path d="M3 3h6l8 8-6 6-8-8Z"/><circle cx="7" cy="7" r="1.3" fill="currentColor" stroke="none"/></svg>,
  budget: <svg viewBox="0 0 20 20"><rect x="2.5" y="3.5" width="15" height="13" rx="2"/><path d="M2.5 8h15M6 12h2M11 12h3"/></svg>,
  suggestions: <svg viewBox="0 0 20 20"><path d="M10 2.5a5.5 5.5 0 0 0-3 10.1V14h6v-1.4A5.5 5.5 0 0 0 10 2.5Z"/><path d="M8 17h4"/></svg>,
  'daily-report': <svg viewBox="0 0 20 20"><rect x="4" y="3" width="12" height="14.5" rx="2"/><path d="M7.5 13.5v-2M10 13.5V8M12.5 13.5v-3.5"/></svg>,
  'courier-dashboard': <svg viewBox="0 0 20 20"><rect x="2" y="9" width="7" height="6" rx="1"/><path d="M9 11h3l2 2.5V15H9"/><circle cx="5" cy="16.5" r="1.4"/><circle cx="12.5" cy="16.5" r="1.4"/><path d="M15.5 3v6M18 5.5v3.5"/></svg>,
  whatsapp: <svg viewBox="0 0 20 20"><path d="M5 17l1-3.2A6.5 6.5 0 1 1 9.5 16L5 17Z"/><path d="M7.2 8c0 2.5 2.3 4.8 4.8 4.8"/></svg>,
  'store-connect': <svg viewBox="0 0 20 20"><path d="M8 12 12 8"/><rect x="2" y="9" width="6" height="6" rx="3" transform="rotate(-45 5 12)"/><rect x="12" y="5" width="6" height="6" rx="3" transform="rotate(-45 15 8)"/></svg>,
  'online-store': <svg viewBox="0 0 20 20"><path d="M3 8.5 4 3h12l1 5.5" /><path d="M3 8.5a2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0" /><path d="M4.5 8.5V17h11V8.5" /><path d="M8 17v-4h4v4" /></svg>,
  'meta-connect': <svg viewBox="0 0 20 20"><path d="M3 17V9"/><path d="M9 17V3"/><path d="M15 17v-6"/><path d="M2 3.5h6" opacity=".6"/></svg>,
  'courier-connect': <svg viewBox="0 0 20 20"><rect x="2" y="6" width="9" height="7" rx="1"/><path d="M11 9h3.5L17 11.5V13h-6"/><circle cx="6" cy="15.5" r="1.6"/><circle cx="14.5" cy="15.5" r="1.6"/><path d="M2 3.5h6" opacity=".6"/></svg>,
  team: <svg viewBox="0 0 20 20"><circle cx="7" cy="7" r="2.6"/><circle cx="14" cy="8" r="2"/><path d="M2.5 17c.5-3 2.2-4.5 4.5-4.5s4 1.5 4.5 4.5"/><path d="M12 17c.4-2.3 1.6-3.7 3.5-3.7s2.7 1.1 3 3.2"/></svg>,
  'activity-log': <svg viewBox="0 0 20 20"><rect x="3" y="2.5" width="14" height="15" rx="2"/><path d="M6.5 7h7M6.5 10.5h7M6.5 14h4"/></svg>,
  settings: <svg viewBox="0 0 20 20"><g transform="scale(.8333)"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></g></svg>,
  inventory: <svg viewBox="0 0 20 20"><rect x="2.5" y="4" width="15" height="4" rx="1"/><rect x="3.5" y="9" width="13" height="7" rx="1"/><path d="M8 12.5h4"/></svg>,
  'dev-monitor': <svg viewBox="0 0 20 20"><rect x="2" y="3.5" width="16" height="10.5" rx="1.5"/><path d="M7 17h6M10 14v3"/><path d="M5 8l2.5 2.5L10 7l2 2 3-3"/></svg>,
  'group:sales-channels': <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7"/><path d="M3 10h14"/><path d="M10 3c2.2 2 2.2 12 0 14"/><path d="M10 3c-2.2 2-2.2 12 0 14"/></svg>,
  'group:courier-payments': <svg viewBox="0 0 20 20"><rect x="2.5" y="5" width="15" height="10.5" rx="2"/><path d="M2.5 8.5h15"/><path d="M6 12.5h3"/></svg>,
  'finance-statement': <svg viewBox="0 0 20 20"><rect x="4" y="2" width="12" height="16" rx="2"/><rect x="6" y="4.3" width="8" height="3" rx="0.5"/><circle cx="6.8" cy="11" r=".9" fill="currentColor" stroke="none"/><circle cx="10" cy="11" r=".9" fill="currentColor" stroke="none"/><circle cx="13.2" cy="11" r=".9" fill="currentColor" stroke="none"/><circle cx="6.8" cy="14.5" r=".9" fill="currentColor" stroke="none"/><circle cx="10" cy="14.5" r=".9" fill="currentColor" stroke="none"/><circle cx="13.2" cy="14.5" r=".9" fill="currentColor" stroke="none"/></svg>,
  wholesale: <svg viewBox="0 0 20 20"><path d="M3 7.5 4.5 3h11L17 7.5"/><path d="M3 7.5h14v1a2.3 2.3 0 0 1-4.6 0 2.3 2.3 0 0 1-4.8 0A2.3 2.3 0 0 1 3 8.5z"/><path d="M4.5 10.5V17h11v-6.5"/><path d="M8.5 17v-4h3v4"/></svg>,
  'nex-statement': <svg viewBox="0 0 20 20"><rect x="4" y="2" width="12" height="16" rx="2"/><rect x="6" y="4.3" width="8" height="3" rx="0.5"/><circle cx="6.8" cy="11" r=".9" fill="currentColor" stroke="none"/><circle cx="10" cy="11" r=".9" fill="currentColor" stroke="none"/><circle cx="13.2" cy="11" r=".9" fill="currentColor" stroke="none"/><circle cx="6.8" cy="14.5" r=".9" fill="currentColor" stroke="none"/><circle cx="10" cy="14.5" r=".9" fill="currentColor" stroke="none"/><circle cx="13.2" cy="14.5" r=".9" fill="currentColor" stroke="none"/></svg>,
}

// Rendered position:fixed from the trigger's rect because .ne-sidebar is overflow:hidden.
function SidebarToggleTip({ label, placement = 'right', style, onHoverChange, children }) {
  const [pos, setPos] = useState(null)
  const place = (r) => placement === 'bottom'
    ? { left: r.left + r.width / 2, top: r.bottom + 8 }
    : { left: r.right + 10, top: r.top + r.height / 2 }
  return (
    <span style={{ display: 'flex', ...style }}
      onMouseEnter={(e) => { setPos(place(e.currentTarget.getBoundingClientRect())); onHoverChange?.(true) }}
      onMouseLeave={() => { setPos(null); onHoverChange?.(false) }}>
      {children}
      {pos && (
        <span className={`ne-toggle-tip ne-toggle-tip-${placement}`} style={{ left: pos.left, top: pos.top }}>
          <span>{label}</span>
          <span className="ne-kbd" style={{ marginLeft: 4 }}>CTRL</span>
          <span className="ne-kbd">B</span>
        </span>
      )}
    </span>
  )
}

// Collapsed sidebar's single top slot: logo by default, swaps in place to the toggle icon on hover.
function CollapsedLogoToggle({ label, onExpand }) {
  const [hover, setHover] = useState(false)
  return (
    <SidebarToggleTip label={label} onHoverChange={setHover}>
      <button className="ne-collapse-btn ne-logo-toggle" onClick={onExpand} aria-label={label}>
        {hover ? <Icon name="sidebarToggle" size={18} /> : <Monogram size={22} />}
      </button>
    </SidebarToggleTip>
  )
}

// Loading skeleton (Meta Ads app jaisa) — logo/animation nahi, sirf UI ka dhancha.
// Function ka naam SplashScreen isliye wahi rakha gaya ke 6 call sites (auth/profile/store/orders gates) na badalne paren.
// Boot: only the empty frame and the top loading bar (no full-page skeleton), so the app does not
// show one skeleton for the shell and then a second one for the page. Pages show their own content as it arrives.
function SplashScreen() {
  return <div className="ne-app-shell ne-boot" aria-busy="true"><LoadingBar /></div>
}



// the phone stops getting this account's order notifications first (Android app only)
const signOutHere = async () => { await Promise.all([stopPush().catch(() => {}), turnOffWebPush().catch(() => {})]); return supabase.auth.signOut({ scope: 'local' }) }

function PendingApprovalScreen({ onSignOut, t, body }) {
  return (
    <div className="ne-app-shell" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: 'var(--ne-surface)', border: '1px solid var(--ne-border)', borderRadius: 18, padding: '2.5rem', maxWidth: 380, textAlign: 'center' }}>
        <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'center' }}><Icon name="pending" size={36} /></div>
        <h2 style={{ color: 'var(--ne-text)', margin: '0 0 8px', fontSize: 18 }}>{body ? 'eNeezam' : t('pending.title')}</h2>
        <p style={{ color: 'var(--ne-muted)', fontSize: 13, lineHeight: 1.6 }}>
          {body || t('pending.body')}
        </p>
        <button onClick={onSignOut}
          style={{ marginTop: 16, padding: '9px 20px', borderRadius: 10, border: '1px solid var(--ne-border)', background: 'transparent', color: 'var(--ne-muted)', fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Icon name="logout" size={13} /> {t('action.logout')}
        </button>
      </div>
    </div>
  )
}

// Which Neezi level a plan unlocks — same rule as the worker's tierOf() (shared/growth-core.js)
const NEEZI_LEVELS = { essential: 'Neezi Essential: store launch, product writer', grow: 'Neezi Grow: + AI banners and product photos', advance: 'Neezi Advance: + AI banners and product photos' }
function neeziLevelOf(planName) {
  const n = String(planName || '').toLowerCase()
  if (/advance|diamond|platinum|enterprise/.test(n)) return 'advance'
  if (/grow|gold|silver|pro/.test(n)) return 'grow'
  return 'essential'
}

function MasterDashboard({ allStores, pendingProfiles, onApprove, onEnterStore, onSignOut, userEmail, cfUrl, onDataChanged, allPlansList, onDenyOrDelete, allAddonsList, t, session, logActivity }) {
  const navigate = useNavigate()
  // 2026-12-12 redesign: tabs (brands, partners, suppliers, resellers, approvals, tools, settings), search, phone layout
  const [mTab, setMTab] = useState(pendingProfiles.length ? 'approvals' : 'brands')
  const [brandQ, setBrandQ] = useState('')
  // Brands list order: newest first by default, or the stores getting orders first; pinned stores always on top (this browser)
  const [brandSort, setBrandSort] = useState(() => { try { return localStorage.getItem('ne_master_sort') || 'new' } catch { return 'new' } })
  const [pinnedStores, setPinnedStores] = useState(() => { try { const v = JSON.parse(localStorage.getItem('ne_master_pins') || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } })
  const changeBrandSort = (v) => { setBrandSort(v); try { localStorage.setItem('ne_master_sort', v) } catch { /* private mode */ } }
  const togglePin = (id) => setPinnedStores((list) => {
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    try { localStorage.setItem('ne_master_pins', JSON.stringify(next)) } catch { /* private mode */ }
    return next
  })
  const accounts = useMasterAccounts(cfUrl)
  // Neezi Ads / CS Support requests and direct transfers that wait for eNeezam (Master Dashboard > Services)
  const [svcWaiting, setSvcWaiting] = useState(null)
  useEffect(() => {
    let alive = true
    svcApi('admin/waiting').then((d) => { if (alive && !d.error) setSvcWaiting(d.requests + d.payments) })
    return () => { alive = false }
  }, [])
  const mNarrow = useIsNarrow()
  const [editingAdmin, setEditingAdmin] = useState(null)
  const [editingStore, setEditingStore] = useState(null)
  const [editStoreName, setEditStoreName] = useState('')
  const [editFullName, setEditFullName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editNewPassword, setEditNewPassword] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState('')
  const [editPasswordSuccess, setEditPasswordSuccess] = useState(false)
  // Creator ka add-on override, approve se pehle — profileId -> array of selected addon-ids
  const [addonOverrides, setAddonOverrides] = useState({})
  const [planOverrides, setPlanOverrides] = useState({})
  const [deleteConfirmId, setDeleteConfirmId] = useState(null)
  // Har store ka latest approved store_subscriptions row — eneezam_id se keyed (store_subscriptions.store_id
  // eneezam_id TEXT hai, stores.id uuid nahi) — quota indicator ke liye.
  const [subsByEneezamId, setSubsByEneezamId] = useState({})
  const refreshSubsMap = async () => {
    const eneezamIds = allStores.map((s) => s.eneezam_id).filter(Boolean)
    if (eneezamIds.length === 0) { setSubsByEneezamId({}); return }
    const { data } = await supabase
      .from('store_subscriptions')
      .select('store_id, monthly_order_limit, quota_consumed_count, approved_at, plan_id, plans(name)')
      .in('store_id', eneezamIds)
      .eq('status', 'approved')
      .order('approved_at', { ascending: false })
    const map = {}
    ;(data || []).forEach((row) => { if (!map[row.store_id]) map[row.store_id] = row })
    setSubsByEneezamId(map)
  }
  useEffect(() => { refreshSubsMap() }, [allStores])
  const [accessModalStore, setAccessModalStore] = useState(null)
  const [accessDisabledIds, setAccessDisabledIds] = useState([])
  const [accessMonthlyLimit, setAccessMonthlyLimit] = useState('')
  const [accessReminderEnabled, setAccessReminderEnabled] = useState(false)
  const [accessReminderMessage, setAccessReminderMessage] = useState('')
  const [accessExistingSubId, setAccessExistingSubId] = useState(null)
  const [accessPlanId, setAccessPlanId] = useState('')
  const [accessPrevMonthlyLimit, setAccessPrevMonthlyLimit] = useState('')
  const [accessSaving, setAccessSaving] = useState(false)
  const [accessError, setAccessError] = useState('')
  const [showActivityLog, setShowActivityLog] = useState(false)
  const [showManualAddForm, setShowManualAddForm] = useState(false)
  const [manualStore, setManualStore] = useState({ store_name: '', shopify_url: '', owner_email: '', owner_password: '', owner_full_name: '', owner_phone: '' })
  const [manualStoreSaving, setManualStoreSaving] = useState(false)
  const [manualStoreError, setManualStoreError] = useState('')
  const [manualStoreSuccess, setManualStoreSuccess] = useState(false)

  // Creator-level Gemini API keys — multi-key pool (gemini_api_keys table), koi bhi
  // active key store-side AI-fallback ke liye use ho sakti hai (future task)
  const [geminiKeys, setGeminiKeys] = useState([])
  const [geminiKeysLoading, setGeminiKeysLoading] = useState(true)
  const [newKeyLabel, setNewKeyLabel] = useState('')
  const [newKeyValue, setNewKeyValue] = useState('')
  const [addKeySaving, setAddKeySaving] = useState(false)
  const [addKeyError, setAddKeyError] = useState('')
  const [keyTestState, setKeyTestState] = useState({}) // { [id]: 'testing' | 'ok' | 'fail' }
  const [keyTestError, setKeyTestError] = useState({}) // { [id]: message }
  const [keyRemoveSaving, setKeyRemoveSaving] = useState(null)

  const loadGeminiKeys = async () => {
    setGeminiKeysLoading(true)
    const { data } = await supabase.from('gemini_api_keys').select('*').order('created_at')
    setGeminiKeys(data || [])
    setGeminiKeysLoading(false)
  }

  useEffect(() => { loadGeminiKeys() }, [])

  const maskKey = (key) => (key.length > 8 ? `${key.slice(0, 4)}••••••${key.slice(-4)}` : '••••••')

  const handleAddGeminiKey = async () => {
    setAddKeyError('')
    if (!newKeyValue.trim()) { setAddKeyError('API key required hai'); return }
    setAddKeySaving(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch(`${cfUrl}/gemini-key-verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ api_key: newKeyValue.trim() }),
      })
      const data = await res.json()
      if (!data.success) {
        setAddKeyError(data.error || t('master.geminiKeyInvalid'))
        setAddKeySaving(false)
        return
      }
      const { error } = await supabase.from('gemini_api_keys').insert({
        label: newKeyLabel.trim() || `Key ${geminiKeys.length + 1}`,
        api_key: newKeyValue.trim(),
        is_active: true,
      })
      if (error) { setAddKeyError(error.message); setAddKeySaving(false); return }
      setNewKeyLabel('')
      setNewKeyValue('')
      loadGeminiKeys()
    } catch (err) {
      setAddKeyError(err.message)
    }
    setAddKeySaving(false)
  }

  const handleToggleGeminiKeyActive = async (row) => {
    await supabase.from('gemini_api_keys').update({ is_active: !row.is_active }).eq('id', row.id)
    loadGeminiKeys()
  }

  const handleUpdateGeminiKeyLabel = async (row, label) => {
    if (label === row.label) return
    await supabase.from('gemini_api_keys').update({ label }).eq('id', row.id)
    loadGeminiKeys()
  }

  const handleRemoveGeminiKey = async (row) => {
    if (!confirm(`"${row.label}" ko remove karna hai?`)) return
    setKeyRemoveSaving(row.id)
    await supabase.from('gemini_api_keys').delete().eq('id', row.id)
    setKeyRemoveSaving(null)
    loadGeminiKeys()
  }

  const handleTestGeminiKey = async (row) => {
    setKeyTestState((prev) => ({ ...prev, [row.id]: 'testing' }))
    setKeyTestError((prev) => ({ ...prev, [row.id]: '' }))
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch(`${cfUrl}/gemini-key-test-existing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ key_id: row.id }),
      })
      const data = await res.json()
      if (data.success) {
        setKeyTestState((prev) => ({ ...prev, [row.id]: 'ok' }))
      } else {
        setKeyTestState((prev) => ({ ...prev, [row.id]: 'fail' }))
        setKeyTestError((prev) => ({ ...prev, [row.id]: data.error || '' }))
      }
    } catch (err) {
      setKeyTestState((prev) => ({ ...prev, [row.id]: 'fail' }))
      setKeyTestError((prev) => ({ ...prev, [row.id]: err.message }))
    }
  }

  const toggleOverrideAddon = (profileId, addonId, defaultIds) => {
    setAddonOverrides((prev) => {
      const current = prev[profileId] ?? defaultIds
      const next = current.includes(addonId) ? current.filter((x) => x !== addonId) : [...current, addonId]
      return { ...prev, [profileId]: next }
    })
  }

  const statCard = (value, label, color, softBg) => (
    <div style={{ flex: 1, background: softBg, borderRadius: 10, padding: '8px 4px', textAlign: 'center' }}>
      <div style={{ fontSize: 16, fontWeight: 700, color }}>{value}</div>
      <div style={{ fontSize: 9, color: 'var(--ne-muted)', marginTop: 2 }}>{label}</div>
    </div>
  )

  const inputStyle = {
    width: '100%', padding: '9px 12px', borderRadius: 9, border: '1px solid var(--ne-border)',
    background: 'var(--ne-bg)', color: 'var(--ne-text)', fontSize: 13, boxSizing: 'border-box', marginBottom: 10,
  }

  const handleCreateManualStore = async () => {
    setManualStoreError(''); setManualStoreSuccess(false)
    if (!manualStore.store_name || !manualStore.owner_email || !manualStore.owner_password) {
      setManualStoreError('Store name, owner email, aur password required hain'); return
    }
    setManualStoreSaving(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch(`${cfUrl}/create-manual-store`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify(manualStore),
      })
      const data = await res.json()
      if (data.error) { setManualStoreError(data.error); setManualStoreSaving(false); return }
      setManualStoreSuccess(true)
      setManualStore({ store_name: '', shopify_url: '', owner_email: '', owner_password: '', owner_full_name: '', owner_phone: '' })
      onDataChanged()
    } catch (err) {
      setManualStoreError(err.message)
    }
    setManualStoreSaving(false)
  }

  const openEditAdmin = (admin, store) => {
    setEditingAdmin(admin)
    setEditingStore(store || null)
    setEditStoreName(store?.store_name || '')
    setEditFullName(admin.full_name || '')
    setEditPhone(admin.phone || '')
    setEditEmail(admin.email || '')
    setEditNewPassword('')
    setEditError('')
    setEditPasswordSuccess(false)
  }
  const DEFAULT_REMINDER_MESSAGE = 'Aapki subscription payment pending hai — meherbani karke jald payment complete karein taake service bila rukawat jari rahe.'

  const openManageAccess = async (store) => {
    setAccessModalStore(store)
    setAccessDisabledIds([])
    setAccessMonthlyLimit('')
    setAccessPrevMonthlyLimit('')
    setAccessReminderEnabled(false)
    setAccessReminderMessage('')
    setAccessExistingSubId(null)
    setAccessPlanId('')
    setAccessError('')
    const { data: sub } = await supabase
      .from('store_subscriptions')
      .select('*')
      .eq('store_id', store.eneezam_id)
      .eq('status', 'approved')
      .order('approved_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (sub) {
      setAccessExistingSubId(sub.id)
      setAccessPlanId(sub.plan_id || '')
      setAccessDisabledIds(Array.isArray(sub.disabled_modules) ? sub.disabled_modules : [])
      setAccessMonthlyLimit(sub.monthly_order_limit == null ? '' : String(sub.monthly_order_limit))
      setAccessPrevMonthlyLimit(sub.monthly_order_limit == null ? '' : String(sub.monthly_order_limit))
      setAccessReminderEnabled(!!sub.reminder_enabled)
      setAccessReminderMessage(sub.reminder_message || '')
    }
  }

  const toggleAccessModule = (moduleId) => {
    setAccessDisabledIds((prev) => prev.includes(moduleId) ? prev.filter((id) => id !== moduleId) : [...prev, moduleId])
  }

  const handleSaveAccess = async () => {
    setAccessSaving(true)
    setAccessError('')
    const newLimitValue = accessMonthlyLimit === '' ? null : Number(accessMonthlyLimit)
    const payload = {
      ...(accessPlanId ? { plan_id: accessPlanId } : {}),
      disabled_modules: accessDisabledIds,
      monthly_order_limit: newLimitValue,
      reminder_enabled: accessReminderEnabled,
      reminder_message: accessReminderMessage.trim() || DEFAULT_REMINDER_MESSAGE,
      status: 'approved',
      approved_at: new Date().toISOString(),
      approved_by: session.user.id,
    }
    let error
    if (accessExistingSubId) {
      ({ error } = await supabase.from('store_subscriptions').update(payload).eq('id', accessExistingSubId))
    } else {
      ({ error } = await supabase.from('store_subscriptions').insert({ store_id: accessModalStore.eneezam_id, ...payload }))
    }
    setAccessSaving(false)
    if (error) {
      setAccessError(error.message)
      return
    }
    // Limit badha/Unlimited kiya ho to pehle se quota_hidden pade hue orders ko reveal karo
    const prevNum = accessPrevMonthlyLimit === '' ? null : Number(accessPrevMonthlyLimit)
    const limitIncreased = newLimitValue === null && prevNum !== null
      ? true
      : (newLimitValue !== null && prevNum !== null && newLimitValue > prevNum)
    if (limitIncreased) {
      fetch(`${cfUrl}/apply-quota-reveal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ eneezam_id: accessModalStore.eneezam_id }),
      }).catch(() => {})
    }
    refreshSubsMap()
    setAccessModalStore(null)
    logActivity(accessModalStore.id, 'access_modified', { plan_id: accessPlanId || null, disabled_modules: accessDisabledIds, monthly_order_limit: newLimitValue, reminder_enabled: accessReminderEnabled })
  }

  const closeEditAdmin = () => { setEditingAdmin(null); setEditingStore(null); setEditError(''); setEditPasswordSuccess(false) }

  const saveAdminProfile = async (e) => {
    e.preventDefault()
    setEditError('')
    if (!editFullName.trim() || !editEmail.trim()) { setEditError(t('master.nameEmailRequired')); return }
    if (!editStoreName.trim()) { setEditError('Brand name khali nahi ho sakta'); return }
    if (!isValidPhone(editPhone)) { setEditError(t('master.phoneError')); return }
    setEditSaving(true)
    const { error } = await supabase.from('profiles').update({
      full_name: editFullName.trim(), phone: editPhone.trim(), email: editEmail.trim(),
    }).eq('id', editingAdmin.id)
    if (error) { setEditSaving(false); setEditError(error.message); return }
    if (editingStore && editStoreName.trim() !== editingStore.store_name) {
      const { error: storeError } = await supabase.from('stores').update({
        store_name: editStoreName.trim(),
      }).eq('id', editingStore.id)
      if (storeError) { setEditSaving(false); setEditError(storeError.message); return }
    }
    setEditSaving(false)
    closeEditAdmin()
    onDataChanged?.()
  }

  const resetAdminPassword = async () => {
    setEditError(''); setEditPasswordSuccess(false)
    if (!editNewPassword || editNewPassword.length < 6) { setEditError(t('master.passwordMinError')); return }
    setEditSaving(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch(`${cfUrl}/update-user-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ target_user_id: editingAdmin.id, new_password: editNewPassword }),
      })
      const data = await res.json()
      if (data.error) { setEditError(data.error); setEditSaving(false); return }
      setEditNewPassword('')
      setEditPasswordSuccess(true)
    } catch (err) {
      setEditError(err.message)
    }
    setEditSaving(false)
  }

  const TABS = [
    { key: 'brands', label: 'Brands', icon: 'store', count: allStores.length },
    { key: 'partner', label: 'Partners', icon: 'team', count: Array.isArray(accounts.partner) ? accounts.partner.length : null },
    { key: 'supplier', label: 'Suppliers', icon: 'package', count: Array.isArray(accounts.supplier) ? accounts.supplier.length : null },
    { key: 'reseller', label: 'Resellers', icon: 'shop', count: Array.isArray(accounts.reseller) ? accounts.reseller.length : null },
    { key: 'approvals', label: 'Approvals', icon: 'pending', count: pendingProfiles.length, alert: pendingProfiles.length > 0 },
    { key: 'tools', label: 'Tools', icon: 'layout' },
    { key: 'settings', label: 'Settings', icon: 'settings' },
  ]
  const brandMatches = brandQ.trim()
    ? allStores.filter((s) => [s.store_name, s.eneezam_id, s.shopify_url, s.admin?.email, s.admin?.full_name, s.admin?.phone].some((v) => String(v || '').toLowerCase().includes(brandQ.trim().toLowerCase())))
    : allStores
  const added = (s) => Date.parse(s.created_at || '') || 0
  const activity = (s) => [Number(s.today_count) || 0, Number(s.yesterday_count) || 0, Number(s.lifetime_count) || 0]
  const byActivity = (a, b) => { const x = activity(a), y = activity(b); return (y[0] - x[0]) || (y[1] - x[1]) || (y[2] - x[2]) || (added(b) - added(a)) }
  const brandCompare = brandSort === 'active' ? byActivity
    : brandSort === 'old' ? (a, b) => added(a) - added(b)
      : brandSort === 'name' ? (a, b) => String(a.store_name || '').localeCompare(String(b.store_name || ''))
        : (a, b) => added(b) - added(a)
  const brandRows = [
    ...pinnedStores.map((id) => brandMatches.find((s) => s.id === id)).filter(Boolean),
    ...brandMatches.filter((s) => !pinnedStores.includes(s.id)).sort(brandCompare),
  ]
  const pad = mNarrow ? '12px' : '20px'
  return (
    <div className="ne-app-shell ne-master" style={{ height: '100%', overflow: 'auto' }}>
      <div style={{ position: 'sticky', top: 0, zIndex: 5, background: 'var(--ne-bg)', borderBottom: '1px solid var(--ne-border)', padding: `12px ${pad}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Monogram size={24} />
            <Wordmark size={18} />
            <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--ne-text)' }}>{t('master.headerSuffix')}</span>
          </div>
          {!mNarrow && <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ne-muted)' }}>{t('master.headerSubtitle')}</p>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {!mNarrow && <span style={{ fontSize: 12, color: 'var(--ne-muted)' }}>{userEmail}</span>}
          <button onClick={onSignOut}
            style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--ne-border)', background: 'transparent', color: '#F26D6D', fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Icon name="logout" size={13} /> {t('action.logout')}
          </button>
        </div>
      </div>

      <div style={{ padding: pad, display: 'grid', gap: 14, maxWidth: 1400, margin: '0 auto' }}>
        <div style={{ display: 'grid', gap: 8, gridTemplateColumns: mNarrow ? 'repeat(2, minmax(0,1fr))' : 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <StatTile icon="store" label="Brands" value={allStores.length} onClick={() => setMTab('brands')} />
          <StatTile icon="team" label="Partners" value={Array.isArray(accounts.partner) ? accounts.partner.length : null} color="var(--ne-success)" onClick={() => setMTab('partner')} />
          <StatTile icon="package" label="Suppliers" value={Array.isArray(accounts.supplier) ? accounts.supplier.length : null} color="#A855F7" onClick={() => setMTab('supplier')} />
          <StatTile icon="shop" label="Resellers" value={Array.isArray(accounts.reseller) ? accounts.reseller.length : null} color="#0EA5E9" onClick={() => setMTab('reseller')} />
          <StatTile icon="pending" label="Approval baaqi" value={pendingProfiles.length} color={pendingProfiles.length ? 'var(--ne-warning)' : 'var(--ne-muted)'} onClick={() => setMTab('approvals')} />
          <StatTile icon="megaphone" label="Service requests" value={svcWaiting} color={svcWaiting ? 'var(--ne-warning)' : 'var(--ne-muted)'} onClick={() => navigate('/master-dashboard/services')} />
        </div>

        <MasterTabs tabs={TABS} active={mTab} onChange={setMTab} />

        {mTab === 'brands' && (
          <div style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: '1 1 240px' }}>
                <span style={{ position: 'absolute', left: 10, top: 9, color: 'var(--ne-muted)' }}><Icon name="search" size={14} /></span>
                <input style={{ ...mInput, paddingLeft: 32 }} placeholder="Brand, eNeezam ID, owner, email, phone dhoondein" value={brandQ} onChange={(e) => setBrandQ(e.target.value)} />
              </div>
              <select value={brandSort} onChange={(e) => changeBrandSort(e.target.value)} aria-label="Brands order" style={{ ...mInput, width: 'auto', flex: '0 0 auto' }}>
                <option value="new">Nayi pehle (date added)</option>
                <option value="active">Active pehle (orders)</option>
                <option value="old">Purani pehle</option>
                <option value="name">Naam (A-Z)</option>
              </select>
              <button onClick={() => setShowManualAddForm(v => !v)} style={mBtn(showManualAddForm)}><Icon name="plus" size={13} /> Manual store add</button>
            </div>
        {showManualAddForm && (
          <div style={{ background: 'var(--ne-surface-2)', border: '1px solid var(--ne-border)', borderRadius: 14, padding: 16, marginBottom: 20, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
            <input placeholder="Store Name" value={manualStore.store_name} onChange={e => setManualStore(s => ({ ...s, store_name: e.target.value }))} style={inputStyle} />
            <input placeholder="Shopify URL (optional)" value={manualStore.shopify_url} onChange={e => setManualStore(s => ({ ...s, shopify_url: e.target.value }))} style={inputStyle} />
            <input placeholder="Owner Email" value={manualStore.owner_email} onChange={e => setManualStore(s => ({ ...s, owner_email: e.target.value }))} style={inputStyle} />
            <input placeholder="Owner Password" type="password" value={manualStore.owner_password} onChange={e => setManualStore(s => ({ ...s, owner_password: e.target.value }))} style={inputStyle} />
            <input placeholder="Owner Full Name" value={manualStore.owner_full_name} onChange={e => setManualStore(s => ({ ...s, owner_full_name: e.target.value }))} style={inputStyle} />
            <input placeholder="Owner Phone" value={manualStore.owner_phone} onChange={e => setManualStore(s => ({ ...s, owner_phone: e.target.value }))} style={inputStyle} />
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 10, alignItems: 'center' }}>
              <button onClick={handleCreateManualStore} disabled={manualStoreSaving}
                style={{ padding: '10px 20px', background: manualStoreSaving ? 'var(--ne-border)' : 'var(--ne-accent)', color: '#fff', border: 'none', borderRadius: 9, fontWeight: 700, cursor: manualStoreSaving ? 'default' : 'pointer' }}>
                {manualStoreSaving ? 'Creating...' : 'Create Store'}
              </button>
              {manualStoreError && <span style={{ color: 'var(--ne-danger)', fontSize: 12 }}>{manualStoreError}</span>}
              {manualStoreSuccess && <span style={{ color: 'var(--ne-success)', fontSize: 12 }}>Store created!</span>}
            </div>
          </div>
        )}
            {brandQ && <div style={mMuted}>{brandRows.length} / {allStores.length} brands</div>}
            <div style={{ display: 'grid', gap: 10, gridTemplateColumns: mNarrow ? '1fr' : 'repeat(auto-fill, minmax(290px, 1fr))' }}>
              {brandRows.map(s => (
            <div key={s.id} style={{ background: 'var(--ne-surface-2)', border: `1px solid ${pinnedStores.includes(s.id) ? 'var(--ne-accent)' : 'var(--ne-border)'}`, borderRadius: 14, padding: '16px', display: 'flex', flexDirection: 'column', gap: 10, boxShadow: '0 2px 8px rgba(0,0,0,.18)' }}>
              <div style={{ position: 'relative', paddingRight: 34 }}>
                <button type="button" onClick={() => togglePin(s.id)} aria-pressed={pinnedStores.includes(s.id)} title={pinnedStores.includes(s.id) ? 'Unpin' : 'Pin: hamesha upar'}
                  style={{ position: 'absolute', right: 0, top: 0, width: 28, height: 28, borderRadius: 8, border: '1px solid var(--ne-border)', background: pinnedStores.includes(s.id) ? 'var(--ne-accent)' : 'transparent', color: pinnedStores.includes(s.id) ? '#fff' : 'var(--ne-muted)', cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
                  <Icon name="pin" size={13} />
                </button>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{s.store_name}</div>
                <div style={{ fontSize: 11, color: 'var(--ne-accent)', fontWeight: 600 }}>{s.eneezam_id || '—'}</div>
                <div style={{ fontSize: 12, color: 'var(--ne-muted)' }}>{s.shopify_url || t('common.shopifyNotConnected')}</div>
                {s.created_at && <div style={{ fontSize: 10.5, color: 'var(--ne-muted-2)' }}>Added {new Date(s.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</div>}
              </div>

              {s.admin && (
                <div style={{ background: 'var(--ne-surface)', border: '1px solid var(--ne-border)', borderRadius: 10, padding: '8px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ne-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.admin.full_name || '—'}</div>
                    <div style={{ fontSize: 10.5, color: 'var(--ne-muted-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.admin.email} · {s.admin.phone || t('common.noPhone')}</div>
                  </div>
                  <button onClick={() => openEditAdmin(s.admin, s)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--ne-accent)', cursor: 'pointer', fontSize: 11, fontWeight: 600, flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Icon name="edit" size={11} /> {t('master.editAdmin')}
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', gap: 6 }}>
                {statCard(s.today_count ?? '—', t('master.today'), 'var(--ne-success)', 'var(--ne-success-soft)')}
                {statCard(s.yesterday_count ?? '—', t('master.yesterday'), 'var(--ne-accent)', 'var(--ne-accent-soft)')}
                {statCard(s.approved_count ?? '—', t('master.approvedStat'), 'var(--ne-warning)', 'var(--ne-warning-soft)')}
                {statCard(s.lifetime_count ?? '—', t('master.lifetime'), '#A855F7', 'rgba(168,85,247,.15)')}
              </div>
              {s.eneezam_id && subsByEneezamId[s.eneezam_id] && (
                <div style={{ fontSize: 11, color: 'var(--ne-muted)' }}>
                  <b style={{ color: 'var(--ne-text)' }}>{subsByEneezamId[s.eneezam_id].plans?.name || 'No plan'}</b> · {NEEZI_LEVELS[neeziLevelOf(subsByEneezamId[s.eneezam_id].plans?.name)].split(':')[0]} ·{' '}
                  {Number(subsByEneezamId[s.eneezam_id].quota_consumed_count) || 0} / {subsByEneezamId[s.eneezam_id].monthly_order_limit ?? t('master.unlimited')} {t('master.quotaUsedLabel')}
                </div>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => onEnterStore(s)}
                  style={{ flex: 1, padding: '9px', borderRadius: 10, border: 'none', background: 'var(--ne-grad)', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                  → {t('master.enter')}
                </button>
                <button onClick={() => openManageAccess(s)}
                  style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid var(--ne-border)', background: 'transparent', color: 'var(--ne-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Icon name="key" size={13} /> {t('master.manageAccess')}
                </button>
                <button onClick={() => setDeleteConfirmId(s.id)}
                  style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid var(--ne-danger)', background: 'transparent', color: 'var(--ne-danger)', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}>
                  <Icon name="trash" size={13} />
                </button>
              </div>
            </div>
              ))}
              {brandRows.length === 0 && <div style={{ color: 'var(--ne-muted)', fontSize: 13 }}>{allStores.length ? 'Kuch nahi mila.' : t('master.noBrands')}</div>}
            </div>
          </div>
        )}

        {(mTab === 'partner' || mTab === 'supplier' || mTab === 'reseller') && <AccountsTab kind={mTab} list={accounts[mTab]} cfUrl={cfUrl} navigate={navigate} />}

        {mTab === 'approvals' && (
          pendingProfiles.length === 0 ? <div style={mMuted}>Koi approval baaqi nahi.</div> : (
            <div style={{ display: 'grid', gap: 8 }}>
              {pendingProfiles.map(p => {
                const defaultAddonIds = p.subscription?.selected_addon_ids || []
                const currentAddonIds = addonOverrides[p.id] ?? defaultAddonIds
                const currentPlanId = planOverrides[p.id] ?? p.subscription?.plan_id
                return (
                  <div key={p.id} style={{ background: 'var(--ne-surface-2)', border: '1px solid var(--ne-border)', borderRadius: 12, padding: '12px 16px', boxShadow: '0 2px 8px rgba(0,0,0,.18)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{p.full_name || '—'} {p.storeName && <span style={{ color: 'var(--ne-muted)', fontWeight: 400 }}>· {p.storeName}</span>}</div>
                        <div style={{ fontSize: 12, color: 'var(--ne-muted)' }}>{p.email} · {p.phone || t('common.noPhone')} · {p.role}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button onClick={() => onApprove(p.id, p.subscription?.id, currentAddonIds, currentPlanId, p.eneezamId)}
                          style={{ padding: '7px 16px', borderRadius: 8, border: 'none', background: 'var(--ne-grad)', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Icon name="check" size={12} /> {t('master.approve')}
                        </button>
                        <button onClick={() => { if (confirm(t('master.denyConfirm'))) onDenyOrDelete(p.storeId) }}
                          style={{ padding: '7px 16px', borderRadius: 8, border: '1px solid var(--ne-danger)', background: 'transparent', color: 'var(--ne-danger)', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Icon name="close" size={12} /> {t('master.deny')}
                        </button>
                      </div>
                    </div>

                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--ne-border)' }}>
                      <div style={{ fontSize: 12, color: 'var(--ne-muted)', marginBottom: 6 }}>Plan (dropdown se select/override karo):</div>
                      <select value={currentPlanId || ''} onChange={(e) => setPlanOverrides(prev => ({ ...prev, [p.id]: e.target.value }))}
                        style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid var(--ne-border)', background: 'var(--ne-bg)', color: 'var(--ne-text)', fontSize: 12, marginBottom: 8 }}>
                        <option value="">{t('master.choosePlanPlaceholder')}</option>
                        {allPlansList.filter((pl) => pl.monthly_price != null || pl.id === currentPlanId).map((pl) => (
                          <option key={pl.id} value={pl.id}>{pl.monthly_price != null ? `${pl.name} (Rs. ${Number(pl.monthly_price).toLocaleString()} / month)` : `${pl.name} (old plan)`}</option>
                        ))}
                      </select>
                      {allAddonsList.length > 0 && (
                        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ fontSize: 11, color: 'var(--ne-muted)' }}>{t('master.addonsLabel')}</div>
                          {allAddonsList.map((a) => (
                            <label key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                              <input type="checkbox" checked={currentAddonIds.includes(a.id)} onChange={() => toggleOverrideAddon(p.id, a.id, defaultAddonIds)} style={{ accentColor: '#5C7CFA' }} />
                              {a.name} <span style={{ color: 'var(--ne-muted)' }}>(Rs. {Number(a.monthly_price).toLocaleString()}/mo)</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        )}

        {mTab === 'tools' && (
          <ToolsGrid navigate={navigate} extra={(
            <div style={{ display: 'grid', gap: 8 }}>
              <div><button onClick={() => setShowActivityLog((v) => !v)} style={mBtn(showActivityLog)}><Icon name="activity-log" size={13} /> {showActivityLog ? t('master.hideActivityLog') : t('master.viewActivityLog')}</button></div>
              {showActivityLog && <ActivityLog allStoresList={allStores} />}
            </div>
          )} />
        )}

        {mTab === 'settings' && (
          <div style={{ ...mCard, display: 'grid', gap: 12 }}>
            <div>
              <b style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}><Icon name="key" size={14} /> {t('master.geminiKeysLabel')} ({geminiKeys.length})</b>
              <div style={{ ...mMuted, fontSize: 11.5 }}>Neezi aur baqi AI features yeh keys istemal karte hain. Nayi key pehle check hoti hai, phir save.</div>
            </div>
          <div style={{ background: 'var(--ne-surface-2)', border: '1px solid var(--ne-border)', borderRadius: 12, padding: 12, marginBottom: 0, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
            <input placeholder={t('master.geminiKeyLabelPlaceholder')} value={newKeyLabel} onChange={e => setNewKeyLabel(e.target.value)} style={inputStyle} />
            <input type="password" placeholder={t('master.geminiKeyPlaceholder')} value={newKeyValue} onChange={e => setNewKeyValue(e.target.value)} style={inputStyle} />
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 10, alignItems: 'center' }}>
              <button onClick={handleAddGeminiKey} disabled={addKeySaving}
                style={{ padding: '10px 20px', background: addKeySaving ? 'var(--ne-border)' : 'var(--ne-accent)', color: '#fff', border: 'none', borderRadius: 9, fontWeight: 700, cursor: addKeySaving ? 'default' : 'pointer' }}>
                {addKeySaving ? t('master.geminiKeyVerifying') : t('master.geminiKeyAdd')}
              </button>
              {addKeyError && <span style={{ color: 'var(--ne-danger)', fontSize: 12 }}>{addKeyError}</span>}
            </div>
          </div>

          {geminiKeysLoading ? (
            <p style={{ color: 'var(--ne-muted)', fontSize: 13 }}>{t('master.geminiKeyLoading')}</p>
          ) : geminiKeys.length === 0 ? (
            <p style={{ color: 'var(--ne-muted)', fontSize: 13 }}>{t('master.geminiKeyNoneYet')}</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {geminiKeys.map((row) => (
                <div key={row.id} style={{ background: 'var(--ne-surface-2)', border: '1px solid var(--ne-border)', borderRadius: 12, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <input defaultValue={row.label} onBlur={e => handleUpdateGeminiKeyLabel(row, e.target.value)}
                    style={{ flex: '1 1 160px', minWidth: 140, padding: '6px 9px', borderRadius: 7, border: '1px solid var(--ne-border)', background: 'var(--ne-bg)', color: 'var(--ne-text)', fontSize: 12.5, fontWeight: 600 }} />
                  <span style={{ fontSize: 12, color: 'var(--ne-muted)', fontFamily: 'monospace' }}>{maskKey(row.api_key)}</span>
                  <button onClick={() => handleToggleGeminiKeyActive(row)}
                    title={row.is_active ? t('master.geminiKeyActive') : t('master.geminiKeyInactive')}
                    style={{ width: 34, height: 18, borderRadius: 10, border: 'none', cursor: 'pointer', position: 'relative', background: row.is_active ? 'var(--ne-success)' : 'var(--ne-border)', flexShrink: 0 }}>
                    <span style={{ position: 'absolute', top: 2, left: row.is_active ? 17 : 2, width: 14, height: 14, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
                  </button>
                  <button onClick={() => handleTestGeminiKey(row)} disabled={keyTestState[row.id] === 'testing'}
                    style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--ne-border)', background: 'transparent', color: 'var(--ne-text)', fontSize: 11.5, fontWeight: 600, cursor: keyTestState[row.id] === 'testing' ? 'default' : 'pointer' }}>
                    {keyTestState[row.id] === 'testing' ? t('master.geminiKeyTesting') : t('master.geminiKeyTest')}
                  </button>
                  {keyTestState[row.id] === 'ok' && <span style={{ fontSize: 11.5, color: 'var(--ne-success)', fontWeight: 600 }}>{t('master.geminiKeyTestOk')}</span>}
                  {keyTestState[row.id] === 'fail' && <span style={{ fontSize: 11.5, color: 'var(--ne-danger)', fontWeight: 600 }}>{t('master.geminiKeyTestFail')}{keyTestError[row.id] ? `: ${keyTestError[row.id]}` : ''}</span>}
                  <button onClick={() => handleRemoveGeminiKey(row)} disabled={keyRemoveSaving === row.id}
                    style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--ne-danger)', background: 'transparent', color: 'var(--ne-danger)', fontSize: 11.5, fontWeight: 600, cursor: keyRemoveSaving === row.id ? 'default' : 'pointer', marginLeft: 'auto' }}>
                    {t('master.geminiKeyRemove')}
                  </button>
                </div>
              ))}
            </div>
          )}
          </div>
        )}
      </div>

      {deleteConfirmId && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000000 }}>
          <div style={{ background: 'var(--ne-surface-2)', border: '1px solid var(--ne-border)', borderRadius: 16, width: 380, maxWidth: '92vw', padding: '20px' }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 15, color: 'var(--ne-danger)', display: 'flex', alignItems: 'center', gap: 6 }}><Icon name="warning" size={14} /> {t('master.deleteTitle')}</h3>
            <p style={{ fontSize: 13, color: 'var(--ne-muted)', margin: '0 0 18px', lineHeight: 1.5 }}>
              {t('master.deleteBody')}
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setDeleteConfirmId(null)}
                style={{ flex: 1, padding: '10px', borderRadius: 9, border: '1px solid var(--ne-border)', background: 'transparent', color: 'var(--ne-text)', fontSize: 13, cursor: 'pointer' }}>
                {t('action.cancel')}
              </button>
              <button onClick={() => { onDenyOrDelete(deleteConfirmId); setDeleteConfirmId(null) }}
                style={{ flex: 1, padding: '10px', borderRadius: 9, border: 'none', background: 'var(--ne-danger)', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                {t('master.confirmDelete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {accessModalStore && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000000 }}>
          <div style={{ background: 'var(--ne-surface-2)', border: '1px solid var(--ne-border)', borderRadius: 16, width: 420, maxWidth: '92vw', padding: '20px', maxHeight: '85vh', overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 14px', fontSize: 15, color: 'var(--ne-text)' }}>{t('master.manageAccessFor')} — {accessModalStore.store_name}</h3>

            <label style={{ fontSize: 12, color: 'var(--ne-muted)', display: 'block', marginBottom: 4 }}>Plan</label>
            <select value={accessPlanId} onChange={(e) => setAccessPlanId(e.target.value)}
              style={{ width: '100%', padding: '9px', borderRadius: 9, border: '1px solid var(--ne-border)', background: 'var(--ne-bg)', color: 'var(--ne-text)', fontSize: 13, marginBottom: 4 }}>
              {!accessPlanId && <option value="">No plan set (Neezi Essential)</option>}
              {/* current plans (Essential / Grow / Advance) have a monthly price; an old per-order plan shows only if this store still has it */}
              {(allPlansList || []).filter((p) => p.monthly_price != null || p.id === accessPlanId).map((p) => (
                <option key={p.id} value={p.id}>{p.monthly_price != null ? `${p.name} · Rs ${Number(p.monthly_price).toLocaleString()} / month` : `${p.name} (old plan)`}</option>
              ))}
            </select>
            <p style={{ fontSize: 11.5, color: 'var(--ne-muted)', margin: '0 0 14px' }}>
              {NEEZI_LEVELS[neeziLevelOf((allPlansList || []).find((p) => p.id === accessPlanId)?.name)]}
            </p>

            <label style={{ fontSize: 12, color: 'var(--ne-muted)', display: 'block', marginBottom: 6 }}>{t('master.modulesLabel')}</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16, maxHeight: 200, overflowY: 'auto', padding: '2px 4px' }}>
              {GATABLE_MODULES.map((m) => (
                <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={!accessDisabledIds.includes(m.id)} onChange={() => toggleAccessModule(m.id)} style={{ accentColor: '#5C7CFA' }} />
                  {t(m.labelKey)}
                </label>
              ))}
            </div>

            <label style={{ fontSize: 12, color: 'var(--ne-muted)', display: 'block', marginBottom: 4 }}>{t('master.monthlyOrderLimitLabel')}</label>
            <select value={accessMonthlyLimit} onChange={(e) => setAccessMonthlyLimit(e.target.value)}
              style={{ width: '100%', padding: '9px', borderRadius: 9, border: '1px solid var(--ne-border)', background: 'var(--ne-bg)', color: 'var(--ne-text)', fontSize: 13, marginBottom: 14 }}>
              <option value="">{t('master.unlimited')}</option>
              {[100, 200, 500, 1000, 1500, 2000].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer', marginBottom: 8 }}>
              <input type="checkbox" checked={accessReminderEnabled} onChange={(e) => setAccessReminderEnabled(e.target.checked)} style={{ accentColor: '#5C7CFA' }} />
              {t('master.reminderEnabledLabel')}
            </label>
            {accessReminderEnabled && (
              <textarea value={accessReminderMessage} onChange={(e) => setAccessReminderMessage(e.target.value)}
                placeholder={DEFAULT_REMINDER_MESSAGE} rows={3}
                style={{ width: '100%', padding: '9px', borderRadius: 9, border: '1px solid var(--ne-border)', background: 'var(--ne-bg)', color: 'var(--ne-text)', fontSize: 13, marginBottom: 14, resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }} />
            )}

            {accessError && <p style={{ color: 'var(--ne-danger)', fontSize: 12, margin: '0 0 12px' }}>{accessError}</p>}

            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setAccessModalStore(null)}
                style={{ flex: 1, padding: '10px', borderRadius: 9, border: '1px solid var(--ne-border)', background: 'transparent', color: 'var(--ne-text)', fontSize: 13, cursor: 'pointer' }}>
                {t('action.cancel')}
              </button>
              <button onClick={handleSaveAccess} disabled={accessSaving}
                style={{ flex: 1, padding: '10px', borderRadius: 9, border: 'none', background: 'var(--ne-grad)', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                {accessSaving ? '...' : t('action.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {editingAdmin && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000000 }}>
          <div style={{ background: 'var(--ne-surface-2)', border: '1px solid var(--ne-border)', borderRadius: 16, width: 420, maxWidth: '94vw', maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 12px 40px rgba(0,0,0,0.6)' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--ne-border)' }}>
              <h2 style={{ margin: 0, fontSize: 15, color: 'var(--ne-text)', display: 'flex', alignItems: 'center', gap: 6 }}><Icon name="edit" size={13} /> {t('master.editAdminTitlePrefix')} {editingAdmin.full_name || editingAdmin.email}</h2>
            </div>
            <form onSubmit={saveAdminProfile} style={{ padding: '16px 18px', borderBottom: '1px solid var(--ne-border)' }}>
              <p style={{ fontSize: 12, color: 'var(--ne-muted)', margin: '0 0 10px', fontWeight: 700 }}>{t('master.profileDetails')}</p>
              <input type="text" placeholder="Brand Name" value={editStoreName} onChange={e => setEditStoreName(e.target.value)} style={inputStyle} />
              <input type="text" placeholder={t('master.namePlaceholder')} value={editFullName} onChange={e => setEditFullName(e.target.value)} style={inputStyle} />
              <input type="tel" placeholder={t('master.phonePlaceholder')} value={editPhone} maxLength={11}
                onChange={e => setEditPhone(e.target.value.replace(/\D/g, '').slice(0, 11))} style={inputStyle} />
              {editPhone.length > 0 && !isValidPhone(editPhone) && (
                <p style={{ color: 'var(--ne-danger)', fontSize: 11, margin: '-6px 0 10px' }}>{t('master.phoneError')}</p>
              )}
              <input type="email" placeholder={t('master.emailPlaceholder')} value={editEmail} onChange={e => setEditEmail(e.target.value)} style={inputStyle} />
              <button type="submit" disabled={editSaving}
                style={{ width: '100%', padding: '10px', background: editSaving ? 'var(--ne-border)' : 'var(--ne-grad)', color: '#fff', border: 'none', borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: editSaving ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                {editSaving ? t('master.saving') : (<><Icon name="check" size={13} /> {t('master.saveDetails')}</>)}
              </button>
            </form>
            <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--ne-border)' }}>
              <p style={{ fontSize: 12, color: 'var(--ne-muted)', margin: '0 0 10px', fontWeight: 700 }}>{t('master.resetPassword')}</p>
              <input type="password" placeholder={t('master.newPasswordPlaceholder')} value={editNewPassword}
                onChange={e => setEditNewPassword(e.target.value)} style={inputStyle} />
              {editPasswordSuccess && <p style={{ color: 'var(--ne-success)', fontSize: 11, margin: '-6px 0 10px', display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="check" size={11} /> {t('master.passwordResetSuccess')}</p>}
              <button type="button" onClick={resetAdminPassword} disabled={editSaving}
                style={{ width: '100%', padding: '10px', background: editSaving ? 'var(--ne-border)' : 'var(--ne-warning)', color: '#1A1300', border: 'none', borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: editSaving ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Icon name="key" size={13} /> {t('master.resetPasswordButton')}
              </button>
            </div>
            {editError && <p style={{ color: 'var(--ne-danger)', fontSize: 12, padding: '0 18px' }}>{editError}</p>}
            <div style={{ padding: '12px 18px', display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={closeEditAdmin}
                style={{ padding: '8px 16px', borderRadius: 9, border: '1px solid var(--ne-border)', background: 'transparent', color: 'var(--ne-muted)', fontSize: 12, cursor: 'pointer' }}>
                {t('master.close')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  // TASK 18: default 'light' — localStorage mein pehle se koi choice ho to wahi respect hoti hai
  const [theme, setTheme] = useState(() => (typeof localStorage !== 'undefined' && localStorage.getItem('neezam_theme')) || 'light')
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('neezam_theme', theme)
  }, [theme])

  const [releaseNotes, setReleaseNotes] = useState([])
  const [showReleasePopup, setShowReleasePopup] = useState(false)
  const [whatsNewOpen, setWhatsNewOpen] = useState(() => !hasSeenWhatsNew())

  // the notes come with the store's first answer (storeStart below); not again once closed in this tab
  const showReleaseNotes = useCallback((notes) => {
    if (!notes.length) return
    setReleaseNotes(notes)
    setShowReleasePopup(true)
  }, [])

  const handleCloseReleasePopup = () => {
    sessionStorage.setItem('ne_release_notes_dismissed', 'true')
    setShowReleasePopup(false)
  }

  function renderReleaseNoteContent(message) {
    const lines = message.split('\n')
    return lines.map((line, idx) => {
      const trimmed = line.trim()
      if (!trimmed) return <div key={idx} style={{ height: 10 }} />
      if (trimmed.startsWith('## ')) {
        let headingText = trimmed.slice(3)
        let iconName = null
        const iconMatch = headingText.match(/^icon:(\S+)\s+(.*)$/)
        if (iconMatch) {
          iconName = iconMatch[1]
          headingText = iconMatch[2]
        }
        return (
          <div key={idx} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            fontWeight: 700, fontSize: 14,
            color: 'var(--ne-text)',
            marginTop: idx === 0 ? 0 : 14,
            marginBottom: 4
          }}>
            {iconName && <Icon name={iconName} size={14} />}
            {headingText}
          </div>
        )
      }
      if (trimmed.startsWith('- ')) {
        return (
          <div key={idx} style={{
            display: 'flex', gap: 6, fontSize: 12.5,
            color: 'var(--ne-muted)', lineHeight: 1.5,
            paddingLeft: 4, marginBottom: 2
          }}>
            <span style={{ color: 'var(--ne-accent)' }}>•</span>
            <span>{trimmed.slice(2)}</span>
          </div>
        )
      }
      return (
        <div key={idx} style={{ fontSize: 12.5, color: 'var(--ne-muted)' }}>
          {trimmed}
        </div>
      )
    })
  }

  // Dev-monitoring: global JS-error/unhandled-rejection capture, sirf isDevEnv() par active
  useEffect(() => {
    if (!isDevEnv()) return
    const onError = (event) => {
      logDevMonitoring({
        page_or_endpoint: window.location.pathname,
        action: 'window.onerror',
        status: 'error',
        error_message: event.message || String(event.error || 'unknown error'),
      })
    }
    const onRejection = (event) => {
      logDevMonitoring({
        page_or_endpoint: window.location.pathname,
        action: 'unhandledrejection',
        status: 'error',
        error_message: event.reason?.message || String(event.reason || 'unknown rejection'),
      })
    }
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [])

  // Dev-monitoring: per-page-navigation load timing, sirf isDevEnv() par active.
  // Fix 5B: pehle start/duration ek hi line ke baad measure hota tha (hamesha ~0ms) — ab
  // requestAnimationFrame se agle paint tak wait karte hain taake actual mount-to-paint
  // duration capture ho.
  useEffect(() => {
    if (!isDevEnv()) return
    const start = performance.now()
    const rafId = requestAnimationFrame(() => {
      logDevMonitoring({
        store_id: ordersStore?.id || null,
        page_or_endpoint: location.pathname,
        action: 'page_load',
        status: 'success',
        duration_ms: Math.round(performance.now() - start),
      })
    })
    return () => cancelAnimationFrame(rafId)
  }, [location.pathname])

  // activeMenu ab URL se derive hota hai (React Router) — setActiveMenu shim navigate() ko
  // call karta hai taake sidebar clicks real per-page URLs banayein (back/forward + direct-URL support)
  const activeMenu = (location.pathname === '/' || location.pathname.startsWith('/auth/')) ? 'home' : location.pathname.slice(1)
  const setActiveMenu = (id) => navigate(`/${id}`)
  // /orders/<id> is a real route: the page is the order detail, the sidebar and layout stay on Orders
  const orderDetailId = activeMenu.startsWith('orders/') && activeMenu.length > 7 ? activeMenu.slice(7) : null
  const navMenu = orderDetailId ? 'orders' : activeMenu

  // Root-redirect ab auth-aware hai — pehle yeh session check kiye bina hi /dashboard
  // navigate kar deta tha, isliye Login form khule hone par bhi URL "/dashboard" dikhta tha.
  // Logged-out state mein "/" ab /login pe force-redirect NAHI hoti (Block C) — "/" khud
  // public Homepage (Pricing) hai, sirf logged-IN session ke liye "/" se /home bounce hota hai.
  useEffect(() => {
    if (location.pathname === '/' && session) navigate('/home', { replace: true })
  }, [location.pathname, session])

  // collapsed by default; a manual toggle is kept for this browser session only (see lib/sidebarState.js)
  const [sidebarOpen, setSidebarOpen] = useState(() => readSidebarOpen())
  // phones (below the one breakpoint in lib/mobile.js): bottom tab bar + Menu sheet instead of the sidebar
  const isMobile = useIsMobile()
  useEffect(() => (isMobile ? watchTables(document.body) : undefined), [isMobile]) // wide tables become cards
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  useEffect(() => { writeSidebarOpen(sidebarOpen) }, [sidebarOpen])
  // a page change (also one made in code, e.g. after login) is something the user waits for: the loading bar may show
  useEffect(() => { armLoading(2000) }, [location.pathname])

  // Android app: pages come from the phone first (lib/instantData.js); when the server has something newer the page is drawn again
  const [pageTurn, setPageTurn] = useState(0)
  const [instantNote, setInstantNote] = useState(null)
  const bootAgainRef = useRef(() => {})
  const showNewData = () => { redraw(); setInstantNote(null); setPageTurn((n) => n + 1) }
  useEffect(() => { openPage(location.pathname); setInstantNote(null) }, [location.pathname])
  useEffect(() => onInstant((news) => {
    if (news.boot) bootAgainRef.current()
    else if (news.changed && !news.touched) { redraw(); setInstantNote(null); setPageTurn((n) => n + 1) }
    else setInstantNote(news)
  }), [])
  // Settings opens with no loading state: its code is fetched while the app is idle after start-up
  useEffect(() => {
    const ric = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500))
    const id = ric(() => prefetchPage('settings'))
    return () => (window.cancelIdleCallback || clearTimeout)(id)
  }, [])
  // an expanded sidebar folds itself after 2 minutes without the pointer on it; popups and focused inputs keep it open
  useEffect(() => {
    if (!sidebarOpen) return undefined
    const sb = () => document.querySelector('.ne-sidebar')
    const idle = createIdleCollapse({
      onIdle: () => { setSidebarOpen(false); setNavHover(null) },
      canCollapse: () => {
        const el = sb()
        if (el && el.matches(':hover')) return false
        if (document.querySelector('.ne-notif-dropdown, .ne-brand-popover')) return false
        const a = document.activeElement
        return !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('.ne-sidebar, .ne-settings-nav'))
      },
    })
    // listen on the document (the sidebar may mount after this effect) and only count pointer activity over the sidebar
    const touch = (e) => { if (e.target && e.target.closest && e.target.closest('.ne-sidebar')) idle.touch() }
    document.addEventListener('pointermove', touch)
    document.addEventListener('pointerdown', touch)
    idle.touch()
    return () => {
      idle.stop()
      document.removeEventListener('pointermove', touch)
      document.removeEventListener('pointerdown', touch)
    }
  }, [sidebarOpen])
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false)
  // Admin UI overhaul: D1 global search modal + D3 brand/profile popup — both are plain
  // top-level toggles, same pattern as sidebarOpen/mobileDrawerOpen above.
  const [searchOpen, setSearchOpen] = useState(false)
  const [brandPopupOpen, setBrandPopupOpen] = useState(false)
  const brandBtnRef = useRef(null)
  const mobileBrandRef = useRef(null) // phone top bar "My Brands" button: opens the same account popup
  const [navHover, setNavHover] = useState(null)
  const navHoverTimer = useRef(null)
  useEffect(() => () => clearTimeout(navHoverTimer.current), [])
  // The rail tooltip / flyout can only exist while the pointer is on a rail icon (or on the flyout itself). Leave events can be missed
  // when the pointer jumps onto the Settings panel or a popup, so the pointer position is also checked while a tip is showing.
  useEffect(() => {
    if (!navHover) return undefined
    const kind = navHover.kind
    const onMove = (e) => {
      const el = e.target
      const ok = el && el.closest && (kind === 'label' ? el.closest('.ne-navitem') : el.closest('.ne-sidebar, .ne-navflyout'))
      if (ok) { clearTimeout(navHoverTimer.current); return }
      // a short grace period instead of closing on the first pixel outside the row
      clearTimeout(navHoverTimer.current)
      navHoverTimer.current = setTimeout(() => setNavHover(null), 220)
    }
    document.addEventListener('pointermove', onMove)
    return () => document.removeEventListener('pointermove', onMove)
  }, [navHover])
  useEffect(() => { if (sidebarOpen || mobileDrawerOpen) setNavHover((cur) => (cur && cur.kind === 'label' ? null : cur)) }, [sidebarOpen, mobileDrawerOpen])
  useEffect(() => {
    const isTypingTarget = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const key = e.key.toLowerCase()
      if (isTypingTarget(document.activeElement)) return
      if (window.location.pathname === '/accounts') return
      if (key === 'k') {
        e.preventDefault()
        setSearchOpen(true)
      } else if (key === 'b') {
        e.preventDefault()
        setSidebarOpen(v => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const [ordersData, setOrdersData] = useState([])
  const [ordersLoaded, setOrdersLoaded] = useState(false)
  const [ordersStore, setOrdersStore] = useState(null)
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [syncStatusText, setSyncStatusText] = useState("")
  // Module-Visibility — store ki latest APPROVED store_subscriptions row ka disabled_modules
  // array seedha access-control source hai (plans/addons sirf billing-display ke liye reh
  // gaye hain, access-gating ke liye ab nahi use hote). Koi approved subscription na mile to
  // disabledModuleKeys khaali rehta hai (fail-open — naye stores by default sab modules dekh
  // sakte hain, jab tak admin explicitly kuch disable na kare).
  const [storeSubscription, setStoreSubscription] = useState(null)
  const disabledModuleKeys = useMemo(() => new Set(storeSubscription?.disabled_modules || []), [storeSubscription])

  const refreshStoreSubscription = async (eneezamId) => {
    if (!eneezamId) { setStoreSubscription(null); return }
    const { data: sub } = await supabase
      .from('store_subscriptions')
      .select('*')
      .eq('store_id', eneezamId)
      .eq('status', 'approved')
      .order('approved_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    setStoreSubscription(sub || null)
  }

  useEffect(() => {
    refreshStoreSubscription(ordersStore?.eneezam_id)
  }, [ordersStore?.eneezam_id])

  // Periodic re-check (1-2 min) — reminder_enabled/quota admin kahin aur se (Manage Access modal)
  // badal sakta hai, is live session ko bhi uska pata turant chalna chahiye bina reload ke.
  useEffect(() => {
    if (!ordersStore?.eneezam_id) return
    const iv = setInterval(() => refreshStoreSubscription(ordersStore.eneezam_id), 90000)
    return () => clearInterval(iv)
  }, [ordersStore?.eneezam_id])

  // --- Quota warning banner (80%+ usage, dismissible once per calendar day) ---
  const [quotaBannerDismissed, setQuotaBannerDismissed] = useState(false)
  useEffect(() => {
    if (!ordersStore?.id) { setQuotaBannerDismissed(false); return }
    const todayKey = new Date().toISOString().slice(0, 10)
    try {
      setQuotaBannerDismissed(localStorage.getItem(`ne_quota_banner_dismissed_${ordersStore.id}_${todayKey}`) === '1')
    } catch (e) { setQuotaBannerDismissed(false) }
  }, [ordersStore?.id, storeSubscription])
  const dismissQuotaBanner = () => {
    if (!ordersStore?.id) return
    const todayKey = new Date().toISOString().slice(0, 10)
    try { localStorage.setItem(`ne_quota_banner_dismissed_${ordersStore.id}_${todayKey}`, '1') } catch (e) {}
    setQuotaBannerDismissed(true)
  }
  const quotaLimit = storeSubscription?.monthly_order_limit
  const quotaConsumed = Number(storeSubscription?.quota_consumed_count) || 0
  const quotaRemaining = quotaLimit != null ? Math.max(0, quotaLimit - quotaConsumed) : null
  const showQuotaBanner = quotaLimit != null && quotaLimit > 0 && !quotaBannerDismissed && (quotaConsumed / quotaLimit) >= 0.8

  // --- Subscription reminder popup (every 15 min while reminder_enabled true) ---
  const [reminderPopupOpen, setReminderPopupOpen] = useState(false)
  const reminderTimerRef = useRef(null)
  useEffect(() => {
    clearTimeout(reminderTimerRef.current)
    if (!storeSubscription?.reminder_enabled) { setReminderPopupOpen(false); return }
    const schedule = () => {
      reminderTimerRef.current = setTimeout(() => {
        setReminderPopupOpen(true)
        schedule()
      }, 15 * 60 * 1000)
    }
    setReminderPopupOpen(true)
    schedule()
    return () => clearTimeout(reminderTimerRef.current)
  }, [storeSubscription?.reminder_enabled])

  const [profile, setProfile] = useState(null)
  const [lang, setLang] = useLanguage(profile?.id)
  const t = useTranslation(lang)
  const [profileLoaded, setProfileLoaded] = useState(false)
  const [userStoresList, setUserStoresList] = useState([])
  // which couriers the selected store has connected: a courier's statement page shows only when it is connected
  const [courierConn, setCourierConn] = useState(null) // { storeId, dex, nex }
  // Meta Ads opens once the store's Neezi Ads service is on (Settings > Neezi Ads, approved in Master Dashboard > Services)
  const [adsService, setAdsService] = useState(null) // { storeId, on }
  const onAdsService = useCallback((storeId, on) => {
    setAdsService((x) => (x?.storeId === storeId && x.on === on ? x : { storeId, on }))
    try { localStorage.setItem(`ne_svc_ads_${storeId}`, on ? '1' : '0') } catch { /* private mode */ }
  }, [])
  const [allStores, setAllStores] = useState([])
  const [allPlansList, setAllPlansList] = useState([])
  const [allAddonsList, setAllAddonsList] = useState([])
  const [pendingProfiles, setPendingProfiles] = useState([])
  const [selectedStoreId, setSelectedStoreId] = useState(null)
  // Which store_themes row ThemeEditorPage opens on — set by OnlineStore.jsx
  // right before navigating to 'theme-editor' (no URL/route param carries
  // this today, so it's threaded as plain top-level state, same pattern as
  // selectedStoreId itself).
  const [editingThemeId, setEditingThemeId] = useState(null)
  const [activePeriod, setActivePeriod] = useState("30d")
  // Realtime handler purani closure mein chalta hai, isliye current period ref se padhte hain (har render mein update).
  const activePeriodRef = useRef(activePeriod)
  activePeriodRef.current = activePeriod
  const selectedStoreIdRef = useRef(selectedStoreId)
  // isMasterView ab URL se derive hoti hai (koi alag state nahi) — pehle yeh independent
  // boolean thi jo har reload par creator ke liye hamesha true force ho jati thi, current
  // URL/store ko ignore karte hue. Master Dashboard ka apna route (/master-dashboard) hai.
  const isMasterView = activeMenu === 'master-dashboard'
  const [isAdminMasterView, setIsAdminMasterView] = useState(false)
  // plan state (worker /billing/state): 'none' for stores from before billing and whenever it cannot be read (never locks by mistake)
  const [billingAccess, setBillingAccess] = useState({ state: 'none' })
  useEffect(() => {
    if (!selectedStoreId || !profile?.approved || profile.role === 'creator') return undefined
    let stop = false
    const check = async () => {
      const d = await billingApi('state', { store_id: selectedStoreId })
      if (!stop && !d.error) setBillingAccess(d.access || { state: 'none' })
    }
    check()
    const iv = setInterval(check, 30 * 60 * 1000)
    return () => { stop = true; clearInterval(iv) }
  }, [selectedStoreId, profile?.approved, profile?.role])
  const planActivated = useCallback(() => { window.location.href = '/home' }, [])
  const [adminStoreStats, setAdminStoreStats] = useState({})
  const [notifCount, setNotifCount] = useState(0)

  const [liveVersion, setLiveVersion] = useState(0)
  const liveTimerRef = useRef(null)
  const hiddenAtRef = useRef(0)
  const needCatchUpRef = useRef(false)
  const ordersLoadedRef = useRef(false)
  ordersLoadedRef.current = ordersLoaded
  // Realtime events / reconnect / tab-visible par pages ko "dobara fetch karo" ka signal (debounced 1.2s)
  const bumpLive = () => {
    clearTimeout(liveTimerRef.current)
    liveTimerRef.current = setTimeout(() => setLiveVersion(v => v + 1), 1200)
  }

  const statusMapRef = useRef({})
  const realtimeChannelRef = useRef(null)
  // order_statuses listener apne alag channel mein hai (setupRealtime mein) — jaan-boojh
  // kar shopify_orders_cache wale channel se decoupled, taake agar is table ki realtime
  // subscription kisi wajah se reject ho (jaise Supabase publication mein add na ho), to
  // sirf yeh channel affect ho, naye-order-live-dikhna wala channel bilkul nahi.
  const realtimeStatusChannelRef = useRef(null)
  // Har setupRealtime/teardown par generation badhti hai. supabase.removeChannel() purane channel
  // ke subscribe callback ko khud "CLOSED" bhejta hai; agar wo callback reconnect schedule kare to
  // har round mein channels double hote hain (memory 1 GB+, tab freeze). Is liye sirf current
  // generation ke callbacks reconnect kar sakte hain, aur ek waqt mein sirf ek retry timer.
  const realtimeGenRef = useRef(0)
  const realtimeRetryTimerRef = useRef(null)
  const rawOrdersRef = useRef([])
  const hasStartedLoadRef = useRef(false)
  const hasStartedBookedLoadRef = useRef(false)
  const lastUserIdRef = useRef(null)
  const activeMenuRef = useRef(activeMenu)

  useEffect(() => { activeMenuRef.current = activeMenu }, [activeMenu])

  // Entering Settings collapses the sidebar and remembers the page + sidebar state it came
  // from; leaving Settings (any route) restores that sidebar state. prevMenuRef starts null so
  // a direct load of /settings is treated as "entering" too.
  const prevMenuRef = useRef(null)
  const preSettingsRef = useRef({ menu: null, sidebarOpen: null })
  useEffect(() => {
    const prev = prevMenuRef.current
    prevMenuRef.current = activeMenu
    if (activeMenu === 'settings' && prev !== 'settings') {
      // Coming back from /accounts (opened from Settings) keeps the original pre-Settings page.
      preSettingsRef.current = { menu: prev === 'accounts' ? preSettingsRef.current.menu : prev, sidebarOpen }
      setSidebarOpen(false)
    } else if (prev === 'settings' && activeMenu !== 'settings' && preSettingsRef.current.sidebarOpen !== null) {
      setSidebarOpen(preSettingsRef.current.sidebarOpen)
      preSettingsRef.current.sidebarOpen = null
    }
  }, [activeMenu])
  useEffect(() => { selectedStoreIdRef.current = selectedStoreId }, [selectedStoreId])

  // One request when a store opens (and again when the login is renewed): which services are on, which couriers are
  // connected (on any error both statement pages stay visible) and the release notes. Old requests are the backup.
  const noStore = profileLoaded && !selectedStoreId
  useEffect(() => {
    if (!session || (!selectedStoreId && !noStore)) return undefined
    let alive = true
    const wantNotes = !sessionStorage.getItem('ne_release_notes_dismissed')
    const oldNotes = () => fetch(`${CF_URL}/release-notes`).then((r) => r.json())
    const onNotes = (notes) => { if (alive) showReleaseNotes(notes) }
    if (!selectedStoreId) {
      if (wantNotes) oldNotes().then((d) => onNotes(d.notes || [])).catch(() => {})
      return () => { alive = false }
    }
    storeStart({
      storeId: selectedStoreId, wantNotes,
      ask: (body) => nexApi('get-store-start', body, ''),
      old: { access: () => svcApi('access', { store_id: selectedStoreId }), couriers: () => nexApi('state', { store_id: selectedStoreId }), notes: oldNotes },
      on: {
        access: (d) => { if (alive) onAdsService(selectedStoreId, d.ads) },
        couriers: (d) => { if (alive) setCourierConn({ storeId: selectedStoreId, dex: d.dex, nex: d.nex }) },
        notes: onNotes,
      },
      report: (part, why) => logDevMonitoring({ source: 'frontend', store_id: selectedStoreId, action: 'store_start_backup', status: 'error', error_message: `${part}: ${why || 'missing'}` }),
    })
    return () => { alive = false }
  }, [selectedStoreId, session, onAdsService, noStore, showReleaseNotes])
  useEffect(() => { if (activeMenu === 'orders') setNotifCount(0) }, [activeMenu])

  // TASK 17: naya order aane par simple beep (Web Audio API — koi asset file ki zaroorat nahi)
  // Ek hi AudioContext dobara use hota hai (pehle har naye order par naya banta tha aur kabhi band nahi hota tha)
  const audioCtxRef = useRef(null)
  const playNotifSound = () => {
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)()
      }
      const ctx = audioCtxRef.current
      if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.15, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.3)
    } catch (err) {
      console.log('Notif sound error:', err.message)
    }
  }

  // Dono realtime channels band karo. Generation pehle badhti hai, taake removeChannel se aane wala
  // CLOSED purane callbacks mein ignore ho aur koi reconnect schedule na ho.
  const teardownRealtime = () => {
    realtimeGenRef.current += 1
    clearTimeout(realtimeRetryTimerRef.current)
    realtimeRetryTimerRef.current = null
    if (realtimeChannelRef.current) {
      supabase.removeChannel(realtimeChannelRef.current)
      realtimeChannelRef.current = null
    }
    if (realtimeStatusChannelRef.current) {
      supabase.removeChannel(realtimeStatusChannelRef.current)
      realtimeStatusChannelRef.current = null
    }
  }

  const resetUserState = () => {
    teardownRealtime()
    setProfile(null)
    setProfileLoaded(false)
    setOrdersData([])
    setOrdersLoaded(false)
    setOrdersStore(null)
    setSelectedStoreId(null)
    clearPersistedStoreId()
    setIsAdminMasterView(false)
    setUserStoresList([])
    setAllStores([])
    setPendingProfiles([])
    setNotifCount(0)
    rawOrdersRef.current = []
    statusMapRef.current = {}
    hasStartedLoadRef.current = false
    hasStartedBookedLoadRef.current = false
    clearCache()
    clearViewCache()
    clearInstant()
  }

  useEffect(() => {
    // onAuthStateChange apna PEHLA event (restored session ke sath) subscribe hote hi almost
    // turant fire kar deta hai — yeh alag se call ki gayi getSession() ke against RACE karta hai.
    // lastUserIdRef.current shuru mein null hota hai, aur agar onAuthStateChange ka pehla fire
    // getSession().then() se PEHLE aa jaye, to woh dekhta hai newUserId !== null aur galti se
    // reload ko "naya login" samajh kar resetUserState() chala deta hai — jo localStorage store-id
    // (clearPersistedStoreId) aur IndexedDB cache (clearCache) dono wipe kar deta hai, HAR reload
    // pe. Yehi asal wajah thi Master-Dashboard-bounce, cache-kabhi-persist-na-hone, aur Booked
    // Orders har baar poora slow-path se reload hone ki. Fix: jab tak getSession() apna baseline
    // set na kare, onAuthStateChange ke initial fire ko ignore karo.
    let baselineSet = false
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      lastUserIdRef.current = session?.user?.id || null
      baselineSet = true
      setLoading(false)
    })
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!baselineSet) return
      const newUserId = newSession?.user?.id || null
      if (newUserId !== lastUserIdRef.current) {
        if (newUserId) { clearSidebarOpen(); setSidebarOpen(false) } // every fresh login starts with the sidebar collapsed
        resetUserState()
        lastUserIdRef.current = newUserId
      }
      setSession(newSession)
    })
    return () => {
      authListener.subscription.unsubscribe()
    }
  }, [])

  // a login ended elsewhere still looks signed in here (its token is kept on the device), and every page then says
  // "Unauthorized": ask on opening and on coming back to the tab, and show the login page when it is gone.
  // Only the auth server's own "no such session" counts, never a network problem.
  const signedInId = session?.user?.id || null
  useEffect(() => {
    if (!signedInId) return undefined
    let last = 0
    const check = async () => {
      if (document.visibilityState === 'hidden' || Date.now() - last < 60000) return
      last = Date.now()
      try {
        const { error } = await supabase.auth.getUser()
        if (error && (error.name === 'AuthSessionMissingError' || error.status === 401 || error.status === 403)) await supabase.auth.signOut({ scope: 'local' })
      } catch { /* offline: ask again next time */ }
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [signedInId])

  useEffect(() => {
    if (session && !profileLoaded) {
      loadProfileAndStores()
    }
  }, [session])

  // the look published from Master Dashboard > UI Editor (only changed tokens are stored; nothing stored = shipped look)
  useEffect(() => {
    if (!session || window.name === 'ne-edit') return // the editor's preview frame shows the draft instead
    supabase.from('app_theme_settings').select('live').eq('id', 'global').maybeSingle()
      .then(({ data }) => { if (data?.live) applyTheme(data.live) })
  }, [session?.user?.id])

  useEffect(() => {
    if (session && profile?.approved && selectedStoreId && !hasStartedLoadRef.current) {
      hasStartedLoadRef.current = true
      loadStoreAndRealtime(selectedStoreId)
    }
  }, [session, profile, selectedStoreId])

  // P&L / Ads / Budget ke liye ordersData sirf pehli visit par lazy load
  useEffect(() => {
    if (!session || !profile?.approved || !selectedStoreId) return
    if (!['pnl', 'ads', 'budget'].includes(activeMenu)) return
    if (ordersLoaded || ordersLoading) return
    autoLoadOrders(selectedStoreId, activePeriod)
  }, [activeMenu, selectedStoreId, ordersLoaded, ordersLoading, session, profile])

  // Tab wapas visible (20s+ background ke baad) ya network wapas aaye to pages ko refetch signal
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') { hiddenAtRef.current = Date.now(); return }
      if (hiddenAtRef.current && Date.now() - hiddenAtRef.current > 20000) bumpLive()
    }
    const onOnline = () => bumpLive()
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('online', onOnline)
    }
  }, [])

  // Ek-baar cache version bump: purani stale IndexedDB rows har browser par saaf
  useEffect(() => {
    try {
      if (localStorage.getItem('neezam_cache_v') !== '3') {
        Promise.all([clearCache(), clearViewCache()]).finally(() => { try { localStorage.setItem('neezam_cache_v', '3') } catch (e) {} })
      }
    } catch (e) {}
  }, [])

  // DISABLED (Phase 1 / Fix 1F, perf rewrite): yeh background preload BookedOrders.jsx aur
  // CourierDashboard.jsx ke apne mount-time syncBookedOrdersCache() calls ke sath redundant
  // double-fetch banata tha — dono pages khud already apna sync trigger karte hain.
  // useEffect(() => {
  //   if (session && profile?.approved && selectedStoreId && !hasStartedBookedLoadRef.current) {
  //     hasStartedBookedLoadRef.current = true
  //     syncBookedOrdersCache(selectedStoreId, ordersStore?.eneezam_id).catch(err => console.log('Booked orders preload error:', err.message))
  //   }
  // }, [session, profile, selectedStoreId])

  useEffect(() => {
    return () => teardownRealtime()
  }, [])

  // TASK 15: admin ke apne brands ka stats — sirf jab mini master view khula ho
  useEffect(() => {
    if (isAdminMasterView && userStoresList.length > 0) {
      (async () => {
        setAdminStoreStats(await loadStoresStats(userStoresList.map((us) => us.store_id)))
      })()
    }
  }, [isAdminMasterView, userStoresList])

  const loadProfileAndStores = async () => {
    const userId = session.user.id
    // profiles aur user_stores dono sirf userId chahte hain — parallel (pehle ek ke baad ek the).
    // Creator branch user_stores ka result use nahi karta.
    const [{ data: profileData }, { data: usPrefetched }] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).single(),
      supabase.from('user_stores').select('store_id, permissions, stores(store_name, shopify_url, id, eneezam_id)').eq('user_id', userId),
    ])
    setProfile(profileData || null)

    if (profileData?.role === 'creator') {
      // Ye sab queries ek doosre par depend nahi karti: pehle ek ke baad ek chalti theen (~2-3 sec
      // tak Orders/Home ruke rehte the), ab ek saath.
      const [{ data: plansData }, { data: addonsData }, { data: stores }, { data: adminLinks }, { data: pending }] = await Promise.all([
        supabase.from('plans').select('id, name, rate_per_order, monthly_price, display_order').order('display_order', { ascending: true }),
        supabase.from('addons').select('id, name, monthly_price'),
        fetchStoreRows(supabase),
        supabase
          .from('user_stores')
          .select('store_id, profiles!inner(id, email, full_name, phone, role, approved)')
          .in('profiles.role', ['admin', 'creator']),
        supabase.from('profiles').select('*').eq('approved', false).neq('role', 'creator'),
      ])
      setAllPlansList(plansData || [])
      setAllAddonsList(addonsData || [])
      const adminByStore = {}
      ;(adminLinks || []).forEach(l => { adminByStore[l.store_id] = l.profiles })

      // Store chunna sirf store ids par depend karta hai, stats par nahi: pehle select karo taake
      // store ka data foran load hona shuru ho; Master Dashboard ke stats neeche background mein aate hain.
      const storeIds = (stores || []).map(s => s.id)
      const persistedId = startStoreId(storeIds)
      const persistedStoreValid = persistedId && storeIds.includes(persistedId)
      if (persistedStoreValid) {
        setSelectedStoreId(persistedId)
      } else {
        // Nothing valid persisted — fall back to the first store so AppHome (and any other
        // storeId-dependent page reachable from here) doesn't get stuck with storeId=undefined
        // forever. Persisted too (not just set in state), so the NEXT login treats this store
        // as the valid persisted one instead of re-hitting this fallback every time.
        const fallbackStoreId = storeIds[0] || null
        if (fallbackStoreId) {
          setSelectedStoreId(fallbackStoreId)
          persistStoreId(fallbackStoreId)
        }
        const isProductionDomain = window.location.hostname.includes('portal.eneezam.com')
        if (['/accounts', '/daily-report', '/billing', '/master-dashboard/billing', '/master-dashboard/partners', '/master-dashboard/nex', '/master-dashboard/services', '/master-dashboard/seo', '/master-dashboard/marketplace', '/wholesale'].includes(location.pathname)) {
          // store-independent page — don't bounce a direct load of it
        } else if (isProductionDomain) {
          if (location.pathname !== '/home') {
            navigate('/home', { replace: true })
          }
        } else if (location.pathname !== '/master-dashboard') {
          navigate('/master-dashboard', { replace: true })
        }
      }
      setProfileLoaded(true)

      const statsMap = await loadStoresStats(storeIds)
      const storesWithStats = (stores || []).map((s) => {
        const stats = statsMap[s.id] || {}
        return {
          ...s,
          admin: adminByStore[s.id] || null,
          lifetime_count: stats.lifetime_count ?? 0,
          today_count: stats.today_count ?? 0,
          yesterday_count: stats.yesterday_count ?? 0,
          approved_count: stats.approved_count ?? 0,
        }
      })
      const approvedStoresOnly = storesWithStats.filter(s => s.admin?.approved !== false)
      setAllStores(approvedStoresOnly)
      // Har pending admin ki apni store + us store ki pending subscription (plan+addons) bhi
      // attach karte hain, taake Approval-Review mein plan/add-ons dikh sakein (Block C)
      const pendingWithSubs = await Promise.all((pending || []).map(async (p) => {
        const { data: us } = await supabase
          .from('user_stores')
          .select('stores(id, eneezam_id, store_name)')
          .eq('user_id', p.id)
          .limit(1)
          .maybeSingle()
        const eneezamId = us?.stores?.eneezam_id
        if (!eneezamId) return { ...p, storeName: us?.stores?.store_name || null, storeId: us?.stores?.id || null, eneezamId: eneezamId || null, subscription: null, addonDetails: [] }
        const { data: sub } = await supabase
          .from('store_subscriptions')
          .select('*, plans(name, rate_per_order)')
          .eq('store_id', eneezamId)
          .eq('status', 'pending_approval')
          .order('requested_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        let addonDetails = []
        if (sub?.selected_addon_ids?.length > 0) {
          const { data: addonRows } = await supabase.from('addons').select('*').in('id', sub.selected_addon_ids)
          addonDetails = addonRows || []
        }
        return { ...p, storeName: us.stores.store_name, storeId: us.stores.id, eneezamId, subscription: sub, addonDetails }
      }))
      setPendingProfiles(pendingWithSubs)
      return
    } else if (profileData?.approved) {
      const us = usPrefetched
      setUserStoresList(us || [])
      const accessibleIds = (us || []).map(u => u.store_id)
      const persistedId = startStoreId(accessibleIds)
      if (persistedId && accessibleIds.includes(persistedId)) {
        setSelectedStoreId(persistedId)
      } else if (us && us.length > 0) {
        setSelectedStoreId(us[0].store_id)
        persistStoreId(us[0].store_id)
      }
    }
    setProfileLoaded(true)
  }

  const logActivity = async (storeId, actionType, details = {}) => {
    if (!storeId) return
    try {
      await supabase.from('activity_log').insert({
        store_id: storeId,
        user_id: session?.user?.id || null,
        user_name: session?.user?.email || null,
        action_type: actionType,
        order_id: null,
        details,
      })
    } catch (err) {
      console.log('logActivity error:', err.message)
    }
  }

  // finalAddonIds — creator ka override (add-on hata/de sakta hai) approve se pehle;
  // subscriptionId na ho (koi subscription record hi na mila) to sirf profile approve hota hai
  const handleApprove = async (profileId, subscriptionId, finalAddonIds, finalPlanId, eneezamId) => {
    const approvedProfile = pendingProfiles.find(p => p.id === profileId)
    const originalPlanId = approvedProfile?.subscription?.plan_id
    await supabase.from('profiles').update({ approved: true }).eq('id', profileId)
    if (subscriptionId) {
      const updatePayload = {
        status: 'approved',
        approved_at: new Date().toISOString(),
        approved_by: session.user.id,
        selected_addon_ids: finalAddonIds || [],
      }
      if (finalPlanId) updatePayload.plan_id = finalPlanId
      await supabase.from('store_subscriptions').update(updatePayload).eq('id', subscriptionId)
    } else if (finalPlanId && eneezamId) {
      await supabase.from('store_subscriptions').insert({
        store_id: eneezamId,
        plan_id: finalPlanId,
        selected_addon_ids: finalAddonIds || [],
        status: 'approved',
        approved_at: new Date().toISOString(),
        approved_by: session.user.id,
      })
    }
    setPendingProfiles(prev => prev.filter(p => p.id !== profileId))
    logActivity(approvedProfile?.storeId, 'store_approved', { profileId, email: approvedProfile?.email })
    if (finalPlanId && originalPlanId && finalPlanId !== originalPlanId) {
      logActivity(approvedProfile?.storeId, 'plan_overridden', { profileId, fromPlanId: originalPlanId, toPlanId: finalPlanId })
    }
    if (approvedProfile?.email) {
      const { data: { session: currentSession } } = await supabase.auth.getSession()
      fetch(`${CF_URL}/send-approved-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${currentSession?.access_token}` },
        body: JSON.stringify({ email: approvedProfile.email, fullName: approvedProfile.full_name || '' }),
      }).catch(() => {})
    }
  }

  const handleDenyOrDeleteStore = async (storeId) => {
    if (!storeId) return
    // Ek hi function "Deny a pending signup" aur "Delete an approved store" dono handle karta
    // hai — action_type ka faisla API-call se PEHLE karte hain (state update ke baad pendingProfiles
    // se already hata diya jayega, isliye "wasPending" yahin capture karna zaroori hai).
    const wasPending = pendingProfiles.some(p => p.storeId === storeId)
    const { data: { session: currentSession } } = await supabase.auth.getSession()
    const res = await fetch(`${CF_URL}/admin-delete-store`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${currentSession?.access_token}` },
      body: JSON.stringify({ store_id: storeId }),
    })
    const data = await res.json()
    if (data.error) { alert(t('master.deleteFailPrefix') + data.error); return }
    setPendingProfiles(prev => prev.filter(p => p.storeId !== storeId))
    setAllStores(prev => prev.filter(s => s.id !== storeId))
    logActivity(storeId, wasPending ? 'store_denied' : 'store_deleted', {})
  }

  const handleEnterStore = (store) => {
    setSelectedStoreId(store.id)
    persistStoreId(store.id)
    navigate('/home')
  }

  // TASK 14: sidebar brand switcher — order loading state reset karo taake naye store ke liye reload ho
  const handleSwitchStore = (newStoreId) => {
    if (!newStoreId || newStoreId === selectedStoreId) return
    setSelectedStoreId(newStoreId)
    selectedStoreIdRef.current = newStoreId
    persistStoreId(newStoreId)
    setOrdersData([])
    setOrdersLoaded(false)
    setOrdersStore(null)
    rawOrdersRef.current = []
    statusMapRef.current = {}
    hasStartedLoadRef.current = false
    hasStartedBookedLoadRef.current = false
    setActivePeriod("30d") // existing lines ke sath add karo
  }

  // opened from a notification: first the order's store, then the plain address
  const storeParam = new URLSearchParams(location.search).get('store')
  const [only, setOnly] = useState(() => onlyIn(window.location.pathname, window.location.search))
  useEffect(() => { if (only && activeMenu !== only.page) setOnly(null) }, [only, activeMenu])
  const showAllOrders = useCallback(() => setOnly(null), [])
  useEffect(() => {
    if (!storeParam || !profileLoaded || !profile) return
    if (storeInUrl() && (profile.role === 'creator' || userStoresList.some(us => us.store_id === storeParam))) handleSwitchStore(storeParam)
    setOnly(onlyIn(location.pathname, location.search))
    navigate(location.pathname, { replace: true })
  }, [storeParam, profileLoaded, profile])
  const userIdNow = session?.user?.id
  useEffect(() => (userIdNow ? answerWorker(navigate) : undefined), [userIdNow, navigate])
  useEffect(() => { if (userIdNow) keepWebPush(userIdNow).catch(() => {}) }, [userIdNow])

  const handlePeriodChange = async (newPeriod) => {
    if (newPeriod === activePeriod) return
    setActivePeriod(newPeriod)
    setOrdersData([])
    setOrdersLoaded(false)
    rawOrdersRef.current = []
    statusMapRef.current = {}
    hasStartedLoadRef.current = false
    await setCachedPeriod(selectedStoreId, newPeriod)
    autoLoadOrders(selectedStoreId, newPeriod)
  }

  const fetchAllOrderStatuses = async (storeId, fromDate = null) => {
    let allRows = []
    let from = 0
    while (true) {
      let query = supabase
        .from("order_statuses")
        .select("*")
        .eq("store_id", storeId)
        .order("id", { ascending: true })
      const { data, error } = await query
        .range(from, from + BATCH_SIZE - 1)
      if (error) throw error
      if (!data || data.length === 0) break
      allRows = allRows.concat(data)
      if (data.length < BATCH_SIZE) break
      from += BATCH_SIZE
    }
    return allRows
  }

  const mergeOrder = (o, statusMap) => ({
    ...o,
    agent_data: statusMap[String(o.id)] || {},
    agent_status: statusMap[String(o.id)]?.status || null,
    synced_at: statusMap[String(o.id)]?.synced_at || null,
    last_edited_at: statusMap[String(o.id)]?.last_edited_at || null,
  })

  const rebuildOrdersData = (rawOrders, statusMap) => {
    const sorted = [...rawOrders].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    return sorted.map(o => mergeOrder(o, statusMap))
  }

  // TASK 4 fix (regression diagnosis): pehle shopify_orders_cache aur order_statuses
  // dono listeners EK HI channel/subscribe() call mein combined the. Supabase Realtime
  // ek channel ke saare .on(postgres_changes) registrations ko EK combined subscription
  // request ke taur pe negotiate karta hai — agar server in mein se KISI EK table
  // (jaise order_statuses, agar woh supabase_realtime publication mein add na ho) ko
  // reject kare, to POORA channel fail ho sakta hai, sirf woh ek listener nahi — is se
  // naye orders bhi live dikhna band ho gaye the, sirf address-match-status update nahi.
  // Ab dono alag channels hain — ek ke fail hone se doosra bilkul unaffected rehta hai.
  const setupRealtime = (storeId, cacheId) => {
    teardownRealtime()
    const gen = realtimeGenRef.current
    // Dono channels ka ek hi status handler: sirf current generation reconnect karti hai, aur
    // dono channels ek saath fail hon tab bhi sirf ek retry timer chalta hai.
    const onStatus = (status) => {
      if (gen !== realtimeGenRef.current) return
      if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        needCatchUpRef.current = true
        if (realtimeRetryTimerRef.current) return
        realtimeRetryTimerRef.current = setTimeout(() => {
          realtimeRetryTimerRef.current = null
          if (gen !== realtimeGenRef.current) return
          setupRealtime(storeId, cacheId)
        }, 3000)
      } else if (status === "SUBSCRIBED" && needCatchUpRef.current) {
        needCatchUpRef.current = false
        bumpLive()
      }
    }

    const channel = supabase
      .channel(`orders-changes-${storeId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "shopify_orders_cache", filter: `store_id=eq.${storeId}` },
        (payload) => {
          const row = payload.new
          if (!row || !row.raw_data) return
          const rawOrder = row.raw_data
          bumpLive()
          // Beep/badge sirf asli naye order par: INSERT aur created_at 10 min ke andar.
          const __ageMs = rawOrder.created_at ? Date.now() - new Date(rawOrder.created_at).getTime() : Infinity
          if (payload.eventType === 'INSERT' && __ageMs < 10 * 60 * 1000) {
            playNotifSound()
            if (activeMenuRef.current !== 'orders') setNotifCount(c => c + 1)
          }
          // Neeche ka hissa sirf tab jab P&L/Ads/Budget ke liye ordersData load ho chuka ho
          if (!ordersLoadedRef.current) return
          upsertOrder(cacheId, rawOrder)

          setOrdersData(prev => {
            const idx = prev.findIndex(o => o.id === rawOrder.id)
            let next
            if (idx >= 0) {
              const existing = prev[idx]
              const merged = {
                ...rawOrder,
                agent_data: existing.agent_data,
                agent_status: existing.agent_status,
                synced_at: existing.synced_at,
                last_edited_at: existing.last_edited_at,
              }
              next = [...prev]
              next[idx] = merged
            } else {
              const __periodFrom = periodToFromDate(activePeriodRef.current)
              if (__periodFrom && rawOrder.created_at && new Date(rawOrder.created_at) < new Date(__periodFrom)) return prev
              const merged = mergeOrder(rawOrder, statusMapRef.current)
              next = [merged, ...prev]
            }
            const rawIdx = rawOrdersRef.current.findIndex(o => o.id === rawOrder.id)
            if (rawIdx >= 0) {
              const rawNext = [...rawOrdersRef.current]
              rawNext[rawIdx] = rawOrder
              rawOrdersRef.current = rawNext
            } else {
              rawOrdersRef.current = [rawOrder, ...rawOrdersRef.current]
            }
            return next
          })
        }
      )
      .subscribe(onStatus)
    realtimeChannelRef.current = channel

    // Address-match results (matched_province, address_match_source, waghera) order_statuses
    // mein likhe jaate hain, shopify_orders_cache mein nahi — is liye upar wala listener yeh
    // pick nahi karta. Webhook order create hone ke ~1 min baad tak background mein
    // matchOrderAddress() chalata hai; bina is listener ke woh result sirf manual reload par
    // dikhta tha. Server-side store_id filter lagaya hua hai; neeche wala order_id lookup
    // ab bhi rakha hai as a safety no-op (agar row currently-loaded orders mein na ho).
    const statusChannel = supabase
      .channel(`order-statuses-changes-${storeId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "order_statuses", filter: `store_id=eq.${storeId}` },
        (payload) => {
          const row = payload.new
          if (!row || !row.order_id) return
          bumpLive()
          const mergedRow = { ...(statusMapRef.current[String(row.order_id)] || {}), ...row }
          statusMapRef.current = { ...statusMapRef.current, [String(row.order_id)]: mergedRow }
          setOrdersData(prev => {
            const idx = prev.findIndex(o => String(o.id) === String(row.order_id))
            if (idx < 0) return prev
            const next = [...prev]
            next[idx] = {
              ...next[idx],
              agent_data: mergedRow,
              agent_status: mergedRow.status || null,
              synced_at: mergedRow.synced_at || null,
              last_edited_at: mergedRow.last_edited_at || null,
            }
            return next
          })
        }
      )
      .subscribe(onStatus)
    realtimeStatusChannelRef.current = statusChannel
  }

  const periodToFromDate = (period) => {
    if (!period || period === "all") return null
    const days = period === "30d" ? 30
      : period === "90d" ? 90
      : period === "180d" ? 180 : 30
    return new Date(
      Date.now() - days * 24 * 60 * 60 * 1000
    ).toISOString()
  }

  // Boot par sirf store row + realtime. Orders/Booked/Dashboard ab server-side hain; poora ordersData sirf P&L/Ads/Budget ke liye lazy load hota hai.
  const loadStoreAndRealtime = async (storeId) => {
    const expectedUserId = session?.user?.id
    const { data: storeData } = await fetchStoreRow(supabase, storeId)
    if (session?.user?.id !== expectedUserId || selectedStoreIdRef.current !== storeId) return
    if (!storeData) return
    setOrdersStore(storeData)
    setupRealtime(storeId, storeData.eneezam_id)
  }

  // the account, stores or look saved on the phone were old: read them again (the new answers are saved by now), at most once per start
  const bootDoneRef = useRef(false)
  useEffect(() => {
    bootAgainRef.current = () => {
      if (bootDoneRef.current || !session) return
      bootDoneRef.current = true
      setTimeout(async () => {
        await loadProfileAndStores()
        const id = selectedStoreIdRef.current
        if (!id) return
        const { data } = await fetchStoreRow(supabase, id)
        if (data && selectedStoreIdRef.current === id) setOrdersStore(data)
      }, 2500) // the other start-up answers are here too by then
    }
  })

  const autoLoadOrders = async (storeId, period = "30d") => {
    const fromDate = periodToFromDate(period)
    setOrdersLoading(true)
    const expectedUserId = session?.user?.id
    const isStale = () => session?.user?.id !== expectedUserId || selectedStoreIdRef.current !== storeId

    try {
      // statuses fetch ko stores fetch ka intezar nahi karna — dono ek sath shuru (fetchAllOrderStatuses ko sirf storeId chahiye).
      const __fetchStatusesStart = performance.now()
      const statusesPromise = fetchAllOrderStatuses(storeId, fromDate)
      statusesPromise.catch(() => {}) // stores fetch pehle fail/return ho to unhandled rejection na ho; asli error neeche await par throw hota hai
      const { data: storeData } = await fetchStoreRow(supabase, storeId)
      if (isStale()) return
      if (!storeData) { setOrdersLoading(false); return }
      setOrdersStore(storeData)
      const cacheId = storeData.eneezam_id

      let statuses
      try {
        statuses = await statusesPromise
        logDevMonitoring({ source: 'frontend', store_id: storeId, action: 'fetchOrderStatuses', status: 'success', duration_ms: Math.round(performance.now() - __fetchStatusesStart) })
      } catch (err) {
        logDevMonitoring({ source: 'frontend', store_id: storeId, action: 'fetchOrderStatuses', status: 'error', error_message: err.message, duration_ms: Math.round(performance.now() - __fetchStatusesStart) })
        throw err
      }
      if (isStale()) return
      const statusMap = {}
      statuses.forEach(s => { statusMap[s.order_id] = s })
      statusMapRef.current = statusMap

      const loadStartTime = new Date().toISOString()
      const __getCachedStart = performance.now()
      let cachedRaw
      try {
        cachedRaw = await getCachedOrders(cacheId, fromDate)
        logDevMonitoring({ source: 'frontend', store_id: storeId, action: 'getCachedOrders', status: 'success', duration_ms: Math.round(performance.now() - __getCachedStart) })
      } catch (err) {
        logDevMonitoring({ source: 'frontend', store_id: storeId, action: 'getCachedOrders', status: 'error', error_message: err.message, duration_ms: Math.round(performance.now() - __getCachedStart) })
        throw err
      }
      if (isStale()) return

      if (cachedRaw.length > 0) {
        rawOrdersRef.current = cachedRaw
        setOrdersData(rebuildOrdersData(cachedRaw, statusMap))
        setOrdersLoaded(true)
        setOrdersLoading(false)
        setupRealtime(storeId, cacheId)

        const lastSyncedAt = (await getMeta(`lastSyncedAt-${cacheId}`)) || "2000-01-01T00:00:00Z"
        setSyncStatusText(t('sync.checkingNew'))
        const __deltaSyncStart = performance.now()
        try {
          let from = 0
          let deltaOrders = []
          while (true) {
            const { data: deltaBatch, error } = await supabase
              .from("shopify_orders_cache")
              .select("raw_data")
              .eq("store_id", storeId)
              .gt("synced_at", lastSyncedAt)
              .order("synced_at", { ascending: true })
              .range(from, from + BATCH_SIZE - 1)
            if (error) break
            if (isStale()) return
            if (!deltaBatch || deltaBatch.length === 0) break
            deltaOrders = deltaOrders.concat(deltaBatch.map(r => r.raw_data))
            if (deltaBatch.length < BATCH_SIZE) break
            from += BATCH_SIZE
          }
          if (isStale()) return
          if (deltaOrders.length > 0) {
            await saveOrdersBulk(cacheId, deltaOrders)
            if (isStale()) return
            const merged = [...rawOrdersRef.current]
            deltaOrders.forEach(o => {
              const idx = merged.findIndex(m => m.id === o.id)
              if (idx >= 0) merged[idx] = o
              else merged.push(o)
            })
            rawOrdersRef.current = merged
            setOrdersData(rebuildOrdersData(merged, statusMap))
          }
          await setMeta(`lastSyncedAt-${cacheId}`, loadStartTime)
          logDevMonitoring({ source: 'frontend', store_id: storeId, action: 'deltaSync', status: 'success', duration_ms: Math.round(performance.now() - __deltaSyncStart) })
        } catch (err) {
          console.log("Delta sync error:", err.message)
          logDevMonitoring({ source: 'frontend', store_id: storeId, action: 'deltaSync', status: 'error', error_message: err.message, duration_ms: Math.round(performance.now() - __deltaSyncStart) })
        }
        if (!isStale()) setSyncStatusText("")
        return
      }

      const fetchFrom = fromDate || new Date(
        Date.now() - 30 * 24 * 60 * 60 * 1000
      ).toISOString()

      const { data: recentBatch, error: recentError } = await supabase
        .from("shopify_orders_cache")
        .select("raw_data")
        .eq("store_id", storeId)
        .gte("created_at", fetchFrom)
        .order("created_at", { ascending: false })
      if (recentError) throw recentError
      if (isStale()) return

      const recentRaw = (recentBatch || []).map(r => r.raw_data)
      rawOrdersRef.current = recentRaw
      setOrdersData(rebuildOrdersData(recentRaw, statusMap))
      setOrdersLoaded(true)
      setOrdersLoading(false)
      setupRealtime(storeId, cacheId)
      await saveOrdersBulk(cacheId, recentRaw)
      if (isStale()) return

      setSyncStatusText(t('sync.loadingOld'))
      try {
        let from = 0
        while (true) {
          const { data: olderBatch, error: olderError } = await supabase
            .from("shopify_orders_cache")
            .select("raw_data")
            .eq("store_id", storeId)
            .lt("created_at", fetchFrom)
            .order("created_at", { ascending: false })
            .range(from, from + BATCH_SIZE - 1)
          if (olderError) break
          if (isStale()) return
          if (!olderBatch || olderBatch.length === 0) break
          const olderRaw = olderBatch.map(r => r.raw_data)
          await saveOrdersBulk(cacheId, olderRaw)
          if (isStale()) return
          // Sirf "All Time" (fromDate null) mein purane orders UI state mein aate hain.
          // 30d/90d/180d mein ye orders period se bahar hain: IndexedDB mein save ho chuke (upar saveOrdersBulk),
          // lekin ordersData/rawOrdersRef mein merge nahi — memory aur render dono bachte hain.
          if (!fromDate) {
            const merged = [...rawOrdersRef.current, ...olderRaw]
            rawOrdersRef.current = merged
            setOrdersData(rebuildOrdersData(merged, statusMap))
          }
          if (olderBatch.length < BATCH_SIZE) break
          from += BATCH_SIZE
        }
        await setMeta(`lastSyncedAt-${cacheId}`, loadStartTime)
      } catch (err) {
        console.log("Background load error:", err.message)
      }
      if (!isStale()) setSyncStatusText("")
    } catch (err) {
      console.log("Orders load error:", err.message)
      if (!isStale()) {
        setOrdersLoading(false)
        setOrdersLoaded(true)
      }
    }
  }

  if (location.pathname === '/auth/callback') {
    return <ShopifyCallback />
  }

  if (location.pathname === '/auth/meta-callback') {
    return <MetaCallback />
  }

  // partners.eneezam.com: its own sign-in and pages (PartnerPortal), never the ERP
  if (isPartnerSite()) return <PartnerPortal />
  // supplier.eneezam.com and resellers.eneezam.com: the wholesale marketplace (market.js), their own sign-in
  if (isSupplierSite()) return <SupplierPortal />
  if (isResellerSite()) return <ResellerMarket />

  const LegalPage = LEGAL_ROUTES[location.pathname]
  if (LegalPage) return <div className="ne-public"><LegalPage /></div>

  if (loading) return <SplashScreen />
  if (!session) {
    const PublicPage = PUBLIC_ROUTES[location.pathname]
    // portal.eneezam.com serves the app (Login/Dashboard); eneezam.com (root) serves the
    // marketing site. Same Cloudflare Pages deployment on both domains — decided purely at
    // runtime via hostname, no separate build. Skipped on localhost/dev so local dev isn't
    // bounced cross-domain.
    if (!isDevEnv()) {
      const isPortalDomain = window.location.hostname === 'portal.eneezam.com'
      if (isPortalDomain && PublicPage) {
        window.location.href = 'https://eneezam.com' + location.pathname
        return <SplashScreen />
      }
      if (!PublicPage && !isPortalDomain) {
        window.location.href = 'https://portal.eneezam.com' + location.pathname
        return <SplashScreen />
      }
    }
    if (PublicPage) return <div className="ne-public"><PublicPage /></div>
    return <Login />
  }
  if (!profileLoaded) return <SplashScreen />
  if (!profile) return <PendingApprovalScreen onSignOut={() => signOutHere()} t={t} />
  if (profile.role !== 'creator' && !profile.approved) {
    if (profile.role !== 'admin') return <PendingApprovalScreen onSignOut={() => signOutHere()} t={t} />
    if (IN_APP) return <PendingApprovalScreen body={t('appPlan.inactive')} onSignOut={() => signOutHere()} t={t} />
    return <PlanCheckout onSignOut={() => signOutHere()} onActivated={planActivated} />
  }
  if (activeMenu === 'billing' || (profile.role !== 'creator' && billingAccess.state === 'locked')) {
    if (IN_APP && billingAccess.state !== 'locked') return <Navigate to="/home" replace />
    if (IN_APP) return <PendingApprovalScreen body={t('appPlan.inactive')} onSignOut={() => signOutHere()} t={t} />
    return <PlanCheckout key={selectedStoreId} storeId={selectedStoreId} locked={billingAccess.state === 'locked'} onExit={() => navigate('/home')} onSignOut={() => signOutHere()} onActivated={planActivated} />
  }
  if (activeMenu === 'master-dashboard/billing' && profile.role === 'creator') return <BillingAdmin onExit={() => navigate('/master-dashboard')} />
  if (activeMenu === 'master-dashboard/partners' && profile.role === 'creator') return <PartnersAdmin onExit={() => navigate('/master-dashboard')} />
  if (activeMenu === 'master-dashboard/nex' && profile.role === 'creator') return <NexAdmin onExit={() => navigate('/master-dashboard')} />
  if (activeMenu === 'master-dashboard/services' && profile.role === 'creator') return <ServicesAdmin onExit={() => navigate('/master-dashboard')} />
  if (activeMenu === 'master-dashboard/marketplace' && profile.role === 'creator') return <MarketAdmin onExit={() => navigate('/master-dashboard')} />
  if (activeMenu === 'master-dashboard/seo' && profile.role === 'creator') return <SeoAgent onExit={() => navigate('/master-dashboard')} />

  // /accounts is store-independent (account identity, not store access), so it renders here —
  // behind the session/profile/approval gates above but before the master-view and store gates.
  if (activeMenu === 'accounts') {
    return (
      <Accounts
        profile={profile}
        userEmail={session.user.email}
        emailVerified={!!session.user.email_confirmed_at}
        onProfileUpdated={(updated) => setProfile(updated)}
        onExit={() => (location.key !== 'default' ? navigate(-1) : navigate('/home'))}
      />
    )
  }

  if (profile.role === 'creator' && isMasterView) {
    return (
      <MasterDashboard
        allStores={allStores}
        allPlansList={allPlansList}
        allAddonsList={allAddonsList}
        onDenyOrDelete={handleDenyOrDeleteStore}
        pendingProfiles={pendingProfiles}
        onApprove={handleApprove}
        onEnterStore={handleEnterStore}
        onSignOut={() => signOutHere()}
        userEmail={session.user.email}
        cfUrl={CF_URL}
        onDataChanged={loadProfileAndStores}
        session={session}
        logActivity={logActivity}
        t={t}
      />
    )
  }

  // TASK 15: admin ka apna mini master dashboard (2+ brands ho tabhi sidebar se pohonch sakta hai)
  if (profile.role === 'admin' && isAdminMasterView) {
    return (
      <div className="ne-app-shell ne-master" style={{ height: '100%', overflow: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem 1.5rem', borderBottom: '1px solid var(--ne-border)' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{t('master.miniHeaderTitle')}</h1>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ne-muted)' }}>{session.user.email}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button onClick={() => setIsAdminMasterView(false)}
              style={{ padding: '6px 14px', borderRadius: 8, border: '1px solid var(--ne-border)', background: 'transparent', color: 'var(--ne-muted)', fontSize: 12, cursor: 'pointer' }}>
              {t('master.wapas')}
            </button>
            <button onClick={() => signOutHere()}
              style={{ padding: '6px 14px', borderRadius: 8, border: '1px solid var(--ne-border)', background: 'transparent', color: '#F26D6D', fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon name="logout" size={13} /> {t('action.logout')}
            </button>
          </div>
        </div>
        <div style={{ padding: '1.5rem' }}>
          <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
            {userStoresList.map(us => {
              const stats = adminStoreStats[us.store_id] || {}
              return (
                <div key={us.store_id} style={{ background: 'var(--ne-surface-2)', border: '1px solid var(--ne-border)', borderRadius: 14, padding: '16px', display: 'flex', flexDirection: 'column', gap: 10, boxShadow: '0 2px 8px rgba(0,0,0,.18)' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{us.stores?.store_name}</div>
                    <div style={{ fontSize: 12, color: 'var(--ne-muted)' }}>{us.stores?.shopify_url || t('common.shopifyNotConnected')}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <div style={{ flex: 1, background: 'var(--ne-success-soft)', borderRadius: 10, padding: '8px 4px', textAlign: 'center' }}>
                      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ne-success)' }}>{stats.today_count ?? '—'}</div>
                      <div style={{ fontSize: 9, color: 'var(--ne-muted)', marginTop: 2 }}>{t('master.today')}</div>
                    </div>
                    <div style={{ flex: 1, background: 'var(--ne-accent-soft)', borderRadius: 10, padding: '8px 4px', textAlign: 'center' }}>
                      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ne-accent)' }}>{stats.yesterday_count ?? '—'}</div>
                      <div style={{ fontSize: 9, color: 'var(--ne-muted)', marginTop: 2 }}>{t('master.yesterday')}</div>
                    </div>
                    <div style={{ flex: 1, background: 'var(--ne-warning-soft)', borderRadius: 10, padding: '8px 4px', textAlign: 'center' }}>
                      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ne-warning)' }}>{stats.approved_count ?? '—'}</div>
                      <div style={{ fontSize: 9, color: 'var(--ne-muted)', marginTop: 2 }}>{t('master.approvedStat')}</div>
                    </div>
                  </div>
                  <button onClick={() => { setIsAdminMasterView(false); handleSwitchStore(us.store_id) }}
                    style={{ padding: '9px', borderRadius: 10, border: 'none', background: 'var(--ne-grad)', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                    → {t('master.enter')}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  if (!selectedStoreId) return <SplashScreen />
  const isAdminOnlyPage = activeMenu === 'master-dashboard/dev-monitor' ||
    activeMenu === 'master-dashboard/gemini-monitor' || activeMenu === 'master-dashboard/ui-editor' || activeMenu === 'master-dashboard/agnes-monitor'
  // Orders load hone tak poori app block nahi hoti: shell (sidebar/topbar) foran dikhta hai, aur sirf
  // orders-dependent pages ke content area mein PageSkeleton dikhta hai.
  const ordersPending = !ordersLoaded && !isAdminOnlyPage
  // Store-dependent pages sirf ordersStore (store row) chahte hain, jo orders se pehle set hota hai — orders load hone ka intezar nahi.
  const storePending = !ordersStore && !isAdminOnlyPage
  const ORDERS_DEPENDENT_PAGES = ['ads', 'budget']
  const STORE_DEPENDENT_PAGES = ['orders', 'pnl', 'products', 'finance-statement', 'nex-statement', 'courier', 'courier-dashboard', 'courier-dashboard/detailed', 'returns']

  const currentUserStoreEntry = userStoresList.find(us => us.store_id === selectedStoreId)
  const isStaff = profile.role === 'staff'
  const staffPermissions = currentUserStoreEntry?.permissions || []
  const mayOpen = (moduleId) => (!isStaff || staffPermissions.includes(moduleId)) && !disabledModuleKeys.has(moduleId)
  // the last known answer until the worker's comes, so the menu does not jump
  const adsOn = adsService?.storeId === selectedStoreId ? adsService.on : (() => { try { return localStorage.getItem(`ne_svc_ads_${selectedStoreId}`) === '1' } catch { return false } })()
  const hasAccess = (moduleId) => mayOpen(moduleId) && (moduleId !== 'ads' || adsOn)

  // Admin UI overhaul (Part A2): reorganized into a flat/nested structure instead of the
  // old flat-with-group-label scheme. Items with a `parent` id render as an indented child
  // under that parent (expanded sidebar) or inside a hover flyout (collapsed sidebar) —
  // see renderTopLevelEntry below. Only two real group headings remain ("Courier Payments",
  // "Sales channels"); everything else is ungrouped. whatsapp/courier-connect/meta-connect/
  // team/activity-log are intentionally NOT listed here any more — Part A4/A5 moved them
  // into the new Settings sub-nav (Settings.jsx), reusing the exact same hasAccess/role
  // gating at their unchanged render blocks further down, just reached via a different
  // entry point.
  const allMenuItems = [
    { id: 'home', label: t('nav.home') },
    { id: 'orders', label: t('nav.orders') },
    { id: 'courier', label: t('nav.courier'), parent: 'orders' },
    { id: 'returns', label: t('nav.returns'), parent: 'orders' },
    { id: 'products', label: t('nav.products') },
    { id: 'dashboard', label: t('nav.dashboard') },
    { id: 'courier-dashboard', label: t('nav.courier-dashboard'), parent: 'dashboard' },
    { id: 'daily-report', label: t('nav.daily-report'), parent: 'dashboard' },
    { id: 'pnl', label: t('nav.pnl') },
    { id: 'ledger', label: t('nav.ledger'), parent: 'pnl' },
    { id: 'budget', label: t('nav.budget'), parent: 'pnl' },
    // Shopify-style sections: a group is not a page, it opens its pages (inline when one of them is open, flyout otherwise)
    { id: 'group:courier-payments', label: t('nav.group.courierPayments'), isGroup: true },
    // DEX Statement only with the store's own DEX account connected, NeX Statement only once its NeX KYC is approved
    // (unknown yet = shown, so a slow answer never hides a page that should be there)
    ...(courierConn?.storeId === selectedStoreId && !courierConn.dex ? [] : [{ id: 'finance-statement', label: t('nav.finance-statement'), parent: 'group:courier-payments' }]),
    ...(courierConn?.storeId === selectedStoreId && !courierConn.nex ? [] : [{ id: 'nex-statement', label: 'NeX Statement', parent: 'group:courier-payments' }]),
    { id: 'group:sales-channels', label: t('nav.group.salesChannels'), isGroup: true },
    { id: 'online-store', label: t('nav.online-store'), parent: 'group:sales-channels' },
    { id: 'online-store/collections', label: 'Collections', parent: 'group:sales-channels' },
    { id: 'online-store/menus', label: 'Menus', parent: 'group:sales-channels' },
    { id: 'online-store/campaigns', label: 'Campaigns & Upsell', parent: 'group:sales-channels' },
    { id: 'online-store/social-proof', label: 'Social proof', parent: 'group:sales-channels' },
    { id: 'online-store/reviews', label: 'Reviews', parent: 'group:sales-channels' },
    { id: 'store-connect', label: t('nav.store-connect'), parent: 'group:sales-channels' },
    { id: 'ads', label: t('nav.ads'), parent: 'group:sales-channels' },
    { id: 'suggestions', label: t('nav.suggestions') },
    // wholesale marketplace: buy from eNeezam's verified suppliers (ResellerMarket, also on resellers.eneezam.com)
    { id: 'wholesale', label: 'Wholesale Market' },
  ]

  const alwaysVisibleIds = ['home']
  // menuItems only used for the "coming soon" placeholder fallback below — the title-bar
  // lookup and sidebar rendering use pageTitleLookup/topLevelEntries (defined next), since
  // whatsapp/courier-connect/meta-connect/team/activity-log/settings are no longer part of
  // allMenuItems but are still real routable pages.
  const menuItems = allMenuItems.filter(m => hasAccess(m.id) || alwaysVisibleIds.includes(m.id))
  const fullScreenModules = ['orders', 'courier-dashboard/detailed', 'master-dashboard/dev-monitor', 'master-dashboard/gemini-monitor', 'master-dashboard/ui-editor']
  // fullScreenModules hides the topbar; Orders keeps that but still gets the rounded content card.
  const noCardModules = fullScreenModules.filter(m => m !== 'orders')
  const currentStoreInfo = userStoresList.find(us => us.store_id === selectedStoreId)?.stores

  // Flat lookup (unlike menuItems) so the page title / "coming soon" fallback still resolve
  // correctly for pages that moved out of the sidebar entirely (Settings sub-nav items) or
  // that only ever had a hidden/indirect route (theme-editor, courier-dashboard/detailed).
  const pageTitleLookup = [
    ...allMenuItems,
    { id: 'settings', label: t('nav.settings') },
    { id: 'whatsapp', label: t('nav.whatsapp') },
    { id: 'courier-connect', label: t('nav.courier-connect') },
    { id: 'meta-connect', label: t('nav.meta-connect') },
    { id: 'team', label: t('nav.team') },
    { id: 'activity-log', label: t('nav.activity-log') },
  ]

  // Part A2/B3: build the sidebar's top-level entries with their (optional) children and
  // (optional) group heading, in original order. A parent's children are resolved
  // independently of the parent's own hasAccess check, so hiding a parent module never
  // hides an otherwise-accessible child's visibility logic — though visually a hidden
  // parent does mean its children have no visible row to nest under, same tradeoff as the
  // user's explicit request to nest courier/returns under orders, ledger/budget under pnl,
  // and courier-dashboard under dashboard.
  let lastGroupHeading = null
  const topLevelEntries = allMenuItems
    .filter(m => !m.parent)
    .map(item => {
      const children = allMenuItems.filter(c => c.parent === item.id && (hasAccess(c.id) || alwaysVisibleIds.includes(c.id)))
      const groupHeading = item.group && item.group !== lastGroupHeading ? item.group : null
      lastGroupHeading = item.group || null
      return { item, children, groupHeading }
    })
    // a group (not a page) shows when at least one of its pages may be opened
    .filter(e => e.item.isGroup ? e.children.length > 0 : (hasAccess(e.item.id) || alwaysVisibleIds.includes(e.item.id)))
  // a group id opens its first page
  const resolveMenuId = (id) => {
    if (!String(id).startsWith('group:')) return id
    return topLevelEntries.find(e => e.item.id === id)?.children[0]?.id || 'home'
  }

  const closeDrawer = () => setMobileDrawerOpen(false)

  const sidebarExpanded = sidebarOpen || mobileDrawerOpen
  const openNavHover = (entry, el, kind) => {
    if (isMobile) return // touch: no hover tooltips or flyouts
    clearTimeout(navHoverTimer.current)
    const r = el.getBoundingClientRect()
    // x comes from the sidebar's own edge (not the row's edge) so the tooltip / flyout always clears the sidebar by the same gap
    const sb = el.closest('.ne-sidebar')
    const sr = sb ? sb.getBoundingClientRect() : r
    setNavHover({ kind, item: entry.item, children: entry.children, rect: { top: r.top, right: sr.right, left: sr.left, height: r.height } })
  }
  // Short delay so the pointer can cross the gap between a nav row and its flyout.
  // A tooltip/flyout waits a moment before closing: a tip that vanished the instant the pointer left made the
  // labels feel like they flashed; moving to the next icon still replaces it at once (openNavHover).
  const closeNavHoverSoon = () => {
    clearTimeout(navHoverTimer.current)
    navHoverTimer.current = setTimeout(() => setNavHover(null), 220)
  }
  const keepNavHover = () => clearTimeout(navHoverTimer.current)
  const isRtlUi = () => (document.documentElement.dir || document.body.dir || 'ltr') === 'rtl'
  const tipX = (r) => placeTip({ edge: { left: r.left, right: r.right }, vp: { w: window.innerWidth, h: window.innerHeight }, rtl: isRtlUi() })
  const goToMenu = (id) => { setActiveMenu(resolveMenuId(id)); setNavHover(null); closeDrawer() }
  // Menu sheet / bottom bar: the sheet's own history entry is replaced by the page, so Back from the page does not reopen the sheet
  const goFromSheet = (id) => { setMobileMenuOpen(false); navigate(`/${resolveMenuId(id)}`, { replace: true }) }
  const mobileTabIds = pickBottomTabs(hasAccess)
  const mobileTabs = mobileTabIds.map((id) => ({ id, label: allMenuItems.find((m) => m.id === id)?.label || id, icon: NAV_ICONS[id] }))
  const mobileDots = notifCount > 0 ? ['orders'] : []

  const renderNavItem = (item, { sub, onHover, openGroup } = {}) => (
    <div key={item.id}
      onMouseEnter={(e) => { prefetchPage(item.id); if (onHover) onHover(e.currentTarget) }}
      onMouseLeave={onHover ? closeNavHoverSoon : undefined}
      onTouchStart={() => prefetchPage(item.id)}
      onClick={() => goToMenu(item.id)}
      className={`ne-navitem${navMenu === item.id ? ' active' : ''}${sub ? ' ne-navitem-sub' : ''}${item.isGroup && openGroup ? ' ne-navgroup-open' : ''}`}>
      <span className="ne-ic">{NAV_ICONS[item.id]}</span>
      {(sidebarOpen || mobileDrawerOpen) && <span className="ne-navtext">{item.label}</span>}
      {item.isGroup && (sidebarOpen || mobileDrawerOpen) && <span className="ne-navgroup-chev"><Icon name="chevronRight" size={12} /></span>}
      {item.id === 'orders' && notifCount > 0 && !(sidebarOpen || mobileDrawerOpen) && (
        // collapsed: a small dot on the icon's corner, out of the layout, so the icon never moves
        <span className="ne-navdot" aria-hidden="true" />
      )}
      {item.id === 'orders' && notifCount > 0 && (sidebarOpen || mobileDrawerOpen) && (
        <span style={{ marginLeft: 'auto', background: 'var(--ne-danger)', color: '#fff', borderRadius: 10, fontSize: 9, fontWeight: 700, padding: '1px 6px', minWidth: 16, textAlign: 'center', flexShrink: 0 }}>
          {notifCount > 99 ? '99+' : notifCount}
        </span>
      )}
    </div>
  )

  // Expanded: only the active parent shows its children inline; other parents show a hover
  // flyout. Collapsed: every parent with children gets a flyout, the rest a one-line tooltip.
  const renderTopLevelEntry = (entry) => {
    const hasKids = entry.children.length > 0
    if (!sidebarExpanded) {
      return renderNavItem(entry.item, { onHover: (el) => openNavHover(entry, el, hasKids ? 'flyout' : 'label') })
    }
    if (!hasKids) return renderNavItem(entry.item)
    const isActiveParent = navMenu === entry.item.id ||
      entry.children.some(c => navMenu === c.id || String(navMenu || '').startsWith(`${c.id}/`))
    if (!isActiveParent) {
      return renderNavItem(entry.item, { onHover: (el) => openNavHover(entry, el, 'flyout') })
    }
    return (
      <div key={entry.item.id}>
        {renderNavItem(entry.item, { openGroup: true })}
        <div className="ne-navchildren">
          {entry.children.map(c => renderNavItem(c, { sub: true }))}
        </div>
      </div>
    )
  }

  return (
    <div className="ne-app-shell">
      <LoadingBar />
      {isMobile && <PullToRefresh />}
      <div className="ne-app">

        {showQuotaBanner && (
          <div style={{ position: 'fixed', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 2000000, maxWidth: '92vw', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 10, background: 'var(--ne-warning-soft)', border: '1px solid var(--ne-warning)', color: 'var(--ne-warning)', fontSize: 12.5, boxShadow: '0 8px 24px rgba(0,0,0,.3)' }}>
            <Icon name="warning" size={14} />
            <span>{t('quota.warningTemplate').replace('{remaining}', quotaRemaining)}</span>
            <button onClick={dismissQuotaBanner} style={{ background: 'transparent', border: 'none', color: 'var(--ne-warning)', cursor: 'pointer', fontWeight: 700, fontSize: 12, flexShrink: 0 }}>
              {t('common.dismiss')}
            </button>
          </div>
        )}

        {!IN_APP && (billingAccess.state === 'ending' || billingAccess.state === 'grace') && profile?.role === 'admin' && (
          <button onClick={() => navigate('/billing')} style={{ position: 'fixed', bottom: isMobile ? 76 : 16, left: '50%', transform: 'translateX(-50%)', zIndex: 2000000, maxWidth: '92vw', padding: '10px 16px', borderRadius: 10, background: 'var(--ne-warning-soft)', border: '1px solid var(--ne-warning)', color: 'var(--ne-warning)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', boxShadow: '0 8px 24px rgba(0,0,0,.3)' }}>
            {billingAccess.state === 'grace' ? t('billing.ended') : t('billing.ending').replace('{days}', billingAccess.days)}
          </button>
        )}

        {reminderPopupOpen && !IN_APP && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000001 }}>
            <div style={{ background: 'var(--ne-surface-2)', border: '1px solid var(--ne-border)', borderRadius: 16, width: 380, maxWidth: '92vw', padding: '20px' }}>
              <p style={{ fontSize: 13.5, color: 'var(--ne-text)', margin: '0 0 16px', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                {storeSubscription?.reminder_message || 'Aapki subscription payment pending hai — meherbani karke jald payment complete karein taake service bila rukawat jari rahe.'}
              </p>
              <button onClick={() => setReminderPopupOpen(false)}
                style={{ width: '100%', padding: '10px', borderRadius: 9, border: 'none', background: 'var(--ne-grad)', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                {t('common.dismiss')}
              </button>
            </div>
          </div>
        )}

        {/* Dev Monitor (aur ab Gemini Usage Monitor) apna standalone full-page layout rakhte
            hain (jaisa Master Dashboard) — isliye yahan bhi sidebar/drawer-backdrop hide karte
            hain, fullScreenModules se alag (woh sirf topbar hide karta hai, orders/
            courier-dashboard/detailed ke liye sidebar zaroori rehti hai — in monitoring pages
            ke liye scoped check separately rakha gaya hai). */}
        {activeMenu !== 'master-dashboard/dev-monitor' && activeMenu !== 'master-dashboard/gemini-monitor' && (
          <>
            {mobileDrawerOpen && <div className="ne-drawer-backdrop open" onClick={closeDrawer} />}

            <div className={`ne-sidebar${sidebarOpen ? '' : ' collapsed'}${mobileDrawerOpen ? ' open' : ''}${activeMenu === 'settings' ? ' ne-sidebar-dimmed' : ''}`}>
          {/* Part E1 — fixed top region: logo/collapse + search trigger, never scrolls. */}
          <div className="ne-sidebar-top">
            <div className="ne-brand-row">
              {(sidebarOpen || mobileDrawerOpen) ? (
                <>
                  <span style={{ display: 'flex' }}><Monogram size={22} /></span>
                  <SidebarToggleTip label={t('sidebar.collapseTooltip')} placement="bottom" style={{ marginLeft: 'auto' }}>
                    <button className="ne-collapse-btn" onClick={() => { setSidebarOpen(false); setNavHover(null) }} aria-label={t('sidebar.collapseTooltip')}><Icon name="sidebarToggle" size={18} /></button>
                  </SidebarToggleTip>
                </>
              ) : (
                <CollapsedLogoToggle label={t('sidebar.expandTooltip')} onExpand={() => { setSidebarOpen(true); setNavHover(null) }} />
              )}
            </div>

            <div onClick={() => setSearchOpen(true)} className="ne-navitem ne-search-trigger" title={!sidebarOpen ? t('search.triggerLabel') : ''}>
              <span className="ne-ic"><Icon name="search" size={14} /></span>
              {(sidebarOpen || mobileDrawerOpen) && (
                <>
                  <span className="ne-navtext">{t('search.triggerLabel')}</span>
                  <span className="ne-search-kbd">Ctrl K</span>
                </>
              )}
            </div>
          </div>

          {/* Part E1 — scrollable middle region: nav groups only. */}
          <div className="ne-sidebar-scroll" onScroll={() => setNavHover(null)}>
            {topLevelEntries.map(entry => (
              <div key={entry.item.id}>
                {entry.groupHeading && (sidebarOpen || mobileDrawerOpen) && <div className="ne-navlabel">{entry.groupHeading}</div>}
                {renderTopLevelEntry(entry)}
              </div>
            ))}
          </div>

          {/* Part E1 — fixed bottom region: store/brand identity + bell + Settings, pinned. */}
          <div className="ne-sidebar-bottom">
            <div className="ne-sidebar-bottomrow">
              <div ref={brandBtnRef} onClick={() => setBrandPopupOpen(v => !v)} className="ne-brandname-btn">
                <Icon name="store" size={13} />
                {(sidebarOpen || mobileDrawerOpen) && <span>{currentStoreInfo?.store_name || t('master.myBrands')}</span>}
              </div>
              {(sidebarOpen || mobileDrawerOpen) && <NotificationBell cfUrl={CF_URL} session={session} storeId={selectedStoreId} t={t} onGo={(p) => navigate(`/${p}`)} />}
              {brandPopupOpen && !isMobile && (
                <BrandSwitcherPopup
                  currentStoreInfo={currentStoreInfo}
                  userStoresList={userStoresList}
                  selectedStoreId={selectedStoreId}
                  onSwitchStore={(id) => { handleSwitchStore(id); setBrandPopupOpen(false) }}
                  profile={profile}
                  userEmail={session.user.email}
                  onOpenMasterDashboard={() => { navigate('/master-dashboard'); setSelectedStoreId(null); setOrdersLoaded(false); hasStartedLoadRef.current = false; hasStartedBookedLoadRef.current = false; closeDrawer(); setBrandPopupOpen(false) }}
                  onSignOut={() => signOutHere()}
                  onClose={() => setBrandPopupOpen(false)}
                  anchorRef={brandBtnRef}
                  t={t}
                />
              )}
            </div>

            {profile.role === 'admin' && userStoresList.length > 1 && (sidebarOpen || mobileDrawerOpen) && (
              <button onClick={() => { setIsAdminMasterView(true); closeDrawer() }}
                style={{ width: '100%', padding: '7px', borderRadius: 8, border: '1px solid #232A52', background: 'transparent', color: '#8C93C4', fontSize: 11.5, cursor: 'pointer', marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Icon name="store" size={12} /> {t('master.myBrands')}
              </button>
            )}

            <div
              onClick={() => goToMenu('settings')}
              onMouseEnter={(e) => { if (!sidebarExpanded) openNavHover({ item: { id: 'settings', label: t('nav.settings') }, children: [] }, e.currentTarget, 'label') }}
              onMouseLeave={() => { if (!sidebarExpanded) closeNavHoverSoon() }}
              className={`ne-navitem${activeMenu === 'settings' ? ' active' : ''}`}>
              <span className="ne-ic">{NAV_ICONS.settings}</span>
              {(sidebarOpen || mobileDrawerOpen) && <span className="ne-navtext">{t('nav.settings')}</span>}
            </div>

            {(sidebarOpen || mobileDrawerOpen) ? (
              <div style={{ display: 'flex', gap: 8, marginTop: 8, marginBottom: 8 }}>
                <button onClick={() => setTheme(th => th === 'dark' ? 'light' : 'dark')} title={t('theme.toggle')}
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', height: 34, borderRadius: 9, border: '1px solid #232A52', background: 'rgba(255,255,255,.04)', color: '#EEF0FF', cursor: 'pointer' }}>
                  {theme === 'dark' ? <SunIcon style={{ width: 15, height: 15 }} /> : <MoonIcon style={{ width: 15, height: 15 }} />}
                </button>
                <button onClick={() => setLang(lang === 'ur' ? 'en' : 'ur')} title={t('lang.switch')}
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, height: 34, borderRadius: 9, border: '1px solid #232A52', background: 'rgba(255,255,255,.04)', color: '#EEF0FF', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>
                  <GlobeIcon style={{ width: 15, height: 15 }} /> {lang.toUpperCase()}
                </button>
              </div>
            ) : (
              <button onClick={() => setTheme(th => th === 'dark' ? 'light' : 'dark')} title={t('theme.toggle')}
                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', height: 34, borderRadius: 9, border: '1px solid #232A52', background: 'rgba(255,255,255,.04)', color: '#EEF0FF', cursor: 'pointer', marginTop: 8, marginBottom: 8 }}>
                {theme === 'dark' ? <SunIcon style={{ width: 15, height: 15 }} /> : <MoonIcon style={{ width: 15, height: 15 }} />}
              </button>
            )}
          </div>
        </div>
          </>
        )}

        {navHover && navHover.kind === 'flyout' && (
          <div className="ne-navflyout"
            style={{ ...tipX(navHover.rect), top: Math.max(8, Math.min(navHover.rect.top, window.innerHeight - ((navHover.children.length + (navHover.item.isGroup ? 0 : 1)) * 32 + 48))) }}
            onMouseEnter={keepNavHover} onMouseLeave={closeNavHoverSoon}>
            <div className="ne-navflyout-title">{navHover.item.label}</div>
            {/* a parent that is a page itself (Dashboard, Orders, P&L) is listed first, so it is clear it opens too */}
            {[...(navHover.item.isGroup ? [] : [navHover.item]), ...navHover.children].map(c => (
              <div key={c.id}
                className={`ne-navflyout-item${navMenu === c.id ? ' active' : ''}`}
                onMouseEnter={() => prefetchPage(c.id)}
                onClick={() => goToMenu(c.id)}>
                {c.label}
              </div>
            ))}
          </div>
        )}
        {navHover && navHover.kind === 'label' && (
          <span className="ne-toggle-tip ne-toggle-tip-right" style={{ ...tipX(navHover.rect), top: navHover.rect.top + navHover.rect.height / 2, ...(isRtlUi() ? { transform: 'translateY(-50%)' } : null) }}>
            {navHover.item.label}
          </span>
        )}

        {whatsNewOpen && !showReleasePopup && <WhatsNew onClose={() => setWhatsNewOpen(false)} t={t} />}

        {isMobile && activeMenu !== 'master-dashboard/dev-monitor' && activeMenu !== 'master-dashboard/gemini-monitor' && (
          <>
            <MobileBottomNav tabs={mobileTabs} activeId={activeTabFor(navMenu, mobileTabIds)} onSelect={(id) => { setMobileMenuOpen(false); setActiveMenu(id) }}
              onMenu={() => setMobileMenuOpen((v) => !v)} menuOpen={mobileMenuOpen} menuLabel={t('mobile.menu')} dotIds={mobileDots}
              onSearch={() => setSearchOpen(true)} searchLabel={t('search.triggerLabel')} />
            <MobileMenuSheet open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} entries={topLevelEntries} icons={NAV_ICONS}
              activeId={navMenu} onGo={goFromSheet} title={t('mobile.menu')} closeLabel={t('mobile.close')} dotIds={mobileDots}
              onSettings={() => goFromSheet('settings')} settingsLabel={t('nav.settings')}>
              <div className="ne-mmenu-toggles">
                <button onClick={() => setTheme(th => th === 'dark' ? 'light' : 'dark')}>
                  {theme === 'dark' ? <SunIcon style={{ width: 16, height: 16 }} /> : <MoonIcon style={{ width: 16, height: 16 }} />} {t('theme.toggle')}
                </button>
                <button onClick={() => setLang(lang === 'ur' ? 'en' : 'ur')}>
                  <GlobeIcon style={{ width: 16, height: 16 }} /> {lang.toUpperCase()}
                </button>
              </div>
            </MobileMenuSheet>
          </>
        )}

        {searchOpen && (
          <GlobalSearch
            storeId={selectedStoreId}
            storeName={currentStoreInfo?.store_name}
            onNavigate={setActiveMenu}
            onClose={() => setSearchOpen(false)}
            settingsSections={[
              { id: 'accounts-profile', label: t('settings.myProfile'), menu: 'accounts' },
              { id: 'accounts-password', label: t('settings.changePassword'), menu: 'accounts' },
              ...(IN_APP ? [] : [{ id: 'plan-billing', label: t('billing.title'), menu: 'billing' }]),
              { id: 'whatsapp', label: t('nav.whatsapp'), menu: 'settings?section=whatsapp' },
              { id: 'courier-connect', label: t('nav.courier-connect'), menu: 'settings?section=courier-connect' },
              { id: 'meta-connect', label: t('nav.meta-connect'), menu: 'settings?section=meta-connect' },
              { id: 'general', label: t('settings.general'), menu: 'settings?section=general' },
              { id: 'notifications', label: t('settings.notifications'), menu: 'settings?section=notifications' },
              { id: 'neezi-ads', label: 'Neezi Ads', menu: 'settings?section=neezi-ads' },
              { id: 'cs-support', label: 'CS Support', menu: 'settings?section=cs-support' },
              { id: 'payment-settings', label: t('settings.payments'), menu: 'settings?section=payment-settings' },
              { id: 'tax-settings', label: t('settings.taxes'), menu: 'settings?section=tax-settings' },
              { id: 'checkout-settings', label: t('settings.checkout'), menu: 'settings?section=checkout-settings' },
              { id: 'shipping-settings', label: t('settings.shipping'), menu: 'settings?section=shipping-settings' },
              { id: 'team', label: t('nav.team'), menu: 'settings?section=team' },
              { id: 'activity-log', label: t('nav.activity-log'), menu: 'settings?section=activity-log' },
            ]}
            t={t}
          />
        )}

        <div className="ne-main">
          {isMobile && (
            <MobileTopBar title={pageTitleLookup.find(m => m.id === navMenu)?.label || t('nav.home')}
              storeName={currentStoreInfo?.store_name || t('master.myBrands')} storeLabel={t('master.myBrands')}
              storeRef={mobileBrandRef} onStore={() => setBrandPopupOpen((v) => !v)}
              bell={<NotificationBell cfUrl={CF_URL} session={session} storeId={selectedStoreId} t={t} onGo={(p) => navigate(`/${p}`)} />} />
          )}
          {isMobile && brandPopupOpen && (
            <BrandSwitcherPopup
              currentStoreInfo={currentStoreInfo}
              userStoresList={userStoresList}
              selectedStoreId={selectedStoreId}
              onSwitchStore={(id) => { handleSwitchStore(id); setBrandPopupOpen(false) }}
              profile={profile}
              userEmail={session.user.email}
              onOpenMasterDashboard={() => { navigate('/master-dashboard'); setSelectedStoreId(null); setOrdersLoaded(false); hasStartedLoadRef.current = false; hasStartedBookedLoadRef.current = false; setBrandPopupOpen(false) }}
              onSignOut={() => signOutHere()}
              onClose={() => setBrandPopupOpen(false)}
              anchorRef={mobileBrandRef}
              t={t}
            />
          )}
          {!isMobile && !fullScreenModules.includes(navMenu) && (
            <div className={`ne-topbar${activeMenu === 'settings' || activeMenu === 'online-store' ? ' ne-topbar-hide-desktop' : ''}`}>
              <button className="ne-hamburger" onClick={() => setMobileDrawerOpen(true)}>☰</button>
              <h1 className="ne-page-title">
                {pageTitleLookup.find(m => m.id === navMenu)?.label}
                {syncStatusText && <span className="ne-sync-status" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="pending" size={11} /> {syncStatusText}</span>}
              </h1>
              <SyncStatusBadge />
              <div className="ne-userchip">
                <InitialsAvatar name={profile?.full_name || session.user.email} size={28} />
                <span>{session.user.email}</span>
              </div>
            </div>
          )}

          {!isMobile && fullScreenModules.includes(navMenu) && (
            <button className="ne-hamburger" onClick={() => setMobileDrawerOpen(true)} style={{ position: 'absolute', top: 10, left: 10, zIndex: 50 }}>☰</button>
          )}

          <div data-ne-page={navMenu} onClickCapture={IN_APP ? touchPage : undefined} onInputCapture={IN_APP ? touchPage : undefined} className={`ne-content${activeMenu === 'settings' ? ' ne-content-settings' : noCardModules.includes(navMenu) ? ' ne-content-fullscreen' : fullScreenModules.includes(navMenu) ? ' ne-content-notopbar' : ''}`}>
          {IN_APP && <AppPushCard userId={session.user.id} show={activeMenu === 'home'} t={t} />}
          {IN_APP && <InstantNote note={instantNote} onUse={showNewData} t={t} />}
          <ErrorBoundary key={`${activeMenu}:${pageTurn}`}>
            {((ordersPending && ORDERS_DEPENDENT_PAGES.includes(activeMenu)) || (storePending && STORE_DEPENDENT_PAGES.includes(activeMenu))) && hasAccess(activeMenu) && <PageSkeletonFor menu={activeMenu} />}
            {activeMenu === 'orders' && hasAccess('orders') && !storePending && (
              <Orders
                ordersStore={ordersStore} setOrdersStore={setOrdersStore}
                cfUrl={CF_URL}
                fetcher={monitoredFetch}
                liveVersion={liveVersion}
                bumpLive={bumpLive}
                only={onlyFor(only, 'orders', ordersStore?.id)} onShowAll={showAllOrders}
              />
            )}
            {orderDetailId && hasAccess('orders') && !storePending && selectedStoreId && !storeParam && (
              <OrderDetail orderId={orderDetailId} storeId={selectedStoreId} cfUrl={CF_URL} />
            )}
            {activeMenu === 'home' && (
              <AppHome storeId={selectedStoreId} storeName={currentStoreInfo?.store_name} apiBase={CF_URL} fetcher={monitoredFetch} onNavigate={setActiveMenu} canOpen={hasAccess} liveVersion={liveVersion} />
            )}
            {activeMenu === 'dashboard' && hasAccess('dashboard') && selectedStoreId && (
              <Dashboard storeId={selectedStoreId} apiBase={CF_URL} fetcher={monitoredFetch} liveVersion={liveVersion} />
            )}
            {activeMenu === 'store-connect' && hasAccess('store-connect') && <StoreConnect storeId={selectedStoreId} />}
            {activeMenu === 'online-store' && hasAccess('online-store') && (
              <OnlineStore
                storeId={selectedStoreId}
                onNavigate={setActiveMenu}
                onOpenThemeEditor={(themeId) => { setEditingThemeId(themeId); setActiveMenu('theme-editor') }}
              />
            )}
            {activeMenu === 'theme-editor' && hasAccess('online-store') && (
              <ThemeEditorPage
                storeId={selectedStoreId}
                themeId={editingThemeId}
                onNavigate={setActiveMenu}
                onOpenThemeEditor={setEditingThemeId}
              />
            )}
            {activeMenu === 'products' && hasAccess('products') && !storePending && (
              <ProductsManagement storeId={selectedStoreId} ordersStore={ordersStore} cfUrl={CF_URL} />
            )}
            {activeMenu === 'finance-statement' && hasAccess('finance-statement') && !storePending && (
              <FinanceStatement key="dex" storeId={selectedStoreId} ordersStore={ordersStore} cfUrl={CF_URL} isCreator={profile.role === 'creator'} courier="dex" />
            )}
            {activeMenu === 'nex-statement' && hasAccess('finance-statement') && !storePending && (
              <FinanceStatement key="nex" storeId={selectedStoreId} ordersStore={ordersStore} cfUrl={CF_URL} isCreator={false} courier="nex" />
            )}
            {activeMenu === 'meta-connect' && hasAccess('meta-connect') && <MetaConnect storeId={selectedStoreId} storeName={currentStoreInfo?.store_name} />}
            {activeMenu === 'ads' && hasAccess('ads') && !ordersPending && (
              <AdsAnalytics ordersData={ordersData} storeId={selectedStoreId} ordersStore={ordersStore} cfUrl={CF_URL} />
            )}
            {activeMenu === 'ads' && mayOpen('ads') && !adsOn && adsService?.storeId === selectedStoreId && (
              <div style={{ padding: '3rem 1rem', textAlign: 'center', display: 'grid', gap: 12, justifyItems: 'center', color: 'var(--ne-text)' }}>
                <Icon name="megaphone" size={30} />
                <b style={{ fontSize: 16 }}>Meta Ads abhi off hai</b>
                <span style={{ color: 'var(--ne-muted)', fontSize: 13, maxWidth: 420 }}>Yeh page Neezi Ads service ke sath khulta hai.{isStaff ? ' Store owner Settings se apply kar sakta hai.' : ''}</span>
                {!isStaff && <button onClick={() => navigate('/settings?section=neezi-ads')} style={mBtn(true)}>Neezi Ads dekhein</button>}
              </div>
            )}
            {activeMenu === 'courier' && hasAccess('courier') && !storePending && (
              <BookedOrders storeId={selectedStoreId} ordersStore={ordersStore} fetcher={monitoredFetch} liveVersion={liveVersion} only={onlyFor(only, 'courier', selectedStoreId)} onShowAll={showAllOrders} />
            )}
            {activeMenu === 'courier-connect' && hasAccess('courier-connect') && (
              <CourierConnect storeId={selectedStoreId} />
            )}
            {activeMenu === 'whatsapp' && hasAccess('whatsapp') && <div style={isMobile ? { padding: 12 } : undefined}><WhatsApp storeId={selectedStoreId} role={profile?.role} /></div>}
            {activeMenu === 'team' && (profile.role === 'admin' || profile.role === 'creator') && (
              <Team storeId={selectedStoreId} storeName={currentStoreInfo?.store_name || ordersStore?.store_name} eneezamId={currentStoreInfo?.eneezam_id || ordersStore?.eneezam_id} cfUrl={CF_URL} />
            )}
            {activeMenu === 'activity-log' && (profile.role === 'admin' || profile.role === 'creator') && (
              <ActivityLog storeId={selectedStoreId} />
            )}
            {activeMenu === 'settings' && (
              <Settings
                profile={profile}
                onBack={() => setActiveMenu(preSettingsRef.current.menu && preSettingsRef.current.menu !== 'settings' ? preSettingsRef.current.menu : 'home')}
                hasAccess={hasAccess}
                currentStoreInfo={currentStoreInfo}
                userEmail={session.user.email}
                storeId={selectedStoreId}
                storeName={currentStoreInfo?.store_name || ordersStore?.store_name}
                eneezamId={currentStoreInfo?.eneezam_id || ordersStore?.eneezam_id}
                cfUrl={CF_URL}
                onOpenOnlineStore={() => setActiveMenu('online-store')}
                onOpenAds={() => setActiveMenu('ads')}
                onAdsService={onAdsService}
                onStoreNameChanged={(name) => setUserStoresList((list) => list.map((us) => (us.store_id === selectedStoreId ? { ...us, stores: { ...us.stores, store_name: name } } : us)))}
              />
            )}
            {activeMenu === 'daily-report' && hasAccess('daily-report') && (
              <DailyReport onOpenStore={(id) => navigate(`/orders?store=${id}`)} />
            )}
            {activeMenu === 'pnl' && hasAccess('pnl') && !storePending && (
              <ProfitLoss storeId={selectedStoreId} ordersStore={ordersStore} cfUrl={CF_URL} />
            )}
            {activeMenu === 'ledger' && hasAccess('ledger') && (
              <SupplierLedger storeId={selectedStoreId} cfUrl={CF_URL} />
            )}
            {activeMenu === 'wholesale' && (
              <ResellerMarket embedded storeId={selectedStoreId} />
            )}
            {activeMenu === 'returns' && hasAccess('returns') && !storePending && (
              <Returns storeId={selectedStoreId} ordersStore={ordersStore} cfUrl={CF_URL} />
            )}
            {activeMenu === 'budget' && hasAccess('budget') && !ordersPending && (
              <BudgetCalculator ordersData={ordersData} />
            )}
            {activeMenu === 'courier-dashboard' && hasAccess('courier-dashboard') && !storePending && (
              <CourierDashboard storeId={selectedStoreId} ordersStore={ordersStore} />
            )}
            {activeMenu === 'courier-dashboard/detailed' && hasAccess('courier-dashboard') && !storePending && (
              <CourierDetailedView storeId={selectedStoreId} ordersStore={ordersStore} />
            )}
            {activeMenu === 'master-dashboard/dev-monitor' && (
              <DevMonitorDetailed allStores={allStores} cfUrl={CF_URL} session={session} />
            )}
            {activeMenu === 'master-dashboard/gemini-monitor' && profile.role === 'creator' && (
              <GeminiUsageMonitor cfUrl={CF_URL} session={session} />
            )}
            {activeMenu === 'master-dashboard/ui-editor' && profile.role === 'creator' && <UiEditor />}
            {activeMenu === 'master-dashboard/agnes-monitor' && profile.role === 'creator' && <AgnesMonitor />}
            {activeMenu.startsWith('online-store/') && hasAccess('online-store') && (
              <StoreGrowthPage storeId={selectedStoreId} page={activeMenu.slice('online-store/'.length)} />
            )}
            <NeeziJobPill onOpen={() => { if (activeMenu !== 'online-store') navigate('/online-store') }} />
            {!['home', 'daily-report', 'wholesale', 'dashboard', 'store-connect', 'online-store', 'theme-editor', 'products', 'finance-statement', 'nex-statement', 'meta-connect', 'ads', 'orders', 'whatsapp', 'team', 'activity-log', 'settings', 'pnl', 'ledger', 'returns', 'budget', 'courier', 'courier-connect', 'courier-dashboard', 'courier-dashboard/detailed', 'master-dashboard/dev-monitor', 'master-dashboard/gemini-monitor', 'master-dashboard/ui-editor', 'master-dashboard/agnes-monitor', 'online-store/collections', 'online-store/menus', 'online-store/campaigns', 'online-store/social-proof', 'online-store/reviews'].includes(navMenu) && (
              <div style={{ padding: '1.25rem' }}>
                <div style={{ background: 'var(--ne-surface)', border: '1px solid var(--ne-border)', borderRadius: 14, padding: '2rem', textAlign: 'center' }}>
                  <h2 style={{ color: '#fff', marginBottom: 8 }}>{pageTitleLookup.find(m => m.id === navMenu)?.label}</h2>
                  <p style={{ color: 'var(--ne-muted)', fontSize: 14 }}>{t('common.comingSoon')}</p>
                </div>
              </div>
            )}
          </ErrorBoundary>
          </div>
        </div>

        {showReleasePopup && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000000 }}>
            <div style={{
              background: 'var(--ne-surface-2)', border: '1px solid var(--ne-border)',
              borderRadius: 16, width: 420, maxWidth: '94vw',
              maxHeight: '80vh', overflowY: 'auto',
              boxShadow: '0 12px 40px rgba(0,0,0,0.6)',
              padding: '1.5rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--ne-text)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Icon name="sparkle" size={16} /> Naye Updates
                </h3>
                <button onClick={handleCloseReleasePopup} style={{
                  background: 'transparent', border: 'none', cursor: 'pointer',
                  fontSize: 20, color: 'var(--ne-muted)', lineHeight: 1, padding: 4
                }}>×</button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {releaseNotes.map((note) => (
                  <div key={note.id}>{renderReleaseNoteContent(note.message)}</div>
                ))}
              </div>
              <button onClick={handleCloseReleasePopup} style={{
                width: '100%', marginTop: 16, padding: '10px',
                borderRadius: 9, border: 'none', background: 'var(--ne-grad)',
                color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 13
              }}>
                Theek Hai
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}

export default App
