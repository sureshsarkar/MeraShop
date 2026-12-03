import { createSlice } from '@reduxjs/toolkit';
import { makeLine, withQuantity } from '../lib/voice/index.js';

const newRequestId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

const fresh = () => ({
  lines: [], customer: null, customerName: '', customerPhone: '', discountPaise: 0, paidPaise: null, paymentMethod: 'cash', notes: '',
  source: 'manual', heldOrderId: null, clientRequestId: newRequestId(),
});

const KEY = 'merashop.bill';
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    return saved ? { ...fresh(), ...saved } : fresh();
  } catch {
    return fresh();
  }
}
export const persistCart = (state) => {
  try { localStorage.setItem(KEY, JSON.stringify(state.cart)); } catch { /* storage full or blocked: the bill just will not survive a reload */ }
};

const slice = createSlice({
  name: 'cart',
  initialState: load(),
  reducers: {
    addProduct(s, { payload: product }) {
      const existing = s.lines.find((l) => l.product?._id === product._id && l.priceSource === 'catalogue');
      if (existing) {
        Object.assign(existing, withQuantity(existing, Math.round((existing.quantity + 1) * 1000) / 1000));
        return;
      }
      s.lines.push(makeLine({ product, quantity: 1 }));
    },
    addLines(s, { payload }) { s.lines.push(...payload); if (payload.some((l) => l.voice)) s.source = 'voice'; },
    setLines(s, { payload }) { s.lines = payload; },
    updateLine(s, { payload: { key, patch } }) {
      const i = s.lines.findIndex((l) => l.key === key);
      if (i >= 0) s.lines[i] = { ...s.lines[i], ...patch };
    },
    replaceLine(s, { payload }) {
      const i = s.lines.findIndex((l) => l.key === payload.key);
      if (i >= 0) s.lines[i] = payload;
    },
    removeLine(s, { payload: key }) { s.lines = s.lines.filter((l) => l.key !== key); },
    setField(s, { payload: { field, value } }) { s[field] = value; },
    setCustomer(s, { payload }) {
      s.customer = payload;
      s.customerName = payload?.name || s.customerName;
      s.customerPhone = payload?.phone || s.customerPhone;
    },
    clearCart: () => fresh(),
    // Resume a held (pending) order. `lines` are built by the caller from the live catalogue so stock is current.
    loadOrder(s, { payload: { order, lines } }) {
      Object.assign(s, fresh(), {
        lines, customer: order.customer?._id ? { _id: order.customer._id, name: order.customer.name, phone: order.customer.phone, balancePaise: order.customer.balancePaise } : null,
        customerName: order.customerName || '', customerPhone: order.customerPhone || '', discountPaise: order.discountPaise, notes: order.notes || '', heldOrderId: order._id,
        source: order.source || 'manual',
      });
    },
  },
});

export const { addProduct, addLines, setLines, updateLine, replaceLine, removeLine, setField, setCustomer, clearCart, loadOrder } = slice.actions;
export default slice.reducer;
