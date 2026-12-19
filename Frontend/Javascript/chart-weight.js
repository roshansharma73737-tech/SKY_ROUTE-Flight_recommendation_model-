/* AI assistant chat: a floating button on every page, and a full page at /assistant.html */
(function (SR) {
  const { $, html, mount, icon } = SR.utils;
  const KEY = SR.config.storage.chat;
  const STARTERS = ['Cheapest flight from Ahmedabad to Delhi', 'How do I book a flight?', 'Which payment methods do you accept?', 'How do I cancel my ticket?'];
  const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || []; } catch { return []; } };
  const save = (m) => sessionStorage.setItem(KEY, JSON.stringify(m.slice(-40)));

  function panel(inline) {
    const root = document.createElement('section'); root.className = `chat-panel ${inline ? 'inline' : ''}`; root.setAttribute('aria-label', 'AI assistant');
    let msgs = load();
    if (!msgs.length) msgs = [{ role: 'bot', text: "Hi! I'm the SkyRoute assistant. Ask me about booking, payments, tickets and refunds, or look up a fare, for example: cheapest flight from Mumbai to Bengaluru.", suggestions: STARTERS }];
    mount(root, html`<div class="chat-head"><div class="row" style="gap:8px">${icon('chat')}<b>SkyRoute assistant</b></div>${inline ? '' : html`<button class="icon-btn" style="color:#fff" data-close aria-label="Close chat">${icon('close')}</button>`}</div>
      <div class="chat-body" data-body aria-live="polite"></div>
      <form class="chat-form" data-form><input class="input" name="q" placeholder="Type your question…" autocomplete="off" maxlength="300" aria-label="Your message"><button class="btn btn-primary" type="submit" aria-label="Send">${icon('send')}</button></form>`);
    const body = $('[data-body]', root);
    const draw = (typing) => {
      mount(body, html`${msgs.map((m, i) => html`<div class="msg ${m.role}">${m.text}</div>${m.suggestions && i === msgs.length - 1 && !typing ? html`<div class="chat-chips">${m.suggestions.map((s) => html`<button type="button" data-q="${s.replace(/\?$/, '')}">${s}</button>`)}</div>` : ''}`)}
        ${typing ? html`<div class="msg bot"><span class="typing"><i></i><i></i><i></i></span></div>` : ''}`);
      body.scrollTop = body.scrollHeight;
    };
    async function send(text) {
      text = text.trim(); if (!text) return;
      msgs.push({ role: 'user', text }); draw(true); save(msgs);
      try { const r = await SR.api.post('/assistant/ask', { message: text }); msgs.push({ role: 'bot', text: r.reply, suggestions: r.suggestions }); }
      catch (err) { msgs.push({ role: 'bot', text: err.status === 429 ? 'You are sending messages very quickly. Please wait a moment.' : 'Sorry, I cannot answer right now. Please try again in a minute.' }); }
      save(msgs); draw(false);
    }
    $('[data-form]', root).addEventListener('submit', (e) => { e.preventDefault(); const i = e.currentTarget.q; const t = i.value; i.value = ''; send(t); });
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) send(b.dataset.q); });
    draw(false);
    return { root, input: $('input', root) };
  }

  SR.chat = {
    mount() {
      const fab = document.createElement('button'); fab.className = 'chat-fab'; fab.setAttribute('aria-label', 'Open AI assistant'); fab.setAttribute('aria-expanded', 'false'); mount(fab, icon('chat'));
      let open = null;
      const toggle = () => {
        if (open) { open.root.remove(); open = null; fab.setAttribute('aria-expanded', 'false'); mount(fab, icon('chat')); return; }
        open = panel(false); document.body.appendChild(open.root); fab.setAttribute('aria-expanded', 'true'); mount(fab, icon('close')); open.input.focus();
        $('[data-close]', open.root).addEventListener('click', toggle);
      };
      fab.addEventListener('click', toggle); document.body.appendChild(fab);
    },
  };
  SR.pages.assistant = () => { const p = panel(true); $('#assistant-root').appendChild(p.root); };
})(window.SR);