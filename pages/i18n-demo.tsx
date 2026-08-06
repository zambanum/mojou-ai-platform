import { useState } from "react";

import arCommon from "../public/locales/ar/common.json";
import arLinks from "../public/locales/ar/links.json";
import arTooltips from "../public/locales/ar/tooltips.json";
import deCommon from "../public/locales/de/common.json";
import deLinks from "../public/locales/de/links.json";
import deTooltips from "../public/locales/de/tooltips.json";
import enCommon from "../public/locales/en/common.json";
import enLinks from "../public/locales/en/links.json";
import enTooltips from "../public/locales/en/tooltips.json";
import esCommon from "../public/locales/es/common.json";
import esLinks from "../public/locales/es/links.json";
import esTooltips from "../public/locales/es/tooltips.json";
import frCommon from "../public/locales/fr/common.json";
import frLinks from "../public/locales/fr/links.json";
import frTooltips from "../public/locales/fr/tooltips.json";
import ruCommon from "../public/locales/ru/common.json";
import ruLinks from "../public/locales/ru/links.json";
import ruTooltips from "../public/locales/ru/tooltips.json";

type Namespace = Record<string, unknown>;

const LOCALES = {
  en: { label: "English", flag: "🇬🇧", dir: "ltr", common: enCommon, links: enLinks, tooltips: enTooltips },
  ar: { label: "العربية", flag: "🇸🇦", dir: "rtl", common: arCommon, links: arLinks, tooltips: arTooltips },
  de: { label: "Deutsch", flag: "🇩🇪", dir: "ltr", common: deCommon, links: deLinks, tooltips: deTooltips },
  es: { label: "Español", flag: "🇪🇸", dir: "ltr", common: esCommon, links: esLinks, tooltips: esTooltips },
  fr: { label: "Français", flag: "🇫🇷", dir: "ltr", common: frCommon, links: frLinks, tooltips: frTooltips },
  ru: { label: "Русский", flag: "🇷🇺", dir: "ltr", common: ruCommon, links: ruLinks, tooltips: ruTooltips },
} as const;

type LocaleCode = keyof typeof LOCALES;

function flatten(obj: Namespace, prefix = ""): [string, string][] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "object" && value !== null) {
      return flatten(value as Namespace, fullKey);
    }
    return [[fullKey, String(value)]];
  });
}

function NamespaceTable({ title, en, translated }: { title: string; en: Namespace; translated: Namespace }) {
  const enRows = flatten(en);
  const translatedMap = new Map(flatten(translated));

  return (
    <section style={{ marginBottom: "2.5rem" }}>
      <h2 style={{ fontSize: "1.1rem", marginBottom: "0.75rem" }}>{title}</h2>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
        <thead>
          <tr style={{ textAlign: "start", borderBottom: "2px solid #ddd" }}>
            <th style={{ padding: "0.5rem", width: "35%" }}>Key</th>
            <th style={{ padding: "0.5rem", width: "32.5%" }}>English (reference)</th>
            <th style={{ padding: "0.5rem", width: "32.5%" }}>Translated</th>
          </tr>
        </thead>
        <tbody>
          {enRows.map(([key, enValue]) => {
            const translatedValue = translatedMap.get(key);
            const missing = translatedValue === undefined;
            return (
              <tr key={key} style={{ borderBottom: "1px solid #eee" }}>
                <td style={{ padding: "0.5rem", fontFamily: "monospace", color: "#666" }}>{key}</td>
                <td style={{ padding: "0.5rem" }}>{enValue}</td>
                <td style={{ padding: "0.5rem", color: missing ? "#c0392b" : undefined }}>
                  {missing ? "MISSING" : translatedValue}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export default function I18nDemo() {
  const [locale, setLocale] = useState<LocaleCode>("en");
  const current = LOCALES[locale];

  return (
    <main
      dir={current.dir}
      style={{
        padding: "2rem",
        fontFamily: "system-ui",
        maxWidth: "900px",
        margin: "0 auto",
      }}
    >
      <h1 style={{ marginBottom: "0.25rem" }}>i18n Translation Demo</h1>
      <p style={{ color: "#666", marginBottom: "1.5rem" }}>
        Renders the locale JSON files from <code>public/locales</code> directly (no backend, no tenant data) so
        translations can be reviewed per language.
      </p>

      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "2rem" }}>
        {(Object.keys(LOCALES) as LocaleCode[]).map((code) => (
          <button
            key={code}
            onClick={() => setLocale(code)}
            style={{
              padding: "0.5rem 1rem",
              borderRadius: "6px",
              border: code === locale ? "2px solid #333" : "1px solid #ccc",
              background: code === locale ? "#f0f0f0" : "#fff",
              cursor: "pointer",
              fontWeight: code === locale ? 600 : 400,
            }}
          >
            {LOCALES[code].flag} {LOCALES[code].label}
          </button>
        ))}
      </div>

      <NamespaceTable title="common.json" en={enCommon} translated={current.common} />
      <NamespaceTable title="links.json" en={enLinks} translated={current.links} />
      <NamespaceTable title="tooltips.json" en={enTooltips} translated={current.tooltips} />
    </main>
  );
}
