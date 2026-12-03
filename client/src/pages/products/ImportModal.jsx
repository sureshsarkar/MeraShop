import { useRef, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import Modal from '../../components/ui/Modal.jsx';
import Button from '../../components/ui/Button.jsx';
import { api, downloadFile, errorMessage } from '../../lib/api.js';

/** Two-step import: check the file first (nothing is saved), then import. */
export default function ImportModal({ onClose, onDone }) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const send = async (dryRun) => {
    setBusy(dryRun ? 'check' : 'import');
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await api.post('/products/import', form, { params: { dryRun }, timeout: 120000 });
      if (dryRun) setReport(res.data);
      else { toast.success(`${res.data.created} added, ${res.data.updated} updated${res.data.failed ? `, ${res.data.failed} skipped` : ''}.`); onDone(); }
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(''); }
  };

  return (
    <Modal
      open onClose={onClose} size="md" title="Import products" subtitle="Excel (.xlsx) or CSV. Rows with a matching SKU or barcode update the existing product."
      footer={(
        <>
          <Button variant="outline" onClick={onClose} disabled={!!busy}>Cancel</Button>
          {!report ? <Button loading={busy === 'check'} disabled={!file} onClick={() => send(true)}>Check file</Button>
            : <Button loading={busy === 'import'} disabled={report.created + report.updated === 0} onClick={() => send(false)}>Import {report.created + report.updated} rows</Button>}
        </>
      )}
    >
      <div className="space-y-4">
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{error}</p>}
        <button type="button" className="text-sm font-semibold text-brand-600 hover:underline" onClick={() => downloadFile('/products/import-template', undefined, 'product-import-template.xlsx').catch((e) => setError(errorMessage(e)))}>
          <Download className="mr-1 inline h-4 w-4" />Download the template
        </button>
        <button type="button" onClick={() => input.current?.click()} className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 px-4 py-8 text-center hover:border-brand-300">
          <FileSpreadsheet className="h-8 w-8 text-brand-500" />
          <span className="text-sm font-medium">{file ? file.name : 'Choose a file'}</span>
        </button>
        <input ref={input} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] || null); setReport(null); }} />

        {report && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-success-soft p-3"><b className="block text-lg">{report.created + report.updated}</b>ready to import</div>
              <div className={`rounded-xl p-3 ${report.failed ? 'bg-danger-soft' : 'bg-slate-50'}`}><b className="block text-lg">{report.failed}</b>with problems</div>
            </div>
            {report.errors?.length > 0 && (
              <ul className="max-h-40 space-y-1 overflow-y-auto rounded-xl bg-slate-50 p-3 text-xs">
                {report.errors.map((e, i) => <li key={i} className="flex gap-1.5"><XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />Line {e.line}{e.name ? ` (${e.name})` : ""}: {(e.messages || []).join(", ")}</li>)}
              </ul>
            )}
            {report.failed === 0 && <p className="flex items-center gap-1.5 font-medium text-success"><CheckCircle2 className="h-4 w-4" /> File looks good.</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}
