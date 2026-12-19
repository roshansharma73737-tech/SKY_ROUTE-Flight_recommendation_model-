/* Payment page (methods come from the user's region), the "processing" check and the result page */
(function (SR) {
  const { $, $$, html, mount, icon, money2, dur, time, dateShort, params, navigate, alertBox, apiError, busy, modal } = SR.utils;
  const METHOD_ICON = { upi: 'upi', card: 'card', netbanking: 'bank', wallet: 'wallet' };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const orderSummary = (b) => html`<h3>Order summary</h3>
    <div class="row mb-1">${SR.utils.airlineLogo(b.airline_code)}<div><b>${b.origin_code} ${icon('arrow-right')} ${b.destination_code}</b><div class="muted small">${b.airline_name} ${b.flight_number}</div></div></div>
    <div class="muted small mb-1">${dateShort(b.departure_time)} · ${time(b.departure_time)} to ${time(b.arrival_time)} · ${dur(b.duration_minutes)}</div>
    <div class="small mb-1">${b.passengers.map((p) => html`<div class="row between"><span>${p.full_name}</span><span class="muted">${p.seat_no ? `Seat ${p.seat_no}` : p.passenger_type === 'infant' ? 'Infant' : 'Seat auto'}</span></div>`)}</div><hr>
    <div class="kv"><span>Base fare</span><span class="v">${money2(b.base_amount)}</span></div><div class="kv"><span>Taxes</span><span class="v">${money2(b.taxes)}</span></div>
    ${Number(b.discount) ? html`<div class="kv discount"><span>Offer discount</span><span class="v">− ${money2(b.discount)}</span></div>` : ''}
    <div class="kv total"><span>Total</span><span class="v">${money2(b.total_amount)}</span></div>`;

  SR.pages.payment = async () => {
    const id = Number(params().booking); if (!id) return navigate('/my-bookings.html');
    const main = $('#main');
    let b, checkout, order;
    try {
      b = (await SR.api.get(`/bookings/${id}`)).booking;
      if (b.status === 'CONFIRMED') return navigate(`/ticket.html?booking=${id}`);
      if (b.status !== 'PENDING') throw Object.assign(new Error(`This booking is ${b.status.toLowerCase()} and can no longer be paid.`), { details: [] });
      [checkout, order] = await Promise.all([SR.api.get('/payments/methods'), SR.api.post('/payments/create', { booking_id: id }).then((r) => r.order)]);
    } catch (err) {
      return mount(main, html`<div class="container page">${alertBox('bad', apiError(err))}<div class="row mt-2"><a class="btn btn-primary" href="/index.html">Search flights</a><a class="btn btn-outline" href="/my-bookings.html">My bookings</a></div></div>`);
    }
    mount($('#stepper'), SR.utils.stepper(4));
    mount($('#order'), orderSummary(b));
    const methods = checkout.methods.filter((m) => SR.payForms[m.method]);
    let current = null; let expired = false;
    mount($('#region-note'), html`Payment methods available in ${checkout.region.country_name} (${checkout.region.currency})`);
    mount($('#methods'), methods.map((m) => html`<button type="button" class="method" role="tab" data-m="${m.method}" aria-selected="false">${icon(METHOD_ICON[m.method], 'lg')}<span>${m.display_name}</span></button>`));
    const choose = (key) => {
      current = key; $$('.method').forEach((x) => x.setAttribute('aria-selected', x.dataset.m === key));
      const panel = $('#panel'); const fresh = panel.cloneNode(false); panel.replaceWith(fresh); // drops old listeners
      SR.payForms[key].render(fresh, methods.find((m) => m.method === key)); mount($('#pay-alert'), '');
    };
    $('#methods').addEventListener('click', (e) => { const m = e.target.closest('.method'); if (m && !expired) choose(m.dataset.m); });
    if (methods.length) choose(methods[0].method); else mount($('#panel'), alertBox('warn', 'No payment methods are available for your region yet.'));

    const payBtn = $('#pay-btn'); payBtn.textContent = `Pay ${money2(b.total_amount)}`;
    SR.countdown.start($('#timer'), b.expires_at, () => {
      expired = true; payBtn.disabled = true;
      modal({ title: 'Your seat hold has expired', body: html`<p>Seats are held for 10 minutes. Please search again to pick your seats.</p>`, actions: [{ label: 'Search flights', value: true }] }).closed.then(() => navigate('/index.html'));
    });
    payBtn.addEventListener('click', async () => {
      if (expired || !current) return;
      const details = SR.payForms[current].collect(); if (!details) return;
      mount($('#pay-alert'), '');
      const overlay = document.createElement('div'); overlay.className = 'pay-overlay';
      mount(overlay, html`<div><div class="spinner"></div><h3 class="mt-2" style="color:#fff">Processing your payment…</h3><p>Please do not close or refresh this page.</p></div>`); document.body.appendChild(overlay);
      try {
        const r = await SR.api.post('/payments/pay', { order_id: order.order_id, ...details });
        if (r.status === 'PAID') return navigate(`/payment-processing.html?order=${order.order_id}`);
      } catch (err) {
        overlay.remove();
        if (err.status === 402 && err.data) mount($('#pay-alert'), alertBox('bad', html`<b>Payment declined.</b> ${err.data.reason || 'Please try another method.'}`));
        else mount($('#pay-alert'), alertBox('bad', apiError(err)));
        return;
      }
      overlay.remove();
    });
  };

  SR.pages['payment-processing'] = async () => {
    const order = params().order; if (!order) return navigate('/my-bookings.html');
    const steps = ['Verifying your payment', 'Confirming your seats', 'Issuing your e-ticket'];
    const note = $('#step-note'); let i = 0; const t = setInterval(() => { i = Math.min(i + 1, steps.length - 1); note.textContent = steps[i] + '…'; }, 700);
    note.textContent = steps[0] + '…'; await wait(1400);
    for (let tries = 0; tries < 10; tries += 1) {
      try { const { payment } = await SR.api.get(`/payments/${order}/status`); if (payment.status === 'PAID' || payment.status === 'FAILED') break; } catch { /* retry */ }
      await wait(1000);
    }
    clearInterval(t); navigate(`/payment-status.html?order=${order}`);
  };

  SR.pages['payment-status'] = async () => {
    const order = params().order; const box = $('#status');
    if (!order) return navigate('/my-bookings.html');
    let p; try { p = (await SR.api.get(`/payments/${order}/status`)).payment; } catch (err) { return mount(box, alertBox('bad', apiError(err))); }
    if (p.status === 'PAID') {
      let b = null; try { b = (await SR.api.get(`/bookings/${p.booking_id}`)).booking; } catch { /* summary is optional */ }
      SR.state.booking.clear();
      mount(box, html`<div class="card card-pad center"><div class="success-badge">${icon('check', 'xl')}</div><h1>Payment successful</h1><p class="muted">Your e-ticket is ready. A copy is always available in My bookings.</p>
        <div class="muted small">Your PNR</div><div class="pnr">${p.pnr}</div>
        ${b ? html`<div class="card-pad" style="max-width:420px;margin:12px auto;text-align:left;background:var(--surface-2);border-radius:12px"><div class="kv"><span>${b.origin_city} to ${b.destination_city}</span><span class="v">${b.flight_number}</span></div><div class="kv"><span>${dateShort(b.departure_time)}</span><span class="v">${time(b.departure_time)}</span></div><div class="kv"><span>Paid</span><span class="v">${money2(b.total_amount)}</span></div></div>` : ''}
        <div class="row mt-2" style="justify-content:center"><a class="btn btn-primary btn-lg" href="/ticket.html?booking=${p.booking_id}">${icon('ticket')} View ticket</a><button class="btn btn-outline btn-lg" id="pdf">${icon('download')} Download PDF</button><a class="btn btn-ghost btn-lg" href="/my-bookings.html">My bookings</a></div></div>`);
      $('#pdf').addEventListener('click', (e) => busy(e.currentTarget, () => SR.ticket.downloadPdf(p.booking_id, p.pnr)));
    } else {
      const retry = p.booking_status === 'PENDING';
      mount(box, html`<div class="card card-pad center"><div class="success-badge" style="background:var(--bad-50);color:var(--bad)">${icon('close', 'xl')}</div><h1>Payment not completed</h1>
        <p class="muted">${p.failure_reason || 'The payment did not go through.'} ${retry ? 'Your seats are still held for a few minutes.' : ''}</p>
        <div class="row mt-2" style="justify-content:center">${retry ? html`<a class="btn btn-primary btn-lg" href="/payment.html?booking=${p.booking_id}">Try again</a>` : html`<a class="btn btn-primary btn-lg" href="/index.html">Search flights</a>`}<a class="btn btn-outline btn-lg" href="/my-bookings.html">My bookings</a></div></div>`);
    }
  };
})(window.SR);