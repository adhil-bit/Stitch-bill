import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Add24Regular,
  Delete24Regular,
  People24Regular,
  Search24Regular,
  Star24Regular,
  Edit24Regular,
  Phone24Regular,
  Money24Regular,
  Alert24Regular,
  Checkmark24Regular
} from '../components/icons'
import { db, fmtMoney, genId, type Customer } from '../db/db'
import { Dialog } from '../components/Dialog'
import { useToast } from '../components/Toast'
import { useSettings } from '../hooks/useSettings'
import { KpiCard, PageHeader } from '../components/ui'

export default function CustomersPage() {
  const { settings } = useSettings()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [form, setForm] = useState({ name: '', phone: '', email: '' })
  const [editing, setEditing] = useState<Customer | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [confirmDel, setConfirmDel] = useState<Customer | null>(null)

  const customers = useLiveQuery(() => db.customers.toArray(), []) ?? []
  const rewards = useLiveQuery(() => db.rewards.toArray(), []) ?? []

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return customers
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.includes(q)
    )
  }, [customers, search])

  const totalPointsOut = customers.reduce((s, c) => s + c.loyaltyPoints, 0)
  const totalSpend = customers.reduce((s, c) => s + c.totalSpent, 0)

  function openNew() {
    setEditing(null)
    setForm({ name: '', phone: '', email: '' })
    setShowForm(true)
  }
  function openEdit(c: Customer) {
    setEditing(c)
    setForm({ name: c.name, phone: c.phone, email: c.email || '' })
    setShowForm(true)
  }
  async function save() {
    if (!form.name.trim()) return toast('Name is required', <Alert24Regular />)
    if (editing?.id) {
      await db.customers.update(editing.id, { name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() })
      toast('Customer updated', <Checkmark24Regular />)
    } else {
      await db.customers.add({
        id: genId('customers'),
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        createdAt: Date.now(),
        loyaltyPoints: 0,
        totalSpent: 0
      })
      toast('Customer added', <Checkmark24Regular />)
    }
    setShowForm(false)
  }
  async function doDelete() {
    if (!confirmDel?.id) return
    await db.customers.delete(confirmDel.id)
    toast('Customer removed')
    setConfirmDel(null)
  }

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle={`${customers.length} registered · ${totalPointsOut} points outstanding`}
        actions={
          <button className="fbtn fbtn--primary" onClick={openNew}>
            <Add24Regular /> Add Customer
          </button>
        }
      />

      <div className="kpi-grid kpi-grid--3">
        <KpiCard
          icon={<People24Regular width={15} />}
          tone="customers"
          label="Customers"
          value={customers.length}
        />
        <KpiCard
          icon={<Star24Regular width={15} />}
          tone="tax"
          label="Loyalty points out"
          value={totalPointsOut}
          foot={`≈ ${fmtMoney(totalPointsOut * 0.01 * settings.redeemValue, settings.currency)} redemption value`}
        />
        <KpiCard
          icon={<Money24Regular width={15} />}
          tone="profit"
          label="Lifetime spend"
          value={fmtMoney(totalSpend, settings.currency)}
        />
      </div>

      <div className="searchbox mb-16" style={{ maxWidth: 380 }}>
        <Search24Regular />
        <input placeholder="Search by name or phone…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {filtered.length === 0 ? (
        <div className="fcard empty-state">
          <div className="e-ico">👥</div>
          <h4>No customers yet</h4>
          <p>Add customers to track purchases and award loyalty points.</p>
        </div>
      ) : (
        <div className="grid grid-3">
          {filtered.map((c) => (
            <div key={c.id} className="fcard fcard--hover fcard--pad">
              <div className="row-between">
                <div className="row gap-8">
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      background: 'var(--fluent-blue-bg)',
                      color: 'var(--fluent-blue-dark)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: 16,
                      flex: 'none'
                    }}
                  >
                    {c.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-bold">{c.name}</div>
                    <div className="text-sm text-secondary row gap-4">
                      <Phone24Regular width={12} height={12} /> {c.phone}
                    </div>
                  </div>
                </div>
                <div className="row gap-4">
                  <button className="fbtn fbtn--icon fbtn--sm" onClick={() => openEdit(c)} aria-label="Edit">
                    <Edit24Regular width={16} height={16} />
                  </button>
                  <button className="fbtn fbtn--icon fbtn--sm fbtn--danger" onClick={() => setConfirmDel(c)} aria-label="Delete">
                    <Delete24Regular width={16} height={16} />
                  </button>
                </div>
              </div>
              <div className="row gap-8 mt-16 wrap">
                <span className="fchip fchip--amber">⭐ {c.loyaltyPoints} pts</span>
                <span className="fchip fchip--green">Spent {fmtMoney(c.totalSpent, settings.currency)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editing ? 'Edit customer' : 'Add customer'}
        footer={
          <>
            <button className="fbtn" onClick={() => setShowForm(false)}>Cancel</button>
            <button className="fbtn fbtn--primary" onClick={save}>
              {editing ? 'Save' : 'Add'}
            </button>
          </>
        }
      >
        <div className="finput-wrap">
          <label>Full name *</label>
          <input className="finput" autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="finput-wrap">
          <label>Phone *</label>
          <input className="finput" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 …" />
        </div>
        <div className="finput-wrap">
          <label>Email (optional)</label>
          <input className="finput" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <p className="text-sm text-secondary">
          New customers start with 0 points. Points are earned automatically on every bill when the customer is
          selected in Billing.
        </p>
      </Dialog>

      <Dialog
        open={!!confirmDel}
        onClose={() => setConfirmDel(null)}
        title="Delete customer?"
        footer={
          <>
            <button className="fbtn" onClick={() => setConfirmDel(null)}>Cancel</button>
            <button className="fbtn fbtn--danger" onClick={doDelete}>
              <Delete24Regular /> Delete
            </button>
          </>
        }
      >
        <p>
          <b>{confirmDel?.name}</b> and their <b>{confirmDel?.loyaltyPoints}</b> loyalty points will be removed.
          Past bills keep their name.
        </p>
      </Dialog>
    </div>
  )
}