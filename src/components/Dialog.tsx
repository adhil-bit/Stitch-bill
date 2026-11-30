import { useEffect, type ReactNode } from 'react'
import { Dismiss24Regular } from './icons'

export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  wide
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="foverlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`fdialog ${wide ? 'fdialog--wide' : ''}`} role="dialog" aria-modal="true">
        <div className="fdialog__head">
          <h3 style={{ fontSize: 16 }}>{title}</h3>
          <button className="fbtn fbtn--icon" onClick={onClose} aria-label="Close">
            <Dismiss24Regular />
          </button>
        </div>
        <div className="fdialog__body">{children}</div>
        {footer && <div className="fdialog__foot">{footer}</div>}
      </div>
    </div>
  )
}