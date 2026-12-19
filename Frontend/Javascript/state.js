/* Booking progress and the last search are kept in sessionStorage (cleared when the tab closes) */
(function (SR) {
  const store = (key) => ({
    get() { try { return JSON.parse(sessionStorage.getItem(key)) || {}; } catch { return {}; } },
    set(v) { sessionStorage.setItem(key, JSON.stringify(v)); return v; },
    patch(p) { return this.set({ ...this.get(), ...p }); },
    clear() { sessionStorage.removeItem(key); },
  });
  SR.state = { booking: store(SR.config.storage.booking), search: store(SR.config.storage.search) };
})(window.SR);