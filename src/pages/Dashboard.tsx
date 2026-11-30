import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Money24Regular,
  Receipt24Regular,
  ShoppingBag24Regular,
  Star24Regular,
  Alert24Regular,
  Cart24Regular,
  Payment24Regular,
  People24Regular,
  ChevronRight24Regular,
  ArrowUpRight24Regular,
  ArrowDownRight24Regular,
  Sparkle24Regular,
  DataTrending24Regular,
  Clock24Regular,
  Box24Regular
} from '../components/icons'
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { db, fmtMoney, fmtDateTime, lineContributions, startOfDay, startOfMonth, startOfWeek } from '../db/db'
import { useSettings } from '../hooks/useSettings'
import { KpiCard } from '../components/ui'
import type { Sale } from '../db/db'

export default function DashboardPage() {
  const { settings } = useSettings()

  const items = useLiveQuery(() => db.items.toArray(), []) ?? []
  const modifiers = useLiveQuery(() => db.modifiers.toArray(), []) ?? []
  const sales = useLiveQuery(() => db.sales.toArray(), []) ?? []
  const customers = useLiveQuery(() => db.customers.toArray(), []) ?? []

  const dayStart = startOfDay()
  const weekStart = startOfWeek()
  const monthStart = startOfMonth()

  const today = sales.filter((s) => s.date >= dayStart)
  const week = sales.filter((s) => s.date >= weekStart)
  const month = sales.filter((s) => s.date >= monthStart)

  const todayRevenue = today.reduce((s, x) => s + x.total, 0)
  const weekRevenue = week.reduce((s, x) => s + x.total, 0)
  const monthRevenue = month.reduce((s, x) => s + x.total, 0)
  const monthProfit = month.reduce(
    (s, x) => s + x.total - x.items.reduce((a, i) => a + (i.cost || 0) * i.qty, 0),
    0
  )
  const monthBills = month.length
  const yesterdayEnd = dayStart - 1
  const yesterdayStart = yesterdayEnd - 86399999
  const yesterday = sales.filter((s) => s.date >= yesterdayStart && s.date <= yesterdayEnd)
  const yesterdayRevenue = yesterday.reduce((s, x) => s + x.total, 0)
  const todayBills = today.length
  const yesterdayBills = yesterday.length

  const pct = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : 0)
  const revTrend = pct(todayRevenue, yesterdayRevenue)
  const billTrend = pct(todayBills, yesterdayBills)

  const lowStock = items.filter((i) => i.active && i.stock <= 5).sort((a, b) => a.stock - b.stock)
  const outOfStock = items.filter((i) => i.active && i.stock === 0)
  const activeItems = items.filter((i) => i.active)
  const totalPoints = customers.reduce((s, c) => s + c.loyaltyPoints, 0)
  const recent = sales.slice().sort((a, b) => b.date - a.date).slice(0, 6)
  const monthAvgBill = monthBills ? monthRevenue / monthBills : 0

  // Last 14 days revenue series (for the area chart)
  const daily = (() => {
    const map = new Map<number, { revenue: number; ts: number }>()
    for (const s of sales) {
      const d = new Date(s.date)
      const k = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
      const cur = map.get(k) || { revenue: 0, ts: k }
      cur.revenue += s.total
      map.set(k, cur)
    }
    const out: { label: string; revenue: number; bills: number }[] = []
    for (let i = 13; i >= 0; i--) {
      const d = new Date()
      d.setHours(0, 0, 0, 0)
      d.setDate(d.getDate() - i)
      const ts = d.getTime()
      const hit = map.get(ts)
      out.push({
        label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        revenue: Math.round((hit?.revenue || 0) * 100) / 100,
        bills: 0
      })
    }
    return out
  })()

  const topItems = (() => {
    const map = new Map<string, { qty: number; revenue: number }>()
    for (const s of month) {
      for (const si of s.items) {
        for (const c of lineContributions(si, items, modifiers)) {
          const cur = map.get(c.name) || { qty: 0, revenue: 0 }
          cur.qty += c.qty
          cur.revenue += c.revenue
          map.set(c.name, cur)
        }
      }
    }
    return [...map.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
  })()

  const maxRevItem = topItems[0]

  function MiniTrend({ salesList, label }: { salesList: Sale[]; label: string }) {
    // last 7 days vs previous 7 days
    const now = Date.now()
    const d = (n: number) => new Date(now - n * 86400000).setHours(0, 0, 0, 0)
    const cur = salesList.filter((s) => s.date >= d(7))
    const prev = salesList.filter((s) => s.date < d(7) && s.date >= d(14))
    const c = cur.reduce((a, x) => a + x.total, 0)
    const p = prev.reduce((a, x) => a + x.total, 0)
    const pct2 = p > 0 ? ((c - p) / p) * 100 : c > 0 ? 100 : 0
    return (
      <span className={`m-trend ${pct2 >= 0 ? 'up' : 'down'}`}>
        {pct2 >= 0 ? <ArrowUpRight24Regular width={13} /> : <ArrowDownRight24Regular width={13} />}
        {Math.abs(pct2).toFixed(1)}% <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{label}</span>
      </span>
    )
  }

  const quick = [
    { to: '/billing', label: 'New bill', desc: 'Start a sale', icon: <Cart24Regular />, tint: 'qa-ic--blue' },
    { to: '/payments', label: 'UPI QR', desc: 'Take payment', icon: <Payment24Regular />, tint: 'qa-ic--green' },
    { to: '/items', label: 'Add item', desc: 'Manage stock', icon: <ShoppingBag24Regular />, tint: 'qa-ic--purple' },
    { to: '/customers', label: 'Customers', desc: 'Loyalty & points', icon: <People24Regular />, tint: 'qa-ic--amber' }
  ]

  return (
    <div>
      {/* Hero */}
      <div className="hero mb-16" style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 260, zIndex: 1 }}>
          <div className="h-eyebrow">Good day · {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <div className="h-title">{settings.logoEmoji} Welcome to {settings.storeName}</div>
          <div className="h-sub">{settings.tagline} · {activeItems.length} items · {customers.length} customers</div>
          <div className="h-chip">
            <Sparkle24Regular width={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            {todayBills} bills · {fmtMoney(todayRevenue, settings.currency)} today
          </div>
        </div>
        <div style={{ zIndex: 1 }}>
          <Link to="/billing" className="fbtn fbtn--primary fbtn--lg">
            <Cart24Regular /> Start billing
          </Link>
        </div>
      </div>

      {/* KPI row */}
      <div className="kpi-grid">
        <KpiCard
          icon={<Money24Regular width={15} />}
          tone="sales"
          label="Today's revenue"
          value={fmtMoney(todayRevenue, settings.currency)}
          trend={{ value: revTrend, label: 'vs yesterday' }}
        />
        <KpiCard
          icon={<DataTrending24Regular width={15} />}
          tone="orders"
          label="This week"
          value={fmtMoney(weekRevenue, settings.currency)}
          foot={<MiniTrend salesList={week} label="vs last wk" />}
        />
        <KpiCard
          icon={<Receipt24Regular width={15} />}
          tone="customers"
          label="This month"
          value={fmtMoney(monthRevenue, settings.currency)}
          foot={`${monthBills} bills · avg ${fmtMoney(monthAvgBill, settings.currency)}`}
        />
        <KpiCard
          icon={<Star24Regular width={15} />}
          tone="tax"
          label="Loyalty points"
          value={totalPoints.toLocaleString('en-IN')}
          foot={`${customers.length} members · profit ${fmtMoney(monthProfit, settings.currency)}`}
        />
      </div>

      {/* Quick actions */}
      <div className="grid grid-4 mb-16">
        {quick.map((q) => (
          <Link key={q.label} to={q.to} className="qact">
            <div className={`qa-ic ${q.tint}`}>{q.icon}</div>
            <div className="qa-label">{q.label}</div>
            <div className="qa-desc">{q.desc}</div>
          </Link>
        ))}
      </div>

      {/* Revenue chart + stock panel */}
      <div className="split mb-16" style={{ gridTemplateColumns: 'minmax(0,1.7fr) minmax(0,1fr)' }}>
        <div className="fcard fcard--pad fcard--flush">
          <div className="fcard-head">
            <div>
              <div className="fcard-title" style={{ marginBottom: 2 }}>Revenue — last 14 days</div>
              <div className="fcard-sub">Daily sales · all payment modes</div>
            </div>
            <span className="fchip fchip--blue" style={{ marginTop: 2 }}>
              <DataTrending24Regular width={13} /> {fmtMoney(daily.reduce((a, d) => a + d.revenue, 0), settings.currency)} total
            </span>
          </div>
          <div style={{ padding: '8px 12px 14px' }}>
            <div style={{ height: 250 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={daily} margin={{ top: 14, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0f6cbd" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#0f6cbd" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef1f6" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#98a2b3' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#98a2b3' }} axisLine={false} tickLine={false} width={46} />
                <Tooltip
                  formatter={(v: number) => [fmtMoney(v, settings.currency), 'Revenue']}
                  contentStyle={{ borderRadius: 10, border: '1px solid #e6eaf0', boxShadow: 'var(--shadow-float)', fontSize: 12 }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#0f6cbd"
                  strokeWidth={2.5}
                  fill="url(#revFill)"
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
                />
              </AreaChart>
            </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="fcard fcard--pad">
          <div className="row-between mb-16">
            <div className="fcard-title" style={{ marginBottom: 0 }}>Stock alerts</div>
            {lowStock.length > 0 && <span className="fchip fchip--red">{lowStock.length}</span>}
          </div>
          {lowStock.length === 0 ? (
            <div className="empty-state" style={{ padding: 28 }}>
              <div className="e-ico" style={{ fontSize: 36 }}>✅</div>
              <h4>All healthy</h4>
              <p className="text-sm">Stock levels look good.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {lowStock.slice(0, 6).map((it) => (
                <div key={it.id} className="row-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--n-4)' }}>
                  <div className="flex-1" style={{ minWidth: 0 }}>
                    <div className="text-sm text-bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.name}</div>
                    <div className="text-sm text-secondary">{it.category}</div>
                  </div>
                  <span className={`fchip ${it.stock === 0 ? 'fchip--red' : 'fchip--amber'}`}>
                    <Alert24Regular width={12} height={12} /> {it.stock === 0 ? 'Out of stock' : `${it.stock} left`}
                  </span>
                </div>
              ))}
              {lowStock.length > 6 && (
                <div className="text-sm text-secondary center" style={{ padding: '10px 0' }}>
                  +{lowStock.length - 6} more alerts
                </div>
              )}
            </div>
          )}
          <Link to="/items" className="fbtn fbtn--secondary fbtn--sm mt-16" style={{ width: '100%' }}>
            <Box24Regular width={15} /> Manage items <ChevronRight24Regular width={13} />
          </Link>
        </div>
      </div>

      {/* Recent sales + top items */}
      <div className="split" style={{ gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr)' }}>
        <div className="fcard fcard--pad fcard--flush">
          <div className="fcard-head">
            <div>
              <div className="fcard-title" style={{ marginBottom: 2 }}>Recent bills</div>
              <div className="fcard-sub">Latest transactions across the store</div>
            </div>
            <Link to="/reports" className="fbtn fbtn--sm fbtn--secondary">
              All reports <ChevronRight24Regular width={13} height={13} />
            </Link>
          </div>
          <div style={{ padding: '8px 16px 14px', overflowX: 'auto' }}>
            {recent.length === 0 ? (
              <div className="empty-state" style={{ padding: 28 }}>
                <div className="e-ico" style={{ fontSize: 36 }}>🧾</div>
                <h4>No sales yet</h4>
                <p className="text-sm">Create your first bill from the Billing page.</p>
              </div>
            ) : (
              <table className="ftable">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>When</th>
                    <th>Customer</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((s) => (
                    <tr key={s.id}>
                      <td className="text-bold">{s.invoiceNo}</td>
                      <td>
                        <span className="row gap-4 text-secondary"><Clock24Regular width={13} /> {fmtDateTime(s.date)}</span>
                      </td>
                      <td>{s.customerName || 'Walk-in'}</td>
                      <td className="num text-bold">{fmtMoney(s.total, settings.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="fcard fcard--pad">
          <div className="fcard-title">Top items this month</div>
          {topItems.length === 0 ? (
            <div className="empty-state" style={{ padding: 28 }}>
              <div className="e-ico" style={{ fontSize: 36 }}>🛍️</div>
              <h4>No sales yet</h4>
              <p className="text-sm">Top sellers will appear here.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {topItems.map((t, i) => (
                <div key={t.name} className="row gap-8" style={{ alignItems: 'center' }}>
                  <span className={`fchip ${i === 0 ? 'fchip--amber' : 'fchip--blue'}`} style={{ minWidth: 30, justifyContent: 'center' }}>
                    {i + 1}
                  </span>
                  <div className="flex-1" style={{ minWidth: 0 }}>
                    <div className="text-sm text-bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</div>
                    <div className="text-sm text-secondary">{t.qty} sold</div>
                  </div>
                  <div className="stat-pair">
                    <div className="v text-sm text-bold">{fmtMoney(t.revenue, settings.currency)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {maxRevItem && (
            <div className="mt-16" style={{ borderTop: '1px solid var(--n-4)', paddingTop: 14 }}>
              <div className="row gap-8">
                <span className="fchip fchip--green"><Star24Regular width={13} /> Best seller</span>
                <div className="text-sm text-secondary flex-1" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {maxRevItem.name}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
