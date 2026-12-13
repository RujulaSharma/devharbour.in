const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');

const EVENT = 'tatva-ranking-2026';
const ISSUE_DATE = 'December 6, 2026';
const titleFor = rank => ({ 1: 'Winner', 2: '1st Runner-Up', 3: '2nd Runner-Up' }[rank] || 'Certificate of Achievement');

async function renderRankingPdf({ name, team, rank, id }) {
  const pdf = await PDFDocument.load(await readFile(join(__dirname, 'tatva-ranking-template.pdf')));
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const italic = await pdf.embedFont(await readFile(join(__dirname, '../public/assets/eb-garamond-bold.ttf')), { subset: true });
  const page = pdf.getPage(0);
  const { width, height } = page.getSize();
  const scale = width / 1060;
  const clear = (x, y, w, h) => page.drawRectangle({ x: x * scale, y: height - (y + h) * scale, width: w * scale, height: h * scale, color: rgb(1, 1, 1) });
  function text(value, x, y, size, max, font = regular, color = rgb(.04, .04, .04)) {
    let points = size * scale;
    points *= Math.min(1, max * scale / font.widthOfTextAtSize(value, points));
    page.drawText(value, { x: x * scale, y: height - y * scale, size: points, font, color });
  }
  clear(68, 281, 460, 51);
  clear(137, 400, 350, 20);
  clear(68, 496, 185, 53);
  clear(68, 683, 310, 19);
  text(name, 70, 320, 45, 670, italic);
  text(team, 140, 414, 13, 600);
  text('#' + rank, 69, 532, 34, 175, italic);
  if ([1, 2, 3].includes(rank)) {
    const charcoal = rgb(.16, .17, .19);
    const silver = rgb(.56, .59, .63);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const centerX = 702;
    const centerY = 551;
    const center = { x: centerX * scale, y: height - centerY * scale };
    text(titleFor(rank), 69, 215, 25, 480, italic, charcoal);
    page.drawCircle({ ...center, size: 53 * scale, color: rgb(.96, .96, .97), borderColor: charcoal, borderWidth: 1.45 * scale });
    page.drawCircle({ ...center, size: 47 * scale, borderColor: silver, borderWidth: 1.2 * scale });
    page.drawCircle({ ...center, size: 43 * scale, borderColor: charcoal, borderWidth: .55 * scale });
    function sealLine(label, baseline, size, font = bold) {
      const x = centerX - font.widthOfTextAtSize(label, size) / 2;
      text(label, x, baseline, size, 82, font, charcoal);
    }
    sealLine('DEV HARBOUR', 528, 8);
    sealLine(String(rank), 562, 34, italic);
    sealLine('TATVA 2026', 581, 8);
  }
  text('Credential ID: ' + id, 69, 696, 11, 330);
  return pdf.save();
}

module.exports = { EVENT, ISSUE_DATE, titleFor, renderRankingPdf };
