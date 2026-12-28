const fs = require('node:fs/promises');
const path = require('node:path');
const { PDFDocument, rgb, PDFName, PDFString } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');

const fontFile = (file) =>
  fs.readFile(path.join(__dirname, '../assets/fonts', file));

async function renderAcademyCertificate(cert, course, origin) {
  cert = { ...cert, name: cert.name.replace(/\s+\d{5,}$/u, '') };
  const [template, serifBytes, sansBytes] = await Promise.all([
    fs.readFile(path.join(__dirname, 'academy-template.pdf')),
    fontFile('Academy-Cormorant.ttf'),
    fontFile('Academy-DMSans.ttf'),
  ]);
  const pdf = await PDFDocument.load(template);
  pdf.registerFontkit(fontkit);
  const [serif, sans] = await Promise.all([
    pdf.embedFont(serifBytes),
    pdf.embedFont(sansBytes, { subset: true }),
  ]);
  const page = pdf.getPage(0);
  let nameFont = serif;
  const covered = (font) => {
    const points = new Set(font.getCharacterSet());
    return [...cert.name].every(
      (char) => points.has(char.codePointAt(0)) || /[\u200c\u200d]/u.test(char),
    );
  };
  if (!covered(serif)) {
    nameFont = await pdf.embedFont(await fontFile('NotoSansDevanagari.ttf'), {
      subset: true,
    });
    if (!covered(nameFont))
      throw Object.assign(
        new Error(
          'This name contains characters the certificate fonts do not support.',
        ),
        { status: 422 },
      );
  }
  const center = (value, font, x, y, size, max) => {
    const measured = font.widthOfTextAtSize(value, size);
    size *= Math.min(1, max / measured);
    page.drawText(value, {
      x: x - font.widthOfTextAtSize(value, size) / 2,
      y,
      size,
      font,
      color: rgb(0.125, 0.106, 0.208),
    });
  };
  center(cert.name, nameFont, page.getWidth() / 2, 323.2756, 32, 470);
  center(
    '30 Days ' + course + ' Course',
    sans,
    page.getWidth() / 2,
    247.2756,
    19,
    408,
  );
  const date = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(cert.issued);
  center(date, sans, 175, 160.2756, 10, 195);
  center(cert.id, sans, page.getWidth() / 2, 160.2756, 10, 238);
  const link = pdf.context.register(
    pdf.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [608, 152, 731, 185],
      Border: [0, 0, 0],
      A: {
        Type: 'Action',
        S: 'URI',
        URI: PDFString.of(origin + '/certificate/verify/' + cert.id),
      },
    }),
  );
  const annots = page.node.Annots();
  if (annots) annots.push(link);
  else page.node.set(PDFName.of('Annots'), pdf.context.obj([link]));
  pdf.setTitle('DevHarbour Student Academy · ' + course);
  return pdf.save();
}

module.exports = { renderAcademyCertificate };
