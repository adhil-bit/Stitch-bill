import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { Html5Qrcode } from 'html5-qrcode'
import {
  ScanCamera24Regular,
  Payment24Regular,
  Copy24Regular,
  Checkmark24Regular,
  Link24Regular,
  Alert24Regular,
  ArrowDownload24Regular,
  TabInPrivate24Regular
} from '../components/icons'
import { useSettings, buildUpiLink } from '../hooks/useSettings'
import { PageHeader } from '../components/ui'
import { useToast } from '../components/Toast'
import { fmtMoney } from '../db/db'

export default function PaymentsPage() {
  const { settings } = useSettings()
  const toast = useToast()
  const [tab, setTab] = useState<'pay' | 'scan'>('pay')
  const [amount, setAmount] = useState(0)
  const [note, setNote] = useState('Store purchase')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [scannerOn, setScannerOn] = useState(false)
  const [scanResult, setScanResult] = useState<{ pa: string; pn?: string; am?: string; tn?: string } | null>(null)
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const scanDivRef = useRef<HTMLDivElement>(null)

  const upiLink = amount > 0 ? buildUpiLink(settings.upiId, settings.upiName, amount, note) : ''

  useEffect(() => {
    if (amount > 0 && settings.upiId) {
      QRCode.toDataURL(upiLink, { width: 420, margin: 1, color: { dark: '#1b1a19', light: '#ffffff' } })
        .then(setQrDataUrl)
        .catch(console.error)
    } else {
      setQrDataUrl('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, settings.upiId, settings.upiName, note])

  async function startScan() {
    if (!scanDivRef.current) return
    const scanner = new Html5Qrcode('upi-scan-region', { verbose: false })
    scannerRef.current = scanner
    scannerOnRef(true)
    try {
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (text) => {
          const parsed = parseUpi(text)
          if (parsed) {
            setScanResult(parsed)
            stopScan()
          } else {
            toast('Not a UPI QR — try again', <Alert24Regular />)
          }
        },
        () => {}
      )
    } catch (e) {
      console.error(e)
      scannerOnRef(false)
      toast('Camera unavailable or permission denied', <Alert24Regular />)
    }
  }

  function scannerOnRef(v: boolean) {
    setScannerOn(v)
  }

  async function stopScan() {
    try {
      await scannerRef.current?.stop()
      scannerRef.current?.clear()
    } catch {
      /* already stopped */
    }
    scannerRef.current = null
    setScannerOn(false)
  }

  useEffect(() => {
    return () => {
      scannerRef.current?.stop().catch(() => {})
    }
  }, [])

  function copyUpi() {
    navigator.clipboard?.writeText(settings.upiId).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
    toast('UPI ID copied')
  }

  function openUpiApp() {
    if (upiLink) window.location.href = upiLink
  }

  return (
    <div>
      <PageHeader
        title="Payments & UPI"
        subtitle="Show a QR to collect payment, or scan a customer's QR to auto-fill a bill."
        actions={
          <>
            <button className={`fbtn ${tab === 'pay' ? 'fbtn--primary' : 'fbtn--secondary'}`} onClick={() => setTab('pay')}>
              <Payment24Regular /> Show my QR
            </button>
            <button className={`fbtn ${tab === 'scan' ? 'fbtn--primary' : 'fbtn--secondary'}`} onClick={() => setTab('scan')}>
              <ScanCamera24Regular /> Scan QR
            </button>
          </>
        }
      />

      {tab === 'pay' ? (
        <div className="cols-qr-form">
          <div className="fcard fcard--pad">
            <div className="fcard-title fcard-title--md">
              <Payment24Regular /> Accept UPI payment
            </div>
            <div className="finput-wrap">
              <label>Amount ({settings.currency})</label>
              <input
                className="finput"
                type="number"
                min={0}
                step="0.01"
                value={amount || ''}
                placeholder="0.00"
                onChange={(e) => setAmount(Number(e.target.value) || 0)}
                autoFocus
              />
            </div>
            <div className="row gap-4 mb-16" style={{ flexWrap: 'wrap' }}>
              {[50, 100, 200, 500, 1000, 2000].map((k) => (
                <button key={k} className="fbtn fbtn--sm fbtn--secondary fbtn--pill" onClick={() => setAmount(k)}>
                  {k}
                </button>
              ))}
            </div>
            <div className="finput-wrap">
              <label>Note / reference</label>
              <input className="finput" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>

            <div className="fcard" style={{ background: 'var(--n-2)', padding: 12, marginBottom: 16 }}>
              <div className="row-between mb-8">
                <span className="text-sm text-secondary">Your UPI ID</span>
                <span className="upi-badge">
                  UPI <small>ID</small>
                </span>
              </div>
              <div className="row gap-8">
                <code style={{ fontSize: 14, flex: 1, userSelect: 'all' }}>{settings.upiId}</code>
                <button className="fbtn fbtn--icon fbtn--sm" onClick={copyUpi} aria-label="Copy UPI ID">
                  {copied ? <Checkmark24Regular style={{ color: 'var(--fluent-green)' }} /> : <Copy24Regular />}
                </button>
              </div>
              <div className="text-sm text-secondary mt-8">
                Change this in <b>Settings → Payments</b>
              </div>
            </div>

            <button className="fbtn fbtn--primary fbtn--block fbtn--lg" disabled={!upiLink} onClick={openUpiApp}>
              <Link24Regular /> Open UPI app & pay {amount > 0 ? fmtMoney(amount, settings.currency) : ''}
            </button>
          </div>

          <div className="fcard fcard--pad center">
            <div className="fcard-title fcard-title--md" style={{ justifyContent: 'center' }}>
              <TabInPrivate24Regular /> Pay using any UPI app
            </div>
            {qrDataUrl ? (
              <>
                <div className="qr-box center">
                  <img src={qrDataUrl} alt="UPI payment QR" style={{ width: 260, height: 260, borderRadius: 6 }} />
                </div>
                <div className="text-lg text-bold mt-16">{fmtMoney(amount, settings.currency)}</div>
                <div className="text-secondary text-sm">Scan with GPay · PhonePe · Paytm · BHIM</div>
                <div className="row gap-8 mt-16" style={{ justifyContent: 'center' }}>
                  <a className="fbtn fbtn--secondary" download={`upi-${amount}.png`} href={qrDataUrl}>
                    <ArrowDownload24Regular /> Download QR
                  </a>
                  <button className="fbtn fbtn--secondary" onClick={openUpiApp}>
                    <Link24Regular /> Deep link
                  </button>
                </div>
              </>
            ) : (
              <div className="empty-state">
                <div className="e-ico">🔳</div>
                <h4>Enter an amount</h4>
                <p>Your UPI QR will appear here instantly.</p>
              </div>
            )}
            <div className="text-sm text-secondary mt-16" style={{ maxWidth: 380, margin: '8px auto 0' }}>
              💡 <b>Tip:</b> use the <b>Scan QR</b> tab to read a customer&apos;s QR from your camera and capture
              their UPI ID + amount in seconds.
            </div>
          </div>
        </div>
      ) : (
        <div className="cols-main-side">
          <div className="fcard fcard--pad">
            <div className="fcard-title fcard-title--md">
              <ScanCamera24Regular /> Scan a QR with your camera
            </div>
            {!scannerOn ? (
              <div className="empty-state">
                <div className="e-ico">📷</div>
                <h4>Camera scan ready</h4>
                <p>Point at a payment QR (any UPI app or a UPI id@bank string).</p>
                <button className="fbtn fbtn--primary fbtn--lg mt-8" onClick={startScan}>
                  <ScanCamera24Regular /> Start camera
                </button>
              </div>
            ) : (
              <>
                <div
                  id="upi-scan-region"
                  ref={scanDivRef}
                  style={{
                    width: '100%',
                    minHeight: 320,
                    borderRadius: 8,
                    overflow: 'hidden',
                    background: '#0c0c0c'
                  }}
                />
                <button className="fbtn fbtn--secondary mt-16" onClick={stopScan}>
                  Stop camera
                </button>
              </>
            )}
            <div className="text-sm text-secondary mt-16">
              📱 Works with any UPI-format QR: <code>upi://pay?pa=name@bank&amp;am=100</code> — many shops print
              these on their payment stickers.
            </div>
          </div>

          <div className="fcard fcard--pad">
            <div className="fcard-title fcard-title--md">
              <Payment24Regular /> Last scan result
            </div>
            {scanResult ? (
              <div>
                <div className="customer-pill mb-8">
                  <span className="text-sm text-secondary">Payee (pa)</span>
                  <b>{scanResult.pa}</b>
                </div>
                {scanResult.pn && (
                  <div className="customer-pill mb-8">
                    <span className="text-sm text-secondary">Name</span>
                    <b>{scanResult.pn}</b>
                  </div>
                )}
                {scanResult.am && (
                  <div className="customer-pill mb-8">
                    <span className="text-sm text-secondary">Amount</span>
                    <b className="text-lg">{fmtMoney(Number(scanResult.am), settings.currency)}</b>
                  </div>
                )}
                {scanResult.tn && (
                  <div className="customer-pill mb-8">
                    <span className="text-sm text-secondary">Note</span>
                    <b>{scanResult.tn}</b>
                  </div>
                )}
                <p className="text-sm text-secondary">
                  You can use the payee ID in <b>Settings → Payments</b>, or start a bill of that amount in{' '}
                  <b>Billing</b>.
                </p>
              </div>
            ) : (
              <div className="empty-state" style={{ padding: 24 }}>
                <div className="e-ico" style={{ fontSize: 30 }}>🔍</div>
                <p>No QR scanned yet.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function parseUpi(text: string) {
  try {
    if (!text.includes('upi://')) return null
    const q = text.slice(text.indexOf('?') + 1)
    const params = new URLSearchParams(q)
    const pa = params.get('pa')
    if (!pa) return null
    return {
      pa,
      pn: params.get('pn') || undefined,
      am: params.get('am') || undefined,
      tn: params.get('tn') || undefined
    }
  } catch {
    return null
  }
}