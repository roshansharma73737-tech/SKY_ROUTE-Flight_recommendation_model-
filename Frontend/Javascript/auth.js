/* Session handling and the login, register and password-reset pages */
(function (SR) {
  const { $, html, mount, icon, params, navigate, safeNext, busy, alertBox, apiError, fieldError, clearErrors, toast } = SR.utils;
  const KEY = SR.config.storage.auth;
  let refreshing = null;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const keep = (d) => auth.save({ access_token: d.access_token, refresh_token: d.refresh_token, user: d.user });

  const auth = SR.auth = {
    session: read,
    token: () => (read() || {}).access_token || null,
    user: () => (read() || {}).user || null,
    loggedIn: () => !!auth.token(),
    hasRefresh: () => !!(read() || {}).refresh_token,
    hasRole: (...roles) => { const u = auth.user(); return !!u && roles.includes(u.role); },
    save: (s) => localStorage.setItem(KEY, JSON.stringify(s)),
    clear: () => localStorage.removeItem(KEY),
    loginUrl: (next) => `/login.html?next=${encodeURIComponent(next || window.location.pathname + window.location.search)}`,
    expired() { auth.clear(); navigate(auth.loginUrl()); },
    async login(email, password) { const d = await SR.api.post('/auth/login', { email, password }, { auth: false }); keep(d); return d.user; },
    register: (payload) => SR.api.post('/auth/register', payload, { auth: false }),
    async logout() {
      const s = read(); auth.clear();
      Object.values(SR.config.storage).forEach((k) => sessionStorage.removeItem(k));
      if (s && s.refresh_token) { try { await SR.api.post('/auth/logout', { refresh_token: s.refresh_token }, { auth: false }); } catch { /* already logged out */ } }
    },
    refresh() {
      if (refreshing) return refreshing;
      const s = read(); if (!s || !s.refresh_token) return Promise.resolve(false);
      refreshing = SR.api.post('/auth/refresh', { refresh_token: s.refresh_token }, { auth: false })
        .then((d) => { keep(d); return true; }).catch(() => false).finally(() => { refreshing = null; });
      return refreshing;
    },
  };

  const PASSWORD_OK = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
  function strength(pw) {
    let s = 0; if (pw.length >= 8) s++; if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) s++; if (pw.length >= 12) s++; if (/[^A-Za-z0-9]/.test(pw)) s++;
    return s;
  }
  function bindMeter(input, meter, label) {
    input.addEventListener('input', () => {
      const s = strength(input.value); const bar = meter.firstElementChild;
      bar.style.width = `${s * 25}%`; bar.style.background = ['var(--bad)', 'var(--bad)', 'var(--warn)', 'var(--ok)', 'var(--ok)'][s];
      label.textContent = input.value ? ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][s] : '';
    });
  }
  function bindToggle(btn, input) {
    btn.addEventListener('click', () => { const show = input.type === 'password'; input.type = show ? 'text' : 'password'; btn.setAttribute('aria-pressed', show); });
  }

  SR.pages.login = () => {
    const p = params(); const form = $('#login-form'); const box = $('#form-alert');
    if (auth.loggedIn()) return navigate(safeNext(p.next));
    if (p.registered) mount(box, alertBox('ok', 'Account created. Please log in.'));
    if (p.reset) mount(box, alertBox('ok', 'Password updated. Log in with your new password.'));
    if (p.email) form.email.value = p.email;
    bindToggle($('#toggle-pw'), form.password);
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); clearErrors(form); mount(box, '');
      const email = form.email.value.trim(), password = form.password.value;
      if (!email) return fieldError(form.email, 'Enter your email');
      if (!password) return fieldError(form.password, 'Enter your password');
      try {
        const user = await busy($('button[type=submit]', form), () => auth.login(email, password));
        navigate(p.next ? safeNext(p.next) : user.role === 'admin' ? '/admin/dashboard.html' : '/index.html');
      } catch (err) { mount(box, alertBox('bad', apiError(err))); }
    });
  };

  SR.pages.register = async () => {
    const form = $('#register-form'); const box = $('#form-alert');
    if (auth.loggedIn()) return navigate('/index.html');
    try {
      const { items } = await SR.api.get('/payments/regions', null, { auth: false });
      mount(form.country, items.map((r) => html`<option value="${r.region_code.trim()}">${r.country_name} (${r.currency})</option>`));
    } catch { mount(form.country, html`<option value="IN">India (INR)</option>`); }
    bindMeter(form.password, $('#pw-meter'), $('#pw-label')); bindToggle($('#toggle-pw'), form.password);
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); clearErrors(form); mount(box, '');
      let ok = true; const bad = (i, m) => { fieldError(i, m); ok = false; };
      if (form.full_name.value.trim().length < 2) bad(form.full_name, 'Enter your full name');
      if (!/^\S+@\S+\.\S+$/.test(form.email.value.trim())) bad(form.email, 'Enter a valid email');
      if (form.phone.value && !/^\+?[0-9]{10,14}$/.test(form.phone.value.trim())) bad(form.phone, 'Use 10 to 14 digits, for example 9876543210');
      if (!PASSWORD_OK.test(form.password.value)) bad(form.password, 'At least 8 characters with a letter and a number');
      if (form.password.value !== form.confirm.value) bad(form.confirm, 'Passwords do not match');
      if (!ok) return;
      const payload = { full_name: form.full_name.value.trim(), email: form.email.value.trim(), password: form.password.value, country_code: form.country.value };
      if (form.phone.value.trim()) payload.phone = form.phone.value.trim();
      try {
        await busy($('button[type=submit]', form), () => auth.register(payload));
        navigate(`/login.html?registered=1&email=${encodeURIComponent(payload.email)}`);
      } catch (err) { mount(box, alertBox('bad', apiError(err))); }
    });
  };

  SR.pages['forgot-password'] = () => {
    const p = params(); const form = $('#reset-form'); const box = $('#form-alert');
    if (p.token) form.token.value = p.token;
    bindMeter(form.new_password, $('#pw-meter'), $('#pw-label'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); clearErrors(form); mount(box, '');
      if (!/^[a-f0-9]{64}$/i.test(form.token.value.trim())) return fieldError(form.token, 'Paste the 64-character reset code from your administrator');
      if (!PASSWORD_OK.test(form.new_password.value)) return fieldError(form.new_password, 'At least 8 characters with a letter and a number');
      if (form.new_password.value !== form.confirm.value) return fieldError(form.confirm, 'Passwords do not match');
      try {
        await busy($('button[type=submit]', form), () => SR.api.post('/auth/reset-password', { token: form.token.value.trim(), new_password: form.new_password.value }, { auth: false }));
        navigate('/login.html?reset=1');
      } catch (err) { mount(box, alertBox('bad', apiError(err))); }
    });
  };
})(window.SR);