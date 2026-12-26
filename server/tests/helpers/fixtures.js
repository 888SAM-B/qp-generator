import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  Document as DocxDocument,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from 'docx';

export async function createNativePdfBuffer(pagesText = [], metadata = {}) {
  const pdfDoc = await PDFDocument.create();
  if (metadata.title) pdfDoc.setTitle(metadata.title);
  if (metadata.author) pdfDoc.setAuthor(metadata.author);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const lines of pagesText) {
    const page = pdfDoc.addPage([595, 842]);
    let y = 780;
    for (const line of lines) {
      page.drawText(line, { x: 50, y, size: 11, font, color: rgb(0, 0, 0) });
      y -= 18;
      if (y < 60) break;
    }
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

/**
 * Creates a PDF with NO extractable text (mimics a scanned image-only PDF page).
 */
export async function createScannedLikePdfBuffer(pageCount = 1) {
  const pdfDoc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    const page = pdfDoc.addPage([595, 842]);
    page.drawRectangle({
      x: 40,
      y: 600,
      width: 500,
      height: 150,
      color: rgb(0.92, 0.92, 0.92),
    });
  }
  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

/**
 * Creates a mixed PDF: Page 1 has native text, Page 2 is image-like (blank text).
 */
export async function createMixedPdfBuffer() {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const page1 = pdfDoc.addPage([595, 842]);
  page1.drawText('UNIT I - Introduction to Operating Systems', { x: 50, y: 780, size: 12, font });
  page1.drawText('Processes, threads, CPU scheduling algorithms, and context switching mechanisms.', {
    x: 50,
    y: 755,
    size: 11,
    font,
  });

  const page2 = pdfDoc.addPage([595, 842]);
  page2.drawRectangle({
    x: 50,
    y: 600,
    width: 480,
    height: 120,
    color: rgb(0.9, 0.9, 0.9),
  });

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

export async function createDocxBuffer() {
  const doc = new DocxDocument({
    sections: [
      {
        children: [
          new Paragraph({
            text: 'UNIT I - Database Fundamentals',
            heading: HeadingLevel.HEADING_1,
          }),
          new Paragraph({
            text: 'Introduction to relational databases, schemas, and data independence.',
          }),
          new Paragraph({
            text: 'Entity Relationship Model',
            heading: HeadingLevel.HEADING_2,
          }),
          new Paragraph({
            text: 'Entities, attributes, and relationships',
            bullet: { level: 0 },
          }),
          new Paragraph({
            text: 'Cardinality constraints and weak entity sets',
            bullet: { level: 0 },
          }),
          new Table({
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph({ children: [new TextRun('Topic')] })] }),
                  new TableCell({ children: [new Paragraph({ children: [new TextRun('Hours')] })] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Normalization')] }),
                  new TableCell({ children: [new Paragraph('6')] }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

export async function createPptxBuffer() {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
</Types>`
  );

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>`
  );

  zip.file(
    'ppt/slides/slide1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:txBody><a:p><a:r><a:t>UNIT 1 - Computer Networks</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:nvPr/></p:nvSpPr>
        <p:txBody>
          <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:t>OSI Reference Model layers</a:t></a:r></a:p>
          <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:t>TCP/IP protocol suite overview</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`
  );

  zip.file(
    'ppt/slides/slide2.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:txBody><a:p><a:r><a:t>Transport Layer Protocols</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:nvPr/></p:nvSpPr>
        <p:txBody>
          <a:p><a:r><a:t>Flow control and congestion control mechanisms.</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
      <p:graphicFrame>
        <a:graphic>
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
            <a:tbl>
              <a:tr>
                <a:tc><a:txBody><a:p><a:r><a:t>Protocol</a:t></a:r></a:p></a:txBody></a:tc>
                <a:tc><a:txBody><a:p><a:r><a:t>Reliable</a:t></a:r></a:p></a:txBody></a:tc>
              </a:tr>
              <a:tr>
                <a:tc><a:txBody><a:p><a:r><a:t>TCP</a:t></a:r></a:p></a:txBody></a:tc>
                <a:tc><a:txBody><a:p><a:r><a:t>Yes</a:t></a:r></a:p></a:txBody></a:tc>
              </a:tr>
            </a:tbl>
          </a:graphicData>
        </a:graphic>
      </p:graphicFrame>
    </p:spTree>
  </p:cSld>
</p:sld>`
  );

  return zip.generateAsync({ type: 'nodebuffer' });
}

export function createCorruptedPdfBuffer() {
  return Buffer.from('%PDF-1.4\n%%%corrupted-garbage-not-a-real-pdf-structure%%%', 'latin1');
}
