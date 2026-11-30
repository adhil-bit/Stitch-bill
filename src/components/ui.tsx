/* Shared page primitives — the PWA's equivalents of the back-office v4
   <PageHeader>, KpiCard, <EmptyState> and toggle switch. */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownRight24Regular, ArrowUpRight24Regular, ChevronRight24Regular } from './icons'

export interface Crumb {
  label: string
  to?: string
}

/** Breadcrumb · H1 · subtitle on the left, pill actions on the right. */
export function PageHeader({
  title,
  subtitle,
  crumbs,
  actions
}: {
  title: ReactNode
  subtitle?: ReactNode
  crumbs?: Crumb[]
  actions?: ReactNode
}) {
  return (
    <div className="page-head">
      <div>
        {crumbs && crumbs.length > 0 && (
          <nav className="crumbs" aria-label="Breadcrumb">
            {crumbs.map((c, i) => (
              <span key={c.label} className="row gap-4">
                {i > 0 && <ChevronRight24Regular width={12} />}
                {c.to ? <Link to={c.to}>{c.label}</Link> : <b>{c.label}</b>}
              </span>
            ))}
          </nav>
        )}
        <h1>{title}</h1>
        {subtitle && <p className="p-sub">{subtitle}</p>}
      </div>
      {actions && <div className="ph-actions">{actions}</div>}
    </div>
  )
}

export type KpiTone = 'sales' | 'orders' | 'profit' | 'refunds' | 'customers' | 'tax' | 'neutral'

/** Icon + uppercase label + big value, with an optional trend chip and footer line. */
export function KpiCard({
  icon,
  tone = 'neutral',
  label,
  value,
  trend,
  foot
}: {
  icon: ReactNode
  tone?: KpiTone
  label: string
  value: ReactNode
  /** Percentage change; positive renders green/up, negative red/down. */
  trend?: { value: number; label?: string; invert?: boolean }
  foot?: ReactNode
}) {
  return (
    <div className="kpi">
      <div className="kpi-head">
        <span className={`kpi-ico kpi-ico--${tone}`}>{icon}</span>
        <span className="kpi-label">{label}</span>
      </div>
      <div className="kpi-value">{value}</div>
      {(trend || foot) && (
        <div className="kpi-foot">
          {trend && <TrendChip value={trend.value} invert={trend.invert} />}
          {trend?.label && <span>{trend.label}</span>}
          {foot}
        </div>
      )}
    </div>
  )
}

export function TrendChip({ value, invert = false }: { value: number; invert?: boolean }) {
  const good = invert ? value <= 0 : value >= 0
  return (
    <span className={`kpi-trend ${good ? 'up' : 'down'}`}>
      {value >= 0 ? <ArrowUpRight24Regular width={11} /> : <ArrowDownRight24Regular width={11} />}
      {Math.abs(value).toFixed(1)}%
    </span>
  )
}

/** Soft circle icon, bold title, muted description, optional call to action. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  compact
}: {
  icon: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  compact?: boolean
}) {
  return (
    <div className="empty-state" role="status" style={compact ? { padding: '24px 16px' } : undefined}>
      <div className="e-ico">{icon}</div>
      <h4>{title}</h4>
      {description && <p>{description}</p>}
      {action}
    </div>
  )
}

/** Accessible on/off switch (BO toggle-switch). */
export function Toggle({
  checked,
  onChange,
  label
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="ftoggle"
      onClick={() => onChange(!checked)}
    />
  )
}
