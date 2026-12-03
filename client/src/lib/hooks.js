import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { errorMessage } from './api.js';

export function useDebounce(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/**
 * Load data when `deps` change. Stale responses (an older request finishing after a newer one) are ignored.
 * `loader` returns the API envelope `{ data, meta }`.
 */
export function useFetch(loader, deps = [], { enabled = true } = {}) {
  const [state, setState] = useState({ data: null, meta: null, loading: enabled, error: null });
  const ticket = useRef(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const run = useCallback(async () => {
    const mine = ++ticket.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const res = await loaderRef.current();
      if (mine === ticket.current) setState({ data: res.data, meta: res.meta || null, loading: false, error: null });
    } catch (error) {
      if (mine === ticket.current) setState((s) => ({ ...s, loading: false, error: errorMessage(error) }));
    }
  }, []);

  useEffect(() => {
    if (enabled) run();
    return () => { ticket.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);

  return { ...state, reload: run, setData: (data) => setState((s) => ({ ...s, data })) };
}

export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · MeraShop` : 'MeraShop';
  }, [title]);
}

/** True when the signed-in user holds at least one of the permissions. */
export function useCan(...needed) {
  const permissions = useSelector((s) => s.auth.user?.permissions);
  return needed.length === 0 || needed.some((p) => permissions?.includes(p));
}

export function useSettings() {
  return useSelector((s) => s.auth.settings);
}

export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return online;
}
