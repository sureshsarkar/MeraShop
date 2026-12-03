import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import { Download, Printer, Share2 } from 'lucide-react';
import toast from 'react-hot-toast';
import Modal from '../ui/Modal.jsx';
import Button from '../ui/Button.jsx';
import { Tabs } from '../ui/Display.jsx';
import Invoice from './Invoice.jsx';
import { invoiceFileName, invoicePdf, printInvoice, shareInvoice } from '../../lib/invoice.js';

/** Preview a bill and print / save as PDF / share it. `footer` adds extra actions (e.g. "New order"). */
export default function InvoiceModal({ order, open, onClose, title, footer }) {
  const settings = useSelector((s) => s.auth.settings);
  const [layout, setLayout] = useState(settings?.invoice?.layout || 'thermal');
  const [busy, setBusy] = useState('');
  const node = useRef(null);
  const width = settings?.invoice?.thermalWidth || 80;
  if (!order) return null;

  const withPdf = async (action) => {
    setBusy(action);
    try { await action(await invoicePdf(node.current, { layout, width })); } catch (error) {
      if (error?.name !== 'AbortError') toast.error('Could not create the PDF. Try printing instead.');
    } finally { setBusy(''); }
  };

  return (
    <>
      <Modal
        open={open} onClose={onClose} size="lg" title={title || `Bill ${order.invoiceNumber || order.orderNumber}`}
        footer={(
          <>
            {footer}
            <Button variant="outline" icon={Share2} loading={busy === 'share'} onClick={() => withPdf(async (pdf) => { await shareInvoice(order, pdf); })}>Share</Button>
            <Button variant="outline" icon={Download} loading={busy === 'pdf'} onClick={() => withPdf(async (pdf) => pdf.save(invoiceFileName(order)))}>PDF</Button>
            <Button icon={Printer} onClick={() => printInvoice(layout, width)}>Print</Button>
          </>
        )}
      >
        <div className="mb-4 flex justify-center">
          <Tabs value={layout} onChange={setLayout} tabs={[{ value: 'thermal', label: `Thermal ${width}mm` }, { value: 'a4', label: 'A4 invoice' }]} />
        </div>
        <div className="overflow-x-auto rounded-xl bg-slate-100 p-3">
          <div ref={node} className="mx-auto w-fit shadow-card"><Invoice order={order} settings={settings} layout={layout} width={width} /></div>
        </div>
      </Modal>
      {/* The browser prints only #print-root (see index.css), so the same bill is mirrored there. */}
      {open && document.getElementById('print-root') && createPortal(<Invoice order={order} settings={settings} layout={layout} width={width} />, document.getElementById('print-root'))}
    </>
  );
}
