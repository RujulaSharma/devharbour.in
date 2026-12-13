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
  if (rank === 1) text('WINNER', 69, 215, 20, 480);
  if (rank === 2 || rank === 3) text(titleFor(rank), 69, 215, 25, 480, italic, rgb(.61, .40, .06));
  text('Credential ID: ' + id, 69, 696, 11, 330);
  return pdf.save();
}

module.exports = { EVENT, ISSUE_DATE, titleFor, renderRankingPdf };
