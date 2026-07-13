"use strict";

const { JSDOM } = require("jsdom");

const IMAGE_LIMIT = 40;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 32 * 1024 * 1024;
const USER_AGENT = "Mozilla/5.0 ReadToEpub/0.1";

function cleanMediaType(value) {
  return String(value || "").split(";")[0].trim().toLowerCase();
}

function mediaTypeFromUrl(value) {
  try {
    const pathname = new URL(value).pathname.toLowerCase();

    if (pathname.endsWith(".jpg") || pathname.endsWith(".jpeg")) return "image/jpeg";
    if (pathname.endsWith(".png")) return "image/png";
    if (pathname.endsWith(".gif")) return "image/gif";
    if (pathname.endsWith(".svg")) return "image/svg+xml";
    if (pathname.endsWith(".webp")) return "image/webp";
    if (pathname.endsWith(".avif")) return "image/avif";
  } catch (_error) {
    return "";
  }

  return "";
}

function extensionForMediaType(mediaType) {
  const extensions = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/svg+xml": "svg"
  };

  return extensions[mediaType] || "jpg";
}

function isCoreEpubImage(mediaType) {
  return ["image/jpeg", "image/png", "image/gif", "image/svg+xml"].includes(mediaType);
}

async function fetchImageResource(src, referer) {
  const response = await fetch(src, {
    headers: {
      "accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
      "referer": referer,
      "user-agent": USER_AGENT
    },
    redirect: "follow"
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const blob = await response.blob();
  const mediaType = cleanMediaType(blob.type) || mediaTypeFromUrl(src);

  if (!isCoreEpubImage(mediaType)) {
    throw new Error("Formato de imagen no compatible con EPUB core.");
  }

  if (blob.size > MAX_IMAGE_BYTES) {
    throw new Error("Imagen demasiado pesada.");
  }

  return {
    mediaType,
    content: new Uint8Array(await blob.arrayBuffer())
  };
}

async function embedImages(article) {
  const dom = new JSDOM(`<main>${article.html || ""}</main>`);
  const document = dom.window.document;
  const images = [...document.querySelectorAll("img[src]")];
  const sources = [...new Set(images.map((image) => image.getAttribute("src")).filter(Boolean))]
    .filter((src) => /^https?:\/\//i.test(src))
    .slice(0, IMAGE_LIMIT);

  if (!sources.length) {
    return {
      ...article,
      html: document.querySelector("main").innerHTML,
      resources: [],
      imageStats: { total: 0, embedded: 0, skipped: 0 }
    };
  }

  const pathBySource = new Map();
  const resources = [];
  let totalBytes = 0;

  for (const source of sources) {
    try {
      const resource = await fetchImageResource(source, article.url);
      if (totalBytes + resource.content.length > MAX_TOTAL_IMAGE_BYTES) {
        throw new Error("Limite total de imagenes alcanzado.");
      }

      totalBytes += resource.content.length;
      const path = `images/image-${resources.length + 1}.${extensionForMediaType(resource.mediaType)}`;
      resources.push({
        path,
        mediaType: resource.mediaType,
        content: resource.content
      });
      pathBySource.set(source, path);
    } catch (_error) {
      pathBySource.set(source, "");
    }
  }

  images.forEach((image) => {
    const source = image.getAttribute("src");
    const localPath = pathBySource.get(source);

    if (localPath) {
      image.setAttribute("src", localPath);
    }
  });

  return {
    ...article,
    html: document.querySelector("main").innerHTML,
    resources,
    imageStats: {
      total: sources.length,
      embedded: resources.length,
      skipped: sources.length - resources.length
    }
  };
}

module.exports = {
  embedImages
};
