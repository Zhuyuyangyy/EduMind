"""Offline ZIP/XML and LibreOffice PDF evidence checks; not editor certification."""
import json
import posixpath
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

root = Path(sys.argv[1])
ns = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
checks = []
for language in ("en", "zh"):
    stem = root / f"compatibility-{language}"
    report = json.loads(stem.with_suffix(".json").read_text())
    with zipfile.ZipFile(stem.with_suffix(".pptx")) as archive:
        assert archive.testzip() is None, "ZIP CRC failure"
        names = set(archive.namelist())
        xml_names = [name for name in names if name.endswith((".xml", ".rels"))]
        parsed = {name: ET.fromstring(archive.read(name)) for name in xml_names}
        unresolved = []
        for name, element in parsed.items():
            if not name.endswith(".rels"):
                continue
            base = "" if name == "_rels/.rels" else posixpath.dirname(posixpath.dirname(name))
            for rel in element:
                if rel.get("TargetMode") == "External":
                    continue
                target = rel.get("Target", "")
                resolved = target.lstrip("/") if target.startswith("/") else posixpath.normpath(posixpath.join(base, target))
                if resolved not in names:
                    unresolved.append({"part": name, "target": target})
        assert not unresolved, unresolved
        slides = sorted((name for name in names if re.fullmatch(r"ppt/slides/slide\d+\.xml", name)), key=lambda name: int(re.search(r"slide(\d+)", name)[1]))
        assert len(slides) == len(report["slides"])
        headers = None
        rows = []
        tables = 0
        for name in slides:
            for table in parsed[name].findall(".//a:tbl", ns):
                tables += 1
                table_rows = [["".join(node.text or "" for node in cell.findall(".//a:t", ns)) for cell in row.findall("a:tc", ns)] for row in table.findall("a:tr", ns)]
                if headers is None:
                    headers = table_rows[0]
                assert table_rows[0] == headers, f"Missing repeated header: {name}"
                rows.extend(table_rows[1:])
        rebuilt = []
        for row in rows:
            assert len(row) == 4
            if row[1]:
                rebuilt.append({"id": row[1], "text": row[2], "ids": row[3]})
            else:
                assert rebuilt, "Orphaned continuation"
                rebuilt[-1]["text"] += row[2]
                rebuilt[-1]["ids"] += row[3]
        assert rebuilt == report["expectedRows"], "Native table cells are not lossless"
        assert "Microsoft YaHei" in archive.read("ppt/theme/theme1.xml").decode()
        assert not any(name.startswith("ppt/fonts/") for name in names), "Unexpected embedded font"
    pdf_text = stem.with_suffix(".txt").read_text()
    missing = [f"ROW-{i:03d}" for i in range(40) if f"ROW-{i:03d}" not in pdf_text]
    assert not missing, missing
    assert "LONG-END" in pdf_text and "LONG-START" in pdf_text
    bbox = ET.parse(root / f"compatibility-{language}-bbox.html")
    pages = bbox.findall(".//{*}page")
    assert len(pages) == len(slides), "PDF page count differs from PPTX plan"
    outside = []
    for index, page in enumerate(pages, 1):
        width, height = float(page.get("width")), float(page.get("height"))
        for word in page.findall(".//{*}word"):
            box = [float(word.get(key)) for key in ("xMin", "yMin", "xMax", "yMax")]
            if box[0] < -0.5 or box[1] < -0.5 or box[2] > width + 0.5 or box[3] > height + 0.5:
                outside.append({"page": index, "word": word.text, "box": box})
    assert not outside, outside
    checks.append({"language": language, "status": "Passed ZIP/XML/native cell reconstruction/LibreOffice PDF smoke", "slides": len(slides), "pdfPages": len(pages), "nativeMappingTables": tables, "xmlPartsParsed": len(parsed), "unresolvedRelationships": unresolved, "allNativeMappingCellsLossless": True, "repeatedHeaders": True, "pdf40RowMarkersAndLongEnd": True, "pdfWordsOutsidePage": outside, "font": "Microsoft YaHei declared, not embedded; actual system fallback and editor metrics require visual verification", "powerPointActualDevice": "Pending", "wpsActualDevice": "Pending", "visualScope": "Selected mapping pages only; bounds do not certify all glyphs or absence of overlap"})

judge = root / "judge-approved-one.pptx"
with zipfile.ZipFile(judge) as archive:
    assert archive.testzip() is None
    text = "\n".join(archive.read(name).decode() for name in archive.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", name))
    assert re.search(r">E1(?:[<\s　【])", text)
    for identifier in ("E2", "E3", "E4", "HW-B1", "PRE-1"):
        assert not re.search(rf">{identifier}(?:[<\s　【])", text), identifier
    assert "x = 999" not in text
result = {"schemaVersion": "submission-pptx-evidence/v1", "checks": checks, "judgeApprovedOnlyNativeExport": "E1 present; E2/E3/E4/HW-B1/PRE-1/x=999 absent", "provenance": "Synthetic fixtures and automated browser/harness approval, NOT human teacher approval"}
(root / "pptx-validation.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
print(json.dumps(result, ensure_ascii=False, indent=2))
