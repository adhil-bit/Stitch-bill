import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  Legend
} from 'recharts'
import {
  DataBarVertical24Regular,
  ArrowDownload24Regular,
  Calendar24Regular,
  Money24Regular,
  Receipt24Regular,
  People24Regular,
  DataTrending24Regular,
  Star24Regular
} from '../components/icons'
import { db, fmtMoney, fmtDateTime, lineContributions, startOfDay, startOfMonth } from '../db/db'
import { useSettings } from '../hooks/useSettings'
import { KpiCard, PageHeader } from '../components/ui'
import { Dialog } from '../components/Dialog'
import { useState as useReactState } from 'react'

type Range = 'today' | 'week' | 'month' | 'all'

export default function ReportsPage() {
  const { settings } = useSettings()
  const [range, setRange] = useState<Range>('month')
  const [detail, setDetail] = useState<number | null>(null)

  const sales = useLiveQuery(() => db.sales.toArray(), []) ?? []
  const items = useLiveQuery(() => db.items.toArray(), []) ?? []
  const modifiers = useLiveQuery(() => db.modifiers.toArray(), []) ?? []

  const filtered = useMemo(() => {
    const now = Date.now()
    switch (range) {
      case 'today':
        return sales.filter((s) => s.date >= startOfDay())
      case 'week': {
        const d = new Date()
        const dow = (d.getDay() + 6) % 7
        const weekStart = new Date(d)
        weekStart.setDate(d.getDate() - dow)
        weekStart.setHours(0, 0, 0, 0)
        return sales.filter((s) => s.date >= weekStart.getTime())
      }
      case 'month':
        return sales.filter((s) => s.date >= startOfMonth())
      default:
        return sales
    }
  }, [sales, range])

  const totalRevenue = filtered.reduce((s, x) => s + x.total, 0)
  const totalItems = filtered.reduce((s, x) => s + x.items.reduce((a, i) => a + i.qty, 0), 0)
  const totalCost = filtered.reduce(
    (s, x) => s + x.items.reduce((a, i) => a + (i.cost || 0) * i.qty, 0),
    0
  )
  const profit = totalRevenue - totalCost
  const avgBill = filtered.length ? totalRevenue / filtered.length : 0
  const uniqueCustomers = new Set(filtered.map((s) => s.customerId).filter(Boolean)).size
  const pointsIssued = filtered.reduce((s, x) => s + x.pointsEarned, 0)

  const daily = useMemo(() => {
    const map = new Map<string, { revenue: number; count: number; date: string; ts: number }>()
    for (const s of filtered) {
      const key = new Date(s.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
      const cur = map.get(key) || { revenue: 0, count: 0, date: key, ts: s.date }
      cur.revenue += s.total
      cur.count += 1
      map.set(key, cur)
    }
    return [...map.values()].sort((a, b) => a.ts - b.ts).map((d) => ({ ...d, revenue: Math.round(d.revenue * 100) / 100 }))
  }, [filtered])

  const byCategory = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of filtered) {
      for (const si of s.items) {
        for (const c of lineContributions(si, items, modifiers)) {
          map.set(c.category, (map.get(c.category) || 0) + c.revenue)
        }
      }
    }
    return [...map.entries()]
      .map(([name, value]) => ({ name, value: Math.round(value) }))
      .sort((a, b) => b.value - a.value)
  }, [filtered, items, modifiers])

  const topItems = useMemo(() => {
    const map = new Map<string, { qty: number; revenue: number }>()
    for (const s of filtered) {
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
      .slice(0, 8)
  }, [filtered, items, modifiers])

  const paymentMix = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of filtered) map.set(s.paymentMode, (map.get(s.paymentMode) || 0) + s.total)
    return [...map.entries()].map(([name, value]) => ({ name: name.toUpperCase(), value: Math.round(value) }))
  }, [filtered])

  /**
   * Service (modifier) economics for the selected range. Revenue comes from the
   * line snapshots; cost is looked up by service name, so old bills stay readable
   * after a rename (they simply cost 0).
   */
  const services = useMemo(() => {
    const byName = new Map(modifiers.map((m) => [m.name, m]))
    const map = new Map<string, { name: string; qty: number; revenue: number; cost: number }>()
    for (const s of filtered) {
      for (const si of s.items) {
        for (const mod of si.modifiers || []) {
          const cur = map.get(mod.name) || { name: mod.name, qty: 0, revenue: 0, cost: 0 }
          cur.qty += si.qty
          cur.revenue += mod.price * si.qty
          cur.cost += (byName.get(mod.name)?.costPrice || 0) * si.qty
          map.set(mod.name, cur)
        }
      }
    }
    const rows = [...map.values()].sort((a, b) => b.revenue - a.revenue)
    const revenue = rows.reduce((a, r) => a + r.revenue, 0)
    const cost = rows.reduce((a, r) => a + r.cost, 0)
    return {
      rows,
      revenue,
      cost,
      margin: revenue - cost,
      pct: revenue > 0 ? Math.round(((revenue - cost) / revenue) * 100) : 0,
      units: rows.reduce((a, r) => a + r.qty, 0)
    }
  }, [filtered, modifiers])

  const PIE_COLORS = ['#0078d4', '#8764b8', '#00b7c3', '#107c10', '#d13438', '#986f0b', '#e81123']

  async function exportCsv() {
    const rows = [
      [
        'Invoice',
        'Date',
        'Customer',
        'Payment',
        'Items',
        'Service revenue',
        'Service cost',
        'Subtotal',
        'Discount',
        'Tax',
        'Total',
        'Points'
      ]
    ]
    for (const s of filtered) {
      rows.push([
        s.invoiceNo,
        new Date(s.date).toISOString(),
        s.customerName || 'Walk-in',
        s.paymentMode,
        s.items.reduce((a, i) => a + i.qty, 0).toString(),
        s.items
          .reduce((a, i) => a + (i.modifiers || []).reduce((m, x) => m + x.price * i.qty, 0), 0)
          .toFixed(2),
        s.items
          .reduce(
            (a, i) =>
              a +
              (i.modifiers || []).reduce(
                (m, x) => m + (modifiers.find((mm) => mm.name === x.name)?.costPrice || 0) * i.qty,
                0
              ),
            0
          )
          .toFixed(2),
        s.subtotal.toFixed(2),
        s.discount.toFixed(2),
        s.tax.toFixed(2),
        s.total.toFixed(2),
        s.pointsEarned.toString()
      ])
    }
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `sales-report-${range}-${Date.now()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const [rangeLabel, setRangeLabel] = useReactState('This month')

  const rangeBtn = (r: Range, label: string) => (
    <button className={`fbtn ${range === r ? 'fbtn--primary' : ''}`} onClick={() => { setRange(r); setRangeLabel(label) }}>
      {label}
    </button>
  )

  const detailSale = sales.find((s) => s.id === detail)

  return (
    <div>
      <PageHeader
        title="Sales Report"
        subtitle={`${rangeLabel} · ${filtered.length} bills`}
        actions={
          <>
            <div className="seg">
              {rangeBtn('today', 'Today')}
              {rangeBtn('week', 'Week')}
              {rangeBtn('month', 'Month')}
              {rangeBtn('all', 'All time')}
            </div>
            <button className="fbtn fbtn--secondary" onClick={exportCsv}>
              <ArrowDownload24Regular /> Export CSV
            </button>
          </>
        }
      />

      <div className="kpi-grid">
        <KpiCard
          icon={<Money24Regular width={15} />}
          tone="orders"
          label="Revenue"
          value={fmtMoney(totalRevenue, settings.currency)}
          foot={`${filtered.length} bills · ${uniqueCustomers} customers`}
        />
        <KpiCard
          icon={<DataTrending24Regular width={15} />}
          tone="profit"
          label="Profit"
          value={fmtMoney(profit, settings.currency)}
          trend={{ value: totalCost > 0 && totalRevenue > 0 ? Math.round((profit / totalRevenue) * 100) : 0, label: 'margin' }}
        />
        <KpiCard
          icon={<Receipt24Regular width={15} />}
          tone="sales"
          label="Items sold"
          value={totalItems}
          foot={`Avg bill ${fmtMoney(avgBill, settings.currency)}`}
        />
        <KpiCard
          icon={<Star24Regular width={15} />}
          tone="tax"
          label="Loyalty"
          value={pointsIssued.toLocaleString('en-IN')}
          foot={`${uniqueCustomers} repeat customers`}
        />
      </div>

      <div className="split" style={{ gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,1fr)' }}>
        <div className="fcard fcard--pad">
          <div className="fcard-title">Revenue by day</div>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={daily} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e1dfdd" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#605e5c' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#605e5c' }} axisLine={false} tickLine={false} width={48} />
              <Tooltip
                formatter={(v: number) => [fmtMoney(v, settings.currency), 'Revenue']}
                contentStyle={{ borderRadius: 6, border: '1px solid #e1dfdd', fontSize: 12 }}
              />
              <Bar dataKey="revenue" fill="#0078d4" radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="fcard fcard--pad">
          <div className="fcard-title">Payment mix</div>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={paymentMix} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={2}>
                {paymentMix.map((_, i) => (
                  <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(v: number) => fmtMoney(v, settings.currency)} contentStyle={{ borderRadius: 6, fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="split mt-16" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)' }}>
        <div className="fcard fcard--pad">
          <div className="fcard-title">Top selling items</div>
          {topItems.length === 0 ? (
            <div className="empty-state" style={{ padding: 24 }}><p className="text-sm">No sales yet.</p></div>
          ) : (
            <table className="ftable">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num">Qty</th>
                  <th className="num">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {topItems.map((t, i) => (
                  <tr key={t.name}>
                    <td>
                      <span className="fchip fchip--blue" style={{ marginRight: 8 }}>{i + 1}</span>
                      {t.name}
                    </td>
                    <td className="num">{t.qty}</td>
                    <td className="num text-bold">{fmtMoney(t.revenue, settings.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="fcard fcard--pad">
          <div className="fcard-title">Category revenue</div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={byCategory} layout="vertical" margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="name" width={92} tick={{ fontSize: 11, fill: '#605e5c' }} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v: number) => fmtMoney(v, settings.currency)} contentStyle={{ borderRadius: 6, fontSize: 12 }} />
              <Bar dataKey="value" fill="#8764b8" radius={[0, 4, 4, 0]} maxBarSize={20} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="split mt-16" style={{ gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr)' }}>
        <div className="fcard fcard--pad" id="services-panel">
          <div className="fcard-title">
            ✂️ Services (alterations, embroidery, printing)
            <span className="fchip fchip--purple" style={{ marginLeft: 'auto' }}>{services.units} sold</span>
          </div>
          {services.rows.length === 0 ? (
            <div className="empty-state" style={{ padding: 24 }}>
              <p className="text-sm">No alterations or services billed in this range.</p>
              <p className="text-xs text-secondary">Attach one from ✂️ Customise while billing.</p>
            </div>
          ) : (
            <table className="ftable">
              <thead>
                <tr>
                  <th>Service</th>
                  <th className="num">Qty</th>
                  <th className="num">Charged</th>
                  <th className="num">Cost</th>
                  <th className="num">Margin</th>
                </tr>
              </thead>
              <tbody>
                {services.rows.map((r) => {
                  const pct = r.revenue > 0 ? Math.round(((r.revenue - r.cost) / r.revenue) * 100) : 0
                  return (
                    <tr key={r.name}>
                      <td>{r.name}</td>
                      <td className="num">{r.qty}</td>
                      <td className="num">{fmtMoney(r.revenue, settings.currency)}</td>
                      <td className="num text-secondary">{fmtMoney(r.cost, settings.currency)}</td>
                      <td className="num text-bold">
                        {fmtMoney(r.revenue - r.cost, settings.currency)}
                        <span className="text-xs text-secondary"> · {pct}%</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="fcard fcard--pad">
          <div className="fcard-title">Service margin</div>
          <div className="row-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--n-3)' }}>
            <span className="text-sm text-secondary">Charged</span>
            <span className="text-bold tnum">{fmtMoney(services.revenue, settings.currency)}</span>
          </div>
          <div className="row-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--n-3)' }}>
            <span className="text-sm text-secondary">Cost</span>
            <span className="text-bold tnum">{fmtMoney(services.cost, settings.currency)}</span>
          </div>
          <div className="row-between" style={{ padding: '8px 0' }}>
            <span className="text-sm text-secondary">Margin</span>
            <span className="text-bold tnum" style={{ color: services.margin >= 0 ? 'var(--fluent-green)' : 'var(--fluent-red)' }}>
              {fmtMoney(services.margin, settings.currency)}
            </span>
          </div>
          <div className="m-delta mt-8" id="service-margin-pct">
            <span className={`m-trend ${services.margin >= 0 ? 'up' : 'down'}`}>{services.pct}%</span> of service revenue
          </div>
          <p className="text-xs text-secondary mt-8" style={{ lineHeight: 1.5 }}>
            Line-level add-ons only. Services bundled inside a combo are counted in the combo price, and their
            cost sits in the combo's cost.
          </p>
        </div>
      </div>

      <div className="fcard fcard--pad mt-16">
        <div className="fcard-title">Bills in this range</div>
        {filtered.length === 0 ? (
          <div className="empty-state" style={{ padding: 24 }}>
            <div className="e-ico" style={{ fontSize: 32 }}>🧾</div>
            <p className="text-sm">No bills for this period.</p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="ftable">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Payment</th>
                  <th className="num">Total</th>
                  <th className="num">Points</th>
                </tr>
              </thead>
              <tbody>
                {filtered
                  .slice()
                  .sort((a, b) => b.date - a.date)
                  .slice(0, 40)
                  .map((s) => (
                    <tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => setDetail(s.id ?? null)}>
                      <td className="text-bold">{s.invoiceNo}</td>
                      <td>{fmtDateTime(s.date)}</td>
                      <td>{s.customerName || 'Walk-in'}</td>
                      <td>
                        <span className="fchip">{paymentLabel(s.paymentMode)}</span>
                      </td>
                      <td className="num text-bold">{fmtMoney(s.total, settings.currency)}</td>
                      <td className="num">{s.pointsEarned}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog
        open={!!detailSale}
        onClose={() => setDetail(null)}
        title={detailSale ? `Bill ${detailSale.invoiceNo}` : ''}
        footer={<button className="fbtn fbtn--primary" onClick={() => setDetail(null)}>Close</button>}
      >
        {detailSale && (
          <div>
            <div className="row gap-8 mb-16 wrap">
              <span className="fchip fchip--blue">{fmtDateTime(detailSale.date)}</span>
              <span className="fchip">{paymentLabel(detailSale.paymentMode)}</span>
              <span className="fchip fchip--purple">⭐ +{detailSale.pointsEarned} pts</span>
            </div>
            <table className="ftable">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num">Qty</th>
                  <th className="num">Rate</th>
                  <th className="num">Amt</th>
                </tr>
              </thead>
              <tbody>
                {detailSale.items.map((si, i) => (
                  <tr key={i}>
                    <td>{si.name}</td>
                    <td className="num">{si.qty}</td>
                    <td className="num">{si.price}</td>
                    <td className="num">{(si.price * si.qty).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-8">
              <div className="r-row" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="text-secondary">Subtotal</span>
                <span>{detailSale.subtotal.toFixed(2)}</span>
              </div>
              {detailSale.discount > 0 && (
                <div className="r-row" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="text-secondary">Discount</span>
                  <span>−{detailSale.discount.toFixed(2)}</span>
                </div>
              )}
              <div className="r-row" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="text-secondary">Tax</span>
                <span>{detailSale.tax.toFixed(2)}</span>
              </div>
              <div className="r-row text-lg text-bold" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
                <span>Total</span>
                <span>{detailSale.total.toFixed(2)}</span>
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}

function paymentLabel(mode: string) {
  switch (mode) {
    case 'cash':
      return '💵 Cash'
    case 'card':
      return '💳 Card'
    case 'upi':
      return '📱 UPI'
    case 'qr':
      return '🔳 QR'
    default:
      return mode
  }
}