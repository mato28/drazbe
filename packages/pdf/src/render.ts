import { type DocumentContent, type DocumentTable } from '@domik/core';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, type PDFFont, type PDFPage, rgb } from 'pdf-lib';
import { BOLD_BASE64, EXTRABOLD_BASE64, MEDIUM_BASE64, REGULAR_BASE64 } from './fonts.generated';

/*
 * Layout of every generated document (Slobid design "Dok…": izjava, pogodba, zapisnik).
 * The design is drawn at 794 × 1123 px for A4, so 1 px = 0.75 pt.
 */
const PX = 0.75;
const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = { top: 52 * PX, bottom: 76 * PX, left: 60 * PX, right: 60 * PX };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;
/** Label column of label / value rows. */
const LABEL_WIDTH = CONTENT_WIDTH * 0.34;
const SIZE = {
  logo: 15 * PX,
  meta: 10 * PX,
  title: 16.5 * PX,
  subtitle: 10.5 * PX,
  heading: 11.5 * PX,
  body: 10.5 * PX,
  table: 10 * PX,
  compact: 9.5 * PX,
  footer: 9 * PX,
};
const LEADING = 1.5;
const hex = (h: string) =>
  rgb(
    parseInt(h.slice(1, 3), 16) / 255,
    parseInt(h.slice(3, 5), 16) / 255,
    parseInt(h.slice(5, 7), 16) / 255,
  );
const COLOR = {
  ink: hex('#1B1F2A'),
  dark: hex('#0B1020'),
  muted: hex('#6B7385'),
  brand: hex('#5B67FF'),
  rule: hex('#E4E7EC'),
  rowRule: hex('#ECEEF2'),
};
/** Height of the running header (logo + rule) above the content on every page. */
const HEADER_HEIGHT = 15 * PX + 11 * PX;

/** Splits a word wider than maxWidth (hashes, IBANs) into pieces that fit. */
function breakWord(word: string, font: PDFFont, size: number, maxWidth: number): string[] {
  if (font.widthOfTextAtSize(word, size) <= maxWidth) return [word];
  const pieces: string[] = [];
  let piece = '';
  for (const ch of Array.from(word)) {
    if (piece !== '' && font.widthOfTextAtSize(piece + ch, size) > maxWidth) {
      pieces.push(piece);
      piece = ch;
    } else piece += ch;
  }
  if (piece !== '') pieces.push(piece);
  return pieces;
}

/** Greedy word wrap using real glyph widths. Honours explicit line breaks. */
function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    const words = paragraph
      .split(/\s+/)
      .filter(Boolean)
      .flatMap((w) => breakWord(w, font, size, maxWidth));
    for (const word of words) {
      const candidate = line === '' ? word : `${line} ${word}`;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth || line === '') line = candidate;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Document titles are set in capitals, except the abbreviation "št." (as in the design). */
const titleCase = (title: string) =>
  title.toLocaleUpperCase('sl-SI').replace(/(^|\s)ŠT\./g, '$1št.');

/**
 * Renders a DocumentContent (built by @domik/core) as an A4 PDF in the Slobid document design:
 * logo and reference on every page, centred title, numbered sections with label / value rows,
 * tables, signature lines, and a footer with the page number.
 * Pure function of its input: fixed metadata dates so the same content gives the same bytes.
 */
export async function renderDocumentPdf(content: DocumentContent): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const embed = (b64: string) => pdf.embedFont(Buffer.from(b64, 'base64'), { subset: false });
  const regular = await embed(REGULAR_BASE64);
  const medium = await embed(MEDIUM_BASE64);
  const bold = await embed(BOLD_BASE64);
  const extraBold = await embed(EXTRABOLD_BASE64);

  const supported = new Set(regular.getCharacterSet());
  /** Characters the embedded font cannot draw become "?" instead of breaking the PDF. */
  const safe = (text: string): string =>
    Array.from(text)
      .map((ch) => (ch === '\n' || supported.has(ch.codePointAt(0) ?? 0) ? ch : '?'))
      .join('');

  pdf.setTitle(safe(content.title));
  pdf.setProducer('Slobid');
  pdf.setCreator('Slobid');
  pdf.setCreationDate(new Date(0));
  pdf.setModificationDate(new Date(0));

  const top = PAGE.height - MARGIN.top - HEADER_HEIGHT - 4;
  let page: PDFPage = pdf.addPage([PAGE.width, PAGE.height]);
  let y = top;

  const newPage = (): void => {
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = top;
  };
  const ensure = (height: number): void => {
    if (y - height < MARGIN.bottom) newPage();
  };
  const rule = (atY: number, color = COLOR.rowRule, thickness = 0.75): void => {
    page.drawLine({
      start: { x: MARGIN.left, y: atY },
      end: { x: PAGE.width - MARGIN.right, y: atY },
      thickness,
      color,
    });
  };

  /** Draws wrapped text at x, advancing y. */
  const write = (
    text: string,
    opts: {
      font?: PDFFont;
      size?: number;
      x?: number;
      width?: number;
      color?: ReturnType<typeof rgb>;
      align?: 'left' | 'center';
    } = {},
  ): void => {
    const font = opts.font ?? regular;
    const size = opts.size ?? SIZE.body;
    const x = opts.x ?? MARGIN.left;
    const width = opts.width ?? CONTENT_WIDTH - (x - MARGIN.left);
    for (const line of wrap(safe(text), font, size, width)) {
      ensure(size * LEADING);
      y -= size * LEADING;
      const lx = opts.align === 'center' ? x + (width - font.widthOfTextAtSize(line, size)) / 2 : x;
      page.drawText(line, {
        x: lx,
        y: y + size * 0.32,
        size,
        font,
        color: opts.color ?? COLOR.ink,
      });
    }
  };

  /** A table with a repeated header row; columns get widths proportional to their weights. */
  const drawTable = (table: DocumentTable): void => {
    const size = table.compact ? SIZE.compact : SIZE.table;
    const pad = 4 * PX;
    const gap = 6 * PX;
    const total = table.columns.reduce((sum, c) => sum + c.width, 0);
    const widths = table.columns.map((c) => (c.width / total) * CONTENT_WIDTH);
    const xs = widths.map((_, i) => MARGIN.left + widths.slice(0, i).reduce((a, b) => a + b, 0));
    const lineHeight = size * LEADING;

    const drawRow = (cells: string[], header: boolean): void => {
      const font = header ? medium : regular;
      const wrapped = cells.map((c, i) => wrap(safe(c || '—'), font, size, (widths[i] ?? 0) - gap));
      const height = Math.max(...wrapped.map((l) => l.length)) * lineHeight + pad * 2;
      if (y - height < MARGIN.bottom) {
        newPage();
        if (!header) drawHeader();
      }
      wrapped.forEach((lines, i) => {
        const column = table.columns[i];
        const cellX = xs[i] ?? MARGIN.left;
        const cellW = (widths[i] ?? 0) - gap;
        lines.forEach((line, n) => {
          const w = font.widthOfTextAtSize(line, size);
          const x = column?.align === 'right' ? cellX + cellW - w : cellX;
          page.drawText(line, {
            x,
            y: y - pad - (n + 1) * lineHeight + size * 0.32,
            size,
            font,
            color: header ? COLOR.muted : COLOR.ink,
          });
        });
      });
      y -= height;
      rule(y, header ? COLOR.rule : COLOR.rowRule);
    };
    const drawHeader = (): void => {
      drawRow(
        table.columns.map((c) => c.label),
        true,
      );
    };

    y -= 3 * PX;
    ensure(lineHeight * 3 + pad * 4);
    drawHeader();
    for (const row of table.rows) drawRow(row, false);
    y -= 4;
  };

  // --- title ------------------------------------------------------------------------------
  y -= 18 * PX;
  write(titleCase(content.title), { font: bold, size: SIZE.title, align: 'center' });
  if (content.subtitle) {
    y -= 1;
    write(content.subtitle, { size: SIZE.subtitle, color: COLOR.muted, align: 'center' });
  }
  y -= 6 * PX;

  // --- sections ---------------------------------------------------------------------------
  for (const section of content.sections) {
    ensure(SIZE.heading * LEADING + SIZE.body * LEADING * 3);
    y -= 12 * PX;
    write(section.heading, { font: bold, size: SIZE.heading });
    y -= 2 * PX;

    for (const [label, value] of section.rows ?? []) {
      const valueLines = wrap(safe(value || '—'), medium, SIZE.body, CONTENT_WIDTH - LABEL_WIDTH);
      const labelLines = wrap(safe(label), regular, SIZE.body, LABEL_WIDTH - 8);
      const pad = 3 * PX;
      ensure(Math.max(valueLines.length, labelLines.length) * SIZE.body * LEADING + pad * 2);
      y -= pad;
      const rowTop = y;
      write(label, { width: LABEL_WIDTH - 8, color: COLOR.muted });
      const afterLabel = y;
      y = rowTop;
      write(value || '—', {
        font: medium,
        x: MARGIN.left + LABEL_WIDTH,
        width: CONTENT_WIDTH - LABEL_WIDTH,
      });
      y = Math.min(y, afterLabel) - pad;
      rule(y);
    }

    for (const paragraph of section.paragraphs ?? []) {
      y -= 2 * PX;
      write(paragraph);
    }

    (section.items ?? []).forEach((item, i) => {
      const marker = `${String(i + 1)}.`;
      ensure(SIZE.body * LEADING);
      y -= 2 * PX;
      const itemTop = y;
      write(marker, { width: 16 * PX });
      y = itemTop;
      write(item, { x: MARGIN.left + 16 * PX, width: CONTENT_WIDTH - 16 * PX });
    });

    if (section.table) drawTable(section.table);
  }

  // --- signature lines --------------------------------------------------------------------
  if (content.signature) {
    const half = CONTENT_WIDTH * 0.44;
    const rightX = PAGE.width - MARGIN.right - half;
    ensure(34 * PX + SIZE.body * LEADING * 3 + 18 * PX);
    y -= 18 * PX + 34 * PX;
    for (const x of [MARGIN.left, rightX]) {
      page.drawLine({
        start: { x, y },
        end: { x: x + half, y },
        thickness: 0.75,
        color: COLOR.ink,
      });
    }
    const lineY = y - 4 * PX;
    y = lineY;
    write(content.signature.placeAndDate, { width: half, color: COLOR.muted });
    const afterLeft = y;
    y = lineY;
    write(content.signature.signer, { x: rightX, width: half, color: COLOR.muted });
    y = Math.min(y, afterLeft);
  }

  // --- running header and footer on every page -------------------------------------------
  const footerText = safe(content.footer ?? 'Ustvarjeno na platformi Slobid');
  const footerLines = wrap(footerText, regular, SIZE.footer, CONTENT_WIDTH - 60);
  const reference = content.header ? safe(content.header.reference) : '';
  const tag = content.header?.tag ? safe(content.header.tag) : '';
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    // Logo: "Slo" + "bid" in brand blue + a small dot (design Logo).
    const base = PAGE.height - MARGIN.top - SIZE.logo;
    const slo = extraBold.widthOfTextAtSize('Slo', SIZE.logo);
    const bid = extraBold.widthOfTextAtSize('bid', SIZE.logo);
    p.drawText('Slo', {
      x: MARGIN.left,
      y: base,
      size: SIZE.logo,
      font: extraBold,
      color: COLOR.ink,
    });
    p.drawText('bid', {
      x: MARGIN.left + slo,
      y: base,
      size: SIZE.logo,
      font: extraBold,
      color: COLOR.brand,
    });
    p.drawCircle({
      x: MARGIN.left + slo + bid + 2.25 * PX,
      y: base + 1.5 * PX,
      size: 1.5,
      color: COLOR.dark,
    });

    // Reference on the right: "Dražba 1007 · St 1234/2026 · Sodni spis".
    const tagText = tag ? (reference ? ` · ${tag}` : tag) : '';
    const tagW = tagText ? medium.widthOfTextAtSize(tagText, SIZE.meta) : 0;
    const refW = regular.widthOfTextAtSize(reference, SIZE.meta);
    const right = PAGE.width - MARGIN.right;
    if (reference) {
      p.drawText(reference, {
        x: right - tagW - refW,
        y: base + 1,
        size: SIZE.meta,
        font: regular,
        color: COLOR.muted,
      });
    }
    if (tagText) {
      p.drawText(tagText, {
        x: right - tagW,
        y: base + 1,
        size: SIZE.meta,
        font: medium,
        color: COLOR.dark,
      });
    }
    const headerRule = base - 11 * PX + 4;
    p.drawLine({
      start: { x: MARGIN.left, y: headerRule },
      end: { x: right, y: headerRule },
      thickness: 0.75,
      color: COLOR.rule,
    });

    // Footer: text on the left, "stran 1/3" on the right, above a rule.
    const footerTop = MARGIN.bottom - 16 * PX;
    p.drawLine({
      start: { x: MARGIN.left, y: footerTop },
      end: { x: right, y: footerTop },
      thickness: 0.75,
      color: COLOR.rule,
    });
    footerLines.forEach((line, n) => {
      p.drawText(line, {
        x: MARGIN.left,
        y: footerTop - 8 * PX - SIZE.footer - n * SIZE.footer * LEADING,
        size: SIZE.footer,
        font: regular,
        color: COLOR.muted,
      });
    });
    const label = `stran ${String(i + 1)}/${String(pages.length)}`;
    p.drawText(label, {
      x: right - regular.widthOfTextAtSize(label, SIZE.footer),
      y: footerTop - 8 * PX - SIZE.footer,
      size: SIZE.footer,
      font: regular,
      color: COLOR.muted,
    });
  });

  return pdf.save();
}
