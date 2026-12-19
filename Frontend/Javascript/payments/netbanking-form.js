/* Net banking: pick the bank you have an account with */
(function (SR) {
  const { html, mount, icon, toast } = SR.utils;
  let chosen = null;
  SR.payForms.netbanking = {
    render(el, method) {
      chosen = null;
      mount(el, html`<div class="stack"><div class="label">Choose your bank</div>
        <div class="option-grid">${method.options.map((o) => html`<button type="button" class="option" data-code="${o.code}" aria-pressed="false"><span class="logo">${o.name.slice(0, 2).toUpperCase()}</span>${o.name}</button>`)}</div>
        <p class="hint">You will be taken to your bank to approve the payment. Demo: no money is charged.</p></div>`);
      el.addEventListener('click', (e) => {
        const b = e.target.closest('.option'); if (!b) return; chosen = b.dataset.code;
        el.querySelectorAll('.option').forEach((x) => x.setAttribute('aria-pressed', x.dataset.code === chosen));
      });
    },
    collect() {
      if (!chosen) { toast('Please choose an option first', 'bad'); return null; }
      return { method: 'netbanking', option_code: chosen };
    },
  };
})(window.SR);