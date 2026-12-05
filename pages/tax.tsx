import { useMemo, useState } from "react";
import { calculateTax, listJurisdictions, TaxEngineError, type SupplyCategory, type TaxCalculationResult } from "../src/lib/tax";

const CATEGORIES: SupplyCategory[] = [
  "digital_services", "services", "goods", "food", "books", "medicine", "medical_services", "education",
  "financial_services", "passenger_transport", "accommodation", "restaurant", "construction",
];

const box: React.CSSProperties = { border: "1px solid #e2e2e2", borderRadius: 8, padding: 16, background: "#fff" };
const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 13, color: "#444" };
const input: React.CSSProperties = { padding: "6px 8px", border: "1px solid #ccc", borderRadius: 6, fontSize: 14 };

export default function TaxPage() {
  const all = useMemo(() => [...listJurisdictions()].sort((a, b) => a.name.localeCompare(b.name)), []);
  const [seller, setSeller] = useState("GB");
  const [sellerRegion, setSellerRegion] = useState("");
  const [buyer, setBuyer] = useState("GB");
  const [buyerRegion, setBuyerRegion] = useState("");
  const [b2b, setB2b] = useState(false);
  const [buyerTaxId, setBuyerTaxId] = useState("");
  const [category, setCategory] = useState<SupplyCategory>("digital_services");
  const [amount, setAmount] = useState(100);
  const [inclusive, setInclusive] = useState(false);
  const [registeredInBuyer, setRegisteredInBuyer] = useState(false);
  const [filter, setFilter] = useState("");

  const sellerJ = all.find((j) => j.country === seller);
  const buyerJ = all.find((j) => j.country === buyer);
  const currency = sellerJ?.currency ?? "USD";

  let result: TaxCalculationResult | undefined;
  let error: string | undefined;
  try {
    result = calculateTax({
      seller: {
        country: seller,
        region: sellerRegion || undefined,
        registrations: registeredInBuyer ? [{ country: buyer, region: buyerRegion || undefined }] : [],
        euOss: registeredInBuyer && sellerJ?.eu,
      },
      buyer: { country: buyer, region: buyerRegion || undefined, isBusiness: b2b, taxId: b2b ? buyerTaxId || undefined : undefined },
      currency,
      pricesIncludeTax: inclusive,
      lines: [{ description: category, quantity: 1, unitPrice: Number(amount) || 0, category }],
    });
  } catch (e) {
    error = e instanceof TaxEngineError ? e.message : String(e);
  }

  const fmt = (v: number) => new Intl.NumberFormat("en", { style: "currency", currency: result?.currency ?? currency }).format(v);
  const regionSelect = (j: typeof sellerJ, value: string, set: (v: string) => void) =>
    j?.subdivisions?.length ? (
      <select style={input} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">— region —</option>
        {j.subdivisions.map((s) => (
          <option key={s.code} value={s.code}>{s.name}</option>
        ))}
      </select>
    ) : j?.subdivisionMode === "in_gst" ? (
      <input style={input} placeholder="State code (e.g. MH)" value={value} onChange={(e) => set(e.target.value.toUpperCase())} />
    ) : null;

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", background: "#f6f7f9", minHeight: "100vh", padding: 24 }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", display: "grid", gap: 16 }}>
        <header>
          <h1 style={{ margin: 0 }}>Mojou tax engine</h1>
          <p style={{ color: "#555", margin: "4px 0 0" }}>
            {all.length} countries · VAT / GST / sales tax · place-of-supply rules · e-invoicing obligations
          </p>
        </header>

        <section style={{ ...box, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <label style={label}>Seller country
            <select style={input} value={seller} onChange={(e) => { setSeller(e.target.value); setSellerRegion(""); }}>
              {all.map((j) => <option key={j.country} value={j.country}>{j.name}</option>)}
            </select>
            {regionSelect(sellerJ, sellerRegion, setSellerRegion)}
          </label>
          <label style={label}>Customer country
            <select style={input} value={buyer} onChange={(e) => { setBuyer(e.target.value); setBuyerRegion(""); }}>
              {all.map((j) => <option key={j.country} value={j.country}>{j.name}</option>)}
            </select>
            {regionSelect(buyerJ, buyerRegion, setBuyerRegion)}
          </label>
          <label style={label}>What is sold
            <select style={input} value={category} onChange={(e) => setCategory(e.target.value as SupplyCategory)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}
            </select>
          </label>
          <label style={label}>Amount ({currency})
            <input style={input} type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
          </label>
          <label style={{ ...label, flexDirection: "row", alignItems: "center" }}>
            <input type="checkbox" checked={b2b} onChange={(e) => setB2b(e.target.checked)} /> Business customer (B2B)
          </label>
          {b2b && (
            <label style={label}>Customer tax ID
              <input style={input} value={buyerTaxId} onChange={(e) => setBuyerTaxId(e.target.value)} placeholder="e.g. FR12345678901" />
            </label>
          )}
          <label style={{ ...label, flexDirection: "row", alignItems: "center" }}>
            <input type="checkbox" checked={inclusive} onChange={(e) => setInclusive(e.target.checked)} /> Price includes tax
          </label>
          {seller !== buyer || buyerJ?.subdivisionMode === "us_sales_tax" ? (
            <label style={{ ...label, flexDirection: "row", alignItems: "center" }}>
              <input type="checkbox" checked={registeredInBuyer} onChange={(e) => setRegisteredInBuyer(e.target.checked)} /> Seller registered in customer's country/state
            </label>
          ) : null}
        </section>

        {error && <section style={{ ...box, borderColor: "#e5a3a3", color: "#8a1c1c" }}>{error}</section>}

        {result && (
          <section style={{ ...box, display: "grid", gap: 12 }}>
            <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
              <Stat label="Net" value={fmt(result.subtotal)} />
              <Stat label={`Tax (${result.taxName})`} value={fmt(result.totalTax)} />
              <Stat label="Total" value={fmt(result.total)} />
              <Stat label="Place of supply" value={`${result.placeOfSupply}${result.placeOfSupplyRegion ? "-" + result.placeOfSupplyRegion : ""}`} />
              <Stat label="Treatment" value={result.lines[0].treatment.replace(/_/g, " ")} />
            </div>
            <table style={{ borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "#666" }}><th>Component</th><th>Jurisdiction</th><th>Rate</th><th style={{ textAlign: "right" }}>Amount</th></tr>
              </thead>
              <tbody>
                {result.lines[0].components.length === 0 && <tr><td colSpan={4} style={{ color: "#666" }}>No tax charged</td></tr>}
                {result.lines[0].components.map((c) => (
                  <tr key={c.code + c.jurisdiction}><td>{c.name}</td><td>{c.jurisdiction}</td><td>{c.rate}%</td><td style={{ textAlign: "right" }}>{fmt(c.amount)}</td></tr>
                ))}
              </tbody>
            </table>
            {result.legalNotes.map((n) => <p key={n} style={{ margin: 0, fontSize: 13 }}>📄 {n}</p>)}
            {result.warnings.map((w) => <p key={w} style={{ margin: 0, fontSize: 13, color: "#8a5a00" }}>⚠ {w}</p>)}
            <p style={{ margin: 0, fontSize: 13 }}>
              <strong>E-invoicing ({sellerJ?.name}):</strong> {result.einvoice.model === "none" ? "no mandate" : result.einvoice.model.replace(/_/g, " ")}
              {result.einvoice.authority ? ` · ${result.einvoice.authority}` : ""} · connector: <code>{result.einvoice.adapter}</code>
              {result.einvoice.note ? ` · ${result.einvoice.note}` : ""}
            </p>
          </section>
        )}

        <section style={box}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>Country coverage</h2>
            <input style={input} placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, marginTop: 8 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "#666" }}><th>Country</th><th>Tax</th><th>Standard</th><th>Other rates</th><th>E-invoicing</th><th>Connector</th></tr>
            </thead>
            <tbody>
              {all
                .filter((j) => !filter || `${j.name} ${j.country} ${j.taxName} ${j.einvoice.authority ?? ""}`.toLowerCase().includes(filter.toLowerCase()))
                .map((j) => (
                  <tr key={j.country} style={{ borderTop: "1px solid #eee" }}>
                    <td>{j.name} <span style={{ color: "#999" }}>{j.country}</span></td>
                    <td>{j.taxName}</td>
                    <td>{j.noIndirectTax ? "—" : j.subdivisionMode === "us_sales_tax" ? "state" : `${j.rates.standard}%`}</td>
                    <td>{Object.entries(j.rates).filter(([b, r]) => !["standard", "zero", "exempt"].includes(b) && r).map(([, r]) => `${r}%`).join(", ")}</td>
                    <td>{j.einvoice.model === "none" ? "—" : `${j.einvoice.model.replace(/_/g, " ")}${j.einvoice.authority ? " · " + j.einvoice.authority : ""}`}</td>
                    <td><code>{j.einvoice.adapter}</code></td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: "#666" }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 600 }}>{value}</div>
    </div>
  );
}
