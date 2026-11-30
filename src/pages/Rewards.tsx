import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Star24Regular,
  Add24Regular,
  Gift24Regular,
  People24Regular,
  Money24Regular,
  Search24Regular,
  ArrowSync24Regular,
  Alert24Regular,
  Checkmark24Regular
} from '../components/icons'
import { db, fmtMoney, genId, fmtDateTime } from '../db/db'
import { Dialog } from '../components/Dialog'
import { useToast } from '../components/Toast'
import { useSettings } from '../hooks/useSettings'
import { KpiCard, PageHeader } from '../components/ui'

export default function RewardsPage() {
  const { settings } = useSettings()
  const toast = useToast()
  const [adjustFor, setAdjustFor] = useState<number | null>(null)
  const [adjust, setAdjust] = useState({ points: 0, reason: 'Manual adjustment', add: true })

  const customers = useLiveQuery(() => db.customers.toArray(), []) ?? []
  const ledger = useLiveQuery(() => db.rewards.toArray(), []) ?? []
  const [search, setSearch] = useState('')

  const sortedLedger = useMemo(
    () => ledger.slice().sort((a, b) => b.date - a.date),
    [ledger]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q))
  }, [customers, search])

  const adjustCustomer = customers.find((c) => c.id === adjustFor)

  async function applyAdjust() {
    if (!adjustFor || adjust.points <= 0) return toast('Enter points > 0', <Alert24Regular />)
    const cust = await db.customers.get(adjustFor)
    if (!cust) return
    const delta = adjust.add ? adjust.points : -adjust.points
    const next = Math.max(0, cust.loyaltyPoints + delta)
    await db.transaction('rw', db.customers, db.rewards, async () => {
      await db.customers.update(cust.id!, {
        loyaltyPoints: next,
        totalSpent: cust.totalSpent
      })
      await db.rewards.add({
        id: genId('rewards'),
        date: Date.now(),
        customerId: cust.id,
        customerName: cust.name,
        points: delta,
        reason: adjust.reason || 'Manual adjustment'
      })
    })
    toast(`Points updated for ${cust.name}`, <Checkmark24Regular />)
    setAdjustFor(null)
    setAdjust({ points: 0, reason: 'Manual adjustment', add: true })
  }

  const topCustomers = useMemo(
    () => customers.slice().sort((a, b) => b.loyaltyPoints - a.loyaltyPoints).slice(0, 5),
    [customers]
  )

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Rewards & Loyalty</h1>
          <div className="p-sub">
            Earn {settings.pointsPerRupee} point per {settings.currency}1 · 100 points = {settings.redeemValue}{' '}
            {settings.currency} off
          </div>
        </div>
      </div>

      <div className="kpi-grid kpi-grid--3">
        <KpiCard
          icon={<Star24Regular width={15} />}
          tone="tax"
          label="Points in circulation"
          value={customers.reduce((s2, c) => s2 + c.loyaltyPoints, 0).toLocaleString('en-IN')}
          foot={`≈ ${fmtMoney((customers.reduce((s2, c) => s2 + c.loyaltyPoints, 0) * settings.redeemValue) / 100, settings.currency)} liability`}
        />
        <KpiCard
          icon={<Gift24Regular width={15} />}
          tone="customers"
          label="Members"
          value={customers.length}
          foot="Reward-ready shoppers"
        />
        <KpiCard
          icon={<Money24Regular width={15} />}
          tone="profit"
          label="Redeemed so far"
          value={fmtMoney(
            ledger.filter((l) => l.points < 0).reduce((s2, l) => s2 + Math.abs(l.points), 0) *
              (settings.redeemValue / 100),
            settings.currency
          )}
          foot="Points burned on discounts"
        />
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 1fr', alignItems: 'start' }}>
        <div className="fcard fcard--pad">
          <div className="fcard-title">Leaderboard · top members</div>
          {topCustomers.length === 0 ? (
            <div className="empty-state" style={{ padding: 24 }}>
              <p className="text-sm">No members yet. Customers are added when you bill them.</p>
            </div>
          ) : (
            <table className="ftable">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Customer</th>
                  <th className="num">Points</th>
                  <th className="num">Value</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {topCustomers.map((c, i) => (
                  <tr key={c.id}>
                    <td>
                      <span className="fchip fchip--amber">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</span>
                    </td>
                    <td>
                      <div className="text-bold">{c.name}</div>
                      <div className="text-sm text-secondary">{c.phone}</div>
                    </td>
                    <td className="num text-bold">{c.loyaltyPoints}</td>
                    <td className="num">{(c.loyaltyPoints * settings.redeemValue) / 100} {settings.currency}</td>
                    <td className="num">
                      <button className="fbtn fbtn--sm fbtn--secondary" onClick={() => setAdjustFor(c.id ?? null)}>
                        <Add24Regular width={14} height={14} /> Adjust
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="row gap-8 mt-16">
            <button className="fbtn fbtn--primary" onClick={() => setAdjustFor(customers[0]?.id ?? null)}>
              <Add24Regular /> Give bonus points
            </button>
          </div>
        </div>

        <div className="fcard fcard--pad">
          <div className="fcard-title">Points ledger</div>
          <div className="searchbox mb-8" style={{ maxWidth: '100%' }}>
            <Search24Regular />
            <input placeholder="Filter by customer…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {sortedLedger.length === 0 ? (
            <div className="empty-state" style={{ padding: 24 }}>
              <p className="text-sm">No points activity yet.</p>
            </div>
          ) : (
            <div style={{ maxHeight: 380, overflowY: 'auto' }}>
              {sortedLedger.map((l) => (
                <div key={l.id} className="row-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--n-3)' }}>
                  <div className="flex-1">
                    <div className="text-sm text-bold">{l.customerName}</div>
                    <div className="text-sm text-secondary">{fmtDateTime(l.date)}</div>
                    <div className="text-sm text-secondary">{l.reason}</div>
                  </div>
                  <span className={`fchip ${l.points >= 0 ? 'fchip--green' : 'fchip--red'}`}>
                    {l.points >= 0 ? '+' : ''}{l.points} pts
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={adjustFor !== null}
        onClose={() => setAdjustFor(null)}
        title={`Adjust points — ${adjustCustomer?.name ?? ''}`}
        footer={
          <>
            <button className="fbtn" onClick={() => setAdjustFor(null)}>Cancel</button>
            <button className="fbtn fbtn--primary" onClick={applyAdjust}>
              <ArrowSync24Regular /> Apply
            </button>
          </>
        }
      >
        <div className="row gap-8 mb-16">
          <button
            className={`fbtn fbtn--sm ${adjust.add ? 'fbtn--primary' : 'fbtn--secondary'}`}
            onClick={() => setAdjust({ ...adjust, add: true })}
          >
            + Add points
          </button>
          <button
            className={`fbtn fbtn--sm ${!adjust.add ? 'fbtn--danger' : 'fbtn--secondary'}`}
            onClick={() => setAdjust({ ...adjust, add: false })}
          >
            − Deduct points
          </button>
        </div>
        <div className="finput-wrap">
          <label>Points</label>
          <input
            className="finput"
            type="number"
            min={0}
            value={adjust.points || ''}
            onChange={(e) => setAdjust({ ...adjust, points: Number(e.target.value) || 0 })}
          />
        </div>
        <div className="finput-wrap">
          <label>Reason</label>
          <input className="finput" value={adjust.reason} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} />
        </div>
        <p className="text-sm text-secondary">
          Current balance: <b>{adjustCustomer?.loyaltyPoints}</b> pts → will be{' '}
          <b>{Math.max(0, (adjustCustomer?.loyaltyPoints ?? 0) + (adjust.add ? adjust.points : -adjust.points))}</b> pts
        </p>
      </Dialog>
    </div>
  )
}