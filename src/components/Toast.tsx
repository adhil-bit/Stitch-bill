import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { Checkmark24Regular } from './icons'

export interface Toast {
  id: number
  message: string
  icon?: ReactNode
}

const ToastCtx = createContext<(message: string, icon?: ReactNode) => void>(() => {})

export function useToast() {
  return useContext(ToastCtx)
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const idRef = useRef(1)

  const push = useCallback((message: string, icon?: ReactNode) => {
    const id = idRef.current++
    setToasts((t) => [...t, { id, message, icon }])
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id))
    }, 2600)
  }, [])

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className="ftoast" role="status">
            <span className="ftoast-ico">{t.icon ?? <Checkmark24Regular />}</span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}