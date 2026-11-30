import { useEffect, useState } from 'react'
import { db } from './db'
import { isConnected, upsertRecord, deleteRecord, setPending } from './neon'

/**
 * Write-through sync bridge.
 *
 * Every local write (Dexie 'creating' / 'updating' / 'deleting' hooks) is
 * appended to a durable queue. When Neon is connected AND the device is
 * online, the queue is flushed automatically (shortly after a write, and on
 * every reconnect). The queue survives reloads via localStorage, so sales
 * made offline sync to the cloud as soon as the device is back online.
 */

type TableName = 'products' | 'items' | 'modifiers' | 'addons' | 'customers' | 'sales' | 'rewards' | 'settings'

interface Op {
  mode: 'put' | 'del'
  t: TableName
  id?: number
  obj?: Record<string, unknown>
}

const KEY = 'stitchbill-sync-queue'
let queue: Op[] = []
let timer: ReturnType<typeof setTimeout> | null = null
let suspended = false
let flushing = false
let flushScheduled = false

export function isOnline() {
  return typeof navigator !== 'undefined' ? navigator.onLine !== false : true
}

function load() {
  try {
    queue = JSON.parse(localStorage.getItem(KEY) || '[]')
  } catch {
    queue = []
  }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(queue.slice(-2000)))
  } catch {
    /* ignore */
  }
}

function enqueue(op: Op) {
  if (suspended) return
  queue.push(op)
  save()
  setPending(queue.length)
  if (isConnected() && isOnline()) scheduleFlush()
}

/** Pause enqueue while we do bulk local writes (e.g. pullAll replaces cache). */
export function suspendSync(v: boolean) {
  suspended = v
  if (!v) setPending(queue.length)
}

function scheduleFlush() {
  if (flushScheduled) return
  flushScheduled = true
  timer = setTimeout(() => {
    flushScheduled = false
    flush()
  }, 600)
}

async function flush() {
  if (flushing || !isConnected() || !isOnline() || queue.length === 0) return
  flushing = true
  try {
    const batch = queue
    queue = []
    save()
    setPending(queue.length)
    const results = await Promise.allSettled(
      batch.map((op) =>
        op.mode === 'put' && op.t && op.obj
          ? upsertRecord(op.t, op.obj)
          : op.id != null
            ? deleteRecord(
                op.t as 'products' | 'items' | 'modifiers' | 'addons' | 'customers' | 'sales' | 'rewards',
                op.id
              )
            : Promise.reject(new Error('invalid op'))
      )
    )
    const failed = batch.filter((_, i) => results[i].status === 'rejected')
    if (failed.length > 0) {
      console.warn('sync: requeued', failed.length, 'ops')
      queue.unshift(...failed)
      save()
    }
    setPending(queue.length)
  } finally {
    flushing = false
  }
}

/** Trigger a flush immediately (used on reconnect / manual "sync now"). */
export async function flushNow() {
  await flush()
}

/** Register sync hooks — call once at app startup. */
export function wireSyncHooks() {
  load()
  const tables = ['products', 'items', 'modifiers', 'addons', 'customers', 'sales', 'rewards', 'settings'] as const
  for (const t of tables) {
    const table = (db as any)[t]
    table.hook('creating', (_pk: number, obj: unknown) => enqueue({ mode: 'put', t, obj: obj as Record<string, unknown> }))
    table.hook('updating', (mods: Record<string, unknown>, pk: number, obj: Record<string, unknown>) =>
      enqueue({ mode: 'put', t, id: pk, obj: { ...obj, ...stripMods(mods) } })
    )
    table.hook('deleting', (pk: number) => enqueue({ mode: 'del', t, id: pk }))
  }
}

/** Dexie 'updating' mods can contain dotted keys — flatten for Neon. */
function stripMods(mods: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(mods)) {
    if (!k.includes('.')) out[k] = mods[k]
  }
  return out
}

export function pendingCount() {
  return queue.length
}

/** Background loop: retry queue while connected + online, and react to the 'online' event. */
export function startSyncLoop() {
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      if (isConnected()) flushNow()
    })
    window.addEventListener('offline', () => setPending(queue.length))
  }
  setInterval(() => {
    if (isConnected() && isOnline() && queue.length > 0) flush()
    setPending(queue.length)
  }, 10000)
}

/** Hook for UI: [{connected, pending, online}] re-renders on changes. */
export function useSyncStatus() {
  const [state, setState] = useState({ online: isOnline(), connected: isConnected(), pending: pendingCount() })
  useEffect(() => {
    const refresh = () =>
      setState({ online: isOnline(), connected: isConnected(), pending: pendingCount() })
    const conn = setInterval(refresh, 2000)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', refresh)
    return () => {
      clearInterval(conn)
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', refresh)
    }
  }, [])
  return state
}