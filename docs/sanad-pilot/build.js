// SANAD / Aramco connected rig pilot proposal, rebuilt as an editable A4 PowerPoint.
// Coordinates are in points on an A4 page (595 x 842).
const pptxgen = require("pptxgenjs");
const { applyTheme } = require("/root/.claude/skills/synced/0c7beab2-9afb-4095-8794-a8dd83e09967_7b9b51c0-2fcc-4f86-97f8-e14c362570ce/pptx/scripts/apply_theme.js");
const OUT = process.argv[2];
const IMG = process.argv[3];

const THEME = {
  name: "SANAD Pilot", headFontFace: "Arial", bodyFontFace: "Arial",
  colors: { dk1: "14304A", lt1: "FFFFFF", dk2: "2D3E50", lt2: "EAF2F4", accent1: "2BB3A3", accent2: "2E8B57", accent3: "E08E1A",
    accent4: "D0303A", accent5: "6A4FC8", accent6: "1F2D44", hlink: "2BB3A3", folHlink: "5B6B7B" },
};
const NAVY = "14304A", TEAL = "2BB3A3", PANEL = "EAF2F4", BODY = "2D3E50", MUTED = "5B6B7B", RED = "E0281E", LINE = "D5DEE3";
const P = (pt) => +(pt / 72).toFixed(4);
const FOOT = "SANAD & SAUDI ARAMCO  /  SINGLE-RIG TECHNICAL PILOT  /  DECEMBER 2026";

const pres = new pptxgen();
pres.defineLayout({ name: "A4P", width: 8.2639, height: 11.6944 });
pres.layout = "A4P";
pres.theme = { headFontFace: "Arial", bodyFontFace: "Arial" };
pres.title = "SANAD / Aramco Connected Rig: 45-Day Pilot Proposal";

pres.defineSlideMaster({
  title: "PAGE", background: { color: "FFFFFF" },
  objects: [
    { line: { x: P(51), y: P(800), w: P(493), h: 0, line: { color: LINE, width: 0.75 } } },
    { placeholder: { options: { name: "footer", type: "body", x: P(51), y: P(808), w: P(420), h: P(12), fontSize: 6.5, bold: true, color: MUTED, margin: 0 }, text: "Footer" } },
    { placeholder: { options: { name: "num", type: "body", x: P(484), y: P(808), w: P(60), h: P(12), fontSize: 6.5, bold: true, color: MUTED, align: "right", margin: 0 }, text: "00" } },
  ],
});
pres.defineSlideMaster({ title: "COVER", background: { color: NAVY }, objects: [] });

// ---------- helpers ----------
let S; // current slide
const T = (text, x, y, w, h, o = {}) => S.addText(text, { x: P(x), y: P(y), w: P(w), h: P(h), margin: 0, valign: "top", fontSize: 8.5, color: BODY, isTextBox: true, ...o });
const rr = (x, y, w, h, fill, o = {}) => S.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: P(x), y: P(y), w: P(w), h: P(h), rectRadius: o.r ?? 0.08, fill: { color: fill }, line: o.line ? { color: o.line, width: o.lw || 0.75 } : { type: "none" }, objectName: o.name });
const runs = (str, base = {}) => str.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((s) => s.startsWith("**") ? { text: s.slice(2, -2), options: { ...base, bold: true, color: NAVY } } : { text: s, options: { ...base } });
const para = (str, x, y, w, h, o = {}) => T(runs(str, { fontSize: o.size || 8.5, color: o.color || BODY }), x, y, w, h, { lineSpacingMultiple: 1.25, ...o.opts });
const H = (text, y, x = 51, w = 493, size = 11) => T(text, x, y, w, 16, { fontSize: size, bold: true, color: NAVY });
function bullets(items, x, y, w, h, size = 8) {
  const arr = [];
  items.forEach((it, i) => {
    const r = runs(it, { fontSize: size, color: BODY });
    r[0].options.bullet = { indent: 10 }; r[0].options.paraSpaceAfter = 3;
    if (i < items.length - 1) r[r.length - 1].options.breakLine = true;
    arr.push(...r);
  });
  T(arr, x, y, w, h, { lineSpacingMultiple: 1.2 });
}
function page(num, eyebrow, title, lines = 1, footer = FOOT) {
  S = pres.addSlide({ masterName: "PAGE" });
  S.addText(footer, { placeholder: "footer" });
  S.addText(String(num).padStart(2, "0"), { placeholder: "num" });
  T(eyebrow.toUpperCase(), 51, 44, 493, 12, { fontSize: 8.5, bold: true, color: TEAL, charSpacing: 0.5 });
  T(title, 51, 60, 493, 24 * lines + 4, { fontSize: 19, bold: true, color: NAVY, fontFace: "Arial", lineSpacingMultiple: 0.95 });
  const ry = 60 + 24 * lines + 6;
  S.addShape(pres.shapes.LINE, { x: P(51), y: P(ry), w: P(493), h: 0, line: { color: TEAL, width: 1 } });
  return ry + 12;
}
function stats(items, y, h = 40) {
  rr(51, y, 493, h, PANEL, { r: 0.1 });
  const w = 493 / items.length;
  items.forEach(([n, l], i) => {
    T([{ text: n, options: { fontSize: 12, bold: true, color: NAVY, breakLine: true } }, { text: l, options: { fontSize: 7, color: MUTED } }], 51 + 14 + i * w, y + 7, w - 18, h - 10);
  });
}

// ---------- 01 Cover ----------
S = pres.addSlide({ masterName: "COVER" });
S.addImage({ path: IMG, x: 0, y: 0, w: 8.2639, h: 11.6944, altText: "Drilling rig control room", objectName: "Cover photo" });
S.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 8.2639, h: 11.6944, fill: { color: NAVY, transparency: 25 }, line: { type: "none" }, objectName: "Cover tint" });
S.addShape(pres.shapes.RECTANGLE, { x: P(34), y: P(36), w: P(3), h: P(132), fill: { color: TEAL }, line: { type: "none" }, objectName: "Cover accent" });
T("TECHNICAL PILOT DESIGN", 43, 38, 400, 12, { fontSize: 8.5, bold: true, color: "FFFFFF" });
T("A Digitally Connected\nDrilling Rig", 43, 66, 450, 60, { fontSize: 22, bold: true, color: "FFFFFF", lineSpacingMultiple: 0.95 });
T("Rig Site Safety, Security & Catering Automation", 43, 130, 450, 16, { fontSize: 11.5, bold: true, color: "FFFFFF" });
T("Technical Pilot Proposal for SANAD & Saudi Aramco", 43, 148, 450, 14, { fontSize: 9, color: "E2E8F0" });
T("December 2026  |  45-day single-rig pilot", 34, 800, 300, 12, { fontSize: 6.5, color: "E2E8F0" });

// ---------- 02 Overview ----------
let y = page(2, "Technical pilot design", "A digitally connected drilling rig");
para("Rig site access, safety and catering automation for SANAD and Saudi Aramco. **Safety and security come first**; verified catering savings are a secondary benefit. This is a technical pilot on one rig. The central monitoring room and unified fleet screen will be provided in the next phase.", 51, y, 493, 36);
y += 40;
stats([["1 rig", "Initial pilot"], ["6 workflows", "Paperless operation"], ["45 days", "Validate before rollout"], ["~100 people", "On site daily (average 90–95)"]], y);
y += 52;
H("Safety and security first", y);
para("Only authorized personnel enter the rig. Verify name/ID, face and credential at entry. Zones inside the rig are **gateless**: badges and LiDAR detect every entry and check H2S training, medical clearance and role, alerting the RSO at once if someone is not cleared. Keep one personnel-on-board (POB) record for access, emergency muster, meals and controlled resources, so every person is accounted for in an emergency. Record asset issue, return and material exit.", 51, y + 18, 493, 50);
y += 76;
H("Technology and deployment", y);
T("Field to platform", 51, y + 19, 235, 11, { fontSize: 8, bold: true, color: NAVY });
para("Face readers, ANPR, RFID/BLE and LiDAR inputs feed a rig edge policy engine. Rig dashboards and authorized mobile views show events, zone occupancy and exceptions. Connect approved roster, training, medical, permit, booking and catering systems.", 51, y + 30, 238, 62, { size: 8 });
T("Resilience and data controls", 309, y + 19, 235, 11, { fontSize: 8, bold: true, color: NAVY });
para("Standalone, connected or hybrid deployment. Keep local POB/muster and access policies during WAN loss, then synchronize queued events. Segment networks, encrypt traffic, restrict access and audit activity. Store clearance status rather than clinical detail.", 309, y + 30, 235, 62, { size: 8 });
y += 98;
[["GREEN", "Gate", "2E8B57"], ["CAMP", "Dining / camp", "6A4FC8"], ["AMBER", "Stores", "E08E1A"], ["RED", "Restricted", "D0303A"], ["BLACK", "H2S state", "1F2D44"]].forEach(([z, l, c], i) => {
  const x = 51 + i * 100.5;
  S.addText(z, { shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.06, x: P(x), y: P(y), w: P(92), h: P(20), fill: { color: c }, line: { type: "none" }, fontSize: 7.5, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0, objectName: "Zone " + z });
  T(l, x, y + 25, 92, 10, { fontSize: 7, color: MUTED, align: "center" });
});
y += 46;
H("45-day plan and acceptance", y);
[["Days 1-10", "Survey, engineer and commission the selected rig"], ["Days 11-38", "Run beside approved manual controls and log exceptions"], ["Days 39-45", "Test muster, reconcile records and decide on wider rollout"]].forEach(([d, t], i) => {
  T(d, 51, y + 20 + i * 16, 80, 12, { fontSize: 8, bold: true, color: NAVY });
  T(t, 135, y + 20 + i * 16, 409, 12, { fontSize: 8 });
});
y += 72;
para("**Targets:** 100% identity/clearance checks before access and 100% accountability in approved muster drills. Gate processing under 2 minutes with valid data. Meal/resource variance within 1%. Keep approved fallback procedures and unrestricted emergency egress.", 51, y, 493, 34, { size: 8 });
para("**Governance:** Rig management, security, medic, RTSC and Rig Safety Officer retain approval roles. SANAD/Aramco may revise or add workflows. Review KPIs and exceptions to select technologies and confirm benefits before rollout.", 51, y + 36, 493, 26, { size: 8 });
y += 70;
H("Primary benefits", y);
stats([["Safety", "Every person accounted for"], ["Security", "Only authorized entry"], ["Tracking", "People, vehicles, assets"], ["Audit", "Paperless digital record"]], y + 19, 38);
para("Zone layout on page 3. Primary benefits on page 12 and technology features on page 13. Catering savings, a secondary benefit, are on page 14.", 51, y + 63, 493, 22, { size: 7, color: MUTED });

// ---------- 03 Zone layout ----------
y = page(3, "Zone layout", "How the rig site is zoned and monitored");
para("Schematic, not to scale. Only the site entrance has physical gates. Every zone inside the site is **gateless**: marked on the ground in its colour and watched by BLE badges and LiDAR lines at each entry.", 51, y, 493, 26, { size: 8 });
{
  const box = (x, yy, w, h, fill, line, name, dash) => S.addShape(pres.shapes.RECTANGLE, { x: P(x), y: P(yy), w: P(w), h: P(h), fill: fill ? { color: fill } : { type: "none" }, line: { color: line, width: dash ? 1.25 : 1, dashType: dash ? "dash" : "solid" }, objectName: name });
  const face = (x, yy) => S.addText("F", { shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.2, x: P(x), y: P(yy), w: P(13), h: P(13), fill: { color: TEAL }, line: { color: "FFFFFF", width: 0.75 }, fontSize: 7, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0, objectName: "Face check-in" });
  const ble = (x, yy, ex) => S.addText(ex ? "Ex" : "B", { shape: pres.shapes.OVAL, x: P(x), y: P(yy), w: P(13), h: P(13), fill: { color: ex ? "FFFFFF" : NAVY }, line: { color: ex ? "D0303A" : NAVY, width: 1.25, dashType: ex === 2 ? "dash" : "solid" }, fontSize: ex ? 5.5 : 6.5, bold: true, color: ex ? "D0303A" : "FFFFFF", align: "center", valign: "middle", margin: 0, objectName: ex ? "Ex BLE gateway" : "BLE gateway" });
  const lidar = (x1, y1, x2, y2) => S.addShape(pres.shapes.LINE, { x: P(Math.min(x1, x2)), y: P(Math.min(y1, y2)), w: P(Math.abs(x2 - x1)), h: P(Math.abs(y2 - y1)), line: { color: "00A3E0", width: 3, dashType: "sysDash" }, objectName: "LiDAR zone line" });
  const muster = (x, yy) => S.addText("M", { shape: pres.shapes.OVAL, x: P(x), y: P(yy), w: P(22), h: P(22), fill: { color: "2E8B57" }, line: { color: "FFFFFF", width: 1 }, fontSize: 9, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0, objectName: "Muster point" });
  const bar = (x, yy, w = 18) => S.addShape(pres.shapes.RECTANGLE, { x: P(x), y: P(yy), w: P(w), h: P(4), fill: { color: "1F2D44" }, line: { type: "none" }, objectName: "Gate / barrier" });
  const lbl = (t, x, yy, w, h, o = {}) => T(t, x, yy, w, h, { fontSize: 6.5, color: BODY, ...o });
  const zt = (t, x, yy, w, c) => T(t, x, yy, w, 10, { fontSize: 7.5, bold: true, color: c });

  const top = 134;
  box(51, top, 493, 470, null, NAVY, "Site perimeter", true);
  lbl("SITE PERIMETER (FENCED)", 344, top + 3, 196, 9, { fontSize: 6, bold: true, color: MUTED, align: "right" });
  muster(68, top + 6); lbl("Muster point 1", 93, top + 12, 70, 9);

  // AMBER stores
  box(66, 172, 170, 136, "FFF1DE", "E08E1A", "AMBER zone");
  zt("AMBER – Stores", 74, 178, 150, "B8650A");
  lbl("Issue counter: face check-in links\nevery item to a person\nAsset tags on tools and materials", 74, 192, 150, 34);
  face(90, 240); lbl("Counter", 106, 243, 50, 9);
  ble(80, 280); ble(200, 186);
  lidar(236, 266, 236, 292); lbl("Entry", 205, 272, 28, 9, { align: "right" });

  // CAMP
  box(66, 322, 170, 176, "EEE9FA", "6A4FC8", "CAMP zone");
  zt("CAMP – Dining / accommodation", 74, 328, 160, "5A3FB0");
  lbl("Dining entry: 2 face check-in for meals\nMedic room: fitness-to-work check", 74, 342, 160, 22);
  face(200, 372); face(200, 388); lbl("Dining entry", 140, 381, 57, 9, { align: "right" });
  lidar(236, 368, 236, 404);
  face(84, 420); lbl("Medic", 100, 423, 40, 9);
  ble(80, 470); ble(150, 440); ble(208, 470);
  lidar(130, 498, 166, 498); lbl("Camp entry", 168, 486, 50, 9);

  // Walkway
  box(246, 172, 22, 326, "F1F4F6", "D5DEE3", "Safe walkway");
  T("WALKWAY", 227, 462, 60, 10, { fontSize: 6, bold: true, color: MUTED, align: "center", rotate: 270 });

  // RED
  box(278, 172, 250, 326, "FBE3E4", "D0303A", "RED zone");
  zt("RED – Rig floor and work zones", 420, 178, 104, "B0202A");
  lbl("Hazardous area. Gateless:\nbadge + LiDAR at every entry;\nuncleared entry alerts RSO", 420, 200, 104, 34, { align: "left" });
  ble(320, 300, 1); ble(470, 300, 1); ble(320, 440, 1); ble(470, 440, 1);
  lbl("Zone 2 Ex BLE gateways", 352, 372, 110, 9, { align: "center", color: "B0202A" });
  // RED entries from walkway
  face(250, 316); lidar(278, 310, 278, 338); lbl("Entry 1", 284, 319, 40, 9);
  face(250, 420); lidar(278, 414, 278, 442); lbl("Entry 2", 284, 423, 40, 9);
  lidar(390, 498, 426, 498); lbl("Equipment entry: badge + LiDAR", 340, 486, 130, 9, { align: "center" });

  // BLACK inside RED, entry from walkway
  box(278, 172, 132, 96, "34435A", "1F2D44", "BLACK zone");
  zt("BLACK – H2S area", 286, 178, 118, "FFFFFF");
  lbl("Well centre. H2S training,\nrole and permit checked", 286, 192, 118, 22, { color: "E2E8F0" });
  ble(300, 228, 2); ble(360, 228, 2);
  lbl("Zone 1 option", 316, 246, 60, 9, { color: "FFFFFF", fontSize: 6 });
  face(250, 206); lidar(278, 200, 278, 228);

  // GREEN entrance
  box(66, 520, 200, 76, "E3F3E8", "2E8B57", "GREEN pedestrian gate");
  zt("GREEN – Pedestrian gate", 74, 526, 190, "1F6B3F");
  lbl("Turnstile + side gate (only physical gate)\nSecurity office: ID reader, enrollment,\nedge servers, dashboard", 74, 540, 190, 32);
  bar(110, 590, 22); face(90, 577); face(140, 577); ble(240, 526); ble(240, 576);
  box(278, 520, 150, 76, "E3F3E8", "2E8B57", "GREEN vehicle gate");
  zt("GREEN – Vehicle gate", 286, 526, 140, "1F6B3F");
  lbl("2 lanes: ANPR camera, driver\ncamera and barrier per lane\nDriver check: handheld", 286, 540, 140, 32);
  bar(300, 590, 30); bar(370, 590, 30);
  muster(470, 548); lbl("Muster point 2", 448, 574, 70, 9, { align: "center" });

  // access road
  S.addShape(pres.shapes.LINE, { x: P(121), y: P(604), w: 0, h: P(18), line: { color: MUTED, width: 1.5, beginArrowType: "triangle" }, objectName: "Pedestrian access" });
  S.addShape(pres.shapes.LINE, { x: P(353), y: P(604), w: 0, h: P(18), line: { color: MUTED, width: 1.5, beginArrowType: "triangle" }, objectName: "Vehicle access" });
  lbl("Pedestrians", 128, 610, 60, 9, { color: MUTED }); lbl("Access road (vehicles)", 360, 610, 100, 9, { color: MUTED });

  // legend
  const ly = 630;
  rr(51, ly, 493, 58, PANEL, { r: 0.08, name: "Legend" });
  T("Legend", 61, ly + 6, 60, 10, { fontSize: 7.5, bold: true, color: NAVY });
  const L = [
    [() => face(61, ly + 21), "Face check-in point (9)"],
    [() => ble(61, ly + 39), "BLE gateway, safe area (7)"],
    [() => ble(220, ly + 21, 1), "Ex BLE gateway, Zone 2 (4)"],
    [() => ble(220, ly + 39, 2), "Ex BLE gateway, Zone 1 option (2)"],
    [() => lidar(375, ly + 27, 397, ly + 27), "LiDAR zone line (7)"],
    [() => muster(381, ly + 34), "Muster point (2)"],
  ];
  const lp = [[79, ly + 23], [79, ly + 41], [238, ly + 23], [238, ly + 41], [403, ly + 23], [405, ly + 40]];
  L.forEach(([draw, t], i) => { draw(); lbl(t, lp[i][0], lp[i][1], 135, 10, { fontSize: 7 }); });
  bar(470, ly + 9, 18); lbl("Gate / barrier", 492, ly + 6, 50, 9, { fontSize: 6.5 });

  bullets([
    "**Zones are gateless.** Badges show which zone each person is in; LiDAR counts every crossing and flags anyone without an authorized badge.",
    "**Face check-in** at zone entries confirms the person matches the badge. Uncleared entry alerts the RSO and supervisor at once.",
    "**No electronics without Ex certification inside classified areas.** Final positions follow the site survey and the rig's area classification drawing.",
  ], 51, 698, 493, 90, 7.5);
}

// ---------- 04 Fleet screen ----------
y = page(4, "Next phase / fleet monitoring", "One screen to monitor and control all rigs", 1, "SANAD & SAUDI ARAMCO  /  NEXT-PHASE FLEET MONITORING  /  DECEMBER 2026");
para("A single dashboard in the central monitoring room will bring all connected rigs into one view, with controls for approved operational workflows and drill-down to each rig.", 51, y, 493, 24);
y += 30;
rr(51, y, 493, 26, "D8F0EC", { r: 0.12 });
T("Not part of the pilot. Will be provided in the next phase.", 63, y + 8, 470, 12, { fontSize: 8, bold: true, color: NAVY });
y += 38;
// monitor
rr(51, y, 493, 318, NAVY, { r: 0.04, name: "Monitor" });
rr(58, y + 7, 479, 304, "FFFFFF", { r: 0.02 });
S.addShape(pres.shapes.RECTANGLE, { x: P(58), y: P(y + 7), w: P(479), h: P(24), fill: { color: "1E3A56" }, line: { type: "none" } });
T("SANAD / ARAMCO", 68, y + 15, 100, 10, { fontSize: 7, bold: true, color: "FFFFFF" });
T("Fleet operations", 180, y + 15, 120, 10, { fontSize: 7, bold: true, color: "FFFFFF" });
T("ALL RIGS", 440, y + 15, 88, 10, { fontSize: 7, bold: true, color: TEAL, align: "right" });
rr(64, y + 37, 467, 268, "F4F8F9", { r: 0.02 });
T("Fleet overview", 72, y + 44, 200, 12, { fontSize: 9.5, bold: true, color: NAVY });
T("Illustrative interface / sample data", 380, y + 46, 144, 10, { fontSize: 6, color: MUTED, align: "right" });
[["Personnel", "POB / zones"], ["Safety", "Alerts / muster"], ["Access", "People / vehicles"], ["Resources", "Fed today / assets"]].forEach(([a, b], i) => {
  T([{ text: a, options: { bold: true, color: NAVY, fontSize: 7.5, breakLine: true } }, { text: b, options: { color: MUTED, fontSize: 6 } }], 72 + i * 113, y + 64, 105, 22);
});
const hd = (t) => ({ text: t, options: { bold: true, color: MUTED, fontSize: 6.5, border: [{ type: "none" }, { type: "none" }, { type: "solid", pt: 0.5, color: LINE }, { type: "none" }] } });
const rowc = (t, o = {}) => ({ text: t, options: { fontSize: 6.5, color: BODY, border: [{ type: "none" }, { type: "none" }, { type: "solid", pt: 0.5, color: LINE }, { type: "none" }], ...o } });
const fleet = [["Rig 01", "Online", "94", "1 alert", "Review", "87"], ["Rig 02", "Online", "88", "Normal", "Valid", "80"], ["Rig 03", "Online", "102", "2 alerts", "Valid", "96"], ["Rig N", "Offline", "98*", "Last known", "Stale", "91*"]];
S.addTable([["Rig", "Connection", "POB", "Safety", "Access", "Fed today", "Control"].map(hd),
  ...fleet.map((r) => [rowc(r[0], { bold: true, color: NAVY }), rowc(r[1], { color: r[1] === "Online" ? "2E8B57" : "E08E1A" }), rowc(r[2]), rowc(r[3], { color: r[3].includes("alert") ? "D0303A" : BODY }), rowc(r[4]), rowc(r[5]), rowc("Open rig", { bold: true, color: TEAL })])],
  { x: P(72), y: P(y + 96), w: P(451), colW: [55, 70, 45, 75, 60, 70, 76].map(P), rowH: P(22), margin: [0, P(4), 0, P(4)], valign: "middle", objectName: "Fleet table" });
T("* Offline counts are last known. Each rig shows its last update time.", 72, y + 212, 440, 10, { fontSize: 6, color: MUTED });
T("Alert queue", 72, y + 238, 60, 12, { fontSize: 7, bold: true, color: NAVY });
T("Review rig events and assign the responsible team", 136, y + 238, 220, 12, { fontSize: 6.5, color: MUTED });
[["Acknowledge", 380], ["Escalate", 455]].forEach(([b, x]) => S.addText(b, { shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.05, x: P(x), y: P(y + 234), w: P(68), h: P(18), fill: { color: "D8F0EC" }, line: { type: "none" }, fontSize: 6.5, bold: true, color: NAVY, align: "center", valign: "middle", margin: 0 }));
S.addShape(pres.shapes.RECTANGLE, { x: P(282), y: P(y + 318), w: P(30), h: P(14), fill: { color: "8A99A6" }, line: { type: "none" } });
rr(240, y + 332, 115, 6, "B8C3CC", { r: 0.5 });
T("SINGLE CONTROL SCREEN / ALL CONNECTED RIGS", 51, y + 346, 493, 10, { fontSize: 6.5, bold: true, color: NAVY, align: "center" });
y += 372;
H("One view for all six workflows", y);
T("Monitor each rig", 51, y + 19, 235, 10, { fontSize: 7.5, bold: true, color: NAVY });
para("Vehicle and delivery access, driver compliance, crew fitness, contractor and visitor authorization, emergency muster and catering/resource reconciliation. Review zone presence and asset-custody exceptions.", 51, y + 30, 238, 50, { size: 7.5 });
T("Control approved workflows", 309, y + 19, 235, 10, { fontSize: 7.5, bold: true, color: NAVY });
para("Select a rig, review access requests and exceptions, acknowledge alerts, assign actions and follow closure. Authorized users can review consumption, material-exit approvals and audit history.", 309, y + 30, 235, 50, { size: 7.5 });
y += 84;
H("Next-phase delivery", y);
para("The central monitoring room and unified fleet screen will be provided in the next phase, after the single-rig pilot. Each rig retains local access decisions, POB/muster and emergency response. Fleet connection follows approved network and cybersecurity requirements.", 51, y + 18, 493, 40, { size: 7.5 });

// ---------- 04 Mobile ----------
y = page(5, "Mobile visibility", "Aramco mobile application views");
para("Proposed mobile interface for authorized Aramco users. Screens use representative sample data; final fields and permissions will be agreed during the pilot.", 51, y, 493, 24);
y += 44;
function phone(x, title, items) {
  const w = 147, h = 300;
  rr(x, y, w, h, "1F2D44", { r: 0.1, name: title + " phone" });
  rr(x + 3, y + 3, w - 6, h - 6, "F3F7F9", { r: 0.09 });
  rr(x + 58, y + 6, 32, 5, "1F2D44", { r: 0.5 });
  T("9:41", x + 10, y + 8, 30, 8, { fontSize: 5, bold: true, color: NAVY });
  T("LTE  100%", x + 95, y + 8, 42, 8, { fontSize: 5, bold: true, color: NAVY, align: "right" });
  T([{ text: "Rig Operations", options: { fontSize: 7.5, bold: true, color: NAVY, breakLine: true } }, { text: "Pilot rig  /  Live view", options: { fontSize: 5.5, color: MUTED } }], x + 10, y + 20, 120, 20);
  S.addShape(pres.shapes.OVAL, { x: P(x + 131), y: P(y + 31), w: P(4), h: P(4), fill: { color: TEAL }, line: { type: "none" } });
  T(title, x + 10, y + 42, 128, 12, { fontSize: 9, bold: true, color: NAVY });
  let yy = y + 60;
  items.forEach(([kind, text]) => {
    const hh = kind === "big" ? 22 : kind === "label" ? 16 : 18;
    const fill = kind === "alert" ? RED : "FFFFFF";
    rr(x + 7, yy, w - 14, hh, fill, { r: 0.15 });
    T(text, x + 13, yy + (kind === "big" ? 5 : 4.5), w - 26, hh - 6, { fontSize: kind === "big" ? 10 : 5.8, bold: kind !== "row", color: kind === "alert" ? "FFFFFF" : NAVY, valign: "middle" });
    yy += hh + 4;
  });
  S.addShape(pres.shapes.RECTANGLE, { x: P(x + 3), y: P(y + h - 34), w: P(w - 6), h: P(28), fill: { color: "FFFFFF" }, line: { type: "none" } });
  ["Home", "People", "Alerts"].forEach((n, i) => {
    rr(x + 22 + i * 46, y + h - 30, 7, 7, "FFFFFF", { r: 0.2, line: i === 0 ? TEAL : NAVY, lw: 0.75 });
    T(n, x + 6 + i * 46, y + h - 20, 40, 8, { fontSize: 5, color: NAVY, align: "center" });
  });
  rr(x + 58, y + h - 9, 32, 2.5, NAVY, { r: 0.5 });
}
phone(51, "Live personnel", [["label", "PERSONNEL ON BOARD"], ["big", "94 on site"], ["row", "Crew 68 | Contractors 20 | Visitors 6"], ["row", "Green 12 / Camp 38 / Amber 26 / Red 18"], ["label", "MUSTER READINESS"], ["row", "94 registered / 94 tags active"], ["alert", "2 zone-entry attempts denied"], ["row", "Location updates: 09:41:08"]]);
phone(224, "Access & alerts", [["label", "SECURITY & SAFETY"], ["big", "2 active alerts"], ["alert", "Gate 1: medical clearance expired"], ["alert", "Gate 2: face / credential mismatch"], ["row", "H2S induction pending: 3 visitors"], ["row", "RSO notified / 09:40"], ["row", "Last event: access denied"]]);
phone(397, "Resources & assets", [["label", "RESOURCE CONTROL"], ["big", "87 people fed today"], ["alert", "2 duplicate meal attempts flagged"], ["label", "ASSET CUSTODY"], ["row", "18 tools issued / 15 returned"], ["row", "1 material exit pending"], ["alert", "1 stock discrepancy under review"]]);
y += 318;
H("Authorized operational visibility", y);
bullets(["Live POB, personnel categories, zone occupancy, location timestamps and muster readiness.", "Access decisions, clearance exceptions, H2S status and RSO escalation.", "Verified meals against headcount, asset custody, material exit approvals and discrepancy investigations."], 51, y + 20, 493, 50, 8);

// ---------- 05-10 Workflows ----------
function workflow(num, letter, title, lines, owner, stages, extra, exception, kpis) {
  let y = page(num, "Workflow " + letter, title, lines);
  T("Process owner / " + owner, 51, y, 493, 12, { fontSize: 8, color: MUTED });
  y += 22;
  H("Digital workflow stages", y, 51, 493, 10);
  y += 20;
  const bw = 145, gap = 29;
  stages.forEach((s, i) => {
    const row = Math.floor(i / 3), col = i % 3;
    const x = 51 + col * (bw + gap), yy = y + row * 62;
    rr(x, yy, bw, 46, PANEL, { r: 0.12 });
    S.addText(String(i + 1), { shape: pres.shapes.OVAL, x: P(x + 7), y: P(yy + 7), w: P(13), h: P(13), fill: { color: TEAL }, line: { type: "none" }, fontSize: 6.5, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0 });
    T(s, x + 26, yy + 7, bw - 32, 36, { fontSize: 7, color: BODY, lineSpacingMultiple: 1.15 });
    if (col < 2) T("→", x + bw + 8, yy + 16, 14, 12, { fontSize: 10, color: TEAL, bold: true, align: "center" });
  });
  y += 134;
  extra.forEach(([h, t, hl]) => {
    if (hl) { rr(51, y - 4, 493, 50, "D8F0EC", { r: 0.08 }); }
    H(h, y, hl ? 61 : 51, 473, 10);
    para(t, hl ? 61 : 51, y + 16, hl ? 473 : 493, 30, { size: 8 });
    y += 54;
  });
  H("Exception handling", y, 51, 493, 10);
  para(exception, 51, y + 16, 493, 24, { size: 8 });
  y += 46;
  H("Pilot KPI targets", y, 51, 493, 10);
  bullets(kpis, 51, y + 18, 493, 60, 8);
}
const PAPERLESS = ["Paperless operating note", "This workflow is designed for seamless digital operation using facial recognition, tags and platform approvals, with zero routine physical handling of forms or manual paperwork during normal operations."];

workflow(6, "A", "Vehicle and Delivery Access Control", 1, "Rig Logistics Coordinator",
  ["Supplier booking and expected load registration.", "Vehicle approach monitoring and gate arrival.", "ANPR plate read and driver facial-recognition match.", "Vehicle safety check and entry decision.", "Movement only in approved route / zone.", "Exit read, reconciliation and closure."],
  [["Daily volume", "Between **5 and 40 trucks and other vehicles** enter and exit each rig a day, depending on operations. Every vehicle is booked, identified and closed out, so no unauthorized vehicle or load reaches the rig.", true], PAPERLESS],
  "No booking or no identity match: hold outside and escalate to security.",
  ["0 unbooked vehicles admitted.", "100% booking/identity match before entry.", "100% delivery record matched to approved order."]);
workflow(7, "B", "Driver Access and Rest Compliance", 1, "Site Security Supervisor",
  ["Receive licence, H2S card and visit details before arrival.", "Face and credential check at the gate.", "Review rest/drive-time condition where applicable.", "Issue restricted access credential.", "Log meals only for drivers who wait on site; drop-off drivers are not entitled.", "Return credential and close visit on exit."],
  [PAPERLESS],
  "Expired papers, failed face match or insufficient rest: deny or defer access.",
  ["0 drivers admitted with expired or unmatched records.", "100% facial / credential match before access.", "100% issued tags returned or reconciled."]);
workflow(8, "C", "Rig Crew Access and Fitness-to-Work Control", 1, "Rig Manager",
  ["Load crew roster in advance.", "Verify face and credential at arrival.", "Confirm H2S and medical validity.", "Complete fit-to-work / medic checkpoint where required.", "Monitor gateless work-zone entry by role and zone.", "Close shift and update POB status at departure."],
  [PAPERLESS],
  "Expired medical or H2S status: no entry until resolved. Alarm condition: muster and reconcile immediately.",
  ["100% POB matches drill count.", "0 crew in controlled zones with expired medical/H2S status.", "Man-down response initiated within 3 minutes."]);
workflow(9, "D", "Contractor and Visitor Authorization", 1, "Rig Medic and RTSC",
  ["Receive ID, work order and host approval.", "Issue limited credential for entry point and camp.", "Complete medic-room health review if required.", "Complete H2S induction / test and any permit prerequisites.", "Open only approved work zones for the approved period.", "Return tag and produce visit completion record."],
  [PAPERLESS],
  "Unfit or failed induction: no work-zone access.",
  ["0 people in work zones without H2S authorization.", "Medic check completed within 20 minutes per person.", "100% work-zone access aligned with approved work order / permit."]);
workflow(10, "E", "Emergency Mustering and Incident\nAccountability", 2, "Rig Safety Officer",
  ["Rig raises the emergency; muster starts from dashboard or mobile.", "Workers receive alerts and move to safe muster points.", "Readers and roster reconcile count at muster.", "System shows last known zone for missing persons.", "Response team investigates under approved safety procedures.", "All-clear issued only after accountability is complete."],
  [PAPERLESS],
  "If network is unavailable, revert to paper POB list and roll call. Emergency egress is never locked.",
  ["100% personnel accounted for in drills.", "0 persons still missing after approved reconciliation period, unless escalated as active incident.", "Muster alert to all tagged workers within 10 seconds."]);
workflow(11, "F", "Catering and Resource Consumption\nReconciliation", 2, "Camp Boss",
  ["Verify only authorized people on POB are entitled to consume subsidized resources.", "Record entry by face and/or credential at dining/resource access points.", "Flag duplicate, second or out-of-policy consumption attempts.", "Forecast next-day quantities from actual occupancy and planned movements.", "Issue monthly consumption statement to Aramco / SANAD.", "Reconcile supplier invoice with verified consumption records."],
  [["Catering baseline (per rig, from actual invoices)", "About **100 people × $50 a day = $5,000 a day**, about $150K a month. Aramco pays about $50K (1/3), SANAD about $100K (2/3). Outsiders taking free meals is not an observed issue, so the focus is billing and ordering against verified headcount.", true], PAPERLESS],
  "No tag/face or no entitlement: no self-service access; manual exception must be justified and logged.",
  ["100% meals/resources logged against verified identity or approved exception.", "0 uncontrolled meal/resource access events.", "Invoice variance within 1% of verified counts."]);

// ---------- 11 Primary benefits ----------
function card(x, y0, w, h, title, items, accent) {
  rr(x, y0, w, h, PANEL, { r: 0.05, name: "Card " + title });
  S.addShape(pres.shapes.RECTANGLE, { x: P(x), y: P(y0 + 10), w: P(3), h: P(18), fill: { color: accent }, line: { type: "none" } });
  T(title, x + 12, y0 + 11, w - 22, 16, { fontSize: 10, bold: true, color: NAVY });
  bullets(items, x + 12, y0 + 34, w - 22, h - 40, 7.8);
}
y = page(12, "Primary benefits", "Safety, security and tracking come first");
para("The connected rig makes every person, vehicle and asset on site **known, authorized and accounted for**, in real time and without paperwork. These are the reasons for the solution.", 51, y, 493, 30);
y += 36;
stats([["100%", "Identity/clearance checked before access"], ["100%", "Accountability in muster drills"], ["< 10 sec", "Muster alert to workers"], ["< 2 min", "Gate processing with valid data"]], y, 42);
y += 54;
const BEN = [
  ["Safety", RED, ["**Live POB**: every person on the rig is known at all times.", "H2S training, medical clearance and fitness-to-work checked before work-zone entry.", "Muster alert reaches every tagged worker in under 10 seconds.", "Man-down response started within 3 minutes."]],
  ["Security", NAVY, ["Only authorized people and vehicles enter: **face, ID and credential**.", "ANPR plate and driver matched against approved bookings.", "Gateless RED and BLACK zones: uncleared entry alerts the RSO at once.", "Expired or unmatched credentials denied and escalated."]],
  ["Real-time tracking", TEAL, ["People by zone: gate, camp, stores, restricted and H2S.", "Vehicles tracked from approach to exit on approved routes.", "Tags, tools and materials issued, returned and reconciled.", "Contractors and visitors tracked for the approved period only."]],
  ["Emergency mustering", "E08E1A", ["Muster count **reconciled automatically** against live POB.", "Last known zone shown for anyone missing.", "Local POB and muster keep working during network loss.", "Emergency egress is never locked."]],
  ["Compliance and audit", "6A4FC8", ["**Paperless**: no routine forms or manual logs.", "Every entry, exit, approval and exception logged with time and identity.", "Clearance status stored, not clinical detail.", "Records ready for SANAD, Aramco and RTSC review."]],
  ["Operational visibility", "2E8B57", ["Rig dashboard and Aramco mobile views.", "Alerts with acknowledge and escalate actions.", "Exceptions reviewed daily by each process owner.", "Fleet-wide control screen in the next phase."]],
];
BEN.forEach(([t, c, it], i) => card(51 + (i % 2) * 253, y + Math.floor(i / 2) * 128, 240, 118, t, it, c));
y += 3 * 128 + 4;
para("Safety and security benefits are the priority of the pilot and are not priced. Each is measured against the KPI targets in Workflows A–F.", 51, y, 493, 22, { size: 7, color: MUTED });

// ---------- 12 Technology features ----------
y = page(13, "Technology features", "Technology behind the connected rig");
para("Field devices feed a **rig edge policy engine** that applies access, safety and resource rules on site, in real time, with or without a network link. Technologies are confirmed per workflow during the pilot.", 51, y, 493, 30);
y += 38;
const FEAT = [
  ["Facial recognition", "Hands-free identity check at gate, camp and restricted zones, matched to the approved roster."],
  ["ID and credential check", "Name/ID and credential verified at entry. Expired or unmatched records are denied."],
  ["RFID / BLE tags", "Personnel and asset tags show zone presence, issue and return of tools and materials."],
  ["ANPR vehicle recognition", "Plate read and driver match against the supplier booking on approach to the gate."],
  ["LiDAR zone sensing", "Virtual line at each gateless zone entry counts crossings and flags anyone without an authorized badge."],
  ["Muster and emergency alerts", "One trigger from dashboard or mobile starts muster and alerts every tagged worker."],
  ["Rig edge policy engine", "Applies access and safety rules locally on the rig, in real time, with or without WAN."],
  ["Rig dashboard and alerts", "Live POB, zones, alerts and exceptions, with acknowledge and escalate actions."],
  ["Aramco mobile app", "Authorized mobile views of personnel, safety alerts, resources and assets."],
  ["System integrations", "Approved roster, training, medical, permit, booking and catering systems."],
  ["Resilient deployment", "Standalone, connected or hybrid. Queued events synchronize after WAN loss."],
  ["Cybersecurity and privacy", "Segmented networks, encrypted traffic, role-based access and a full audit log."],
];
FEAT.forEach(([t, d], i) => {
  const x = 51 + (i % 3) * 168, yy = y + Math.floor(i / 3) * 112;
  rr(x, yy, 157, 102, PANEL, { r: 0.06, name: "Feature " + t });
  S.addText(String(i + 1), { shape: pres.shapes.OVAL, x: P(x + 10), y: P(yy + 10), w: P(16), h: P(16), fill: { color: TEAL }, line: { type: "none" }, fontSize: 7.5, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0 });
  T(t, x + 10, yy + 32, 140, 14, { fontSize: 9, bold: true, color: NAVY });
  para(d, x + 10, yy + 49, 140, 50, { size: 7.8 });
});
y += 4 * 112 + 8;
H("How it connects", y);
const FLOW = [["Field devices", "Face, ID, RFID/BLE, ANPR, LiDAR"], ["Rig edge engine", "Rules, POB, zones, muster"], ["Dashboard and mobile", "Alerts, approvals, views"], ["Integrations and records", "Systems, audit, reports"]];
FLOW.forEach(([a, b], i) => {
  const x = 51 + i * 126;
  rr(x, y + 22, 112, 50, i === 1 ? NAVY : PANEL, { r: 0.08, name: "Flow " + a });
  T([{ text: a, options: { fontSize: 8.5, bold: true, color: i === 1 ? "FFFFFF" : NAVY, breakLine: true } }, { text: b, options: { fontSize: 7, color: i === 1 ? "D8F0EC" : MUTED } }], x + 8, y + 30, 98, 40);
  if (i < 3) T("→", x + 112, y + 38, 14, 14, { fontSize: 11, bold: true, color: TEAL, align: "center" });
});

// ---------- 13 Catering savings ----------
y = page(14, "Catering savings", "Verified catering savings: a secondary benefit");
para("**Safety and security are the reason for the solution** and are not priced. Catering reconciliation (Workflow F) gives a measurable saving, shared by Aramco and SANAD. This technical pilot measures it on one rig.", 51, y, 493, 34);
y += 42;
H("Catering baseline per rig (from actual invoices)", y);
stats([["~100 people", "On site daily (average 90–95)"], ["$50", "Per person per day"], ["$5,000 a day", "About $150K a month"], ["SAR 6.75M", "A year ($1.8M)"]], y + 20, 40);
y += 70;
para("**Who pays:** Aramco about $50K a month (1/3); SANAD, the drilling contractor, about $100K a month (2/3). Every saving is shared in the same proportion.", 51, y, 493, 24, { size: 8 });
y += 32;
H("Where the savings come from", y);
const levers = [
  ["Bill to verified headcount", "Catering is calculated on 100 people while 90–95 are on site on average: a 5–10% gap, worth SAR 0.34–0.68M a year per rig if invoices follow the 100 basis. To be confirmed in the pilot."],
  ["Order to actual occupancy", "Next-day quantities come from live POB and planned crew movements, cutting over-ordering and food waste."],
  ["Only entitled people consume", "Drop-off drivers are excluded, departures update POB at once and duplicate meals are flagged, so invoices match real consumption."],
];
levers.forEach(([h, t], i) => {
  const yy = y + 20 + i * 50;
  S.addText(String(i + 1), { shape: pres.shapes.OVAL, x: P(51), y: P(yy + 1), w: P(15), h: P(15), fill: { color: TEAL }, line: { type: "none" }, fontSize: 7.5, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0 });
  T(h, 74, yy, 470, 12, { fontSize: 9, bold: true, color: NAVY });
  para(t, 74, yy + 13, 470, 32, { size: 8 });
});
y += 176;
H("Savings scenarios (verified, per year)", y);
const th = (t, a = "right") => ({ text: t, options: { bold: true, color: NAVY, fontSize: 8, align: a, fill: { color: PANEL }, border: [{ type: "none" }, { type: "none" }, { type: "solid", pt: 0.75, color: LINE }, { type: "none" }] } });
const td = (t, a = "right", b = false) => ({ text: t, options: { color: BODY, fontSize: 8, align: a, bold: b, border: [{ type: "none" }, { type: "none" }, { type: "solid", pt: 0.5, color: LINE }, { type: "none" }] } });
S.addTable([
  [th("Share of catering verified", "left"), th("Per rig"), th("100-rig scenario"), th("120-rig scenario")],
  [td("3%", "left"), td("SAR 0.20M"), td("SAR 20M"), td("SAR 24M")],
  [td("5%", "left"), td("SAR 0.34M"), td("SAR 34M"), td("SAR 41M")],
  [td("10%", "left"), td("SAR 0.68M"), td("SAR 68M"), td("SAR 81M")],
], { x: P(51), y: P(y + 20), w: P(493), colW: [163, 110, 110, 110].map(P), rowH: P(20), margin: [0, P(6), 0, P(6)], valign: "middle", objectName: "Savings scenarios" });
y += 112;
rr(51, y, 493, 82, NAVY, { r: 0.06, name: "Pilot measures box" });
T("What the pilot measures", 65, y + 12, 465, 14, { fontSize: 10, bold: true, color: "FFFFFF" });
T([{ text: "Every 1% of catering verified saves about SAR 67,500 per rig a year.", options: { fontSize: 8.5, color: "FFFFFF", bold: true, breakLine: true } },
  { text: "The pilot compares invoiced meals with verified headcount every day for 45 days.", options: { fontSize: 8.5, color: "D8F0EC", breakLine: true } },
  { text: "The verified result is the basis for any wider rollout decision.", options: { fontSize: 8.5, color: "D8F0EC" } }],
  65, y + 32, 465, 60, { lineSpacingMultiple: 1.3 });
y += 92;
para("$1 = SAR 3.75. Baseline from catering invoices reviewed by the SANAD site team. Illustrative scenarios, not verified savings or confirmed fleet counts. Safety and security benefits are not monetized.", 51, y, 493, 24, { size: 7, color: MUTED });

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  // remove stray mid-paragraph pPr elements pptxgenjs writes between runs
  const JSZip = require("jszip"); const fs = require("fs");
  const zip = await JSZip.loadAsync(fs.readFileSync(OUT), { createFolders: false });
  for (const f of Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))) {
    const x = await zip.file(f).async("string");
    zip.file(f, x.replace(/(<\/a:r>)<a:pPr\b[^>]*?(?:\/>|>.*?<\/a:pPr>)/g, "$1"));
  }
  fs.writeFileSync(OUT, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log("wrote", OUT);
})();
