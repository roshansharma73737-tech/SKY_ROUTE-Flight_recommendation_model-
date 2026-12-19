const fs = require('fs');
const PDFDocument = require('pdfkit');

const TZ = 'Asia/Kolkata';
const fmtDate = (d) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(d));
const fmtTime = (d) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(d));
const fmtDuration = (m) => `${Math.floor(m / 60)}h ${m % 60}m`;
const money = (v) => `Rs ${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Writes the ticket PDF to filePath. The built-in PDF font has no rupee sign, so "Rs" is used.
function generateTicketPdf(data, qrPng, filePath) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `E-Ticket ${data.pnr}`, Author: 'SkyRoute' } });
    const stream = fs.createWriteStream(filePath);
    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);
    doc.pipe(stream);

    doc.rect(40, 40, 515, 60).fill('#0b3d91');
    doc.fillColor('#ffffff').fontSize(24).font('Helvetica-Bold').text('SkyRoute', 56, 56);
    doc.fontSize(11).font('Helvetica').text('E-TICKET / BOARDING CONFIRMATION', 56, 82);

    doc.fillColor('#000000');
    doc.fontSize(11).font('Helvetica').text('PNR', 56, 125);
    doc.fontSize(26).font('Helvetica-Bold').text(data.pnr, 56, 140);
    doc.fontSize(10).font('Helvetica').fillColor('#555555')
      .text(`Status: ${data.status}`, 56, 176)
      .text(`Booked by: ${data.booked_by}`, 56, 190);
    doc.image(qrPng, 405, 112, { width: 150 });

    doc.moveTo(40, 235).lineTo(555, 235).strokeColor('#cccccc').stroke();
    doc.fillColor('#000000').fontSize(12).font('Helvetica-Bold')
      .text(`${data.airline_name}  ${data.flight_number}`, 56, 250)
      .font('Helvetica').fontSize(10).fillColor('#555555')
      .text(`${data.cabin_class.replace('_', ' ')} class`, 56, 267);

    doc.fillColor('#000000').fontSize(20).font('Helvetica-Bold')
      .text(data.origin_code, 56, 290).text(data.dest_code, 330, 290);
    doc.fontSize(10).font('Helvetica').fillColor('#555555')
      .text(data.origin_city, 56, 315).text(data.dest_city, 330, 315)
      .text(`${fmtDate(data.departure_time)}  ${fmtTime(data.departure_time)}`, 56, 330)
      .text(`${fmtDate(data.arrival_time)}  ${fmtTime(data.arrival_time)}`, 330, 330)
      .text(`Duration ${fmtDuration(data.duration_minutes)}`, 200, 295);

    doc.moveTo(40, 360).lineTo(555, 360).strokeColor('#cccccc').stroke();
    doc.fillColor('#000000').fontSize(12).font('Helvetica-Bold').text('Passengers', 56, 375);
    doc.fontSize(9).fillColor('#555555')
      .text('NAME', 56, 398).text('TYPE', 300, 398).text('AGE', 380, 398).text('SEAT', 450, 398);
    let y = 414;
    doc.fontSize(10).fillColor('#000000').font('Helvetica');
    data.passengers.forEach((p) => {
      doc.text(p.full_name, 56, y, { width: 230 }).text(p.passenger_type, 300, y)
        .text(String(p.age), 380, y).text(p.seat_no || '-', 450, y);
      y += 18;
    });

    y += 14;
    doc.moveTo(40, y).lineTo(555, y).strokeColor('#cccccc').stroke();
    doc.font('Helvetica-Bold').fontSize(12).text('Total paid', 56, y + 14);
    doc.text(money(data.total_amount), 380, y + 14, { width: 175, align: 'right' });

    doc.font('Helvetica').fontSize(8).fillColor('#777777').text(
      'Carry a valid photo ID. Show this QR code at the gate; it is digitally signed and checked on scan. ' +
      'This is a demo ticket: flight data in this project is synthetic.',
      56, 770, { width: 480 }
    );
    doc.end();
  });
}

module.exports = { generateTicketPdf };