/* One place that talks to the Express backend: adds the JWT, refreshes it once on 401, normalises errors */
(function (SR) {
  class ApiError extends Error {
    constructor(status, message, details) { super(message); this.status = status; this.details = details || []; }
  }

  async function send(path, { method = 'GET', body, query, auth = true, blob = false } = {}, retry = true) {
    let url = SR.config.API + path;
    if (query) {
      const qs = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') qs.set(k, v); });
      if ([...qs].length) url += (url.includes('?') ? '&' : '?') + qs.toString();
    }
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = auth ? SR.auth.token() : null;
    if (token) headers.Authorization = `Bearer ${token}`;

    let res;
    try { res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch { throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.'); }

    if (res.status === 401 && token && retry && SR.auth.hasRefresh()) {
      if (await SR.auth.refresh()) return send(path, { method, body, query, auth, blob }, false);
      SR.auth.expired();
      throw new ApiError(401, 'Your session has expired. Please log in again.');
    }
    if (blob && res.ok) return res.blob();
    const data = await res.json().catch(() => null);
    if (!res.ok) { const err = new ApiError(res.status, (data && data.error) || `Request failed (${res.status})`, data && data.details); err.data = data; throw err; }
    return data;
  }

  SR.api = {
    ApiError,
    get: (path, query, opts) => send(path, { ...opts, query }),
    post: (path, body, opts) => send(path, { ...opts, method: 'POST', body: body === undefined ? {} : body }),
    put: (path, body, opts) => send(path, { ...opts, method: 'PUT', body }),
    patch: (path, body, opts) => send(path, { ...opts, method: 'PATCH', body }),
    del: (path, opts) => send(path, { ...opts, method: 'DELETE' }),
    blob: (path) => send(path, { blob: true }),
  };
})(window.SR);