import { inr, num, dateTimeText } from '../../lib/format.js';
import { UNIT_LABELS, paymentLabel } from '../../lib/constants.js';

const unitText = (u) => UNIT_LABELS[u] || u || '';

/**
 * Printable invoice. `layout`: 'a4' | 'thermal' (58 or 80 mm). Everything shown comes from the saved order
 * (shop details and prices are snapshots), so reprinting an old bill never changes it.
 */
export default function Invoice({ order, settings, layout = 'thermal', width = 80 }) {
  if (!order) return null;
  const shop = order.shopSnapshot || {};
  const thermal = layout === 'thermal';
  const taxLabel = settings?.tax?.label || 'GST';
  const showTax = order.taxPaise > 0;
  const items = order.items || [];
  const title = order.status === 'pending' ? 'Order Slip' : order.status === 'cancelled' ? 'Cancelled Bill' : showTax ? 'Tax Invoice' : 'Invoice';

  const root = thermal
    ? { width: `${width === 58 ? 54 : 76}mm`, fontSize: width === 58 ? '10px' : '11.5px', padding: '2mm' }
    : { width: '190mm', fontSize: '13px', padding: '6mm' };

  const row = 'flex justify-between gap-3';

  return (
    <div className="invoice bg-white text-black" style={{ ...root, fontFamily: '"Inter","Noto Sans Devanagari","Nirmala UI",system-ui,sans-serif', margin: '0 auto', lineHeight: 1.35 }}>
      <header className={thermal ? 'text-center' : 'flex items-start justify-between gap-6 border-b-2 border-brand-600 pb-4'}>
        <div className={thermal ? '' : 'flex items-center gap-4'}>
          {settings?.invoice?.showLogo !== false && shop.logoUrl && <img src={shop.logoUrl} alt="" crossOrigin="anonymous" className={thermal ? 'mx-auto mb-1 h-10 object-contain' : 'h-16 object-contain'} />}
          <div>
            <h1 style={{ fontSize: thermal ? '1.35em' : '1.7em', fontWeight: 800, color: thermal ? '#000' : '#6F1E51' }}>{shop.name}</h1>
            {shop.address && <p style={{ whiteSpace: 'pre-line' }}>{shop.address}</p>}
            {shop.phone && <p>Phone: {shop.phone}</p>}
            {shop.gstin && <p>GSTIN: {shop.gstin}</p>}
          </div>
        </div>
        {!thermal && (
          <div className="text-right">
            <p style={{ fontSize: '1.4em', fontWeight: 800 }}>{title.toUpperCase()}</p>
            <p>No: <b>{order.invoiceNumber || order.orderNumber}</b></p>
            <p>{dateTimeText(order.orderedAt)}</p>
          </div>
        )}
      </header>

      {thermal && (
        <div className="my-1.5 border-y border-dashed border-black py-1">
          <p className="text-center font-bold uppercase">{title}</p>
          <div className={row}><span>No: {order.invoiceNumber || order.orderNumber}</span><span>{dateTimeText(order.orderedAt)}</span></div>
        </div>
      )}

      {(order.customerName || order.customerPhone) && (
        <p className={thermal ? 'mb-1' : 'my-3'}>
          <b>Customer:</b> {order.customerName || 'Walk-in'}{order.customerPhone ? ` · ${order.customerPhone}` : ''}
        </p>
      )}

      <table className="w-full" style={{ borderCollapse: 'collapse', marginTop: thermal ? 2 : 8 }}>
        <thead>
          <tr style={{ borderTop: '1px solid #000', borderBottom: '1px solid #000', textAlign: 'left' }}>
            <th style={{ padding: '3px 2px' }}>{thermal ? 'Item' : '#   Item'}</th>
            <th style={{ padding: '3px 2px', textAlign: 'right' }}>Qty</th>
            {!thermal && <th style={{ padding: '3px 2px', textAlign: 'right' }}>Rate</th>}
            <th style={{ padding: '3px 2px', textAlign: 'right' }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <tr key={item._id || i} style={{ borderBottom: thermal ? '1px dotted #999' : '1px solid #e5e5e5', verticalAlign: 'top' }}>
              <td style={{ padding: '3px 2px' }}>
                {!thermal && <span style={{ color: '#777' }}>{i + 1}.&nbsp;&nbsp;</span>}{item.name}
                {thermal && <span style={{ display: 'block', color: '#444' }}>@ {inr(item.unitPricePaise)}</span>}
                {item.taxRate > 0 && <span style={{ display: 'block', color: '#666', fontSize: '0.85em' }}>{taxLabel} {item.taxRate}%</span>}
              </td>
              <td style={{ padding: '3px 2px', textAlign: 'right', whiteSpace: 'nowrap' }}>{num(item.quantity)} {unitText(item.unit)}</td>
              {!thermal && <td style={{ padding: '3px 2px', textAlign: 'right' }}>{inr(item.unitPricePaise)}</td>}
              <td style={{ padding: '3px 2px', textAlign: 'right', whiteSpace: 'nowrap' }}>{inr(item.amountPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ marginLeft: thermal ? 0 : 'auto', width: thermal ? '100%' : '75mm', marginTop: 6 }}>
        <div className={row}><span>Subtotal ({order.itemCount || items.length} items)</span><span>{inr(order.subtotalPaise)}</span></div>
        {order.discountPaise > 0 && <div className={row}><span>Discount</span><span>- {inr(order.discountPaise)}</span></div>}
        {showTax && <div className={row}><span>{taxLabel} {order.taxMode === 'inclusive' ? '(included)' : ''}</span><span>{inr(order.taxPaise)}</span></div>}
        {order.roundOffPaise !== 0 && <div className={row}><span>Round off</span><span>{inr(order.roundOffPaise, { sign: true })}</span></div>}
        <div className={`${row} mt-1 border-y-2 border-black py-1`} style={{ fontSize: '1.2em', fontWeight: 800 }}><span>TOTAL</span><span>{inr(order.totalPaise)}</span></div>
        {order.status !== 'pending' && (
          <>
            <div className={`${row} mt-1`}><span>Paid ({paymentLabel(order.paymentMethod)})</span><span>{inr(order.paidPaise)}</span></div>
            {order.balanceDuePaise > 0 && <div className={row} style={{ fontWeight: 700 }}><span>Balance due</span><span>{inr(order.balanceDuePaise)}</span></div>}
            {order.refundedPaise > 0 && <div className={row}><span>Refunded</span><span>{inr(order.refundedPaise)}</span></div>}
          </>
        )}
      </div>

      {order.status === 'cancelled' && <p className="mt-2 text-center font-bold uppercase">*** Cancelled ***</p>}
      {order.status === 'pending' && <p className="mt-2 text-center font-bold uppercase">*** Not paid · Order on hold ***</p>}
      {order.notes && <p className="mt-2"><b>Note:</b> {order.notes}</p>}
      {settings?.invoice?.terms && <p className="mt-2" style={{ fontSize: '0.85em', color: '#444', whiteSpace: 'pre-line' }}>{settings.invoice.terms}</p>}
      <footer className="mt-3 border-t border-dashed border-black pt-2 text-center">
        <p>{settings?.invoice?.footerNote || 'Thank you for shopping with us!'}</p>
        <p style={{ fontSize: '0.8em', color: '#777', marginTop: 2 }}>Powered by MeraShop</p>
      </footer>
    </div>
  );
}
