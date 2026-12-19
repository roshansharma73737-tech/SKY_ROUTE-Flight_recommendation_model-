const fs = require('fs/promises');
const path = require('path');
const QRCode = require('qrcode');

const QR_DIR = path.join(__dirname, '../../storage/qr');
const OPTIONS = { errorCorrectionLevel: 'M', margin: 2, width: 360 };

const toPngBuffer = (text) => QRCode.toBuffer(text, { ...OPTIONS, type: 'png' });
const toDataUrl = (text) => QRCode.toDataURL(text, OPTIONS);

async function saveQrFile(text, pnr) {
  await fs.mkdir(QR_DIR, { recursive: true });
  const file = path.join(QR_DIR, `${pnr}.png`);
  await fs.writeFile(file, await toPngBuffer(text));
  return file;
}

module.exports = { toPngBuffer, toDataUrl, saveQrFile };