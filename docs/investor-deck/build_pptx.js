// Builds the editable Mojou angel deck (.pptx). Positions are in the HTML deck's px (1200x675) and converted.
const pptxgen = require("pptxgenjs");
const { applyTheme } = require("/root/.claude/skills/synced/0c7beab2-9afb-4095-8794-a8dd83e09967_7b9b51c0-2fcc-4f86-97f8-e14c362570ce/pptx/scripts/apply_theme.js");
const DIR = "/home/user/mojou-ai-platform/docs/investor-deck/";
const OUT = DIR + "Mojou_Agentic_AI_for_400M_SMEs_-_Angel_Round_USD_2M_for_15.pptx";

const THEME = {
  name: "Mojou Angel",
  headFontFace: "Arial",
  bodyFontFace: "Arial",
  colors: {
    dk1: "0F172A", lt1: "FFFFFF", dk2: "334155", lt2: "F4F4F2",
    accent1: "15803D", accent2: "4ADE80", accent3: "F59E0B", accent4: "5EEAD4",
    accent5: "64748B", accent6: "E8F3EC", hlink: "15803D", folHlink: "64748B",
  },
};
const LIGHT_ON_DARK = "CBD5E1", PALE = "E2E8F0", BORDER = "E2E5EA", RULE = "D4D8E0", FOOT = "7B88A8", DARK_RULE = "2B3650", HEAD_GREY = "94A3B8";

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "Mojou: Agentic AI for 400M SMEs – Angel Round USD 2M for 15%";
pres.company = "JA Consulting Associates (JACA)";
const C = pres.SchemeColor;

const I = (px) => +(px / 90).toFixed(3);       // px -> inches
const F = (px) => +(px * 0.8).toFixed(1);      // px -> points

// ---------- Layouts ----------
function layout(name, dark, cover) {
  const ph = [];
  const left = cover ? 91 : 80;
  if (!cover) {
    ph.push({ placeholder: { options: { name: "eyebrow", type: "body", x: I(left), y: I(72), w: I(1040), h: I(24), fontSize: F(14), bold: true, charSpacing: 2, color: dark ? C.accent2 : C.accent1, margin: 0, valign: "top" }, text: "EYEBROW" } });
    ph.push({ placeholder: { options: { name: "title", type: "title", x: I(left), y: I(96), w: I(1060), h: I(62), fontSize: F(44), bold: true, color: dark ? C.background1 : C.text1, fontFace: "Arial", margin: 0, valign: "top", align: "left" }, text: "Slide title" } });
  }
  ph.push({ placeholder: { options: { name: "footer", type: "body", x: I(left), y: I(612), w: I(1060), h: I(20), fontSize: F(13), color: FOOT, margin: 0, valign: "top" }, text: "Footer" } });
  const objects = [];
  if (cover) objects.push({ rect: { x: 0, y: 0, w: I(12), h: 7.5, fill: { color: "22C55E" } } });
  objects.push(...ph);
  pres.defineSlideMaster({ title: name, background: { color: dark ? THEME.colors.dk1 : THEME.colors.lt2 }, objects });
}
layout("COVER_DARK", true, true);
layout("CONTENT_LIGHT", false, false);
layout("CONTENT_DARK", true, false);

// ---------- Helpers ----------
// "**bold** plain" -> runs
function runs(str, base = {}, boldColor) {
  const out = [];
  str.split(/(\*\*[^*]+\*\*)/).filter(Boolean).forEach((s) => {
    if (s.startsWith("**")) out.push({ text: s.slice(2, -2), options: { ...base, bold: true, ...(boldColor ? { color: boldColor } : {}) } });
    else out.push({ text: s, options: { ...base } });
  });
  return out;
}
function bullets(slide, items, x, y, w, h, o = {}) {
  const size = o.size || 18, color = o.color || C.text2, boldColor = o.boldColor || "1E293B";
  const arr = [];
  items.forEach((it, i) => {
    const r = runs(it, { fontSize: F(size), color }, boldColor);
    r[0].options.bullet = { indent: 14 }; r[0].options.paraSpaceAfter = o.gap ?? 6;
    if (i < items.length - 1) r[r.length - 1].options.breakLine = true;
    arr.push(...r);
  });
  slide.addText(arr, { x: I(x), y: I(y), w: I(w), h: I(h), valign: "top", margin: 0, lineSpacingMultiple: 1.2, isTextBox: true, objectName: o.name || "Bullets" });
}
function para(slide, str, x, y, w, h, o = {}) {
  slide.addText(runs(str, { fontSize: F(o.size || 18), color: o.color || C.text2 }, o.boldColor || "1E293B"),
    { x: I(x), y: I(y), w: I(w), h: I(h), valign: "top", margin: 0, lineSpacingMultiple: o.ls || 1.3, align: o.align || "left", isTextBox: true, objectName: o.name || "Text" });
}
function label(slide, str, x, y, w, color, size = 13) {
  slide.addText(str.toUpperCase(), { x: I(x), y: I(y), w: I(w), h: I(20), fontSize: F(size), bold: true, charSpacing: 2, color: color || C.accent1, margin: 0, valign: "top", isTextBox: true, objectName: "Label " + str });
}
// stat card
function card(slide, x, y, w, h, { navy = false, num, lbl, numSize = 42, lblSize = 18, pad = 24, kicker, name }) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: I(x), y: I(y), w: I(w), h: I(h), rectRadius: 0.1,
    fill: { color: navy ? C.text1 : C.background1 }, line: { color: navy ? THEME.colors.dk1 : BORDER, width: 0.75 }, objectName: (name || "Card") + " box" });
  let ty = y + pad;
  if (kicker) { label(slide, kicker, x + pad, ty, w - 2 * pad, navy ? C.accent2 : C.accent1, 12); ty += 22; }
  slide.addText(num, { x: I(x + pad), y: I(ty), w: I(w - 2 * pad), h: I(numSize * 1.25), fontSize: F(numSize), bold: true, fontFace: "Arial",
    color: navy ? C.accent2 : C.text1, margin: 0, valign: "top", isTextBox: true, objectName: (name || "Card") + " number" });
  if (lbl) slide.addText(lbl, { x: I(x + pad), y: I(ty + numSize * 1.25 + 8), w: I(w - 2 * pad), h: I(h - (ty - y) - numSize * 1.25 - 8 - pad / 2),
    fontSize: F(lblSize), color: navy ? PALE : C.text2, margin: 0, valign: "top", lineSpacingMultiple: 1.25, isTextBox: true, objectName: (name || "Card") + " label" });
}
const none = { type: "none" };
const bottom = (c) => [none, none, { type: "solid", pt: 0.75, color: c }, none];
function cell(text, o = {}) { return { text, options: o }; }
function newSlide(master, section, eyebrow, title, footer, titleSize) {
  const s = pres.addSlide({ masterName: master, sectionTitle: section });
  if (eyebrow) s.addText(eyebrow.toUpperCase(), { placeholder: "eyebrow" });
  if (title) s.addText(titleSize ? [{ text: title, options: { fontSize: F(titleSize) } }] : title, { placeholder: "title" });
  s.addText(footer, { placeholder: "footer" });
  return s;
}

// ---------- 01 Cover ----------
pres.addSection({ title: "Opening" });
{
  const s = pres.addSlide({ masterName: "COVER_DARK", sectionTitle: "Opening" });
  s.addText("JA Consulting Associates (JACA), Manama, Bahrain · December 2026 · Confidential · Illustrative, not audited", { placeholder: "footer" });
  label(s, "Mojou.ai · Seed round · Angel investment", 91, 182, 900, C.accent2, 14);
  s.addText("Mojou: the agentic AI startup\nthat runs the whole business", { x: I(91), y: I(204), w: I(1000), h: I(140), fontSize: F(58), bold: true, fontFace: "Arial", color: C.background1, margin: 0, valign: "top", lineSpacingMultiple: 0.95, isTextBox: true, objectName: "Cover title" });
  para(s, "20 integrated business apps, **200+ AI agents** and the Pulse AI assistant: select what you need. One login, one bill, US$20 per user. Built for the GCC, ready for the world.", 91, 360, 820, 70, { size: 20, color: LIGHT_ON_DARK, boldColor: THEME.colors.accent2, name: "Cover subtitle" });
  s.addText("Investment Opportunity: US$1–2 Million for 7.5–15% Equity", { x: I(91), y: I(452), w: I(900), h: I(30), fontSize: F(20), bold: true, color: C.accent3, margin: 0, isTextBox: true, objectName: "Raise" });
}

// ---------- 02 Problem / solution ----------
pres.addSection({ title: "Product" });
{
  const s = newSlide("CONTENT_LIGHT", "Product", "Problem and solution", "One platform instead of a patchwork of tools", "Product as of December 2026 · 02");
  label(s, "The problem", 80, 188, 500); label(s, "Mojou", 616, 188, 500);
  bullets(s, ["**Too many apps**: sales, invoicing, accounts, stock, HR and payroll sit in separate systems.",
    "**Costly to set up**: big business suites need consultants and long projects.",
    "**New rules:** Saudi ZATCA e-invoicing is mandatory, and other countries are following."], 80, 214, 500, 190, { name: "Problem bullets" });
  bullets(s, ["**20 integrated apps, 200+ AI agents and Pulse AI** on one data layer: select what you need, one login, one bill.",
    "**US$20 per user a month** for the apps you choose; sign up and start, no setup project.",
    "**Country e-invoicing built in**, starting with ZATCA. Five languages including Arabic."], 616, 214, 504, 190, { name: "Mojou bullets" });
  label(s, "20 integrated apps · select what you need", 80, 416, 800);
  const apps = ["Pulse AI", "Sales & CRM", "Invoice & Pay", "Accounting", "Stock & Supply", "People", "Payroll", "Projects & Tasks", "POS & Shopfront", "Expenses & Spend", "Service Desk", "Bookings", "Subscriptions", "Field Service", "Contracts", "Reviews", "Sign", "eBidding", "Website & Online Store", "Assets & Fleet"];
  let x = 80, y = 442;
  apps.forEach((a) => {
    const w = Math.round(a.length * 7.4 + 26);
    if (x + w > 1120) { x = 80; y += 36; }
    s.addText(a, { shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.15, x: I(x), y: I(y), w: I(w), h: I(28), fill: { color: C.background1 }, line: { color: BORDER, width: 0.75 },
      fontSize: F(13), color: C.text1, align: "center", valign: "middle", margin: 0, objectName: "App " + a });
    x += w + 8;
  });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: I(80), y: I(552), w: I(1040), h: I(46), rectRadius: 0.08, fill: { color: C.text1 }, line: { color: THEME.colors.dk1, width: 0.75 }, objectName: "AI agents banner" });
  s.addText([{ text: "200+  ", options: { fontSize: F(28), bold: true, color: C.accent2 } }, { text: "AI agents", options: { fontSize: F(16), bold: true, color: C.background1 } }, { text: " run sales, invoicing, accounts, stock and HR across all 20 apps.", options: { fontSize: F(16), color: LIGHT_ON_DARK } }],
    { x: I(100), y: I(552), w: I(1000), h: I(46), margin: 0, valign: "middle", isTextBox: true, objectName: "AI agents" });
}

// ---------- 03 Product screenshots ----------
{
  const s = newSlide("CONTENT_LIGHT", "Product", "The product", "See Mojou", "Screenshots of the live product, December 2026 · 03");
  label(s, "Homepage · mojou.ai (dark mode)", 132, 188, 452); label(s, "Workspace (light mode)", 614, 188, 452);
  const sh = () => ({ type: "outer", blur: 12, offset: 4, angle: 90, color: "0F172A", opacity: 0.18 });
  s.addImage({ path: DIR + "img/homepage-dark-crop.png", x: I(132), y: I(212), w: I(452), h: I(311), shadow: sh(), altText: "Mojou homepage in dark mode", objectName: "Homepage screenshot" });
  s.addImage({ path: DIR + "img/workspace-light-crop.png", x: I(614), y: I(212), w: I(452), h: I(311), shadow: sh(), altText: "Mojou workspace showing all 20 apps in light mode", objectName: "Workspace screenshot" });
  s.addText([{ text: "20 integrated apps · 200+ AI agents · Available in 5 languages: ", options: { bold: true, color: C.accent1 } },
    { text: "English · Arabic · French · German · Spanish", options: { color: C.text1 } }],
    { x: I(80), y: I(540), w: I(1040), h: I(30), fontSize: F(19), align: "center", margin: 0, isTextBox: true, objectName: "Languages" });
}

// ---------- 04 Traction ----------
{
  const s = newSlide("CONTENT_LIGHT", "Product", "Traction", "Built, live and already selling through partners", "Company, user and partner figures as of December 2026 · 04");
  const xs = [80, 345, 610, 875];
  [["15", "Companies using Mojou today", true], ["150+", "Users on the platform"], ["3", "Distribution partners signed: Germany, Saudi Arabia, Pakistan"], ["5+", "More being set up: Indonesia, India, Philippines, Brazil, UK"]]
    .forEach(([n, l, nv], i) => card(s, xs[i], 188, 245, 226, { navy: !!nv, num: n, lbl: l, name: "Traction " + n }));
  para(s, "All 20 integrated apps and **200+ AI agents** are built and running, and the Pulse AI mobile app is live in the app stores. Partners are being added in the world's biggest software markets. The seed money goes into sales: 5,000 paying seats by month 12, 15,000 by month 24 and 50,000 by month 48 (end of 2030).", 80, 446, 1040, 110, { size: 19, name: "Traction summary" });
}

// ---------- 05 Why Mojou wins ----------
pres.addSection({ title: "Market" });
{
  const s = newSlide("CONTENT_LIGHT", "Market", "Why Mojou wins", "All-in price, nothing to install, strong unit economics", "Competitor features change; check before sending · unit economics are planning assumptions · 05", 35);
  const hd = { bold: true, color: C.text1, fontSize: F(15), border: bottom(RULE) };
  const td = { color: C.text1, fontSize: F(15), border: bottom(BORDER) };
  const g = { ...td, bold: true, color: C.accent1 };
  const rows = [
    [cell("", hd), cell("Mojou", hd), cell("Odoo / Zoho", hd), cell("Wafeq / Bayzat / Foodics", hd)],
    [cell("Apps included", td), cell("20 integrated apps: select what you need", g), cell("Pay per app or module", td), cell("One area each (accounts, HR or POS)", td)],
    [cell("Setup", td), cell("Sign up and start", g), cell("Partner implementation project", td), cell("Simple, but one area only", td)],
    [cell("ZATCA e-invoicing", td), cell("Built in", g), cell("Through add-ons or partners", td), cell("Varies", td)],
    [cell("AI assistant across the business", td), cell("Pulse AI + 200+ AI agents", g), cell("Limited", td), cell("Limited", td)],
    [cell("Arabic-first, GCC-ready", td), cell("Yes", g), cell("Partly", td), cell("Yes", td)],
  ];
  s.addTable(rows, { x: I(80), y: I(192), w: I(1040), colW: [275, 225, 270, 270].map(I), rowH: I(32), margin: [2, 6, 2, 6], valign: "middle", objectName: "Comparison table" });
  const xs = [80, 345, 610, 875];
  [["$20", "Per user a month, select from 20 apps ($17 collected)", true], ["$40 / $65", "Cost to win a seat: GCC / global"], ["1.5%", "Seats lost a month (about 5½ years average life)"], ["17–28×", "Lifetime revenue per seat vs cost to win it"]]
    .forEach(([n, l, nv], i) => card(s, xs[i], 410, 245, 116, { navy: !!nv, num: n, lbl: l, numSize: 30, lblSize: 14, pad: 16, name: "Unit " + n }));
}

// ---------- 06 Market ----------
{
  const s = newSlide("CONTENT_LIGHT", "Market", "Market and go-to-market", "Start in the GCC, then go global", "Market size from the Mojou business plan; add the source before sending · 06");
  card(s, 80, 188, 245, 310, { navy: true, num: "$162B", lbl: "Market Mojou is targeting", name: "Market size" });
  card(s, 345, 188, 245, 310, { num: "60 / 40", lbl: "Seats from GCC / rest of world", name: "Seat split" });
  bullets(s, ["**GCC:** partners, resellers and direct sales, led by ZATCA e-invoicing demand in Saudi Arabia.",
    "**Global:** paid digital marketing and self sign-up with the free trial.",
    "**Country distributors** sell and support Mojou locally with their own e-invoicing: signed in Germany, Saudi Arabia and Pakistan; Indonesia, India, the Philippines, Brazil and the UK in setup.",
    "**Targets:** 5,000 paying seats by end of 2027, 15,000 by 2028, 50,000 by 2030."], 616, 188, 504, 320, { name: "Go-to-market bullets" });
}

// ---------- 07 Team ----------
{
  const s = newSlide("CONTENT_LIGHT", "Market", "Team", "Founder-led, all-in, built to scale", "Mojou leadership team · 07");
  [["Bilal Ahmed", "Founder & CTO", 80], ["Mohammed Al Jindan", "Founder & Managing Director", 610]].forEach(([n, r, x]) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: I(x), y: I(188), w: I(510), h: I(90), rectRadius: 0.1, fill: { color: C.text1 }, line: { color: THEME.colors.dk1, width: 0.75 }, objectName: n + " card" });
    s.addText([{ text: n, options: { fontSize: F(26), bold: true, color: C.background1, breakLine: true } }, { text: r, options: { fontSize: F(16), color: LIGHT_ON_DARK } }],
      { x: I(x + 24), y: I(200), w: I(462), h: I(66), margin: 0, valign: "middle", isTextBox: true, objectName: n });
  });
  [["Thomas Wichert", "CMO Europe & Africa"], ["Tim Schlegel", "CMO North America"], ["Utpal Nath", "Chief Design Officer"], ["Christian Meyer", "Advisory Board – Strategy"]].forEach(([n, r], i) => {
    const x = [80, 345, 610, 875][i];
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: I(x), y: I(298), w: I(245), h: I(68), rectRadius: 0.08, fill: { color: C.background1 }, line: { color: BORDER, width: 0.75 }, objectName: n + " card" });
    s.addText([{ text: n, options: { fontSize: F(17), bold: true, color: C.text1, breakLine: true } }, { text: r, options: { fontSize: F(13), color: C.text2 } }],
      { x: I(x + 16), y: I(306), w: I(215), h: I(52), margin: 0, valign: "middle", isTextBox: true, objectName: n });
  });
  para(s, "**Founder-led and all-in.** Both founders are 100% on Mojou. We stay lean, ship fast and scale the team only as paying seats grow.", 80, 400, 1040, 60, { size: 19, name: "Team point 1" });
  para(s, "**Global GTM, design-first, AI-native.** Go-to-market leads in Europe, Africa and North America, a Chief Design Officer driving product craft, and an advisory board guiding strategy to scale worldwide.", 80, 466, 1040, 70, { size: 19, name: "Team point 2" });
}

// ---------- 08 Financial plan ----------
pres.addSection({ title: "Financials" });
{
  const s = newSlide("CONTENT_LIGHT", "Financials", "Financial plan", "50,000 paying seats by 2030, profitable from 2029", "$20 a seat, 85% collected, ex-VAT · direct team ~$60k a person, support ~$18k an agent (1 per 1,000 seats), +5% a year · rounded, not audited · 08");
  const hd = (t, a = "right") => cell(t, { bold: true, color: C.text1, fontSize: F(17), align: a, border: bottom(RULE) });
  const td = (t, a = "right", hl = false) => cell(t, { color: C.text1, fontSize: F(16), align: a, bold: hl, fill: hl ? { color: C.accent6 } : undefined, border: bottom(BORDER) });
  const data = [
    ["Paying seats (year end, net of churn)", "5,000", "15,000", "27,386", "50,000"],
    ["Revenue", "$0.27M", "$1.94M", "$4.30M", "$7.86M"],
    ["Total cost (incl. support team)", "$1.32M", "$2.45M", "$3.67M", "$5.81M"],
    ["Profit / (loss)", "($1.05M)", "($0.51M)", "$0.64M", "$2.05M"],
    ["Direct team", "12", "18", "24", "32"],
    ["Support team (call centres, global support)", "5", "15", "27", "50"],
    ["Total team", "17", "33", "51", "82"],
  ];
  const rows = [[hd("USD", "left"), hd("2027"), hd("2028"), hd("2029"), hd("2030")]];
  data.forEach((r, i) => rows.push(r.map((v, j) => td(v, j ? "right" : "left", i === 3 || i === 6))));
  s.addTable(rows, { x: I(80), y: I(188), w: I(1040), colW: [470, 142.5, 142.5, 142.5, 142.5].map(I), rowH: I(32), margin: [2, 6, 2, 6], valign: "middle", objectName: "Financial plan table" });
  para(s, "A 4-year plan: seats grow about 5.1% a month after 2028 to reach 50,000 by end of 2030, matching the 4-year exit. Costs cover the direct team and an outsourced support team for call centres and global support that grows with paying seats. Partners do most of the selling.", 80, 470, 1040, 90, { size: 18, name: "Plan summary" });
}

// ---------- 09 Use of funds ----------
{
  const s = newSlide("CONTENT_LIGHT", "Financials", "Use of funds and milestones", "The money carries Mojou to profit", "Lean plan · running costs include cloud, office, legal, audit, tools, travel and 5% contingency · 09");
  card(s, 80, 188, 242, 200, { navy: true, kicker: "2027–2028 spend", num: "$3.77M", lbl: "Paid for by $2.21M of revenue and $1.56M of the investment", lblSize: 16, pad: 20, name: "Spend" });
  card(s, 342, 188, 242, 200, { kicker: "Reserve kept throughout", num: "$0.30M+", lbl: "Never below $0.30M (about 3 months of costs); cash flow positive every month from Dec 2028", lblSize: 14, pad: 20, name: "Reserve" });
  const hd = (t, a = "right") => cell(t, { bold: true, color: C.text1, fontSize: F(16), align: a, border: bottom(RULE) });
  const td = (t, a = "right", hl = false) => cell(t, { color: C.text1, fontSize: F(16), align: a, bold: hl, fill: hl ? { color: C.accent6 } : undefined, border: bottom(BORDER) });
  s.addTable([[hd("Two-year spend", "left"), hd("USD"), hd("Share")],
    [td("Direct team (12 → 18) and running costs", "left"), td("$2.63M"), td("70%")],
    [td("Support team: call centres, global support", "left"), td("$0.22M"), td("6%")],
    [td("Marketing to win 15,000 seats", "left"), td("$0.92M"), td("24%")],
    [td("Total", "left", true), td("$3.77M", "right", true), td("100%", "right", true)]],
    { x: I(618), y: I(188), w: I(502), colW: [342, 90, 70].map(I), rowH: I(40), margin: [2, 6, 2, 6], valign: "middle", objectName: "Spend table" });
  const mh = (t, a) => cell(t, { bold: true, color: C.text1, fontSize: F(14), align: a, border: bottom(RULE) });
  const md = (t, a) => cell(t, { color: C.text1, fontSize: F(14), align: a, border: bottom(BORDER) });
  const ms = [["Tranche 1 ($1.0M) at signing; tranche 2 ($1.0M) at 1,500 paying seats", "Jan / Sep 2027"], ["5,000 paying seats", "Dec 2027"], ["15,000 paying seats; cash flow positive every month from here", "Dec 2028"], ["Profitable year; profits cover all losses by Aug 2030", "2029"], ["50,000 paying seats (4-year exit point); $2.0M buy-back possible", "Dec 2030"]];
  s.addTable([[mh("Milestone", "left"), mh("When", "right")], ...ms.map(([a, b]) => [md(a, "left"), md(b, "right")])],
    { x: I(80), y: I(408), w: I(1040), colW: [880, 160].map(I), rowH: I(27), margin: [1, 6, 1, 6], valign: "middle", objectName: "Milestones table" });
}

// ---------- 10 The deal ----------
pres.addSection({ title: "Investment" });
{
  const s = newSlide("CONTENT_LIGHT", "Investment", "The deal", "Up to US$2.0M for 15%", "Month-24 revenue = 15,000 seats × $20 × 85% collected × 12 · 10");
  const xs = [80, 345, 610, 875];
  [["$2.0M", "$1.0M at signing, $1.0M at 1,500 paying seats", true], ["15%", "1,500,000 new shares; JACA keeps 85%"], ["$1.33", "Per share"], ["$11.3M", "Pre-money ($13.3M post-money)"]]
    .forEach(([n, l, nv], i) => card(s, xs[i], 188, 245, 183, { navy: !!nv, num: n, lbl: l, pad: 20, name: "Deal " + n }));
  label(s, "How the valuation is worked out", 80, 394, 505, C.accent1, 12);
  label(s, "Why it is a good entry price", 616, 394, 504, C.accent1, 12);
  const v = (t, b) => [cell(t, { color: C.text1, fontSize: F(15), border: bottom(BORDER) }), cell(b, { color: C.text1, fontSize: F(15), bold: true, align: "right", border: bottom(BORDER) })];
  s.addTable([v("Investment ÷ stake: $2.0M ÷ 15%", "$13.33M post-money"), v("Less the new money: $13.33M − $2.0M", "$11.33M pre-money"), v("÷ JACA's 8,500,000 existing shares", "$1.333 a share"), v("$2.0M ÷ $1.333 = new shares", "1,500,000"), v("1.5M ÷ 10M total shares", "15% ✓")],
    { x: I(80), y: I(418), w: I(505), colW: [325, 180].map(I), rowH: I(30), margin: [1, 6, 1, 6], valign: "middle", objectName: "Valuation table" });
  bullets(s, ["$11.3M is only **3.7×** the $3.06M yearly revenue planned at month 24.", "At 7× to 20× (the range in our earlier plan), $2.0M would buy just 3.2% to 8.5%.", "The platform is built, so the money goes into growth.", "The $1.0M second tranche is paid only after **1,500 paying seats**."],
    616, 416, 504, 190, { size: 15, gap: 4, name: "Entry price bullets" });
}

// ---------- 11 Flexible investment ----------
{
  const s = newSlide("CONTENT_LIGHT", "Investment", "Flexible investment", "Invest US$1.0M to US$2.0M at the same valuation", "Equity shown as a share of the fully subscribed round: 10,000,000 shares, $13.33M post-money · 11");
  [["US$1.0M", "7.50%", "750,000 new shares", false, 80], ["US$1.5M", "11.25%", "1,125,000 new shares", false, 435], ["US$2.0M", "15.00%", "1,500,000 new shares · full round", true, 790]].forEach(([inv, eq, sh, nv, x]) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: I(x), y: I(188), w: I(330), h: I(170), rectRadius: 0.1, fill: { color: nv ? C.text1 : C.background1 }, line: { color: nv ? THEME.colors.dk1 : BORDER, width: 0.75 }, objectName: "Ticket " + inv + " box" });
    label(s, "Investment", x + 24, 208, 280, nv ? C.accent2 : C.accent1, 12);
    s.addText(inv, { x: I(x + 24), y: I(230), w: I(282), h: I(48), fontSize: F(38), bold: true, fontFace: "Arial", color: nv ? C.background1 : C.text1, margin: 0, valign: "top", isTextBox: true, objectName: "Ticket " + inv });
    s.addText([{ text: eq, options: { fontSize: F(30), bold: true, color: nv ? C.accent2 : C.accent1 } }, { text: "  equity", options: { fontSize: F(18), color: nv ? PALE : C.text2 } }],
      { x: I(x + 24), y: I(284), w: I(282), h: I(40), margin: 0, valign: "top", isTextBox: true, objectName: "Ticket " + inv + " equity" });
    s.addText(sh, { x: I(x + 24), y: I(326), w: I(282), h: I(24), fontSize: F(15), color: nv ? LIGHT_ON_DARK : C.text2, margin: 0, valign: "top", isTextBox: true, objectName: "Ticket " + inv + " shares" });
  });
  bullets(s, ["Raising **up to US$2.0M for 15% equity**, with flexibility for smaller commitments on a **pro-rata basis**.",
    "Every investor pays the same **$1.333 a share**: $11.33M pre-money, $13.33M post-money.",
    "Each US$0.5M buys **3.75%**; several investors can combine to fill the round.",
    "**Equity follows money paid in**: an investor who pays US$1.0M in year 1 gets 7.5%, even if more is committed. More equity is issued only as each further payment is made.",
    "Investor rights on the terms slide apply pro-rata to each investor's stake."], 80, 384, 1040, 220, { size: 17, gap: 4, name: "Flexible investment bullets" });
}

// ---------- 12 Returns ----------
{
  const s = newSlide("CONTENT_DARK", "Investment", "Investor returns", "What 15% could be worth: 2-year or 4-year exit", "Value = multiple × yearly revenue at exit · no further rounds · sources: Crypto Briefing/The Information, Dealroom, Multiples.vc · 12", 42);
  const b = bottom(DARK_RULE);
  const sep = (o = {}) => cell("", { border: [none, none, none, { type: "solid", pt: 0.75, color: "3B4660" }], ...o });
  const grp = (t, sub) => cell([{ text: t.toUpperCase(), options: { bold: true, color: C.accent2, fontSize: F(15), breakLine: true } }, { text: sub, options: { color: HEAD_GREY, fontSize: F(15) } }], { colspan: 3, align: "center", border: b });
  const ch = (t, a = "right") => cell(t, { bold: true, color: HEAD_GREY, fontSize: F(16), align: a, border: b });
  const rows = [
    [cell("", { border: [none, none, none, none] }), grp("2-year exit · end of 2028", "15,000 seats · revenue $3.06M a year"), sep(), grp("4-year exit · end of 2030", "50,000 seats · revenue $10.2M a year")],
    [ch("Mojou will be valued at", "left"), ch("Your 15%"), ch("Money back"), ch("Return"), sep(), ch("Your 15%"), ch("Money back"), ch("Return")],
  ];
  const data = [
    ["Established SaaS", "5× revenue", false, "$2.3M", "1.1×", "+7%/yr", "$7.7M", "3.8×", "+40%/yr"],
    ["Growth SaaS", "8× revenue", false, "$3.7M", "1.8×", "+35%/yr", "$12.2M", "6.1×", "+57%/yr"],
    ["High-growth SaaS", "10× revenue", true, "$4.6M", "2.3×", "+51%/yr", "$15.3M", "7.7×", "+66%/yr"],
    ["AI-enabled SaaS", "15× revenue", true, "$6.9M", "3.4×", "+86%/yr", "$23.0M", "11.5×", "+84%/yr"],
    ["Trending AI SaaS", "20× revenue", true, "$9.2M", "4.6×", "+114%/yr", "$30.6M", "15.3×", "+98%/yr"],
  ];
  const fs = F(16);
  data.forEach(([n, m, ok, a, x1, r1, c, x2, r2]) => {
    const first = [{ text: n, options: { bold: true, color: C.background1 } }, { text: " · " + m, options: { color: PALE } }];
    if (ok) first.push({ text: " ✓", options: { color: C.accent2 } });
    const val = (t) => cell(t, { bold: true, color: C.background1, align: "right", fontSize: fs, border: b });
    const mul = (t) => cell(t, { bold: true, color: C.accent3, align: "right", fontSize: fs, border: b });
    const ret = (t) => cell(t, { color: PALE, align: "right", fontSize: fs, border: b });
    rows.push([cell(first, { fontSize: fs, border: b }), val(a), mul(x1), ret(r1), sep(), val(c), mul(x2), ret(r2)]);
  });
  s.addTable(rows, { x: I(80), y: I(168), w: I(1040), colW: [320, 112, 125, 105, 26, 112, 125, 115].map(I), rowH: [I(46), ...Array(6).fill(I(29))], margin: [1, 8, 1, 8], valign: "middle", objectName: "Returns table" });
  const why = (t, y, name) => {
    s.addText("✓", { x: I(80), y: I(y), w: I(20), h: I(24), fontSize: F(15), color: C.accent2, margin: 0, valign: "top", isTextBox: true, objectName: name + " tick" });
    para(s, t, 104, y, 1016, 70, { size: 15, color: LIGHT_ON_DARK, boldColor: PALE, ls: 1.25, name });
  };
  why("**Mojou is an agentic AI startup for SMEs.** Pulse AI and **200+ AI agents** run sales, invoicing, accounts, stock and HR across 20 integrated apps (select what you need), so a 5-person business works like a 500-person one, at $20 a user.", 432, "Why 1");
  why("**AI software sells at a premium.** Salesforce agreed to buy agentic AI startup Cresta for about $2.7B, roughly 27× its yearly revenue (Nov 2026); AMD paid about 29× revenue for Silo AI. Odoo, the closest all-in-one rival, is valued at $8.1B. Platforms like Salesforce and Odoo are natural buyers for an AI platform already serving the $162B SME market.", 490, "Why 2");
}

// ---------- 12 Terms ----------
{
  const s = newSlide("CONTENT_DARK", "Investment", "Investor protection and terms", "Terms that protect Mojou investors", "Proposed terms for discussion, to be set in the investment agreement · not legal advice · 13");
  const o = { size: 16, gap: 5, color: LIGHT_ON_DARK, boldColor: PALE };
  bullets(s, ["**Money back first** on a sale or closure (1× preference).", "**Tranche 2** ($1.0M) paid at 1,500 paying seats; equity is issued for each tranche as it is paid.", "**Investor director** for a lead investor of US$1.0M or more: one seat on a 3-person board, founders keep two. Investor consent needed for new shares, big loans and selling the company."], 80, 180, 500, 230, { ...o, name: "Terms left" });
  bullets(s, ["**Right to invest** in later rounds to keep their stake.", "**Tag-along** only if JACA sells control (over 50%), paired with **drag-along** so founders can deliver a 100% sale.", "**Founder lock-in:** both founders full-time for 4 years.", "**Stake rises by one-sixth** (15% → 17.5% for the full round) if Mojou has fewer than **15,000 paying seats** at the end of year 3 (2029; plan 27,386)."], 616, 180, 504, 240, { ...o, name: "Terms right" });
  s.addText([{ text: "Open to discuss ", options: { bold: true, color: C.accent3 } }, { text: "for early investors who commit now:", options: { color: LIGHT_ON_DARK } }],
    { x: I(80), y: I(440), w: I(1040), h: I(26), fontSize: F(17), margin: 0, valign: "top", isTextBox: true, objectName: "Open to discuss" });
  bullets(s, ["**Protection if a later round is priced lower** (weighted-average anti-dilution).", "**Option to buy more shares at today's $1.333**, up to a total holding of 20% of Mojou.", "**A shared timeline for a future exit**, reviewed by the board each year."], 80, 470, 1040, 110, { size: 16, gap: 3, color: LIGHT_ON_DARK, boldColor: PALE, name: "Open to discuss points" });
}

// ---------- 13 Close ----------
pres.addSection({ title: "Close" });
{
  const s = pres.addSlide({ masterName: "COVER_DARK", sectionTitle: "Close" });
  s.addText("400M SMEs: World Economic Forum · Mojou.ai · JA Consulting Associates (JACA), Manama, Bahrain · 14", { placeholder: "footer" });
  s.addText([{ text: "“The AI backbone for ", options: { color: C.background1 } }, { text: "400M+ SMEs", options: { color: C.accent4 } }, { text: "\nworldwide.", options: { color: C.background1 } }],
    { x: I(91), y: I(192), w: I(1000), h: I(125), fontSize: F(48), bold: true, fontFace: "Arial", margin: 0, valign: "top", lineSpacingMultiple: 1.05, isTextBox: true, objectName: "Closing quote" });
  s.addText("Built to win, built to be bought, built to last.\nGlobal software leaders will compete to own it.”", { x: I(91), y: I(330), w: I(1000), h: I(100), fontSize: F(32), bold: true, fontFace: "Arial", color: C.accent3, margin: 0, valign: "top", lineSpacingMultiple: 1.1, isTextBox: true, objectName: "Closing line" });
  s.addText("Mojou.ai · 20 integrated apps, select what you need · Raising US$1–2M for 7.5–15% equity", { x: I(91), y: I(462), w: I(1000), h: I(30), fontSize: F(18), color: PALE, margin: 0, isTextBox: true, objectName: "Closing sign-off" });
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  const JSZip = require("jszip");
  const fs = require("fs");
  const zip = await JSZip.loadAsync(fs.readFileSync(OUT), { createFolders: false });
  for (const f of Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))) {
    const x = await zip.file(f).async("string");
    zip.file(f, x.replace(/(<\/a:r>)<a:pPr\b[^>]*?(?:\/>|>.*?<\/a:pPr>)/g, "$1"));
  }
  fs.writeFileSync(OUT, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log("wrote", OUT);
})();
