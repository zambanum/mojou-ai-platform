# Mojou global tax engine and e-invoicing

Mojou calculates indirect taxes automatically for 157 countries and sends e-invoices to the tax authorities that require them. This document covers how it works, how each country is connected, and how to operate it.

## 1. What it does

For every invoice, quote, shop order or subscription charge, `calculateTax()` works out:

| Step | What happens |
|---|---|
| Place of supply | Domestic sale, EU intra-community (B2B reverse charge or B2C under OSS), export of goods (zero-rated), cross-border B2B services (outside scope or zero-rated, with the customer reverse-charging), B2C digital services (taxed in the customer's country where that country requires it), domestic reverse charge (e.g. UK CIS). |
| Registration / nexus | Tax is only charged where the seller is registered: home country, EU OSS, foreign VAT/GST registrations, and US states with nexus. Where tax would be due but the seller is not registered, no tax is charged and a warning tells the admin to register. |
| Rate | The rate band for the product category (standard, reduced, zero, exempt ...) in that country, then any runtime override. |
| Components | Single VAT/GST, or the country's split: India CGST+SGST (intra-state) / IGST (inter-state); Canada GST + PST/QST or HST by province; US state sales tax; Pakistan federal sales tax on goods and provincial sales tax on services; Malaysia sales tax vs. service tax; extra levies (Ghana NHIL/GETFund, Pakistan further tax for unregistered buyers, Congo CAC). |
| Amounts | Tax-exclusive or tax-inclusive prices, currency-correct rounding (0 decimals for JPY/KRW/IDR..., 3 for BHD/KWD/OMR/JOD), EN 16931 per-rate rounding at invoice level (line level where the country requires it, e.g. KSA). |
| Output | Line breakdown, per-rate summary, totals, legal notes to print (reverse charge, export, exemption wording), warnings, and the e-invoicing obligation for the seller's country. |

The engine is a pure function (`src/lib/tax/engine.ts`). It runs in the browser (live totals while typing an invoice), on the server (the source of truth when an invoice is issued), and in tests.

### Coverage

* **157 countries**: EU-27, the rest of Europe including the UK, GCC and the Middle East, South Asia (Pakistan, India, Bangladesh, Sri Lanka ...), East and South-East Asia, Oceania, the Americas, and 42 African countries. The full table is at `/tax` in the app and at `GET /api/tax/jurisdictions`.
* **Not served**: CU, IR, KP, SY, RU, BY (sanctions). The engine refuses them.
* **Countries with no general sales tax/VAT** (Qatar, Kuwait, Hong Kong, Macau, Brunei) return 0 tax with an "out of scope" treatment.

Main rates included (as of 1 Dec 2026, `reviewedAt` on every entry): UK 20/5/0, Germany 19/7, France 20/10/5.5/2.1, Finland 25.5/13.5/10, Romania 21/11, Estonia 24, Saudi Arabia 15, UAE 5, Bahrain 10, Oman 5, Pakistan 18 (+ provincial 15–16% on services, +4% further tax), India 5/18/40 (GST 2.0), Kazakhstan 16, Switzerland 8.1, Singapore 9, Japan 10/8, Australia 10, New Zealand 15, Canada 5 + provinces, Mexico 16, Brazil (approximate, see limitations).

## 2. E-invoicing: how invoices reach ZATCA, FBR and other authorities

Every country gets one of three outcomes:

| Mojou connection | Countries | What Mojou does |
|---|---|---|
| **Built into Mojou** | Saudi Arabia (ZATCA), Pakistan (FBR Digital Invoicing and FBR POS), India (IRP), Peppol countries (Belgium, Germany, Australia, New Zealand, Singapore, Japan, UAE ...) | Mojou builds the national format, signs it where required, submits it, and stores the authority's response (clearance, IRN, FBR number, QR code). |
| **Via an e-invoicing provider** | Clearance and reporting countries without a built-in connection: Italy (SDI), Poland (KSeF), Romania (e-Factura), France (PA/PDP), Spain, Greece, Hungary, Croatia, Türkiye, Egypt, Mexico, Colombia, Chile, Peru, Brazil, Malaysia, Vietnam, Indonesia, China, Korea, Taiwan, Kenya, Nigeria, Uganda, Zambia and the rest flagged `aggregator` | Mojou sends its standard invoice (canonical JSON plus Peppol UBL) to a global e-invoicing provider the org chooses (for example Avalara, Sovos, Pagero, Fonoa or Storecove). The provider converts it to the national format, submits it, and returns the reference and QR. One integration covers all these countries. |
| **No mandate** | UK (VAT returns through MTD instead), US, Canada, Switzerland, Norway, South Africa and others | A normal PDF invoice. Nothing to submit. |

To move a country from "provider" to "built in" later, add one adapter file in `src/lib/einvoice/adapters/` and point the jurisdiction's `einvoice.adapter` at it. No other code changes.

### Reliable delivery: the outbox

1. **On issue** (`POST /api/einvoice/issue`): the server recomputes tax (it never trusts totals sent by the browser), builds the national document and stores it in `einvoice_submissions`. For ZATCA it also signs the invoice and chains it (ICV counter and previous invoice hash) at this point, as the law requires. For clearance countries it submits straight away, so the cleared invoice and QR can go to the customer.
2. **Every minute** (`POST /api/einvoice/process`, called by a scheduler with `CRON_SECRET`), the worker submits queued rows, polls rows the provider is still processing, and retries network and server errors with exponential backoff (up to 10 attempts, then `failed`). Rows close to a legal deadline (ZATCA simplified invoices must be reported within 24 hours) are reported in the worker output.
3. **Status** is copied onto the source invoice (`einvoice_status`, `einvoice_reference`, `einvoice_qr`) by a database trigger, ready to show in the UI and print on the PDF.

Rejected invoices are final: fix the data and issue a credit note plus a new invoice, as the authorities require.

## 3. Country set-up

Each org connects a country by adding a row to `einvoice_connections` (there is no settings screen for this yet). Secrets go into Supabase Vault and only their ids are stored on the connection (`secret_ids`); the server reads them through `get_einvoice_secrets()`, which only the service role can call.

### Saudi Arabia (ZATCA FATOORA)

* **Phase 1** (no keys configured): Mojou generates the KSA UBL XML and the TLV QR code (seller name, VAT number, timestamp, total, VAT).
* **Phase 2** (keys configured): Mojou signs each invoice with ECDSA secp256k1 (XAdES), adds QR tags 6–9, chains invoices, and submits them. Standard (B2B) invoices go to clearance; simplified (B2C) invoices go to reporting.

Onboarding of an EGS unit (once per org or branch):

```bash
openssl ecparam -name secp256k1 -genkey -noout -out key.pem
openssl req -new -sha256 -key key.pem -config zatca-csr.cnf -out csr.pem
```

`zatca-csr.cnf`:

```ini
oid_section = OIDs
[OIDs]
certificateTemplateName = 1.3.6.1.4.1.311.20.2
[req]
prompt = no
default_md = sha256
req_extensions = v3_req
distinguished_name = dn
[dn]
C = SA
OU = <branch name>
O = <legal name>
CN = <EGS unit name>
[v3_req]
basicConstraints = CA:FALSE
keyUsage = digitalSignature, nonRepudiation, keyEncipherment
# TSTZATCA-Code-Signing (sandbox) | PREZATCA-Code-Signing (simulation) | ZATCA-Code-Signing (production)
certificateTemplateName = ASN1:PRINTABLESTRING:ZATCA-Code-Signing
subjectAltName = dirName:alt_names
[alt_names]
SN = 1-Mojou|2-1.0|3-<egs-uuid>
UID = <15-digit VAT number>
title = 1100
registeredAddress = <short address>
businessCategory = <industry>
```

1. Get an OTP from the FATOORA portal and `POST /compliance` with the base64 CSR. This returns the compliance CSID (`binarySecurityToken`, `secret`).
2. Set the connection's `config.mode = "compliance"` and issue the required test invoices (standard and simplified invoice, credit note and debit note). ZATCA validates the hash and signature at this step.
3. `POST /production/csids` with the compliance request id. Store `privateKey` (key.pem), `certificate` (base64 of the decoded token), `binarySecurityToken` and `secret` as Vault secrets. Remove `mode` and set `environment` to `production`.

Invoices in currencies other than SAR must be converted to SAR before issue.

### Pakistan (FBR)

* **Digital Invoicing** (`fbr_di`, the default): secret `token` (the FBR DI security token issued through IRIS); `environment` `sandbox` or `production`; in sandbox, `config.scenarioId` (for example `SN001`). Mojou sends each invoice and stores the FBR invoice number. **The PDF must show the FBR invoice number as a QR code together with the FBR Digital Invoicing logo.**
* **POS** (`fbr_pos`, Tier-1 retailers): `config.posId`; either a `token` for the cloud endpoint or `config.useLocalFiscalComponent: true` to send to the FBR IMS fiscal component on `localhost:8524`.
* Set the province (PB, SD, KP, BA, IS) on the org and the customers: services are taxed by the provinces (PRA, SRB, KPRA, BRA). Store HS / PCT codes in `itemCode`.

### India (IRP)

Secrets: `clientId`, `clientSecret`, `userName`, `password`, `irpPublicKey` (PEM). Sandbox is the default; production needs `config.baseUrl` (the NIC IRP or the GSP URL). Mojou registers the invoice and stores the IRN, acknowledgement number, signed invoice and signed QR code. Store HSN/SAC codes in `itemCode` and use ISO state codes (MH, KA, ...) or GSTINs for regions.

### Peppol countries

Config `apiUrl` (your access point's send endpoint), `requestStyle` (`envelope` sends JSON, `raw` sends the UBL body with `X-Peppol-*` headers), optional `authHeader` and `authScheme`; secret `apiKey`. Seller and customers need a Peppol participant id (for example `0208:0123456789` for Belgium or `0151:<ABN>` for Australia), stored in `customers.peppol_id`.

### Provider countries (aggregator)

Config `apiUrl` and optional `countryProfile`; secret `apiKey`. Mojou posts `{ country, environment, countryProfile, document, ubl }` with `Idempotency-Key: <invoice uuid>` and expects `{ status, authorityReference, qrCode, document, messages }`. Statuses are normalised (`cleared`, `reported` and `valid` mean accepted; `processing` means pending). If a provider's API has a different contract, add a small mapping in `adapters/generic.ts`.

### United Kingdom (MTD)

No invoice clearance. `computeVatReturn()` builds the nine-box return from Mojou sales and purchases, and `submitVatReturn()` / `getVatObligations()` call HMRC with the user's OAuth token plus the mandatory fraud-prevention headers. VAT numbers can be checked online with `checkUkVat()` (HMRC) and EU numbers with `checkEuVat()` (VIES) before a reverse charge is applied.

## 4. Operating the engine

* **Registrations** (`tax_registrations`): add every place an org is registered: its home country, EU OSS, foreign VAT/GST registrations for digital services (for example AU, NO, CH, SA, SG), and US states once nexus is reached. Without a registration, Mojou charges nothing there and shows a warning.
* **Rate changes**: insert a row in `tax_rate_overrides` (country, optional region, band or category, rate, valid dates). Platform-wide rows (`org_id` null) are written with the service role; orgs can override for themselves. This takes effect immediately, with no deploy. Then update `jurisdictions.ts` and its `reviewedAt` in the next release.
* **US local rates**: the table holds state base rates. Add combined state and local rates as overrides per state, or connect a rate provider for ZIP-level precision.
* **Review**: check `jurisdictions.ts` at least each quarter and after every budget or finance act (January and July are the usual change dates). The tests in `src/lib/tax/__tests__` include rate checks for recent changes.
* **Audit**: every result carries `engineVersion` and `ratesReviewedAt`. Store the full result in `tax_calculation` on the invoice so past invoices can always be explained.

## 5. Known limitations

* **Brazil** is approximate (ICMS 18% on goods, ISS 5% on services). Use a Brazil provider for production.
* **US** includes state rates only. Local rates need overrides or a provider, and product taxability beyond SaaS/goods is not modelled.
* **ZATCA Phase 2**: hashing and signing follow the published specification, and the signature verifies in the tests, but the canonicalisation of the signed properties must be confirmed against ZATCA's compliance API during onboarding (step 2 above) before going live.
* **Withholding taxes and income taxes** are out of scope. This engine covers taxes on sales (VAT, GST, sales and consumption taxes and levies).
* Rates are maintained data, not legal advice. A local adviser should confirm each country before Mojou bills there in production.

## 6. Code map

| Path | Purpose |
|---|---|
| `src/lib/tax/jurisdictions.ts` | Country data: rates, category bands, subdivisions, levies, e-invoicing regime |
| `src/lib/tax/engine.ts` | `calculateTax()` |
| `src/lib/tax/overrides.ts` | Runtime rate overrides |
| `src/lib/tax/validators.ts` | Tax ID format checks, VIES and HMRC lookups |
| `src/lib/tax/uk-mtd.ts` | UK VAT return and HMRC MTD client |
| `src/lib/einvoice/ubl.ts` | UBL 2.1 / Peppol BIS 3.0 generator |
| `src/lib/einvoice/adapters/*` | ZATCA, FBR, IRP, Peppol, aggregator, no-mandate |
| `src/lib/einvoice/outbox.ts` | Issue, submit, retry, deadlines |
| `src/lib/einvoice/supabase-store.ts` | Outbox storage on Supabase |
| `supabase/migrations/20261205000000_global_tax_engine.sql` | Tables, RLS, chain and claim functions, Vault access |
| `pages/api/tax/*`, `pages/api/einvoice/*` | HTTP API |
| `pages/tax.tsx` | Calculator and coverage table |
