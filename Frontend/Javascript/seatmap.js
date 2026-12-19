/* Booking step 3: choose seats on a 20-row map */
(function (SR) {
  const { $, html, mount, icon, money, navigate, toast, alertBox, apiError } = SR.utils;

  SR.pages['seat-selection'] = async () => {
    const b = SR.state.booking.get(); if (!b.flight || !(b.passengers || []).length) return navigate('/index.html');
    mount($('#stepper'), SR.utils.stepper(2));
    let data;
    try { data = await SR.api.get(`/flights/${b.flight.flight_id}/seats`); } catch (err) { return mount($('#map'), alertBox('bad', apiError(err))); }
    const seats = data.seats; const byId = new Map(seats.map((s) => [String(s.id), s]));
    const needs = b.passengers.map((p, i) => ({ p, i })).filter((x) => x.p.age >= 2).map((x) => x.i);
    const chosen = {}; // passenger index -> seat
    Object.entries(b.seats || {}).forEach(([i, s]) => { const live = byId.get(String(s.id)); if (live && live.is_available) chosen[i] = live; });
    const taken = () => new Set(Object.values(chosen).map((s) => String(s.id)));

    const rows = {}; seats.forEach((s) => { const row = parseInt(s.seat_no, 10); (rows[row] = rows[row] || {})[s.seat_no.slice(-1)] = s; });
    const seatBtn = (s) => {
      if (!s) return html`<span class="seat" style="visibility:hidden"></span>`;
      const mine = taken().has(String(s.id)); const extra = Number(s.extra_price);
      return html`<button type="button" class="seat ${mine ? 'sel' : ''} ${extra > 0 ? 'extra' : ''}" data-id="${s.id}" ${s.is_available || mine ? '' : 'disabled'} aria-pressed="${mine}"
        title="${s.seat_no} · ${s.seat_type}${extra ? ` · +₹${extra}` : ''}${s.is_available ? '' : ' · taken'}">${s.seat_no.slice(-1)}</button>`;
    };
    const draw = () => {
      mount($('#map'), html`<div class="seatmap">${Object.keys(rows).map(Number).sort((a, c) => a - c).map((r) => html`<div class="seat-row"><span class="row-no">${r}</span>${['A', 'B', 'C'].map((l) => seatBtn(rows[r][l]))}<span class="aisle"></span>${['D', 'E', 'F'].map((l) => seatBtn(rows[r][l]))}<span class="row-no">${r}</span></div>`)}</div>
        <div class="legend"><span><i></i>Available</span><span><i style="border-color:var(--accent)"></i>Extra charge</span><span><i style="background:var(--primary);border-color:var(--primary)"></i>Your seat</span><span><i style="background:var(--line)"></i>Taken</span></div>`);
      const extra = Object.values(chosen).reduce((s, x) => s + Number(x.extra_price), 0);
      mount($('#assign'), html`<div class="stack">${b.passengers.map((p, i) => html`<div class="row between"><div><b>${p.full_name}</b><div class="muted xs">${p.age < 2 ? 'Infant travels on a lap, no seat needed' : 'Passenger ' + (i + 1)}</div></div>
        ${p.age < 2 ? html`<span class="chip chip-warn">No seat</span>` : chosen[i] ? html`<span class="chip chip-ok">${icon('seat')} ${chosen[i].seat_no}${Number(chosen[i].extra_price) ? ` · +${money(chosen[i].extra_price)}` : ''}</span>` : html`<span class="chip">Auto-assign</span>`}</div>`)}</div>
        <div class="kv total"><span>Seat charges</span><span class="v">${money(extra)}</span></div>`);
    };
    draw();

    $('#map').addEventListener('click', (e) => {
      const btn = e.target.closest('.seat[data-id]'); if (!btn) return;
      const seat = byId.get(btn.dataset.id); const owner = Object.keys(chosen).find((i) => String(chosen[i].id) === String(seat.id));
      if (owner !== undefined) delete chosen[owner];
      else { const next = needs.find((i) => !chosen[i]); if (next === undefined) return toast('Every passenger already has a seat. Click a blue seat to change it.', 'info'); chosen[next] = seat; }
      draw();
    });
    const save = () => SR.state.booking.patch({ seats: Object.fromEntries(Object.entries(chosen).map(([i, s]) => [i, { id: s.id, seat_no: s.seat_no, extra_price: Number(s.extra_price) }])), booking_id: null });
    $('#continue').addEventListener('click', () => { save(); navigate('/review-booking.html'); });
    $('#auto').addEventListener('click', () => { Object.keys(chosen).forEach((i) => delete chosen[i]); save(); navigate('/review-booking.html'); });
    mount($('#flight-note'), html`<span class="muted small">${b.flight.airline} ${b.flight.flight_number} · ${data.flight.available_seats} seats left</span>`);
  };
})(window.SR);