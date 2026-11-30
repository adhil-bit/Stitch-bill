import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'
import {
  ScanCamera24Regular,
  Dismiss24Regular,
  Keyboard24Regular,
  Checkmark24Regular
} from './icons'
import { useToast } from './Toast'

const REGION_ID = 'barcode-camera-region'
const FMT = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODE_39
]

/**
 * Barcode input: supports three capture paths
 *  1. USB/handheld scanner — it types the digits and presses Enter (natural tab flow)
 *  2. manual typing
 *  3. live web camera decoding (CODE128 / EAN / UPC)
 *
 * Usage: <BarcodeInput value={code} onChange={set} placeholder="Scan or type barcode…" />
 */
export function BarcodeInput({
  value,
  onChange,
  placeholder = 'Scan or type barcode',
  autoFocus = false
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [camOpen, setCamOpen] = useState(false)
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const toast = useToast()
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const toastRef = useRef(toast)
  toastRef.current = toast

  // ----- camera lifecycle -----
  async function startCamera() {
    try {
      const devices = await Html5Qrcode.getCameras()
      if (!devices || devices.length === 0) throw new Error('No camera found')
      const back = devices.find((d) => /back|environment/i.test(d.label)) || devices[devices.length - 1]
      const scanner = new Html5Qrcode(REGION_ID, { verbose: false, formatsToSupport: FMT })
      scannerRef.current = scanner
      await scanner.start(
        { deviceId: { exact: back.id } },
        { fps: 10, qrbox: { width: 220, height: 120 } },
        (txt: string) => {
          const clean = txt.replace(/[^0-9A-Za-z*+%\-]/g, '').trim()
          if (clean) {
            onChangeRef.current(clean)
            toastRef.current(`Scanned ${clean}`)
            setTimeout(() => stopCamera(), 250)
          }
        },
        () => {}
      )
    } catch (e) {
      console.error('barcode camera:', e)
      setCamOpen(false)
      toastRef.current('Camera unavailable — type the barcode instead')
    }
  }

  async function stopCamera() {
    try {
      await scannerRef.current?.stop()
      scannerRef.current?.clear()
    } catch {
      /* already stopped */
    }
    scannerRef.current = null
    setCamOpen(false)
  }

  useEffect(() => {
    if (camOpen) startCamera()
    else if (scannerRef.current) stopCamera()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camOpen])

  useEffect(() => {
    return () => {
      scannerRef.current?.stop().catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (autoFocus) ref.current?.focus()
  }, [autoFocus])

  return (
    <div>
      <div className="input-with-icon">
        <span className="input-ic">
          <Keyboard24Regular width={16} height={16} />
        </span>
        <input
          ref={ref}
          className="finput"
          style={{ paddingRight: 44 }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
        />
        {!camOpen && (
          <button
            type="button"
            className="fbtn fbtn--icon fbtn--sm"
            style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }}
            onClick={() => setCamOpen(true)}
            title="Scan barcode with camera"
          >
            <ScanCamera24Regular />
          </button>
        )}
      </div>

      {camOpen && (
        <div className="mt-8">
          <div
            id={REGION_ID}
            style={{ width: '100%', maxWidth: 420, borderRadius: 10, overflow: 'hidden', background: '#111', minHeight: 160 }}
          />
          <div className="row gap-8 mt-8">
            <button type="button" className="fbtn fbtn--secondary fbtn--sm" onClick={stopCamera}>
              <Dismiss24Regular width={14} /> Stop camera
            </button>
          </div>
        </div>
      )}
    </div>
  )
}