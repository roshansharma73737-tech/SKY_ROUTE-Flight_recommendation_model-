/* Small helpers used everywhere: DOM, safe HTML, formatting, toast, modal */
(function (SR) {
  const TZ = SR.config.tz;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // html`...` escapes every inserted value, so user text can never become markup.
  class Raw { constructor(s) { this.s = s; } }
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const part = (v) => (v == null || v === false ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(part).join('') : esc(v));
  const html = (s, ...v) => new Raw(s.reduce((out, str, i) => out + str + (i < v.length ? part(v[i]) : ''), ''));
  const raw = (s) => new Raw(String(s));
  const mount = (el, c) => { el.innerHTML = part(c); return el; };   // accepts html``, lists of html``, or plain text
  const icon = (name, cls = '') => new Raw(`<svg class="i ${cls}" aria-hidden="true"><use href="/assets/icons/sprite.svg#${name}"/></svg>`);

  const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  const money = (n) => '₹' + nf.format(Math.round(Number(n) || 0));
  const money2 = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dur = (m) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
  const fmt = (o) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hourCycle: 'h23', ...o });
  const F = {
    time: fmt({ hour: '2-digit', minute: '2-digit' }), hour: fmt({ hour: '2-digit' }),
    short: fmt({ weekday: 'short', day: 'numeric', month: 'short' }), long: fmt({ weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }),
    dt: fmt({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), iso: new Intl.DateTimeFormat('en-CA', { timeZone: TZ }),
  };
  const time = (iso) => F.time.format(new Date(iso));
  const hourOf = (iso) => Number(F.hour.format(new Date(iso)));
  const dateShort = (iso) => F.short.format(new Date(iso));
  const dateLong = (iso) => F.long.format(new Date(iso));
  const dateTime = (iso) => F.dt.format(new Date(iso));
  const todayISO = (offset = 0) => F.iso.format(new Date(Date.now() + offset * 864e5));
  const dayLabel = (ymd) => F.short.format(new Date(`${ymd}T12:00:00+05:30`));

  const params = () => Object.fromEntries(new URLSearchParams(window.location.search));
  const navigate = (url) => window.location.assign(url);
  const safeNext = (n) => (typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') ? n : '/index.html');
  const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const initials = (name) => String(name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const LOGO_COLORS = ['#1459f0', '#7c3aed', '#0f766e', '#c2410c', '#be185d'];
  const airlineLogo = (code) => html`<span class="airline-logo" style="background:${LOGO_COLORS[(code.charCodeAt(0) + code.charCodeAt(1)) % LOGO_COLORS.length]}">${code}</span>`;

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); } catch {
      const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
    }
    toast('Copied to clipboard', 'ok');
  }
  function download(blob, name) {
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  // Disables a button and shows a spinner while an async action runs
  async function busy(btn, work) {
    btn.disabled = true; btn.classList.add('loading');
    try { return await work(); } finally { btn.disabled = false; btn.classList.remove('loading'); }
  }

  function toast(message, type = 'info') {
    let wrap = $('#toasts');
    if (!wrap) { wrap = document.createElement('div'); wrap.id = 'toasts'; wrap.className = 'toast-wrap'; wrap.setAttribute('role', 'status'); document.body.appendChild(wrap); }
    const el = document.createElement('div'); el.className = `toast ${type}`;
    mount(el, html`${icon(type === 'ok' ? 'check-circle' : type === 'bad' ? 'alert' : 'info')}<span>${message}</span>`);
    wrap.appendChild(el); setTimeout(() => el.remove(), 4500);
  }

  function modal({ title, body, actions = [{ label: 'Close', value: null, kind: 'outline' }], wide = false }) {
    let done; const closed = new Promise((r) => { done = r; });
    const ov = document.createElement('div'); ov.className = 'modal-overlay';
    mount(ov, html`<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${title}">
      <div class="modal-head"><h3>${title}</h3><button class="icon-btn" data-x aria-label="Close">${icon('close')}</button></div>
      <div class="modal-body"></div>
      <div class="modal-actions">${actions.map((a, i) => html`<button class="btn btn-${a.kind || 'primary'}" data-i="${i}">${a.label}</button>`)}</div></div>`);
    const bodyEl = $('.modal-body', ov);
    if (body instanceof Raw) bodyEl.innerHTML = body.s; else if (body) bodyEl.appendChild(body);
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    function close(v = null) { ov.remove(); document.removeEventListener('keydown', onKey); done(v); }
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-x]')) close(null); const b = e.target.closest('[data-i]'); if (b) close(actions[+b.dataset.i].value); });
    document.addEventListener('keydown', onKey); document.body.appendChild(ov);
    return { el: ov, body: bodyEl, close, closed };
  }
  const confirm = (message, okLabel = 'Confirm', kind = 'primary') =>
    modal({ title: 'Please confirm', body: html`<p>${message}</p>`, actions: [{ label: 'Cancel', value: false, kind: 'outline' }, { label: okLabel, value: true, kind }] }).closed;

  const alertBox = (type, content) => html`<div class="alert alert-${type}" role="alert">${icon(type === 'ok' ? 'check-circle' : type === 'info' ? 'info' : 'alert')}<div>${content}</div></div>`;
  const apiError = (e) => html`${e.message}${e.details && e.details.length ? html`<ul>${e.details.map((d) => html`<li>${d}</li>`)}</ul>` : ''}`;
  const fieldError = (input, msg) => { const f = input.closest('.field'); if (!f) return; f.classList.toggle('has-error', !!msg); let e = f.querySelector('.error-text'); if (!e) { e = document.createElement('div'); e.className = 'error-text'; f.appendChild(e); } e.textContent = msg || ''; };
  const clearErrors = (form) => form.querySelectorAll('.field.has-error').forEach((f) => { f.classList.remove('has-error'); const e = f.querySelector('.error-text'); if (e) e.textContent = ''; });

  const STEPS = ['Flight', 'Passengers', 'Seats', 'Review', 'Payment'];
  const stepper = (current) => html`<div class="stepper">${STEPS.map((s, i) => html`<div class="step ${i < current ? 'done' : i === current ? 'active' : ''}">${i + 1}. ${s}</div>`)}</div>`;

  SR.utils = { stepper, $, $$, html, raw, mount, esc, icon, money, money2, dur, time, hourOf, dateShort, dateLong, dateTime, todayISO, dayLabel, params, navigate, safeNext,
    debounce, initials, plural, airlineLogo, copy, download, busy, toast, modal, confirm, alertBox, apiError, fieldError, clearErrors, Raw };
})(window.SR);