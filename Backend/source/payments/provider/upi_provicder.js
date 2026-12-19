const { HttpError } = require('../../middleware/error_handler');
const { validateVpa } = require('../validator/upi');
const { maskUpi } = require('../../untils/mask');

module.exports = {
  optionRequired: false, // a UPI app (GPay, PhonePe...) is optional; a UPI ID is enough

  authorise({ details, methodConfig }) {
    const vpa = details.upi && details.upi.vpa;
    if (!validateVpa(vpa, methodConfig.vpa_regex)) throw new HttpError(400, 'Enter a valid UPI ID, for example name@bank');
    return { ok: true, record: { upi_vpa_masked: maskUpi(vpa.trim()) } };
  },
};