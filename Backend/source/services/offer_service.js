const { query } = require('../config/db');
const { HttpError } = require('../middleware/errorHandler');

const toPaise = (value) => Math.round(Number(value) * 100);

async function listActive() {
  const { rows } = await query(
    `SELECT code, description, discount_type, discount_value, max_discount, min_amount, valid_to
       FROM app.offers
      WHERE is_active AND now() BETWEEN valid_from AND valid_to
      ORDER BY id`
  );
  return rows;
}

/**
 * Checks an offer code and works out the discount in paise.
 * `db` is a transaction client or { query } for a plain check.
 * Each offer can be used once per user.
 */
async function evaluate(db, code, userId, basePaise) {
  const { rows } = await db.query(
    `SELECT o.*,
            (SELECT count(*) FROM app.offer_redemptions r WHERE r.offer_id = o.id)::int AS used_total,
            (SELECT count(*) FROM app.offer_redemptions r WHERE r.offer_id = o.id AND r.user_id = $2)::int AS used_by_user
       FROM app.offers o WHERE upper(o.code) = upper($1)`,
    [code, userId]
  );
  const offer = rows[0];
  const now = new Date();

  if (!offer || !offer.is_active) throw new HttpError(400, 'This offer code is not valid');
  if (now < new Date(offer.valid_from) || now > new Date(offer.valid_to)) throw new HttpError(400, 'This offer has expired');
  if (offer.usage_limit !== null && offer.used_total >= offer.usage_limit) throw new HttpError(400, 'This offer is no longer available');
  if (offer.used_by_user > 0) throw new HttpError(400, 'You have already used this offer');
  if (basePaise < toPaise(offer.min_amount)) {
    throw new HttpError(400, `This offer needs a minimum fare of ₹${Number(offer.min_amount).toLocaleString('en-IN')}`);
  }

  let discount;
  if (offer.discount_type === 'percent') {
    discount = Math.floor((basePaise * Number(offer.discount_value)) / 100);
    if (offer.max_discount !== null) discount = Math.min(discount, toPaise(offer.max_discount));
  } else {
    discount = toPaise(offer.discount_value);
  }
  discount = Math.min(discount, basePaise);

  return { offer: { id: offer.id, code: offer.code, description: offer.description }, discountPaise: discount };
}

const check = (code, userId, basePaise) => evaluate({ query }, code, userId, basePaise);

module.exports = { listActive, evaluate, check };