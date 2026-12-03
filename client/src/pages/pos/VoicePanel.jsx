import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Keyboard, ListPlus, Mic, Square, Volume2 } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import { listenInBrowser, listenWithServer, speechErrorMessage, speechSupport } from '../../lib/speech.js';
import { errorMessage } from '../../lib/api.js';
import { describeOrderLine } from '../../lib/voice/index.js';

const LANGS = [
  { value: 'hi-IN', label: 'हिन्दी / Hinglish' },
  { value: 'en-IN', label: 'English' },
];

const EXAMPLES = ['आटा 5 किलो 445 रुपये, आलू 3 किलो 40 रुपये', 'aata 5 kilo, chini 2 kilo, ek packet namak', '2 kg rice, 1 litre oil 180 rupees'];

/**
 * Speak (or type) an order. The recognised text is ALWAYS shown and editable, and nothing reaches the bill until
 * the shopkeeper presses "Add to bill". The bill itself is then reviewed before it can be saved.
 */
export default function VoicePanel({ lang, onLang, serverSpeech, onSubmit, messages, onDismissMessages, busy }) {
  const [text, setText] = useState('');
  const [interim, setInterim] = useState('');
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState('');
  const session = useRef(null);
  const wanted = useRef(false);

  useEffect(() => () => session.current?.abort?.(), []);

  const useBrowser = speechSupport.browser;
  const useServer = !useBrowser && serverSpeech && speechSupport.recorder;
  const canListen = useBrowser || useServer;

  const finish = (spoken) => {
    setListening(false);
    setInterim('');
    if (spoken) setText((current) => `${current ? `${current.trim()} ` : ''}${spoken}`.trim());
  };

  const start = async () => {
    setProblem('');
    wanted.current = true;
    try {
      if (useBrowser) {
        session.current = listenInBrowser({
          lang,
          onInterim: setInterim,
          onFinal: finish,
          onError: (code) => { setProblem(speechErrorMessage(code)); },
          onEnd: () => setListening(false),
        });
        setListening(true);
      } else if (useServer) {
        setListening(true);
        session.current = await listenWithServer({
          lang,
          onFinal: finish,
          onError: (error) => setProblem(errorMessage(error)),
          onEnd: () => setListening(false),
        });
      }
    } catch (error) {
      setListening(false);
      setProblem(error?.name === 'NotAllowedError' ? speechErrorMessage('not-allowed') : errorMessage(error));
    }
  };

  const stop = () => { wanted.current = false; session.current?.stop?.(); };

  const submit = () => {
    const value = `${text} ${interim}`.trim();
    if (!value) return;
    if (listening) stop();
    onSubmit(value);
    setText('');
    setInterim('');
  };

  const shown = `${text}${interim ? `${text ? ' ' : ''}${interim}` : ''}`;
  const preview = useMemo(() => describeOrderLine(shown), [shown]);

  return (
    <section className="card overflow-hidden" aria-label="Voice order">
      <div className="bg-gradient-to-br from-brand-600 to-brand-500 px-4 py-4 text-white sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold"><Volume2 className="h-5 w-5" /> Speak your order</h2>
            <p className="mt-0.5 text-xs text-brand-100">Say items, quantity and price. Hindi, English or Hinglish.</p>
          </div>
          <select
            value={lang} onChange={(e) => onLang(e.target.value)} disabled={listening} aria-label="Speaking language"
            className="min-h-[38px] rounded-lg border-0 bg-white/15 px-2 text-xs font-semibold text-white focus:ring-2 focus:ring-white/60 [&>option]:text-ink"
          >
            {LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
          </select>
        </div>

        <div className="mt-4 flex items-center gap-4">
          <button
            type="button" onClick={listening ? stop : start} disabled={!canListen || busy}
            className={`relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full shadow-pop transition active:scale-95 disabled:opacity-50 ${listening ? 'animate-pulse-ring bg-danger text-white' : 'bg-white text-brand-600'}`}
            aria-label={listening ? 'Stop listening' : 'Start speaking'} aria-pressed={listening}
          >
            {listening ? <Square className="h-6 w-6 fill-current" /> : <Mic className="h-7 w-7" />}
          </button>
          <p className="text-sm text-brand-50" aria-live="polite">
            {listening ? 'Listening… speak now, then tap the red button.' : canListen ? 'Tap the microphone and speak.' : 'Voice is not available in this browser. Type the order below.'}
          </p>
        </div>
      </div>

      <div className="space-y-3 p-4 sm:p-5">
        {problem && (
          <p className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-amber-900" role="alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{problem}
          </p>
        )}

        <div>
          <label htmlFor="voice-text" className="label flex items-center gap-1.5"><Keyboard className="h-3.5 w-3.5" /> What I heard (you can fix it)</label>
          <textarea
            id="voice-text" rows={3} className="input" value={shown} readOnly={listening}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }}
            placeholder={EXAMPLES[0]}
          />
          {!shown && (
            <p className="mt-1.5 text-xs text-muted">Example: <button type="button" className="font-medium text-brand-600 underline-offset-2 hover:underline" onClick={() => setText(EXAMPLES[0])}>{EXAMPLES[0]}</button></p>
          )}
          {preview?.length > 0 && (
            <ul className="mt-2 space-y-1 rounded-xl bg-brand-50 px-3 py-2 text-xs" aria-label="Preview of what will be added" aria-live="polite">
              {preview.map((row, i) => (
                <li key={i} className={row.error ? 'text-danger' : 'font-medium text-brand-700'}>
                  {row.text}{row.error ? ` — ${row.error}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>

        <Button icon={ListPlus} onClick={submit} disabled={!shown.trim()} loading={busy} className="w-full">Add to bill</Button>

        {messages.length > 0 && (
          <ul className="space-y-1.5" aria-live="polite">
            {messages.map((m, i) => (
              <li key={i} className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${m.type === 'warning' ? 'bg-warning-soft text-amber-900' : m.type === 'success' ? 'bg-success-soft text-emerald-900' : 'bg-slate-50 text-slate-700'}`}>
                {m.type === 'warning' ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : m.type === 'success' ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                <span>{m.text}</span>
              </li>
            ))}
            <li><button type="button" onClick={onDismissMessages} className="text-xs font-medium text-muted hover:text-ink">Dismiss</button></li>
          </ul>
        )}

        <details className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <summary className="cursor-pointer font-semibold">Voice tips</summary>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            <li>Say the price after the item: “आटा 5 किलो 445 रुपये”. A price alone is the line total; say or type “89 रुपये किलो”, “rate 89”, “Atta 4 kg 38 ₹ per kg” or “35 ₹ each” for a per-unit rate and the total is worked out for you.</li>
            <li>Change the bill by voice: “आलू हटाओ”, “remove sugar”, “आटा 3 किलो करो”.</li>
            <li>If an item is not found or matches two products, pick the right one on the bill.</li>
          </ul>
        </details>
      </div>
    </section>
  );
}
