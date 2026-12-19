/* One flight: fare history and forecast, buy-now-or-wait advice, delay risk, and the Continue button */
(function (SR) {
  const { $, html, mount, icon, money, dur, time, dateLong, dateTime, params, navigate, airlineLogo, alertBox, apiError, toast } = SR.utils;
  const ADVICE = { BUY_NOW: ['Buy now', 'trending-up', 'The fare is likely to rise'], WAIT: ['Wait', 'trending-down', 'The fare may drop'], NEUTRAL: ['Fare is stable', 'check-circle', 'No big move expected'] };

  SR.pages['flight-details'] = async () => {
    const p = params(); const id = Number(p.id);
    if (!id) return navigate('/index.html');
    const last = SR.state.search.get();
    let pax = Math.min(9, Math.max(1, Number(p.passengers) || last.passengers || 1));
    const back = last.origin ? `/search-results.html?origin=${last.origin}&destination=${last.destination}&date=${last.date}&passengers=${last.passengers || 1}` : '/index.html';

    let f;
    try { f = await SR.api.get(`/flights/${id}`); } catch (err) {
      return mount($('#main'), html`<div class="container page">${alertBox('bad', apiError(err))}<a class="btn btn-outline mt-2" href="${back}">${icon('arrow-left')} Back to results</a></div>`);
    }
    const [trend, risk, advice] = await Promise.allSettled([SR.api.get(`/flights/${id}/price-trend`), SR.api.get(`/flights/${id}/delay-risk`), SR.api.get(`/flights/${id}/advice`)]);

    mount($('#stepper'), SR.utils.stepper(0));
    mount($('#flight-head'), html`<div class="card-body"><div class="row between"><div class="row">${airlineLogo(f.airline_code)}<div><b>${f.airline} ${f.flight_number}</b><div class="muted small">${dateLong(f.departure_time)} · ${f.cabin_class.replace('_', ' ')}</div></div></div>
        <span class="chip ${f.status === 'DELAYED' ? 'chip-warn' : 'chip-ok'}">${f.status === 'DELAYED' ? `Delayed ${f.delay_minutes} min` : 'On time'}</span></div>
      <div class="it-times mt-2"><div class="it-time">${time(f.departure_time)}<small>${f.origin.code} · ${f.origin.city}</small></div>
        <div class="it-line"><div>${dur(f.duration_minutes)}</div><div class="bar"></div><div>Non-stop · ${Math.round(f.distance_km)} km</div></div>
        <div class="it-time right">${time(f.arrival_time)}<small>${f.destination.code} · ${f.destination.city}</small></div></div>
      <div class="row mt-2"><span class="chip">${icon('seat')} ${f.seats_left} of ${f.total_seats} seats left</span><span class="chip">${icon('clock')} Arrives ${dateTime(f.arrival_time)}</span></div></div>`);

    // Price card
    const renderBook = () => mount($('#book-card'), html`<div class="card-body stack">
      <div><div class="muted small">Fare per person</div><div class="it-price">${money(f.current_price)}</div><div class="muted xs">Taxes and seat charges are added at checkout</div></div>
      <div class="field"><label for="pax">Passengers</label><select class="select" id="pax">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => html`<option value="${n}" ${n === pax ? 'selected' : ''}>${n}</option>`)}</select></div>
      <div class="kv"><span>${pax} × ${money(f.current_price)}</span><span class="v">${money(pax * f.current_price)}</span></div>
      ${f.bookable ? '' : alertBox('warn', 'This flight can no longer be booked online (sold out, closed or departed).')}
      <button class="btn btn-accent btn-lg btn-block" id="continue" ${f.bookable ? '' : 'disabled'}>Continue to book ${icon('arrow-right')}</button></div>`);
    renderBook();
    $('#book-card').addEventListener('change', (e) => { if (e.target.id === 'pax') { pax = Number(e.target.value); renderBook(); } });
    $('#book-card').addEventListener('click', (e) => {
      if (!e.target.closest('#continue')) return;
      if (!SR.auth.loggedIn()) return navigate(SR.auth.loginUrl());
      SR.state.booking.set({ flight: { flight_id: f.flight_id, flight_number: f.flight_number, airline: f.airline, airline_code: f.airline_code, origin: f.origin, destination: f.destination,
        departure_time: f.departure_time, arrival_time: f.arrival_time, duration_minutes: f.duration_minutes, current_price: f.current_price }, passengers_n: pax, passengers: [], seats: {}, offer_code: '' });
      navigate('/passenger-details.html');
    });
    $('#back-link').setAttribute('href', back);

    // Advice
    if (advice.status === 'fulfilled') {
      const a = advice.value; const [label, ic, sub] = ADVICE[a.recommendation];
      mount($('#advice'), html`<div class="advice ${a.recommendation}"><div class="big">${icon(ic, 'lg')} ${label}</div><div class="small">${sub} · ${Math.round(a.confidence * 100)}% confidence</div>
        <ul>${a.reasons.map((r) => html`<li>${r}</li>`)}</ul>
        ${Object.keys(a.forecast).length ? html`<div class="fc">${Object.entries(a.forecast).map(([k, v]) => html`<div><span class="muted xs">In ${k.replace('d', ' days')}</span><b>${money(v)}</b></div>`)}</div>` : ''}
        <p class="xs muted mt-1">${a.model === 'gradient_boosting' ? `Fare model, typical error about ${a.model_error_pct}%.` : 'General rule (no fare model loaded).'}</p></div>`);
    }

    // Chart
    if (trend.status === 'fulfilled') {
      const t = trend.value;
      const points = t.history.map((h) => ({ t: new Date(h.recorded_at).getTime(), y: h.price }));
      const forecast = t.forecast.slice(1).map((x) => ({ t: new Date(`${x.date}T12:00:00+05:30`).getTime(), y: x.expected_price }));
      const tr = { rising: ['chip-warn', 'trending-up', 'Rising'], falling: ['chip-ok', 'trending-down', 'Falling'], stable: ['chip', 'check', 'Stable'], unknown: ['chip', 'info', 'No trend yet'] }[t.trend];
      mount($('#trend'), html`<div class="card-head"><h3>Fare history and forecast</h3><span class="chip ${tr[0]}">${icon(tr[1])} ${tr[2]}</span></div><div class="card-body">
        ${SR.charts.line({ points, forecast })}
        <div class="row mt-1 xs muted"><span><span style="color:#1459f0">●</span> Fare so far</span>${forecast.length ? html`<span><span style="color:#ff8a1f">●</span> Expected</span>` : ''}</div>
        <div class="grid grid-4 mt-2"><div><div class="muted xs">Lowest seen</div><b>${money(t.lowest)}</b></div><div><div class="muted xs">Highest seen</div><b>${money(t.highest)}</b></div>
          <div><div class="muted xs">Average</div><b>${money(t.average)}</b></div><div><div class="muted xs">Last 24 hours</div><b>${t.change_24h_pct == null ? '–' : `${t.change_24h_pct > 0 ? '+' : ''}${t.change_24h_pct}%`}</b></div></div></div>`);
    } else mount($('#trend'), html`<div class="card-body">${alertBox('warn', 'Price history is not available right now.')}</div>`);

    // Delay risk
    if (risk.status === 'fulfilled') {
      const r = risk.value; const pct = Math.round(r.probability * 100);
      mount($('#delay'), html`<div class="card-head"><h3>Delay risk</h3><span class="chip ${r.level === 'LOW' ? 'chip-ok' : r.level === 'MEDIUM' ? 'chip-warn' : 'chip-bad'}">${r.level}</span></div><div class="card-body">
        <div class="gauge-wrap">${SR.charts.gauge(r.probability, r.level)}<div class="pct">${pct}%</div><div class="muted small">chance of leaving 15+ minutes late</div></div>
        <div class="mt-2">${r.factors.map((x) => html`<div class="factor">${icon(x.impact === 'higher' ? 'trending-up' : x.impact === 'lower' ? 'trending-down' : 'check')}<div><b>${x.factor}</b> <span class="chip ${x.impact === 'higher' ? 'chip-bad' : x.impact === 'lower' ? 'chip-ok' : ''} xs">${x.impact}</span><div class="muted small">${x.detail}</div></div></div>`)}</div></div>`);
    }
  };
})(window.SR);