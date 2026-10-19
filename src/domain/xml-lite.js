export const xmlEscape=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);

const ENTITY_MAP = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function parseXml(source) {
  if (typeof source !== "string" || !source.trim()) throw new Error("XML input is empty");
  const document = { name: "#document", attributes: {}, children: [], text: "" };
  const stack = [document];
  const tokens = source.replace(/^\uFEFF/, "").match(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<[^>]+>|[^<]+/g) ?? [];

  for (const token of tokens) {
    if (token.startsWith("<?") || token.startsWith("<!--") || (token.startsWith("<!") && !token.startsWith("<![CDATA["))) continue;
    if (token.startsWith("<![CDATA[")) {
      stack.at(-1).text += token.slice(9, -3);
      continue;
    }
    if (token.startsWith("</")) {
      const name = localName(token.slice(2, -1).trim());
      if (stack.length === 1 || stack.at(-1).name !== name) throw new Error(`Malformed XML: unexpected closing tag ${name}`);
      stack.pop();
      continue;
    }
    if (token.startsWith("<")) {
      const selfClosing = /\/\s*>$/.test(token);
      const body = token.slice(1, selfClosing ? token.lastIndexOf("/") : -1).trim();
      const nameMatch = body.match(/^([^\s/>]+)/);
      if (!nameMatch) throw new Error("Malformed XML tag");
      const node = { name: localName(nameMatch[1]), attributes: parseAttributes(body.slice(nameMatch[0].length)), children: [], text: "" };
      stack.at(-1).children.push(node);
      if (!selfClosing) stack.push(node);
      continue;
    }
    if (token.trim()) stack.at(-1).text += decodeXml(token.trim());
  }

  if (stack.length !== 1) throw new Error(`Malformed XML: unclosed tag ${stack.at(-1).name}`);
  if (document.children.length !== 1) throw new Error("Malformed XML: expected one root element");
  return document.children[0];
}

export function child(node, name) {
  return node?.children?.find((item) => item.name === name) ?? null;
}

export function children(node, name) {
  return node?.children?.filter((item) => item.name === name) ?? [];
}

export function descendants(node, name) {
  const result = [];
  for (const item of node?.children ?? []) {
    if (item.name === name) result.push(item);
    result.push(...descendants(item, name));
  }
  return result;
}

function parseAttributes(source) {
  const attributes = {};
  const pattern = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = pattern.exec(source))) attributes[localName(match[1])] = decodeXml(match[3] ?? match[4] ?? "");
  return attributes;
}

function decodeXml(value) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity) => {
    if (entity[0] === "#") return String.fromCodePoint(entity[1].toLowerCase() === "x" ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10));
    return ENTITY_MAP[entity.toLowerCase()] ?? _;
  });
}

function localName(value) {
  return value.includes(":") ? value.slice(value.indexOf(":") + 1) : value;
}
