/* My bookings: tabs, cancel with refund, details, PDF download */
(function (SR) {
  const { $, $$, html, mount, icon, money2, dateTime, params, alertBox, apiError, busy, modal, confirm, toast } = SR.utils;
  const TABS = [['upcoming', 'Upcoming'], ['pending', 'Pending payment'], ['past', 'Past'], ['cancelled', 'Cancelled']];
  const STATUS = { CONFIRMED: ['chip-ok', 'Confirmed'], PENDING: ['chip-warn', 'Awaiting payment'], EXPIRED: ['chip-bad', 'Expired'], CANCELLED: ['chip', 'Cancelled'], REFUNDED: ['chip-info', 'Refunded'], FAILED: ['chip-bad', 'Failed'] };
  let scope = 'upcoming'; let stops = [];

  const card = (b) => html`<div class="card booking-card"><div>
      <div class="row"><span class="codes">${b.origin_code} ${icon('arrow-right')} ${b.destination_code}</span><span class="chip ${STATUS[b.status][0]}">${STATUS[b.status][1]}</span></div>
      <div class="muted small mt-1">${b.airline_name} ${b.flight_number} · ${dateTime(b.departure_time)} · ${b.origin_city} to ${b.destination_city}</div>
      <div class="row mt-1">${b.pnr ? html`<span class="chip">PNR <b class="mono">${b.pnr}</b></span>` : ''}<span class="chip">${money2(b.total_amount)}</span>${b.status === 'PENDING' ? html`<span class="timer" data-expires="${b.expires_at}"></span>` : ''}</div></div>
    <div class="row">${b.status === 'CONFIRMED' ? html`<a class="btn btn-primary btn-sm" href="/ticket.html?booking=${b.id}">${icon('ticket')} Ticket</a><button class="btn btn-outline btn-sm" data-pdf="${b.id}" data-pnr="${b.pnr}">${icon('download')} PDF</button>` : ''}
      ${b.status === 'PENDING' ? html`<a class="btn btn-accent btn-sm" href="/payment.html?booking=${b.id}">Pay now</a>` : ''}
      <button class="btn btn-ghost btn-sm" data-details="${b.id}">Details</button>
      ${b.status === 'CONFIRMED' || b.status === 'PENDING' ? html`<button class="btn btn-danger btn-sm" data-cancel="${b.id}" data-status="${b.status}" data-total="${b.total_amount}">Cancel</button>` : ''}</div></div>`;

  async function load() {
    stops.forEach((s) => s()); stops = [];
    mount($('#list'), html`${[1, 2, 3].map(() => html`<div class="skeleton sk-card"></div>`)}`);
    $$('.tab').forEach((t) => t.setAttribute('aria-selected', t.dataset.scope === scope));
    try {
      const { items } = await SR.api.get('/bookings', { scope });
      mount($('#list'), items.length ? items.map(card) : html`<div class="card empty"><img src="/assets/images/empty.svg" alt=""><h3>No ${scope} bookings</h3><p class="muted">When you book a flight it will show up here.</p><a class="btn btn-primary" href="/index.html">Search flights</a></div>`);
      $$('[data-expires]').forEach((el) => stops.push(SR.countdown.start(el, el.dataset.expires, load)));
    } catch (err) { mount($('#list'), alertBox('bad', apiError(err))); }
  }

  async function details(id) {
    const m = modal({ title: 'Booking details', wide: true, body: html`<div class="skeleton sk-card"></div>` });
    try {
      const { booking: b } = await SR.api.get(`/bookings/${id}`);
      mount(m.body, html`<div class="row between"><b>${b.origin_city} to ${b.destination_city}</b><span class="chip ${STATUS[b.status][0]}">${STATUS[b.status][1]}</span></div>
        <div class="muted small mb-1">${b.airline_name} ${b.flight_number} · ${dateTime(b.departure_time)}${b.pnr ? ` · PNR ${b.pnr}` : ''}</div>
        <div class="table-wrap"><table class="table"><thead><tr><th>Passenger</th><th>Age</th><th>Type</th><th>Seat</th></tr></thead><tbody>${b.passengers.map((p) => html`<tr><td>${p.full_name}</td><td>${p.age}</td><td>${p.passenger_type}</td><td>${p.seat_no || '–'}</td></tr>`)}</tbody></table></div>
        <div class="grid grid-2 mt-2"><div><h4>Fare</h4><div class="kv"><span>Base</span><span class="v">${money2(b.base_amount)}</span></div><div class="kv"><span>Taxes</span><span class="v">${money2(b.taxes)}</span></div>${Number(b.discount) ? html`<div class="kv discount"><span>Discount</span><span class="v">− ${money2(b.discount)}</span></div>` : ''}<div class="kv total"><span>Total</span><span class="v">${money2(b.total_amount)}</span></div></div>
        <div><h4>Payment</h4>${b.payment ? html`<div class="kv"><span>Status</span><span class="v">${b.payment.status}</span></div><div class="kv"><span>Method</span><span class="v">${b.payment.method || '–'}${b.payment.option_code ? ` (${b.payment.option_code})` : ''}</span></div>
          ${b.payment.card_last4 ? html`<div class="kv"><span>Card</span><span class="v">${(b.payment.card_network || '').toUpperCase()} •••• ${b.payment.card_last4}</span></div>` : ''}${b.payment.upi_vpa_masked ? html`<div class="kv"><span>UPI ID</span><span class="v">${b.payment.upi_vpa_masked}</span></div>` : ''}` : html`<p class="muted">No payment yet.</p>`}</div></div>`);
    } catch (err) { mount(m.body, alertBox('bad', apiError(err))); }
  }

  SR.pages['my-bookings'] = async () => {
    const hash = window.location.hash.slice(1); if (TABS.some(([k]) => k === hash)) scope = hash;
    mount($('#tabs'), TABS.map(([k, label]) => html`<button class="tab" role="tab" data-scope="${k}" aria-selected="false">${label}</button>`));
    $('#tabs').addEventListener('click', (e) => { const t = e.target.closest('.tab'); if (t) { scope = t.dataset.scope; history.replaceState(null, '', `#${scope}`); load(); } });
    $('#list').addEventListener('click', async (e) => {
      const pdf = e.target.closest('[data-pdf]'); if (pdf) return busy(pdf, () => SR.ticket.downloadPdf(pdf.dataset.pdf, pdf.dataset.pnr));
      const det = e.target.closest('[data-details]'); if (det) return details(det.dataset.details);
      const c = e.target.closest('[data-cancel]'); if (!c) return;
      const paid = c.dataset.status === 'CONFIRMED';
      const ok = await confirm(paid ? `Cancel this booking? You will get a full refund of ${money2(c.dataset.total)} to your original payment method.` : 'Cancel this booking and release the held seats?', 'Yes, cancel booking', 'danger');
      if (!ok) return;
      try {
        const r = await busy(c, () => SR.api.post(`/bookings/${c.dataset.cancel}/cancel`));
        toast(r.refund ? `Booking cancelled. Refund of ${money2(Number(r.refund.amount_paise) / 100)} processed.` : 'Booking cancelled.', 'ok'); load();
      } catch (err) { toast(err.message, 'bad'); }
    });
    await load();
  };
})(window.SR);