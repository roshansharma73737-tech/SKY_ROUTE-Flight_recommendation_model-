const { HttpError } = require('../../middleware/error_handler');
const { validateCard } = require('../validator/card');
const { cardLast4 } = require('../../untils/mask');

module.exports = {
  optionRequired: false,

  authorise({ details, methodConfig }) {
    const card = details.card || {};
    const { errors, network, declineReason } = validateCard(card, methodConfig.networks || []);
    if (errors.length) throw new HttpError(400, 'Card details are not valid', errors);
    if (declineReason) return { ok: false, reason: declineReason };
    // Only the network and last 4 digits are kept. The full number and CVV are never stored or logged.
    return { ok: true, record: { card_network: network, card_last4: cardLast4(card.number) } };
  },
};