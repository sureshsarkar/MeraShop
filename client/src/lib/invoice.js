import { inr } from './format.js';

/**
 * Print: the invoice is rendered into #print-root by <InvoiceModal> and the print stylesheet hides the rest of the app.
 * `@page` size is set per layout so thermal receipts do not print on an A4 sheet.
 */
export function printInvoice(layout, width = 80) {
  const style = document.createElement('style');
  style.dataset.printPage = 'true';
  style.textContent = layout === 'thermal' ? `@page { size: ${width === 58 ? 58 : 80}mm auto; margin: 0; }` : '@page { size: A4; margin: 8mm; }';
  document.head.appendChild(style);
  const cleanup = () => { style.remove(); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  // Let React paint the invoice into #print-root before the browser's print dialog opens.
  setTimeout(() => window.print(), 80);
}

/** Render a DOM node to a PDF file (A4 for full invoices, receipt-sized for thermal). */
export async function invoicePdf(node, { layout = 'a4', width = 80 } = {}) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  const canvas = await html2canvas(node, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false });
  const image = canvas.toDataURL('image/png');
  if (layout === 'thermal') {
    const w = width === 58 ? 58 : 80;
    const h = (canvas.height * w) / canvas.width;
    const pdf = new jsPDF({ unit: 'mm', format: [w, Math.max(h, 40)] });
    pdf.addImage(image, 'PNG', 0, 0, w, h);
    return pdf;
  }
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const imgH = (canvas.height * pageW) / canvas.width;
  let left = imgH;
  let y = 0;
  pdf.addImage(image, 'PNG', 0, y, pageW, imgH);
  left -= pageH;
  while (left > 0) {
    y -= pageH;
    pdf.addPage();
    pdf.addImage(image, 'PNG', 0, y, pageW, imgH);
    left -= pageH;
  }
  return pdf;
}

export const invoiceFileName = (order) => `${order.invoiceNumber || order.orderNumber}.pdf`;

/** Plain-text bill for WhatsApp / SMS when file sharing is not available. */
export function invoiceText(order) {
  const shop = order.shopSnapshot?.name || 'MeraShop';
  const lines = (order.items || []).map((i) => `${i.name} ${i.quantity} ${i.unit || ''} — ${inr(i.amountPaise)}`);
  return [
    `*${shop}*`, `Bill ${order.invoiceNumber || order.orderNumber}`, '', ...lines, '',
    `Total: ${inr(order.totalPaise)}`, order.balanceDuePaise > 0 ? `Balance due: ${inr(order.balanceDuePaise)}` : 'Paid in full', '', 'Thank you! Visit again.',
  ].join('\n');
}

/** Share the PDF through the device share sheet when possible, otherwise open WhatsApp with the bill text. */
export async function shareInvoice(order, pdf) {
  const file = new File([pdf.output('blob')], invoiceFileName(order), { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: `Bill ${order.invoiceNumber || order.orderNumber}` });
    return 'shared';
  }
  const phone = (order.customerPhone || '').replace(/\D/g, '');
  const target = phone ? `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}` : 'https://wa.me/';
  window.open(`${target}?text=${encodeURIComponent(invoiceText(order))}`, '_blank', 'noopener');
  return 'whatsapp';
}
