import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'
import DashboardPage from './pages/Dashboard'
import { ToastProvider } from './components/Toast'
import { seedSettings, initIds } from './db/db'
import { wireSyncHooks, startSyncLoop } from './db/sync'
import { connectNeon, loadNeonUrl } from './db/neon'

const ItemsPage = lazy(() => import('./pages/Items'))
const CustomersPage = lazy(() => import('./pages/Customers'))
const BillingPage = lazy(() => import('./pages/Billing'))
const PaymentsPage = lazy(() => import('./pages/Payments'))
const ReportsPage = lazy(() => import('./pages/Reports'))
const RewardsPage = lazy(() => import('./pages/Rewards'))
const SettingsPage = lazy(() => import('./pages/Settings'))

function Loader() {
  return (
    <div className="empty-state" style={{ padding: 64 }} role="status" aria-label="Loading">
      <div className="e-ico" style={{ animation: 'ring-pulse 1.4s ease-out infinite', opacity: 0.6 }} />
    </div>
  )
}

export default function App() {
  useEffect(() => {
    seedSettings().catch(console.error)
    initIds().catch(console.error)
    wireSyncHooks()
    startSyncLoop()
    // Re-connect to Neon automatically if a connection string was saved
    const url = loadNeonUrl()
    if (url) {
      connectNeon(url).catch((e) => console.warn('auto-connect to Neon failed:', e?.message || e))
    }
  }, [])

  return (
    <ToastProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route
              path="/items"
              element={
                <Suspense fallback={<Loader />}>
                  <ItemsPage />
                </Suspense>
              }
            />
            <Route
              path="/items/new"
              element={
                <Suspense fallback={<Loader />}>
                  <ItemsPage />
                </Suspense>
              }
            />
            <Route
              path="/items/:id/edit"
              element={
                <Suspense fallback={<Loader />}>
                  <ItemsPage />
                </Suspense>
              }
            />
            <Route
              path="/customers"
              element={
                <Suspense fallback={<Loader />}>
                  <CustomersPage />
                </Suspense>
              }
            />
            <Route
              path="/billing"
              element={
                <Suspense fallback={<Loader />}>
                  <BillingPage />
                </Suspense>
              }
            />
            <Route
              path="/payments"
              element={
                <Suspense fallback={<Loader />}>
                  <PaymentsPage />
                </Suspense>
              }
            />
            <Route
              path="/reports"
              element={
                <Suspense fallback={<Loader />}>
                  <ReportsPage />
                </Suspense>
              }
            />
            <Route
              path="/rewards"
              element={
                <Suspense fallback={<Loader />}>
                  <RewardsPage />
                </Suspense>
              }
            />
            <Route
              path="/settings"
              element={
                <Suspense fallback={<Loader />}>
                  <SettingsPage />
                </Suspense>
              }
            />
            <Route path="*" element={<DashboardPage />} />
          </Route>
        </Routes>
      </HashRouter>
    </ToastProvider>
  )
}