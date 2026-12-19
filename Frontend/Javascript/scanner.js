/* Airport staff: check a ticket's QR code (paste the code or use the camera) */
(function (SR) {
  const { $, html, mount, icon, time, alertBox, apiError, busy, toast } = SR.utils;
  const history = [];

  const result = (r) => {
    const kind = r.result === 'VALID' ? ['ok', 'check-circle', 'VALID TICKET'] : r.result === 'ALREADY_USED' ? ['warn', 'alert', 'ALREADY USED'] : ['bad', 'close', 'INVALID TICKET'];
    const t = r.ticket; const pax = t && Array.isArray(t.passengers) ? t.passengers : [];
    mount($('#result'), html`<div class="scan-result ${kind[0]}">${icon(kind[1], 'xl')}<div class="big">${kind[2]}</div>${r.reason ? html`<div>${r.reason}</div>` : ''}
      ${t ? html`<div class="mt-2" style="color:var(--text)"><div class="pnr" style="font-size:1.5rem">${t.pnr}</div><div>${t.airline} ${t.flight_number} · ${t.route} · ${time(t.departure_time)}</div>
        ${pax.length ? html`<div class="mt-1">${pax.map((p) => html`<div><b>${p.name}</b> · seat ${p.seat || '–'}</div>`)}</div>` : t.passengers ? html`<div>${t.passengers} passenger(s)</div>` : ''}</div>` : ''}</div>`);
    history.unshift({ at: new Date(), label: r.result, pnr: t ? t.pnr : '–' });
    mount($('#history'), history.slice(0, 8).map((h) => html`<div class="row between small" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="mono">${h.pnr}</span><span class="chip ${h.label === 'VALID' ? 'chip-ok' : h.label === 'ALREADY_USED' ? 'chip-warn' : 'chip-bad'}">${h.label.replace('_', ' ')}</span></div>`));
  };

  SR.pages['scan-ticket'] = () => {
    const input = $('#token'); let stream = null; let timer = null;
    const token = () => { const t = input.value.trim(); if (!t) { toast('Paste or scan a ticket code first', 'bad'); input.focus(); } return t; };
    const run = (btn, work) => busy(btn, async () => { try { result(await work()); } catch (err) { mount($('#result'), alertBox('bad', apiError(err))); } });
    $('#verify').addEventListener('click', (e) => { const t = token(); if (t) run(e.currentTarget, () => SR.api.get('/tickets/verify', { token: t }, { auth: false })); });
    $('#checkin').addEventListener('click', (e) => { const t = token(); if (t) run(e.currentTarget, () => SR.api.post('/tickets/scan', { token: t })); });
    $('#clear').addEventListener('click', () => { input.value = ''; mount($('#result'), ''); input.focus(); });

    const stop = () => { clearInterval(timer); if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; $('#video-box').classList.add('hide'); };
    $('#camera').addEventListener('click', async () => {
      if (stream) return stop();
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices) return toast('Camera scanning is not supported in this browser. Paste the ticket code instead.', 'bad');
      try {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const video = $('#video'); video.srcObject = stream; await video.play(); $('#video-box').classList.remove('hide');
        timer = setInterval(async () => {
          const found = await detector.detect(video).catch(() => []);
          if (found.length) { input.value = found[0].rawValue; stop(); $('#checkin').click(); }
        }, 400);
      } catch { toast('Could not open the camera. Check the permission and try again.', 'bad'); stop(); }
    });
  };
})(window.SR);