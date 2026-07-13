"use strict";

importScripts("epub.js");

const MENU_ID = "send-to-reader";
const IMAGE_LIMIT = 20;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 20 * 1024 * 1024;
const ACTIVE_ICONS = {
  16: "icons/book-active-16.png",
  32: "icons/book-active-32.png",
  48: "icons/book-active-48.png",
  128: "icons/book-active-128.png"
};
const INACTIVE_ICONS = {
  16: "icons/book-inactive-16.png",
  32: "icons/book-inactive-32.png",
  48: "icons/book-inactive-48.png",
  128: "icons/book-inactive-128.png"
};

chrome.runtime.onInstalled.addListener(() => {
  setupContextMenu();
  refreshActiveTab();
});

chrome.runtime.onStartup.addListener(() => {
  setupContextMenu();
  refreshActiveTab();
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  setArticleAvailability(tabId, false);
  probeArticleAvailability(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading") {
    setArticleAvailability(tabId, false);
  }

  if (changeInfo.status === "complete") {
    probeArticleAvailability(tabId);
  }
});

function setupContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Send to reader",
      contexts: ["selection", "page"]
    });
  });
}

function swallowRuntimeError() {
  void chrome.runtime.lastError;
}

function setArticleAvailability(tabId, available) {
  const iconPath = available ? ACTIVE_ICONS : INACTIVE_ICONS;
  const title = available ? "Read to EPUB: artículo detectado" : "Read to EPUB: sin artículo detectable";

  chrome.action.setIcon({ tabId, path: iconPath }, swallowRuntimeError);
  chrome.action.setTitle({ tabId, title }, swallowRuntimeError);
  chrome.action.enable(tabId, swallowRuntimeError);
}

function refreshActiveTab() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (tab?.id) {
      probeArticleAvailability(tab.id);
    }
  });
}

async function probeArticleAvailability(tabId) {
  try {
    await executeScript(tabId, { files: ["content-extractor.js"] });
    const available = await executeScript(tabId, {
      func: () => ReadToEpubExtractor.canExtractBest()
    });

    setArticleAvailability(tabId, Boolean(available));
  } catch (_error) {
    setArticleAvailability(tabId, false);
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id) return;

  sendToReader(tab.id, Boolean(info.selectionText)).catch((error) => {
    console.error("Read to EPUB failed:", error);
  });
});

function executeScript(tabId, options) {
  return new Promise((resolve, reject) => {
    chrome.scripting.executeScript(
      {
        target: { tabId },
        ...options
      },
      (results) => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }

        resolve(results && results[0] ? results[0].result : null);
      }
    );
  });
}

async function extractArticle(tabId, preferSelection) {
  await executeScript(tabId, { files: ["content-extractor.js"] });

  return executeScript(tabId, {
    args: [preferSelection],
    func: (useSelection) => {
      if (useSelection) {
        return ReadToEpubExtractor.extractSelection();
      }

      return ReadToEpubExtractor.extractBest();
    }
  });
}

function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = "";

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }

  return btoa(binary);
}

function downloadDataUrl(url, filename) {
  return new Promise((resolve, reject) => {
    chrome.downloads.download(
      {
        url,
        filename,
        saveAs: true,
        conflictAction: "uniquify"
      },
      (downloadId) => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }

        if (!downloadId) {
          reject(new Error("Chrome no inicio la descarga."));
          return;
        }

        resolve(downloadId);
      }
    );
  });
}

async function sendToReader(tabId, preferSelection) {
  const article = await extractArticle(tabId, preferSelection);
  const preparedArticle = await embedArticleImages(article);
  const filename = EpubMaker.sanitizeFilename(preparedArticle.title || "articulo");
  const bytes = EpubMaker.buildZip(EpubMaker.createEpubFiles(preparedArticle));
  const url = `data:application/epub+zip;base64,${bytesToBase64(bytes)}`;

  await downloadDataUrl(url, filename);
}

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

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function htmlAttributeEncode(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;");
}

function replaceImageSource(html, source, localPath) {
  const variants = [...new Set([source, htmlAttributeEncode(source)])];
  let output = html;

  for (const variant of variants) {
    output = output.replace(
      new RegExp(`src=(["'])${escapeRegExp(variant)}\\1`, "g"),
      `src=$1${localPath}$1`
    );
  }

  return output;
}

async function fetchImageResource(src) {
  const response = await fetch(src, {
    credentials: "include",
    cache: "force-cache"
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

async function embedArticleImages(article) {
  const sources = [...new Set(article.images || [])]
    .filter((src) => /^https?:\/\//i.test(src))
    .slice(0, IMAGE_LIMIT);

  if (!sources.length) {
    return { ...article, resources: [] };
  }

  let html = article.html || "";
  let totalBytes = 0;
  const resources = [];

  for (const source of sources) {
    try {
      const resource = await fetchImageResource(source);
      if (totalBytes + resource.content.length > MAX_TOTAL_IMAGE_BYTES) {
        break;
      }

      totalBytes += resource.content.length;
      const path = `images/image-${resources.length + 1}.${extensionForMediaType(resource.mediaType)}`;
      resources.push({
        path,
        mediaType: resource.mediaType,
        content: resource.content
      });
      html = replaceImageSource(html, source, path);
    } catch (_error) {
      // The EPUB should still be created when a site blocks an image request.
    }
  }

  return {
    ...article,
    html,
    resources
  };
}
