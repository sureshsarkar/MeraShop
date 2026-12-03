import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { api, errorMessage, TOKEN_KEY } from '../lib/api.js';
import { setFormatTimeZone } from '../lib/format.js';

// status: 'loading' (checking a saved session) | 'ready' (signed in) | 'anonymous'
const initial = { status: localStorage.getItem(TOKEN_KEY) ? 'loading' : 'anonymous', user: null, shop: null, settings: null };

export const bootstrap = createAsyncThunk('auth/bootstrap', async () => (await api.get('/auth/me')).data);
// Rejections carry the server's own message so forms can show it.
const call = (method, url) => async (body, { rejectWithValue }) => {
  try { return (await api[method](url, body)).data; } catch (error) { return rejectWithValue(errorMessage(error)); }
};
export const login = createAsyncThunk('auth/login', call('post', '/auth/login'));
export const register = createAsyncThunk('auth/register', call('post', '/auth/register'));

const slice = createSlice({
  name: 'auth',
  initialState: initial,
  reducers: {
    signedOut: () => { localStorage.removeItem(TOKEN_KEY); return { status: 'anonymous', user: null, shop: null, settings: null }; },
    setShop: (s, a) => { s.shop = a.payload; },
    setSettings: (s, a) => { s.settings = a.payload; },
    setUser: (s, a) => { s.user = { ...s.user, ...a.payload }; },
  },
  extraReducers: (b) => {
    const accept = (s, { payload }) => {
      if (payload.token) localStorage.setItem(TOKEN_KEY, payload.token);
      s.status = 'ready'; s.user = payload.user; s.shop = payload.shop; s.settings = payload.settings;
      setFormatTimeZone(payload.shop?.timezone);
    };
    b.addCase(bootstrap.fulfilled, accept)
      .addCase(bootstrap.rejected, (s) => { localStorage.removeItem(TOKEN_KEY); s.status = 'anonymous'; })
      .addCase(login.fulfilled, accept)
      .addCase(register.fulfilled, accept);
  },
});

export const { signedOut, setShop, setSettings, setUser } = slice.actions;
export default slice.reducer;

export const selectCan = (state, ...needed) => needed.some((p) => state.auth.user?.permissions?.includes(p));
