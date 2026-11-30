import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Monitor, Moon, PanelLeft, Shirt, Sun } from 'lucide-react'
import {
  Add24Regular,
  Cart24Regular,
  ChevronRight24Regular,
  DataBarVertical24Regular,
  Dismiss24Regular,
  Home24Regular,
  Payment24Regular,
  People24Regular,
  Settings24Regular,
  Star24Regular
} from './icons'
import { useSettings } from '../hooks/useSettings'
import { useTheme, type ThemeMode } from '../hooks/useTheme'
import { flushNow, useSyncStatus } from '../db/sync'

/* App chrome modelled on the LithosPOS back-office v4 shell
   (components/layout/app-header.tsx + app-sidebar.tsx). */

interface NavEntry {
  to: string
  label: string
  icon: ReactNode
  end?: boolean
  children?: Array<{ to: string; label: string }>
}

const NAV: NavEntry[] = [
  { to: '/', label: 'Dashboard', icon: <Home24Regular />, end: true },
  { to: '/billing', label: 'Billing (POS)', icon: <Cart24Regular /> },
  {
    to: '/items',
    label: 'Items',
    icon: <Shirt size={18} strokeWidth={1.9} aria-hidden />,
    children: [
      { to: '/items', label: 'Items' },
      { to: '/items/modifiers', label: 'Modifiers & add-ons' }
    ]
  },
  { to: '/customers', label: 'Customers', icon: <People24Regular /> },
  { to: '/payments', label: 'Payments & UPI', icon: <Payment24Regular /> },
  { to: '/reports', label: 'Reports', icon: <DataBarVertical24Regular /> },
  { to: '/rewards', label: 'Rewards & Loyalty', icon: <Star24Regular /> }
]

const SECTION: Array<[string, string]> = [
  ['/billing', 'Billing'],
  ['/items', 'Items'],
  ['/customers', 'Customers'],
  ['/payments', 'Payments'],
  ['/reports', 'Reports'],
  ['/rewards', 'Rewards'],
  ['/settings', 'Settings']
]

export function pageTitle(path: string) {
  return SECTION.find(([p]) => path.startsWith(p))?.[1] ?? 'Dashboard'
}

export default function Layout() {
  const { settings } = useSettings()
  const { pathname } = useLocation()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [openGroup, setOpenGroup] = useState<string | null>(pathname.startsWith('/items') ? '/items' : null)

  // close the drawer on every navigation; auto-expand the group of the current route
  useEffect(() => {
    setDrawerOpen(false)
    if (pathname.startsWith('/items')) setOpenGroup('/items')
  }, [pathname])

  useEffect(() => {
    document.body.style.overflow = drawerOpen ? 'hidden' : ''
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  const section = pageTitle(pathname)

  return (
    <div className={`app-shell ${drawerOpen ? 'drawer-open' : ''}`}>
      <header className="app-header no-print">
        <div className="hdr-pill logo-pill">
          <button className="hamburger-btn" onClick={() => setDrawerOpen(true)} aria-label="Open menu">
            <PanelLeft size={18} strokeWidth={2} />
          </button>
          <Link to="/" className="brand nav-brand">
            <span className="brand-mark">{settings.logoEmoji}</span>
            <span className="brand-text">
              <span className="brand-name">{settings.storeName}</span>
              <span className="brand-sub">{settings.tagline}</span>
            </span>
          </Link>
        </div>

        <nav className="hdr-pill main-nav-pill" aria-label="Shortcuts">
          {/* first slot tracks the current section; Billing & Reports have their own tabs */}
          {section === 'Billing' || section === 'Reports' ? (
            <Link to="/">Dashboard</Link>
          ) : (
            <Link to={SECTION.find(([, l]) => l === section)?.[0] ?? '/'} className="is-current">
              {section}
            </Link>
          )}
          <Link to="/billing" className={section === 'Billing' ? 'is-current' : ''}>
            Billing
          </Link>
          <Link to="/reports" className={section === 'Reports' ? 'is-current' : ''}>
            Reports
          </Link>
        </nav>

        <div className="hdr-pill right-pill">
          <SyncChip />
          <span className="pill-divider" />
          <ThemeToggle />
          <Link to="/billing" className="fbtn fbtn--primary fbtn--sm hdr-newbill">
            <Add24Regular /> New bill
          </Link>
          <Link to="/settings" className="avatar-btn" aria-label="Store settings" title="Store settings">
            {settings.logoEmoji}
          </Link>
        </div>
      </header>

      <div className="app-body">
        <aside className="sidebar no-print" aria-label="Main navigation">
          <div className="drawer-head">
            <span className="brand">
              <span className="brand-mark">{settings.logoEmoji}</span>
              <span className="brand-text">
                <span className="brand-name">{settings.storeName}</span>
                <span className="brand-sub">{settings.tagline}</span>
              </span>
            </span>
            <button className="icon-btn" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
              <Dismiss24Regular width={17} />
            </button>
          </div>
          <nav className="side-pill">
            {NAV.map((n) =>
              n.children ? (
                <NavGroup
                  key={n.to}
                  entry={n}
                  pathname={pathname}
                  open={openGroup === n.to}
                  onToggle={() => setOpenGroup((g) => (g === n.to ? null : n.to))}
                />
              ) : (
                <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                  <span className="nav-icon">{n.icon}</span>
                  <span className="nav-label">{n.label}</span>
                </NavLink>
              )
            )}
            <div className="nav-spacer" />
            <div className="nav-divider" />
            <NavLink to="/settings" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <span className="nav-icon">
                <Settings24Regular />
              </span>
              <span className="nav-label">Settings</span>
            </NavLink>
          </nav>
        </aside>

        <main className="app-content">
          <Outlet />
        </main>
      </div>

      <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden />

      <nav className="mobile-dock no-print" aria-label="Quick navigation">
        <NavLink to="/" end>
          <Home24Regular width={19} />
          Home
        </NavLink>
        <NavLink to="/billing">
          <Cart24Regular width={19} />
          Billing
        </NavLink>
        <NavLink to="/items">
          <Shirt size={19} strokeWidth={1.9} aria-hidden />
          Items
        </NavLink>
        <NavLink to="/reports">
          <DataBarVertical24Regular width={19} />
          Reports
        </NavLink>
        <button type="button" onClick={() => setDrawerOpen(true)}>
          <PanelLeft size={19} strokeWidth={1.9} aria-hidden />
          More
        </button>
      </nav>
    </div>
  )
}

function NavGroup({
  entry,
  pathname,
  open,
  onToggle
}: {
  entry: NavEntry
  pathname: string
  open: boolean
  onToggle: () => void
}) {
  const inGroup = pathname === entry.to || pathname.startsWith(entry.to + '/')
  // longest matching child wins, so /items/modifiers doesn't also light up /items
  const activeChild = (entry.children || [])
    .filter((c) => pathname === c.to || pathname.startsWith(c.to + '/'))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to
  const modifiersActive = activeChild === '/items/modifiers'
  return (
    <div className={`nav-group ${open ? 'open' : ''}`}>
      <button
        type="button"
        className={`nav-item ${inGroup ? 'group-has-active' : ''}`}
        onClick={onToggle}
        aria-expanded={open}
      >
        <span className="nav-icon">{entry.icon}</span>
        <span className="nav-label">{entry.label}</span>
        <ChevronRight24Regular className="nav-chevron" width={14} />
      </button>
      <div className="submenu">
        {entry.children!.map((c) => (
          <Link
            key={c.to}
            to={c.to}
            className={`submenu-item ${activeChild === c.to && (c.to !== entry.to || !modifiersActive) ? 'active' : ''}`}
          >
            {c.label}
          </Link>
        ))}
      </div>
    </div>
  )
}

function SyncChip() {
  const s = useSyncStatus()
  if (!s.online) {
    return (
      <span className="sync-chip is-offline" title="Offline — bills are saved on this device and sync when you're back online">
        <span className="sync-dot" />
        <span className="sync-label">Offline{s.pending > 0 ? ` · ${s.pending}` : ''}</span>
      </span>
    )
  }
  if (s.pending > 0) {
    return s.connected ? (
      <button type="button" className="sync-chip is-pending" onClick={() => flushNow()} title="Tap to sync now">
        <span className="sync-dot" />
        <span className="sync-label">Syncing · {s.pending}</span>
      </button>
    ) : (
      <Link to="/settings" className="sync-chip is-pending" style={{ textDecoration: 'none' }} title="Connect the cloud database in Settings">
        <span className="sync-dot" />
        <span className="sync-label">{s.pending} unsynced</span>
      </Link>
    )
  }
  return s.connected ? (
    <span className="sync-chip is-ok" title="All changes are in the cloud database">
      <span className="sync-dot" />
      <span className="sync-label">Synced</span>
    </span>
  ) : (
    <Link to="/settings" className="sync-chip is-local" style={{ textDecoration: 'none' }} title="Saved on this device — connect Neon in Settings to sync">
      <span className="sync-dot" />
      <span className="sync-label">This device</span>
    </Link>
  )
}

const THEMES: Array<{ mode: ThemeMode; label: string; icon: ReactNode }> = [
  { mode: 'light', label: 'Light theme', icon: <Sun size={14} strokeWidth={2.2} /> },
  { mode: 'dark', label: 'Dark theme', icon: <Moon size={14} strokeWidth={2.2} /> },
  { mode: 'system', label: 'Match system', icon: <Monitor size={14} strokeWidth={2.2} /> }
]

function ThemeToggle() {
  const { mode, setMode } = useTheme()
  return (
    <div className="theme-tog" role="radiogroup" aria-label="Theme">
      {THEMES.map((t) => (
        <button
          key={t.mode}
          type="button"
          role="radio"
          aria-checked={mode === t.mode}
          aria-label={t.label}
          title={t.label}
          className={`theme-tog-btn ${mode === t.mode ? 'is-active' : ''}`}
          onClick={() => setMode(t.mode)}
        >
          {t.icon}
        </button>
      ))}
    </div>
  )
}
