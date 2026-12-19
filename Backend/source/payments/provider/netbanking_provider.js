module.exports = {
  optionRequired: true, // the customer must choose a bank

  authorise() {
    return { ok: true, record: {} };
  },
};