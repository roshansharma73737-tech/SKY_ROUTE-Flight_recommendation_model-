const { query } = require('../configure/db');

async function listRegions() {
  const { rows } = await query(
    `SELECT region_code, country_name, currency, currency_symbol, tax_percent, timezone
       FROM app.payment_regions WHERE is_enabled ORDER BY country_name`
  );
  return rows;
}

async function getRegion(regionCode) {
  const { rows } = await query(
    `SELECT region_code, country_name, currency, currency_symbol, tax_percent, timezone
       FROM app.payment_regions WHERE region_code = $1 AND is_enabled`,
    [regionCode]
  );
  return rows[0] || null;
}

async function getUserRegionCode(userId) {
  const { rows } = await query('SELECT country_code FROM app.users WHERE id = $1', [userId]);
  return rows[0] ? rows[0].country_code.trim() : null;
}

// Payment methods (with their UPI apps / banks / wallets) enabled for a region
async function getMethods(regionCode) {
  const { rows } = await query(
    `SELECT m.id, m.method, m.display_name, m.config,
            o.code AS option_code, o.name AS option_name
       FROM app.payment_methods m
       LEFT JOIN app.payment_method_options o ON o.method_id = m.id AND o.is_enabled
      WHERE m.region_code = $1 AND m.is_enabled
      ORDER BY m.sort_order, o.sort_order`,
    [regionCode]
  );

  const byId = new Map();
  rows.forEach((row) => {
    if (!byId.has(row.id)) {
      byId.set(row.id, {
        id: row.id,
        method: row.method,
        display_name: row.display_name,
        config: row.config || {},
        options: [],
      });
    }
    if (row.option_code) byId.get(row.id).options.push({ code: row.option_code, name: row.option_name });
  });
  return [...byId.values()];
}

async function getMethod(regionCode, method) {
  const methods = await getMethods(regionCode);
  return methods.find((m) => m.method === method) || null;
}

// What the checkout page needs to build its payment tabs
async function getCheckoutOptions(regionCode) {
  const [region, methods] = await Promise.all([getRegion(regionCode), getMethods(regionCode)]);
  return { region, methods };
}

module.exports = { listRegions, getRegion, getUserRegionCode, getMethods, getMethod, getCheckoutOptions };