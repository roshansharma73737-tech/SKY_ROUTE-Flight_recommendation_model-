/* Admin area: dashboard, users, flights, bookings, payments, audit log */
(function (SR) {
  const { $, html, mount, icon, money, money2, dateTime, alertBox, apiError, debounce, confirm, modal, toast, copy } = SR.utils;
  const NAV = [['dashboard', 'Dashboard', 'dashboard'], ['users', 'Users', 'users'], ['flights', 'Flights', 'plane'], ['bookings', 'Bookings', 'ticket'], ['payments', 'Payments', 'wallet'], ['audit-logs', 'Audit log', 'list']];
  const STATUS_CHIP = { CONFIRMED: 'chip-ok', PAID: 'chip-ok', PENDING: 'chip-warn', CREATED: 'chip-warn', FAILED: 'chip-bad', EXPIRED: 'chip-bad', CANCELLED: '', REFUNDED: 'chip-info' };
  const chip = (s) => html`<span class="chip ${STATUS_CHIP[s] || ''}">${s}</span>`;

  function shell(key, title, sub) {
    mount($('#main'), html`<div class="container page"><div class="admin-layout"><aside class="card admin-side">${NAV.map(([k, l, ic]) => html`<a href="/admin/${k}.html" class="${k === key ? 'active' : ''}">${icon(ic)} ${l}</a>`)}</aside>
      <section><div class="page-head"><h1>${title}</h1><p>${sub}</p></div><div id="admin-body"></div></section></div></div>`);
    return $('#admin-body');
  }
  const table = (cols, rows) => html`<div class="table-wrap"><table class="table"><thead><tr>${cols.map((c) => html`<th>${c[0]}</th>`)}</tr></thead><tbody>
    ${rows.length ? rows.map((r) => html`<tr>${cols.map((c) => html`<td>${c[1](r)}</td>`)}</tr>`) : html`<tr><td colspan="${cols.length}" class="center muted">Nothing to show</td></tr>`}</tbody></table></div>`;

  // A searchable, filterable, paged table. The toolbar is a <form>, read through form.elements.
  async function listPage(cfg) {
    const body = shell(cfg.key, cfg.title, cfg.sub); let page = 1;
    mount(body, html`<form class="toolbar" id="toolbar" novalidate>${cfg.toolbar}</form><div id="data"></div><div class="pager" id="pager"></div>`);
    const load = async () => {
      mount($('#data'), html`<div class="skeleton sk-card"></div>`);
      try {
        const d = await SR.api.get(cfg.endpoint, { page, limit: 15, ...cfg.read($('#toolbar')) });
        mount($('#data'), table(cfg.cols, d.items)); const pages = Math.max(1, Math.ceil(d.total / d.limit));
        mount($('#pager'), html`<span class="muted small">${d.total} records · page ${d.page} of ${pages}</span><div class="row"><button class="btn btn-outline btn-sm" data-pg="-1" ${d.page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn btn-outline btn-sm" data-pg="1" ${d.page >= pages ? 'disabled' : ''}>Next</button></div>`);
      } catch (err) { mount($('#data'), alertBox('bad', apiError(err))); }
    };
    const refilter = debounce(() => { page = 1; load(); }, 350);
    $('#toolbar').addEventListener('submit', (e) => e.preventDefault());
    $('#toolbar').addEventListener('input', refilter); $('#toolbar').addEventListener('change', refilter);
    $('#pager').addEventListener('click', (e) => { const b = e.target.closest('[data-pg]'); if (b) { page += Number(b.dataset.pg); load(); } });
    $('#data').addEventListener('click', (e) => cfg.click && cfg.click(e, load)); $('#data').addEventListener('change', (e) => cfg.change && cfg.change(e, load));
    await load();
  }
  const patch = async (path, body, ok, reload) => { try { await SR.api.patch(path, body); toast(ok, 'ok'); } catch (err) { toast(err.message, 'bad'); } reload(); };
  const search = (ph) => html`<input class="input" name="q" placeholder="${ph}" aria-label="Search">`;
  const statusSelect = (list) => html`<select class="select" name="status" aria-label="Status"><option value="">All statuses</option>${list.map((s) => html`<option value="${s}">${s}</option>`)}</select>`;

  SR.pages['admin-dashboard'] = async () => {
    const body = shell('dashboard', 'Dashboard', 'Revenue, bookings and payments at a glance.');
    mount(body, html`<div class="skeleton sk-card"></div>`);
    const s = await SR.api.get('/admin/stats'); const maxM = Math.max(1, ...s.by_method.map((m) => Number(m.amount)));
    mount(body, html`<div class="stat-grid">${[['Revenue', money2(s.revenue), 'wallet'], ['Refunded', money2(s.refunded), 'refresh'], ['Confirmed bookings', s.confirmed_bookings, 'ticket'], ['Awaiting payment', s.pending_bookings, 'clock'], ['Users', s.users, 'users']]
      .map(([l, n, ic]) => html`<div class="card stat"><div class="l">${icon(ic)} ${l}</div><div class="n">${n}</div></div>`)}</div>
      <div class="card card-pad mb-2"><h3>Revenue, last 14 days</h3>${SR.charts.bars(s.daily_revenue.map((d) => ({ label: d.day.slice(5), value: Number(d.amount) })))}</div>
      <div class="grid grid-2"><div class="card card-pad"><h3>Payments by method</h3>${s.by_method.length ? s.by_method.map((m) => html`<div class="hbar"><span style="text-transform:capitalize">${m.method}</span><div class="track"><div class="fill" style="width:${(Number(m.amount) / maxM) * 100}%"></div></div><b>${money(m.amount)}</b></div>`) : html`<p class="muted">No payments yet.</p>`}</div>
      <div class="card card-pad"><h3>Bookings by status</h3><div class="row">${s.bookings_by_status.map((b) => html`${chip(b.status)}<b>${b.bookings}</b>`)}</div></div></div>`);
  };

  SR.pages['admin-users'] = () => {
    const me = Number(SR.auth.user().id);
    return listPage({ key: 'users', title: 'Users', sub: 'Change roles, disable accounts and issue password reset codes.', endpoint: '/admin/users', toolbar: search('Search name or email'), read: (t) => ({ q: t.elements.q.value }),
      cols: [['User', (r) => html`<b>${r.full_name}</b><div class="muted xs">${r.email}</div>`], ['Country', (r) => r.country_code],
        ['Role', (r) => html`<select class="select" data-role="${r.id}" ${Number(r.id) === me ? 'disabled' : ''} style="min-width:130px;min-height:36px;padding:6px 8px" aria-label="Role">${['user', 'gate_staff', 'admin'].map((x) => html`<option value="${x}" ${x === r.role ? 'selected' : ''}>${x}</option>`)}</select>`],
        ['Status', (r) => html`<span class="chip ${r.is_active ? 'chip-ok' : 'chip-bad'}">${r.is_active ? 'Active' : 'Disabled'}</span>${r.locked_until && new Date(r.locked_until) > new Date() ? html` <span class="chip chip-warn">Locked</span>` : ''}`],
        ['Last login', (r) => (r.last_login_at ? dateTime(r.last_login_at) : 'Never')],
        ['', (r) => html`<div class="row">${Number(r.id) === me ? '' : html`<button class="btn btn-outline btn-sm" data-toggle="${r.id}" data-active="${r.is_active}">${r.is_active ? 'Disable' : 'Enable'}</button>`}<button class="btn btn-ghost btn-sm" data-reset="${r.id}" data-name="${r.full_name}">${icon('lock')} Reset code</button></div>`]],
      change: async (e, reload) => { const s = e.target.closest('[data-role]'); if (s && (await confirm(`Change this user's role to "${s.value}"? They will be logged out.`))) patch(`/admin/users/${s.dataset.role}`, { role: s.value }, 'Role updated', reload); else if (s) reload(); },
      click: async (e, reload) => {
        const t = e.target.closest('[data-toggle]');
        if (t) { const on = t.dataset.active === 'true'; if (await confirm(on ? 'Disable this account? They will be logged out.' : 'Enable this account?', on ? 'Disable' : 'Enable', on ? 'danger' : 'primary')) patch(`/admin/users/${t.dataset.toggle}`, { is_active: !on }, on ? 'Account disabled' : 'Account enabled', reload); return; }
        const r = e.target.closest('[data-reset]'); if (!r) return;
        try {
          const d = await SR.api.post(`/admin/users/${r.dataset.reset}/reset-link`); const link = `${window.location.origin}/forgot-password.html?token=${d.token}`;
          const m = modal({ title: `Reset code for ${r.dataset.name}`, body: html`<p>Give this one-time link or code to the user. It works once and expires in ${d.expires_in_minutes} minutes.</p><div class="field"><label>Reset link</label><input class="input mono" readonly value="${link}"></div><div class="field mt-1"><label>Code only</label><input class="input mono" readonly value="${d.token}"></div>`,
            actions: [{ label: 'Copy link', value: 'link' }, { label: 'Done', value: null, kind: 'outline' }] });
          if ((await m.closed) === 'link') copy(link);
        } catch (err) { toast(err.message, 'bad'); }
      } });
  };

  SR.pages['admin-flights'] = () => listPage({ key: 'flights', title: 'Flights', sub: 'Switch flights on or off. Only active flights appear in search.', endpoint: '/admin/flights', toolbar: search('Search flight number or airport code'), read: (t) => ({ q: t.elements.q.value }),
    cols: [['Flight', (r) => html`<b>${r.flight_number}</b>`], ['Route', (r) => html`${r.origin_code} ${icon('arrow-right')} ${r.destination_code}`], ['Departs', (r) => dateTime(r.departure_time)], ['Fare', (r) => money(r.current_price)],
      ['Seats', (r) => `${r.available_seats} / ${r.total_seats}`], ['Status', (r) => html`<span class="chip ${r.is_active ? 'chip-ok' : ''}">${r.is_active ? 'Active' : 'Off'}</span>`],
      ['', (r) => html`<button class="btn btn-outline btn-sm" data-flight="${r.id}" data-active="${r.is_active}">${r.is_active ? 'Turn off' : 'Turn on'}</button>`]],
    click: async (e, reload) => { const b = e.target.closest('[data-flight]'); if (!b) return; const on = b.dataset.active === 'true'; if (await confirm(on ? 'Turn this flight off? It will disappear from search.' : 'Turn this flight on?')) patch(`/admin/flights/${b.dataset.flight}`, { is_active: !on }, 'Flight updated', reload); } });

  SR.pages['admin-bookings'] = () => listPage({ key: 'bookings', title: 'Bookings', sub: 'All bookings. Cancelling a paid booking refunds it in full.', endpoint: '/admin/bookings', toolbar: statusSelect(['PENDING', 'CONFIRMED', 'CANCELLED', 'REFUNDED', 'EXPIRED']), read: (t) => ({ status: t.elements.status.value }),
    cols: [['Booking', (r) => html`<b>#${r.id}</b><div class="muted xs mono">${r.pnr || '–'}</div>`], ['Customer', (r) => r.user_email], ['Flight', (r) => html`${r.flight_number}<div class="muted xs">${r.origin_code} to ${r.destination_code} · ${dateTime(r.departure_time)}</div>`],
      ['Status', (r) => chip(r.status)], ['Total', (r) => money2(r.total_amount)], ['Created', (r) => dateTime(r.created_at)],
      ['', (r) => (r.status === 'CONFIRMED' || r.status === 'PENDING' ? html`<button class="btn btn-danger btn-sm" data-cancel="${r.id}" data-s="${r.status}">Cancel</button>` : '')]],
    click: async (e, reload) => {
      const b = e.target.closest('[data-cancel]'); if (!b || !(await confirm(b.dataset.s === 'CONFIRMED' ? 'Cancel this booking and refund the customer in full?' : 'Cancel this unpaid booking?', 'Cancel booking', 'danger'))) return;
      try { await SR.api.post(`/admin/bookings/${b.dataset.cancel}/cancel`); toast('Booking cancelled', 'ok'); } catch (err) { toast(err.message, 'bad'); } reload();
    } });

  SR.pages['admin-payments'] = () => listPage({ key: 'payments', title: 'Payments', sub: 'Every payment attempt. Card numbers are never stored, only the network and last 4 digits.', endpoint: '/admin/payments',
    toolbar: html`${statusSelect(['CREATED', 'PAID', 'FAILED', 'REFUNDED'])}<select class="select" name="method" aria-label="Method"><option value="">All methods</option>${['upi', 'card', 'netbanking', 'wallet'].map((m) => html`<option value="${m}">${m}</option>`)}</select>`, read: (t) => ({ status: t.elements.status.value, method: t.elements.method.value }),
    cols: [['Order', (r) => html`<span class="mono xs">${r.gateway_order_id}</span><div class="muted xs">Booking #${r.booking_id}</div>`],
      ['Method', (r) => html`<span style="text-transform:capitalize">${r.method || '–'}</span><div class="muted xs">${r.card_last4 ? `${(r.card_network || '').toUpperCase()} •••• ${r.card_last4}` : r.upi_vpa_masked || r.option_code || ''}</div>`],
      ['Amount', (r) => money2(Number(r.amount_paise) / 100)], ['Status', (r) => html`${chip(r.status)}${r.failure_reason ? html`<div class="muted xs">${r.failure_reason}</div>` : ''}`], ['Created', (r) => dateTime(r.created_at)]] });

  SR.pages['admin-audit'] = () => listPage({ key: 'audit-logs', title: 'Audit log', sub: 'Who did what: role changes, cancellations, resets.', endpoint: '/admin/audit-logs', toolbar: html`<span class="muted small">Newest first</span>`, read: () => ({}),
    cols: [['When', (r) => dateTime(r.created_at)], ['Actor', (r) => r.actor_email || 'System'], ['Action', (r) => html`<span class="chip chip-info">${r.action}</span>`], ['Target', (r) => `${r.entity_type || ''} ${r.entity_id || ''}`],
      ['Details', (r) => html`<span class="mono xs">${r.details ? JSON.stringify(r.details).slice(0, 90) : ''}</span>`], ['IP', (r) => html`<span class="mono xs">${r.ip_address || ''}</span>`]] });
})(window.SR);