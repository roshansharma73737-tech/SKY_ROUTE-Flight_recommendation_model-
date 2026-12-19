/* Credit / debit card: live formatting, network detection and checks before anything is sent */
(function (SR) {
  const { $, html, mount, icon, fieldError, clearErrors } = SR.utils;
  const NETWORKS = [['rupay', /^(508|60|65|81|82)/], ['visa', /^4/], ['mastercard', /^(5[1-5]|2[2-7])/]];
  const network = (d) => (NETWORKS.find(([, re]) => re.test(d)) || [])[0] || null;
  const luhn = (d) => { let sum = 0, dbl = false; for (let i = d.length - 1; i >= 0; i -= 1) { let n = Number(d[i]); if (dbl) { n *= 2; if (n > 9) n -= 9; } sum += n; dbl = !dbl; } return sum % 10 === 0; };
  let root, allowed = [];

  SR.payForms.card = {
    render(el, method) {
      root = el; allowed = (method.config && method.config.networks) || [];
      mount(el, html`<div class="stack">
        <div class="field"><label for="cc-number">Card number</label><div class="input-icon">${icon('card')}<input class="input mono" id="cc-number" inputmode="numeric" autocomplete="cc-number" maxlength="19" placeholder="1234 5678 9012 3456"><span class="toggle net-badge" id="cc-net" style="visibility:hidden">CARD</span></div></div>
        <div class="field"><label for="cc-name">Name on card</label><input class="input" id="cc-name" autocomplete="cc-name" placeholder="As printed on the card"></div>
        <div class="form-grid"><div class="field"><label for="cc-exp">Expiry (MM/YY)</label><input class="input mono" id="cc-exp" inputmode="numeric" autocomplete="cc-exp" maxlength="5" placeholder="MM/YY"></div>
          <div class="field"><label for="cc-cvv">CVV</label><input class="input mono" id="cc-cvv" type="password" inputmode="numeric" autocomplete="cc-csc" maxlength="3" placeholder="•••"></div></div>
        <div class="row"><span class="small muted">We accept</span>${allowed.map((n) => html`<span class="net-badge ${n}">${n.toUpperCase()}</span>`)}</div>
        <p class="hint">Demo: use 4111 1111 1111 1111, any future expiry and any 3 digits. No money is charged and your card details are never stored.</p></div>`);
      $('#cc-number', el).addEventListener('input', (e) => {
        const d = e.target.value.replace(/\D/g, '').slice(0, 16); e.target.value = d.replace(/(.{4})/g, '$1 ').trim();
        const net = network(d); const badge = $('#cc-net', el); badge.style.visibility = net ? 'visible' : 'hidden'; badge.textContent = (net || '').toUpperCase(); badge.className = `toggle net-badge ${net || ''}`;
      });
      $('#cc-exp', el).addEventListener('input', (e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 4); e.target.value = d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d; });
      $('#cc-cvv', el).addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 3); });
    },
    collect() {
      clearErrors(root); let bad = null;
      const fail = (sel, msg) => { const i = $(sel, root); fieldError(i, msg); bad = bad || i; };
      const digits = $('#cc-number', root).value.replace(/\D/g, ''); const net = network(digits);
      if (digits.length !== 16 || !luhn(digits)) fail('#cc-number', 'Enter a valid 16-digit card number');
      else if (!net) fail('#cc-number', 'This card network is not recognised');
      else if (allowed.length && !allowed.includes(net)) fail('#cc-number', `${net.toUpperCase()} cards are not accepted here`);
      const name = $('#cc-name', root).value.trim(); if (name.length < 2) fail('#cc-name', 'Enter the name on the card');
      const m = /^(\d{2})\/(\d{2})$/.exec($('#cc-exp', root).value); const now = new Date();
      if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) fail('#cc-exp', 'Use the format MM/YY');
      else if (2000 + Number(m[2]) < now.getFullYear() || (2000 + Number(m[2]) === now.getFullYear() && Number(m[1]) < now.getMonth() + 1)) fail('#cc-exp', 'This card has expired');
      if (!/^\d{3}$/.test($('#cc-cvv', root).value)) fail('#cc-cvv', 'Enter the 3-digit CVV');
      if (bad) { bad.focus(); return null; }
      return { method: 'card', card: { number: digits, name, expiry_month: Number(m[1]), expiry_year: 2000 + Number(m[2]), cvv: $('#cc-cvv', root).value } };
    },
  };
})(window.SR);