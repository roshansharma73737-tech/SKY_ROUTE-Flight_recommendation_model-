/* Charts drawn as inline SVG: price line, delay gauge, bar chart. No libraries. */
(function (SR) {
  const { html, raw, money, dateShort } = SR.utils;
  const compact = (v) => (v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : v >= 1000 ? `₹${(v / 1000).toFixed(1)}k` : `₹${Math.round(v)}`);

  // points / forecast: [{ t: milliseconds, y: price }]
  function line({ points, forecast = [], width = 640, height = 250 }) {
    const all = [...points, ...forecast];
    if (!all.length) return html`<p class="muted">No price history yet.</p>`;
    const pad = { l: 56, r: 14, t: 14, b: 28 };
    let x0 = Math.min(...all.map((p) => p.t)), x1 = Math.max(...all.map((p) => p.t)); if (x0 === x1) x1 = x0 + 1;
    let y0 = Math.min(...all.map((p) => p.y)), y1 = Math.max(...all.map((p) => p.y));
    const gap = (y1 - y0) * 0.14 || y1 * 0.06 || 1; y0 -= gap; y1 += gap;
    const X = (t) => pad.l + ((t - x0) / (x1 - x0)) * (width - pad.l - pad.r);
    const Y = (v) => height - pad.b - ((v - y0) / (y1 - y0)) * (height - pad.t - pad.b);
    const d = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('');
    const ticks = [0, 1, 2, 3].map((k) => y0 + ((y1 - y0) * k) / 3);
    const last = points[points.length - 1];
    const area = points.length > 1 ? `${d(points)}L${X(last.t).toFixed(1)} ${Y(y0).toFixed(1)}L${X(points[0].t).toFixed(1)} ${Y(y0).toFixed(1)}Z` : '';
    const fc = forecast.length && last ? d([last, ...forecast]) : '';
    return raw(`<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Fare history and forecast">
      <defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1459f0" stop-opacity=".28"/><stop offset="1" stop-color="#1459f0" stop-opacity="0"/></linearGradient></defs>
      ${ticks.map((v) => `<line class="grid" x1="${pad.l}" x2="${width - pad.r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text x="${pad.l - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${compact(v)}</text>`).join('')}
      <text x="${pad.l}" y="${height - 8}">${dateShort(x0)}</text><text x="${width - pad.r}" y="${height - 8}" text-anchor="end">${dateShort(x1)}</text>
      ${area ? `<path d="${area}" fill="url(#area)"/>` : ''}
      <path d="${d(points)}" fill="none" stroke="#1459f0" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
      ${fc ? `<path d="${fc}" fill="none" stroke="#ff8a1f" stroke-width="2.6" stroke-dasharray="6 6" stroke-linecap="round"/>` : ''}
      ${points.filter((_, i) => i % Math.ceil(points.length / 30) === 0 || i === points.length - 1).map((p) => `<circle cx="${X(p.t).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3" fill="#1459f0"><title>${dateShort(p.t)}: ${money(p.y)}</title></circle>`).join('')}
      ${forecast.map((p) => `<circle cx="${X(p.t).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3" fill="#ff8a1f"><title>Expected ${dateShort(p.t)}: ${money(p.y)}</title></circle>`).join('')}
    </svg>`);
  }

  // value 0..1, level LOW | MEDIUM | HIGH
  function gauge(value, level) {
    const len = Math.PI * 80; const color = { LOW: 'var(--ok)', MEDIUM: 'var(--warn)', HIGH: 'var(--bad)' }[level] || 'var(--primary)';
    return raw(`<svg viewBox="0 0 200 112" width="220" role="img" aria-label="Delay risk ${Math.round(value * 100)} percent">
      <path d="M20 100A80 80 0 0 1 180 100" fill="none" stroke="var(--line)" stroke-width="16" stroke-linecap="round"/>
      <path d="M20 100A80 80 0 0 1 180 100" fill="none" stroke="${color}" stroke-width="16" stroke-linecap="round" stroke-dasharray="${(Math.min(Math.max(value, 0), 1) * len).toFixed(1)} ${len.toFixed(1)}"/></svg>`);
  }

  // data: [{ label, value }]
  function bars(data, { height = 230 } = {}) {
    if (!data.length) return html`<p class="muted">No payments in this period yet.</p>`;
    const w = 620, pad = { l: 8, r: 8, t: 22, b: 26 }, max = Math.max(...data.map((d) => d.value)) || 1;
    const bw = (w - pad.l - pad.r) / data.length;
    return raw(`<svg class="chart" viewBox="0 0 ${w} ${height}" role="img" aria-label="Revenue by day">
      ${data.map((d, i) => { const h = (d.value / max) * (height - pad.t - pad.b); const x = pad.l + i * bw + bw * 0.15;
        return `<rect x="${x.toFixed(1)}" y="${(height - pad.b - h).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${h.toFixed(1)}" rx="5" fill="#1459f0" opacity=".9"><title>${d.label}: ${money(d.value)}</title></rect>
        <text x="${(x + bw * 0.35).toFixed(1)}" y="${(height - pad.b - h - 6).toFixed(1)}" text-anchor="middle">${compact(d.value)}</text>
        <text x="${(x + bw * 0.35).toFixed(1)}" y="${height - 8}" text-anchor="middle">${d.label}</text>`; }).join('')}</svg>`);
  }

  SR.charts = { line, gauge, bars };
})(window.SR);