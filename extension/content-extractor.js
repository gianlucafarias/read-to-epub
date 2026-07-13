(function attachReadToEpubExtractor(global) {
  "use strict";

  const blockedSelectors = [
    "script",
    "style",
    "noscript",
    "iframe",
    "nav",
    "footer",
    "header",
    "aside",
    "form",
    "button",
    "dialog",
    "[role='navigation']",
    "[role='banner']",
    "[role='contentinfo']",
    "[role='complementary']",
    "[aria-hidden='true']",
    "[hidden]",
    ".ad",
    ".ads",
    ".advert",
    ".advertisement",
    ".banner",
    ".breadcrumb",
    ".cookie",
    ".comments",
    ".consent",
    ".modal",
    ".newsletter",
    ".promo",
    ".recommended",
    ".related",
    ".share",
    ".sidebar",
    ".social",
    ".subscribe"
  ];

  const allowedTags = new Set([
    "A",
    "ABBR",
    "B",
    "BLOCKQUOTE",
    "BR",
    "CODE",
    "DD",
    "DIV",
    "DL",
    "DT",
    "EM",
    "FIGCAPTION",
    "FIGURE",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HR",
    "I",
    "IMG",
    "LI",
    "OL",
    "P",
    "PRE",
    "Q",
    "SECTION",
    "SMALL",
    "SPAN",
    "STRONG",
    "SUB",
    "SUP",
    "TABLE",
    "TBODY",
    "TD",
    "TH",
    "THEAD",
    "TR",
    "UL"
  ]);

  const blockFallbackTags = new Set([
    "ADDRESS",
    "ARTICLE",
    "CENTER",
    "DIV",
    "MAIN",
    "SECTION"
  ]);

  const contentBlockTags = new Set([
    "ARTICLE",
    "BLOCKQUOTE",
    "DIV",
    "DL",
    "FIGURE",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HR",
    "OL",
    "P",
    "PRE",
    "SECTION",
    "TABLE",
    "UL"
  ]);

  const articleSelectors = [
    "article",
    "[role='article']",
    "[itemprop='articleBody']",
    "main article",
    "main [itemprop='articleBody']",
    "[role='main'] article",
    "[class*='article-body']",
    "[class*='articleBody']",
    "[class*='article-content']",
    "[class*='article__content']",
    "[class*='post-content']",
    "[class*='entry-content']",
    "[class*='story-body']",
    "[class*='story_content']",
    "[class*='body-content']",
    ".post",
    ".entry",
    ".story",
    "main",
    "[role='main']"
  ];

  const noisePattern = [
    "ad",
    "ads",
    "advert",
    "advertisement",
    "around-the-web",
    "banner",
    "breadcrumb",
    "comment",
    "comments",
    "consent",
    "cookie",
    "footer",
    "header",
    "menu",
    "modal",
    "nav",
    "newsletter",
    "popular",
    "promo",
    "recommend",
    "recommended",
    "related",
    "share",
    "sharing",
    "sidebar",
    "social",
    "sponsored",
    "subscribe",
    "tag-list"
  ].join("|");

  const noiseClassOrId = new RegExp(`(^|[-_\\s])(${noisePattern})([-_\\s]|$)`, "i");
  const positiveClassOrId = /article|body|content|entry|hentry|main|page|post|story|text/i;
  const noiseHeadingText = /^(read more|more from|more in|related|recommended|popular|latest|comments|comentarios|tambien|tambien te puede interesar|tambien puedes leer|leer mas|mas noticias|newsletter|suscribete|compartir|publicidad)/i;

  function absoluteUrl(value) {
    try {
      return new URL(value, location.href).href;
    } catch (_error) {
      return "";
    }
  }

  function pickFromSrcset(value) {
    return String(value || "")
      .split(",")
      .map((candidate) => {
        const [url, descriptor = ""] = candidate.trim().split(/\s+/, 2);
        let score = 0;

        if (descriptor.endsWith("w")) {
          score = Number.parseFloat(descriptor) || 0;
        } else if (descriptor.endsWith("x")) {
          score = (Number.parseFloat(descriptor) || 0) * 1000;
        }

        return { url, score };
      })
      .filter((candidate) => candidate.url)
      .sort((a, b) => b.score - a.score)[0]?.url || "";
  }

  function getImageSource(node) {
    return (
      node.currentSrc ||
      pickFromSrcset(node.getAttribute("srcset")) ||
      pickFromSrcset(node.getAttribute("data-srcset")) ||
      node.getAttribute("data-src") ||
      node.getAttribute("data-lazy-src") ||
      node.getAttribute("data-original") ||
      node.getAttribute("data-image") ||
      node.getAttribute("data-url") ||
      node.getAttribute("src") ||
      ""
    );
  }

  function textLength(node) {
    return (node.textContent || "").replace(/\s+/g, " ").trim().length;
  }

  function normalizedText(node) {
    return (node.textContent || "").replace(/\s+/g, " ").trim();
  }

  function isProbablyVisible(node) {
    if (!global.getComputedStyle || !node.ownerDocument?.documentElement?.contains(node)) {
      return true;
    }

    const style = global.getComputedStyle(node);
    return style.display !== "none" && style.visibility !== "hidden" && style.visibility !== "collapse" && style.opacity !== "0";
  }

  function hasContentBlockChild(node) {
    return [...node.children].some((child) => contentBlockTags.has(child.tagName));
  }

  function moveChildren(from, to) {
    while (from.firstChild) {
      to.appendChild(from.firstChild);
    }
  }

  function replaceWithTextBlock(node, tagName = "p") {
    const replacement = document.createElement(tagName);
    moveChildren(node, replacement);
    node.replaceWith(replacement);
    return replacement;
  }

  function linkDensity(node) {
    const text = textLength(node);
    if (!text) return 0;

    const linkText = [...node.querySelectorAll("a")]
      .reduce((sum, link) => sum + textLength(link), 0);

    return linkText / text;
  }

  function nodeIdentity(node) {
    return `${node.id || ""} ${node.className || ""} ${node.getAttribute("role") || ""}`;
  }

  function isNoiseNode(node) {
    const identity = nodeIdentity(node);
    if (noiseClassOrId.test(identity)) return true;
    if (node.matches?.(blockedSelectors.join(","))) return true;
    if (!isProbablyVisible(node)) return true;

    const text = normalizedText(node);
    if (text.length < 90 && noiseHeadingText.test(text)) return true;
    if (linkDensity(node) > 0.68 && textLength(node) < 900) return true;

    return false;
  }

  function removeNoise(root) {
    root.querySelectorAll(blockedSelectors.join(",")).forEach((node) => node.remove());

    root.querySelectorAll("*").forEach((node) => {
      if (node === root || !node.parentNode) return;
      if (isNoiseNode(node)) {
        node.remove();
      }
    });

    root.querySelectorAll("h2,h3,h4,h5,h6").forEach((heading) => {
      if (!noiseHeadingText.test(normalizedText(heading))) return;

      let cursor = heading.nextElementSibling;
      heading.remove();

      while (cursor) {
        const next = cursor.nextElementSibling;
        const text = textLength(cursor);
        const isHeading = /^H[1-6]$/.test(cursor.tagName);
        if (isHeading || text > 1200) break;
        cursor.remove();
        cursor = next;
      }
    });
  }

  function preservePreLineBreaks(root) {
    root.querySelectorAll("*[style]").forEach((node) => {
      const style = node.getAttribute("style") || "";
      if (!/\bwhite-space\s*:\s*(pre|pre-line|pre-wrap)/i.test(style)) return;

      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const textNodes = [];
      while (walker.nextNode()) {
        textNodes.push(walker.currentNode);
      }

      textNodes.forEach((textNode) => {
        const value = textNode.nodeValue || "";
        if (!/\S[\s\S]*\n[\s\S]*\S/.test(value)) return;

        const fragment = document.createDocumentFragment();
        value.split(/\r?\n/).forEach((part, index) => {
          if (index > 0) {
            fragment.appendChild(document.createElement("br"));
          }
          fragment.appendChild(document.createTextNode(part.replace(/\s+/g, " ")));
        });
        textNode.replaceWith(fragment);
      });
    });
  }

  function preserveStyledBlockSpans(root) {
    root.querySelectorAll("span[style],em[style],strong[style]").forEach((node) => {
      const style = node.getAttribute("style") || "";
      if (!/\bdisplay\s*:\s*(block|list-item)/i.test(style)) return;
      if (!textLength(node) && node.querySelectorAll("img").length === 0) return;
      if (hasContentBlockChild(node)) return;

      replaceWithTextBlock(node, "p");
    });
  }

  function normalizeLooseTextBlocks(root) {
    [...root.querySelectorAll("div,section,article,main,center")]
      .reverse()
      .forEach((node) => {
        if (!textLength(node) && node.querySelectorAll("img").length === 0) return;
        if (hasContentBlockChild(node)) return;

        replaceWithTextBlock(node, "p");
      });
  }

  function cleanNode(root) {
    removeNoise(root);
    preservePreLineBreaks(root);
    preserveStyledBlockSpans(root);

    root.querySelectorAll("*").forEach((node) => {
      if (!allowedTags.has(node.tagName)) {
        if (blockFallbackTags.has(node.tagName)) {
          replaceWithTextBlock(node, hasContentBlockChild(node) ? "div" : "p");
          return;
        }

        const fragment = document.createDocumentFragment();
        while (node.firstChild) {
          fragment.appendChild(node.firstChild);
        }
        node.replaceWith(fragment);
        return;
      }

      if (node.tagName === "IMG") {
        const source = absoluteUrl(getImageSource(node));
        if (!source) {
          node.remove();
          return;
        }

        node.setAttribute("src", source);
      }

      [...node.attributes].forEach((attr) => {
        const name = attr.name.toLowerCase();
        const value = attr.value || "";
        const keep =
          (node.tagName === "A" && name === "href") ||
          (node.tagName === "IMG" && ["src", "alt", "title"].includes(name)) ||
          (["TH", "TD"].includes(node.tagName) && ["colspan", "rowspan"].includes(name));

        if (!keep || name.startsWith("on") || /^\s*javascript:/i.test(value)) {
          node.removeAttribute(attr.name);
          return;
        }

        if ((name === "href" || name === "src") && value) {
          const resolved = absoluteUrl(value);
          if (resolved) {
            node.setAttribute(name, resolved);
          }
        }
      });
    });

    normalizeLooseTextBlocks(root);

    root.querySelectorAll("p,li,blockquote,h1,h2,h3,h4,h5,h6,div,section").forEach((node) => {
      if (!textLength(node) && node.querySelectorAll("img").length === 0) {
        node.remove();
      }
    });
  }

  function pageTitle() {
    return (
      document.querySelector("meta[property='og:title']")?.content ||
      document.querySelector("meta[name='twitter:title']")?.content ||
      document.querySelector("h1")?.textContent ||
      document.title ||
      "Articulo"
    ).replace(/\s+/g, " ").trim();
  }

  function pageAuthor() {
    return (
      document.querySelector("meta[name='author']")?.content ||
      document.querySelector("meta[property='article:author']")?.content ||
      document.querySelector("[rel='author']")?.textContent ||
      document.querySelector(".author, .byline, [class*='author'], [class*='byline']")?.textContent ||
      ""
    ).replace(/\s+/g, " ").trim();
  }

  function scoreCandidate(node) {
    const paragraphs = node.querySelectorAll("p").length;
    const headings = node.querySelectorAll("h1,h2,h3,h4").length;
    const images = node.querySelectorAll("img").length;
    const length = textLength(node);
    const density = linkDensity(node);
    const identity = nodeIdentity(node);
    const articleBoost = /article|post|entry|story|body|content|main/i.test(identity) ? 650 : 0;
    const noisePenalty = noiseClassOrId.test(identity) ? 1600 : 0;

    return length + paragraphs * 210 + headings * 80 + images * 25 + articleBoost - density * 1300 - noisePenalty;
  }

  function classWeight(node) {
    const identity = nodeIdentity(node);
    let weight = 0;

    if (positiveClassOrId.test(identity)) weight += 25;
    if (noiseClassOrId.test(identity)) weight -= 35;

    return weight;
  }

  function tagWeight(node) {
    const weights = {
      ARTICLE: 35,
      MAIN: 22,
      SECTION: 10,
      DIV: 5,
      P: 3,
      PRE: 8,
      BLOCKQUOTE: 8,
      TD: 3,
      UL: -6,
      OL: -6,
      LI: -3,
      BODY: -30
    };

    return weights[node.tagName] || 0;
  }

  function addCandidateScore(scores, node, score) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE || node.tagName === "HTML") return;
    if (isNoiseNode(node)) return;

    const current = scores.get(node);
    if (current === undefined) {
      scores.set(node, tagWeight(node) + classWeight(node) + score);
      return;
    }

    scores.set(node, current + score);
  }

  function scoreTextNode(node) {
    const text = normalizedText(node);
    if (text.length < 60) return 0;
    if (linkDensity(node) > 0.45) return 0;
    if (isNoiseNode(node)) return 0;

    const commas = (text.match(/[,.،，;:]/g) || []).length;
    const sentenceEnds = (text.match(/[.!?。！？]/g) || []).length;
    const lengthScore = Math.min(Math.floor(text.length / 100), 5);

    return 1 + commas + sentenceEnds * 0.6 + lengthScore;
  }

  function scoreReadableCandidates() {
    const scores = new Map();
    const textNodes = [...document.querySelectorAll("p,pre,blockquote,td,li,div")]
      .filter((node) => {
        if (node.tagName === "DIV" && hasContentBlockChild(node)) return false;
        return true;
      });

    textNodes.forEach((node) => {
      const score = scoreTextNode(node);
      if (!score) return;

      addCandidateScore(scores, node.parentElement, score);
      addCandidateScore(scores, node.parentElement?.parentElement, score * 0.55);
      addCandidateScore(scores, node.parentElement?.parentElement?.parentElement, score * 0.25);
    });

    return [...scores.entries()]
      .map(([node, score]) => ({
        node,
        score: score * (1 - Math.min(linkDensity(node), 0.85))
      }))
      .filter(({ node, score }) => {
        if (node.tagName === "BODY") return false;
        if (score < 8) return false;
        if (textLength(node) < 250) return false;
        if (linkDensity(node) > 0.55) return false;
        return !isNoiseNode(node);
      })
      .sort((a, b) => b.score - a.score);
  }

  function shouldIncludeSibling(sibling, topCandidate, scoresByNode, threshold) {
    if (sibling === topCandidate) return true;
    if (isNoiseNode(sibling)) return false;

    const tagName = sibling.tagName;
    const score = scoresByNode.get(sibling) || 0;
    const text = normalizedText(sibling);
    const length = text.length;
    const density = linkDensity(sibling);

    if (score >= threshold && density < 0.5) return true;
    if (/^H[1-3]$/.test(tagName) && length > 8 && length < 180 && density < 0.3) return true;
    if (["P", "PRE", "BLOCKQUOTE"].includes(tagName) && length > 80 && density < 0.35) return true;
    if (["UL", "OL"].includes(tagName) && length > 120 && density < 0.25) return true;
    if (["FIGURE", "TABLE"].includes(tagName) && length > 40 && density < 0.4) return true;
    if (["DIV", "SECTION"].includes(tagName) && !hasContentBlockChild(sibling) && length > 110 && density < 0.28) return true;

    return false;
  }

  function buildReadableClone(topCandidate, rankedCandidates) {
    const scoresByNode = new Map(rankedCandidates.map(({ node, score }) => [node, score]));
    const topScore = scoresByNode.get(topCandidate) || scoreCandidate(topCandidate);
    const threshold = Math.max(12, topScore * 0.22);
    const wrapper = document.createElement("div");
    const parent = topCandidate.parentElement;
    const siblings = parent ? [...parent.children] : [topCandidate];

    siblings.forEach((sibling) => {
      if (!shouldIncludeSibling(sibling, topCandidate, scoresByNode, threshold)) return;
      wrapper.appendChild(sibling.cloneNode(true));
    });

    if (textLength(wrapper) >= Math.max(250, textLength(topCandidate) * 0.45)) {
      return wrapper;
    }

    return topCandidate.cloneNode(true);
  }

  function findReadableArticleClone() {
    const rankedCandidates = scoreReadableCandidates();
    if (rankedCandidates.length) {
      const topCandidate = rankedCandidates[0].node;
      return buildReadableClone(topCandidate, rankedCandidates);
    }

    const best = findBestArticleNode();
    if (!best) return null;

    const clone = best.cloneNode(true);
    if (linkDensity(clone) > 0.55 || textLength(clone) < 250) {
      return null;
    }

    return clone;
  }

  function findBestArticleNode() {
    const candidates = articleSelectors
      .flatMap((selector) => [...document.querySelectorAll(selector)])
      .filter((node, index, list) => list.indexOf(node) === index)
      .filter((node) => textLength(node) > 250 && !isNoiseNode(node));

    if (candidates.length) {
      return candidates.sort((a, b) => scoreCandidate(b) - scoreCandidate(a))[0];
    }

    const textBlocks = [...document.querySelectorAll("p,div,section")]
      .filter((node) => textLength(node) > 120 && linkDensity(node) < 0.45);

    const parents = textBlocks
      .map((node) => node.closest("article,main,[role='main'],section,div") || node.parentElement)
      .filter(Boolean)
      .filter((node, index, list) => list.indexOf(node) === index)
      .filter((node) => textLength(node) > 250 && !isNoiseNode(node));

    if (parents.length) {
      return parents.sort((a, b) => scoreCandidate(b) - scoreCandidate(a))[0];
    }

    return null;
  }

  function articleFromClone(clone, sourceLabel) {
    cleanNode(clone);

    const bodyText = normalizedText(clone);
    if (bodyText.length < 40) {
      throw new Error("No encontre suficiente texto legible.");
    }

    const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
    const language = document.documentElement.lang || navigator.language || "es";
    const images = [...clone.querySelectorAll("img[src]")]
      .map((image) => image.getAttribute("src"))
      .filter(Boolean);

    return {
      title: sourceLabel || pageTitle(),
      author: pageAuthor(),
      html: clone.innerHTML,
      text: bodyText,
      wordCount,
      images,
      language: language.slice(0, 5),
      url: location.href
    };
  }

  function extractBest() {
    const clone = findReadableArticleClone();
    if (!clone) {
      throw new Error("No pude detectar un articulo claro en esta pagina.");
    }

    return articleFromClone(clone, pageTitle());
  }

  function extractSelection() {
    const active = document.activeElement;
    const isTextInput =
      active &&
      (active.tagName === "TEXTAREA" ||
        (active.tagName === "INPUT" && /^(text|search|url|email|tel|password)?$/i.test(active.type || "text")));

    if (isTextInput && active.selectionStart !== active.selectionEnd) {
      const selectedText = active.value.slice(active.selectionStart, active.selectionEnd).trim();
      if (selectedText) {
        const wrapper = document.createElement("div");
        selectedText.split(/\n{2,}/).forEach((paragraph) => {
          const p = document.createElement("p");
          p.textContent = paragraph.replace(/\n/g, " ").trim();
          wrapper.appendChild(p);
        });
        return articleFromClone(wrapper, `${pageTitle()} - seleccion`);
      }
    }

    const selection = global.getSelection();
    if (!selection || selection.rangeCount === 0 || !selection.toString().trim()) {
      throw new Error("No hay texto seleccionado.");
    }

    const wrapper = document.createElement("div");
    for (let index = 0; index < selection.rangeCount; index += 1) {
      wrapper.appendChild(selection.getRangeAt(index).cloneContents());
    }

    return articleFromClone(wrapper, `${pageTitle()} - seleccion`);
  }

  function canExtractBest() {
    try {
      return Boolean(findReadableArticleClone());
    } catch (_error) {
      return false;
    }
  }

  global.ReadToEpubExtractor = {
    canExtractBest,
    extractBest,
    extractSelection
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
