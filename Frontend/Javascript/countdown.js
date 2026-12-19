/* Seat-hold timer. SR.countdown.start(element, expiresAtISO, onExpire) returns a stop function. */
(function (SR) {
  const { html, icon, mount } = SR.utils;
  SR.countdown = {
    start(el, iso, onExpire) {
      const end = new Date(iso).getTime(); let timer; let fired = false;
      const tick = () => {
        const left = Math.max(0, Math.round((end - Date.now()) / 1000));
        mount(el, html`${icon('clock')}<span>${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}</span>`);
        el.classList.toggle('warn', left <= 120);
        if (left <= 0 && !fired) { fired = true; clearInterval(timer); if (onExpire) onExpire(); }
      };
      tick(); timer = setInterval(tick, 1000);
      return () => clearInterval(timer);
    },
  };
})(window.SR);