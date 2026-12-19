/* Global namespace and constants. Every page loads this file first. */
window.SR = window.SR || {};
SR.pages = {};      // page name -> function that runs when that page opens
SR.payForms = {};   // payment method -> { render, collect }
SR.config = {
  API: '/api',
  tz: 'Asia/Kolkata',
  storage: { auth: 'skyroute.auth', booking: 'skyroute.booking', search: 'skyroute.search', airports: 'skyroute.airports', chat: 'skyroute.chat' },
};