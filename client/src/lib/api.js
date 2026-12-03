import axios from 'axios';

export const TOKEN_KEY = 'merashop.token';

const client = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', timeout: 30000 });

client.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  // The API always answers { success, data, meta? }; callers receive that envelope.
  (response) => (response.config.responseType === 'blob' ? response : response.data),
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    if (status === 401 && !url.startsWith('/auth/login') && !url.startsWith('/auth/register')) {
      window.dispatchEvent(new CustomEvent('merashop:unauthorized'));
    }
    return Promise.reject(error);
  },
);

export const api = client;

/** Human-readable message for any error thrown by an API call. */
export function errorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (error?.response?.data?.message) return error.response.data.message;
  if (error?.code === 'ECONNABORTED') return 'The server took too long to answer. Please try again.';
  if (error?.message === 'Network Error') return 'Cannot reach the server. Check your internet connection.';
  return error?.message || fallback;
}

/** Download a file the API generates (Excel, CSV, backup) and hand it to the browser's save dialog. */
export async function downloadFile(url, params, fallbackName = 'download') {
  const response = await client.get(url, { params, responseType: 'blob' });
  const disposition = response.headers['content-disposition'] || '';
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] || fallbackName;
  const href = URL.createObjectURL(response.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

/** Absolute URL for an uploaded file such as a logo or product image. */
export const fileUrl = (path) => (!path ? '' : /^https?:/.test(path) ? path : path);
