/* The e-ticket (boarding-pass style) with QR code, PDF download and print */
(function (SR) {
  const { $, html, mount, icon, money2, dur, time, dateLong, dateTime, params, navigate, alertBox, apiError, busy, toast } = SR.utils;

  SR.ticket = {
    async downloadPdf(bookingId, pnr) {
      try { SR.utils.download(await SR.api.blob(`/tickets/${bookingId}/pdf`), `SkyRoute-${pnr}.pdf`); toast('Ticket downloaded', 'ok'); }
      catch (err) { toast(err.message, 'bad'); }
    },
  };

  SR.pages.ticket = async () => {
    const id = Number(params().booking); if (!id) return navigate('/my-bookings.html');
    const box = $('#ticket');
    let t;
    try { t = (await SR.api.get(`/tickets/${id}`)).ticket; }
    catch (err) { return mount(box, html`${alertBox('bad', apiError(err))}<a class="btn btn-outline mt-2" href="/my-bookings.html">${icon('arrow-left')} My bookings</a>`); }
    mount(box, html`<div class="bp"><div class="bp-main"><div class="bp-head"><div class="brand" style="color:#fff">${icon('plane', 'rot90')} SkyRoute e-ticket</div><span class="chip ${t.is_used ? 'chip-warn' : 'chip-ok'}">${t.is_used ? 'Checked in' : 'Confirmed'}</span></div>
      <div class="bp-body"><div class="bp-route"><div><div class="code">${t.origin_code}</div><div class="muted small">${t.origin_city}</div></div><div class="mid">${icon('plane', 'rot90 lg')}<div>${dur(t.duration_minutes)} · Non-stop</div></div><div class="right"><div class="code">${t.dest_code}</div><div class="muted small">${t.dest_city}</div></div></div>
        <div class="bp-grid"><div><span>Flight</span><b>${t.airline_name} ${t.flight_number}</b></div><div><span>Date</span><b>${dateLong(t.departure_time)}</b></div><div><span>Departs</span><b>${time(t.departure_time)}</b></div>
          <div><span>Arrives</span><b>${time(t.arrival_time)}</b></div><div><span>Class</span><b>${t.cabin_class.replace('_', ' ')}</b></div><div><span>Booked by</span><b>${t.booked_by}</b></div></div>
        <hr><div class="table-wrap"><table class="table"><thead><tr><th>Passenger</th><th>Type</th><th>Age</th><th>Seat</th></tr></thead><tbody>${t.passengers.map((p) => html`<tr><td><b>${p.full_name}</b></td><td>${p.passenger_type}</td><td>${p.age}</td><td>${p.seat_no || '–'}</td></tr>`)}</tbody></table></div>
        <p class="muted small mt-2">Total paid ${money2(t.total_amount)} · Issued ${dateTime(t.confirmed_at)}. Carry a valid photo ID. Airport staff scan the QR code to verify this ticket.</p></div></div>
      <div class="bp-stub"><div class="muted small">Scan at the gate</div><div class="qr-box"><img src="${t.qr_data_url}" alt="Ticket QR code for PNR ${t.pnr}"></div><div class="muted xs">PNR</div><div class="pnr" style="font-size:1.6rem">${t.pnr}</div></div></div>
      <div class="row mt-3 no-print"><button class="btn btn-primary" id="pdf">${icon('download')} Download PDF</button><button class="btn btn-outline" id="print">${icon('print')} Print</button><a class="btn btn-ghost" href="/my-bookings.html">My bookings</a></div>`);
    $('#pdf').addEventListener('click', (e) => busy(e.currentTarget, () => SR.ticket.downloadPdf(id, t.pnr)));
    $('#print').addEventListener('click', () => window.print());
  };
})(window.SR);