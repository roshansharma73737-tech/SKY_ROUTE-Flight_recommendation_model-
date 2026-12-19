const { paymentSecret } = require('../configure/env');
const { sign, safeEqual } = require('../untils/hmac');

const message = (orderId, paymentId, amountPaise) => `${orderId}|${paymentId}|${amountPaise}`;

// The gateway signs every approved payment; the server verifies it before confirming a booking
const signPayment = (orderId, paymentId, amountPaise) =>
  sign(message(orderId, paymentId, amountPaise), paymentSecret);

const verifyPayment = (orderId, paymentId, amountPaise, signature) =>
  safeEqual(signPayment(orderId, paymentId, amountPaise), signature);

module.exports = { signPayment, verifyPayment };