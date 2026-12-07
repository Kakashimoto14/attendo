"""Compile the Attendo Phase 4 Markdown manuscript into a CDM-formatted DOCX.

Usage (from the repository root or this folder):
    docs/defense-pack/.venv/Scripts/python docs/defense-pack/build_manuscript.py

Inputs : 04-preliminary-and-ch1-ch2.md, 04-ch3-system-design.md,
         04-ch4-ch5-ch6.md, 04-references-and-appendices.md
Images : screenshots/Fig<chapter>.<n>[_anything].png  (e.g. Fig3.3_dashboard.png)
Output : Attendo_CDM_Integrated_Manuscript.docx

Formatting: A4; margins L 1.25 in, T/R/B 1.0 in; Times New Roman throughout;
chapter titles 14 pt bold uppercase centred on a new page; headings 12 pt bold
left; body 12 pt, 1.5 spacing, justified, 0.5 in first-line indent, 0 pt
before/after; tables 9.5 pt single-spaced with thin borders and a shaded bold
header row, title above; figures embedded or boxed placeholders with a 10.5 pt
caption below; references with 0.5 in hanging indent; page numbers bottom
centre (lower-roman for preliminary pages, arabic from Chapter 1).
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_LINE_SPACING
from docx.image.image import Image as DocxImage
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

HERE = Path(__file__).resolve().parent
SOURCES = [
    "04-preliminary-and-ch1-ch2.md",
    "04-ch3-system-design.md",
    "04-ch4-ch5-ch6.md",
    "04-references-and-appendices.md",
]
SCREENSHOTS = HERE / "screenshots"
OUTPUT = HERE / "Attendo_CDM_Integrated_Manuscript.docx"
FONT = "Times New Roman"
TEXT_WIDTH_IN = 8.27 - 1.25 - 1.0  # 6.02 in
MAX_FIGURE_HEIGHT_IN = 7.5

TABLE_TITLE_RE = re.compile(r"^Table ([0-9A-Z]+\.[0-9x]+)\.\s")
FIGURE_CAPTION_RE = re.compile(r"^Figure ([0-9A-Z]+\.[0-9x]+)\.\s")
INSERT_RE = re.compile(r"^`?\[INSERT SCREENSHOT:\s*(.+?)\]`?\s*$")
CHAPTER_RE = re.compile(r"^CHAPTER\s+(\d+)\s*[—–-]\s*(.+)$")
LIST_RE = re.compile(r"^(\s*)([-*]|\d+\.)\s+(.*)$")
INLINE_RE = re.compile(r"(\*\*.+?\*\*|`[^`]+`|\*[^*\s][^*]*?\*)")

PRELIM_FIELDS = {
    "TABLE OF CONTENTS": 'TOC \\o "1-3" \\h \\z \\u',
    "LIST OF FIGURES": 'TOC \\h \\z \\t "Figure Caption,1"',
    "LIST OF TABLES": 'TOC \\h \\z \\t "Table Title,1"',
}


# --------------------------------------------------------------------------- styles
def _set_font(style_or_run, size=None, bold=None, italic=None):
    font = style_or_run.font
    font.name = FONT
    font.color.rgb = RGBColor(0, 0, 0)
    if size is not None:
        font.size = Pt(size)
    if bold is not None:
        font.bold = bold
    if italic is not None:
        font.italic = italic
    element = style_or_run.element
    rpr = element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    for attr in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        rfonts.set(qn(attr), FONT)
    for theme_attr in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme"):
        if rfonts.get(qn(theme_attr)) is not None:
            del rfonts.attrib[qn(theme_attr)]


def _paragraph_format(style, *, align, first_indent=0.0, left_indent=0.0, hanging=None,
                      spacing=1.5, before=0, after=0, keep_next=False):
    pf = style.paragraph_format
    pf.alignment = align
    pf.left_indent = Inches(left_indent)
    pf.first_line_indent = Inches(-hanging if hanging else first_indent)
    if hanging:
        pf.left_indent = Inches(left_indent + hanging)
    pf.space_before = Pt(before)
    pf.space_after = Pt(after)
    if spacing == 1:
        pf.line_spacing_rule = WD_LINE_SPACING.SINGLE
    else:
        pf.line_spacing = spacing
    pf.keep_with_next = keep_next


def _custom_style(doc, name, base="Normal"):
    from docx.enum.style import WD_STYLE_TYPE
    styles = doc.styles
    if name in [s.name for s in styles]:
        return styles[name]
    style = styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
    style.base_style = styles[base]
    return style


def setup_document() -> Document:
    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = Inches(8.27), Inches(11.69)
    section.left_margin = Inches(1.25)
    section.top_margin = section.right_margin = section.bottom_margin = Inches(1.0)

    normal = doc.styles["Normal"]
    _set_font(normal, 12, False, False)
    _paragraph_format(normal, align=WD_ALIGN_PARAGRAPH.JUSTIFY, first_indent=0.5)

    for name, size, align, before, after in (
        ("Heading 1", 14, WD_ALIGN_PARAGRAPH.CENTER, 0, 12),
        ("Heading 2", 12, WD_ALIGN_PARAGRAPH.LEFT, 12, 0),
        ("Heading 3", 12, WD_ALIGN_PARAGRAPH.LEFT, 12, 0),
    ):
        style = doc.styles[name]
        _set_font(style, size, True, False)
        _paragraph_format(style, align=align, before=before, after=after, keep_next=True)

    prelim = _custom_style(doc, "Prelim Title")
    _set_font(prelim, 14, True, False)
    _paragraph_format(prelim, align=WD_ALIGN_PARAGRAPH.CENTER, after=12, keep_next=True)

    centered = _custom_style(doc, "Centered Text")
    _paragraph_format(centered, align=WD_ALIGN_PARAGRAPH.CENTER)

    plain = _custom_style(doc, "Plain Text")
    _paragraph_format(plain, align=WD_ALIGN_PARAGRAPH.JUSTIFY)

    table_title = _custom_style(doc, "Table Title")
    _set_font(table_title, 12, False, False)
    _paragraph_format(table_title, align=WD_ALIGN_PARAGRAPH.LEFT, before=12, after=6,
                      spacing=1, keep_next=True)

    caption = _custom_style(doc, "Figure Caption")
    _set_font(caption, 10.5, False, False)
    _paragraph_format(caption, align=WD_ALIGN_PARAGRAPH.CENTER, before=6, after=12, spacing=1)

    table_text = _custom_style(doc, "Table Text")
    _set_font(table_text, 9.5, False, False)
    _paragraph_format(table_text, align=WD_ALIGN_PARAGRAPH.LEFT, spacing=1)

    code = _custom_style(doc, "Code Text")
    _set_font(code, 10, False, False)
    _paragraph_format(code, align=WD_ALIGN_PARAGRAPH.LEFT, left_indent=0.25, spacing=1)

    reference = _custom_style(doc, "Reference")
    _paragraph_format(reference, align=WD_ALIGN_PARAGRAPH.LEFT, hanging=0.5)

    for level in range(3):
        bullet = _custom_style(doc, f"List Item {level}")
        _paragraph_format(bullet, align=WD_ALIGN_PARAGRAPH.JUSTIFY,
                          left_indent=0.25 + 0.25 * level, hanging=0.25)

    # ask Word to refresh TOC / list fields when the file is opened
    settings = doc.settings.element
    update = OxmlElement("w:updateFields")
    update.set(qn("w:val"), "true")
    settings.append(update)
    return doc


# --------------------------------------------------------------------------- helpers
def add_inline(paragraph, text: str, size=None):
    text = text.replace("\\|", "|").replace("&lt;", "<").replace("&gt;", ">")
    text = text.replace("<br/>", " ")
    for token in INLINE_RE.split(text):
        if not token:
            continue
        bold = italic = False
        if token.startswith("**") and token.endswith("**") and len(token) > 4:
            token, bold = token[2:-2], True
        elif token.startswith("`") and token.endswith("`") and len(token) > 2:
            token = token[1:-1]
        elif token.startswith("*") and token.endswith("*") and len(token) > 2:
            token, italic = token[1:-1], True
        run = paragraph.add_run(token)
        run.bold = bold or None
        run.italic = italic or None
        _set_font(run, size)
    return paragraph


def add_field(paragraph, instruction: str, placeholder: str):
    def fld(kind):
        el = OxmlElement("w:fldChar")
        el.set(qn("w:fldCharType"), kind)
        return el
    run = paragraph.add_run()
    run._r.append(fld("begin"))
    instr_run = paragraph.add_run()
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = f" {instruction} "
    instr_run._r.append(instr)
    paragraph.add_run()._r.append(fld("separate"))
    shown = paragraph.add_run(placeholder)
    _set_font(shown)
    paragraph.add_run()._r.append(fld("end"))


def set_page_number_format(section, fmt: str, start: int | None = None):
    sect_pr = section._sectPr
    pg = sect_pr.find(qn("w:pgNumType"))
    if pg is None:
        pg = OxmlElement("w:pgNumType")
        sect_pr.append(pg)
    pg.set(qn("w:fmt"), fmt)
    if start is not None:
        pg.set(qn("w:start"), str(start))


def add_page_number_footer(section):
    footer = section.footer
    paragraph = footer.paragraphs[0] if footer.paragraphs else footer.add_paragraph()
    paragraph.style = "Centered Text"
    paragraph.paragraph_format.first_line_indent = Inches(0)
    add_field(paragraph, "PAGE", "1")


def shade(cell, fill="D9D9D9"):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def set_borders(table, size=4):
    tbl_pr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), str(size))
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), "000000")
        borders.append(el)
    tbl_pr.append(borders)


def split_row(line: str) -> list[str]:
    line = line.strip().replace("\\|", "\x00")
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|"):
        line = line[:-1]
    return [cell.strip().replace("\x00", "\\|") for cell in line.split("|")]


def add_table(doc, rows: list[str]):
    header = split_row(rows[0])
    body = [split_row(r) for r in rows[2:]] if len(rows) > 1 else []
    columns = len(header)
    table = doc.add_table(rows=1 + len(body), cols=columns)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_borders(table)
    for r_index, cells in enumerate([header] + body):
        row = table.rows[r_index]
        for c_index in range(columns):
            cell = row.cells[c_index]
            paragraph = cell.paragraphs[0]
            paragraph.style = "Table Text"
            text = cells[c_index] if c_index < len(cells) else ""
            add_inline(paragraph, text, 9.5)
            if r_index == 0:
                for run in paragraph.runs:
                    run.bold = True
                shade(cell)
    tr_pr = table.rows[0]._tr.get_or_add_trPr()
    repeat = OxmlElement("w:tblHeader")
    repeat.set(qn("w:val"), "true")
    tr_pr.append(repeat)
    spacer = doc.add_paragraph(style="Plain Text")
    spacer.paragraph_format.space_after = Pt(6)


def find_image(number: str) -> Path | None:
    if not SCREENSHOTS.is_dir():
        return None
    for pattern in (f"Fig{number}.png", f"Fig{number}_*.png", f"Figure{number}*.png", f"Figure_{number}*.png"):
        matches = sorted(SCREENSHOTS.glob(pattern))
        if matches:
            return matches[0]
    return None


def add_figure_slot(doc, number: str, pending: dict | None, source_name: str, stats: dict):
    image = find_image(number)
    if image is not None:
        info = DocxImage.from_file(str(image))
        width_in = info.px_width / max(info.horz_dpi, 1)
        height_in = info.px_height / max(info.vert_dpi, 1)
        scale = min(TEXT_WIDTH_IN / width_in, MAX_FIGURE_HEIGHT_IN / height_in, 1.0)
        paragraph = doc.add_paragraph(style="Centered Text")
        paragraph.paragraph_format.keep_with_next = True
        paragraph.add_run().add_picture(str(image), width=Inches(width_in * scale))
        stats["embedded"] += 1
        return
    stats["placeholders"] += 1
    filename = f"Fig{number}.png"
    if pending and pending.get("kind") == "diagram":
        detail = f"Diagram: export the Mermaid source from {source_name} as screenshots/{filename}"
    elif pending and pending.get("text"):
        detail = pending["text"]
    else:
        detail = f"Save the screenshot as screenshots/{filename}"
    box = doc.add_table(rows=1, cols=1)
    box.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_borders(box, size=8)
    cell = box.rows[0].cells[0]
    tr_pr = box.rows[0]._tr.get_or_add_trPr()
    height = OxmlElement("w:trHeight")
    height.set(qn("w:val"), str(int(2.2 * 1440)))
    tr_pr.append(height)
    p1 = cell.paragraphs[0]
    p1.style = "Centered Text"
    p1.paragraph_format.space_before = Pt(60)
    run = p1.add_run(f"[INSERT SCREENSHOT: {filename}]")
    _set_font(run, 11, True)
    p2 = cell.add_paragraph(style="Centered Text")
    run = p2.add_run(detail.replace("`", ""))
    _set_font(run, 9.5, italic=True)
    # keep placeholder with its caption
    for paragraph in cell.paragraphs:
        paragraph.paragraph_format.keep_with_next = True


# --------------------------------------------------------------------------- compiler
def compile_manuscript() -> dict:
    doc = setup_document()
    first_section = doc.sections[0]
    set_page_number_format(first_section, "lowerRoman", 1)
    add_page_number_footer(first_section)

    stats = {"chapters": 0, "tables": 0, "figures": 0, "embedded": 0, "placeholders": 0,
             "paragraphs": 0}
    mode = "body"           # body | title | references
    started = False         # first printed page
    chapter_started = False
    pending: dict | None = None

    def page_break():
        nonlocal started
        if started:
            doc.add_paragraph(style="Plain Text").add_run().add_break(WD_BREAK.PAGE)
        started = True

    for source in SOURCES:
        lines = (HERE / source).read_text(encoding="utf-8").splitlines()
        i = 0
        while i < len(lines):
            raw = lines[i]
            line = raw.rstrip()
            stripped = line.strip()
            i += 1

            if not stripped or stripped == "---" or stripped.startswith(">"):
                continue

            # fenced code blocks
            if stripped.startswith("```"):
                lang = stripped[3:].strip().lower()
                block = []
                while i < len(lines) and not lines[i].strip().startswith("```"):
                    block.append(lines[i])
                    i += 1
                i += 1  # closing fence
                if lang == "mermaid":
                    pending = {"kind": "diagram"}
                else:
                    for code_line in block:
                        p = doc.add_paragraph(style="Code Text")
                        add_inline(p, code_line.replace("`", "'") or " ", 10)
                continue

            # headings
            if stripped.startswith("#"):
                level = len(stripped) - len(stripped.lstrip("#"))
                text = stripped[level:].strip()
                if level == 1:
                    if text.startswith("Attendo Manuscript"):
                        continue
                    chapter = CHAPTER_RE.match(text)
                    if chapter:
                        if not chapter_started:
                            new = doc.add_section(WD_SECTION.NEW_PAGE)
                            set_page_number_format(new, "decimal", 1)
                            chapter_started = True
                        else:
                            page_break()
                        p = doc.add_paragraph(style="Heading 1")
                        r = p.add_run(f"CHAPTER {chapter.group(1)}")
                        _set_font(r, 14, True)
                        r.add_break()
                        r2 = p.add_run(chapter.group(2).upper())
                        _set_font(r2, 14, True)
                        stats["chapters"] += 1
                        mode = "body"
                        continue
                    page_break()
                    upper = text.upper()
                    if upper == "TITLE PAGE":
                        mode = "title"
                        continue
                    if upper in ("REFERENCES", "APPENDICES"):
                        p = doc.add_paragraph(style="Heading 1")
                        add_inline(p, upper, 14)
                        mode = "references" if upper == "REFERENCES" else "body"
                        continue
                    p = doc.add_paragraph(style="Prelim Title")
                    add_inline(p, upper, 14)
                    mode = "body"
                    if upper in PRELIM_FIELDS:
                        f = doc.add_paragraph(style="Plain Text")
                        add_field(f, PRELIM_FIELDS[upper],
                                  "Right-click and choose Update Field (or press F9) to build this list.")
                    continue
                if level == 2 and text.startswith("Appendix "):
                    page_break()
                    mode = "body"
                style = "Heading 2" if level == 2 else "Heading 3"
                p = doc.add_paragraph(style=style)
                add_inline(p, text, 12)
                continue

            # table title / figure caption / screenshot marker
            insert = INSERT_RE.match(stripped)
            if insert:
                pending = {"kind": "screenshot", "text": insert.group(1)}
                continue
            caption = FIGURE_CAPTION_RE.match(stripped)
            if caption:
                add_figure_slot(doc, caption.group(1), pending, source, stats)
                p = doc.add_paragraph(style="Figure Caption")
                add_inline(p, stripped, 10.5)
                stats["figures"] += 1
                pending = None
                continue
            if TABLE_TITLE_RE.match(stripped):
                p = doc.add_paragraph(style="Table Title")
                add_inline(p, stripped, 12)
                stats["tables"] += 1
                continue

            # tables
            if stripped.startswith("|"):
                rows = [stripped]
                while i < len(lines) and lines[i].strip().startswith("|"):
                    rows.append(lines[i].strip())
                    i += 1
                add_table(doc, rows)
                continue

            # lists
            item = LIST_RE.match(line)
            if item and mode != "title":
                indent = min(len(item.group(1).replace("\t", "  ")) // 2, 2)
                marker = "•" if item.group(2) in "-*" else item.group(2)
                p = doc.add_paragraph(style=f"List Item {indent}")
                p.add_run(marker + "\t")
                add_inline(p, item.group(3))
                stats["paragraphs"] += 1
                continue

            # plain paragraphs
            if mode == "title":
                p = doc.add_paragraph(style="Centered Text")
                is_title = stripped.isupper() and len(stripped) > 40
                add_inline(p, stripped, 14 if is_title else 12)
                if is_title or stripped == "COLEGIO DE MONTALBAN":
                    for run in p.runs:
                        run.bold = True
            elif mode == "references":
                p = doc.add_paragraph(style="Reference")
                add_inline(p, stripped)
            else:
                p = doc.add_paragraph()
                add_inline(p, stripped)
            stats["paragraphs"] += 1

    # every section keeps the centred PAGE footer (linked to the first section)
    for section in doc.sections[1:]:
        section.footer.is_linked_to_previous = True
        section.page_width, section.page_height = Inches(8.27), Inches(11.69)
        section.left_margin = Inches(1.25)
        section.top_margin = section.right_margin = section.bottom_margin = Inches(1.0)
    doc.core_properties.title = "Web-Based Attendance Monitoring System with Self Check-In for Colegio de Montalban (Attendo)"
    doc.core_properties.subject = "CDM BSIT Integrated Final Project Manuscript"
    doc.save(OUTPUT)
    return stats


def main() -> int:
    missing = [s for s in SOURCES if not (HERE / s).is_file()]
    if missing:
        print("Missing source files:", ", ".join(missing), file=sys.stderr)
        return 1
    stats = compile_manuscript()
    size_kb = OUTPUT.stat().st_size / 1024
    print(f"Wrote {OUTPUT.name} ({size_kb:.1f} KB)")
    print("chapters={chapters} tables={tables} figures={figures} "
          "embedded_images={embedded} placeholders={placeholders} paragraphs={paragraphs}".format(**stats))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
