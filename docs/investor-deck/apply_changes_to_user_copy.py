"""Apply the latest deck changes onto the user's own edited PowerPoint (unpacked in x/)."""
import copy, sys
from lxml import etree

D = sys.argv[1] + "/ppt/slides/"
NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main",
      "p": "http://schemas.openxmlformats.org/presentationml/2006/main"}
A = "{%s}" % NS["a"]
PX = 10160  # EMU per px of the 1200px design grid


def load(n):
    return etree.parse(D + f"slide{n}.xml")


def save(tree, n):
    tree.write(D + f"slide{n}.xml", xml_declaration=True, encoding="UTF-8", standalone=True)


def ts(tree):
    return tree.findall(".//a:t", NS)


def set_t(tree, old, new, count=1):
    hits = [t for t in ts(tree) if t.text == old]
    assert len(hits) == count, (old, len(hits))
    for t in hits:
        t.text = new


def run_of(t):
    return t.getparent()


def split_highlight(tree, contains, before, mid, after, bold=True, color=None):
    hits = [t for t in ts(tree) if t.text and contains in t.text]
    assert len(hits) == 1, (contains, len(hits))
    t = hits[0]; r = run_of(t)
    t.text = before
    r_mid = copy.deepcopy(r); r_after = copy.deepcopy(r)
    r_mid.find("a:t", NS).text = mid
    r_after.find("a:t", NS).text = after
    rpr = r_mid.find("a:rPr", NS)
    if bold:
        rpr.set("b", "1")
    if color:
        for f in rpr.findall("a:solidFill", NS):
            rpr.remove(f)
        sf = etree.SubElement(rpr, A + "solidFill"); c = etree.SubElement(sf, A + "srgbClr"); c.set("val", color)
        rpr.insert(0, sf)
    r.addnext(r_mid); r_mid.addnext(r_after)


def shape(tree, name):
    for el in tree.iter():
        nv = el.find("p:nvSpPr/p:cNvPr", NS)
        if nv is None:
            nv = el.find("p:nvGraphicFramePr/p:cNvPr", NS)
        if nv is not None and nv.get("name") == name:
            return el
    raise KeyError(name)


def xfrm(el):
    x = el.find("p:spPr/a:xfrm", NS)
    return x if x is not None else el.find("p:xfrm", NS)


def table_rows(frame):
    return frame.findall(".//a:tbl/a:tr", NS)


def set_row(tr, texts, bold=None):
    for tc, txt in zip(tr.findall("a:tc", NS), texts):
        ts_ = tc.findall(".//a:t", NS)
        ts_[0].text = txt
        for extra in ts_[1:]:
            run_of(extra).getparent().remove(run_of(extra))
        if bold is not None:
            for rpr in tc.findall(".//a:rPr", NS):
                rpr.set("b", "1" if bold else "0")


def resize_rows(frame, h_px):
    rows = table_rows(frame)
    for tr in rows:
        tr.set("h", str(h_px * PX))
    xfrm(frame).find("a:ext", NS).set("cy", str(h_px * PX * len(rows)))


def max_id(tree):
    return max(int(e.get("id")) for e in tree.iter(A.replace("a/main", "p/main").replace(NS["a"], NS["p"]) + "cNvPr") if e.get("id", "").isdigit())


# ---------- slide 1: cover ----------
t = load(1)
split_highlight(t, "20 integrated business apps and an AI assistant",
                "20 integrated business apps, ", "200+ AI agents",
                " and the Pulse AI assistant: select what you need. One login, one bill, US$20 per user. Built for the GCC, ready for the world.",
                color="4ADE80")
save(t, 1)

# ---------- slide 2: bullet + AI agents banner ----------
t = load(2)
set_t(t, "20 integrated apps and Pulse AI", "20 integrated apps, 200+ AI agents and Pulse AI")
tree = t.getroot().find(".//p:cSld/p:spTree", NS)
nid = max(int(e.get("id")) for e in tree.iter("{%s}cNvPr" % NS["p"])) + 1
banner = f'''<p:sp xmlns:p="{NS['p']}" xmlns:a="{NS['a']}"><p:nvSpPr><p:cNvPr id="{nid}" name="AI agents banner"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
<p:spPr><a:xfrm><a:off x="{80*PX}" y="{552*PX}"/><a:ext cx="{1040*PX}" cy="{46*PX}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 18000"/></a:avLst></a:prstGeom>
<a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:ln></p:spPr>
<p:txBody><a:bodyPr lIns="{20*PX}" tIns="0" rIns="{20*PX}" bIns="0" anchor="ctr"/><a:lstStyle/><a:p>
<a:r><a:rPr lang="en-US" sz="2240" b="1" dirty="0"><a:solidFill><a:srgbClr val="4ADE80"/></a:solidFill></a:rPr><a:t>200+  </a:t></a:r>
<a:r><a:rPr lang="en-US" sz="1280" b="1" dirty="0"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>AI agents</a:t></a:r>
<a:r><a:rPr lang="en-US" sz="1280" dirty="0"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:rPr><a:t> run sales, invoicing, accounts, stock and HR across all 20 apps.</a:t></a:r>
</a:p></p:txBody></p:sp>'''
tree.append(etree.fromstring(banner))
save(t, 2)

# ---------- slide 3 ----------
t = load(3)
set_t(t, "20 integrated apps, select what you need · Available in 5 languages: ", "20 integrated apps · 200+ AI agents · Available in 5 languages: ")
save(t, 3)

# ---------- slide 4 ----------
t = load(4)
txt = [x for x in ts(t) if x.text and x.text.startswith("All 20 integrated apps are built")][0].text
split_highlight(t, "All 20 integrated apps are built", "All 20 integrated apps and ", "200+ AI agents",
                txt[len("All 20 integrated apps"):])
save(t, 4)

# ---------- slide 5 ----------
t = load(5)
set_t(t, "Pulse AI, all apps", "Pulse AI + 200+ AI agents")
save(t, 5)

# ---------- slide 8: financial plan ----------
t = load(8)
fr = shape(t, "Financial plan table")
rows = table_rows(fr)
set_row(rows[3], ["Total cost (incl. support team)", "$1.32M", "$2.45M", "$3.67M", "$5.81M"])
set_row(rows[4], ["Profit / (loss)", "($1.05M)", "($0.51M)", "$0.64M", "$2.05M"])
set_row(rows[5], ["Direct team", "12", "18", "24", "32"])
sup = copy.deepcopy(rows[5]); tot = copy.deepcopy(rows[5])
set_row(sup, ["Support team (call centres, global support)", "5", "15", "27", "50"])
set_row(tot, ["Total team", "17", "33", "51", "82"], bold=True)
rows[5].addnext(sup); sup.addnext(tot)
resize_rows(fr, 32)
ps = shape(t, "Plan summary")
xfrm(ps).find("a:off", NS).set("y", str(470 * PX))
xfrm(ps).find("a:ext", NS).set("cy", str(90 * PX))
[x for x in ts(t) if x.text and x.text.startswith("A 4-year plan")][0].text = (
    "A 4-year plan: seats grow about 5.1% a month after 2028 to reach 50,000 by end of 2030, matching the 4-year exit. "
    "Costs cover the direct team and an outsourced support team for call centres and global support that grows with paying seats. "
    "Partners do most of the selling.")
[x for x in ts(t) if x.text and x.text.startswith("Revenue at $20 per seat")][0].text = (
    "$20 a seat, 85% collected, ex-VAT · direct team ~$60k a person, support ~$18k an agent (1 per 1,000 seats), +5% a year · rounded, not audited · 08")
save(t, 8)

# ---------- slide 9: use of funds ----------
t = load(9)
set_t(t, "$3.53M", "$3.77M", count=2)
set_t(t, "Paid for by $2.21M of revenue and $1.32M of the investment", "Paid for by $2.21M of revenue and $1.56M of the investment")

set_t(t, "$0.68M", "$0.30M+")
lab = [x for x in ts(t) if x.text == "Left at the low point, end of 2028: about 3½ months of costs"][0]
lab.text = "Kept throughout: never below $0.30M (about 3 months of costs); cash flow positive every month from Dec 2028"
run_of(lab).find("a:rPr", NS).set("sz", "1120")
sp = shape(t, "Spend table"); rows = table_rows(sp)
set_row(rows[1], ["Direct team (12 → 18) and running costs", "$2.63M", "70%"])
sup = copy.deepcopy(rows[1]); set_row(sup, ["Support team: call centres, global support", "$0.22M", "6%"])
rows[1].addnext(sup)
set_t(t, "26%", "24%")
resize_rows(sp, 40)
ms = shape(t, "Milestones table"); rows = table_rows(ms)
for tr, vals in zip(rows[1:], [
        ["Tranche 1 ($1.0M) at signing; tranche 2 ($1.0M) at 1,500 paying seats", "Jan / Sep 2027"],
        ["5,000 paying seats", "Dec 2027"],
        ["15,000 paying seats; cash flow positive every month from here", "Dec 2028"],
        ["Profitable year; profits cover all losses by Aug 2030", "2029"],
        ["50,000 paying seats (4-year exit point); $2.0M buy-back possible", "Dec 2030"]]):
    set_row(tr, vals)
save(t, 9)

# ---------- slide 10: deal ----------
t = load(10)
set_t(t, "All into Mojou: $1.7M in 2027, $0.3M in 2028", "$1.0M at signing, $1.0M at 1,500 paying seats")
set_t(t, "The platform is already built, so the money goes into growth, not development.", "The platform is built, so the money goes into growth.")
set_t(t, "The $0.3M second tranche is paid only after ", "The $1.0M second tranche is paid only after ")
set_t(t, "5,000 paying seats", "1,500 paying seats")
save(t, 10)

# ---------- slide 11: flexible investment ----------
t = load(11)
bx = shape(t, "Flexible investment bullets")
paras = bx.findall(".//a:p", NS)
src = [p for p in paras if any(x.text == "3.75%" for x in p.findall(".//a:t", NS))][0]
bold_r = [r for r in src.findall("a:r", NS) if r.find("a:t", NS).text == "3.75%"][0]
plain_r = [r for r in src.findall("a:r", NS) if r.find("a:t", NS).text.startswith("Each")][0]
newp = copy.deepcopy(src)
for r in newp.findall("a:r", NS):
    newp.remove(r)
b = copy.deepcopy(bold_r); b.find("a:t", NS).text = "Equity follows money paid in"
pl = copy.deepcopy(plain_r); pl.find("a:t", NS).text = (
    ": an investor who pays US$1.0M in year 1 gets 7.5%, even if more is committed. More equity is issued only as each further payment is made.")
end = newp.find("a:endParaRPr", NS)
if end is not None:
    end.addprevious(b); end.addprevious(pl)
else:
    newp.append(b); newp.append(pl)
src.addnext(newp)
for rpr in bx.findall(".//a:rPr", NS):
    rpr.set("sz", "1360")
ext = xfrm(bx).find("a:ext", NS); ext.set("cy", str(225 * PX))
xfrm(bx).find("a:off", NS).set("y", str(382 * PX))
save(t, 11)

# ---------- slide 12: returns ----------
t = load(12)
txt = [x for x in ts(t) if x.text and x.text.startswith(" Pulse AI and 200+ AI agents run sales")][0].text
split_highlight(t, " Pulse AI and 200+ AI agents run sales", " Pulse AI and ", "200+ AI agents",
                txt[len(" Pulse AI and 200+ AI agents"):])
save(t, 12)

# ---------- slide 13: terms (user's own copy: tag-along already removed) ----------
t = load(13)
set_t(t, " ($0.3M) paid only after 5,000 paying seats.", " ($1.0M) paid at 1,500 paying seats; equity is issued for each tranche as it is paid.")
set_t(t, "Board seat (investor director):", "Investor director")
set_t(t, " a voice on key decisions such as new shares, big loans and selling the company.",
      " for a lead investor of US$1.0M or more: one seat on a 3-person board, founders keep two. Investor consent needed for new shares, big loans and selling the company.")
set_t(t, " in later rounds to keep 15%..", " in later rounds to keep their stake.")
set_t(t, "Stake rises to 17.5%", "Stake rises by one-sixth")
set_t(t, " if Mojou has fewer than ", " (15% → 17.5% for the full round) if Mojou has fewer than ")
set_t(t, "Protection if a later round is priced lower", "Protection if a later round is priced lower (weighted-average anti-dilution)")
set_t(t, "Option to buy more shares at today's $1.33 not exceeding 20% of Mojou", "Option to buy more shares at today's $1.333, up to a total holding of 20% of Mojou")
set_t(t, "Shared timeline for a future exit.", "Shared timeline for a future exit, reviewed by the board each year")
save(t, 13)
print("done")
