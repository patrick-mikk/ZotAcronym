/**
 * A small XML scanner that records the exact character offsets of every
 * element, so the generator can splice edits into a style without
 * reformatting anything else. Well-formedness is checked separately with a
 * real parser (see `assertWellFormed`).
 */

import { DOMParser } from "@xmldom/xmldom";

/**
 * @typedef {object} XmlElement
 * @property {string} name Tag name.
 * @property {Map<string, string>} attributes Attribute values, unescaped
 *   only for the predefined entities.
 * @property {number} start Offset of `<`.
 * @property {number} startTagEnd Offset just after the start tag's `>`.
 * @property {number} endTagStart Offset of `</`, or `startTagEnd` when the
 *   element is self-closing.
 * @property {number} end Offset just after the element.
 * @property {boolean} selfClosing
 * @property {XmlElement | null} parent
 * @property {XmlElement[]} children
 */

/**
 * @typedef {object} XmlDocument
 * @property {XmlElement} root
 * @property {number} declarationEnd Offset just after `<?xml ...?>`, or 0.
 * @property {Array<[number, number]>} whitespaceText Ranges of text nodes
 *   that hold only whitespace.
 */

const NAME = /[A-Za-z_:][-\w.:]*/y;
const ATTRIBUTE = /\s+([A-Za-z_:][-\w.:]*)\s*=\s*("([^"]*)"|'([^']*)')/y;
const ENTITIES = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

/** @param {string} value */
function unescape(value) {
  return value.replace(/&(lt|gt|amp|quot|apos);/g, (_, name) => ENTITIES[name]);
}

/**
 * @param {string} xml
 * @param {number} offset
 * @param {string} message
 */
function fail(xml, offset, message) {
  const line = xml.slice(0, offset).split("\n").length;
  throw new Error(`${message} at line ${line}`);
}

/**
 * Scan a document into an element tree with offsets.
 *
 * @param {string} xml
 * @returns {XmlDocument}
 */
export function scan(xml) {
  /** @type {XmlElement | null} */
  let root = null;
  /** @type {XmlElement[]} */
  const stack = [];
  /** @type {Array<[number, number]>} */
  const whitespaceText = [];
  let declarationEnd = 0;
  let pos = 0;

  while (pos < xml.length) {
    const lt = xml.indexOf("<", pos);
    const textEnd = lt === -1 ? xml.length : lt;
    if (textEnd > pos && /^\s*$/.test(xml.slice(pos, textEnd))) {
      whitespaceText.push([pos, textEnd]);
    }
    if (lt === -1) {
      break;
    }
    pos = lt;

    if (xml.startsWith("<!--", pos)) {
      const close = xml.indexOf("-->", pos + 4);
      if (close === -1) fail(xml, pos, "Unclosed comment");
      pos = close + 3;
    } else if (xml.startsWith("<![CDATA[", pos)) {
      const close = xml.indexOf("]]>", pos);
      if (close === -1) fail(xml, pos, "Unclosed CDATA section");
      pos = close + 3;
    } else if (xml.startsWith("<?", pos)) {
      const close = xml.indexOf("?>", pos);
      if (close === -1) fail(xml, pos, "Unclosed processing instruction");
      if (pos === 0 && xml.startsWith("<?xml", pos)) {
        declarationEnd = close + 2;
      }
      pos = close + 2;
    } else if (xml.startsWith("<!", pos)) {
      // CSL never uses a DOCTYPE, and its internal subset could define
      // entities that would make our offsets meaningless.
      fail(xml, pos, "Unsupported markup declaration");
    } else if (xml.startsWith("</", pos)) {
      NAME.lastIndex = pos + 2;
      const match = NAME.exec(xml);
      const element = stack.pop();
      if (!match || !element || match[0] !== element.name) {
        fail(xml, pos, "Mismatched end tag");
      }
      const close = xml.indexOf(">", NAME.lastIndex);
      if (!/^\s*$/.test(xml.slice(NAME.lastIndex, close))) {
        fail(xml, pos, "Malformed end tag");
      }
      element.endTagStart = pos;
      element.end = close + 1;
      pos = close + 1;
    } else {
      NAME.lastIndex = pos + 1;
      const match = NAME.exec(xml);
      if (!match) fail(xml, pos, "Malformed start tag");
      /** @type {Map<string, string>} */
      const attributes = new Map();
      let cursor = NAME.lastIndex;
      for (;;) {
        ATTRIBUTE.lastIndex = cursor;
        const attribute = ATTRIBUTE.exec(xml);
        if (!attribute) break;
        if (attributes.has(attribute[1])) {
          fail(xml, pos, `Duplicate attribute ${attribute[1]}`);
        }
        attributes.set(attribute[1], unescape(attribute[3] ?? attribute[4]));
        cursor = ATTRIBUTE.lastIndex;
      }
      const tail = /\s*(\/?)>/y;
      tail.lastIndex = cursor;
      const close = tail.exec(xml);
      if (!close) fail(xml, pos, "Malformed start tag");
      const parent = stack.at(-1) ?? null;
      if (!parent && root) fail(xml, pos, "Second root element");
      /** @type {XmlElement} */
      const element = {
        name: match[0],
        attributes,
        start: pos,
        startTagEnd: tail.lastIndex,
        endTagStart: tail.lastIndex,
        end: tail.lastIndex,
        selfClosing: close[1] === "/",
        parent,
        children: [],
      };
      parent?.children.push(element);
      root ??= element;
      if (!element.selfClosing) {
        stack.push(element);
      }
      pos = tail.lastIndex;
    }
  }

  if (stack.length) fail(xml, xml.length, `Unclosed element ${stack[0].name}`);
  if (!root) throw new Error("No root element");
  return { root, declarationEnd, whitespaceText };
}

/**
 * All descendants of an element, in document order.
 *
 * @param {XmlElement} element
 * @returns {XmlElement[]}
 */
export function descendants(element) {
  return element.children.flatMap((child) => [child, ...descendants(child)]);
}

/**
 * Throw unless the document is well-formed, according to a real parser.
 *
 * @param {string} xml
 * @param {string} label Used in the error message.
 * @returns {Document}
 */
export function assertWellFormed(xml, label) {
  /** @type {string[]} */
  const problems = [];
  const report = (/** @type {string} */ level, /** @type {string} */ msg) => {
    if (level !== "warning") problems.push(msg);
  };
  let document;
  try {
    document = new DOMParser({ onError: report }).parseFromString(
      xml,
      "text/xml",
    );
  } catch (error) {
    problems.push(String(error));
  }
  if (problems.length || !document) {
    throw new Error(`${label} is not well-formed XML: ${problems.join("; ")}`);
  }
  return document;
}
