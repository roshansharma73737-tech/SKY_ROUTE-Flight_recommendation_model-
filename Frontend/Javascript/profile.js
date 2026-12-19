/* Profile page: details, saved passengers, password, recent logins */
(function (SR) {
  const { $, $$, html, mount, icon, params, navigate, alertBox, apiError, busy, fieldError, clearErrors, toast, confirm, dateTime } = SR.utils;
  const TABS = [['profile', 'Profile', 'user'], ['passengers', 'Saved passengers', 'users'], ['security', 'Password', 'lock'], ['activity', 'Login activity', 'clock']];
  const PW = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

  const views = {
    async profile(box) {
      const { user } = await SR.api.get('/users/me'); const { items } = await SR.api.get('/payments/regions', null, { auth: false });
      mount(box, html`<form id="p-form" class="card card-pad" novalidate><div id="p-alert"></div><div class="form-grid mt-1"><div class="field"><label>Full name</label><input class="input" name="full_name" value="${user.full_name}"></div>
        <div class="field"><label>Email</label><input class="input" value="${user.email}" disabled></div><div class="field"><label>Phone</label><input class="input" name="phone" value="${user.phone || ''}" placeholder="9876543210"></div>
        <div class="field"><label>Country (decides payment methods)</label><select class="select" name="country_code">${items.map((r) => html`<option value="${r.region_code.trim()}" ${r.region_code.trim() === user.country_code ? 'selected' : ''}>${r.country_name} (${r.currency})</option>`)}</select></div></div>
        <div class="row mt-2"><button class="btn btn-primary" type="submit">Save changes</button><span class="chip">${user.role}</span></div></form>`);
      $('#p-form').addEventListener('submit', async (e) => {
        e.preventDefault(); const f = e.currentTarget; clearErrors(f); mount($('#p-alert'), '');
        if (f.full_name.value.trim().length < 2) return fieldError(f.full_name, 'Enter your name');
        if (f.phone.value && !/^\+?[0-9]{10,14}$/.test(f.phone.value.trim())) return fieldError(f.phone, 'Use 10 to 14 digits');
        const body = { full_name: f.full_name.value.trim(), country_code: f.country_code.value }; if (f.phone.value.trim()) body.phone = f.phone.value.trim();
        try { const r = await busy($('button[type=submit]', f), () => SR.api.put('/users/me', body)); const s = SR.auth.session(); SR.auth.save({ ...s, user: r.user }); toast('Profile saved', 'ok'); navigate('/profile.html'); }
        catch (err) { mount($('#p-alert'), alertBox('bad', apiError(err))); }
      });
    },
    async passengers(box) {
      const draw = async () => {
        const { items } = await SR.api.get('/users/me/passengers');
        mount(box, html`<div class="card card-pad"><h3>Saved passengers</h3><p class="muted small">Save frequent travellers to fill the booking form in one click.</p>
          ${items.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Gender</th><th>Date of birth</th><th>ID</th><th></th></tr></thead><tbody>${items.map((p) => html`<tr><td><b>${p.full_name}</b></td><td>${p.gender || '–'}</td><td>${p.dob || '–'}</td><td>${p.id_type ? `${p.id_type} ${p.id_number_masked}` : '–'}</td><td class="right"><button class="btn btn-danger btn-sm" data-del="${p.id}">${icon('trash')} Remove</button></td></tr>`)}</tbody></table></div>` : html`<p class="muted">No saved passengers yet.</p>`}</div>
          <form id="add-form" class="card card-pad mt-2" novalidate><h3>Add a passenger</h3><div id="add-alert"></div><div class="form-grid"><div class="field"><label>Full name</label><input class="input" name="full_name"></div>
          <div class="field"><label>Gender</label><select class="select" name="gender"><option value="">Select</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select></div>
          <div class="field"><label>Date of birth</label><input class="input" type="date" name="dob" max="${SR.utils.todayISO(0)}"></div>
          <div class="field"><label>ID type (optional)</label><select class="select" name="id_type"><option value="">None</option><option value="aadhaar">Aadhaar</option><option value="passport">Passport</option><option value="driving_licence">Driving licence</option><option value="voter_id">Voter ID</option><option value="pan">PAN</option></select></div>
          <div class="field full"><label>ID number (only the last 4 characters are kept)</label><input class="input" name="id_number"></div></div><button class="btn btn-primary mt-2" type="submit">${icon('plus')} Save passenger</button></form>`);
        $('#add-form').addEventListener('submit', async (e) => {
          e.preventDefault(); const f = e.currentTarget; clearErrors(f); mount($('#add-alert'), '');
          if (f.full_name.value.trim().length < 2) return fieldError(f.full_name, 'Enter the full name');
          const body = { full_name: f.full_name.value.trim() }; ['gender', 'dob', 'id_type', 'id_number'].forEach((k) => { if (f[k].value.trim()) body[k] = f[k].value.trim(); });
          if (body.id_type && !body.id_number) return fieldError(f.id_number, 'Enter the ID number');
          try { await busy($('button[type=submit]', f), () => SR.api.post('/users/me/passengers', body)); toast('Passenger saved', 'ok'); draw(); }
          catch (err) { mount($('#add-alert'), alertBox('bad', apiError(err))); }
        });
      };
      box.addEventListener('click', async (e) => {
        const d = e.target.closest('[data-del]'); if (!d || !(await confirm('Remove this saved passenger?', 'Remove', 'danger'))) return;
        try { await SR.api.del(`/users/me/passengers/${d.dataset.del}`); toast('Removed', 'ok'); draw(); } catch (err) { toast(err.message, 'bad'); }
      });
      await draw();
    },
    async security(box) {
      mount(box, html`<form id="pw-form" class="card card-pad" style="max-width:520px" novalidate><h3>Change password</h3><p class="muted small">You will be logged out on all devices after changing it.</p><div id="pw-alert"></div>
        <div class="stack mt-1"><div class="field"><label>Current password</label><input class="input" type="password" name="current" autocomplete="current-password"></div>
        <div class="field"><label>New password</label><input class="input" type="password" name="next" autocomplete="new-password"><div class="hint">At least 8 characters with a letter and a number.</div></div>
        <div class="field"><label>Confirm new password</label><input class="input" type="password" name="confirm" autocomplete="new-password"></div></div><button class="btn btn-primary mt-2" type="submit">Update password</button></form>`);
      $('#pw-form').addEventListener('submit', async (e) => {
        e.preventDefault(); const f = e.currentTarget; clearErrors(f); mount($('#pw-alert'), '');
        if (!f.current.value) return fieldError(f.current, 'Enter your current password');
        if (!PW.test(f.next.value)) return fieldError(f.next, 'At least 8 characters with a letter and a number');
        if (f.next.value !== f.confirm.value) return fieldError(f.confirm, 'Passwords do not match');
        try { await busy($('button[type=submit]', f), () => SR.api.put('/users/me/password', { current_password: f.current.value, new_password: f.next.value })); SR.auth.clear(); toast('Password changed. Please log in again.', 'ok'); setTimeout(() => navigate('/login.html'), 900); }
        catch (err) { mount($('#pw-alert'), alertBox('bad', apiError(err))); }
      });
    },
    async activity(box) {
      const { items } = await SR.api.get('/users/me/login-history');
      mount(box, html`<div class="card card-pad"><h3>Recent login activity</h3><p class="muted small">If you see something you do not recognise, change your password.</p>
        <div class="table-wrap"><table class="table"><thead><tr><th>When</th><th>Result</th><th>IP address</th><th>Device</th></tr></thead><tbody>${items.map((l) => html`<tr><td>${dateTime(l.created_at)}</td><td><span class="chip ${l.success ? 'chip-ok' : 'chip-bad'}">${l.success ? 'Signed in' : (l.failure_reason || 'Failed').replace('_', ' ')}</span></td><td class="mono">${l.ip_address || '–'}</td><td class="small muted">${(l.user_agent || '').slice(0, 60)}</td></tr>`)}</tbody></table></div></div>`);
    },
  };

  SR.pages.profile = async () => {
    const user = SR.auth.user();
    mount($('#who'), html`<div class="row"><span class="avatar" style="width:56px;height:56px;font-size:1.2rem">${SR.utils.initials(user.full_name)}</span><div><h1 style="margin:0">${user.full_name}</h1><span class="muted">${user.email}</span></div></div>`);
    mount($('#tabs'), TABS.map(([k, l, ic]) => html`<button class="tab" role="tab" data-v="${k}" aria-selected="false">${icon(ic)} ${l}</button>`));
    const show = async (k) => {
      $$('.tab').forEach((t) => t.setAttribute('aria-selected', t.dataset.v === k)); const box = $('#view'); const fresh = box.cloneNode(false); box.replaceWith(fresh);
      mount(fresh, html`<div class="skeleton sk-card"></div>`);
      try { await views[k](fresh); } catch (err) { mount(fresh, alertBox('bad', apiError(err))); }
    };
    $('#tabs').addEventListener('click', (e) => { const t = e.target.closest('.tab'); if (t) { history.replaceState(null, '', `#${t.dataset.v}`); show(t.dataset.v); } });
    await show(TABS.some(([k]) => k === window.location.hash.slice(1)) ? window.location.hash.slice(1) : 'profile');
  };
})(window.SR);