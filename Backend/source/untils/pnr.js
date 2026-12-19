const crypto = require('crypto');

// No 0/O or 1/I so a PNR is easy to read out loud
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generatePnr() {
  let pnr = '';
  for (let i = 0; i < 6; i += 1) pnr += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return pnr;
}

module.exports = { generatePnr };