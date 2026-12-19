/* Page protection: body[data-require] = login | admin | staff */
(function (SR) {
  SR.guard = {
    apply(requirement) {
      const { navigate, mount, alertBox, html } = SR.utils;
      if (!requirement) return true;
      if (!SR.auth.loggedIn()) { navigate(SR.auth.loginUrl()); return false; }
      const roles = { admin: ['admin'], staff: ['gate_staff', 'admin'] }[requirement];
      if (roles && !SR.auth.hasRole(...roles)) {
        mount(SR.utils.$('#main'), html`<div class="container page">${alertBox('bad', html`<b>Access denied.</b> This page is only for ${requirement === 'admin' ? 'administrators' : 'airport staff'}. <a href="/index.html">Go to the home page</a>.`)}</div>`);
        return false;
      }
      return true;
    },
  };
})(window.SR);