const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { PDFDocument, StandardFonts, degrees, rgb } = require('pdf-lib');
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
    const centerX = 702;
    const centerY = 551;
    const tilt = -9;
    const radians = angle => angle * Math.PI / 180;
    function point(radius, angle) {
      const rad = radians(angle + tilt);
      return { x: (centerX + radius * Math.cos(rad)) * scale, y: height - (centerY - radius * Math.sin(rad)) * scale };
    }
    text(titleFor(rank), 69, 215, 25, 480, italic, charcoal);
    function stampRing(radius, thickness, arcs) {
      for (const [from, to] of arcs) {
        for (let angle = from; angle < to; angle += 3) {
          const next = Math.min(angle + 3, to);
          const inkEdge = .36 * Math.sin(angle * .83);
          page.drawLine({ start: point(radius + inkEdge, angle), end: point(radius + .36 * Math.sin(next * .83), next), color: charcoal, thickness: (thickness + inkEdge) * scale });
        }
      }
    }
    function curvedLabel(label, middle, direction, radius, size) {
      const letters = Array.from(label, letter => ({ letter, width: italic.widthOfTextAtSize(letter, size) + .7 }));
      let offset = -letters.reduce((sum, item) => sum + item.width, 0) / 2;
      for (const { letter, width: letterWidth } of letters) {
        const angle = middle + direction * (offset + letterWidth / 2) * 180 / (Math.PI * radius);
        const position = point(radius, angle);
        const rotation = angle + tilt + direction * 90;
        const halfWidth = italic.widthOfTextAtSize(letter, size * scale) / 2;
        page.drawText(letter, {
          x: position.x - halfWidth * Math.cos(radians(rotation)),
          y: position.y - halfWidth * Math.sin(radians(rotation)),
          size: size * scale, font: italic, color: charcoal, rotate: degrees(rotation),
        });
        offset += letterWidth;
      }
    }
    stampRing(55, 2.35, [[0, 43], [48, 92], [95, 167], [171, 251], [257, 302], [306, 355]]);
    stampRing(34, 1.15, [[2, 55], [61, 115], [120, 176], [182, 232], [239, 287], [293, 349]]);
    curvedLabel('DEV HARBOUR', 90, -1, 40, 11);
    curvedLabel('TATVA 2026', 270, 1, 48, 10);
    const digit = String(rank);
    text(digit, centerX - italic.widthOfTextAtSize(digit, 34) / 2, centerY + 12, 34, 45, italic, charcoal);
  }
  text('Credential ID: ' + id, 69, 696, 11, 330);
  return pdf.save();
}

module.exports = { EVENT, ISSUE_DATE, titleFor, renderRankingPdf };
