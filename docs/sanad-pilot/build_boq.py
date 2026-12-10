import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.comments import Comment

OUT = sys.argv[1]
NAVY, TEAL, PANEL = "14304A", "2BB3A3", "EAF2F4"
F = lambda **k: Font(name="Arial", size=k.pop("size", 9), **k)
BLUE = "0000FF"; GREEN = "008000"
YEL = PatternFill("solid", fgColor="FFFF00")
HDR = PatternFill("solid", fgColor=NAVY)
SEC = PatternFill("solid", fgColor=PANEL)
thin = Side(style="thin", color="D5DEE3")
BOX = Border(top=thin, bottom=thin, left=thin, right=thin)
SAR = '#,##0;(#,##0);"-"'
WRAP = Alignment(wrap_text=True, vertical="top")

wb = Workbook()
summ = wb.active; summ.title = "Summary"
boq = wb.create_sheet("BOQ")
bas = wb.create_sheet("Quantity Basis")

# ---------------- Quantity Basis ----------------
bas["A1"] = "Quantity basis and drivers"; bas["A1"].font = F(size=13, bold=True, color=NAVY)
bas["A2"] = "Blue cells are inputs from the proposal. Change them and the BOQ quantities that depend on them update. Confirm all counts at the site survey (pilot days 1–10)."
bas["A2"].font = F(italic=True, color="5B6B7B")
for c, h in zip("ABC", ["Driver", "Value", "Source / note"]):
    bas[f"{c}4"] = h; bas[f"{c}4"].font = F(bold=True, color="FFFFFF"); bas[f"{c}4"].fill = HDR
drivers = [
    ("Personnel on board (POB), planning basis", 100, "Proposal: ~100 people on site daily (average 90–95)"),
    ("Contractor / visitor tag pool", 30, "Assumption: rotating contractors, visitors and drivers who wait on site"),
    ("Spare allowance on tags", 0.10, "Assumption: loss, damage and new starters"),
    ("Tracked assets (tools, materials, tags)", 200, "Assumption: stores items issued and returned (Workflow A/E asset custody)"),
    ("Pilot duration (days)", 45, "Proposal: 45-day single-rig pilot"),
    ("Vehicles per day (max)", 40, "Proposal: 5–40 trucks and other vehicles a day (Workflow A)"),
    ("Vehicle lanes (entry + exit)", 2, "Assumption: one entry and one exit lane at the main gate"),
    ("Workflows configured", 6, "Proposal: Workflows A–F"),
    ("Integrated systems", 6, "Proposal: roster, training, medical, permit, booking, catering"),
    ("Authorized mobile app users", 20, "Assumption: rig management, security, medic, RTSC, RSO, Aramco reps"),
    ("VAT rate (KSA)", 0.15, "Saudi Arabia standard VAT rate"),
]
names = {}
for i, (d, v, n) in enumerate(drivers):
    r = 5 + i
    bas[f"A{r}"] = d; bas[f"B{r}"] = v; bas[f"C{r}"] = n
    bas[f"B{r}"].font = F(color=BLUE); bas[f"A{r}"].font = F(); bas[f"C{r}"].font = F(color="5B6B7B")
    if isinstance(v, float): bas[f"B{r}"].number_format = "0%"
    for c in "ABC": bas[f"{c}{r}"].border = BOX
    names[d.split(" (")[0]] = f"'Quantity Basis'!$B${r}"
POB, POOL, SPARE, ASSETS, DAYS, VEH, LANES, WF, SYS, USERS, VAT = [f"'Quantity Basis'!$B${5+i}" for i in range(11)]

zr = 5 + len(drivers) + 2
bas[f"A{zr}"] = "Zone layout used for device counts (from proposal zone model)"; bas[f"A{zr}"].font = F(size=11, bold=True, color=NAVY)
for c, h in zip("ABC", ["Zone", "Control points", "Notes"]):
    bas[f"{c}{zr+1}"] = h; bas[f"{c}{zr+1}"].font = F(bold=True, color="FFFFFF"); bas[f"{c}{zr+1}"].fill = HDR
zones = [("GREEN – Gate", "Pedestrian gate (in/out), vehicle gate (2 lanes), security office", "Safe area"),
         ("CAMP – Dining / camp", "Dining entry, camp reception", "Safe area"),
         ("AMBER – Stores", "Stores counter / issue point", "Safe area"),
         ("RED – Restricted", "Rig floor / work-zone entries (2), medic checkpoint", "Hazardous area: Ex-rated (ATEX/IECEx) devices"),
         ("BLACK – H2S state", "H2S zone entry, linked to gas detection", "Hazardous area: Ex-rated (ATEX/IECEx) devices"),
         ("Muster points", "2 muster points", "Safe area")]
for i, z in enumerate(zones):
    for c, v in zip("ABC", z):
        cell = bas[f"{c}{zr+2+i}"]; cell.value = v; cell.font = F(); cell.border = BOX; cell.alignment = WRAP
for c, w in zip("ABC", [42, 52, 62]): bas.column_dimensions[c].width = w

# ---------------- BOQ ----------------
cols = ["Item", "Description", "Location / zone", "Workflow", "Unit", "Qty", "Unit rate (SAR)", "Amount (SAR)", "Basis / remarks"]
widths = [7, 58, 22, 10, 7, 8, 14, 15, 52]
boq["A1"] = "Bill of Quantities: Connected Rig 45-Day Technical Pilot (single rig)"; boq["A1"].font = F(size=13, bold=True, color=NAVY)
boq["A2"] = "SANAD & Saudi Aramco  |  Rig site safety, security and catering automation  |  Quantities indicative, to be confirmed at site survey"
boq["A2"].font = F(italic=True, color="5B6B7B")
for i, (h, w) in enumerate(zip(cols, widths)):
    c = boq.cell(row=4, column=i + 1, value=h); c.font = F(bold=True, color="FFFFFF"); c.fill = HDR
    c.alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")
    boq.column_dimensions[c.column_letter].width = w
boq.freeze_panes = "A5"

EX = "Ex-rated (ATEX/IECEx) for hazardous area. "
sections = [
 ("A", "Identity and access control", [
  ("Facial recognition terminal, outdoor IP66, rated to 55 °C, with ID/credential reader and display", "GREEN – pedestrian gate", "C, D", "No.", 2, "Entry and exit"),
  ("Facial recognition terminal, indoor, with meal confirmation display", "CAMP – dining entry", "F", "No.", 2, "Dining entry; second unit for peak meal times"),
  ("Facial recognition terminal, indoor, with credential reader", "AMBER – stores counter", "A, F", "No.", 1, "Asset and material issue/return"),
  ("Facial recognition terminal, Ex-rated enclosure, with credential reader", "RED – work-zone entries", "C, D", "No.", 2, EX + "H2S training, medical and role checked before entry"),
  ("Facial recognition terminal, Ex-rated enclosure", "BLACK – H2S zone entry", "C, E", "No.", 1, EX + "Linked to gas detection state"),
  ("Facial recognition terminal, indoor, fitness-to-work check", "RED – medic checkpoint", "C, D", "No.", 1, "Medic clearance status only, no clinical detail"),
  ("Full-height turnstile, bidirectional, fail-safe release on alarm/power loss", "GREEN – pedestrian gate", "C, D", "No.", 1, "Emergency egress never locked"),
  ("Emergency / accessible swing gate with fail-safe release", "GREEN – pedestrian gate", "E", "No.", 1, "Unrestricted emergency egress"),
  ("ID document scanner (national ID / Iqama / passport) at gate desk", "GREEN – security office", "B, C, D", "No.", 1, "Name/ID verification"),
  ("Enrollment station: PC, face enrollment camera, ID scanner, label/tag printer", "GREEN – security office", "All", "Set", 1, "Enrolls crew, contractors, visitors and drivers"),
 ]),
 ("B", "Vehicle and driver access", [
  ("ANPR camera, outdoor IP66, with IR illumination", "GREEN – vehicle gate", "A, B", "No.", f"={LANES}", "One per lane"),
  ("Driver face/overview camera at vehicle lane", "GREEN – vehicle gate", "A, B", "No.", f"={LANES}", "Driver match to booking"),
  ("Boom barrier with vehicle loop detectors, fail-safe", "GREEN – vehicle gate", "A", "No.", f"={LANES}", "Entry and exit lanes"),
  ("Gate intercom / help point", "GREEN – vehicle gate", "A, B", "No.", 1, ""),
  ("Rugged handheld (face + ID + tag) for driver checks", "GREEN – vehicle gate", "B", "No.", 1, "Drivers who wait on site; drop-off drivers not entitled to meals"),
 ]),
 ("C", "Real-time tracking (RFID / BLE)", [
  ("Personnel BLE/RFID wearable tag, intrinsically safe", "All zones", "C, D, E", "No.", f"=ROUNDUP(({POB}+{POOL})*(1+{SPARE}),-1)", "(POB + visitor pool) + spare allowance, rounded up to 10"),
  ("Asset tag (tools, materials, issued items)", "AMBER – stores", "A, F", "No.", f"={ASSETS}", "See Quantity Basis"),
  ("BLE/RFID zone reader / gateway, outdoor IP66", "GREEN, CAMP, AMBER", "All", "No.", 7, "Gate 2, camp 3, stores 2"),
  ("BLE/RFID zone reader / gateway, Ex-rated", "RED, BLACK", "C, D, E", "No.", 6, EX + "Rig floor/work zones 4, H2S zone 2"),
  ("Muster point reader with status display", "Muster points", "E", "No.", 2, "Automatic muster count against live POB"),
  ("Handheld RFID reader for stores and muster sweeps", "AMBER / muster", "A, E", "No.", 2, ""),
  ("Tag charging / issue rack", "GREEN – security office", "C, D", "No.", 2, ""),
 ]),
 ("D", "Zone sensing and safety integration", [
  ("LiDAR sensor, IP67, for anonymous occupancy and restricted-area entry", "RED / BLACK", "C, E", "No.", 4, "Hazardous-area enclosure where required"),
  ("Interface module to existing fixed gas/H2S detection system (Modbus/relay I/O)", "BLACK – H2S state", "E", "No.", 1, "Existing gas detectors reused; not supplied"),
  ("Zone status LED sign (GREEN / AMBER / RED / BLACK state)", "Zone entries", "E", "No.", 5, "One per zone entry"),
  ("Man-down / emergency button integration (via wearable tag)", "All zones", "E", "Lot", 1, "Uses personnel tags; configuration only"),
 ]),
 ("E", "Rig edge platform and network", [
  ("Rig edge server, rugged, dual PSU, GPU for face matching", "GREEN – security office", "All", "No.", 2, "Two nodes for resilience; local POB/muster during WAN loss"),
  ("Online UPS 3 kVA with 2-hour battery", "Security office / comms cabinets", "All", "No.", 2, ""),
  ("Industrial managed PoE switch, 8-port, extended temperature", "Field cabinets", "All", "No.", 6, ""),
  ("Next-generation firewall for network segmentation", "GREEN – security office", "All", "No.", 1, "Segmented, encrypted traffic"),
  ("Outdoor point-to-point wireless bridge (pair)", "Camp ↔ rig ↔ gate", "All", "Pair", 2, "Where cable runs are impractical"),
  ("Outdoor IP66 network cabinet with cooling", "Field locations", "All", "No.", 4, ""),
  ("Outdoor armoured Cat6 cable, installed", "Site", "All", "m", 1500, "Estimate; confirm at survey"),
  ("Armoured single-mode fibre, installed", "Site", "All", "m", 500, "Estimate; confirm at survey"),
  ("LTE backup router for WAN backhaul", "GREEN – security office", "All", "No.", 1, "Primary WAN link existing; not supplied"),
  ("Poles, brackets, sunshields and mounting hardware", "Site", "All", "Lot", 1, ""),
 ]),
 ("F", "Dashboards and user devices", [
  ("Rig dashboard workstation with dual monitors", "Rig manager / security office", "All", "No.", 2, ""),
  ("55-inch display for live POB, zones and alerts", "GREEN – security office", "All", "No.", 1, ""),
  ("Rugged tablet for supervisors (gate, camp boss, medic, RSO, stores)", "Various", "All", "No.", 5, "Aramco users use their own approved mobile devices"),
 ]),
 ("G", "Software and licences (45-day pilot)", [
  ("Rig edge policy engine and platform licence, per rig", "Rig", "All", "Rig", 1, "Pilot period"),
  ("Facial recognition identity licence", "Rig", "All", "Identity", f"=ROUNDUP(({POB}+{POOL})*(1+{SPARE}),-1)", "Same count as personnel tags"),
  ("ANPR licence per lane", "GREEN – vehicle gate", "A, B", "Lane", f"={LANES}", ""),
  ("Rig dashboard and alert module", "Rig", "All", "Lot", 1, ""),
  ("Mobile app user licence (Aramco / SANAD authorized users)", "Users", "All", "User", f"={USERS}", ""),
  ("Integration connector (roster, training, medical, permit, booking, catering)", "Systems", "All", "Interface", f"={SYS}", "One per approved system"),
 ]),
 ("H", "Services", [
  ("Site survey and detailed engineering (pilot days 1–10)", "Rig", "All", "Lot", 1, "Confirms all quantities in this BOQ"),
  ("Mobilization, logistics, site permits and HSE induction", "Rig", "All", "Lot", 1, ""),
  ("Installation, cabling and termination", "Rig", "All", "Lot", 1, ""),
  ("Workflow configuration and testing", "Rig", "A–F", "Workflow", f"={WF}", "Workflows A–F"),
  ("Enrollment of crew, contractors and visitors", "Rig", "All", "Lot", 1, ""),
  ("Cybersecurity review and Aramco approval documentation", "Rig", "All", "Lot", 1, ""),
  ("Training: rig management, security, medic, camp boss, RSO", "Rig", "All", "Session", 5, ""),
  ("On-site pilot support engineer", "Rig", "All", "Man-day", f"={DAYS}", "Full pilot period"),
  ("Remote support and monitoring", "Remote", "All", "Day", f"={DAYS}", ""),
  ("Muster drill testing, KPI reconciliation and acceptance report (days 39–45)", "Rig", "All", "Lot", 1, ""),
 ]),
]

r = 5
sec_rows = {}
for code, title, items in sections:
    boq.cell(row=r, column=1, value=code).font = F(bold=True, color=NAVY)
    boq.cell(row=r, column=2, value=title).font = F(bold=True, color=NAVY)
    for c in range(1, 10): boq.cell(row=r, column=c).fill = SEC
    r += 1; first = r
    for i, (desc, loc, wf, unit, qty, note) in enumerate(items):
        vals = [f"{code}.{i+1}", desc, loc, wf, unit, qty, None, f'=IF(G{r}="",0,F{r}*G{r})', note]
        for c, v in enumerate(vals, 1):
            cell = boq.cell(row=r, column=c, value=v); cell.font = F(); cell.border = BOX; cell.alignment = WRAP
        q = boq.cell(row=r, column=6)
        q.font = F(color=GREEN if isinstance(qty, str) else BLUE); q.number_format = "#,##0"; q.alignment = Alignment(horizontal="center", vertical="top")
        boq.cell(row=r, column=5).alignment = Alignment(horizontal="center", vertical="top")
        boq.cell(row=r, column=4).alignment = Alignment(horizontal="center", vertical="top")
        g = boq.cell(row=r, column=7); g.fill = YEL; g.font = F(color=BLUE); g.number_format = SAR
        boq.cell(row=r, column=8).number_format = SAR
        r += 1
    boq.cell(row=r, column=7, value=f"Subtotal {code}").font = F(bold=True)
    s = boq.cell(row=r, column=8, value=f"=SUM(H{first}:H{r-1})"); s.font = F(bold=True); s.number_format = SAR
    s.border = Border(top=Side(style="thin", color=NAVY))
    sec_rows[code] = (title, r)
    r += 2

# Exclusions
boq.cell(row=r, column=2, value="Excluded from this BOQ").font = F(bold=True, color=NAVY)
for e in ["Central monitoring room and fleet-wide control screen (next phase)",
          "Existing fixed gas/H2S detectors and primary WAN link (reused)",
          "Aramco users' mobile phones",
          "Civil works beyond poles and mounting (trenching, concrete bases), unless confirmed at survey",
          "Catering, roster, training, medical, permit and booking systems themselves (only the integrations are included)"]:
    r += 1; boq.cell(row=r, column=2, value="• " + e).font = F(color="5B6B7B")

# ---------------- Summary ----------------
summ.column_dimensions["A"].width = 8; summ.column_dimensions["B"].width = 52; summ.column_dimensions["C"].width = 20; summ.column_dimensions["D"].width = 50
summ["A1"] = "Connected Rig 45-Day Technical Pilot: Bill of Quantities"; summ["A1"].font = F(size=14, bold=True, color=NAVY)
summ["A2"] = "SANAD & Saudi Aramco  |  Single rig  |  Based on the Connected Rig pilot proposal (December 2026)"; summ["A2"].font = F(color="5B6B7B")
for c, h in zip("ABCD", ["Section", "Description", "Amount (SAR)", "Note"]):
    summ[f"{c}4"] = h; summ[f"{c}4"].font = F(bold=True, color="FFFFFF"); summ[f"{c}4"].fill = HDR
sr = 5
for code, (title, row) in sec_rows.items():
    summ[f"A{sr}"] = code; summ[f"B{sr}"] = title
    summ[f"C{sr}"] = f"=BOQ!H{row}"; summ[f"C{sr}"].font = F(color=GREEN); summ[f"C{sr}"].number_format = SAR
    for c in "ABCD": summ[f"{c}{sr}"].border = BOX
    summ[f"A{sr}"].font = F(bold=True, color=NAVY); summ[f"B{sr}"].font = F()
    sr += 1
summ[f"B{sr}"] = "Total before VAT"; summ[f"B{sr}"].font = F(bold=True)
summ[f"C{sr}"] = f"=SUM(C5:C{sr-1})"; summ[f"C{sr}"].font = F(bold=True); summ[f"C{sr}"].number_format = SAR
summ[f"B{sr+1}"] = "VAT"; summ[f"B{sr+1}"].font = F()
summ[f"C{sr+1}"] = f"=C{sr}*{VAT}"; summ[f"C{sr+1}"].number_format = SAR; summ[f"C{sr+1}"].font = F()
summ[f"D{sr+1}"] = "Rate on Quantity Basis sheet (15%)"; summ[f"D{sr+1}"].font = F(color="5B6B7B")
summ[f"B{sr+2}"] = "Grand total (SAR)"; summ[f"B{sr+2}"].font = F(bold=True, color=NAVY, size=10)
summ[f"C{sr+2}"] = f"=C{sr}+C{sr+1}"; summ[f"C{sr+2}"].font = F(bold=True, color=NAVY, size=10); summ[f"C{sr+2}"].number_format = SAR
summ[f"C{sr+2}"].border = Border(top=Side(style="thin", color=NAVY), bottom=Side(style="double", color=NAVY))

lr = sr + 5
summ[f"A{lr}"] = "How to use"; summ[f"A{lr}"].font = F(size=11, bold=True, color=NAVY)
legend = [
 ("Yellow cells (BOQ column G)", "Enter the unit rate in SAR. Amounts, subtotals, VAT and the grand total calculate automatically. Example: 2 terminals × 12,000 = 24,000."),
 ("Blue numbers", "Hardcoded quantities and drivers taken from the proposal or assumed. Confirm at the site survey."),
 ("Green numbers", "Calculated from the Quantity Basis sheet (POB, visitor pool, lanes, pilot days, users)."),
 ("Ex-rated", "Devices in RED and BLACK zones must carry ATEX/IECEx certification for the rig's hazardous-area classification."),
 ("Scope", "Single-rig, 45-day technical pilot. Central monitoring room and fleet screen are next phase and excluded."),
]
for i, (a, b) in enumerate(legend):
    summ[f"A{lr+1+i}"] = a; summ[f"A{lr+1+i}"].font = F(bold=True); summ[f"A{lr+1+i}"].alignment = WRAP
    summ.merge_cells(f"A{lr+1+i}:B{lr+1+i}")
    summ[f"C{lr+1+i}"] = b; summ.merge_cells(f"C{lr+1+i}:D{lr+1+i}")
    summ[f"C{lr+1+i}"].font = F(); summ[f"C{lr+1+i}"].alignment = WRAP
    summ.row_dimensions[lr+1+i].height = 26
summ["A" + str(lr+1)].fill = YEL

for ws in (summ, boq, bas):
    ws.sheet_view.showGridLines = False
    ws.page_setup.orientation = "landscape"; ws.page_setup.fitToWidth = 1; ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
boq.print_title_rows = "4:4"
wb.save(OUT)
print("saved", OUT)
