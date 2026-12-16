"""
Extracts and cross-links all Winter Camp (WWC 2026) documents into a unified,
zero-loss JSON + JS dataset keyed by normalized student UID.
"""
import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
import pymupdf

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_DIR = os.environ.get("WWC_SRC_DIR", os.path.join(ROOT_DIR, "raw_schedules"))
OUT_DIR = os.path.join(ROOT_DIR, "data")
os.makedirs(OUT_DIR, exist_ok=True)

NS = {
    "m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
}


def clean_str(val):
    if val is None:
        return ""
    s = str(val).replace("\r\n", "\n").replace("\r", "\n")
    # Collapse excess spaces inside lines while keeping intentional line breaks
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in s.split("\n")]
    return "\n".join(ln for ln in lines if ln != "")


def norm_group(g):
    """Normalize 'G-1' or 'G1' -> 'G1'."""
    m = re.match(r"^[Gg]-?(\d+)$", clean_str(g))
    return f"G{int(m.group(1))}" if m else clean_str(g)


def group_num(g):
    m = re.search(r"(\d+)", str(g))
    return int(m.group(1)) if m else 9999


def excel_serial_to_date(serial):
    return datetime(1899, 12, 30) + timedelta(days=int(round(float(serial))))


def format_excel_value(raw_val, t_attr, style_idx, xfs, shared_strings):
    if raw_val is None:
        return ""
    if t_attr == "s":
        return clean_str(shared_strings[int(raw_val)])
    if t_attr in ("str", "b", "e"):
        return clean_str(raw_val)

    # Numeric value: check style formatCode & IEEE-754 float noise
    txt = str(raw_val).strip()
    if not txt:
        return ""
    fmt_id, fmt_code = xfs[style_idx] if style_idx < len(xfs) else ("0", "General")
    fmt_lower = (fmt_code or "").lower()

    # Check Excel date-formatted serials (e.g. 'm\, d', 'm\-d', 'm\, d\, yy')
    try:
        num = float(txt)
    except ValueError:
        return clean_str(txt)

    if num > 30000 and any(tok in fmt_lower for tok in ("m", "d", "y")):
        dt = excel_serial_to_date(num)
        if "m\\,\\ d\\,\\ yy" in fmt_lower or "m, d, yy" in fmt_lower:
            return f"{dt.month}, {dt.day}, {dt.strftime('%y')}"
        if "m\\,\\ d" in fmt_lower or "m, d" in fmt_lower:
            return f"{dt.month}, {dt.day}"
        if "m\\-d" in fmt_lower or "m-d" in fmt_lower:
            return f"{dt.month}-{dt.day}"
        return dt.strftime("%d-%b-%Y")

    # Clean integer or float noise (e.g. 20.399999999999999 -> 20.4)
    if num.is_integer() and "." not in txt:
        return str(int(num))
    rounded = round(num, 6)
    if rounded.is_integer():
        return str(int(rounded))
    return f"{rounded:g}"


def col_to_idx(col):
    n = 0
    for ch in col:
        n = n * 26 + (ord(ch.upper()) - ord("A") + 1)
    return n


def parse_ref(ref):
    m = re.match(r"([A-Z]+)(\d+)", ref)
    return int(m.group(2)), col_to_idx(m.group(1))


def load_xlsx_styles_and_ss(z):
    shared_strings = []
    if "xl/sharedStrings.xml" in z.namelist():
        ss_root = ET.fromstring(z.read("xl/sharedStrings.xml"))
        for si in ss_root.findall("m:si", NS):
            parts = [t.text or "" for t in si.iter(f"{{{NS['m']}}}t")]
            shared_strings.append("".join(parts))

    xfs = []
    if "xl/styles.xml" in z.namelist():
        st = ET.fromstring(z.read("xl/styles.xml"))
        nf = {n.attrib["numFmtId"]: n.attrib["formatCode"] for n in st.findall(".//m:numFmt", NS)}
        for xf in st.findall(".//m:cellXfs/m:xf", NS):
            fid = xf.attrib.get("numFmtId", "0")
            xfs.append((fid, nf.get(fid, f"builtin:{fid}")))
    return shared_strings, xfs


def read_sheet_grid(z, target, ss, xfs):
    root = ET.fromstring(z.read(target))
    raw_grid = {}
    max_r, max_c = 0, 0
    for r in root.findall(".//m:sheetData/m:row", NS):
        for c in r.findall("m:c", NS):
            rn, cn = parse_ref(c.attrib.get("r", ""))
            t = c.attrib.get("t", "")
            si = int(c.attrib.get("s", 0))
            v = c.find("m:v", NS)
            is_el = c.find("m:is", NS)
            if v is not None and v.text is not None:
                val = format_excel_value(v.text, t, si, xfs, ss)
            elif is_el is not None:
                val = clean_str("".join(x.text or "" for x in is_el.iter(f"{{{NS['m']}}}t")))
            else:
                val = ""
            if val != "":
                raw_grid[(rn, cn)] = val
                max_r = max(max_r, rn)
                max_c = max(max_c, cn)

    merges = []
    for mc in root.findall(".//m:mergeCells/m:mergeCell", NS):
        a, b = mc.attrib["ref"].split(":")
        r1, c1 = parse_ref(a)
        r2, c2 = parse_ref(b)
        merges.append((r1, c1, r2, c2))
    return raw_grid, merges, max_r, max_c


# ---------------------------------------------------------
# 1. Parse WWC-B1: Group-wise Schedule (G1..G48)
# ---------------------------------------------------------
def parse_wwc_b1():
    doc = pymupdf.open(os.path.join(SRC_DIR, "Annexure No WWC-B1_Group Wise Schedule_BE-AIT & Non-CSE.pdf"))
    page = doc[0]
    tabs = page.find_tables()
    raw_rows = tabs[0].extract()
    # Row 0: title, Row 1 & 2: headers, Row 3..50: G-1..G-48
    groups = {}
    last_m_venue, last_m_subj = "", ""
    last_a_venue, last_a_subj = "", ""

    for r in raw_rows[3:]:
        cat = clean_str(r[0])
        branch_cluster = clean_str(r[1])
        grp_raw = clean_str(r[2])
        grp = norm_group(grp_raw)
        count = int(clean_str(r[3]))
        score_range = clean_str(r[4])

        # Vertical merges in morning (cols 5, 6) and afternoon (cols 7, 8)
        m_venue = clean_str(r[5])
        m_subj = clean_str(r[6])
        if m_venue:
            last_m_venue = m_venue
        else:
            m_venue = last_m_venue
        if m_subj:
            last_m_subj = m_subj
        else:
            m_subj = last_m_subj

        a_venue = clean_str(r[7])
        a_subj = clean_str(r[8])
        if a_venue:
            last_a_venue = a_venue
        else:
            a_venue = last_a_venue
        if a_subj:
            last_a_subj = a_subj
        else:
            a_subj = last_a_subj

        groups[grp] = {
            "group": grp,
            "groupLabel": grp_raw,
            "category": cat,
            "branchCluster": branch_cluster,
            "scheduleCount": count,
            "scoreRangeELQ": score_range,
            "morning": {"time": "9:30 AM – 12:35 PM", "venue": m_venue, "subject": m_subj},
            "afternoon": {"time": "1:25 PM – 4:30 PM", "venue": a_venue, "subject": a_subj},
        }

    # Compute shared rooms (same venue + same time slot)
    m_map, a_map = {}, {}
    for g, info in groups.items():
        m_map.setdefault((info["morning"]["venue"], info["morning"]["subject"]), []).append(g)
        a_map.setdefault((info["afternoon"]["venue"], info["afternoon"]["subject"]), []).append(g)
    for g, info in groups.items():
        mk = (info["morning"]["venue"], info["morning"]["subject"])
        ak = (info["afternoon"]["venue"], info["afternoon"]["subject"])
        info["morning"]["sharedWith"] = [x for x in m_map[mk] if x != g]
        info["afternoon"]["sharedWith"] = [x for x in a_map[ak] if x != g]
    return groups


# ---------------------------------------------------------
# 2. Parse WWC-B2: Student Master List (G1..G113, 3858 rows)
# ---------------------------------------------------------
def parse_wwc_b2():
    doc = pymupdf.open(os.path.join(SRC_DIR, "Annexure No WWC-B2_Students' List_ BE- AIT & Non-CSE.pdf"))
    students = []
    for pno, page in enumerate(doc):
        for tab in page.find_tables():
            for row in tab.extract():
                if not row:
                    continue
                c0 = clean_str(row[0])
                if not c0.isdigit():
                    continue
                sr = int(c0)
                grp = norm_group(row[1])
                uid = clean_str(row[2]).upper()
                name = clean_str(row[3])
                branch = clean_str(row[4])
                e = clean_str(row[5])
                q = clean_str(row[6])
                l = clean_str(row[7])
                avg1 = clean_str(row[8])
                avg2 = clean_str(row[9]) if len(row) > 9 else ""
                students.append({
                    "srNo": sr,
                    "group": grp,
                    "uid": uid,
                    "name": name,
                    "branch": branch,
                    "amcat": {
                        "E": int(e) if e.isdigit() else e,
                        "Q": int(q) if q.isdigit() else q,
                        "L": int(l) if l.isdigit() else l,
                        "avg1_EQL": float(avg1) if re.match(r"^\d+(\.\d+)?$", avg1) else avg1,
                        "avg2_QL": float(avg2) if re.match(r"^\d+(\.\d+)?$", avg2) else avg2,
                    },
                    "page": pno + 1,
                })
    return students


# ---------------------------------------------------------
# 3. Parse WWC-B3 & WWC-B4: Inter-Branch Mock GD Plans
# ---------------------------------------------------------
def parse_gd_plan(filename, date_label):
    doc = pymupdf.open(os.path.join(SRC_DIR, filename))
    gd_groups = []

    for pno, page in enumerate(doc):
        tab = page.find_tables()[0]
        extracted = tab.extract()

        # Check if header bled a split venue name (e.g. 'Venue\nD2-301' on WWC-B4 page 2)
        header_split_venue = ""
        for hdr_row in extracted[:3]:
            if len(hdr_row) > 13 and hdr_row[13] and "Venue" in hdr_row[13]:
                parts = [clean_str(x) for x in hdr_row[13].split("\n") if clean_str(x) and clean_str(x) != "Venue"]
                if parts:
                    header_split_venue = parts[0]

        curr_box_venue = None
        for r_idx, row in enumerate(extracted):
            glabel = clean_str(row[0])
            if not glabel.startswith("GD "):
                continue

            raw_cell = row[13] if len(row) > 13 else None
            if raw_cell is not None:
                # Non-None marks the start of a table cell box in the Venue column
                cell_txt = clean_str(raw_cell)
                if cell_txt:
                    curr_box_venue = cell_txt
                else:
                    # Empty box at page boundary: header split on page 2+, else pending page-break fill
                    curr_box_venue = header_split_venue if (pno > 0 and header_split_venue) else ""

            seats = []
            for s_idx in range(1, 11):
                val = clean_str(row[s_idx]).upper()
                if val and val != "-":
                    seats.append({"seat": f"S{s_idx}", "uid": val})

            gd_groups.append({
                "page": pno + 1,
                "gdGroup": glabel,
                "seats": seats,
                "time": clean_str(row[11]),
                "date": clean_str(row[12]) or date_label,
                "venue": curr_box_venue or "",
            })

    # Resolve any empty venue cell split across page break (e.g. bottom of page 1 continues on page 2)
    for idx, g in enumerate(gd_groups):
        if not g["venue"]:
            if g["page"] == 1:
                for nxt in gd_groups[idx + 1:]:
                    if nxt["venue"]:
                        g["venue"] = nxt["venue"]
                        break
            else:
                for prv in reversed(gd_groups[:idx]):
                    if prv["venue"]:
                        g["venue"] = prv["venue"]
                        break
        g.pop("page", None)
    return gd_groups


# ---------------------------------------------------------
# 4. Parse WWC-B5 & WWC-B6: CEA Seating Plans
# ---------------------------------------------------------
def parse_cea_plan(filename, date_iso, date_display, reporting_time):
    doc = pymupdf.open(os.path.join(SRC_DIR, filename))
    rows = []
    for pno, page in enumerate(doc):
        for tab in page.find_tables():
            for row in tab.extract():
                if not row:
                    continue
                c0 = clean_str(row[0])
                if not c0.isdigit():
                    continue
                rows.append({
                    "srNo": int(c0),
                    "uid": clean_str(row[1]).upper(),
                    "name": clean_str(row[2]),
                    "branch": clean_str(row[3]),
                    "block": clean_str(row[4]),
                    "roomNo": clean_str(row[5]),
                    "roomType": clean_str(row[6]),
                    "laptopStatus": clean_str(row[7]),
                    "date": date_display,
                    "dateIso": date_iso,
                    "reportingTime": reporting_time,
                    "page": pno + 1,
                })
    return rows


# ---------------------------------------------------------
# 5. Parse WWC-2026-Student Master.xlsx
# ---------------------------------------------------------
def parse_master_xlsx():
    path = os.path.join(SRC_DIR, "WWC-2026-Student Master.xlsx")
    records = {}
    with zipfile.ZipFile(path, "r") as z:
        ss, xfs = load_xlsx_styles_and_ss(z)
        grid, _, max_r, _ = read_sheet_grid(z, "xl/worksheets/sheet1.xml", ss, xfs)
        for r in range(2, max_r + 1):
            uid = grid.get((r, 2), "").upper()
            if not uid:
                continue
            records[uid] = {
                "masterSrNo": int(grid[(r, 1)]) if grid.get((r, 1), "").isdigit() else grid.get((r, 1), ""),
                "uid": uid,
                "name": grid.get((r, 3), ""),
                "subject": grid.get((r, 4), ""),
                "section": grid.get((r, 5), ""),
                "roomBlock": grid.get((r, 6), ""),
            }
    return records


# ---------------------------------------------------------
# 6. Parse WWC-B9 (Aptitude Lecture Plans) & WWC-B10 (Soft Skills)
# ---------------------------------------------------------
def expand_merges(raw_grid, merges):
    """Expand vertical/horizontal merges into lookup helper."""
    top_left_map = {}
    for r1, c1, r2, c2 in merges:
        val = raw_grid.get((r1, c1), "")
        for rr in range(r1, r2 + 1):
            for cc in range(c1, c2 + 1):
                top_left_map[(rr, cc)] = (r1, c1, r2, c2, val)
    return top_left_map


def parse_aptitude_plans():
    path = os.path.join(SRC_DIR, "Annexure No WWC-B_9 _Lecture Plan Summary_Aptitude.xlsx")
    plans = {}
    with zipfile.ZipFile(path, "r") as z:
        ss, xfs = load_xlsx_styles_and_ss(z)
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        rmap = {rel.attrib["Id"]: rel.attrib["Target"] for rel in rels}

        for sh in wb.findall(".//m:sheet", NS):
            name = sh.attrib["name"]
            if not name.startswith("WWC_"):
                continue
            rid = sh.attrib[f"{{{NS['r']}}}id"]
            tgt = ("xl/" + rmap[rid].lstrip("/")).replace("xl/xl/", "xl/")
            raw_grid, merges, max_r, _ = read_sheet_grid(z, tgt, ss, xfs)
            m_map = expand_merges(raw_grid, merges)

            def get_val(r, c, propagate_merge=True):
                if (r, c) in raw_grid:
                    return raw_grid[(r, c)]
                if propagate_merge and (r, c) in m_map:
                    return m_map[(r, c)][4]
                return ""

            title = raw_grid.get((2, 1), name)
            lectures = []
            curr_lec = None
            curr_topic = None
            curr_sub = None
            curr_book = ""

            # Start reading after header row 3
            for r in range(4, max_r + 1):
                c1 = get_val(r, 1, True)
                c2 = get_val(r, 2, True)
                c3 = get_val(r, 3, True)
                c4 = get_val(r, 4, True)
                c5 = get_val(r, 5, True)
                c6 = raw_grid.get((r, 6), "")
                c7 = raw_grid.get((r, 7), "")
                c8 = raw_grid.get((r, 8), "")
                c9 = get_val(r, 9, True)

                # Skip completely empty separator rows
                if not any([raw_grid.get((r, col), "") for col in range(1, 10)]):
                    continue

                if c1 and (not curr_lec or curr_lec["lectureNo"] != c1):
                    curr_lec = {"lectureNo": c1, "topics": []}
                    lectures.append(curr_lec)
                    curr_topic = None
                    curr_sub = None

                if not curr_lec:
                    continue

                # Detect topic change
                if c2 and (not curr_topic or curr_topic["topic"] != c2):
                    curr_topic = {
                        "topic": c2,
                        "subTopics": [],
                        "questionCount": c5 if c5 and c5 != "." else "",
                    }
                    curr_lec["topics"].append(curr_topic)
                    curr_sub = None
                elif curr_topic and not curr_topic["questionCount"] and c5 and c5 != ".":
                    curr_topic["questionCount"] = c5

                if not curr_topic:
                    continue

                # Handle Sub-Topic (or Class Activity which has no sub-topic)
                sub_name = c3 or ("Class Activity" if "activity" in c2.lower() else "")
                if sub_name and (not curr_sub or curr_sub["subTopic"] != sub_name or (raw_grid.get((r, 3), "") and curr_sub["subTopic"] == sub_name and raw_grid.get((r, 4), ""))):
                    # Check if this is a brand new subtopic row
                    if not curr_sub or curr_sub["subTopic"] != sub_name:
                        curr_sub = {
                            "subTopic": sub_name,
                            "durationMins": c4,
                            "noOfQuestions": c5 if c5 and c5 != "." else "",
                            "entries": [],
                        }
                        curr_topic["subTopics"].append(curr_sub)
                if not curr_sub:
                    curr_sub = {
                        "subTopic": sub_name or "General",
                        "durationMins": c4,
                        "noOfQuestions": c5 if c5 and c5 != "." else "",
                        "entries": [],
                    }
                    curr_topic["subTopics"].append(curr_sub)
                else:
                    if not curr_sub["durationMins"] and c4:
                        curr_sub["durationMins"] = c4
                    if not curr_sub["noOfQuestions"] and c5 and c5 != ".":
                        curr_sub["noOfQuestions"] = c5

                if c9:
                    curr_book = c9

                # Add company/MPP entry if any of c6, c7, c8 present
                if any([c6, c7, c8]):
                    # Handle company name merged vertically across multiple MPP codes
                    comp = get_val(r, 6, True)
                    curr_sub["entries"].append({
                        "company": comp,
                        "mppCode": c7,
                        "questionNo": c8,
                        "bookName": c9 or curr_book,
                    })

            plans[name.strip()] = {
                "sheetName": name,
                "title": title,
                "lectures": lectures,
            }
    return plans


def parse_soft_skills_plans():
    path = os.path.join(SRC_DIR, "Annexure No WWC-B_10 _Lecture Plan Summary_Soft Skills.xlsx")
    plans = {}
    books_details = {}
    with zipfile.ZipFile(path, "r") as z:
        ss, xfs = load_xlsx_styles_and_ss(z)
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        rmap = {rel.attrib["Id"]: rel.attrib["Target"] for rel in rels}

        for sh in wb.findall(".//m:sheet", NS):
            name = sh.attrib["name"]
            rid = sh.attrib[f"{{{NS['r']}}}id"]
            tgt = ("xl/" + rmap[rid].lstrip("/")).replace("xl/xl/", "xl/")
            raw_grid, merges, max_r, _ = read_sheet_grid(z, tgt, ss, xfs)

            if name == "WWC_Books Details":
                # Extract day-by-day book schedule per cluster
                books_details = {
                    "BE-CSE/AIT/IT": [],
                    "Kargil": [],
                    "ECE/EE & ME/MTC/AME": [],
                    "CE/AE/CHE/BT/FT": [],
                }
                for r in range(2, max_r + 1):
                    d1 = raw_grid.get((r, 1), "")
                    if d1:
                        books_details["BE-CSE/AIT/IT"].append({"day": d1, "book": raw_grid.get((r, 2), "")})
                        if (r, 3) in raw_grid:
                            books_details["Kargil"].append({"day": d1, "book": raw_grid.get((r, 3), "")})
                    d2 = raw_grid.get((r, 5), "")
                    if d2:
                        books_details["ECE/EE & ME/MTC/AME"].append({"day": d2, "book": raw_grid.get((r, 6), "")})
                        books_details["CE/AE/CHE/BT/FT"].append({"day": d2, "book": raw_grid.get((r, 7), "")})
                continue

            if name.startswith("SWC_"):
                continue

            m_map = expand_merges(raw_grid, merges)

            def get_val(r, c, propagate_merge=True):
                if (r, c) in raw_grid:
                    return raw_grid[(r, c)]
                if propagate_merge and (r, c) in m_map:
                    return m_map[(r, c)][4]
                return ""

            title = raw_grid.get((2, 1), name)
            lectures = []
            curr_lec = None
            curr_act = None

            for r in range(6, max_r + 1):
                if not any([raw_grid.get((r, col), "") for col in range(1, 16)]):
                    continue
                sr_no = get_val(r, 1, True)
                topic = get_val(r, 2, True)
                objectives = get_val(r, 3, True)
                skills = get_val(r, 4, True)
                act_raw = raw_grid.get((r, 5), "")
                act_merged = get_val(r, 5, True)
                dur_merged = get_val(r, 6, True)
                eval_params = get_val(r, 7, True)
                comp = get_val(r, 8, True)
                comp_code = get_val(r, 9, True)
                q_count = get_val(r, 10, True)
                diff = get_val(r, 11, True)
                q_nums = get_val(r, 12, True)
                outputs = get_val(r, 13, True)
                home_task = get_val(r, 14, True)
                announcement = get_val(r, 15, True)

                if sr_no and (not curr_lec or curr_lec["srNo"] != sr_no):
                    curr_lec = {
                        "srNo": sr_no,
                        "topic": topic,
                        "objectives": objectives,
                        "focusedSkills": skills,
                        "evaluationParameters": eval_params,
                        "desiredOutputs": outputs,
                        "homeTask": home_task,
                        "announcement": announcement,
                        "activities": [],
                    }
                    lectures.append(curr_lec)
                    curr_act = None

                if not curr_lec:
                    continue

                if act_raw:
                    curr_act = {
                        "activity": act_raw,
                        "durationMins": raw_grid.get((r, 6), "") or dur_merged,
                        "mappings": [],
                    }
                    curr_lec["activities"].append(curr_act)
                elif not curr_act and act_merged:
                    curr_act = {
                        "activity": act_merged,
                        "durationMins": dur_merged,
                        "mappings": [],
                    }
                    curr_lec["activities"].append(curr_act)

                if curr_act:
                    has_mapping = any([
                        raw_grid.get((r, 8), ""),
                        raw_grid.get((r, 9), ""),
                        raw_grid.get((r, 10), ""),
                        raw_grid.get((r, 11), ""),
                        raw_grid.get((r, 12), ""),
                    ])
                    if has_mapping:
                        curr_act["mappings"].append({
                            "company": comp,
                            "companyCode": comp_code,
                            "totalQuestions": q_count,
                            "difficulty": diff,
                            "questionNumbers": q_nums,
                        })

            plans[name.strip()] = {
                "sheetName": name,
                "title": title,
                "lectures": lectures,
            }
    return books_details, plans


# ---------------------------------------------------------
# 7. Global Camp Metadata, Rules, Calendars & Guides
# ---------------------------------------------------------
def build_camp_reference():
    return {
        "sessionTimings": {
            "morning": {
                "label": "Morning Session",
                "fullWindow": "9:30 AM – 12:35 PM",
                "part1": "9:30 AM – 11:00 AM",
                "shortBreak": "11:00 AM – 11:05 AM (5 mins)",
                "part2": "11:05 AM – 12:35 PM",
            },
            "lunchBreak": "12:35 PM – 1:25 PM (50 mins)",
            "afternoon": {
                "label": "Afternoon Session",
                "fullWindow": "1:25 PM – 4:30 PM",
                "part1": "1:25 PM – 2:55 PM",
                "shortBreak": "2:55 PM – 3:00 PM (5 mins)",
                "part2": "3:00 PM – 4:30 PM",
            },
            "eveningRemedial": "4:45 PM – 5:30 PM (Optional Physical Mode, Block C1)",
        },
        "campCalendars": {
            "WWC-A": {"slot": "WWC-A", "type": "Kargil", "branches": "BE-CSE, IT, AIT", "students": 292, "groups": 8, "workingDays": 10, "dates": "15th Dec to 26th Dec 2026"},
            "WWC-B": {"slot": "WWC-B", "type": "Non-Kargil", "branches": "BE-AIT (1306) & BE Non-CSE (299)", "students": 1605, "groups": 48, "workingDays": 6, "dates": "15th Dec to 21st Dec 2026"},
            "WWC-C": {"slot": "WWC-C", "type": "Non-Kargil", "branches": "BE CSE & IT", "students": 2253, "groups": 65, "workingDays": 6, "dates": "22nd Dec to 29th Dec 2026"},
        },
        "dayWisePlanners": {
            "WWC-B_Half1": [
                {"day": "Day-1", "date": "15-Dec-2026", "weekday": "Tuesday", "activity": "Mandatory Mock Inter-Branch GD", "lectureRef": None},
                {"day": "Day-2", "date": "16-Dec-2026", "weekday": "Wednesday", "activity": "Mandatory CEA-AON Assessment (Reporting 09:30 AM)", "lectureRef": None},
                {"day": "Day-3", "date": "17-Dec-2026", "weekday": "Thursday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 1},
                {"day": "Day-4", "date": "18-Dec-2026", "weekday": "Friday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 2},
                {"day": "Day-5", "date": "19-Dec-2026", "weekday": "Saturday", "activity": "Aptitude & Soft Skills Sessions + Quotient Quest (Season-4)", "lectureRef": 3},
                {"day": "Day-6", "date": "21-Dec-2026", "weekday": "Monday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 4},
            ],
            "WWC-B_Half2": [
                {"day": "Day-1", "date": "15-Dec-2026", "weekday": "Tuesday", "activity": "Mandatory CEA-AON Assessment (Reporting 09:30 AM)", "lectureRef": None},
                {"day": "Day-2", "date": "16-Dec-2026", "weekday": "Wednesday", "activity": "Mandatory Mock Inter-Branch GD", "lectureRef": None},
                {"day": "Day-3", "date": "17-Dec-2026", "weekday": "Thursday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 1},
                {"day": "Day-4", "date": "18-Dec-2026", "weekday": "Friday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 2},
                {"day": "Day-5", "date": "19-Dec-2026", "weekday": "Saturday", "activity": "Aptitude & Soft Skills Sessions + Quotient Quest (Season-4)", "lectureRef": 3},
                {"day": "Day-6", "date": "21-Dec-2026", "weekday": "Monday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 4},
            ],
            "WWC-C_Half1": [
                {"day": "Day-1", "date": "22-Dec-2026", "weekday": "Tuesday", "activity": "Mandatory Mock Inter-Branch GD", "lectureRef": None},
                {"day": "Day-2", "date": "23-Dec-2026", "weekday": "Wednesday", "activity": "Mandatory CEA-AON Assessment", "lectureRef": None},
                {"day": "Day-3", "date": "24-Dec-2026", "weekday": "Thursday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 1},
                {"day": "Day-4", "date": "26-Dec-2026", "weekday": "Saturday", "activity": "Aptitude & Soft Skills Sessions + Quotient Quest (Season-5)", "lectureRef": 2},
                {"day": "Day-5", "date": "28-Dec-2026", "weekday": "Monday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 3},
                {"day": "Day-6", "date": "29-Dec-2026", "weekday": "Tuesday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 4},
            ],
            "WWC-C_Half2": [
                {"day": "Day-1", "date": "22-Dec-2026", "weekday": "Tuesday", "activity": "Mandatory CEA-AON Assessment", "lectureRef": None},
                {"day": "Day-2", "date": "23-Dec-2026", "weekday": "Wednesday", "activity": "Mandatory Mock Inter-Branch GD", "lectureRef": None},
                {"day": "Day-3", "date": "24-Dec-2026", "weekday": "Thursday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 1},
                {"day": "Day-4", "date": "26-Dec-2026", "weekday": "Saturday", "activity": "Aptitude & Soft Skills Sessions + Quotient Quest (Season-5)", "lectureRef": 2},
                {"day": "Day-5", "date": "28-Dec-2026", "weekday": "Monday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 3},
                {"day": "Day-6", "date": "29-Dec-2026", "weekday": "Tuesday", "activity": "Aptitude & Soft Skills Sessions", "lectureRef": 4},
            ],
        },
        "ceaDetails": {
            "noticeRef": "CU/DCPD/2026-27/O_261209-919 (Notice No. 234, Reminder-1, dated 9th Dec 2026)",
            "reportingTime": "09:30 AM (Strict — latecomers will NOT be allowed to sit)",
            "totalDuration": "~4 hours 30 minutes (287 mins across 13 mandatory modules, 259 questions)",
            "emailPattern": "<UID>@cuchd.in",
            "loginFields": ["Name", "Email ID (UID@cuchd.in)", "University Roll Number", "Passkey (announced in lab/MPR; Access Token & Passkey differ for Windows vs Mac)"],
            "cameraMicNote": "Camera and Microphone are NOT required for this on-campus CEA assessment (per Notice No. 234).",
            "systemRequirements": {
                "processor": "Intel Core i5 or above / Apple M-Series (M1–M6, Pro, Max, Ultra)",
                "os": "Windows 7 or later / macOS 15 or later",
                "browser": "Google Chrome (latest version)",
                "minBandwidth": "4 Mbps (connect ONLY to Student's Wi-Fi assigned to your block)",
            },
            "sabDownloadLinks": [
                {"os": "Windows 10 & 11 (SAB v180715)", "url": "https://static.cocubes.com/partners/sab_tool_files/white_label/win_8_10_11_v5/sabtool_win_8_10_11_v180715.zip"},
                {"os": "Windows 8 (SAB v180715)", "url": "https://static.cocubes.com/partners/sab_tool_files/white_label/win_8_10_11_v5/sabtool_win_8_10_11_v180715.zip"},
                {"os": "Windows 7 (SAB v180715)", "url": "https://static.cocubes.com/partners/sab_tool_files/white_label/win_7_v5/sabtool_win_7_v180715.zip"},
                {"os": "macOS (Sentiqron App 1.0.0)", "url": "https://paasassets.digiproctor.com/lms/assets/secure-browser/macOS/Sentiqron-1.0.0.pkg"},
                {"os": "System Check URL", "url": "https://assess.cocubes.com/check-system"},
            ],
            "macInstructions": [
                "Download & install Sentiqron-1.0.0.pkg from Finder > Applications > Sentiqron.",
                "Grant all 5 required System Settings permissions (Camera, Microphone, Screen Recording/Share, Location, Keyboard Control) so all show 'Passed'.",
                "Turn off Bluetooth, use only 1 display, and remove all external USB devices (only charger allowed).",
                "Enter shared Access Token, confirm no external devices declaration, then enter Name, Email ID (UID@cuchd.in), University Roll Number, and Passkey.",
                "Do not close, minimize, or switch away from Sentiqron App during the assessment.",
            ],
            "windowsTroubleshooting": [
                "Tool deleted on download: temporarily disable antivirus and re-download.",
                "Admin password prompt: ensure you have local Windows Admin password.",
                ".NET Framework missing: choose 'Download and install this feature' (takes 5–10 mins).",
                "Windows protected your PC (SmartScreen): click 'More Info' -> 'Run Anyway'.",
                "'Webcam Not Found' error on SAB launch: ignore if webcam works (Camera/Mic not required per Notice 234).",
            ],
            "modules": [
                {"sr": 1, "test": "CoCubes Test", "module": "English MCQ", "questions": 15, "time": "15 MINS"},
                {"sr": 2, "test": "CoCubes Test", "module": "Logical Reasoning", "questions": 15, "time": "15 MINS"},
                {"sr": 3, "test": "CoCubes Test", "module": "Quantitative Aptitude", "questions": 15, "time": "15 MINS"},
                {"sr": 4, "test": "CoCubes Test", "module": "Paragraph Writing", "questions": 1, "time": "25 MINS"},
                {"sr": 5, "test": "CoCubes Test", "module": "Computer Fundamentals", "questions": 20, "time": "20 MINS"},
                {"sr": 6, "test": "CoCubes Test", "module": "Coding", "questions": 2, "time": "35 MINS"},
                {"sr": 7, "test": "CoCubes Test", "module": "Domain Test", "questions": 20, "time": "20 MINS"},
                {"sr": 8, "test": "CoCubes Test", "module": "Psychometric Test", "questions": 50, "time": "12 MINS"},
                {"sr": 9, "test": "Standalone", "module": "Potential To Code", "questions": 12, "time": "20 MINS"},
                {"sr": 10, "test": "Standalone", "module": "Gamified Assessment (2 Instruments)", "questions": 15, "time": "20 MINS"},
                {"sr": 11, "test": "Standalone", "module": "AI Readiness Test", "questions": 50, "time": "30 MINS"},
                {"sr": 12, "test": "Hello.AI", "module": "Language Assessment (Reading & Writing)", "questions": 20, "time": "30 MINS"},
                {"sr": 13, "test": "Hello.AI", "module": "Language Assessment (Listening & Speaking)*", "questions": 24, "time": "30 MINS"},
            ],
            "listeningSpeakingNote": "*The Language Assessment (Listening & Speaking) module will be conducted remotely, off campus. Date slots will be shared in a separate notice.",
            "rules": [
                "Reporting Time: 09:30 AM sharp. Latecomers will NOT be permitted to sit.",
                "Physical mode only. Must check Block and Lab/MPR number in seating plan beforehand.",
                "MPR students MUST bring their own functional laptop (failure or non-functional laptop = marked ABSENT).",
                "CU ID Card is mandatory to enter the Lab/MPR (without ID card = marked ABSENT).",
                "No student is allowed to leave before 12:00 Noon, even after finishing.",
                "No breaks allowed during the assessment.",
                "Complete assessment in a single sitting; system date & time must be synced to IST.",
                "No mobile phones, electronic gadgets, calculators, or bags allowed inside labs.",
                "Connect ONLY to the Student's Wi-Fi network assigned to your block.",
                "Marking attendance on the venue attendance sheet is mandatory (otherwise marked ABSENT).",
                "Rough sheets will be provided by the university in computer labs only.",
                "Per-module timer starts on open, keeps running even if switching sub-modules, auto-submits on expiry; submitted modules cannot be reopened.",
                "No negative marking.",
                "If interrupted, re-login via SAB; if unable to re-login, clear browser cache and retry. Contact Aon Team / Lab Invigilator for technical/power/network issues.",
                "Unethical activity or cheating results in immediate test termination with no further attempt.",
            ],
        },
        "gdGuidelines": {
            "duration": "20 minutes discussion within 25-minute slot",
            "rules": [
                "100% mandatory attendance; report strictly per your GD Group No., Time, and Venue.",
                "No requests for GD slot changes will be entertained.",
                "Formal attire or CU Uniform is compulsory.",
                "GD topics will be provided on the day of the session.",
                "Evaluation criteria: clarity of thought, articulation, contribution, confidence, and language proficiency.",
                "Career Launchpad Progression: Top 5% GD performers qualify for Mock PIs; Top 1% of Mock PIs become Career Launchpad Winners (Top 3 get Trophy + Certificate of Achievement; others get Consolation Certificate).",
            ],
        },
        "eveningCucat": {
            "navigation": "CUIMS >>>>> DCPD >>>>> Evening CUCAT >>>>> Mock Test",
            "solutionsNavigation": "CUIMS >>>>> DCPD >>>>> Evening CUCAT >>>>> View Question Solution (available next week: Monday 09:00 AM to Sunday 09:00 PM)",
            "url": "uims.cuchd.in/UIMS/frmMockTest.aspx",
            "helpline": "1800 257 1800 | studentcare@cumail.in",
            "rules": [
                "Domains: Mock CUCAT_Aptitude and Mock CUCAT_Verbal (attempt both sections).",
                "Minimum time before FINAL SUBMIT button appears: 20 minutes for Aptitude, 10 minutes for Verbal Ability (note: UI also shows 20 mins general note on instructions screen).",
                "Launches in fullscreen mode; F5 refresh, right-click, and ESC exit are disabled/blocked.",
                "Question palette colors: Red = Unattempted, Green = Attempted, Yellow = Review.",
                "Anti-Cheating: Pressing Windows key, switching apps/tabs, minimizing, or exiting fullscreen -> 1st attempt: Strict Warning; 2nd attempt: Test automatically submitted & locked.",
                "If internet disconnects, timer pauses and screen freezes; resumes automatically once restored. Cannot submit offline.",
            ],
            "WWC-B": [
                {"day": 1, "from": "17.12.2026", "to": "18.12.2026", "ssTopics": "Antonyms || Synonyms || Idioms/Phrases || Conjunctions || Sentence Completion || RC || Voice || Speech", "ssQ": 30, "ssTime": 25, "aptTopic": "Number System - Advanced", "aptQ": 30, "aptTime": 25},
                {"day": 2, "from": "18.12.2026", "to": "19.12.2026", "ssTopics": "INFINITIVES", "ssQ": 30, "ssTime": 25, "aptTopic": "Percentage - Advanced", "aptQ": 30, "aptTime": 25},
                {"day": 3, "from": "19.12.2026", "to": "21.12.2026", "ssTopics": "Synonyms || Idioms/Phrases || Analogies || Prepositions || Sentence Completion || Antonyms || Adjectives || Conjunctions/Interjections || Critical Reasoning || Parajumbles || Nouns/Pronouns || Reading Comprehension", "ssQ": 30, "ssTime": 25, "aptTopic": "SI-CI - Advanced", "aptQ": 30, "aptTime": 25},
                {"day": 4, "from": "21.12.2026", "to": "22.12.2026", "ssTopics": "Reading Comprehension || Tenses || Verb || SVA || Vocabulary || Prepositions || Conjunctions/Interjections || Modals || Parajumbles || Conditionals || Idioms/Phrases || Sentence Completion", "ssQ": 30, "ssTime": 25, "aptTopic": "Mixture-Alligation - Advanced", "aptQ": 30, "aptTime": 25},
            ],
            "WWC-C": [
                {"day": 1, "from": "24.12.2026", "to": "26.12.2026", "ssTopics": "Antonyms || Synonyms || Idioms/Phrases || Conjunctions || Sentence Completion || RC || Voice || Speech", "ssQ": 30, "ssTime": 25, "aptTopic": "Number System - Advanced", "aptQ": 30, "aptTime": 25},
                {"day": 2, "from": "26.12.2026", "to": "28.12.2026", "ssTopics": "INFINITIVES", "ssQ": 30, "ssTime": 25, "aptTopic": "Percentage - Advanced", "aptQ": 30, "aptTime": 25},
                {"day": 3, "from": "28.12.2026", "to": "29.12.2026", "ssTopics": "Synonyms || Idioms/Phrases || Analogies || Prepositions || Sentence Completion || Antonyms || Adjectives || Conjunctions/Interjections || Critical Reasoning || Parajumbles || Nouns/Pronouns || Reading Comprehension", "ssQ": 30, "ssTime": 25, "aptTopic": "SI-CI - Advanced", "aptQ": 30, "aptTime": 25},
                {"day": 4, "from": "29.12.2026", "to": "30.12.2026", "ssTopics": "Reading Comprehension || Tenses || Verb || SVA || Vocabulary || Prepositions || Conjunctions/Interjections || Modals || Parajumbles || Conditionals || Idioms/Phrases || Sentence Completion", "ssQ": 30, "ssTime": 25, "aptTopic": "Mixture-Alligation - Advanced", "aptQ": 30, "aptTime": 25},
            ],
        },
        "eveningRemedial": {
            "timing": "04:45 PM – 05:30 PM (Optional Physical Mode, Block C1)",
            "WWC-B": {
                "dates": ["15-Dec-26 (Tue)", "16-Dec-26 (Wed)", "17-Dec-26 (Thu)", "18-Dec-26 (Fri)", "19-Dec-26 (Sat)", "21-Dec-26 (Mon)"],
                "sessions": [
                    {"track": "Slow Learners", "subject": "Quantitative Aptitude Remedial", "room": "403", "block": "C1"},
                    {"track": "Slow Learners", "subject": "Logical Remedial", "room": "405", "block": "C1"},
                    {"track": "Fast Learners", "subject": "Data Interpretation / Data Sufficiency Doubt", "room": "413", "block": "C1"},
                    {"track": "Slow Learners", "subject": "Grammar Recapitulation & Writing Skills", "room": "312", "block": "C1"},
                    {"track": "Slow Learners", "subject": "Communication English Practice", "room": "313", "block": "C1"},
                    {"track": "Fast Learners", "subject": "Mock GD & PI Doubt Session", "room": "305", "block": "C1"},
                ],
            },
            "WWC-C": {
                "dates": ["22-Dec-26 (Tue)", "23-Dec-26 (Wed)", "24-Dec-26 (Thu)", "26-Dec-26 (Fri)*", "28-Dec-26 (Sat)*", "29-Dec-26 (Mon)*"],
                "sessions": [
                    {"track": "Slow Learners", "subject": "Quantitative Aptitude Remedial", "room": "403", "block": "C1"},
                    {"track": "Slow Learners", "subject": "Logical Remedial", "room": "405", "block": "C1"},
                    {"track": "Fast Learners", "subject": "Data Interpretation / Data Sufficiency Doubt", "room": "412", "block": "C1"},
                    {"track": "Slow Learners", "subject": "Grammar Recapitulation & Writing Skills", "room": "312", "block": "C1"},
                    {"track": "Slow Learners", "subject": "Communication English Practice", "room": "313", "block": "C1"},
                    {"track": "Fast Learners", "subject": "Mock GD & PI Doubt Session", "room": "305", "block": "C1"},
                ],
            },
        },
        "competitions": {
            "WWC-B": {
                "name": "Quotient Quest (Season-4) — Aptitude cum Soft Skills Competition",
                "noticeRef": "CU/DCPD/2026-27/O_261121-869 | Event Notice No. 376 | DE-1908",
                "eligibility": "Open to Non-Kargil BE Non-CSE / BE AIT 2028 PO TPP Registered Students (WWC-B)",
                "date": "19th December 2026",
                "venue": "C1-Seminar Hall (Physically in CU)",
                "posterTimeNote": "Poster states 10:00 PM (printed as 10:00 PM on flyer; check cuchd email after registration)",
                "registrationDeadline": "18th December 2026 (till 12:00 noon) via Google Form / QR Code",
                "rounds": ["Round-1: Brain Spark", "Round-2: Express and Excel", "Round-3: The Fusion Finale"],
                "prizes": ["1st Prize: Winner's Trophy & Certificate", "2nd Prize: 1st Runner-up Trophy & Certificate", "3rd Prize: 2nd Runner-up Trophy & Certificate"],
                "coordinator": "Munesh Kumari (aptitudeclub@cumail.in)",
                "notes": "DL provided for Winter Winning Camp sessions. English medium only. Minimum 100 registrations required.",
            },
            "WWC-C": {
                "name": "Quotient Quest (Season-5) — Aptitude cum Soft Skills Competition",
                "noticeRef": "CU/DCPD/2026-27/O_261121-870 | Event Notice No. 377 | DE-1913",
                "eligibility": "Open to Non-Kargil BE-CSE and IT 2028 PO TPP Registered Students (WWC-C)",
                "date": "26th December 2026",
                "venue": "Seminar Hall-C1 (Physically in CU)",
                "posterTimeNote": "9:30 AM Onwards",
                "registrationDeadline": "24th December 2026 (till 12:00 noon) via Google Form / QR Code",
                "rounds": ["Round-1: Cognitive Catalyst", "Round-2: Dialogue Dynamics", "Round-3: The Cognisync Challenge"],
                "prizes": ["1st Prize: Winner's Trophy & Certificate", "2nd Prize: 1st Runner-up Trophy & Certificate", "3rd Prize: 2nd Runner-up Trophy & Certificate"],
                "coordinator": "Munesh Kumari (aptitudeclub@cumail.in)",
                "notes": "DL provided for Winter Winning Camp sessions. English medium only. Minimum 100 registrations required.",
            },
        },
        "conductAndPolicies": {
            "wwcRules": [
                "100% Attendance in all Winter Winning Camp sessions, Rendezvous, Mandatory GDs, and Proctored CUCAT is MANDATORY (less than 100% or non-performer declaration leads to debarment from TPP).",
                "Attendance is marked by trainers in the first 5 minutes. Late arrivals will NOT be permitted to sit and will be marked ABSENT.",
                "Carrying the designated DCPD books for each session is mandatory; failure = marked ABSENT.",
                "Formal attire or CU Uniform is mandatory throughout WWC; non-compliance = marked ABSENT.",
                "Emergency Leave: Only for death or hospitalization of 1st blood relation, by submitting application + proof to concerned DCPD SPOC (Group In-charge).",
                "Debar Appeal Window: Debarred students have at most 3 working days to present their case with justification to DCPD branch-wise SPOCs, else permanently debarred from TPP & Campus Placement drives.",
            ],
            "dressCode": {
                "policyRef": "Ref. No. CU/DCD/2018-19/1937 (Dated 07-Jan-2019)",
                "items": [
                    {"item": "Shirt / Top", "maleAllowed": "Collared, half/full sleeves", "maleNot": "Sleeveless, floral/gaudy prints, bold/bright colors, sweatshirts", "femaleAllowed": "Half/three-quarters/full sleeves shirts (with/without collar) or soft patterned, tight-necked / collared Kurtis (min knee to max mid-calf) with legging/salwar", "femaleNot": "Sleeveless, bold/bright colors, loud prints, deep necks, tank tops, low-cut blouses, anarkalis, heavy embroidery, sweatshirts"},
                    {"item": "Pants / Bottoms", "maleAllowed": "Pleated or flat-front formal trousers (navy blue, black, brown, grey, beige, khaki)", "maleNot": "Bold colors and jeans", "femaleAllowed": "Formal trousers (no shorter than ankle length) in solid navy blue, black, brown, grey, beige, khaki, white", "femaleNot": "Bold colors, jeans, spandex, bell-bottom"},
                    {"item": "Shoes", "maleAllowed": "Formal shoes (Oxford/brogues/formal slip-ons) in black or brown", "maleNot": "Scuffed shoes, sneakers, sandals, open-toed shoes, sports-wear, contrasting uppers/soles", "femaleAllowed": "Formal shoes and sandals", "femaleNot": "Blinky/gaudy sandals, flip-flops, cloth/denim slip-ons, sports shoes, slippers, long shoes"},
                    {"item": "Socks", "maleAllowed": "Mid-calf/calf length, patterned or solid neutral colors", "maleNot": "No-show socks, white, bright/bold colors, animal/cartoon prints", "femaleAllowed": "Mid-calf/calf length in solid neutral colors", "femaleNot": "Crew length, bold colors, animal/cartoon/loud prints"},
                    {"item": "Suits / Blazers", "maleAllowed": "Black/Navy Blue/Gray/Brown/Beige or neutral colors with full-sleeve shirt & tie/scarf", "maleNot": "Mismatched suits & shirts, animal prints, loud colors", "femaleAllowed": "Business suit/Blazer with trouser (ankle length) or skirt (at/just below knee)", "femaleNot": "Bold colors, revealing tops, short skirts (above knee)"},
                    {"item": "Woolens", "maleAllowed": "Plain, formal V-neck cardigans/pullovers, formal coats, quilted jackets, long coats", "maleNot": "Parkas, hoodies, hats, caps, headbands, beanies", "femaleAllowed": "Cardigans, pullovers, formal coats, quilted jackets, long coats", "femaleNot": "Parkas, hoodies, knee-length sweaters, ponchos, shawls, caps"},
                ],
                "groomingDos": [
                    "Men's beard must always be well-groomed.",
                    "Hair must be properly groomed and trimmed regularly.",
                    "All formal clothing must be properly ironed; accessories minimal.",
                    "Basic hygiene and decorum maintained at all times.",
                ],
                "groomingDonts": [
                    "No heavy make-up or loud accessories.",
                    "No clothes/accessories with bold, political, or religious symbols.",
                    "No transparent clothes.",
                ],
            },
        },
        "dcpdBooksSummary": [
            {"bookCode": "Book A (CSE)", "title": "Employability Enhancement Series: CSE Edition Mock Placement Papers Part-A (1st/2nd Ed, Dec 2025/2026)", "papers": "68 Company Papers"},
            {"bookCode": "Book B (CSE)", "title": "Employability Enhancement Series: CSE Edition Mock Placement Papers Part-B (1st/2nd Ed)", "papers": "80 Company Papers"},
            {"bookCode": "Book C (CSE)", "title": "Employability Enhancement Series: CSE Edition Mock Placement Papers Part-C (1st/2nd Ed)", "papers": "106 Company Papers"},
            {"bookCode": "Book D (CSE)", "title": "Employability Enhancement Series: CSE Edition Mock Placement Papers Part-D (1st/2nd Ed)", "papers": "97 Company Papers"},
            {"bookCode": "Book E (CSE)", "title": "Employability Enhancement Series: CSE Edition Mock Placement Papers Part-E (1st/2nd Ed)", "papers": "115 Company Papers"},
            {"bookCode": "Book F (CSE)", "title": "Employability Enhancement Series: CSE Edition Mock Placement Papers Part-F (1st/2nd Ed)", "papers": "105 Company Papers"},
            {"bookCode": "Non-CSE Part A–D", "title": "Employability Enhancement Series: Non-CSE Edition Mock Placement Papers (Part A: 51 papers, Part B: 88 papers, plus Part C–F per LPS)", "papers": "Non-CSE Series"},
            {"bookCode": "Concept Books", "title": "Acing Quantitative Aptitude (Part I 12th Ed, Part II 13th Ed), Acing Reasoning Ability (Part I 9th Ed, Part II 1st Ed), Interpreting Data (10th Ed), Deciphering DS (7th Ed), Aptitude Tips & Tricks (9th Ed), Comprehending Verbal Ability (18th Ed), Verbal Excellence in Practice (1st Ed), Soft Skills in Action (Beginner/Intermediate/Advanced), Mastering GD & PI (10th Ed)", "papers": "Concept Bank"},
        ],
    }


def main():
    print("Parsing WWC-B1...")
    b1_groups = parse_wwc_b1()
    print(f"  B1 groups: {len(b1_groups)}")

    print("Parsing WWC-B2...")
    b2_students = parse_wwc_b2()
    print(f"  B2 students: {len(b2_students)}")

    print("Parsing WWC-B3 (GD 15th Dec)...")
    gd_15 = parse_gd_plan("Annexure No WWC-B3_Mock Inter Branch GD Plan_15-12-26.pdf", "15th Dec'26")
    print(f"  GD 15th groups: {len(gd_15)}")

    print("Parsing WWC-B4 (GD 16th Dec)...")
    gd_16 = parse_gd_plan("Annexure No WWC-B4_Mock Inter Branch GD Plan_16-12-26.pdf", "16th Dec'26")
    print(f"  GD 16th groups: {len(gd_16)}")

    print("Parsing WWC-B5 (CEA 15th Dec)...")
    cea_15 = parse_cea_plan("Annexure No WWC-B5 CEA_Seating Plan BE _Batch 2028 PO_15-12-2026.pdf", "2026-12-15", "15-Dec-2026 (Tuesday)", "09:30 AM")
    print(f"  CEA 15th rows: {len(cea_15)}")

    print("Parsing WWC-B6 (CEA 16th Dec)...")
    cea_16 = parse_cea_plan("Annexure No WWC-B6 CEA_Seating Plan BE _Batch 2028 PO_16-12-2026.pdf", "2026-12-16", "16-Dec-2026 (Wednesday)", "09:30 AM")
    print(f"  CEA 16th rows: {len(cea_16)}")

    print("Parsing WWC-2026-Student Master.xlsx...")
    master_records = parse_master_xlsx()
    print(f"  Master rows: {len(master_records)}")

    print("Parsing WWC-B9 (Aptitude Lecture Plans)...")
    aptitude_plans = parse_aptitude_plans()
    print(f"  Aptitude sheets: {len(aptitude_plans)}")

    print("Parsing WWC-B10 (Soft Skills Lecture Plans)...")
    books_details, soft_skills_plans = parse_soft_skills_plans()
    print(f"  Soft Skills sheets: {len(soft_skills_plans)}")

    # Build lookup indices
    students_by_uid = {}

    for st in b2_students:
        uid = st["uid"]
        grp = st["group"]
        gnum = group_num(grp)
        b1 = b1_groups.get(grp)
        camp_slot = "WWC-B" if gnum <= 48 else "WWC-C"

        # Determine curriculum sheet keys
        apt_key, ss_key, books_key = "", "", ""
        if b1:
            cl = b1["branchCluster"]
            cat = b1["category"]
            if cl == "BE-AIT":
                apt_key = f"WWC_BE_CSE_{cat.upper()}"
                ss_key = f"WWC_{cat} of BE-CSE, AIT, IT"
                books_key = "BE-CSE/AIT/IT"
            elif cl == "ECE/EE":
                apt_key = f"WWC_BE-ECE EE-{cat}"
                ss_key = "WWC_Silver of ECE & EE 1" if cat == "Silver" else f"WWC_{cat} of ECE & EE"
                books_key = "ECE/EE & ME/MTC/AME"
            elif cl == "ME/MTC/AME":
                apt_key = f"WWC_BE-ME,AME,MTC-{cat}"
                ss_key = "WWC_Silver of ME, MTC & AME 1" if cat == "Silver" else f"WWC_{cat} of ME, MTC & AME"
                books_key = "ECE/EE & ME/MTC/AME"
            elif cl == "CE/AE/CHE/BT/FT":
                apt_key = f"WWC_BE-AE CE CHE BT FT-{cat}"
                ss_key = "WWC_Gold CE,AE,CHE,BT,FT" if cat == "Gold" else f"WWC_{cat} of CEAECHEBTFT"
                books_key = "CE/AE/CHE/BT/FT"
        elif camp_slot == "WWC-C":
            books_key = "BE-CSE/AIT/IT"

        students_by_uid[uid] = {
            "uid": uid,
            "name": st["name"],
            "branch": st["branch"],
            "campSlot": camp_slot,
            "dcpd": {
                "srNo": st["srNo"],
                "listPage": st["page"],
                "group": grp,
                "groupNum": gnum,
                "category": b1["category"] if b1 else None,
                "branchCluster": b1["branchCluster"] if b1 else ("BE-CSE/IT" if camp_slot == "WWC-C" else None),
                "scoreRangeELQ": b1["scoreRangeELQ"] if b1 else None,
                "scheduleGroupCount": b1["scheduleCount"] if b1 else None,
                "amcat": st["amcat"],
                "morningSession": b1["morning"] if b1 else None,
                "afternoonSession": b1["afternoon"] if b1 else None,
            },
            "curriculumKeys": {
                "aptitude": apt_key,
                "softSkills": ss_key,
                "books": books_key,
            },
            "gd": None,
            "cea": None,
            "technical": None,
        }

    # Index GD slots (B3 & B4)
    gd_lookup = {}
    for g_list, day_label in [(gd_15, "Day-1 (15-Dec-2026)"), (gd_16, "Day-2 (16-Dec-2026)")]:
        for gd in g_list:
            key = f"{gd['date']}|{gd['gdGroup']}"
            gd_lookup[key] = gd
            for seat in gd["seats"]:
                uid = seat["uid"]
                if uid in students_by_uid:
                    students_by_uid[uid]["gd"] = {
                        "gdGroup": gd["gdGroup"],
                        "seat": seat["seat"],
                        "time": gd["time"],
                        "date": gd["date"],
                        "dayLabel": day_label,
                        "venue": gd["venue"],
                        "lookupKey": key,
                    }

    # Index CEA Seating Plans (B5 & B6)
    cea_rooms_index = {}
    for row in cea_15 + cea_16:
        uid = row["uid"]
        rkey = f"{row['dateIso']}|{row['block']}-{row['roomNo']}"
        cea_rooms_index.setdefault(rkey, []).append(uid)
        if uid in students_by_uid:
            students_by_uid[uid]["cea"] = {
                "srNo": row["srNo"],
                "page": row["page"],
                "ceaBranch": row["branch"],
                "block": row["block"],
                "roomNo": row["roomNo"],
                "roomType": row["roomType"],
                "laptopStatus": row["laptopStatus"],
                "laptopRequired": "bring" in row["laptopStatus"].lower(),
                "date": row["date"],
                "dateIso": row["dateIso"],
                "reportingTime": row["reportingTime"],
                "roomKey": rkey,
                "ceaName": row["name"],
            }

    # Index Technical Master (WWC-2026-Student Master.xlsx)
    tech_sections_index = {}
    for uid, m in master_records.items():
        if m["section"]:
            tech_sections_index.setdefault(m["section"], []).append(uid)
        if uid not in students_by_uid:
            students_by_uid[uid] = {
                "uid": uid,
                "name": m["name"],
                "branch": "BE-CSE-AIT (Master Only / Not in WWC-B2)",
                "campSlot": "Master-Only (Technical Batch / Exempted or Kargil)",
                "dcpd": None,
                "curriculumKeys": {"aptitude": "", "softSkills": "", "books": "BE-CSE/AIT/IT"},
                "gd": None,
                "cea": None,
                "technical": None,
            }
        students_by_uid[uid]["technical"] = {
            "masterSrNo": m["masterSrNo"],
            "masterName": m["name"],
            "subject": m["subject"],
            "section": m["section"],
            "roomBlock": m["roomBlock"],
        }

    # Compute DCPD group peer lists & within-group rank
    dcpd_groups_index = {}
    for uid, st in students_by_uid.items():
        if st["dcpd"]:
            dcpd_groups_index.setdefault(st["dcpd"]["group"], []).append(uid)

    for grp, uids in dcpd_groups_index.items():
        # Preserve Sr. No order from WWC-B2
        uids.sort(key=lambda u: students_by_uid[u]["dcpd"]["srNo"])
        for idx, u in enumerate(uids):
            students_by_uid[u]["dcpd"]["rankInGroup"] = idx + 1
            students_by_uid[u]["dcpd"]["actualGroupCount"] = len(uids)

    # Compact peer summaries for fast UI display
    # Note: storing students_by_uid + group/gd/cea/section index keeps payload compact (~1.5 MB)!
    payload = {
        "meta": {
            "generatedAt": datetime.now().isoformat(timespec="seconds"),
            "totalUIDs": len(students_by_uid),
            "wwcBCount": sum(1 for s in students_by_uid.values() if s["campSlot"] == "WWC-B"),
            "wwcCCount": sum(1 for s in students_by_uid.values() if s["campSlot"] == "WWC-C"),
            "masterOnlyCount": sum(1 for s in students_by_uid.values() if s["campSlot"].startswith("Master-Only")),
            "gd15Count": len(gd_15),
            "gd16Count": len(gd_16),
            "cea15Count": len(cea_15),
            "cea16Count": len(cea_16),
            "masterCount": len(master_records),
        },
        "students": students_by_uid,
        "b1Groups": b1_groups,
        "dcpdGroupsIndex": dcpd_groups_index,
        "gdGroups": gd_lookup,
        "ceaRoomsIndex": cea_rooms_index,
        "techSectionsIndex": tech_sections_index,
        "booksDetails": books_details,
        "aptitudePlans": aptitude_plans,
        "softSkillsPlans": soft_skills_plans,
        "reference": build_camp_reference(),
    }

    json_path = os.path.join(OUT_DIR, "camp_data.json")
    js_path = os.path.join(OUT_DIR, "camp_data.js")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)
    with open(js_path, "w", encoding="utf-8") as f:
        f.write("window.__WINTER_CAMP_DATA__ = ")
        json.dump(payload, f, ensure_ascii=False)
        f.write(";\n")

    print(f"Wrote {json_path} ({os.path.getsize(json_path)/1024:.1f} KB)")
    print(f"Wrote {js_path} ({os.path.getsize(js_path)/1024:.1f} KB)")
    print("Meta:", payload["meta"])


if __name__ == "__main__":
    main()
