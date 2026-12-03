import { configureStore } from '@reduxjs/toolkit';
import auth from './authSlice.js';
import cart, { persistCart } from './cartSlice.js';
import ui from './uiSlice.js';

export const store = configureStore({
  reducer: { auth, cart, ui },
  middleware: (getDefault) => getDefault({ serializableCheck: false, immutableCheck: false }),
});

let last = store.getState().cart;
store.subscribe(() => {
  const current = store.getState();
  if (current.cart !== last) { last = current.cart; persistCart(current); }
});
