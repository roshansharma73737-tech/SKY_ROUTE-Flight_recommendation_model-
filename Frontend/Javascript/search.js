/* Airports list, the search form (home page and results page), popular routes and offers */
(function (SR) {
  const { $, html, mount, icon, money, params, navigate, todayISO, toast, copy, dateShort } = SR.utils;
  const KEY = SR.config.storage.airports;

  const airports = SR.airports = {
    list: [],
    async load() {
      if (airports.list.length) return airports.list;
      try { const c = JSON.parse(sessionStorage.getItem(KEY)); if (c && c.length) return (airports.list = c); } catch { /* reload below */ }
      const { items } = await SR.api.get('/flights/airports', null, { auth: false });
      sessionStorage.setItem(KEY, JSON.stringify(items));
      return (airports.list = items);
    },
    city: (code) => (airports.list.find((a) => a.code === code) || {}).city || code,
    fill(select, selected) {
      mount(select, html`${airports.list.map((a) => html`<option value="${a.code}" ${a.code === selected ? 'selected' : ''}>${a.city} (${a.code})</option>`)}`);
    },
  };

  function bindForm(form, init = {}) {
    airports.fill(form.origin, init.origin || 'AMD'); airports.fill(form.destination, init.destination || 'DEL');
    mount(form.passengers, [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => html`<option value="${n}">${n} ${n === 1 ? 'passenger' : 'passengers'}</option>`));
    form.date.min = todayISO(0); form.date.max = todayISO(365);
    form.date.value = init.date && init.date >= todayISO(0) ? init.date : todayISO(7);
    form.passengers.value = init.passengers || 1;
    $('.swap-btn', form).addEventListener('click', () => { const t = form.origin.value; form.origin.value = form.destination.value; form.destination.value = t; });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (form.origin.value === form.destination.value) return toast('Choose two different airports', 'bad');
      if (!form.date.value || form.date.value < todayISO(0)) return toast('Pick a travel date from today onwards', 'bad');
      navigate(`/search-results.html?origin=${form.origin.value}&destination=${form.destination.value}&date=${form.date.value}&passengers=${form.passengers.value}`);
    });
  }
  SR.search = { bindForm };

  const POPULAR = [['DEL', 'BOM'], ['BOM', 'BLR'], ['BLR', 'HYD'], ['AMD', 'DEL'], ['MAA', 'CCU'], ['DEL', 'GOI'], ['BLR', 'COK'], ['PNQ', 'DEL']];

  async function offers(container) {
    const { items } = await SR.api.get('/offers', null, { auth: false });
    mount(container, items.length ? items.map((o) => html`<div class="card card-pad offer-card stack">
      <div class="row between"><span class="code-box">${icon('tag')} ${o.code}</span><span class="chip chip-info">${o.discount_type === 'percent' ? `${Number(o.discount_value)}% off` : `${money(o.discount_value)} off`}</span></div>
      <p class="mb-1">${o.description}</p>
      <div class="muted small">Minimum fare ${money(o.min_amount)}${o.max_discount ? ` · up to ${money(o.max_discount)} off` : ''} · valid till ${dateShort(o.valid_to)}</div>
      <button class="btn btn-outline btn-sm" data-copy="${o.code}">${icon('copy')} Copy code</button></div>`) : html`<p class="muted">No offers right now. Check back soon.</p>`);
    container.addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b) copy(b.dataset.copy); });
  }

  SR.pages.home = async () => {
    await airports.load();
    bindForm($('#search-form'), SR.state.search.get());
    const day = todayISO(7);
    mount($('#popular'), POPULAR.map(([o, d]) => html`<a class="route-card" href="/search-results.html?origin=${o}&destination=${d}&date=${day}&passengers=1">
      <div class="codes">${o} ${icon('arrow-right')} ${d}</div><div class="small" style="opacity:.9">${airports.city(o)} to ${airports.city(d)}</div>
      <div class="from">Cheapest on ${dateShort(`${day}T12:00:00+05:30`)}</div><div class="price" data-price="${o}-${d}">Checking…</div>${icon('plane', 'plane-bg rot90')}</a>`));
    POPULAR.forEach(async ([o, d]) => {
      const el = $(`[data-price="${o}-${d}"]`);
      try { const r = await SR.api.get('/recommend/cheapest', { origin: o, destination: d, date: day, limit: 1 }); el.textContent = r.itineraries.length ? `from ${money(r.itineraries[0].price_per_person)}` : 'See flights'; }
      catch { el.textContent = 'See flights'; }
    });
    offers($('#offers-strip')).catch(() => mount($('#offers-strip'), ''));
  };

  SR.pages.offers = () => offers($('#offers-list'));
})(window.SR);