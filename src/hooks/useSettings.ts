import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { db, defaultSettings, type AppSettings } from '../db/db'

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(defaultSettings)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let live = true
    db.settings.get('store').then((s) => {
      if (live) {
        if (s) setSettings(s)
        setLoaded(true)
      }
    })
    const sub = liveQuery(() => db.settings.get('store')).subscribe({
      next: (s) => {
        if (s) setSettings(s)
        else setSettings(defaultSettings)
      },
      error: console.error
    })
    return () => {
      live = false
      sub.unsubscribe()
    }
  }, [])

  return { settings, loaded }
}

/** Build a UPI deep-link URI for a payment intent. */
export function buildUpiLink(
  upiId: string,
  name: string,
  amount: number,
  note: string
): string {
  const params = new URLSearchParams({
    pa: upiId,
    pn: name,
    am: amount.toFixed(2),
    cu: 'INR',
    tn: note,
    tr: `SB${Date.now()}`
  })
  // Remove trailing '=' that URLSearchParams adds for empty
  return `upi://pay?${params.toString()}`
}