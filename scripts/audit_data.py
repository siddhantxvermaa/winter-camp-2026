"""
Audits data/camp_data.json for 100% completeness, zero unformatted Excel serials,
proper GD venue resolution across page breaks, B1-to-B2 consistency, and curriculum mapping.
"""
import json
import os
import re

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_PATH = os.path.join(ROOT_DIR, "data", "camp_data.json")
JS_DATA_PATH = os.path.join(ROOT_DIR, "data", "camp_data.js")

if os.path.exists(DATA_PATH):
    with open(DATA_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
else:
    with open(JS_DATA_PATH, "r", encoding="utf-8") as f:
        raw_js = f.read().strip()
        prefix = "window.__WINTER_CAMP_DATA__ = "
        if raw_js.startswith(prefix):
            raw_js = raw_js[len(prefix):].rstrip(";")
        data = json.loads(raw_js)

students = data["students"]
b1 = data["b1Groups"]
gd_groups = data["gdGroups"]
apt = data["aptitudePlans"]
ss = data["softSkillsPlans"]
books = data["booksDetails"]

print("=== 1. META COUNTS ===")
print(data["meta"])
assert data["meta"]["wwcBCount"] == 1605, f"Expected 1605 WWC-B, got {data['meta']['wwcBCount']}"
assert data["meta"]["wwcCCount"] == 2253, f"Expected 2253 WWC-C, got {data['meta']['wwcCCount']}"
assert data["meta"]["cea15Count"] == 822
assert data["meta"]["cea16Count"] == 783

print("\n=== 2. CHECK ALL 1605 WWC-B STUDENTS HAVE GD & CEA ON OPPOSITE DAYS ===")
missing_gd, missing_cea, same_day = [], [], []
for uid, st in students.items():
    if st["campSlot"] == "WWC-B":
        if not st["gd"]:
            missing_gd.append(uid)
        if not st["cea"]:
            missing_cea.append(uid)
        if st["gd"] and st["cea"]:
            gd_day = "15" if "15" in st["gd"]["date"] else "16"
            cea_day = "15" if "15" in st["cea"]["dateIso"] else "16"
            if gd_day == cea_day:
                same_day.append((uid, st["gd"]["date"], st["cea"]["dateIso"]))
print("Missing GD:", len(missing_gd), "Missing CEA:", len(missing_cea), "Same day GD+CEA:", len(same_day))
assert not missing_gd and not missing_cea and not same_day

print("\n=== 3. CHECK ALL GD GROUP VENUES & RANGES ===")
for date_str in ["15th Dec'26", "16th Dec'26"]:
    print(f"  -- {date_str} --")
    items = [(k, v) for k, v in gd_groups.items() if v["date"] == date_str]
    items.sort(key=lambda kv: int(re.search(r"\d+", kv[1]["gdGroup"]).group(0)))
    # Group contiguous GD groups by venue
    runs = []
    for k, v in items:
        assert v["venue"], f"Empty venue for {k}!"
        if not runs or runs[-1][0] != v["venue"]:
            runs.append([v["venue"], v["gdGroup"], v["gdGroup"], 1])
        else:
            runs[-1][2] = v["gdGroup"]
            runs[-1][3] += 1
    for r in runs:
        print(f"    {r[0]}: {r[1]} .. {r[2]} ({r[3]} groups)")
    # Verify NO duplicate time slots inside any single (date, venue)
    venue_times = {}
    for k, v in items:
        venue_times.setdefault(v["venue"], []).append((v["gdGroup"], v["time"]))
    for ven, vt in venue_times.items():
        times = [t for _, t in vt]
        assert len(times) == len(set(times)), f"Duplicate times in {date_str} {ven}: {vt}"
        assert len(times) <= 12, f"Too many GD groups in {date_str} {ven}: {len(times)}"

print("\n=== 4. CHECK WWC-B1 SCHEDULE & GROUP COUNTS vs WWC-B2 ===")
diffs = []
for g in sorted(b1.keys(), key=lambda x: int(x[1:])):
    info = b1[g]
    assert info["morning"]["venue"] and info["morning"]["subject"], f"Missing morning for {g}"
    assert info["afternoon"]["venue"] and info["afternoon"]["subject"], f"Missing afternoon for {g}"
    actual = len(data["dcpdGroupsIndex"].get(g, []))
    if actual != info["scheduleCount"]:
        diffs.append((g, info["scheduleCount"], actual))
print("B1 vs B2 group count diffs:", diffs)
for sample_g in ["G1", "G2", "G3", "G4", "G5", "G34", "G37", "G38", "G39", "G41", "G42", "G43", "G44", "G45", "G46", "G47", "G48"]:
    x = b1[sample_g]
    print(f"  {sample_g} ({x['category']} {x['branchCluster']}): AM={x['morning']['venue']} ({x['morning']['subject']}) shared={x['morning']['sharedWith']} | PM={x['afternoon']['venue']} ({x['afternoon']['subject']}) shared={x['afternoon']['sharedWith']}")

print("\n=== 5. CHECK CURRICULUM KEYS FOR ALL STUDENTS ===")
missing_apt_keys, missing_ss_keys, missing_books = set(), set(), set()
for st in students.values():
    ck = st["curriculumKeys"]
    if ck["aptitude"] and ck["aptitude"] not in apt:
        missing_apt_keys.add(ck["aptitude"])
    if ck["softSkills"] and ck["softSkills"] not in ss:
        missing_ss_keys.add(ck["softSkills"])
    if ck["books"] and ck["books"] not in books:
        missing_books.add(ck["books"])
print("Missing Apt keys:", missing_apt_keys)
print("Missing SS keys:", missing_ss_keys)
print("Missing Books keys:", missing_books)
assert not missing_apt_keys and not missing_ss_keys and not missing_books

print("\n=== 6. CHECK NO RAW EXCEL SERIALS OR FLOAT NOISE IN LECTURE PLANS ===")
bad_serials = []
bad_floats = []
def scan_obj(obj, path=""):
    if isinstance(obj, dict):
        for k, v in obj.items():
            scan_obj(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            scan_obj(v, f"{path}[{i}]")
    elif isinstance(obj, str):
        if re.search(r"\b4\d{4}\b", obj):
            bad_serials.append((path, obj))
        if re.search(r"(00000|99999)", obj):
            bad_floats.append((path, obj))

scan_obj(apt, "apt")
scan_obj(ss, "ss")
print("Remaining 4xxxx serials:", len(bad_serials), bad_serials[:5])
print("Remaining float noise:", len(bad_floats), bad_floats[:5])
assert not bad_serials and not bad_floats

print("\n=== 7. CHECK NAME DIFFERENCES ACROSS FILES ===")
name_diffs = []
for uid, st in students.items():
    names = {st["name"].upper()}
    if st["cea"] and st["cea"]["ceaName"]:
        names.add(st["cea"]["ceaName"].upper())
    if st["technical"] and st["technical"]["masterName"]:
        names.add(st["technical"]["masterName"].upper())
    if len(names) > 1:
        name_diffs.append((uid, st["name"], st["cea"]["ceaName"] if st["cea"] else "", st["technical"]["masterName"] if st["technical"] else ""))
print(f"Case-insensitive name diffs across files: {len(name_diffs)}", name_diffs[:10])

print("\nAUDIT PASSED SUCCESSFULLY!")
