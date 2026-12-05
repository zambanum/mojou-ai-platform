/**
 * Tiny deterministic XML builder.
 *
 * Output is compact (no indentation), attributes keep insertion order, empty
 * elements are written as start/end pairs and text is escaped the way XML
 * Canonicalization (C14N) does. That keeps hashes computed over our own
 * serialisation equal to hashes over the canonical form.
 */

export type XmlChild = XmlNode | string | number | null | undefined | false;

export interface XmlNode {
  name: string;
  attrs?: Record<string, string | number | undefined>;
  children?: XmlChild[];
}

export function el(name: string, attrsOrChildren?: Record<string, string | number | undefined> | XmlChild[] | XmlChild, ...rest: XmlChild[]): XmlNode {
  if (attrsOrChildren && typeof attrsOrChildren === "object" && !Array.isArray(attrsOrChildren) && !("children" in attrsOrChildren)) {
    // Nodes built by el() always carry `children`; plain objects are attributes (which may include a `name` attribute).
    return { name, attrs: attrsOrChildren as Record<string, string | number | undefined>, children: rest };
  }
  const first = Array.isArray(attrsOrChildren) ? attrsOrChildren : [attrsOrChildren as XmlChild];
  return { name, children: [...first, ...rest] };
}

export function escapeText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#xD;");
}

export function escapeAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;")
    .replace(/\t/g, "&#x9;")
    .replace(/\n/g, "&#xA;")
    .replace(/\r/g, "&#xD;");
}

export function serialize(node: XmlChild): string {
  if (node === null || node === undefined || node === false) return "";
  if (typeof node === "string" || typeof node === "number") return escapeText(String(node));
  // C14N order: default namespace, prefixed namespaces by prefix, then (unqualified) attributes by name.
  const rank = (k: string) => (k === "xmlns" ? "0" : k.startsWith("xmlns:") ? `1${k}` : `2${k}`);
  const attrs = Object.entries(node.attrs ?? {})
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0))
    .map(([k, v]) => ` ${k}="${escapeAttr(String(v))}"`)
    .join("");
  const inner = (node.children ?? []).map(serialize).join("");
  return `<${node.name}${attrs}>${inner}</${node.name}>`;
}

export function xmlDocument(root: XmlNode): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${serialize(root)}`;
}

/** Shorthand: element only if value present. */
export function opt(name: string, value: string | number | undefined | null, attrs?: Record<string, string | number | undefined>): XmlNode | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return attrs ? el(name, attrs, value) : el(name, value);
}
