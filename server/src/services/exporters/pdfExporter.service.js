import PDFDocument from 'pdfkit';
import {
  formatDepartmentHeading,
  formatDurationLabel,
  formatExamDate,
  getDefaultTemplate,
  groupQuestionsBySection,
  normalizeTextForPdf,
} from './templateDefaults.js';

function resolvePdfFonts(fontFamily = 'Times') {
  if (fontFamily === 'Helvetica') {
    return { regular: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique', mono: 'Courier' };
  }
  if (fontFamily === 'Courier') {
    return { regular: 'Courier', bold: 'Courier-Bold', italic: 'Courier-Oblique', mono: 'Courier' };
  }
  return { regular: 'Times-Roman', bold: 'Times-Bold', italic: 'Times-Italic', mono: 'Courier' };
}

function createPdfBuffer(template, callback) {
  const layout = template.layoutConfiguration || {};
  const marginTop = Number(layout.marginTop) || 50;
  const marginBottom = Number(layout.marginBottom) || 50;
  const marginLeft = Number(layout.marginLeft) || 50;
  const marginRight = Number(layout.marginRight) || 50;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: marginTop, bottom: marginBottom, left: marginLeft, right: marginRight },
      bufferPages: true,
      autoFirstPage: true,
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      callback(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function drawDocumentHeader({ doc, paper, template, fonts, logoBuffer, subtitleTag }) {
  const pageWidth = doc.page.width;
  const left = doc.page.margins.left;
  const contentWidth = pageWidth - left - doc.page.margins.right;
  const hdrCfg = template.headerConfiguration || {};
  const typo = template.typographyConfiguration || {};
  const logoCfg = template.logoConfiguration || {};
  const h = paper.header || {};

  const institutionName = hdrCfg.institutionName || h.institutionName || '';
  const fontSize = Number(typo.fontSize) || 10.5;
  const headingSize = Number(typo.headingSize) || 13;

  if (template.layoutConfiguration?.showBorderBox) {
    doc
      .save()
      .lineWidth(0.75)
      .strokeColor('#334155')
      .rect(left - 12, doc.page.margins.top - 12, contentWidth + 24, doc.page.height - doc.page.margins.top - doc.page.margins.bottom + 24)
      .stroke()
      .restore();
  }

  let startY = doc.y;

  // Optional logo rendering
  if (logoBuffer?.buffer && logoCfg.position && logoCfg.position !== 'none') {
    const w = Math.min(72, Math.max(32, Number(logoCfg.width) || 52));
    try {
      if (logoCfg.position === 'center') {
        doc.image(logoBuffer.buffer, left + (contentWidth - w) / 2, startY, { width: w });
        doc.y = startY + w + 6;
      } else if (logoCfg.position === 'right') {
        doc.image(logoBuffer.buffer, left + contentWidth - w, startY, { width: w });
      } else {
        doc.image(logoBuffer.buffer, left, startY, { width: w });
      }
    } catch {
      // Skip unreadable logo safely without failing PDF export
    }
  }

  if (hdrCfg.style === 'modern_banner') {
    const bannerTop = doc.y;
    doc.save().fillColor('#1e3a8a').rect(left, bannerTop, contentWidth, subtitleTag ? 72 : 58).fill().restore();
    doc.fillColor('#ffffff');
    if (institutionName) {
      doc.font(fonts.bold).fontSize(headingSize).text(normalizeTextForPdf(institutionName.toUpperCase()), left + 12, bannerTop + 10, {
        width: contentWidth - 24,
        align: 'center',
      });
    }
    if (h.department) {
      doc.font(fonts.regular).fontSize(fontSize - 0.5).text(normalizeTextForPdf(formatDepartmentHeading(h.department)), {
        width: contentWidth - 24,
        align: 'center',
      });
    }
    doc.font(fonts.bold).fontSize(headingSize - 1).text(normalizeTextForPdf(h.examinationTitle || paper.title || 'EXAMINATION'), {
      width: contentWidth - 24,
      align: 'center',
    });
    if (subtitleTag) {
      doc.font(fonts.bold).fontSize(fontSize - 1).fillColor('#fde68a').text(normalizeTextForPdf(subtitleTag), {
        width: contentWidth - 24,
        align: 'center',
      });
    }
    doc.fillColor('#0f172a');
    doc.x = left;
    doc.y = bannerTop + (subtitleTag ? 80 : 66);
  } else {
    doc.fillColor('#0f172a');
    if (institutionName) {
      doc.font(fonts.bold).fontSize(headingSize).text(normalizeTextForPdf(institutionName.toUpperCase()), left, doc.y, {
        width: contentWidth,
        align: 'center',
      });
    }
    if (hdrCfg.subHeader) {
      doc.font(fonts.italic).fontSize(fontSize - 1).text(normalizeTextForPdf(hdrCfg.subHeader), left, doc.y, {
        width: contentWidth,
        align: 'center',
      });
    }
    if (h.department) {
      doc.font(fonts.bold).fontSize(fontSize).text(normalizeTextForPdf(formatDepartmentHeading(h.department)), left, doc.y + 1, {
        width: contentWidth,
        align: 'center',
      });
    }
    doc.font(fonts.bold).fontSize(headingSize - 0.5).text(normalizeTextForPdf((h.examinationTitle || paper.title || 'EXAMINATION').toUpperCase()), left, doc.y + 2, {
      width: contentWidth,
      align: 'center',
    });
    if (subtitleTag) {
      doc.moveDown(0.2);
      doc.font(fonts.bold).fontSize(fontSize).fillColor('#991b1b').text(normalizeTextForPdf(subtitleTag), left, doc.y, {
        width: contentWidth,
        align: 'center',
      });
      doc.fillColor('#0f172a');
    }
  }

  doc.moveDown(0.4);

  // Examination Metadata block
  if (hdrCfg.showExamMetaTable !== false) {
    const leftMeta = [
      h.subjectName ? `Subject: ${h.subjectName}` : '',
      h.subjectCode ? `Subject Code: ${h.subjectCode}` : '',
      h.semester ? `Semester: ${h.semester}` : '',
      h.academicYear ? `Academic Year: ${h.academicYear}` : '',
    ].filter(Boolean);

    const rightMeta = [
      `Duration: ${formatDurationLabel(h.durationMinutes)}`,
      `Maximum Marks: ${paper.answerableMarks ?? h.maximumMarks ?? paper.totalMarks}`,
      h.examinationDate ? `Date: ${formatExamDate(h.examinationDate)}` : '',
    ].filter(Boolean);

    const metaY = doc.y;
    const colW = contentWidth / 2 - 6;

    doc.font(fonts.bold).fontSize(fontSize - 0.5);
    leftMeta.forEach((line, idx) => {
      doc.text(normalizeTextForPdf(line), left, metaY + idx * (fontSize + 4), { width: colW, align: 'left' });
    });
    rightMeta.forEach((line, idx) => {
      doc.text(normalizeTextForPdf(line), left + contentWidth / 2 + 6, metaY + idx * (fontSize + 4), { width: colW, align: 'right' });
    });
    const rows = Math.max(leftMeta.length, rightMeta.length, 1);
    doc.y = metaY + rows * (fontSize + 4) + 4;
  }

  if (hdrCfg.showDividerLine !== false) {
    doc.save().lineWidth(1.2).strokeColor('#0f172a').moveTo(left, doc.y).lineTo(left + contentWidth, doc.y).stroke().restore();
    doc.y += 8;
  }
}

function drawSectionHeading({ doc, section, template, fonts, minSpaceBelow = 90 }) {
  const left = doc.page.margins.left;
  const contentWidth = doc.page.width - left - doc.page.margins.right;
  const typo = template.typographyConfiguration || {};
  const fontSize = Number(typo.fontSize) || 10.5;
  const style = typo.sectionHeadingStyle || 'centered_caps';
  const titleText = normalizeTextForPdf(
    `${section.sectionName.toUpperCase()}${section.instructions ? ` - ${section.instructions}` : ''}`
  );

  // Prevent orphaned section headings (heading at bottom of page without its first question!)
  const usable = doc.page.height - doc.page.margins.top - doc.page.margins.bottom - 20;
  const required = Math.min(usable, Math.max(90, minSpaceBelow));
  if (doc.y > doc.page.height - doc.page.margins.bottom - required) {
    doc.addPage();
  }

  if (style === 'bold_band') {
    const bandY = doc.y;
    doc.save().fillColor('#f1f5f9').rect(left, bandY, contentWidth, fontSize + 11).fill().restore();
    doc.font(fonts.bold).fontSize(fontSize + 0.5).fillColor('#0f172a').text(titleText, left + 8, bandY + 5, {
      width: contentWidth - 16,
      align: 'left',
    });
    doc.y = bandY + fontSize + 18;
  } else if (style === 'uppercase_underline') {
    doc.font(fonts.bold).fontSize(fontSize + 0.5).fillColor('#0f172a').text(titleText, left, doc.y, {
      width: contentWidth,
      align: 'left',
    });
    doc.save().lineWidth(0.75).strokeColor('#334155').moveTo(left, doc.y + 1).lineTo(left + contentWidth, doc.y + 1).stroke().restore();
    doc.y += 8;
  } else if (style === 'minimal_bold') {
    doc.font(fonts.bold).fontSize(fontSize + 0.5).fillColor('#0f172a').text(titleText, left, doc.y, {
      width: contentWidth,
      align: 'left',
    });
    doc.y += 5;
  } else {
    doc.font(fonts.bold).fontSize(fontSize + 0.5).fillColor('#0f172a').text(normalizeTextForPdf(section.sectionName.toUpperCase()), left, doc.y, {
      width: contentWidth,
      align: 'center',
    });
    if (section.instructions) {
      doc.font(fonts.italic).fontSize(fontSize - 0.5).text(normalizeTextForPdf(section.instructions), left, doc.y + 1, {
        width: contentWidth,
        align: 'center',
      });
    }
    doc.y += 7;
  }
}

function applyFootersToAllPages({ doc, template, fonts, leftLabel, confidential = false }) {
  const footerCfg = template.footerConfiguration || {};
  if (footerCfg.style === 'none') return;

  const range = doc.bufferedPageRange();
  const totalPages = range.count;

  for (let i = 0; i < totalPages; i += 1) {
    doc.switchToPage(range.start + i);
    const left = doc.page.margins.left;
    const contentWidth = doc.page.width - left - doc.page.margins.right;
    const origBottom = doc.page.margins.bottom;
    const footerY = doc.page.height - Math.max(28, origBottom - 16);

    // Temporarily zero out bottom margin so PDFKit NEVER spawns extra blank pages while drawing footers
    doc.page.margins.bottom = 0;

    if (footerCfg.style === 'bordered') {
      doc.save().lineWidth(0.5).strokeColor('#94a3b8').moveTo(left, footerY - 5).lineTo(left + contentWidth, footerY - 5).stroke().restore();
    }

    doc.font(fonts.regular).fontSize(8.5).fillColor('#475569');
    const leftText = confidential && footerCfg.showConfidentialTagOnKey !== false
      ? `CONFIDENTIAL — FACULTY ANSWER KEY${leftLabel ? ` | ${leftLabel}` : ''}`
      : footerCfg.leftText || leftLabel || '';

    if (leftText) {
      doc.text(normalizeTextForPdf(leftText), left, footerY, {
        width: contentWidth * 0.72,
        align: 'left',
        lineBreak: false,
      });
    }

    if (footerCfg.showPageNumbers !== false) {
      doc.text(`Page ${i + 1} of ${totalPages}`, left + contentWidth * 0.65, footerY, {
        width: contentWidth * 0.35,
        align: 'right',
        lineBreak: false,
      });
    }

    doc.page.margins.bottom = origBottom;
  }
}

/**
 * STUDENT-FACING QUESTION PAPER PDF GENERATOR.
 * Accepts ONLY { paper, questions, template, logoBuffer } — NEVER receives Answer or AnswerKey data!
 */
export async function generateQuestionPaperPdf({ paper, questions = [], template = getDefaultTemplate(), logoBuffer = null }) {
  const fonts = resolvePdfFonts(template.typographyConfiguration?.fontFamily);
  const typo = template.typographyConfiguration || {};
  const layout = template.layoutConfiguration || {};
  const fontSize = Number(typo.fontSize) || 10.5;
  const lineGap = Math.max(1, (Number(typo.lineSpacing) - 1) * fontSize);
  const qSpacing = Number(layout.questionSpacing) || 10;
  const sSpacing = Number(layout.sectionSpacing) || 18;

  return createPdfBuffer(template, (doc) => {
    const left = doc.page.margins.left;
    const contentWidth = doc.page.width - left - doc.page.margins.right;
    const marksColW = 46;
    const textColW = contentWidth - marksColW - 8;

    drawDocumentHeader({ doc, paper, template, fonts, logoBuffer, subtitleTag: null });

    // General Instructions
    const instructions = paper.header?.generalInstructions || [];
    if (instructions.length > 0) {
      doc.font(fonts.bold).fontSize(fontSize - 0.5).text('GENERAL INSTRUCTIONS:', left, doc.y);
      doc.font(fonts.regular).fontSize(fontSize - 1);
      instructions.forEach((inst, idx) => {
        doc.text(normalizeTextForPdf(`${idx + 1}. ${inst}`), left + 12, doc.y + 1, {
          width: contentWidth - 12,
          lineGap,
        });
      });
      doc.y += 10;
    }

    const sections = groupQuestionsBySection(paper, questions);

    sections.forEach((section, sIdx) => {
      const optW = (textColW - 48) / 2;
      const estHeight = (item) => {
        if (!item) return 0;
        doc.font(fonts.regular).fontSize(fontSize);
        let h = doc.heightOfString(normalizeTextForPdf(item.text), { width: textColW - 36, lineGap });
        if (item.instructions) {
          doc.font(fonts.italic).fontSize(fontSize - 1);
          h += doc.heightOfString(normalizeTextForPdf(item.instructions), { width: textColW - 36 }) + 3;
        }
        if (item.options?.length > 0) {
          doc.font(fonts.regular).fontSize(fontSize - 0.5);
          h += 5;
          for (let oi = 0; oi < item.options.length; oi += 2) {
            const leftH = doc.heightOfString(
              normalizeTextForPdf(`${String.fromCharCode(65 + oi)}) ${item.options[oi]}`),
              { width: optW }
            );
            const rightH =
              item.options[oi + 1] !== undefined
                ? doc.heightOfString(
                    normalizeTextForPdf(`${String.fromCharCode(66 + oi)}) ${item.options[oi + 1]}`),
                    { width: optW }
                  )
                : 0;
            h += Math.max(leftH, rightH) + 3;
          }
        }
        return h + qSpacing + 2;
      };

      const firstQ = section.questions[0];
      const secondQ = section.questions[1];
      const firstIsPair =
        firstQ?.choiceGroupId &&
        secondQ &&
        secondQ.choiceGroupId === firstQ.choiceGroupId &&
        firstQ.selectionRule === 'either_or';
      const headingKeepWithH =
        (fontSize * 3.5) +
        (firstIsPair ? estHeight(firstQ) + estHeight(secondQ) + 22 : estHeight(firstQ));

      if (sIdx > 0 && layout.pageBreakBetweenSections) {
        doc.addPage();
      } else if (sIdx > 0) {
        doc.y += sSpacing;
      }

      drawSectionHeading({ doc, section, template, fonts, minSpaceBelow: headingKeepWithH });

      let i = 0;
      while (i < section.questions.length) {
        const q = section.questions[i];

        // Keep Either/Or pair (a) OR (b) together on the same page whenever feasible
        const nextQ = section.questions[i + 1];
        const isEitherOrPair =
          q.choiceGroupId &&
          nextQ &&
          nextQ.choiceGroupId === q.choiceGroupId &&
          q.selectionRule === 'either_or';

        const requiredSpace = isEitherOrPair ? estHeight(q) + estHeight(nextQ) + 22 : estHeight(q);
        const usableHeight = doc.page.height - doc.page.margins.top - doc.page.margins.bottom - 20;
        if (
          requiredSpace < usableHeight &&
          doc.y + requiredSpace > doc.page.height - doc.page.margins.bottom
        ) {
          doc.addPage();
        }

        const renderQuestionRow = (item, labelOverride) => {
          const yStart = doc.y;
          const label = labelOverride ?? `${item.displayLabel}.`;

          doc.font(fonts.bold).fontSize(fontSize).fillColor('#0f172a').text(normalizeTextForPdf(label), left, yStart, {
            width: 34,
            lineBreak: false,
          });
          doc.font(fonts.regular).fontSize(fontSize).text(normalizeTextForPdf(item.text), left + 36, yStart, {
            width: textColW - 36,
            lineGap,
          });
          let currentBottomY = doc.y;

          // Draw marks right after stem text while guaranteed to be on the question's starting page,
          // then immediately restore doc.y so subsequent instructions/options never overlap!
          const origBottomForMark = doc.page.margins.bottom;
          doc.page.margins.bottom = 0;
          doc.font(fonts.bold).fontSize(fontSize).text(`(${item.marks})`, left + textColW + 8, yStart, {
            width: marksColW,
            align: 'right',
            lineBreak: false,
          });
          doc.page.margins.bottom = origBottomForMark;
          doc.x = left;
          doc.y = currentBottomY;

          if (item.instructions) {
            doc.font(fonts.italic).fontSize(fontSize - 1).fillColor('#475569').text(
              normalizeTextForPdf(item.instructions),
              left + 36,
              currentBottomY + 2,
              { width: textColW - 36 }
            );
            doc.fillColor('#0f172a');
            currentBottomY = Math.max(currentBottomY, doc.y);
          }

          if (item.options?.length > 0) {
            let optY = currentBottomY + 5;
            doc.font(fonts.regular).fontSize(fontSize - 0.5);
            for (let oi = 0; oi < item.options.length; oi += 2) {
              const leftOptText = normalizeTextForPdf(`${String.fromCharCode(65 + oi)}) ${item.options[oi]}`);
              const rightOptText =
                item.options[oi + 1] !== undefined
                  ? normalizeTextForPdf(`${String.fromCharCode(66 + oi)}) ${item.options[oi + 1]}`)
                  : '';

              const rowHeight = Math.max(
                doc.heightOfString(leftOptText, { width: optW }),
                rightOptText ? doc.heightOfString(rightOptText, { width: optW }) : 0
              );

              if (optY + rowHeight > doc.page.height - doc.page.margins.bottom) {
                doc.addPage();
                optY = doc.page.margins.top;
              }

              doc.text(leftOptText, left + 40, optY, { width: optW });
              const leftEnd = doc.y;
              let rightEnd = optY;
              if (rightOptText) {
                doc.text(rightOptText, left + 40 + optW + 8, optY, { width: optW });
                rightEnd = doc.y;
              }
              optY = Math.max(leftEnd, rightEnd) + 3;
            }
            currentBottomY = optY;
          }

          doc.x = left;
          doc.y = currentBottomY + qSpacing;
        };

        if (isEitherOrPair) {
          renderQuestionRow(q, `${q.questionNumber}. (a)`);
          const orY = Math.max(doc.page.margins.top, doc.y - qSpacing + 4);
          doc.font(fonts.bold).fontSize(fontSize - 0.5).fillColor('#334155').text('OR', left, orY, {
            width: contentWidth,
            align: 'center',
          });
          doc.fillColor('#0f172a');
          doc.y = Math.max(doc.y, orY + fontSize + 4) + 2;
          renderQuestionRow(nextQ, '   (b)');
          i += 2;
        } else {
          renderQuestionRow(q);
          i += 1;
        }
      }
    });

    // Total footer line (guard against spawning an orphan blank page)
    if (doc.y > doc.page.height - doc.page.margins.bottom - 34) {
      doc.addPage();
    }
    doc.y += 8;
    doc.save().lineWidth(1).strokeColor('#0f172a').moveTo(left, doc.y).lineTo(left + contentWidth, doc.y).stroke().restore();
    doc.y += 6;
    doc.font(fonts.bold).fontSize(fontSize).text(
      `TOTAL: ${paper.answerableMarks ?? paper.totalMarks} MARKS`,
      left,
      doc.y,
      { width: contentWidth, align: 'center', lineBreak: false }
    );

    applyFootersToAllPages({
      doc,
      template,
      fonts,
      leftLabel: [paper.header?.subjectCode, paper.header?.examinationTitle].filter(Boolean).join(' · '),
      confidential: false,
    });
  });
}

/**
 * SEPARATE CONFIDENTIAL FACULTY ANSWER KEY PDF GENERATOR.
 */
export async function generateAnswerKeyPdf({ paper, questions = [], answers = [], template = getDefaultTemplate(), logoBuffer = null }) {
  const fonts = resolvePdfFonts(template.typographyConfiguration?.fontFamily);
  const typo = template.typographyConfiguration || {};
  const layout = template.layoutConfiguration || {};
  const fontSize = Number(typo.fontSize) || 10.5;
  const lineGap = Math.max(1, (Number(typo.lineSpacing) - 1) * fontSize);
  const qSpacing = Number(layout.questionSpacing) || 10;

  const qMap = new Map(questions.map((q) => [String(q._id || q.id), q]));

  return createPdfBuffer(template, (doc) => {
    const left = doc.page.margins.left;
    const contentWidth = doc.page.width - left - doc.page.margins.right;

    drawDocumentHeader({
      doc,
      paper,
      template,
      fonts,
      logoBuffer,
      subtitleTag: 'CONFIDENTIAL — FACULTY ANSWER KEY & MARKING SCHEME',
    });

    const sortedAnswers = [...answers].sort(
      (a, b) => (a.questionNumber ?? 0) - (b.questionNumber ?? 0) || String(a.displayLabel).localeCompare(String(b.displayLabel))
    );

    const compactLineGap = Math.max(0.5, lineGap * 0.65);

    for (let ansIdx = 0; ansIdx < sortedAnswers.length; ansIdx += 1) {
      const ans = sortedAnswers[ansIdx];
      const q = qMap.get(String(ans.questionId));
      const estLines =
        3 +
        Math.ceil((String(q?.text || '').length) / 95) +
        Math.ceil((String(ans.correctAnswer || '').length) / 95) +
        Math.ceil((String(ans.explanation || '').length) / 95) +
        (ans.expectedAnswerPoints?.length || 0) +
        (ans.markingScheme?.length || 0) +
        (ans.codeSolution?.code ? ans.codeSolution.code.split('\n').length + 2 : 0) +
        (ans.stepByStepSolution ? 2 : 0) +
        (ans.alternativeAcceptableAnswers?.length ? 1 : 0);
      const estBlockH = Math.min(260, Math.max(62, estLines * (fontSize + 1.5)));

      if (doc.y + estBlockH > doc.page.height - doc.page.margins.bottom && doc.y > doc.page.margins.top + 40) {
        doc.addPage();
      }

      const headerY = doc.y;
      doc.save().fillColor('#f1f5f9').rect(left, headerY, contentWidth, fontSize + 6).fill().restore();
      doc.font(fonts.bold).fontSize(fontSize - 0.5).fillColor('#0f172a').text(
        normalizeTextForPdf(`Question ${ans.displayLabel} (${ans.allocatedMarks} ${Number(ans.allocatedMarks) === 1 ? 'Mark' : 'Marks'})`),
        left + 6,
        headerY + 3,
        { width: contentWidth - 12 }
      );
      doc.x = left;
      doc.y = headerY + fontSize + 9;

      if (q?.text) {
        doc.font(fonts.italic).fontSize(fontSize - 1).fillColor('#334155').text(
          normalizeTextForPdf(q.text),
          left + 6,
          doc.y,
          { width: contentWidth - 12, lineGap: compactLineGap }
        );
        doc.fillColor('#0f172a');
        doc.y += 2;
      }

      const cleanCorrect = normalizeTextForPdf(ans.correctAnswer || '');
      if (cleanCorrect.length <= 90 && !cleanCorrect.includes('\n')) {
        doc.font(fonts.bold).fontSize(fontSize - 0.5).text('Expected Answer: ', left + 6, doc.y, { continued: true, width: contentWidth - 12 });
        doc.font(fonts.regular).text(cleanCorrect, { continued: false, lineGap: compactLineGap });
      } else {
        doc.font(fonts.bold).fontSize(fontSize - 0.5).text('Expected Answer:', left + 6, doc.y);
        doc.font(fonts.regular).fontSize(fontSize - 0.5).text(cleanCorrect, left + 12, doc.y + 1, {
          width: contentWidth - 18,
          lineGap: compactLineGap,
        });
      }

      if (ans.explanation) {
        doc.y += 2;
        const cleanExp = normalizeTextForPdf(ans.explanation);
        if (cleanExp.length <= 120 && !cleanExp.includes('\n')) {
          doc.font(fonts.bold).fontSize(fontSize - 1).text('Explanation: ', left + 6, doc.y, { continued: true, width: contentWidth - 12 });
          doc.font(fonts.regular).text(cleanExp, { continued: false, lineGap: compactLineGap });
        } else {
          doc.font(fonts.bold).fontSize(fontSize - 1).text('Explanation:', left + 6, doc.y);
          doc.font(fonts.regular).fontSize(fontSize - 1).text(cleanExp, left + 12, doc.y + 1, {
            width: contentWidth - 18,
            lineGap: compactLineGap,
          });
        }
      }

      if (ans.expectedAnswerPoints?.length > 0) {
        doc.y += 2;
        doc.font(fonts.bold).fontSize(fontSize - 1).text('Key Evaluation Points:', left + 6, doc.y);
        doc.font(fonts.regular).fontSize(fontSize - 1);
        ans.expectedAnswerPoints.forEach((pt) => {
          doc.text(normalizeTextForPdf(`- ${pt}`), left + 14, doc.y, {
            width: contentWidth - 20,
            lineGap: compactLineGap,
          });
        });
      }

      if (ans.stepByStepSolution) {
        doc.y += 2;
        doc.font(fonts.bold).fontSize(fontSize - 1).text('Step-by-Step Solution:', left + 6, doc.y);
        doc.font(fonts.regular).fontSize(fontSize - 1).text(normalizeTextForPdf(ans.stepByStepSolution), left + 12, doc.y + 1, {
          width: contentWidth - 18,
          lineGap: compactLineGap,
        });
      }

      if (ans.codeSolution?.code) {
        doc.y += 3;
        doc.font(fonts.bold).fontSize(fontSize - 1).text(
          `Code Solution${ans.codeSolution.language ? ` (${ans.codeSolution.language})` : ''}:`,
          left + 6,
          doc.y
        );
        doc.font(fonts.mono).fontSize(Math.max(7.5, fontSize - 2.2)).text(
          normalizeTextForPdf(ans.codeSolution.code),
          left + 12,
          doc.y + 1,
          { width: contentWidth - 18 }
        );
        if (ans.codeSolution.expectedOutput) {
          doc.font(fonts.italic).fontSize(fontSize - 1.2).text(
            normalizeTextForPdf(`Expected Output: ${ans.codeSolution.expectedOutput}`),
            left + 12,
            doc.y + 1,
            { width: contentWidth - 18 }
          );
        }
      }

      if (ans.alternativeAcceptableAnswers?.length > 0) {
        doc.y += 2;
        doc.font(fonts.bold).fontSize(fontSize - 1).text('Alternative Acceptable Answers: ', left + 6, doc.y, { continued: true, width: contentWidth - 12 });
        doc.font(fonts.regular).text(normalizeTextForPdf(ans.alternativeAcceptableAnswers.join('; ')), { continued: false });
      }

      if (ans.markingScheme?.length > 0) {
        doc.y += 2;
        doc.font(fonts.bold).fontSize(fontSize - 1).text('Mark Allocation: ', left + 6, doc.y, { continued: true, width: contentWidth - 12 });
        doc.font(fonts.regular).text(
          normalizeTextForPdf(ans.markingScheme.map((m) => `${m.criterion} (${m.marks}m)`).join(' | ')),
          { continued: false }
        );
      }

      doc.x = left;
      if (ansIdx < sortedAnswers.length - 1) {
        doc.y += Math.max(6, qSpacing * 0.7);
        if (doc.y < doc.page.height - doc.page.margins.bottom - 18) {
          doc.save().lineWidth(0.5).strokeColor('#e2e8f0').moveTo(left, doc.y - 3).lineTo(left + contentWidth, doc.y - 3).stroke().restore();
        }
      }
    }

    applyFootersToAllPages({
      doc,
      template,
      fonts,
      leftLabel: [paper.header?.subjectCode, paper.header?.examinationTitle].filter(Boolean).join(' · '),
      confidential: true,
    });
  });
}
