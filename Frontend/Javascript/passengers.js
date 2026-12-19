/* Booking steps 2 and 4: passenger details and the review page that creates the booking */
(function (SR) {
  const { $, $$, html, mount, icon, money, money2, dur, time, dateShort, navigate, alertBox, apiError, busy, fieldError, clearErrors, toast } = SR.utils;
  const NAME_OK = /^[A-Za-z][A-Za-z .'-]{1,99}$/;
  const ageType = (a) => (a < 2 ? ['Infant · no seat', 'chip-warn'] : a < 12 ? ['Child', 'chip-info'] : ['Adult', 'chip-ok']);

  SR.fare = {
    // Estimate only. The exact amount is fixed by the server when the booking is created.
    estimate(b, taxPct, discount = 0) {
      const unit = Number(b.flight.current_price); let base = 0;
      b.passengers.forEach((p, i) => { base += p.age < 2 ? Math.round(unit * 0.1) : unit + Number(((b.seats || {})[i] || {}).extra_price || 0); });
      const tax = Math.round((base * taxPct) / 100);
      return { base, tax, discount, total: Math.max(base + tax - discount, 100) };
    },
    async taxPercent() {
      const b = SR.state.booking.get(); if (b.tax_percent != null) return b.tax_percent;
      const { region } = await SR.api.get('/payments/methods');
      SR.state.booking.patch({ tax_percent: Number(region.tax_percent) }); return Number(region.tax_percent);
    },
  };

  const flightMini = (f) => html`<div class="card-body"><div class="row">${SR.utils.airlineLogo(f.airline_code)}<div><b>${f.airline} ${f.flight_number}</b><div class="muted small">${dateShort(f.departure_time)}</div></div></div>
    <div class="row between mt-2"><div><b class="it-time" style="font-size:1.2rem">${time(f.departure_time)}</b><div class="muted xs">${f.origin.code} · ${f.origin.city}</div></div><span class="muted small">${dur(f.duration_minutes)}</span>
    <div class="right"><b class="it-time" style="font-size:1.2rem">${time(f.arrival_time)}</b><div class="muted xs">${f.destination.code} · ${f.destination.city}</div></div></div></div>`;

  function fareLines(est, extra = '') {
    return html`<div class="kv"><span>Base fare</span><span class="v">${money2(est.base)}</span></div><div class="kv"><span>Taxes</span><span class="v">${money2(est.tax)}</span></div>
      ${est.discount ? html`<div class="kv discount"><span>Offer discount</span><span class="v">− ${money2(est.discount)}</span></div>` : ''}<div class="kv total"><span>Total</span><span class="v">${money2(est.total)}</span></div>${extra}`;
  }

  SR.pages['passenger-details'] = async () => {
    const b = SR.state.booking.get(); if (!b.flight) return navigate('/index.html');
    const user = SR.auth.user(); let saved = [];
    try { saved = (await SR.api.get('/users/me/passengers')).items; } catch { /* optional */ }
    const taxPct = await SR.fare.taxPercent().catch(() => 5);
    mount($('#stepper'), SR.utils.stepper(1));
    mount($('#flight-mini'), flightMini(b.flight));

    const n = b.passengers_n; const prev = b.passengers || [];
    mount($('#pax-forms'), Array.from({ length: n }, (_, i) => {
      const v = prev[i] || (i === 0 ? { full_name: user.full_name } : {});
      return html`<div class="card pax-card" data-i="${i}"><h3><span>Passenger ${i + 1}</span><span class="chip ${v.age != null ? ageType(v.age)[1] : 'chip-ok'}" data-type>${v.age != null ? ageType(v.age)[0] : 'Adult'}</span></h3>
        ${saved.length ? html`<div class="field mb-1"><label>Fill from a saved passenger</label><select class="select" data-saved><option value="">Choose…</option>${saved.map((s) => html`<option value="${s.id}">${s.full_name}</option>`)}</select></div>` : ''}
        <div class="form-grid"><div class="field full"><label>Full name (as on ID)</label><input class="input" data-f="full_name" value="${v.full_name || ''}" autocomplete="name"></div>
          <div class="field"><label>Age</label><input class="input" type="number" min="0" max="120" data-f="age" value="${v.age ?? ''}"></div>
          <div class="field"><label>Gender</label><select class="select" data-f="gender"><option value="">Select</option>${['male', 'female', 'other'].map((g) => html`<option value="${g}" ${v.gender === g ? 'selected' : ''}>${g[0].toUpperCase() + g.slice(1)}</option>`)}</select></div></div></div>`;
    }));

    const cards = () => $$('.pax-card');
    const read = (card) => ({ full_name: $('[data-f=full_name]', card).value.trim().replace(/\s+/g, ' '), age: $('[data-f=age]', card).value === '' ? null : Number($('[data-f=age]', card).value), gender: $('[data-f=gender]', card).value });
    const refresh = () => {
      const list = cards().map(read); const known = list.filter((p) => p.age != null);
      cards().forEach((c, i) => { const t = $('[data-type]', c); if (list[i].age != null) { const [label, cls] = ageType(list[i].age); t.textContent = label; t.className = `chip ${cls}`; } });
      mount($('#estimate'), fareLines(SR.fare.estimate({ flight: b.flight, passengers: known.length === n ? list : list.map((p) => ({ ...p, age: p.age ?? 30 })), seats: {} }, taxPct), html`<p class="xs muted mt-1">Estimate. Seat charges and offers are added in the next steps.</p>`));
    };
    $('#pax-forms').addEventListener('input', refresh); refresh();
    $('#pax-forms').addEventListener('change', (e) => {
      if (!e.target.matches('[data-saved]')) return;
      const s = saved.find((x) => String(x.id) === e.target.value); if (!s) return; const card = e.target.closest('.pax-card');
      $('[data-f=full_name]', card).value = s.full_name; if (s.gender) $('[data-f=gender]', card).value = s.gender;
      if (s.dob) { const d = new Date(s.dob); const now = new Date(); let age = now.getFullYear() - d.getFullYear(); if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) age -= 1; $('[data-f=age]', card).value = Math.max(0, age); }
      refresh();
    });

    $('#continue').addEventListener('click', () => {
      cards().forEach((c) => clearErrors(c)); mount($('#group-alert'), '');
      let ok = true; const list = cards().map(read);
      cards().forEach((c, i) => {
        const p = list[i]; const bad = (sel, m) => { fieldError($(sel, c), m); ok = false; };
        if (!NAME_OK.test(p.full_name)) bad('[data-f=full_name]', 'Use letters, spaces, dots, hyphens and apostrophes only (2+ characters)');
        if (p.age == null || !Number.isInteger(p.age) || p.age < 0 || p.age > 120) bad('[data-f=age]', 'Enter an age from 0 to 120');
        if (!p.gender) bad('[data-f=gender]', 'Select a gender');
      });
      if (!ok) return toast('Please fix the highlighted fields', 'bad');
      const adults = list.filter((p) => p.age >= 12).length, infants = list.filter((p) => p.age < 2).length;
      if (adults < 1) return mount($('#group-alert'), alertBox('bad', 'At least one passenger must be 12 or older.'));
      if (infants > adults) return mount($('#group-alert'), alertBox('bad', 'Each infant must travel with an adult.'));
      const same = JSON.stringify(prev.map((p) => p.age)) === JSON.stringify(list.map((p) => p.age));
      SR.state.booking.patch({ passengers: list, seats: same ? b.seats || {} : {}, booking_id: null });
      navigate('/seat-selection.html');
    });
  };

  SR.pages['review-booking'] = async () => {
    const b = SR.state.booking.get(); if (!b.flight || !(b.passengers || []).length) return navigate('/index.html');
    const taxPct = await SR.fare.taxPercent().catch(() => 5);
    mount($('#stepper'), SR.utils.stepper(3));
    mount($('#flight-mini'), flightMini(b.flight));
    let discount = 0; let code = b.offer_code || '';
    mount($('#pax-table'), html`<div class="table-wrap"><table class="table"><thead><tr><th>Passenger</th><th>Age</th><th>Type</th><th>Seat</th></tr></thead><tbody>${b.passengers.map((p, i) => html`<tr><td>${p.full_name}</td><td>${p.age}</td><td>${ageType(p.age)[0]}</td><td>${p.age < 2 ? 'Lap infant' : (b.seats || {})[i] ? (b.seats[i].seat_no) : 'Auto-assigned'}</td></tr>`)}</tbody></table></div>`);

    const draw = () => mount($('#fare'), fareLines(SR.fare.estimate(b, taxPct, discount), html`<p class="xs muted mt-1">The exact amount is confirmed when your seats are held.</p>`));
    draw();
    const applyOffer = async (value) => {
      const box = $('#offer-msg'); const c = value.trim().toUpperCase(); mount(box, '');
      if (!c) { discount = 0; code = ''; SR.state.booking.patch({ offer_code: '' }); return draw(); }
      try {
        const est = SR.fare.estimate(b, taxPct, 0);
        const r = await SR.api.post('/offers/validate', { code: c, amount: est.base });
        discount = Math.round(Number(r.discount)); code = r.offer.code; SR.state.booking.patch({ offer_code: code });
        mount(box, alertBox('ok', html`<b>${code}</b> applied: you save ${money2(discount)}.`)); draw();
      } catch (err) { discount = 0; code = ''; SR.state.booking.patch({ offer_code: '' }); mount(box, alertBox('bad', apiError(err))); draw(); }
    };
    $('#offer-code').value = code;
    $('#apply-offer').addEventListener('click', (e) => busy(e.currentTarget, () => applyOffer($('#offer-code').value)));
    SR.api.get('/offers', null, { auth: false }).then(({ items }) => mount($('#offer-chips'), items.map((o) => html`<button class="chip chip-info" data-code="${o.code}" type="button">${icon('tag')} ${o.code}</button>`))).catch(() => {});
    $('#offer-chips').addEventListener('click', (e) => { const c = e.target.closest('[data-code]'); if (c) { $('#offer-code').value = c.dataset.code; applyOffer(c.dataset.code); } });
    if (code) applyOffer(code);

    $('#confirm').addEventListener('click', (e) => busy(e.currentTarget, async () => {
      mount($('#confirm-alert'), '');
      try {
        if (b.booking_id) { // coming back from the payment page: reuse the held booking if it is still valid
          try { const old = (await SR.api.get(`/bookings/${b.booking_id}`)).booking; if (old.status === 'PENDING' && new Date(old.expires_at) > new Date()) return navigate(`/payment.html?booking=${old.id}`); } catch { /* create a new one */ }
        }
        const payload = { flight_id: b.flight.flight_id, passengers: b.passengers.map((p, i) => ({ full_name: p.full_name, age: p.age, gender: p.gender, ...(p.age >= 2 && (b.seats || {})[i] ? { seat_id: Number(b.seats[i].id) } : {}) })) };
        if (code) payload.offer_code = code;
        const { booking } = await SR.api.post('/bookings', payload);
        SR.state.booking.patch({ booking_id: Number(booking.id) });
        navigate(`/payment.html?booking=${booking.id}`);
      } catch (err) {
        mount($('#confirm-alert'), alertBox('bad', html`${apiError(err)}${err.status === 409 ? html` <a href="/seat-selection.html">Choose seats again</a>` : ''}`));
      }
    }));
  };
})(window.SR);