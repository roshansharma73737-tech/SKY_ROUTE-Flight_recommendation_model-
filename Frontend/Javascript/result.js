/* Search results: sort buttons, filters, ranked flight cards, cheaper-date and nearby-airport suggestions */
(function (SR) {
  const { $, $$, html, mount, icon, money, dur, time, hourOf, dayLabel, params, navigate, plural, airlineLogo, alertBox, apiError, modal } = SR.utils;
  const BUCKETS = [['Early morning', 0, 6], ['Morning', 6, 12], ['Afternoon', 12, 18], ['Evening', 18, 24]];
  const SORTS = [['best', 'Best', 'star'], ['cheapest', 'Cheapest', 'tag'], ['fastest', 'Fastest', 'bolt'], ['fewest_stops', 'Fewest stops', 'plane']];
  let q, chosenSort, data, filters;

  const riskChip = (r) => (r < 0.2 ? html`<span class="chip chip-ok">${icon('shield')} Low delay risk</span>` : r < 0.3 ? html`<span class="chip chip-warn">${icon('clock')} Medium delay risk</span>` : html`<span class="chip chip-bad">${icon('alert')} High delay risk</span>`);

  function card(it) {
    const first = it.legs[0], last = it.legs[it.legs.length - 1], pax = Number(q.passengers);
    return html`<article class="card it-card ${it.recommended ? 'reco' : ''}">
      ${it.recommended ? html`<span class="chip badge-reco reco-flag">${icon('star')} Recommended</span>` : ''}
      <div class="it-airline">${airlineLogo(first.airline_code)}<div><b>${it.airlines.join(' + ')}</b><span class="muted small">${it.legs.map((l) => l.flight_number).join(' · ')}</span></div></div>
      <div><div class="it-times">
        <div class="it-time">${time(it.departure_time)}<small>${first.origin.code} · ${first.origin.city}</small></div>
        <div class="it-line"><div>${dur(it.total_duration_minutes)}</div><div class="bar"></div><div>${it.stops === 0 ? 'Non-stop' : `1 stop via ${it.via[0]} · ${dur(it.layover_minutes)} layover`}</div></div>
        <div class="it-time right">${time(it.arrival_time)}<small>${last.destination.code} · ${last.destination.city}</small></div></div>
        <div class="it-meta">${it.tags.map((t) => html`<span class="chip chip-ok">${t}</span>`)}${riskChip(it.delay_risk)}${it.reasons.map((r) => html`<span class="chip chip-info">${r}</span>`)}</div></div>
      <div class="it-side"><div><div class="it-price">${money(it.price_per_person)}</div><div class="muted xs">per person${pax > 1 ? ` · ${money(it.price_total)} total` : ''}</div></div>
        ${it.seats_left <= 5 ? html`<span class="chip chip-warn">Only ${it.seats_left} left</span>` : ''}
        ${it.bookable ? html`<a class="btn btn-primary" href="/flight-details.html?id=${it.leg_flight_ids[0]}&passengers=${q.passengers}">Select ${icon('arrow-right')}</a>`
        : html`<button class="btn btn-outline" data-legs="${it.id}">View legs</button>`}</div></article>`;
  }

  function showLegs(it) {
    modal({ title: `Connection via ${it.via[0]}`, wide: true, body: html`
      ${SR.utils.alertBox('info', 'A connecting trip is booked one flight at a time. Book each flight below separately.')}
      ${it.legs.map((l, i) => html`<div class="card card-pad mt-2"><div class="row between"><div class="row">${airlineLogo(l.airline_code)}<div><b>Leg ${i + 1}: ${l.origin.code} to ${l.destination.code}</b><div class="muted small">${l.airline} ${l.flight_number} · ${time(l.departure_time)} to ${time(l.arrival_time)} · ${dur(l.duration_minutes)}</div></div></div>
        <div class="right"><b>${money(l.price)}</b><div><a class="btn btn-primary btn-sm mt-1" href="/flight-details.html?id=${l.flight_id}&passengers=${q.passengers}">Select flight</a></div></div></div></div>`)}
      <p class="muted small mt-2">Layover: ${dur(it.layover_minutes)} · Total travel time ${dur(it.total_duration_minutes)}</p>` });
  }

  function visible() {
    return data.itineraries.filter((it) => {
      if (filters.stops === 'nonstop' && it.stops !== 0) return false;
      if (filters.airlines.size && !it.airlines.some((a) => filters.airlines.has(a))) return false;
      if (filters.maxPrice != null && it.price_per_person > filters.maxPrice) return false;
      if (filters.buckets.size) { const h = hourOf(it.departure_time); if (![...filters.buckets].some((i) => h >= BUCKETS[i][1] && h < BUCKETS[i][2])) return false; }
      return true;
    });
  }

  function renderResults() {
    const list = visible(); const box = $('#results');
    $('#count').textContent = `${list.length} of ${data.count} ${data.count === 1 ? 'option' : 'options'}`;
    if (!data.itineraries.length) {
      return mount(box, html`<div class="card empty"><img src="/assets/images/empty.svg" alt=""><h3>No flights found</h3><p class="muted">${data.message || 'Try another date or nearby airports.'}</p><a class="btn btn-primary" href="#alternatives">See alternatives</a></div>`);
    }
    if (!list.length) return mount(box, html`<div class="card empty"><h3>No flights match your filters</h3><button class="btn btn-outline" id="reset-filters">Reset filters</button></div>`);
    mount(box, list.map(card));
  }

  function renderFilters() {
    const prices = data.itineraries.map((i) => i.price_per_person); if (!prices.length) return mount($('#filters'), html`<p class="muted">Filters appear when flights are found.</p>`);
    const min = Math.min(...prices), max = Math.max(...prices); const airlines = [...new Set(data.itineraries.flatMap((i) => i.airlines))].sort();
    if (filters.maxPrice == null || filters.maxPrice > max) filters.maxPrice = max;
    mount($('#filters'), html`<div class="row between"><h3 class="mb-1">Filters</h3><button class="btn btn-ghost btn-sm" id="reset-filters">Reset</button></div>
      <h4>Stops</h4><label class="check"><input type="radio" name="stops" value="any" ${filters.stops === 'any' ? 'checked' : ''}> Any</label><label class="check"><input type="radio" name="stops" value="nonstop" ${filters.stops === 'nonstop' ? 'checked' : ''}> Non-stop only</label>
      <h4>Airlines</h4>${airlines.map((a) => html`<label class="check"><input type="checkbox" data-airline="${a}" ${filters.airlines.has(a) ? 'checked' : ''}> ${a}</label>`)}
      <h4>Departure time</h4>${BUCKETS.map((b, i) => html`<label class="check"><input type="checkbox" data-bucket="${i}" ${filters.buckets.has(i) ? 'checked' : ''}> ${b[0]} <span class="muted xs">${String(b[1]).padStart(2, '0')}–${String(b[2]).padStart(2, '0')}</span></label>`)}
      <h4>Max price: <span id="price-label">${money(filters.maxPrice)}</span></h4><input type="range" id="price-range" min="${min}" max="${max}" step="50" value="${filters.maxPrice}">`);
  }

  function renderHeader() {
    const s = data.price_summary;
    mount($('#summary'), html`<div><b>${plural(data.count, 'option')}</b> <span class="muted">· ${data.direct_count} non-stop${data.connecting_count ? `, ${data.connecting_count} with a stop` : ''}</span>
      ${s ? html`<div class="muted small">Fares from <b>${money(s.lowest)}</b> · typical ${money(s.median)} · up to ${money(s.highest)}</div>` : ''}</div>
      ${data.personalization && data.personalization.applied ? html`<span class="chip chip-info" title="Weights tuned to your searches">${icon('star')} Ranked for you</span>` : ''}`);
    $$('#sortbar button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.sort === data.query.sort));
  }

  async function load() {
    mount($('#results'), html`${[1, 2, 3, 4].map(() => html`<div class="skeleton sk-card"></div>`)}`);
    try {
      data = await SR.api.get('/flights/search', { origin: q.origin, destination: q.destination, date: q.date, passengers: q.passengers, sort: chosenSort });
      renderHeader(); renderFilters(); renderResults();
    } catch (err) { mount($('#results'), html`${alertBox('bad', apiError(err))}<button class="btn btn-outline mt-2" id="retry">${icon('refresh')} Try again</button>`); }
  }

  async function loadAlternatives() {
    const box = $('#alternatives');
    try {
      const a = await SR.api.get('/recommend/alternatives', { origin: q.origin, destination: q.destination, date: q.date, passengers: q.passengers });
      const link = (o, d, day) => `/search-results.html?origin=${o}&destination=${d}&date=${day}&passengers=${q.passengers}`;
      if (!a.date_alternatives.length && !a.airport_alternatives.length) return;
      mount(box, html`<h2 class="mt-3">Cheaper alternatives</h2>
        ${a.date_alternatives.length ? html`<h4 class="mt-1">Nearby dates</h4><div class="date-strip">${a.date_alternatives.map((d) => html`<a class="date-pill" href="${link(q.origin, q.destination, d.date)}"><b>${dayLabel(d.date)}</b><span>${money(d.cheapest_price)}</span><br><span class="save">Save ${money(d.saving)}</span>${d.has_direct ? html` <span class="chip chip-ok xs">Non-stop</span>` : ''}</a>`)}</div>` : ''}
        ${a.airport_alternatives.length ? html`<h4 class="mt-2">Nearby airports</h4><div class="grid grid-2">${a.airport_alternatives.map((x) => html`<a class="card card-pad" style="color:inherit" href="${link(x.origin, x.destination, q.date)}"><div class="row between"><b>${x.origin} ${icon('arrow-right')} ${x.destination}</b><span class="chip chip-ok">Save ${money(x.saving)}</span></div><div class="muted small mt-1">${x.note}</div><div class="mt-1">From <b>${money(x.cheapest_price)}</b></div></a>`)}</div>` : ''}`);
    } catch { /* alternatives are optional */ }
  }

  SR.pages['search-results'] = async () => {
    const p = params();
    if (!p.origin || !p.destination || !p.date) return navigate('/index.html');
    q = { origin: p.origin.toUpperCase(), destination: p.destination.toUpperCase(), date: p.date, passengers: Math.min(9, Math.max(1, Number(p.passengers) || 1)) };
    chosenSort = ['best', 'cheapest', 'fastest', 'fewest_stops'].includes(p.sort) ? p.sort : undefined;
    filters = { stops: 'any', airlines: new Set(), maxPrice: null, buckets: new Set() };
    SR.state.search.set(q);
    await SR.airports.load(); SR.search.bindForm($('#search-form'), q);
    mount($('#heading'), html`<h1>${SR.airports.city(q.origin)} ${icon('arrow-right')} ${SR.airports.city(q.destination)}</h1><p>${dayLabel(q.date)} · ${plural(q.passengers, 'passenger')}</p>`);
    mount($('#sortbar'), SORTS.map(([k, label, ic]) => html`<button data-sort="${k}" aria-pressed="false">${icon(ic)} ${label}</button>`));

    $('#sortbar').addEventListener('click', (e) => {
      const b = e.target.closest('[data-sort]'); if (!b) return;
      chosenSort = b.dataset.sort; const u = new URL(window.location); u.searchParams.set('sort', chosenSort); history.replaceState(null, '', u); load();
    });
    const filtersEl = $('#filters');
    filtersEl.addEventListener('change', (e) => {
      const t = e.target;
      if (t.name === 'stops') filters.stops = t.value;
      else if (t.dataset.airline) t.checked ? filters.airlines.add(t.dataset.airline) : filters.airlines.delete(t.dataset.airline);
      else if (t.dataset.bucket) t.checked ? filters.buckets.add(Number(t.dataset.bucket)) : filters.buckets.delete(Number(t.dataset.bucket));
      renderResults();
    });
    filtersEl.addEventListener('input', (e) => { if (e.target.id === 'price-range') { filters.maxPrice = Number(e.target.value); $('#price-label').textContent = money(filters.maxPrice); renderResults(); } });
    document.addEventListener('click', (e) => {
      if (e.target.closest('#reset-filters')) { filters = { stops: 'any', airlines: new Set(), maxPrice: null, buckets: new Set() }; renderFilters(); renderResults(); }
      if (e.target.closest('#retry')) load();
      const lb = e.target.closest('[data-legs]'); if (lb) showLegs(data.itineraries.find((i) => i.id === lb.dataset.legs));
    });
    $('#filters-toggle').addEventListener('click', () => $('.filters-card').classList.toggle('open'));
    await load(); loadAlternatives();
  };
})(window.SR);