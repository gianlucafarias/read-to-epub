"use strict";

const state = {
  article: null,
  busy: false,
  lastError: ""
};

const elements = {
  titleInput: document.getElementById("titleInput"),
  authorInput: document.getElementById("authorInput"),
  filenameInput: document.getElementById("filenameInput"),
  titleCounter: document.getElementById("titleCounter"),
  filenameCounter: document.getElementById("filenameCounter"),
  readTime: document.getElementById("readTime"),
  wordCount: document.getElementById("wordCount"),
  statusBadge: document.getElementById("statusBadge"),
  statusText: document.querySelector("#statusBadge span"),
  message: document.getElementById("message"),
  messageText: document.querySelector("#message span"),
  extractButton: document.getElementById("extractButton"),
  downloadButton: document.getElementById("downloadButton")
};

const IMAGE_LIMIT = 40;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 32 * 1024 * 1024;

function setBusy(isBusy) {
  state.busy = isBusy;
  updateControls();
}

function updateControls() {
  elements.extractButton.disabled = state.busy;
  elements.downloadButton.disabled = state.busy || !state.article;
}

function setStatus(kind, text, message) {
  elements.statusBadge.classList.remove("is-ok", "is-error", "is-busy");

  if (kind) {
    elements.statusBadge.classList.add(`is-${kind}`);
  }

  elements.statusText.textContent = text;

  if (message) {
    elements.messageText.textContent = message;
  }
}

function setPrivacyMessage() {
  elements.messageText.textContent = "Procesamiento local. Nada sale de tu navegador.";
}

function friendlyErrorMessage(error) {
  const message = String(error?.message || error || "");

  if (/Cannot access|chrome:\/\/|edge:\/\/|about:|extensions gallery|web store/i.test(message)) {
    return "Chrome no permite leer esta página. Abre un artículo web normal o usa selección en una página compatible.";
  }

  if (/No pude detectar un articulo|No pude detectar un artículo|No encontr[eé] suficiente texto|contenido legible|texto legible/i.test(message)) {
    return "No encontré texto legible suficiente. Selecciona el fragmento manualmente y usa click derecho: Send to reader.";
  }

  if (/Extension context invalidated/i.test(message)) {
    return "La extensión se recargó mientras estaba abierta. Cerrá y abrí el popup de nuevo.";
  }

  return message || "No pude procesar esta página.";
}

function showRecoverableError(error) {
  state.article = null;
  state.lastError = friendlyErrorMessage(error);
  updateStats({});
  setBusy(false);
  setStatus("error", "Error", state.lastError);
}

function updateCounters() {
  elements.titleCounter.textContent = `${elements.titleInput.value.length} / 200`;
  elements.filenameCounter.textContent = `${elements.filenameInput.value.length} / 100`;
}

function formatWords(words) {
  if (!words) return "-";
  const formatted = words.toLocaleString("es-ES");
  return words === 1 ? "1 palabra" : `${formatted} palabras`;
}

function updateStats(article) {
  const words = article.wordCount || 0;
  const minutes = Math.max(1, Math.round(words / 220));

  elements.wordCount.textContent = formatWords(words);
  elements.readTime.textContent = words ? `${minutes} min` : "-";
}

function syncFields(article) {
  if (!elements.titleInput.value.trim()) {
    elements.titleInput.value = article.title || "";
  }

  if (!elements.authorInput.value.trim()) {
    elements.authorInput.value = article.author || "";
  }

  if (!elements.filenameInput.value.trim()) {
    const title = elements.titleInput.value.trim() || article.title || "articulo";
    elements.filenameInput.value = EpubMaker.sanitizeFilename(title);
  }

  updateCounters();
}

function getActiveTab() {
  return new Promise((resolve, reject) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }

      const tab = tabs && tabs[0];
      if (!tab || !tab.id) {
        reject(new Error("No encontré una pestaña activa."));
        return;
      }

      resolve(tab);
    });
  });
}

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

        if (!results || !results[0]) {
          reject(new Error("La página no devolvió respuesta."));
          return;
        }

        resolve(results[0].result);
      }
    );
  });
}

async function injectExtractor(tabId) {
  await executeScript(tabId, { files: ["content-extractor.js"] });
}

async function extractCurrentPage() {
  setBusy(true);
  setStatus("busy", "Leyendo", "Buscando el artículo principal de la página...");

  try {
    const tab = await getActiveTab();
    await injectExtractor(tab.id);

    const extraction = await executeScript(tab.id, {
      func: () => {
        try {
          return {
            ok: true,
            article: ReadToEpubExtractor.extractBest()
          };
        } catch (error) {
          return {
            ok: false,
            message: error?.message || "No pude extraer esta página."
          };
        }
      }
    });

    if (!extraction || !extraction.ok) {
      throw new Error(extraction?.message || "No pude extraer esta página.");
    }

    const article = extraction.article;
    if (!article || !article.html) {
      throw new Error("La página no devolvió contenido legible.");
    }

    state.article = article;
    state.lastError = "";
    syncFields(article);
    updateStats(article);
    setStatus("ok", "Extraído");
    setPrivacyMessage();
  } catch (error) {
    state.article = null;
    state.lastError = friendlyErrorMessage(error);
    updateStats({});
    setStatus("error", "Sin artículo", state.lastError);
  } finally {
    setBusy(false);
  }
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
    "image/svg+xml": "svg",
    "image/webp": "webp"
  };

  return extensions[mediaType] || "jpg";
}

function isCoreEpubImage(mediaType) {
  return ["image/jpeg", "image/png", "image/gif", "image/svg+xml"].includes(mediaType);
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("No pude convertir una imagen."));
      }
    }, type, quality);
  });
}

async function convertBlobToJpeg(blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;

  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();

  return canvasToBlob(canvas, "image/jpeg", 0.88);
}

async function fetchImageResource(src) {
  const response = await fetch(src, {
    credentials: "include",
    cache: "force-cache"
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  let blob = await response.blob();
  let mediaType = cleanMediaType(blob.type) || mediaTypeFromUrl(src);

  if (!mediaType.startsWith("image/")) {
    throw new Error("El recurso no es una imagen.");
  }

  if (blob.size > MAX_IMAGE_BYTES) {
    throw new Error("La imagen es demasiado pesada.");
  }

  if (!isCoreEpubImage(mediaType)) {
    blob = await convertBlobToJpeg(blob);
    mediaType = "image/jpeg";
  }

  return {
    mediaType,
    content: new Uint8Array(await blob.arrayBuffer())
  };
}

async function embedArticleImages(article) {
  const template = document.createElement("template");
  template.innerHTML = article.html || "";

  const images = [...template.content.querySelectorAll("img[src]")];
  const uniqueSources = [...new Set(images.map((image) => image.getAttribute("src")).filter(Boolean))]
    .filter((src) => /^https?:\/\//i.test(src) || /^data:image\//i.test(src))
    .slice(0, IMAGE_LIMIT);

  if (!uniqueSources.length) {
    return {
      ...article,
      html: template.innerHTML,
      resources: [],
      imageStats: { total: 0, embedded: 0, skipped: 0 }
    };
  }

  const pathBySource = new Map();
  const resources = [];
  let totalBytes = 0;

  for (let index = 0; index < uniqueSources.length; index += 1) {
    const src = uniqueSources[index];
    setStatus("busy", "Imágenes", `Descargando imagen ${index + 1}/${uniqueSources.length}...`);

    try {
      const resource = await fetchImageResource(src);
      if (totalBytes + resource.content.length > MAX_TOTAL_IMAGE_BYTES) {
        throw new Error("Límite total de imágenes alcanzado.");
      }

      totalBytes += resource.content.length;
      const path = `images/image-${resources.length + 1}.${extensionForMediaType(resource.mediaType)}`;
      resources.push({
        path,
        mediaType: resource.mediaType,
        content: resource.content
      });
      pathBySource.set(src, path);
    } catch (_error) {
      pathBySource.set(src, "");
    }
  }

  images.forEach((image) => {
    const src = image.getAttribute("src");
    const localPath = pathBySource.get(src);

    if (localPath) {
      image.setAttribute("src", localPath);
    }
  });

  return {
    ...article,
    html: template.innerHTML,
    resources,
    imageStats: {
      total: uniqueSources.length,
      embedded: resources.length,
      skipped: uniqueSources.length - resources.length
    }
  };
}

async function downloadEpub() {
  if (!state.article) {
    setStatus("error", "Sin artículo", state.lastError || "Primero extrae un artículo legible.");
    updateControls();
    return;
  }

  setBusy(true);
  setStatus("busy", "Creando", "Generando el archivo EPUB...");

  try {
    const article = {
      ...state.article,
      title: elements.titleInput.value.trim() || state.article.title,
      author: elements.authorInput.value.trim() || state.article.author || "Autor desconocido"
    };

    const filename = EpubMaker.sanitizeFilename(elements.filenameInput.value || article.title);
    const preparedArticle = await embedArticleImages(article);
    setStatus("busy", "Creando", "Armando el EPUB...");

    const blob = EpubMaker.buildEpubBlob(preparedArticle);
    const url = URL.createObjectURL(blob);

    await new Promise((resolve, reject) => {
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
            reject(new Error("Chrome no inició la descarga."));
            return;
          }

          resolve(downloadId);
        }
      );
    });

    const stats = preparedArticle.imageStats;
    const imageMessage = stats && stats.total
      ? ` EPUB creado con ${stats.embedded}/${stats.total} imágenes incrustadas.`
      : " EPUB creado.";

    setStatus("ok", "Descargado", imageMessage);
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  } catch (error) {
    setStatus("error", "Error", error.message || "No pude crear el EPUB.");
  } finally {
    setBusy(false);
  }
}

elements.extractButton.addEventListener("click", extractCurrentPage);
elements.downloadButton.addEventListener("click", downloadEpub);

elements.titleInput.addEventListener("input", () => {
  if (!elements.filenameInput.matches(":focus")) {
    elements.filenameInput.value = EpubMaker.sanitizeFilename(elements.titleInput.value);
  }
  updateCounters();
});

elements.filenameInput.addEventListener("input", updateCounters);

window.addEventListener("error", (event) => {
  showRecoverableError(event.error || event.message);
});

window.addEventListener("unhandledrejection", (event) => {
  showRecoverableError(event.reason);
});

updateCounters();
updateControls();

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", extractCurrentPage);
} else {
  extractCurrentPage();
}
