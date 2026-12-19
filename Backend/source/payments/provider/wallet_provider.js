module.exports = {
  optionRequired: true, // the customer must choose a wallet

  authorise() {
    return { ok: true, record: {} };
  },
};