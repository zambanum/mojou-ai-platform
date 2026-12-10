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
    ("Exchange rate (SAR per USD)", 3.75, "Saudi riyal peg"),
    ("Import uplift on equipment", 0.20, "Assumption: freight, 5% customs duty, insurance and local distributor margin"),
    ("Contingency", 0.10, "Assumption: budgetary estimate before site survey"),
]
names = {}
for i, (d, v, n) in enumerate(drivers):
    r = 5 + i
    bas[f"A{r}"] = d; bas[f"B{r}"] = v; bas[f"C{r}"] = n
    bas[f"B{r}"].font = F(color=BLUE); bas[f"A{r}"].font = F(); bas[f"C{r}"].font = F(color="5B6B7B")
    if isinstance(v, float) and v < 1: bas[f"B{r}"].number_format = "0%"
    for c in "ABC": bas[f"{c}{r}"].border = BOX
    names[d.split(" (")[0]] = f"'Quantity Basis'!$B${r}"
POB, POOL, SPARE, ASSETS, DAYS, VEH, LANES, WF, SYS, USERS, VAT, FX, UPLIFT, CONT = [f"'Quantity Basis'!$B${5+i}" for i in range(14)]

zr = 5 + len(drivers) + 2
bas[f"A{zr}"] = "Zone layout used for device counts (from proposal zone model)"; bas[f"A{zr}"].font = F(size=11, bold=True, color=NAVY)
for c, h in zip("ABC", ["Zone", "Control points", "Notes"]):
    bas[f"{c}{zr+1}"] = h; bas[f"{c}{zr+1}"].font = F(bold=True, color="FFFFFF"); bas[f"{c}{zr+1}"].fill = HDR
zones = [("GREEN – Gate", "Pedestrian gate (in/out), vehicle gate (2 lanes), security office", "Safe area"),
         ("CAMP – Dining / camp", "Dining entry, camp reception", "Safe area"),
         ("AMBER – Stores", "Stores counter / issue point", "Safe area"),
         ("RED – Restricted", "Rig floor / work-zone entries (2, gateless), medic checkpoint", "Hazardous area: Ex-rated (ATEX/IECEx) devices"),
         ("BLACK – H2S state", "H2S zone entry (gas monitoring by Aramco's own systems)", "Hazardous area: Ex-rated (ATEX/IECEx) devices"),
         ("Muster points", "2 muster points", "Safe area")]
for i, z in enumerate(zones):
    for c, v in zip("ABC", z):
        cell = bas[f"{c}{zr+2+i}"]; cell.value = v; cell.font = F(); cell.border = BOX; cell.alignment = WRAP
for c, w in zip("ABC", [42, 52, 62]): bas.column_dimensions[c].width = w

# ---------------- BOQ (with selected models and specifications) ----------------
cols = ["Item", "Description", "Location / zone", "Workflow", "Selected make / model", "Alternate", "Required specification", "Certification / area", "Unit", "Qty", "Est. unit price (USD)", "Unit rate (SAR)", "Amount (SAR)", "Price basis", "Remarks"]
widths = [6, 34, 18, 8, 26, 22, 40, 20, 7, 7, 12, 12, 13, 20, 30]
boq["A1"] = "Bill of Quantities and Equipment Selection: Connected Rig 45-Day Technical Pilot (single rig)"; boq["A1"].font = F(size=13, bold=True, color=NAVY)
boq["A2"] = "SANAD & Saudi Aramco  |  Models are a design selection subject to Aramco approved-vendor list, hazardous-area classification and site survey  |  Budgetary estimate, accuracy about ±25%"
boq["A2"].font = F(italic=True, color="5B6B7B")
for i, (h, w) in enumerate(zip(cols, widths)):
    c = boq.cell(row=4, column=i + 1, value=h); c.font = F(bold=True, color="FFFFFF"); c.fill = HDR
    c.alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")
    boq.column_dimensions[c.column_letter].width = w
boq.row_dimensions[4].height = 28
boq.freeze_panes = "C5"

SAFE = "Safe area"; Z2 = "ATEX/IECEx Zone 2 (II 3G)"; Z1 = "ATEX/IECEx Zone 1 (II 2G)"; Z0 = "ATEX/IECEx Zone 0 (II 1G)"
OUT55 = "Outdoor IP65+; rated to 55 °C or higher, or installed under sunshade canopy"
TAGQ = f"=ROUNDUP(({POB}+{POOL})*(1+{SPARE}),-1)"

W = "Reseller price (web)"; E = "Estimate"; S_ = "Estimate (services)"; L_ = "Estimate (licence, pilot)"
PRICE = {
 "A.1": (900, E), "A.2": (2000, W), "A.3": (2000, W), "A.4": (900, E), "A.5": (900, E), "A.6": (2000, W),
 "A.7": (12000, E), "A.8": (6000, E), "A.9": (3500, E), "A.10": (4000, E), "A.11": (400, E),
 "B.1": (1450, W), "B.2": (1000, E), "B.3": (3500, E), "B.4": (900, E), "B.5": (1800, E),
 "C.1": (180, E), "C.2": (120, E), "C.3": (1300, E), "C.4": (6500, E), "C.5": (9000, E), "C.6": (3000, E),
 "C.7": (1800, E), "C.8": (4100, W), "C.9": (800, E),
 "D.1": (9000, E), "D.2": (2000, E), "D.3": (5000, E), "D.4": (400, E), "D.5": (3000, E),
 "E.1": (20000, E + " (Dell base $11,399 + GPU, RAM, storage)"), "E.2": (4000, E), "E.3": (1600, E), "E.4": (4970, W + ", 1-yr bundle"),
 "E.5": (3500, E), "E.6": (500, E), "E.7": (6000, E), "E.8": (8, E + " (supply + install)"), "E.9": (10, E + " (supply + install)"), "E.10": (8000, E),
 "F.1": (3000, E), "F.2": (1400, E), "F.3": (750, E),
 "G.1": (20000, L_), "G.2": (10, L_), "G.3": (0, "Included in B.1"), "G.4": (5000, L_), "G.5": (30, L_), "G.6": (6000, L_),
 "H.1": (15000, S_), "H.2": (10000, S_), "H.3": (35000, S_), "H.4": (4000, S_), "H.5": (3000, S_), "H.6": (12000, S_),
 "H.7": (1500, S_), "H.8": (600, S_), "H.9": (200, S_), "H.10": (6000, S_),
}
# (desc, loc, wf, model, alt, spec, cert, unit, qty, remark)
sections = [
 ("A", "Identity and access control", [
  ("Face recognition terminal, outdoor, with card/credential reader", "GREEN – pedestrian gate", "C, D", "Hikvision DS-K1T673TDX", "ZKTeco FaceTima 8", "Face + card; ≤ 0.5 s match; ≥ 10,000 faces; PoE; OSDP/Wiegand; operating -30 to 60 °C", SAFE, "No.", 2, "Entry and exit. Under sunshade canopy (item A.11)"),
  ("Face recognition terminal, indoor, with meal confirmation display", "CAMP – dining entry", "F", "Suprema BioStation 3", "Hikvision DS-K1T673 series", "Face + card; IP65/IK06; -20 to 50 °C; PoE; 5-inch+ display for meal confirmation", SAFE, "No.", 2, "Second unit for peak meal times"),
  ("Face recognition terminal, indoor, with card reader", "AMBER – stores counter", "A, F", "Suprema BioStation 3", "Hikvision DS-K1T673 series", "Face + card; IP65; PoE; links issue/return to identity", SAFE, "No.", 1, "Asset and material issue/return"),
  ("Face check-in point at restricted-zone entry (gateless)", "RED – work-zone entries", "C, D", "Hikvision DS-K1T673TDX", "ZKTeco FaceTima 8", "As A.1, used as walk-up check-in with no barrier: confirms the person matches the badge; mismatch alerts RSO. In the safe area at the zone boundary, never inside Zone 1", SAFE + " (boundary)", "No.", 2, "Gateless zone. No face terminal is certified for Zone 1; tracking inside by Ex tags"),
  ("Face check-in point at H2S zone entry (gateless)", "BLACK – H2S zone entry", "C, E", "Hikvision DS-K1T673TDX", "ZKTeco FaceTima 8", "As A.1, walk-up check-in with no barrier: H2S training, role and work permit verified; uncleared entry alerts RSO", SAFE + " (boundary)", "No.", 1, "H2S monitoring stays with Aramco's own gas systems"),
  ("Face recognition terminal, indoor, fitness-to-work check", "RED – medic checkpoint", "C, D", "Suprema BioStation 3", "Hikvision DS-K1T673 series", "Face + card; medic approves fit-to-work; stores clearance status only", SAFE, "No.", 1, "No clinical detail stored"),
  ("Full-height turnstile, bidirectional, fail-safe", "GREEN – pedestrian gate", "C, D", "Boon Edam Turnlock series (regional model)", "Gunnebo / Automatic Systems full-height", "Galvanized/stainless; 15–18 persons/min; fail-safe on alarm or power loss; UL 294; corrosion protection for desert/coastal", SAFE, "No.", 1, "Confirm KSA model availability"),
  ("Emergency / side exit gate, fail-safe", "GREEN – pedestrian gate", "E", "Boon Edam Turnlock Side Gate", "Matching full-height gate", "Free egress on emergency release; drop-out on power loss", SAFE, "No.", 1, "Emergency egress never locked"),
  ("ID document reader (Iqama / national ID / passport)", "GREEN – security office", "B, C, D", "Regula 70X4M", "Thales Gemalto AT10K", "Full-page; white/IR/UV light; RFID chip read (ISO 14443 A/B); -10 to 50 °C; USB", SAFE + " (indoor)", "No.", 1, ""),
  ("Enrollment station: PC, enrollment face terminal, label printer", "GREEN – security office", "All", "Dell OptiPlex tower + Suprema BioStation 3 + Zebra ZD421", "HP / Lenovo equivalent", "i7, 32 GB RAM, 1 TB SSD; enrolls face, ID and tag in one step", SAFE + " (indoor)", "Set", 1, "Uses ID reader A.9"),
  ("Sunshade canopy for outdoor face terminals", "Gate, RED, BLACK boundaries", "C, D", "Fabricated stainless/aluminium hood", "Vendor hood kit", "Shades screen from direct sun; keeps device inside rated temperature", SAFE, "No.", 5, "KSA summer sun load"),
 ]),
 ("B", "Vehicle and driver access", [
  ("ANPR camera kit with on-camera plate verification", "GREEN – vehicle gate", "A, B", "Axis P1465-LE-3 License Plate Verifier Kit", "Hikvision DeepinView ANPR", "1080p; 29 mm lens; reads 7–20 m; IR; on-camera allow/deny list; PoE Class 3", SAFE, "No.", f"={LANES}", "One per lane; LPV app included"),
  ("Driver face / overview camera", "GREEN – vehicle gate", "A, B", "Axis P1465-LE", "Hikvision 4 MP bullet", "1080p+; WDR; IR; IP66; PoE", SAFE, "No.", f"={LANES}", "Driver match to booking"),
  ("Boom barrier with loop detectors, fail-safe", "GREEN – vehicle gate", "A", "FAAC B680H", "CAME GARD", "Up to 5 m boom; continuous duty; manual release; loop safety detection", SAFE, "No.", f"={LANES}", "Entry and exit lanes"),
  ("Video intercom / help point", "GREEN – vehicle gate", "A, B", "Axis I8116-E", "2N IP Force", "SIP; IP65; IK08; PoE", SAFE, "No.", 1, ""),
  ("Rugged handheld for driver checks (face + ID + BLE)", "GREEN – vehicle gate", "B", "Zebra TC58", "Samsung Galaxy XCover", "Android; IP65/IP68; BLE; camera for face check", SAFE, "No.", 1, "Drivers who wait on site only"),
 ]),
 ("C", "Real-time tracking (BLE)", [
  ("Personnel BLE badge tag, intrinsically safe", "All zones", "C, D, E", "BARTEC (Extronics) iTAG XB20", "BARTEC iTAG XB10", "BLE (iBeacon/Eddystone); -20 to 55 °C; badge format", Z0, "No.", TAGQ, "(POB + visitor pool) + spare, rounded up to 10"),
  ("Asset BLE tag, intrinsically safe", "AMBER – stores", "A, F", "BARTEC (Extronics) iTAG XB10", "Standard BLE asset tag (safe area only)", "BLE; IP68; replaceable coin cell; up to 5 years battery", Z0, "No.", f"={ASSETS}", ""),
  ("BLE gateway, outdoor", "GREEN, CAMP, AMBER", "All", "Cassia Networks X2000", "Zebra / Kontakt.io gateway", "Outdoor IP66; long-range BLE; PoE; MQTT/REST to edge", SAFE, "No.", 7, "Gate 2, camp 3, stores 2"),
  ("BLE gateway, hazardous area Zone 2", "RED / BLACK (Zone 2 areas)", "C, D, E", "BARTEC iWAP XN3 X2000", "Litum ATEX Gateway", "Cassia-based BLE gateway; IP66; ATEX/IECEx Zone 2/22", Z2, "No.", 4, "Rig floor and work-zone perimeter"),
  ("BLE gateway, hazardous area Zone 1", "RED / BLACK (Zone 1 areas)", "C, E", "Litum ATEX Gateway", "Standard gateway in Zone 1 Ex d enclosure", "BLE/UWB; ATEX/IECEx Zone 1 and 2", Z1, "No.", 2, "Only if survey confirms Zone 1 coverage is needed"),
  ("Muster point station: BLE gateway + outdoor display", "Muster points", "E", "Cassia X2000 + Samsung Galaxy Tab Active5 in IP66 enclosure", "Dedicated muster display", "Live muster count vs POB; works on edge during WAN loss", SAFE, "No.", 2, ""),
  ("Rugged handheld for stores and safe-area sweeps", "AMBER / muster", "A, E", "Zebra TC58", "Samsung Galaxy XCover", "Android; BLE; IP65/IP68", SAFE, "No.", 1, ""),
  ("Ex tablet for hazardous-area sweeps and RSO", "RED / BLACK", "C, E", "Pepperl+Fuchs (ecom) Tab-Ex 03 DZ1", "i.safe MOBILE IS940.1", "Android; -20 to 55 °C; II 2G Ex db ia IIC T6 Gb; IP64", Z1, "No.", 2, "Muster sweep inside classified areas"),
  ("Tag charging / issue rack", "GREEN – security office", "C, D", "Vendor rack for iTAG", "Wall-mounted key/tag cabinet", "Holds tag pool; issue/return logged", SAFE + " (indoor)", "No.", 2, ""),
 ]),
 ("D", "Zone sensing and alerts", [
  ("3D LiDAR sensor: virtual line at gateless zone entries", "RED / BLACK 4, CAMP 2, AMBER 1", "C, E, F", "Ouster OS1 (Rev7)", "Blickfeld / Hesai security LiDAR", "-40 to 60 °C; IP68/IP69K; counts every person crossing the zone line; flags crossings with no authorized badge", SAFE + " (aimed into zone)", "No.", 7, "Not Ex-certified: mount outside classified area or in certified enclosure"),
  ("LiDAR perception software", "Edge server", "C, E", "Ouster Gemini", "Vendor perception software", "Zone line crossings and counts to policy engine; matched with BLE badges", "-", "Sensor", 7, ""),
  ("Zone marking: colour-coded ground lines and entry signs", "All zone entries", "All", "Industrial floor paint / thermoplastic lines + aluminium signs", "Equivalent", "Zone colours GREEN, CAMP, AMBER, RED, BLACK; bilingual Arabic/English signs; non-slip, UV resistant", "-", "Lot", 1, "Marks gateless zones on the ground"),
  ("Zone access / muster status sign", "GREEN, CAMP, AMBER", "E", "Patlite / Werma LED signal tower", "Generic LED sign", "Multi-colour LED; driven by the platform (access state, muster in progress)", SAFE, "No.", 3, ""),
  ("Man-down / emergency alert", "All zones", "E", "Configuration on wearable tag", "BARTEC iTAG X30 (hybrid RTLS)", "Motion/no-motion and button alert to dashboard", "-", "Lot", 1, "Confirm tag variant supports man-down"),
 ]),
 ("E", "Rig edge platform and network", [
  ("Rig edge server, rugged, GPU", "GREEN – security office", "All", "Dell PowerEdge XR7620 + NVIDIA L4", "Dell PowerEdge XR8000", "Short-depth rugged; -5 to 55 °C (select configs); 2× NVMe RAID1; 64 GB+ RAM", SAFE + " (indoor, A/C)", "No.", 2, "Active/standby; local POB/muster on WAN loss"),
  ("Online UPS 3 kVA with 2-hour runtime", "Security office / comms", "All", "APC Smart-UPS SRT 3000 VA + SRT battery packs", "Eaton 9SX 3000", "Online double conversion; network card; extended battery", SAFE + " (indoor)", "No.", 2, ""),
  ("Industrial PoE switch, managed", "Field cabinets", "All", "Moxa EDS-4008 series (-T, 4× PoE 802.3bt)", "Cisco Catalyst IE3300 PoE", "8 ports incl. 4 PoE; -40 to 75 °C (wide-temp model); VLAN, IEEE 802.1X", SAFE, "No.", 6, ""),
  ("Next-generation firewall, rugged", "GREEN – security office", "All", "Fortinet FortiGate Rugged 70G", "FortiGate Rugged 60F", "-40 to 75 °C; IPS; VPN; VLAN segmentation (OT, CCTV, access, corporate)", SAFE, "No.", 1, "Includes 1-year FortiCare/UTP"),
  ("Point-to-point wireless bridge (pair)", "Camp ↔ rig ↔ gate", "All", "Cambium Networks PTP 550E", "Siklu EtherHaul", "≥ 300 Mbps; IP66/67; licence-exempt band; AES encryption", SAFE, "Pair", 2, "Where cable runs are impractical"),
  ("5G/LTE backup router", "GREEN – security office", "All", "Teltonika RUTX50", "Cisco IR1101", "5G/LTE dual SIM; -40 to 75 °C; IPsec VPN", SAFE + " (in cabinet)", "No.", 1, "Primary WAN link existing"),
  ("Outdoor network cabinet with cooling", "Field locations", "All", "Rittal AX/CS outdoor + Blue e cooling unit", "nVent Hoffman", "IP66; active cooling for 55 °C ambient; lockable", SAFE, "No.", 4, ""),
  ("Outdoor armoured Cat6 cable, installed", "Site", "All", "Belden / CommScope armoured Cat6 LSZH", "Equivalent", "Cat6 S/FTP, UV and oil resistant, steel-wire armoured", "-", "m", 1500, "Estimate; confirm at survey"),
  ("Armoured single-mode fibre, 12-core, installed", "Site", "All", "Corning / CommScope OS2 armoured", "Equivalent", "OS2 12-core, rodent and UV resistant", "-", "m", 500, "Estimate; confirm at survey"),
  ("Poles, brackets and mounting hardware", "Site", "All", "Galvanized steel poles and brackets", "-", "Hot-dip galvanized; wind-rated", "-", "Lot", 1, ""),
 ]),
 ("F", "Dashboards and user devices", [
  ("Rig dashboard workstation with dual 27-inch monitors", "Rig manager / security office", "All", "Dell OptiPlex tower + Dell 27-inch monitors", "HP / Lenovo equivalent", "i7, 32 GB RAM; dual 27-inch QHD", SAFE + " (indoor)", "No.", 2, ""),
  ("55-inch professional display, 24/7", "GREEN – security office", "All", "Samsung QM55C", "LG UH5 series", "4K; 24/7 rated; wall mount", SAFE + " (indoor)", "No.", 1, ""),
  ("Rugged tablet for supervisors (safe areas)", "Gate, camp boss, medic", "All", "Samsung Galaxy Tab Active5", "Zebra ET45", "Android; IP68; MIL-STD-810H; BLE", SAFE, "No.", 3, "RSO uses Ex tablet C.8"),
 ]),
 ("G", "Software and licences (45-day pilot)", [
  ("Rig edge policy engine and platform licence", "Rig", "All", "Solution provider platform", "-", "Access rules, POB, zones, muster, workflows A–F, audit log; runs on edge", "-", "Rig", 1, "Pilot period"),
  ("Face identity licence", "Rig", "All", "Solution provider platform", "-", "Per enrolled identity", "-", "Identity", TAGQ, "Same count as personnel tags"),
  ("ANPR plate verification", "GREEN – vehicle gate", "A, B", "AXIS License Plate Verifier (in kit B.1)", "-", "Allow/deny list synced from booking system", "-", "Lane", f"={LANES}", "Included with camera kit; enter 0 rate if bundled"),
  ("Rig dashboard and alert module", "Rig", "All", "Solution provider platform", "-", "Live POB, zones, alerts; acknowledge/escalate", "-", "Lot", 1, ""),
  ("Mobile app user licence", "Users", "All", "Solution provider platform", "-", "Role-based mobile views", "-", "User", f"={USERS}", ""),
  ("Integration connector", "Systems", "All", "Solution provider platform", "-", "Roster, training, medical, permit, booking, catering; API or file", "-", "Interface", f"={SYS}", "One per approved system"),
 ]),
 ("H", "Services", [
  ("Site survey, hazardous-area review and detailed engineering", "Rig", "All", "-", "-", "Confirm device positions against rig area classification drawing; final design", "-", "Lot", 1, "Days 1–10"),
  ("Mobilization, logistics, site permits and HSE induction", "Rig", "All", "-", "-", "", "-", "Lot", 1, ""),
  ("Installation, cabling and termination", "Rig", "All", "-", "-", "Ex installation by certified (CompEx or equivalent) technicians", "-", "Lot", 1, ""),
  ("Workflow configuration and testing", "Rig", "A–F", "-", "-", "", "-", "Workflow", f"={WF}", "Workflows A–F"),
  ("Enrollment of crew, contractors and visitors", "Rig", "All", "-", "-", "", "-", "Lot", 1, ""),
  ("Cybersecurity review and Aramco approval documentation", "Rig", "All", "-", "-", "Aramco third-party cybersecurity (SACS-002) and NCA ECC alignment", "-", "Lot", 1, ""),
  ("Training: rig management, security, medic, camp boss, RSO", "Rig", "All", "-", "-", "", "-", "Session", 5, ""),
  ("On-site pilot support engineer", "Rig", "All", "-", "-", "", "-", "Man-day", f"={DAYS}", "Full pilot period"),
  ("Remote support and monitoring", "Remote", "All", "-", "-", "", "-", "Day", f"={DAYS}", ""),
  ("Muster drill testing, KPI reconciliation and acceptance report", "Rig", "All", "-", "-", "", "-", "Lot", 1, "Days 39–45"),
 ]),
]

r = 5
sec_rows = {}
ROWOF = {}
for code, title, items in sections:
    boq.cell(row=r, column=1, value=code).font = F(bold=True, color=NAVY)
    boq.cell(row=r, column=2, value=title).font = F(bold=True, color=NAVY)
    for c in range(1, 16): boq.cell(row=r, column=c).fill = SEC
    r += 1; first = r
    for i, (desc, loc, wf, model, alt, spec, cert, unit, qty, note) in enumerate(items):
        ref = f"{code}.{i+1}"; usd, basis = PRICE[ref]
        upl = code in "ABCDEF"
        rate = f"=ROUND(K{r}*{FX}*(1+{UPLIFT}),0)" if upl else f"=ROUND(K{r}*{FX},0)"
        vals = [ref, desc, loc, wf, model, alt, spec, cert, unit, qty, usd, rate, f"=J{r}*L{r}", basis, note]
        for c, v in enumerate(vals, 1):
            cell = boq.cell(row=r, column=c, value=v); cell.font = F(size=8.5); cell.border = BOX; cell.alignment = WRAP
        boq.cell(row=r, column=5).font = F(size=8.5, bold=True, color=NAVY)
        if "Zone 1" in cert or "Zone 0" in cert or "Zone 2" in cert:
            boq.cell(row=r, column=8).font = F(size=8.5, bold=True, color="C00000")
        q = boq.cell(row=r, column=10)
        q.font = F(size=8.5, color=GREEN if isinstance(qty, str) else BLUE); q.number_format = "#,##0"; q.alignment = Alignment(horizontal="center", vertical="top")
        for c in (4, 9): boq.cell(row=r, column=c).alignment = Alignment(horizontal="center", vertical="top", wrap_text=True)
        g = boq.cell(row=r, column=11); g.fill = YEL; g.font = F(size=8.5, color=BLUE); g.number_format = '#,##0;(#,##0);"-"'
        boq.cell(row=r, column=12).number_format = SAR
        boq.cell(row=r, column=13).number_format = SAR
        ROWOF[ref] = r
        r += 1
    boq.cell(row=r, column=12, value=f"Subtotal {code}").font = F(bold=True)
    s = boq.cell(row=r, column=13, value=f"=SUM(M{first}:M{r-1})"); s.font = F(bold=True); s.number_format = SAR
    s.border = Border(top=Side(style="thin", color=NAVY))
    sec_rows[code] = (title, r)
    r += 2

boq.cell(row=r, column=2, value="Excluded from this BOQ").font = F(bold=True, color=NAVY)
for e in ["Central monitoring room and fleet-wide control screen (next phase)",
          "Gas/H2S detection and alarm systems: Aramco's own, not connected in this pilot",
          "Primary WAN link (existing)",
          "Aramco users' mobile phones",
          "Civil works beyond poles and mounting (trenching, concrete bases), unless confirmed at survey",
          "Catering, roster, training, medical, permit and booking systems themselves (only the integrations are included)"]:
    r += 1; boq.cell(row=r, column=2, value="• " + e).font = F(color="5B6B7B")

# ---------------- System Design ----------------
des = wb.create_sheet("System Design", 1)
des.column_dimensions["A"].width = 30; des.column_dimensions["B"].width = 95
des["A1"] = "System design: connected rig pilot (single rig)"; des["A1"].font = F(size=13, bold=True, color=NAVY)
blocks = [
 ("Architecture (four layers)", [
  ("1. Field devices", "Face terminals, ID reader, ANPR cameras, BLE tags and gateways, LiDAR, turnstile and barriers."),
  ("2. Rig edge", "Two rugged edge servers (active/standby) in the security office run the policy engine, POB, zones, muster, face matching and audit log. Works fully offline; queued events sync when the WAN returns."),
  ("3. Users", "Rig dashboard workstations, 55-inch POB/alert display, supervisor tablets, Ex tablets, Aramco mobile app views."),
  ("4. Integrations", "Roster, training, medical (status only), permit, booking and catering systems through API or file connectors."),
 ]),
 ("Zone placement rules", [
  ("GREEN – Gate (safe area)", "2 face terminals + turnstile + side gate (pedestrians); 2 ANPR + 2 driver cameras + 2 barriers (vehicles); intercom; ID reader and enrollment in security office."),
  ("CAMP – Dining (safe area)", "2 face terminals at dining entry for meal confirmation; 3 BLE gateways; 2 LiDAR on the zone line."),
  ("AMBER – Stores (safe area)", "1 face terminal at issue counter; 2 BLE gateways; 1 LiDAR on the zone line; asset tags on issued items."),
  ("RED – Restricted (classified)", "Gateless. Walk-up face check-in at the zone boundary in the safe area (2 terminals). Inside: Zone 2 BLE gateways (4) and, only if needed, Zone 1 gateways (2). LiDAR virtual lines aimed into the zone from outside the classified area."),
  ("BLACK – H2S state (classified)", "Gateless. Walk-up face check-in at the boundary (1 terminal): H2S training, role and permit verified. Gas monitoring stays with Aramco's own systems."),
  ("Muster points (safe area)", "2 muster stations with BLE gateway and display; count reconciled against live POB."),
 ]),
 ("Design rules", [
  ("Gateless zones", "Only the site entrance has a physical turnstile and vehicle barriers. Inside the site, zones are marked on the ground and in the system as virtual zones. BLE badges show which zone each person is in; LiDAR at each zone entry counts crossings and flags anyone without an authorized badge; uncleared entry alerts the RSO and supervisor at once. Enforcement is by people, not barriers, so emergency movement is never obstructed."),
  ("Hazardous areas", "No face terminal is certified for Zone 1, so none is placed inside a classified area. All devices inside classified areas carry ATEX/IECEx marking for that zone. Final positions follow the rig's area classification drawing (API RP 505 / IEC 60079-10-1) at the site survey."),
  ("Heat and sun", "Outdoor electronics are rated to 55–60 °C or installed under sunshade canopies; cabinets have active cooling; servers sit in the air-conditioned security office."),
  ("Life safety", "Turnstile, side gate and barriers release on emergency push-button and on power loss. Emergency egress is never locked."),
  ("Gas detection", "Not part of the pilot. Aramco's own gas detection and alarm systems stay separate and unchanged. Muster is started by the rig's emergency procedure from the dashboard or mobile app."),
  ("Network and cybersecurity", "Separate VLANs for access control, cameras, OT interface and corporate; rugged firewall at the edge; encrypted links; role-based access; full audit log. Aligned to Aramco third-party cybersecurity (SACS-002) and NCA ECC."),
  ("Privacy", "Face templates stored encrypted on the edge, not images. Medical data held as clearance status only."),
  ("Vendors", "All models subject to the Aramco approved-vendor list. Alternates listed for each item."),
 ]),
]
r = 3
for title, rows in blocks:
    des.cell(row=r, column=1, value=title).font = F(size=11, bold=True, color=NAVY); r += 1
    for a, b in rows:
        ca = des.cell(row=r, column=1, value=a); ca.font = F(bold=True); ca.alignment = WRAP; ca.fill = SEC; ca.border = BOX
        cb = des.cell(row=r, column=2, value=b); cb.font = F(); cb.alignment = WRAP; cb.border = BOX
        des.row_dimensions[r].height = 15 * max(1, -(-len(b) // 110)) + 4
        r += 1
    r += 1

# ---------------- Sources ----------------
src = wb.create_sheet("Sources")
src.column_dimensions["A"].width = 34; src.column_dimensions["B"].width = 60; src.column_dimensions["C"].width = 70
src["A1"] = "Specification sources (checked December 2026)"; src["A1"].font = F(size=13, bold=True, color=NAVY)
src["A2"] = "Confirm every figure against the manufacturer's current datasheet before purchase. Models without a source are design selections to be confirmed by the vendor."
src["A2"].font = F(italic=True, color="5B6B7B")
for c, h in zip("ABC", ["Product", "Figures used", "Source"]):
    src[f"{c}4"] = h; src[f"{c}4"].font = F(bold=True, color="FFFFFF"); src[f"{c}4"].fill = HDR
SRC = [
 ("Suprema BioStation 3", "IP65, IK06, -20 to 50 °C", "https://docs.supremainc.com/en/device/biostation_3/product-specifications"),
 ("Hikvision DS-K1T673TDX", "-30 to 60 °C", "https://www.hikvision.com/jp/products/Access-Control-Products/Face-Recognition-Terminals/Ultra-Series/ds-k1t673tdx"),
 ("ZKTeco FaceTima 8", "-30 to 60 °C, IP66", "https://www.zkteco.com/en/Standalone_Device2Pn/FaceTima_8"),
 ("Boon Edam Turnlock 100", "Fail-safe option, UL 294, 15–18 persons/min; regional availability", "https://www.boonedam.com/en-us/products/full-height-turnstiles/turnlock-100"),
 ("Regula 70X4M", "White/IR/UV, RFID ISO 14443, -10 to 50 °C", "https://static-content.regulaforensics.com/Hardware-products/pdf/en/70X4M_spec_en.pdf"),
 ("Axis P1465-LE-3 LPV Kit", "1080p, 29 mm, 7–20 m, PoE Class 3", "https://axis.com/dam/public/f5/b1/1d/datasheet-axis-p1465-le-3-license-plate-verifier-kit-en-US-443428.pdf"),
 ("BARTEC iTAG XB20", "BLE badge, Zone 0/20, -20 to 55 °C", "https://bartec.com/products-solutions/product-finder/product-detail/itag-xb20"),
 ("BARTEC iTAG XB10", "BLE, Zone 0/20, IP68, up to 5 years battery", "https://bartec.com/products-solutions/product-finder/product-detail/itag-xb10/"),
 ("BARTEC iWAP XN3 X2000", "Cassia-based BLE gateway, IP66, Zone 2/22", "https://bartec.com/products-solutions/product-finder/product-detail/iwap-xn3-x2000/"),
 ("Litum ATEX Gateway", "Zone 1 and 2, BLE/UWB (announced June 2026)", "https://www.accessnewswire.com/newsroom/en/business-and-professional-services/litum-brings-high-precision-location-visibility-to-zone-1-and-zo-1174964"),
 ("Pepperl+Fuchs Tab-Ex 03 DZ1", "II 2G Ex db ia IIC T6 Gb, IP64, -20 to 55 °C", "https://www.pepperl-fuchs.com/tab-ex-03"),
 ("Ouster OS1 Rev7", "-40 to 60 °C, IP68/IP69K", "https://ouster.com/products/hardware/os1"),
 ("Moxa EDS-4008 series", "4× 802.3bt PoE option, -40 to 75 °C (wide-temp)", "https://moxa.com/Products/INDUSTRIAL-NETWORK-INFRASTRUCTURE/Ethernet-Switches/PoE-Switches/EDS-4008-Series"),
 ("Dell PowerEdge XR7620", "-5 to 55 °C (select configurations), GPU support", "https://www.dell.com/en-us/shop/ipovw/poweredge-xr7620"),
 ("Fortinet FortiGate Rugged 70G", "-40 to 75 °C (reseller listing)", "https://www.cdw.com/product/fortinet-fortigate-rugged-70g-security-appliance-cloud-managed-with-1/8551230"),
 ("Teltonika RUTX50", "5G, -40 to 75 °C, IP30", "https://teltonika-networks.com/QSG_RUTX50"),
]
for i, row in enumerate(SRC):
    for c, v in zip("ABC", row):
        cell = src[f"{c}{5+i}"]; cell.value = v; cell.font = F(color="0563C1" if c == "C" else "000000", underline="single" if c == "C" else None); cell.border = BOX; cell.alignment = WRAP
        if c == "C": cell.hyperlink = v

# ---------------- Technical Specs ----------------
spx = wb.create_sheet("Technical Specs", 3)
hd = ["Item", "Selected model", "Qty", "Function", "Performance", "Interfaces and power", "Environment and ingress", "Certification / placement"]
wd = [6, 26, 6, 30, 38, 30, 30, 30]
spx["A1"] = "Detailed technical specifications: main equipment"; spx["A1"].font = F(size=13, bold=True, color=NAVY)
spx["A2"] = "Figures marked (DS) are from the manufacturer or reseller datasheet (see Sources). All other lines are the minimum requirement the supplied model must meet. Quantities link to the BOQ."
spx["A2"].font = F(italic=True, color="5B6B7B")
for i, (h, w) in enumerate(zip(hd, wd)):
    c = spx.cell(row=4, column=i + 1, value=h); c.font = F(bold=True, color="FFFFFF"); c.fill = HDR; c.alignment = Alignment(wrap_text=True, vertical="center")
    spx.column_dimensions[c.column_letter].width = w
spx.freeze_panes = "C5"
SP = [
 ("A.1", "Hikvision DS-K1T673TDX", "Face + card access terminal at gate and zone boundaries", "Face match ≤ 0.5 s; ≥ 10,000 face templates; ≥ 100,000 events; anti-spoofing (live face detection); 1:N matching", "PoE or 12 VDC; TCP/IP; Wiegand/RS-485 for turnstile; relay output; Mifare/DESFire card reader", "Operating -30 to 60 °C (DS); outdoor rated; under sunshade canopy", "Safe area only; at the boundary of RED/BLACK zones"),
 ("A.2", "Suprema BioStation 3", "Face + card terminal for dining, stores and medic", "Visual + IR face recognition; meal/issue confirmation on screen", "PoE+ (APWB model); TCP/IP; OSDP/Wiegand; relay", "IP65, IK06; -20 to 50 °C (DS); indoor or shaded", "Safe area"),
 ("A.7", "Boon Edam Turnlock series", "Full-height pedestrian turnstile, one person per credential", "15–18 persons/min (DS); bidirectional; anti-tailgating", "24 VDC control; dry-contact inputs from access controller and emergency push-button", "Outdoor; galvanized or stainless; corrosion protection for desert", "Fail-safe on alarm or power loss; UL 294 (DS); confirm KSA model"),
 ("A.9", "Regula 70X4M", "Reads and verifies Iqama, national ID, passport", "Full-page scan; white, IR, UV and coaxial light; MRZ and chip data extraction", "USB to enrollment PC; RFID ISO 14443 A/B (DS)", "-10 to 50 °C (DS); indoor", "Safe area, security office"),
 ("B.1", "Axis P1465-LE-3 LPV Kit", "Number-plate capture and allow/deny at vehicle gate", "1080p; 29 mm lens; reads 7–20 m; freeflow up to 105 km/h; 1,000 plate log on camera (DS)", "PoE Class 3; I/O to barrier; API to platform (DS)", "Outdoor; OptimizedIR for day/night (DS)", "Safe area; one per lane"),
 ("B.3", "FAAC B680H", "Vehicle barrier, entry and exit lanes", "Boom up to 5 m; continuous duty; opening ≤ 6 s", "230 VAC; dry-contact from ANPR/access controller; loop detector", "Outdoor; rated for high ambient temperature", "Fail-safe open on power loss or alarm"),
 ("C.1", "BARTEC iTAG XB20", "Personnel BLE badge for zone presence and muster", "BLE beacon (iBeacon/Eddystone); Wirepas/Quuppa options (DS); 1–5 s advertising", "Internal battery; ≥ 1 year life at pilot settings", "-20 to 55 °C (DS)", "ATEX/IECEx Zone 0/20 (DS); usable in all zones"),
 ("C.2", "BARTEC iTAG XB10", "Asset tag for tools and materials", "BLE beacon; configurable interval", "Replaceable coin cell; up to 5 years (DS)", "IP68 (DS)", "ATEX/IECEx Zone 0/20 (DS)"),
 ("C.3", "Cassia Networks X2000", "BLE gateway in safe areas", "Long-range BLE scanning; ≥ 100 tags per gateway; zone RSSI to edge", "PoE; Ethernet; MQTT/REST", "Outdoor IP66", "Safe area"),
 ("C.4", "BARTEC iWAP XN3 X2000", "BLE gateway inside Zone 2 areas", "Cassia-based BLE gateway (DS)", "Ethernet/fibre; Ex power supply", "IP66, NEMA 4 (DS)", "ATEX/IECEx Zone 2/22 (DS)"),
 ("C.5", "Litum ATEX Gateway", "BLE/UWB gateway inside Zone 1 areas (option)", "Bridges RTLS tags to platform (DS)", "Ethernet; Ex power", "Industrial", "ATEX/IECEx Zone 1 and 2 (DS); only if survey confirms need"),
 ("C.8", "Pepperl+Fuchs Tab-Ex 03 DZ1", "Hazardous-area tablet for muster sweeps and RSO", "Octa-core; 4 GB RAM; 64 GB; 13 MP camera; BLE (DS)", "Wi-Fi, LTE (WWAN variant), BLE; Samsung Knox (DS)", "-20 to 55 °C; IP64; MIL-STD-810H (DS)", "II 2G Ex db ia IIC T6 Gb (DS); Zone 1"),
 ("D.1", "Ouster OS1 (Rev7)", "3D LiDAR virtual line at gateless zone entries", "Digital LiDAR; 360° horizontal; people detection with Gemini software", "Ethernet; 24 VDC", "-40 to 60 °C; IP68/IP69K (DS); range reduced up to 20% above 53 °C (DS)", "Not Ex-certified: outside classified area or in certified enclosure"),
 ("E.1", "Dell PowerEdge XR7620 + NVIDIA L4", "Rig edge server: policy engine, face matching, POB, muster", "2× Intel Xeon; 64 GB+ RAM; 2× NVMe RAID 1; 1× NVIDIA L4 GPU (70 W)", "Dual PSU; 4× 10/25 GbE; iDRAC remote management", "-5 to 55 °C for select configurations (DS); short-depth rugged", "Safe area; air-conditioned security office; active/standby pair"),
 ("E.3", "Moxa EDS-4008 series (-T)", "Field PoE switch", "8 ports incl. 4 PoE 802.3bt (DS); VLAN; IEEE 802.1X; RSTP", "Redundant DC inputs", "-40 to 75 °C wide-temp model (DS)", "Safe area, outdoor cabinet"),
 ("E.4", "Fortinet FortiGate Rugged 70G", "Edge firewall and network segmentation", "Next-generation firewall; IPS; IPsec/SSL VPN; VLAN segmentation", "Multiple GbE; redundant DC power", "-40 to 75 °C (reseller listing)", "Safe area"),
 ("E.6", "Teltonika RUTX50", "5G/LTE backup WAN", "5G sub-6 GHz; dual SIM; failover; IPsec VPN", "9–50 VDC (DS)", "-40 to 75 °C; IP30 (DS); install in cabinet", "Safe area"),
]
r = 5
for ref, model, fn, perf, io, env, cert in SP:
    vals = [ref, model, f"=BOQ!J{ROWOF[ref]}", fn, perf, io, env, cert]
    for c, v in enumerate(vals, 1):
        cell = spx.cell(row=r, column=c, value=v); cell.font = F(size=8.5); cell.border = BOX; cell.alignment = WRAP
    spx.cell(row=r, column=2).font = F(size=8.5, bold=True, color=NAVY)
    spx.cell(row=r, column=3).font = F(size=8.5, color=GREEN); spx.cell(row=r, column=3).alignment = Alignment(horizontal="center", vertical="top")
    if "Zone" in cert: spx.cell(row=r, column=8).font = F(size=8.5, bold=True, color="C00000")
    spx.row_dimensions[r].height = 48
    r += 1

# ---------------- Summary ----------------
summ.column_dimensions["A"].width = 8; summ.column_dimensions["B"].width = 52; summ.column_dimensions["C"].width = 20; summ.column_dimensions["D"].width = 60
summ["A1"] = "Connected Rig 45-Day Technical Pilot: Bill of Quantities"; summ["A1"].font = F(size=14, bold=True, color=NAVY)
summ["A2"] = "SANAD & Saudi Aramco  |  Single rig  |  Based on the Connected Rig pilot proposal (December 2026)"; summ["A2"].font = F(color="5B6B7B")
for c, h in zip("ABCD", ["Section", "Description", "Amount (SAR)", "Note"]):
    summ[f"{c}4"] = h; summ[f"{c}4"].font = F(bold=True, color="FFFFFF"); summ[f"{c}4"].fill = HDR
sr = 5
for code, (title, row) in sec_rows.items():
    summ[f"A{sr}"] = code; summ[f"B{sr}"] = title
    summ[f"C{sr}"] = f"=BOQ!M{row}"; summ[f"C{sr}"].font = F(color=GREEN); summ[f"C{sr}"].number_format = SAR
    for c in "ABCD": summ[f"{c}{sr}"].border = BOX
    summ[f"A{sr}"].font = F(bold=True, color=NAVY); summ[f"B{sr}"].font = F()
    sr += 1
summ[f"B{sr}"] = "Total before VAT"; summ[f"B{sr}"].font = F(bold=True)
summ[f"C{sr}"] = f"=SUM(C5:C{sr-1})"; summ[f"C{sr}"].font = F(bold=True); summ[f"C{sr}"].number_format = SAR
summ[f"B{sr}"] = "Subtotal before contingency"
summ[f"B{sr+1}"] = "Contingency"; summ[f"B{sr+1}"].font = F()
summ[f"C{sr+1}"] = f"=C{sr}*{CONT}"; summ[f"C{sr+1}"].number_format = SAR; summ[f"C{sr+1}"].font = F()
summ[f"D{sr+1}"] = "10% before site survey (Quantity Basis sheet)"; summ[f"D{sr+1}"].font = F(color="5B6B7B")
summ[f"B{sr+2}"] = "Total before VAT"; summ[f"B{sr+2}"].font = F(bold=True)
summ[f"C{sr+2}"] = f"=C{sr}+C{sr+1}"; summ[f"C{sr+2}"].number_format = SAR; summ[f"C{sr+2}"].font = F(bold=True)
summ[f"B{sr+3}"] = "VAT"; summ[f"B{sr+3}"].font = F()
summ[f"C{sr+3}"] = f"=C{sr+2}*{VAT}"; summ[f"C{sr+3}"].number_format = SAR; summ[f"C{sr+3}"].font = F()
summ[f"D{sr+3}"] = "15% KSA VAT"; summ[f"D{sr+3}"].font = F(color="5B6B7B")
summ[f"B{sr+4}"] = "Estimated total (SAR)"; summ[f"B{sr+4}"].font = F(bold=True, color=NAVY, size=10)
summ[f"C{sr+4}"] = f"=C{sr+2}+C{sr+3}"; summ[f"C{sr+4}"].font = F(bold=True, color=NAVY, size=10); summ[f"C{sr+4}"].number_format = SAR
summ[f"C{sr+4}"].border = Border(top=Side(style="thin", color=NAVY), bottom=Side(style="double", color=NAVY))
summ[f"B{sr+5}"] = "Estimated total (USD)"; summ[f"B{sr+5}"].font = F(color="5B6B7B")
summ[f"C{sr+5}"] = f"=C{sr+4}/{FX}"; summ[f"C{sr+5}"].number_format = '"$"#,##0'; summ[f"C{sr+5}"].font = F(color="5B6B7B")

lr = sr + 8
summ[f"A{lr}"] = "How to use"; summ[f"A{lr}"].font = F(size=11, bold=True, color=NAVY)
legend = [
 ("Yellow cells (BOQ column K)", "Estimated unit price in USD. Replace with vendor quotes. SAR rate = USD × 3.75 × (1 + 20% import uplift) for equipment; software and services without uplift. Example: 2 terminals × $900 → SAR 4,050 each → SAR 8,100."),
 ("Accuracy", "Budgetary estimate, about ±25%. Prices marked Reseller price come from web listings (see Sources); all others are estimates to be replaced by vendor quotes."),
 ("Blue numbers", "Hardcoded quantities and drivers taken from the proposal or assumed. Confirm at the site survey."),
 ("Green numbers", "Calculated from the Quantity Basis sheet (POB, visitor pool, lanes, pilot days, users)."),
 ("Ex-rated", "Devices in RED and BLACK zones must carry ATEX/IECEx certification for the rig's hazardous-area classification."),
 ("Models", "Selected make/model and an alternate for each item; see System Design for placement rules and Sources for datasheets. Subject to Aramco approved-vendor list."),
 ("Scope", "Single-rig, 45-day technical pilot. Central monitoring room and fleet screen are next phase and excluded."),
]
for i, (a, b) in enumerate(legend):
    summ[f"A{lr+1+i}"] = a; summ[f"A{lr+1+i}"].font = F(bold=True); summ[f"A{lr+1+i}"].alignment = WRAP
    summ.merge_cells(f"A{lr+1+i}:B{lr+1+i}")
    summ[f"C{lr+1+i}"] = b; summ.merge_cells(f"C{lr+1+i}:D{lr+1+i}")
    summ[f"C{lr+1+i}"].font = F(); summ[f"C{lr+1+i}"].alignment = WRAP
    summ.row_dimensions[lr+1+i].height = 36
summ["A" + str(lr+1)].fill = YEL

for ws in (summ, des, boq, spx, bas, src):
    ws.sheet_view.showGridLines = False
    ws.page_setup.orientation = "landscape"; ws.page_setup.fitToWidth = 1; ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
boq.print_title_rows = "4:4"
boq.print_options.gridLines = False
wb.save(OUT)
print("saved", OUT)
