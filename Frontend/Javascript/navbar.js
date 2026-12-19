/* Shared navbar and footer, plus the page starter. Loaded LAST on every page. */
(function (SR) {
  const { $, $$, html, mount, icon, initials, navigate, alertBox, toast } = SR.utils;

  const LINKS = [
    ['home', '/index.html', 'Home'], ['flights', '/index.html#search', 'Flights'], ['bookings', '/my-bookings.html', 'My bookings'],
    ['offers', '/offers.html', 'Offers'], ['assistant', '/assistant.html', 'AI assistant'],
  ];

  function renderNav() {
    const user = SR.auth.user(); const active = document.body.dataset.nav;
    const menu = user ? html`<div class="user-menu">
        <button class="user-btn" id="user-btn" aria-haspopup="true" aria-expanded="false"><span class="avatar">${initials(user.full_name)}</span><span class="btn-label">${user.full_name.split(' ')[0]}</span>${icon('chevron-down')}</button>
        <div class="menu hide" id="user-menu" role="menu">
          <div class="who"><b>${user.full_name}</b><div class="muted small">${user.email}</div></div>
          <a href="/profile.html">${icon('user')} My profile</a><a href="/my-bookings.html">${icon('ticket')} My bookings</a>
          ${user.role === 'admin' ? html`<a href="/admin/dashboard.html">${icon('dashboard')} Admin dashboard</a>` : ''}
          ${user.role === 'admin' || user.role === 'gate_staff' ? html`<a href="/staff/scan-ticket.html">${icon('scan')} Scan tickets</a>` : ''}
          <button id="logout-btn">${icon('logout')} Log out</button></div></div>`
      : html`<a class="btn btn-ghost" href="${SR.auth.loginUrl()}">Log in</a><a class="btn btn-primary" href="/register.html">Sign up</a>`;
    mount($('#nav'), html`<header class="nav"><div class="container nav-in">
      <a class="brand" href="/index.html"><img src="/assets/images/logo.svg" alt="" width="36" height="36">SkyRoute</a>
      <nav class="nav-links" id="nav-links" aria-label="Main">${LINKS.map(([k, href, label]) => html`<a href="${href}" class="${k === active ? 'active' : ''}">${label}</a>`)}</nav>
      <div class="nav-right">${menu}</div>
      <button class="nav-toggle" id="nav-toggle" aria-label="Open menu" aria-expanded="false">${icon('menu')}</button></div></header>`);

    $('#nav-toggle').addEventListener('click', (e) => { const open = $('#nav-links').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', open); });
    const btn = $('#user-btn');
    if (btn) {
      const m = $('#user-menu');
      btn.addEventListener('click', (e) => { e.stopPropagation(); const show = m.classList.toggle('hide') === false; btn.setAttribute('aria-expanded', show); });
      document.addEventListener('click', (e) => { if (!m.contains(e.target)) { m.classList.add('hide'); btn.setAttribute('aria-expanded', 'false'); } });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') m.classList.add('hide'); });
      $('#logout-btn').addEventListener('click', async () => { await SR.auth.logout(); toast('You have been logged out', 'ok'); navigate('/index.html'); });
    }
  }

  function renderFooter() {
    mount($('#footer'), html`<footer class="footer"><div class="container">
      <div class="cols"><div><div class="brand" style="color:#fff"><img src="/assets/images/logo.svg" alt="" width="34" height="34">SkyRoute</div>
        <p class="mt-1">Find the cheapest, fastest or best flight, check price trends and delay risk, and book in minutes.</p></div>
        <div><h4>Travel</h4><ul><li><a href="/index.html">Search flights</a></li><li><a href="/offers.html">Offers</a></li><li><a href="/assistant.html">AI assistant</a></li></ul></div>
        <div><h4>Account</h4><ul><li><a href="/my-bookings.html">My bookings</a></li><li><a href="/profile.html">Profile</a></li><li><a href="/forgot-password.html">Reset password</a></li></ul></div>
        <div><h4>Payments</h4><ul><li>UPI</li><li>Credit / debit cards</li><li>Net banking and wallets</li></ul></div></div>
      <div class="legal">Demo project. Flight schedules and prices are generated data, and payments are simulated: no real tickets are issued and no money is charged.</div></div></footer>`);
  }

  async function boot() {
    const page = document.body.dataset.page;
    renderNav(); renderFooter();
    if (SR.chat && page !== 'assistant') SR.chat.mount();
    if (!SR.guard.apply(document.body.dataset.require)) return;
    const run = SR.pages[page];
    if (!run) return;
    try { await run(); } catch (err) {
      console.error(err);
      const main = $('#main');
      if (main) mount(main, html`<div class="container page">${alertBox('bad', html`Something went wrong: ${err.message || 'unexpected error'}. <a href="">Reload the page</a>.`)}</div>`);
    }
  }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-back]')) { e.preventDefault(); if (window.history.length > 1) window.history.back(); else navigate('/index.html'); } });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.SR);