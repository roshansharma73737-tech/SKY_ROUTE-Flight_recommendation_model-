const { recommender } = require('../configure/env');
const { HttpError } = require('../middleware/error_handler');
const logger = require('../untils/logger');

// Calls the internal FastAPI service. The browser never talks to it directly.
async function call(pathname, { method = 'GET', query: params, body, user } = {}) {
  const url = new URL(pathname, recommender.url);
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  });

  const headers = { 'X-Internal-Key': recommender.key, Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (user) {
    headers['X-User-Id'] = String(user.id);
    headers['X-User-Role'] = user.role;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), recommender.timeoutMs);
  let response;
  try {
    response = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: controller.signal });
  } catch (err) {
    logger.error('Recommendation service unreachable:', err.message);
    throw new HttpError(503, 'Recommendation service is unavailable right now');
  } finally {
    clearTimeout(timer);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data && (data.detail || data.error);
    throw new HttpError(response.status >= 500 ? 502 : response.status, typeof detail === 'string' ? detail : 'Recommendation service error');
  }
  return data;
}

module.exports = {
  searchFlights: (params, user) => call('/flights/search', { query: params, user }),
  getFlight: (id, user) => call(`/flights/${id}`, { user }),
  priceTrend: (id, user) => call(`/flights/${id}/price-trend`, { user }),
  delayRisk: (id, user) => call(`/flights/${id}/delay-risk`, { user }),
  priceAdvice: (id, user) => call(`/prices/${id}/advice`, { user }),
  recommend: (kind, params, user) => call(`/recommendations/${kind}`, { query: params, user }),
  alternatives: (params, user) => call('/recommendations/alternatives', { query: params, user }),
  askAssistant: (message, user) => call('/assistant/ask', { method: 'POST', body: { message }, user }),
};