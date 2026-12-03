import { api } from './api.js';

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
const canRecord = typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

export const speechSupport = { browser: !!Recognition, recorder: canRecord };

const friendly = {
  'not-allowed': 'Microphone access is blocked. Allow the microphone in your browser, or type the order instead.',
  'service-not-allowed': 'Speech recognition is not allowed in this browser. Type the order instead.',
  'no-speech': 'I did not hear anything. Tap the microphone and try again.',
  'audio-capture': 'No microphone was found on this device.',
  network: 'Speech recognition needs an internet connection. Type the order instead.',
  aborted: '',
};
export const speechErrorMessage = (code) => friendly[code] ?? 'Speech recognition stopped unexpectedly. Please try again or type the order.';

/**
 * Listen with the browser's Web Speech API. Calls onInterim(text) while the shopkeeper is talking and onFinal(text)
 * when the sentence ends. Returns { stop, abort }. The text is never trusted: the caller always shows it for review.
 */
export function listenInBrowser({ lang = 'hi-IN', onInterim, onFinal, onError, onEnd }) {
  if (!Recognition) throw new Error('This browser has no built-in speech recognition. Use Chrome or Edge, or type the order.');
  const recognition = new Recognition();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  let finalText = '';

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const piece = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalText += `${piece} `;
      else interim += piece;
    }
    onInterim?.(`${finalText}${interim}`.trim());
  };
  recognition.onerror = (event) => onError?.(event.error);
  recognition.onend = () => { onFinal?.(finalText.trim()); onEnd?.(); };
  recognition.start();
  return { stop: () => recognition.stop(), abort: () => recognition.abort() };
}

/**
 * Fallback for browsers without Web Speech: record audio and send it to the server's configurable
 * speech-to-text provider (POST /voice/transcribe). Resolves { stop } and calls onFinal with the text.
 */
export async function listenWithServer({ lang = 'hi-IN', onFinal, onError, onEnd }) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    try {
      const form = new FormData();
      form.append('audio', new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }), 'order.webm');
      form.append('language', lang);
      const res = await api.post('/voice/transcribe', form, { timeout: 60000 });
      onFinal?.(res.data.text || '');
    } catch (error) {
      onError?.(error);
    } finally {
      onEnd?.();
    }
  };
  recorder.start();
  return { stop: () => recorder.state !== 'inactive' && recorder.stop(), abort: () => { chunks.length = 0; if (recorder.state !== 'inactive') recorder.stop(); } };
}

/** Speak a short confirmation aloud (optional nicety; silently does nothing when unsupported). */
export function say(text, lang = 'hi-IN') {
  if (!('speechSynthesis' in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}
