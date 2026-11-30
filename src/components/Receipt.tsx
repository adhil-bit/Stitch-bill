import { memo } from 'react'
import type { Sale, AppSettings } from '../db/db'

/**
 * Printable bill receipt. Rendered both inside the "Bill saved" dialog
 * (live preview) and in a portal on <body> (#print-root) that is only
 * shown during printing — see the @media print rules in index.css.
 */
export const Receipt = memo(function Receipt({ sale, settings }: { sale: Sale; settings: AppSettings }) {
  return (
    <div className="receipt">
      <div className="r-head">
        <h2>{settings.storeName}</h2>
        <div>{settings.tagline}</div>
        <div>{settings.address}</div>
        <div>Ph: {settings.phone}</div>
        <div>GSTIN: {settings.gstin}</div>
        <div className="r-line" />
        <div className="r-row"><span>Invoice</span><b>{sale.invoiceNo}</b></div>
        <div className="r-row"><span>Date</span><span>{new Date(sale.date).toLocaleString()}</span></div>
        <div className="r-row"><span>Customer</span><span>{sale.customerName || 'Walk-in'}</span></div>
        <div className="r-line" />
      </div>
      <table>
        <thead>
          <tr>
            <th style={{ textAlign: 'left' }}>Item</th>
            <th style={{ textAlign: 'right' }}>Qty</th>
            <th style={{ textAlign: 'right' }}>₹</th>
          </tr>
        </thead>
        <tbody>
          {sale.items.map((si, i) => (
            <tr key={i}>
              <td>
                {si.name}
                {(si.size || si.color || si.material || si.sku) && (
                  <div className="r-sub">
                    {[si.size, si.color, si.material].filter(Boolean).join(' · ')}
                    {si.sku ? ` · ${si.sku}` : ''}
                  </div>
                )}
                {si.modifiers && si.modifiers.length > 0 && (
                  <div className="r-sub">✂️ {si.modifiers.map((m) => `${m.name} +${m.price.toFixed(2)}`).join(', ')}</div>
                )}
                {si.addons && si.addons.length > 0 && (
                  <div className="r-sub">➕ {si.addons.map((a) => `${a.name} +${a.price.toFixed(2)}`).join(', ')}</div>
                )}
                {si.comboItems && si.comboItems.length > 0 && (
                  <div className="r-sub">🎁 {si.comboItems.map((c) => `${c.name} ×${c.qty}`).join(', ')}</div>
                )}
              </td>
              <td style={{ textAlign: 'right' }}>{si.qty}</td>
              <td style={{ textAlign: 'right' }}>{(si.price * si.qty).toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="r-line" />
      <div className="r-row"><span>Subtotal</span><span>{sale.subtotal.toFixed(2)}</span></div>
      {sale.discount > 0 && <div className="r-row"><span>Discount</span><span>−{sale.discount.toFixed(2)}</span></div>}
      <div className="r-row"><span>GST ({settings.taxRate}%)</span><span>{sale.tax.toFixed(2)}</span></div>
      {sale.pointsRedeemed > 0 && (
        <div className="r-row"><span>Points redeem</span><span>−{(sale.pointsRedeemed / 100) * settings.redeemValue}</span></div>
      )}
      <div className="r-line" />
      <div className="r-row r-total"><span>TOTAL</span><span>{sale.total.toFixed(2)}</span></div>
      <div className="r-row"><span>Paid via</span><span style={{ textTransform: 'uppercase' }}>{sale.paymentMode}</span></div>
      <div className="r-row"><span>Paid</span><span>{sale.amountPaid.toFixed(2)}</span></div>
      {sale.changeDue > 0 && <div className="r-row"><span>Change</span><span>{sale.changeDue.toFixed(2)}</span></div>}
      <div className="r-line" />
      <div className="center" style={{ marginTop: 8 }}>
        {sale.pointsEarned > 0 ? `+${sale.pointsEarned} loyalty points earned ⭐` : 'Thank you for shopping!'}
        <br />
        <b>No returns after 7 days. Keep this bill.</b>
      </div>
    </div>
  )
})