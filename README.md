# Winter Winning Camp 2026 — UID Dossier Lookup

Interactive web portal that unifies all 13 unique Winter Winning Camp 2026 schedule, seating, GD, curriculum, exam, and handbook documents into a single instant UID lookup.

## How to Open

1. **Direct Offline Mode:** Double-click `index.html` (`data/camp_data.js` loads directly with zero server or internet required).
2. **Local HTTP Server:**
   ```powershell
   python -m http.server 8765 --bind 127.0.0.1
   ```
   Then open `http://127.0.0.1:8765/`.

## Rebuild & Audit Data

```powershell
python scripts/build_data.py
python scripts/audit_data.py
node scripts/test_renderers.js
```

## Coverage

- **3,896** total unique UIDs (`1,605` WWC-B `G1–G48`, `2,253` WWC-C `G49–G113`, `38` Master-only Technical/Exempted UIDs)
- **WWC-B1** group classrooms & shared-room tracking (`G1–G48`)
- **WWC-B2** AMCAT-2 E/Q/L/Average-1/Average-2 scores & group ranks (`3,858` students)
- **WWC-B3 & B4** Inter-Branch Mock GD slots (`79 + 83 = 162` groups, `D2-201` through `D2-401`)
- **WWC-B5 & B6** CEA-AON physical seating plans & Lab vs MPR laptop rules (`822 + 783 = 1,605` rows)
- **WWC-B7/Notice 234 & B8** 13 CEA modules (`259 Qs / 287 mins`), SAB Tool links & troubleshooting
- **WWC-B9 & B10** Aptitude & Soft Skills minute-by-minute lecture plans, MPP codes, question numbers & daily books
- **WWC-B11 & TPP Handbook** Evening CUCAT calendar, Evening Remedial (`C1`), Quotient Quest (Seasons 4 & 5), Dress Code & Debar policies
- **WWC-2026-Student Master.xlsx** Technical course subjects, sections (`26_WWC_G1–G22`), and rooms (`1,343` students)
