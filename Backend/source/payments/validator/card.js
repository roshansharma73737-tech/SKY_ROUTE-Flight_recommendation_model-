const { isValidLuhn } = require('./luhn');

// Order matters: more specific prefixes first
const NETWORKS = [
  { name: 'rupay', pattern: /^(508|60|65|81|82)/ },
  { name: 'visa', pattern: /^4/ },
  { name: 'mastercard', pattern: /^(5[1-5]|2[2-7])/ },
];

function detectNetwork(number) {
  const digits = String(number).replace(/\D/g, '');
  const hit = NETWORKS.find((n) => n.pattern.test(digits));
  return hit ? hit.name : null;
}

/**
 * Returns:
 *   errors[]       input problems (the request is rejected, nothing is recorded)
 *   declineReason  the card is well-formed but cannot be used (recorded as a failed payment)
 */
function validateCard(card, allowedNetworks = []) {
  const errors = [];
  const digits = String(card.number || '').replace(/\D/g, '');

  if (digits.length !== 16) errors.push('Card number must be 16 digits');
  else if (!isValidLuhn(digits)) errors.push('Card number is not valid');

  const network = detectNetwork(digits);
  if (digits.length === 16 && !errors.length) {
    if (!network) errors.push('Card network is not recognised');
    else if (allowedNetworks.length && !allowedNetworks.includes(network)) {
      errors.push(`${network} cards are not accepted in your region`);
    }
  }

  if (!/^\d{3}$/.test(String(card.cvv || ''))) errors.push('CVV must be 3 digits');

  const month = Number(card.expiry_month);
  let year = Number(card.expiry_year);
  if (year < 100) year += 2000;
  if (!(month >= 1 && month <= 12) || !(year >= 2000 && year <= 2100)) errors.push('Expiry date is not valid');

  let declineReason = null;
  if (!errors.length) {
    const now = new Date();
    const expired = year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1);
    if (expired) declineReason = 'Card has expired';
  }

  return { errors, network, declineReason };
}

module.exports = { detectNetwork, validateCard };