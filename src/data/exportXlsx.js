import { zipSync, strToU8 } from 'fflate';

function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function columnName(index) {
  let name = '';
  let value = index + 1;
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function makeWorksheet(sheet) {
  const sheetRows = sheet.rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
      const style = sheet.cellStyles?.[rowIndex]?.[columnIndex];
      const styleAttribute = style === undefined ? '' : ` s="${style}"`;
      return `<c r="${ref}"${styleAttribute} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
    }).join('');
    const height = sheet.rowHeights?.[rowIndex];
    const heightAttribute = height ? ` ht="${height}" customHeight="1"` : '';
    return `<row r="${rowIndex + 1}"${heightAttribute}>${cells}</row>`;
  }).join('');
  const columns = sheet.columnWidths?.length
    ? `<cols>${sheet.columnWidths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" bestFit="1" customWidth="1"/>`).join('')}</cols>`
    : '';
  const merges = sheet.merges?.length
    ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map(ref => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="3" topLeftCell="C4" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/>${columns}<sheetData>${sheetRows}</sheetData>${merges}<pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

function makeStyles() {
  const fonts = [
    '<font><sz val="10"/><name val="Arial"/></font>',
    '<font><b/><color rgb="FFFFFFFF"/><sz val="10"/><name val="Arial"/></font>',
    '<font><b/><color rgb="FF14532D"/><sz val="10"/><name val="Arial"/></font>',
    '<font><b/><color rgb="FF991B1B"/><sz val="10"/><name val="Arial"/></font>',
    '<font><b/><sz val="10"/><name val="Arial"/></font>',
  ].join('');
  const fills = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF5"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FF365A7D"/><bgColor indexed="64"/></patternFill></fill>',
  ].join('');
  const borders = [
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    '<border><left style="thin"><color rgb="FFD2D9E2"/></left><right style="thin"><color rgb="FFD2D9E2"/></right><top style="thin"><color rgb="FFD2D9E2"/></top><bottom style="thin"><color rgb="FFD2D9E2"/></bottom><diagonal/></border>',
  ].join('');
  const alignments = {
    left: '<alignment vertical="center" horizontal="left"/>',
    center: '<alignment vertical="center" horizontal="center" wrapText="1"/>',
  };
  const xfs = [
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1">${alignments.left}</xf>`,
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyAlignment="1">${alignments.center}</xf>`,
    `<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyAlignment="1">${alignments.center}</xf>`,
    `<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyAlignment="1">${alignments.center}</xf>`,
    `<xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyAlignment="1">${alignments.center}</xf>`,
    `<xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyAlignment="1">${alignments.center}</xf>`,
    `<xf numFmtId="0" fontId="1" fillId="6" borderId="1" xfId="0" applyAlignment="1">${alignments.center}</xf>`,
    `<xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyAlignment="1">${alignments.center}</xf>`,
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1">${alignments.center}</xf>`,
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1">${alignments.left.replace('vertical="center"', 'vertical="top"').replace('horizontal="left"', 'horizontal="left"').replace('/>', ' wrapText="1"/>')}</xf>`,
  ].join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="5">${fonts}</fonts><fills count="7">${fills}</fills><borders count="2">${borders}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="10">${xfs}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

export function createXlsx(worksheets) {
  const uniqueNames = new Set();
  const safeSheets = worksheets.map((sheet, index) => {
    let name = sheet.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || `Class ${index + 1}`;
    const baseName = name;
    let suffix = 2;
    while (uniqueNames.has(name)) {
      name = `${baseName.slice(0, 27)} ${suffix++}`;
    }
    uniqueNames.add(name);
    return { ...sheet, name };
  });

  const sheetOverrides = safeSheets.map((_, index) =>
    `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  ).join('') + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>';
  const workbookSheets = safeSheets.map((sheet, index) =>
    `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`
  ).join('');
  const workbookRelationships = safeSheets.map((_, index) =>
    `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`
  ).join('');

  const files = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheetOverrides}</Types>`),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheets}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbookRelationships}<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(makeStyles())
  };
  safeSheets.forEach((sheet, index) => {
    files[`xl/worksheets/sheet${index + 1}.xml`] = strToU8(makeWorksheet(sheet));
  });
  return zipSync(files, { level: 6 });
}
