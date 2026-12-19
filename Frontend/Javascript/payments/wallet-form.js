/* Wallets: pick the wallet you want to pay from */
(function (SR) {
  const { html, mount, icon, toast } = SR.utils;
  let chosen = null;
  SR.payForms.wallet = {
    render(el, method) {
      chosen = null;
      mount(el, html`<div class="stack"><div class="label">Choose a wallet</div>
        <div class="option-grid">${method.options.map((o) => html`<button type="button" class="option" data-code="${o.code}" aria-pressed="false"><span class="logo">${o.name.slice(0, 2).toUpperCase()}</span>${o.name}</button>`)}</div>
        <p class="hint">The amount is taken from your wallet balance. Demo: no money is charged.</p></div>`);
      el.addEventListener('click', (e) => {
        const b = e.target.closest('.option'); if (!b) return; chosen = b.dataset.code;
        el.querySelectorAll('.option').forEach((x) => x.setAttribute('aria-pressed', x.dataset.code === chosen));
      });
    },
    collect() {
      if (!chosen) { toast('Please choose an option first', 'bad'); return null; }
      return { method: 'wallet', option_code: chosen };
    },
  };
})(window.SR);