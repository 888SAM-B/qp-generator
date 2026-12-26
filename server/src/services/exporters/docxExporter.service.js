import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  formatDepartmentHeading,
  formatDurationLabel,
  formatExamDate,
  getDefaultTemplate,
  groupQuestionsBySection,
} from './templateDefaults.js';

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

function resolveDocxFont(fontFamily = 'Times') {
  if (fontFamily === 'Helvetica') return 'Calibri';
  if (fontFamily === 'Courier') return 'Courier New';
  return 'Times New Roman';
}

function ptToHalfPt(pt) {
  return Math.round((Number(pt) || 10.5) * 2);
}

function ptToTwip(pt) {
  return Math.round((Number(pt) || 50) * 20);
}

function buildHeaderParagraphs({ paper, template, font, fontSize, headingSize, logoBuffer, subtitleTag }) {
  const hdrCfg = template.headerConfiguration || {};
  const logoCfg = template.logoConfiguration || {};
  const h = paper.header || {};
  const institutionName = hdrCfg.institutionName || h.institutionName || '';

  const paras = [];

  if (logoBuffer?.buffer && logoCfg.position !== 'none') {
    const w = Math.min(80, Math.max(36, Number(logoCfg.width) || 56));
    paras.push(
      new Paragraph({
        alignment:
          logoCfg.position === 'right'
            ? AlignmentType.RIGHT
            : logoCfg.position === 'left'
              ? AlignmentType.LEFT
              : AlignmentType.CENTER,
        children: [
          new ImageRun({
            data: logoBuffer.buffer,
            transformation: { width: w, height: w },
            type: logoBuffer.isPng ? 'png' : 'jpg',
          }),
        ],
      })
    );
  }

  if (institutionName) {
    paras.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [new TextRun({ text: institutionName.toUpperCase(), bold: true, font, size: ptToHalfPt(headingSize) })],
      })
    );
  }

  if (h.department) {
    paras.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [new TextRun({ text: formatDepartmentHeading(h.department), bold: true, font, size: ptToHalfPt(fontSize) })],
      })
    );
  }

  paras.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: subtitleTag ? 60 : 120 },
      children: [new TextRun({ text: (h.examinationTitle || paper.title || 'EXAMINATION').toUpperCase(), bold: true, font, size: ptToHalfPt(headingSize - 0.5) })],
    })
  );

  if (subtitleTag) {
    paras.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 140 },
        children: [new TextRun({ text: subtitleTag, bold: true, color: '991B1B', font, size: ptToHalfPt(fontSize) })],
      })
    );
  }

  // Metadata two-column borderless table
  const leftLines = [
    h.subjectName ? `Subject: ${h.subjectName}` : '',
    h.subjectCode ? `Subject Code: ${h.subjectCode}` : '',
    h.semester ? `Semester: ${h.semester}` : '',
    h.academicYear ? `Academic Year: ${h.academicYear}` : '',
  ].filter(Boolean);

  const rightLines = [
    `Duration: ${formatDurationLabel(h.durationMinutes)}`,
    `Maximum Marks: ${paper.answerableMarks ?? h.maximumMarks ?? paper.totalMarks}`,
    h.examinationDate ? `Date: ${formatExamDate(h.examinationDate)}` : '',
  ].filter(Boolean);

  const metaRows = [];
  const count = Math.max(leftLines.length, rightLines.length, 1);
  for (let i = 0; i < count; i += 1) {
    metaRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: 55, type: WidthType.PERCENTAGE },
            borders: NO_BORDERS,
            children: [
              new Paragraph({
                children: [new TextRun({ text: leftLines[i] || '', bold: true, font, size: ptToHalfPt(fontSize - 0.5) })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 45, type: WidthType.PERCENTAGE },
            borders: NO_BORDERS,
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [new TextRun({ text: rightLines[i] || '', bold: true, font, size: ptToHalfPt(fontSize - 0.5) })],
              }),
            ],
          }),
        ],
      })
    );
  }

  paras.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_BORDERS,
      rows: metaRows,
    })
  );

  paras.push(
    new Paragraph({
      border: { bottom: { color: '0F172A', space: 4, style: BorderStyle.SINGLE, size: 10 } },
      spacing: { after: 140 },
      children: [],
    })
  );

  return paras;
}

function buildFooter({ font, label, confidential }) {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        border: { top: { color: 'CBD5E1', space: 4, style: BorderStyle.SINGLE, size: 4 } },
        children: [
          new TextRun({
            text: `${confidential ? 'CONFIDENTIAL — ANSWER KEY | ' : ''}${label ? `${label} | ` : ''}Page `,
            font,
            size: 16,
            color: '475569',
          }),
          new TextRun({ children: [PageNumber.CURRENT], font, size: 16, color: '475569' }),
          new TextRun({ text: ' of ', font, size: 16, color: '475569' }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], font, size: 16, color: '475569' }),
        ],
      }),
    ],
  });
}

/**
 * STUDENT-FACING QUESTION PAPER DOCX GENERATOR.
 * Accepts ONLY { paper, questions, template, logoBuffer } — NEVER receives Answer or AnswerKey data!
 */
export async function generateQuestionPaperDocx({ paper, questions = [], template = getDefaultTemplate(), logoBuffer = null }) {
  const typo = template.typographyConfiguration || {};
  const layout = template.layoutConfiguration || {};
  const font = resolveDocxFont(typo.fontFamily);
  const fontSize = Number(typo.fontSize) || 10.5;
  const headingSize = Number(typo.headingSize) || 13;

  const children = buildHeaderParagraphs({
    paper,
    template,
    font,
    fontSize,
    headingSize,
    logoBuffer,
    subtitleTag: null,
  });

  const instructions = paper.header?.generalInstructions || [];
  if (instructions.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 80, after: 60 },
        children: [new TextRun({ text: 'GENERAL INSTRUCTIONS:', bold: true, font, size: ptToHalfPt(fontSize - 0.5) })],
      })
    );
    instructions.forEach((inst, idx) => {
      children.push(
        new Paragraph({
          indent: { left: 300 },
          spacing: { after: 40 },
          children: [new TextRun({ text: `${idx + 1}. ${inst}`, font, size: ptToHalfPt(fontSize - 0.5) })],
        })
      );
    });
  }

  const sections = groupQuestionsBySection(paper, questions);

  sections.forEach((section, sIdx) => {
    if (sIdx > 0 && layout.pageBreakBetweenSections) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 220, after: section.instructions ? 40 : 120 },
        children: [new TextRun({ text: section.sectionName.toUpperCase(), bold: true, font, size: ptToHalfPt(fontSize + 0.5) })],
      })
    );

    if (section.instructions) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 120 },
          children: [new TextRun({ text: section.instructions, italics: true, font, size: ptToHalfPt(fontSize - 0.5) })],
        })
      );
    }

    let i = 0;
    while (i < section.questions.length) {
      const q = section.questions[i];
      const nextQ = section.questions[i + 1];
      const isEitherOrPair =
        q.choiceGroupId && nextQ && nextQ.choiceGroupId === q.choiceGroupId && q.selectionRule === 'either_or';

      const makeQuestionTableRow = (item, labelOverride) => {
        const bodyParagraphs = [
          new Paragraph({
            spacing: { after: item.options?.length ? 40 : 100 },
            children: [
              new TextRun({ text: `${labelOverride ?? `${item.displayLabel}.`} `, bold: true, font, size: ptToHalfPt(fontSize) }),
              new TextRun({ text: item.text, font, size: ptToHalfPt(fontSize) }),
            ],
          }),
        ];

        if (item.instructions) {
          bodyParagraphs.push(
            new Paragraph({
              indent: { left: 260 },
              spacing: { after: 40 },
              children: [new TextRun({ text: item.instructions, italics: true, font, size: ptToHalfPt(fontSize - 1), color: '475569' })],
            })
          );
        }

        if (item.options?.length > 0) {
          for (let oi = 0; oi < item.options.length; oi += 2) {
            const pair = [
              `${String.fromCharCode(65 + oi)}) ${item.options[oi]}`,
              item.options[oi + 1] !== undefined
                ? `      ${String.fromCharCode(66 + oi)}) ${item.options[oi + 1]}`
                : '',
            ].join('');
            bodyParagraphs.push(
              new Paragraph({
                indent: { left: 320 },
                spacing: { after: 30 },
                children: [new TextRun({ text: pair, font, size: ptToHalfPt(fontSize - 0.5) })],
              })
            );
          }
        }

        return new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 90, type: WidthType.PERCENTAGE },
              borders: NO_BORDERS,
              children: bodyParagraphs,
            }),
            new TableCell({
              width: { size: 10, type: WidthType.PERCENTAGE },
              borders: NO_BORDERS,
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [new TextRun({ text: `(${item.marks})`, bold: true, font, size: ptToHalfPt(fontSize) })],
                }),
              ],
            }),
          ],
        });
      };

      const rows = [makeQuestionTableRow(q, isEitherOrPair ? `${q.questionNumber}. (a)` : `${q.displayLabel}.`)];
      if (isEitherOrPair) {
        rows.push(
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                columnSpan: 2,
                borders: NO_BORDERS,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 40, after: 40 },
                    children: [new TextRun({ text: 'OR', bold: true, font, size: ptToHalfPt(fontSize - 0.5) })],
                  }),
                ],
              }),
            ],
          })
        );
        rows.push(makeQuestionTableRow(nextQ, '   (b)'));
        i += 2;
      } else {
        i += 1;
      }

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: NO_BORDERS,
          rows,
        })
      );
    }
  });

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      border: { top: { color: '0F172A', space: 6, style: BorderStyle.SINGLE, size: 10 } },
      spacing: { before: 240 },
      children: [
        new TextRun({
          text: `TOTAL: ${paper.answerableMarks ?? paper.totalMarks} MARKS`,
          bold: true,
          font,
          size: ptToHalfPt(fontSize),
        }),
      ],
    })
  );

  const label = [paper.header?.subjectCode, paper.header?.examinationTitle].filter(Boolean).join(' · ');

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: ptToTwip(layout.marginTop),
              bottom: ptToTwip(layout.marginBottom),
              left: ptToTwip(layout.marginLeft),
              right: ptToTwip(layout.marginRight),
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [new TextRun({ text: paper.header?.subjectCode || '', font, size: 16, color: '64748B' })],
              }),
            ],
          }),
        },
        footers: { default: buildFooter({ font, label, confidential: false }) },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}

/**
 * SEPARATE CONFIDENTIAL FACULTY ANSWER KEY DOCX GENERATOR.
 */
export async function generateAnswerKeyDocx({ paper, questions = [], answers = [], template = getDefaultTemplate(), logoBuffer = null }) {
  const typo = template.typographyConfiguration || {};
  const layout = template.layoutConfiguration || {};
  const font = resolveDocxFont(typo.fontFamily);
  const fontSize = Number(typo.fontSize) || 10.5;
  const headingSize = Number(typo.headingSize) || 13;
  const qMap = new Map(questions.map((q) => [String(q._id || q.id), q]));

  const children = buildHeaderParagraphs({
    paper,
    template,
    font,
    fontSize,
    headingSize,
    logoBuffer,
    subtitleTag: 'CONFIDENTIAL — FACULTY ANSWER KEY & MARKING SCHEME',
  });

  const sortedAnswers = [...answers].sort(
    (a, b) => (a.questionNumber ?? 0) - (b.questionNumber ?? 0) || String(a.displayLabel).localeCompare(String(b.displayLabel))
  );

  for (const ans of sortedAnswers) {
    const q = qMap.get(String(ans.questionId));
    children.push(
      new Paragraph({
        shading: { fill: 'F1F5F9' },
        spacing: { before: 180, after: 60 },
        children: [
          new TextRun({
            text: `Question ${ans.displayLabel} (${ans.allocatedMarks} Marks)`,
            bold: true,
            font,
            size: ptToHalfPt(fontSize),
          }),
        ],
      })
    );

    if (q?.text) {
      children.push(
        new Paragraph({
          spacing: { after: 60 },
          children: [new TextRun({ text: q.text, italics: true, color: '334155', font, size: ptToHalfPt(fontSize - 0.5) })],
        })
      );
    }

    children.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [
          new TextRun({ text: 'Expected Answer: ', bold: true, font, size: ptToHalfPt(fontSize - 0.5) }),
          new TextRun({ text: ans.correctAnswer, font, size: ptToHalfPt(fontSize) }),
        ],
      })
    );

    if (ans.explanation) {
      children.push(
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({ text: 'Explanation: ', bold: true, font, size: ptToHalfPt(fontSize - 0.5) }),
            new TextRun({ text: ans.explanation, font, size: ptToHalfPt(fontSize - 0.5) }),
          ],
        })
      );
    }

    if (ans.expectedAnswerPoints?.length > 0) {
      children.push(
        new Paragraph({
          spacing: { after: 30 },
          children: [new TextRun({ text: 'Key Evaluation Points:', bold: true, font, size: ptToHalfPt(fontSize - 0.5) })],
        })
      );
      ans.expectedAnswerPoints.forEach((pt) => {
        children.push(
          new Paragraph({
            indent: { left: 320 },
            spacing: { after: 20 },
            children: [new TextRun({ text: `• ${pt}`, font, size: ptToHalfPt(fontSize - 0.5) })],
          })
        );
      });
    }

    if (ans.stepByStepSolution) {
      children.push(
        new Paragraph({
          spacing: { after: 50 },
          children: [
            new TextRun({ text: 'Step-by-Step Solution: ', bold: true, font, size: ptToHalfPt(fontSize - 0.5) }),
            new TextRun({ text: ans.stepByStepSolution, font, size: ptToHalfPt(fontSize - 0.5) }),
          ],
        })
      );
    }

    if (ans.codeSolution?.code) {
      children.push(
        new Paragraph({
          shading: { fill: 'F8FAFC' },
          spacing: { before: 40, after: 40 },
          children: [
            new TextRun({
              text: ans.codeSolution.code,
              font: 'Courier New',
              size: ptToHalfPt(Math.max(8, fontSize - 2)),
            }),
          ],
        })
      );
    }

    if (ans.markingScheme?.length > 0) {
      const schemeRows = [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 80, type: WidthType.PERCENTAGE },
              shading: { fill: 'F8FAFC' },
              children: [new Paragraph({ children: [new TextRun({ text: 'Criterion', bold: true, font, size: ptToHalfPt(fontSize - 1) })] })],
            }),
            new TableCell({
              width: { size: 20, type: WidthType.PERCENTAGE },
              shading: { fill: 'F8FAFC' },
              children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'Marks', bold: true, font, size: ptToHalfPt(fontSize - 1) })] })],
            }),
          ],
        }),
        ...ans.markingScheme.map(
          (m) =>
            new TableRow({
              children: [
                new TableCell({
                  children: [new Paragraph({ children: [new TextRun({ text: m.criterion, font, size: ptToHalfPt(fontSize - 1) })] })],
                }),
                new TableCell({
                  children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: String(m.marks), font, size: ptToHalfPt(fontSize - 1) })] })],
                }),
              ],
            })
        ),
      ];
      children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: schemeRows }));
    }
  }

  const label = [paper.header?.subjectCode, paper.header?.examinationTitle].filter(Boolean).join(' · ');

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: ptToTwip(layout.marginTop),
              bottom: ptToTwip(layout.marginBottom),
              left: ptToTwip(layout.marginLeft),
              right: ptToTwip(layout.marginRight),
            },
          },
        },
        footers: { default: buildFooter({ font, label, confidential: true }) },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
