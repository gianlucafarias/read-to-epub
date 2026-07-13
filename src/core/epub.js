(function attachEpubMaker(global) {
  "use strict";

  const encoder = new TextEncoder();

  function xmlEscape(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function sanitizeFilename(value) {
    const cleaned = String(value || "articulo")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9._ -]+/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 80);

    return (cleaned || "articulo").replace(/\.epub$/i, "") + ".epub";
  }

  function stripUnsafeHtml(html) {
    if (typeof document === "undefined") {
      return toXhtmlFragment(String(html || "")
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
        .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, "")
        .replace(/\sstyle\s*=\s*(['"]).*?\1/gi, "")
        .replace(/\s(href|src)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi, ""));
    }

    const template = document.createElement("template");
    template.innerHTML = html || "";

    const blockedSelectors = [
      "script",
      "style",
      "iframe",
      "object",
      "embed",
      "form",
      "button",
      "input",
      "textarea",
      "select",
      "svg",
      "canvas",
      "video",
      "audio"
    ];

    template.content.querySelectorAll(blockedSelectors.join(",")).forEach((node) => node.remove());

    template.content.querySelectorAll("*").forEach((node) => {
      [...node.attributes].forEach((attr) => {
        const name = attr.name.toLowerCase();
        const value = attr.value || "";

        if (name.startsWith("on") || name === "style" || name === "srcset") {
          node.removeAttribute(attr.name);
          return;
        }

        if ((name === "href" || name === "src") && /^\s*javascript:/i.test(value)) {
          node.removeAttribute(attr.name);
        }
      });
    });

    return toXhtmlFragment(template.innerHTML);
  }

  function toXhtmlFragment(html) {
    return String(html || "")
      .replace(/&nbsp;/g, "&#160;")
      .replace(/<(br|hr)([^<>]*?)>/gi, (match, tag, attrs) => {
        if (attrs.trim().endsWith("/")) return match;
        return `<${tag}${attrs}/>`;
      })
      .replace(/<img([^<>]*?)>/gi, (match, attrs) => {
        if (attrs.trim().endsWith("/")) return match;
        return `<img${attrs}/>`;
      });
  }

  function normalizeResourcePath(value, fallback) {
    const cleaned = String(value || fallback)
      .replace(/^\/+/, "")
      .replace(/\.\.+/g, "")
      .replace(/[^a-zA-Z0-9._/-]+/g, "-")
      .replace(/\/+/g, "/")
      .replace(/^-+|-+$/g, "");

    return cleaned || fallback;
  }

  function toBytes(content) {
    if (content instanceof Uint8Array) {
      return content;
    }

    if (content instanceof ArrayBuffer) {
      return new Uint8Array(content);
    }

    if (ArrayBuffer.isView(content)) {
      return new Uint8Array(content.buffer, content.byteOffset, content.byteLength);
    }

    return encoder.encode(String(content ?? ""));
  }

  function normalizeResources(resources) {
    return (resources || [])
      .map((resource, index) => {
        const content = toBytes(resource.content);
        if (!content.length) {
          return null;
        }

        const fallbackPath = `images/image-${index + 1}.bin`;
        const path = normalizeResourcePath(resource.path, fallbackPath);
        const mediaType = String(resource.mediaType || "application/octet-stream").split(";")[0].trim();

        return {
          id: `resource-${index + 1}`,
          path,
          mediaType,
          content
        };
      })
      .filter(Boolean);
  }

  function makeUuid() {
    if (global.crypto && typeof global.crypto.randomUUID === "function") {
      return global.crypto.randomUUID();
    }

    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
      const random = Math.random() * 16 | 0;
      const value = char === "x" ? random : (random & 0x3) | 0x8;
      return value.toString(16);
    });
  }

  function makeDate() {
    return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  }

  function createEpubFiles(article) {
    const title = article.title || "Articulo";
    const author = article.author || "Autor desconocido";
    const sourceUrl = article.url || "";
    const language = article.language || "es";
    const safeHtml = stripUnsafeHtml(article.html || "");
    const resources = normalizeResources(article.resources);
    const resourceManifest = resources
      .map((resource) => `    <item id="${xmlEscape(resource.id)}" href="${xmlEscape(resource.path)}" media-type="${xmlEscape(resource.mediaType)}"/>`)
      .join("\n");
    const identifier = `urn:uuid:${makeUuid()}`;
    const modified = makeDate();

    const container = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

    const contentOpf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${xmlEscape(language)}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book-id">${xmlEscape(identifier)}</dc:identifier>
    <dc:title>${xmlEscape(title)}</dc:title>
    <dc:creator>${xmlEscape(author)}</dc:creator>
    <dc:language>${xmlEscape(language)}</dc:language>
    <meta property="dcterms:modified">${xmlEscape(modified)}</meta>
    ${sourceUrl ? `<dc:source>${xmlEscape(sourceUrl)}</dc:source>` : ""}
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/>
    <item id="style" href="styles.css" media-type="text/css"/>
${resourceManifest}
  </manifest>
  <spine>
    <itemref idref="chapter"/>
  </spine>
</package>`;

    const nav = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="${xmlEscape(language)}">
  <head>
    <title>${xmlEscape(title)}</title>
    <meta charset="utf-8"/>
    <link rel="stylesheet" type="text/css" href="styles.css"/>
  </head>
  <body>
    <nav epub:type="toc" id="toc">
      <h1>${xmlEscape(title)}</h1>
      <ol>
        <li><a href="chapter.xhtml">${xmlEscape(title)}</a></li>
      </ol>
    </nav>
  </body>
</html>`;

    const chapter = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="${xmlEscape(language)}">
  <head>
    <title>${xmlEscape(title)}</title>
    <meta charset="utf-8"/>
    <link rel="stylesheet" type="text/css" href="styles.css"/>
  </head>
  <body>
    <article>
      <header>
        <h1>${xmlEscape(title)}</h1>
        ${author ? `<p class="byline">${xmlEscape(author)}</p>` : ""}
        ${sourceUrl ? `<p class="source">${xmlEscape(sourceUrl)}</p>` : ""}
      </header>
      ${safeHtml}
    </article>
  </body>
</html>`;

    const styles = `body {
  color: #161616;
  font-family: Georgia, "Times New Roman", serif;
  line-height: 1.58;
  margin: 0;
  padding: 1.2rem;
}

article {
  max-width: 42rem;
  margin: 0 auto;
}

h1, h2, h3, h4, h5, h6 {
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  line-height: 1.18;
}

h1 {
  font-size: 1.85rem;
  margin: 0 0 0.75rem;
}

p {
  margin: 0 0 1rem;
}

pre {
  white-space: pre-wrap;
}

a {
  color: inherit;
}

blockquote {
  border-left: 0.18rem solid #a0a0a0;
  margin: 1rem 0;
  padding-left: 1rem;
}

img {
  display: block;
  height: auto;
  max-width: 100%;
  margin: 1rem auto;
}

.byline,
.source {
  color: #5d5d5d;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 0.9rem;
}

.source {
  overflow-wrap: anywhere;
}`;

    return [
      { name: "mimetype", content: "application/epub+zip", compression: "store" },
      { name: "META-INF/container.xml", content: container },
      { name: "OEBPS/content.opf", content: contentOpf },
      { name: "OEBPS/nav.xhtml", content: nav },
      { name: "OEBPS/chapter.xhtml", content: chapter },
      { name: "OEBPS/styles.css", content: styles },
      ...resources.map((resource) => ({
        name: `OEBPS/${resource.path}`,
        content: resource.content
      }))
    ];
  }

  let crcTable;

  function getCrcTable() {
    if (crcTable) return crcTable;

    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let crc = i;
      for (let j = 0; j < 8; j += 1) {
        crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
      }
      crcTable[i] = crc >>> 0;
    }

    return crcTable;
  }

  function crc32(bytes) {
    const table = getCrcTable();
    let crc = 0xffffffff;

    for (let i = 0; i < bytes.length; i += 1) {
      crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }

    return (crc ^ 0xffffffff) >>> 0;
  }

  function uint16(value) {
    const bytes = new Uint8Array(2);
    const view = new DataView(bytes.buffer);
    view.setUint16(0, value, true);
    return bytes;
  }

  function uint32(value) {
    const bytes = new Uint8Array(4);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, value >>> 0, true);
    return bytes;
  }

  function concatBytes(parts) {
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const output = new Uint8Array(total);
    let offset = 0;

    for (const part of parts) {
      output.set(part, offset);
      offset += part.length;
    }

    return output;
  }

  function dosTimestamp(date = new Date()) {
    const year = Math.max(date.getFullYear(), 1980);
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const hours = date.getHours();
    const minutes = date.getMinutes();
    const seconds = Math.floor(date.getSeconds() / 2);

    return {
      date: ((year - 1980) << 9) | (month << 5) | day,
      time: (hours << 11) | (minutes << 5) | seconds
    };
  }

  function buildZip(files) {
    const localParts = [];
    const centralParts = [];
    const stamp = dosTimestamp();
    let offset = 0;

    for (const file of files) {
      const nameBytes = encoder.encode(file.name);
      const contentBytes = typeof file.content === "string" ? encoder.encode(file.content) : toBytes(file.content);
      const crc = crc32(contentBytes);
      const method = 0;
      const localHeader = concatBytes([
        uint32(0x04034b50),
        uint16(20),
        uint16(0x0800),
        uint16(method),
        uint16(stamp.time),
        uint16(stamp.date),
        uint32(crc),
        uint32(contentBytes.length),
        uint32(contentBytes.length),
        uint16(nameBytes.length),
        uint16(0),
        nameBytes
      ]);

      localParts.push(localHeader, contentBytes);

      const centralHeader = concatBytes([
        uint32(0x02014b50),
        uint16(20),
        uint16(20),
        uint16(0x0800),
        uint16(method),
        uint16(stamp.time),
        uint16(stamp.date),
        uint32(crc),
        uint32(contentBytes.length),
        uint32(contentBytes.length),
        uint16(nameBytes.length),
        uint16(0),
        uint16(0),
        uint16(0),
        uint16(0),
        uint32(0),
        uint32(offset),
        nameBytes
      ]);

      centralParts.push(centralHeader);
      offset += localHeader.length + contentBytes.length;
    }

    const centralDirectory = concatBytes(centralParts);
    const end = concatBytes([
      uint32(0x06054b50),
      uint16(0),
      uint16(0),
      uint16(files.length),
      uint16(files.length),
      uint32(centralDirectory.length),
      uint32(offset),
      uint16(0)
    ]);

    return concatBytes([...localParts, centralDirectory, end]);
  }

  function buildEpubBlob(article) {
    const files = createEpubFiles(article);
    const zip = buildZip(files);
    return new Blob([zip], { type: "application/epub+zip" });
  }

  const api = {
    buildEpubBlob,
    buildZip,
    createEpubFiles,
    sanitizeFilename
  };

  global.EpubMaker = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
