import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Save24Regular,
  BuildingShop24Regular,
  Payment24Regular,
  Star24Regular,
  DocumentText24Regular,
  Alert24Regular,
  Checkmark24Regular,
  ArrowCounterclockwise24Regular,
  ArrowDownload24Regular,
  ArrowUpload24Regular,
  Sparkle24Regular,
  Database24Regular
} from '../components/icons'
import { db, defaultSettings, type AppSettings } from '../db/db'
import { loadDemoData } from '../db/demo'
import { useToast } from '../components/Toast'
import {
  connectNeon,
  disconnectNeon,
  pullAll,
  pushAll,
  subscribeCloud,
  loadNeonUrl,
  saveNeonUrl,
  type CloudStatus
} from '../db/neon'
import { suspendSync } from '../db/sync'
import { PageHeader } from '../components/ui'

export default function SettingsPage() {
  const toast = useToast()
  const saved = useLiveQuery(() => db.settings.get('store'), []) ?? defaultSettings
  const [cloud, setCloud] = useState<CloudStatus>(() => ({ connected: false, url: loadNeonUrl(), lastSync: 0, pending: 0, error: '' }))
  const [cloudBusy, setCloudBusy] = useState(false)
  useEffect(() => subscribeCloud(setCloud), [])
  const [form, setForm] = useState<AppSettings>(saved)

  // sync local form when DB loads
  const [init, setInit] = useState(false)
  if (!init) {
    setForm(saved)
    setInit(true)
  }

  function set<K extends keyof AppSettings>(key: K) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }))
  }
  function setNum(key: 'taxRate' | 'pointsPerRupee' | 'redeemValue') {
    return (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [key]: Number(e.target.value) || 0 }))
  }

  async function save() {
    await db.settings.put({ ...form, id: 'store' })
    toast('Settings saved', <Checkmark24Regular />)
  }
  async function reset() {
    await db.settings.put(defaultSettings)
    setForm(defaultSettings)
    toast('Reset to defaults', <ArrowCounterclockwise24Regular />)
  }

  async function exportBackup() {
    const data = {
      products: await db.products.toArray(),
      items: await db.items.toArray(),
      modifiers: await db.modifiers.toArray(),
      addons: await db.addons.toArray(),
      customers: await db.customers.toArray(),
      sales: await db.sales.toArray(),
      rewards: await db.rewards.toArray(),
      settings: await db.settings.toArray(),
      exportedAt: new Date().toISOString()
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `stitchbill-backup-${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast('Backup downloaded')
  }

  async function importBackup(file: File) {
    try {
      const text = await file.text()
      const data = JSON.parse(text)
      if (!data.items || !data.sales) throw new Error('bad file')
      await db.transaction('rw', [db.products, db.items, db.modifiers, db.addons, db.customers, db.sales, db.rewards, db.settings], async () => {
        await Promise.all([db.products.clear(), db.items.clear(), db.modifiers.clear(), db.addons.clear(), db.customers.clear(), db.sales.clear(), db.rewards.clear(), db.settings.clear()])
        await db.products.bulkAdd(data.products || [])
        await db.items.bulkAdd(data.items)
        await db.modifiers.bulkAdd(data.modifiers || [])
        await db.addons.bulkAdd(data.addons || [])
        await db.customers.bulkAdd(data.customers)
        await db.sales.bulkAdd(data.sales)
        await db.rewards.bulkAdd(data.rewards)
        if (data.settings?.length) await db.settings.bulkPut(data.settings)
      })
      toast('Backup restored', <Checkmark24Regular />)
    } catch (e) {
      console.error(e)
      toast('Could not restore backup', <Alert24Regular />)
    }
  }

  async function loadDemo() {
    try {
      const n = await loadDemoData()
      toast(`${n} demo bills created — explore the app!`, <Checkmark24Regular />)
    } catch (e: any) {
      toast(e?.message || 'Demo data already exists', <Alert24Regular />)
    }
  }

  async function connectCloud(url: string) {
    setCloudBusy(true)
    try {
      await connectNeon(url)
      saveNeonUrl(url.trim())
      toast('Connected to Neon database', <Checkmark24Regular />)
    } catch (e: any) {
      console.error(e)
      toast('Cloud connect failed: ' + (e?.message || String(e)), <Alert24Regular />)
    } finally {
      setCloudBusy(false)
    }
  }

  async function doPull() {
    setCloudBusy(true)
    try {
      suspendSync(true)
      const n = await pullAll()
      suspendSync(false)
      toast(`Pulled ${n} records from cloud`, <Checkmark24Regular />)
    } catch (e: any) {
      suspendSync(false)
      toast('Pull failed: ' + (e?.message || String(e)), <Alert24Regular />)
    } finally {
      setCloudBusy(false)
    }
  }

  async function doPushAll() {
    setCloudBusy(true)
    try {
      const n = await pushAll()
      toast(`Pushed ${n} records to cloud`, <Checkmark24Regular />)
    } catch (e: any) {
      toast('Push failed: ' + (e?.message || String(e)), <Alert24Regular />)
    } finally {
      setCloudBusy(false)
    }
  }

  const totalSales = useLiveQuery(() => db.sales.count(), []) ?? 0

  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="Store profile, billing rules, UPI and loyalty configuration"
        actions={
          <>
            <button className="fbtn fbtn--secondary" onClick={reset}>
              <ArrowCounterclockwise24Regular /> Reset
            </button>
            <button className="fbtn fbtn--primary" onClick={save}>
              <Save24Regular /> Save settings
            </button>
          </>
        }
      />

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr)', alignItems: 'start' }}>
        <div>
          <div className="fcard fcard--pad mb-16">
            <div className="fcard-title"><BuildingShop24Regular /> Store profile</div>
            <div className="grid grid-2" style={{ gap: 0 }}>
              <div className="finput-wrap">
                <label>Store name</label>
                <input className="finput" value={form.storeName} onChange={set('storeName')} />
              </div>
              <div className="finput-wrap">
                <label>Tagline</label>
                <input className="finput" value={form.tagline} onChange={set('tagline')} />
              </div>
              <div className="finput-wrap" style={{ gridColumn: '1 / -1' }}>
                <label>Address</label>
                <input className="finput" value={form.address} onChange={set('address')} />
              </div>
              <div className="finput-wrap">
                <label>Phone</label>
                <input className="finput" value={form.phone} onChange={set('phone')} />
              </div>
              <div className="finput-wrap">
                <label>Logo emoji</label>
                <input className="finput" value={form.logoEmoji} onChange={set('logoEmoji')} />
              </div>
              <div className="finput-wrap">
                <label>GSTIN</label>
                <input className="finput" value={form.gstin} onChange={set('gstin')} />
              </div>
              <div className="finput-wrap">
                <label>Invoice prefix</label>
                <input className="finput" value={form.invoicePrefix} onChange={set('invoicePrefix')} />
              </div>
            </div>
          </div>

          <div className="fcard fcard--pad mb-16">
            <div className="fcard-title"><DocumentText24Regular /> Billing rules</div>
            <div className="grid grid-2" style={{ gap: 0 }}>
              <div className="finput-wrap">
                <label>GST / tax rate (%)</label>
                <input className="finput" type="number" value={form.taxRate} onChange={setNum('taxRate')} />
              </div>
              <div className="finput-wrap">
                <label>Currency symbol</label>
                <input className="finput" value={form.currency} onChange={set('currency')} />
              </div>
            </div>
          </div>

          <div className="fcard fcard--pad mb-16">
            <div className="fcard-title"><Payment24Regular /> Payments & UPI</div>
            <div className="grid grid-2" style={{ gap: 0 }}>
              <div className="finput-wrap" style={{ gridColumn: '1 / -1' }}>
                <label>UPI ID (for your store)</label>
                <input className="finput" value={form.upiId} onChange={set('upiId')} placeholder="you@upi" />
              </div>
              <div className="finput-wrap" style={{ gridColumn: '1 / -1' }}>
                <label>UPI display name</label>
                <input className="finput" value={form.upiName} onChange={set('upiName')} />
              </div>
            </div>
            <p className="text-sm text-secondary">
              This is the payee shown on your payment QR. Customers scan it with any UPI app.
            </p>
          </div>

          <div className="fcard fcard--pad">
            <div className="fcard-title"><Star24Regular /> Loyalty program</div>
            <div className="grid grid-2" style={{ gap: 0 }}>
              <div className="finput-wrap">
                <label>Points per ₹1 spent</label>
                <input className="finput" type="number" value={form.pointsPerRupee} onChange={setNum('pointsPerRupee')} />
              </div>
              <div className="finput-wrap">
                <label>₹ off per 100 points</label>
                <input className="finput" type="number" value={form.redeemValue} onChange={setNum('redeemValue')} />
              </div>
            </div>
          </div>
        </div>

        <div>
          <div className="fcard fcard--pad mb-16">
            <div className="fcard-title"><Database24Regular /> Cloud database — Neon (Postgres)</div>
            <p className="text-sm text-secondary mb-8">
              Neon is the source of truth when connected. Everything is mirrored to this device for full offline
              use, and changes sync to the cloud automatically.
            </p>
            <div className="row gap-8 mb-8">
              <span className={`fchip ${cloud.connected ? 'fchip--green' : 'fchip--red'}`}>
                {cloud.connected ? '● Connected' : '○ Not connected'}
              </span>
              {cloud.connected && cloud.lastSync > 0 && (
                <span className="fchip">
                  Last sync {new Date(cloud.lastSync).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              {cloud.connected && cloud.pending > 0 && <span className="fchip fchip--amber">⏳ {cloud.pending} pending</span>}
            </div>
            <div className="finput-wrap">
              <label>Connection string (postgresql://…)</label>
              <input
                className="finput"
                type="password"
                value={cloud.url}
                onChange={(e) => setCloud({ ...cloud, url: e.target.value })}
                placeholder="postgresql://user:password@ep-….neon.tech/neondb"
              />
            </div>
            <div className="row gap-8 mb-16">
              {!cloud.connected ? (
                <button className="fbtn fbtn--primary" disabled={cloudBusy || !cloud.url} onClick={() => connectCloud(cloud.url)}>
                  {cloudBusy ? 'Connecting…' : 'Connect'}
                </button>
              ) : (
                <button className="fbtn fbtn--secondary" disabled={cloudBusy} onClick={() => disconnectNeon()}>
                  Disconnect
                </button>
              )}
              <button className="fbtn fbtn--secondary" disabled={cloudBusy || !cloud.connected} onClick={doPushAll}>
                Push local → cloud
              </button>
              <button className="fbtn fbtn--secondary" disabled={cloudBusy || !cloud.connected} onClick={doPull}>
                Pull cloud → local
              </button>
            </div>
            <div className="fchip fchip--amber" style={{ height: 'auto', padding: '8px 12px', borderRadius: 6, whiteSpace: 'normal', lineHeight: 1.5 }}>
              ⚠️ The connection string gives full database access and is stored on this device in the browser. Use a
              Neon role limited to a single database; for multi-user production, route through a backend — see README.
            </div>
          </div>

          <div className="fcard fcard--pad mb-16">
            <p className="text-sm text-secondary mb-16">
              All data lives in this device's IndexedDB — it works fully offline. Export a JSON backup regularly,
              especially before clearing browser data.
            </p>
            <button className="fbtn fbtn--secondary fbtn--block mb-8" onClick={exportBackup}>
              <ArrowDownload24Regular /> Export backup
            </button>
            <label className="fbtn fbtn--secondary fbtn--block" style={{ cursor: 'pointer' }}>
              <ArrowUpload24Regular /> Restore backup
              <input
                type="file"
                accept="application/json"
                style={{ display: 'none' }}
                onChange={(e) => e.target.files?.[0] && importBackup(e.target.files[0])}
              />
            </label>
            <div className="fchip fchip--blue mt-16" style={{ height: 28 }}>
              {totalSales} bills stored locally
            </div>
          </div>

          <div className="fcard fcard--pad">
            <div className="fcard-title"><BuildingShop24Regular /> Install & offline</div>
            <ul style={{ paddingLeft: 18, margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.9 }}>
              <li><b>Install:</b> open in Chrome/Edge → ⋮ → <b>Install app</b> → works like a native app.</li>
              <li>iPhone: Safari → <b>Share</b> → <b>Add to Home Screen</b>.</li>
              <li>Fully offline: sales, inventory and loyalty all work with no internet.</li>
              <li>UPI QR pay opens your installed UPI app automatically.</li>
            </ul>
          </div>

          <div className="fcard fcard--pad mt-16">
            <div className="fcard-title"><Sparkle24Regular /> Try it with sample data</div>
            <p className="text-sm text-secondary mb-16">
              Loads 14 items, 4 customers and ~50 demo bills over the last 14 days so you can explore every
              module instantly.
            </p>
            <button className="fbtn fbtn--secondary fbtn--block" onClick={loadDemo}>
              <Sparkle24Regular /> Load sample data
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}