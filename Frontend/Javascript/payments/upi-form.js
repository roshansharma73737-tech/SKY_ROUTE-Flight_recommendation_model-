/* UPI: pick an app (optional) and enter the UPI ID */
(function (SR) {
  const { $, html, mount, icon, fieldError, clearErrors } = SR.utils;
  const DEFAULT = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
  let root, chosen = null, pattern = DEFAULT;
  SR.payForms.upi = {
    render(el, method) {
      root = el; chosen = null;
      try { pattern = method.config && method.config.vpa_regex ? new RegExp(method.config.vpa_regex) : DEFAULT; } catch { pattern = DEFAULT; }
      mount(el, html`<div class="stack"><div><div class="label mb-1">Pay with your UPI app (optional)</div>
        <div class="option-grid">${method.options.map((o) => html`<button type="button" class="option" data-code="${o.code}" aria-pressed="false"><span class="logo">${o.name.slice(0, 2).toUpperCase()}</span>${o.name}</button>`)}</div></div>
        <div class="field"><label for="upi-id">UPI ID</label><div class="input-icon">${icon('upi')}<input class="input" id="upi-id" autocomplete="off" placeholder="name@bank" inputmode="email"></div><div class="hint">For example rahul@okhdfc. You will approve the request in your UPI app.</div></div>
        <p class="hint">Demo: any valid-looking UPI ID works. No money is charged.</p></div>`);
      el.addEventListener('click', (e) => {
        const b = e.target.closest('.option'); if (!b) return;
        chosen = chosen === b.dataset.code ? null : b.dataset.code;
        el.querySelectorAll('.option').forEach((x) => x.setAttribute('aria-pressed', x.dataset.code === chosen));
      });
    },
    collect() {
      clearErrors(root); const input = $('#upi-id', root); const vpa = input.value.trim();
      if (!pattern.test(vpa)) { fieldError(input, 'Enter a valid UPI ID, for example name@bank'); input.focus(); return null; }
      return { method: 'upi', ...(chosen ? { option_code: chosen } : {}), upi: { vpa } };
    },
  };
})(window.SR);