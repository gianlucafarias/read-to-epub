"use strict";

const { JSDOM } = require("jsdom");
const { Readability } = require("@mozilla/readability");

const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36 ReadToEpub/0.1";

function textLength(value) {
  return String(value || "").replace(/\s+/g, " ").trim().length;
}

function cleanTitle(value, fallback) {
  return String(value || fallback || "Articulo").replace(/\s+/g, " ").trim();
}

function normalizeLanguage(value) {
  return String(value || "es").split(/[_-]/).slice(0, 2).join("-").slice(0, 8) || "es";
}

async function fetchHtml(url) {
  const response = await fetch(url, {
    headers: {
      "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "accept-language": "es-ES,es;q=0.9,en;q=0.7",
      "user-agent": USER_AGENT
    },
    redirect: "follow"
  });

  if (!response.ok) {
    throw new Error(`No pude descargar la pagina (${response.status}).`);
  }

  const contentType = response.headers.get("content-type") || "";
  if (!/text\/html|application\/xhtml\+xml/i.test(contentType)) {
    throw new Error(`La URL no parece ser HTML (${contentType || "sin content-type"}).`);
  }

  return response.text();
}

function absolutizeUrls(dom, baseUrl) {
  const { document } = dom.window;

  document.querySelectorAll("a[href], img[src]").forEach((node) => {
    const attr = node.tagName === "A" ? "href" : "src";
    const value = node.getAttribute(attr);

    try {
      node.setAttribute(attr, new URL(value, baseUrl).href);
    } catch (_error) {
      node.removeAttribute(attr);
    }
  });
}

function extractImages(html) {
  const dom = new JSDOM(`<main>${html || ""}</main>`);
  return [...dom.window.document.querySelectorAll("img[src]")]
    .map((image) => image.getAttribute("src"))
    .filter(Boolean);
}

async function extractArticleFromUrl(url) {
  const html = await fetchHtml(url);
  const dom = new JSDOM(html, { url });
  const document = dom.window.document;

  absolutizeUrls(dom, url);

  const reader = new Readability(document, {
    keepClasses: false
  });

  const parsed = reader.parse();
  if (!parsed || textLength(parsed.textContent) < 120) {
    throw new Error("No pude detectar un articulo claro. Prueba con otra URL o usa la extension con seleccion manual.");
  }

  const language = normalizeLanguage(document.documentElement.getAttribute("lang") || dom.window.navigator.language);
  const title = cleanTitle(parsed.title, document.title);
  const author = cleanTitle(parsed.byline, "");
  const bodyText = String(parsed.textContent || "").replace(/\s+/g, " ").trim();

  return {
    title,
    author,
    html: parsed.content,
    text: bodyText,
    wordCount: bodyText.split(/\s+/).filter(Boolean).length,
    images: extractImages(parsed.content),
    language,
    url
  };
}

module.exports = {
  extractArticleFromUrl
};
