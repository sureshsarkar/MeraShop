import { createSlice } from '@reduxjs/toolkit';

const slice = createSlice({
  name: 'ui',
  initialState: { sidebarOpen: false, unread: 0, printJob: null },
  reducers: {
    setSidebar: (s, a) => { s.sidebarOpen = a.payload; },
    setUnread: (s, a) => { s.unread = a.payload; },
    startPrint: (s, a) => { s.printJob = a.payload; },
    endPrint: (s) => { s.printJob = null; },
  },
});

export const { setSidebar, setUnread, startPrint, endPrint } = slice.actions;
export default slice.reducer;
