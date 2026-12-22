import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { RequestError, loadAttempt, present } from './attempts.mjs';
import { tracks } from './catalog.mjs';
import { answerLabel } from '../shared/answer-label.mjs';

const margin = 52;
const width = 612;
const height = 792;
const ink = rgb(.11, .10, .21);
const muted = rgb(.33, .31, .43);

export async function loadExamReport(client, id, organization) {
  const attempt = present(await loadAttempt(client, id));
  if (attempt.score === null || !attempt.review || !attempt.finishedAt) {
    throw new RequestError(404, 'A scored exam report is unavailable.');
  }
  return { ...attempt, organization, certification: tracks[attempt.track]?.name ?? attempt.track };
}

function printable(value) {
  return String(value).normalize('NFKD').replace(/\p{Mark}/gu, '')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7e\n]/g, '?');
}

function wrap(value, font, size) {
  const available = width - margin * 2;
  const lines = [];
  for (const paragraph of printable(value).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      if (line && font.widthOfTextAtSize(`${line} ${word}`, size) > available) {
        lines.push(line);
        line = '';
      }
      if (font.widthOfTextAtSize(word, size) <= available) {
        line = line ? `${line} ${word}` : word;
      } else {
        for (const character of word) {
          if (font.widthOfTextAtSize(line + character, size) > available) {
            lines.push(line);
            line = '';
          }
          line += character;
        }
      }
    }
    lines.push(line);
  }
  return lines;
}

export const reportFilename = id => `exam-report-${id}.pdf`;

async function reportDocument(title, organization, date) {
  const document = await PDFDocument.create({ updateMetadata: false });
  const normal = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  document.setTitle(printable(title));
  document.setAuthor(printable(organization));
  document.setCreationDate(date);
  document.setModificationDate(date);

  let page;
  let y;
  function addPage() {
    page = document.addPage([width, height]);
    page.drawText('CERTIFICATION PRACTICE', { x: margin, y: height - 38, size: 9, font: bold, color: muted });
    page.drawLine({ start: { x: margin, y: height - 47 }, end: { x: width - margin, y: height - 47 }, thickness: .7, color: muted });
    page.drawText(`Page ${document.getPageCount()}`, { x: margin, y: 30, size: 9, font: normal, color: muted });
    y = height - 71;
  }

  function paragraph(value, { font = normal, color = ink, size = 10, spaceAfter = 5 } = {}) {
    for (const line of wrap(value, font, size)) {
      if (y < margin + size) addPage();
      if (line) page.drawText(line, { x: margin, y, font, size, color });
      y -= size + 4;
    }
    y -= spaceAfter;
  }

  addPage();
  return { document, paragraph, addPage, bold, gap: points => { y -= points; }, get y() { return y; } };
}

export async function renderExamPdf(report) {
  const finished = new Date(report.finishedAt);
  const pdf = await reportDocument(`${report.certification} exam report`, report.organization, finished);
  const { document, paragraph, addPage, bold, gap } = pdf;
  paragraph('Exam report', { font: bold, size: 25, spaceAfter: 10 });
  paragraph(report.certification, { font: bold, size: 15 });
  paragraph(report.organization, { color: muted, spaceAfter: 9 });
  const seconds = Math.max(0, Math.floor((finished - new Date(report.startedAt)) / 1000));
  const percentage = Math.round(report.score / report.count * 1000) / 10;
  paragraph(`Score: ${report.score}/${report.count} (${percentage}%)`, { font: bold, size: 15 });
  paragraph(`Correct: ${report.score} | Incorrect or unanswered: ${report.count - report.score}`);
  paragraph(`Completed: ${finished.toISOString()} | Time taken: ${Math.floor(seconds / 60)}m ${seconds % 60}s`);
  paragraph(`Status: ${report.status === 'expired' ? 'Time expired' : 'Submitted'}`, { spaceAfter: 15 });
  paragraph('Question review', { font: bold, size: 16, spaceAfter: 10 });
  for (const [index, item] of report.review.entries()) {
    if (pdf.y < margin + 100) addPage();
    const status = item.selected === null ? 'Unanswered' : item.selected === item.correct ? 'Correct' : 'Incorrect';
    paragraph(`${index + 1}. ${status} | ${item.domain}`, { font: bold, size: 11 });
    paragraph(item.prompt);
    if (item.selected === null) paragraph('No answer selected.');
    for (const [choice, option] of item.options.entries()) {
      const markers = [
        ...(choice === item.selected ? ['Your answer'] : []),
        ...(choice === item.correct ? ['Correct answer'] : [])
      ];
      const annotation = markers.length ? ` [${markers.join('; ')}]` : '';
      paragraph(`${answerLabel(choice)}. ${option}${annotation}`, { spaceAfter: 2 });
    }
    paragraph(item.explanation);
    if (item.studyResource) {
      paragraph(`Study resource: ${item.studyResource.title}`, { font: bold, spaceAfter: 2 });
      paragraph(item.studyResource.url, { color: muted });
    }
    if (item.reference && item.reference !== item.studyResource?.url) {
      paragraph(`Reference: ${item.reference}`, { color: muted });
    }
    gap(12);
  }
  return Buffer.from(await document.save());
}

export async function renderReadinessPdf(report, organization) {
  const { snapshot, variant } = report;
  const title = variant === 'certification' ? (tracks[report.track]?.name ?? report.track) : 'All certifications';
  const generated = new Date(report.createdAt);
  const { document, paragraph, bold } = await reportDocument(`${title} readiness report`, organization, generated);
  paragraph('Readiness report', { font: bold, size: 25, spaceAfter: 10 });
  paragraph(title, { font: bold, size: 15 });
  paragraph(organization);
  paragraph(`Generated: ${generated.toISOString()}`);
  paragraph(`Period: ${snapshot.period}`);
  paragraph(`Overall: ${snapshot.readiness}`, { font: bold });
  paragraph(`Average score: ${snapshot.attemptCount ? snapshot.average + '%' : 'Unavailable'}`);
  paragraph(`Completed exams: ${snapshot.attemptCount} | Questions: ${snapshot.questions}`);
  paragraph(`Trend: ${snapshot.trend} | Practice target: ${snapshot.threshold}%`, { spaceAfter: 13 });
  paragraph('Domain performance', { font: bold, size: 15 });
  if (!snapshot.domains.length) paragraph('No domain results are available.');
  for (const domain of snapshot.domains) {
    paragraph(`${domain.domain}: ${domain.accuracy}% (${domain.correct}/${domain.total})`);
  }
  return Buffer.from(await document.save());
}
