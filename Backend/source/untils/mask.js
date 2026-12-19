// UPI ID: "rahul.k@okhdfc" -> "ra***@okhdfc"
function maskUpi(vpa) {
  const [name, handle] = String(vpa).split('@');
  if (!handle) return '***';
  return `${name.slice(0, Math.min(2, name.length))}***@${handle}`;
}

// Only the last 4 digits of a card are ever kept
function cardLast4(number) {
  return String(number).replace(/\D/g, '').slice(-4);
}

module.exports = { maskUpi, cardLast4 };